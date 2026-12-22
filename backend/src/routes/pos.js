import { Router } from "express";
import { query, pool } from "../db.js";
import {
    authenticate,
    requireRoles
} from "../middleware/auth.js";
import {
    asyncHandler,
    ok,
    bad
} from "../utils/http.js";

const r = Router();

r.use(
    authenticate,
    requireRoles("CASHIER", "CS_MANAGER")
);

const paidAtCounter = `o.order_channel = 'POS' AND o.payment_status = 'PAID'
    AND o.order_status = 'COMPLETED'`;

const invoiceQuery = `
    SELECT o.order_id, o.order_code, o.created_at AS paid_at,
           o.subtotal_amount AS subtotal, o.points_discount AS discount,
           o.promotion_discount, o.total_amount AS total,
           o.customer_id, o.points_balance_after, staff.full_name AS cashier,
           COALESCE(o.recipient_name, customer.full_name, 'Khách lẻ') AS customer,
           COALESCE(o.recipient_phone, customer.phone) AS phone
    FROM orders o
    JOIN users staff ON staff.user_id = o.cashier_id
    LEFT JOIN users customer ON customer.user_id = o.customer_id
    WHERE ${paidAtCounter}`;

r.get("/invoices", asyncHandler(async (req, res) => {
    const { code = "", phone = "", date = "", cashier = "", page = "1" } = req.query;
    if (!/^\d{0,20}$/.test(cashier) || !/^[1-9]\d{0,5}$/.test(page) || !/^\d{0,20}$/.test(phone) ||
        !/^[\w-]{0,30}$/.test(code) || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)))
        return bad(res, 400, "Bộ lọc hóa đơn không hợp lệ.");

    let sql = invoiceQuery;
    const params = [];
    if (cashier) {
        sql += " AND o.cashier_id = ?";
        params.push(cashier);
    }
    if (code) {
        sql += " AND LOCATE(?, o.order_code) > 0";
        params.push(code);
    }
    if (phone) {
        sql += " AND COALESCE(o.recipient_phone, customer.phone) LIKE ?";
        params.push(phone + "%");
    }
    if (date) {
        sql += " AND o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)";
        params.push(date, date);
    }
    const offset = (Number(page) - 1) * 15;
    const rows = await query(sql + ` ORDER BY o.created_at DESC, o.order_id DESC LIMIT 16 OFFSET ${offset}`, params);
    res.set("Cache-Control", "no-store");
    const cashiers = await query(
        `SELECT DISTINCT o.cashier_id, u.full_name FROM orders o
         JOIN users u ON u.user_id = o.cashier_id
         WHERE ${paidAtCounter} ORDER BY u.full_name, o.cashier_id`
    );
    ok(res, { cashiers, items: rows.slice(0, 15), hasNext: rows.length > 15 });
}));

r.get("/invoices/:id", asyncHandler(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return bad(res, 400, "Mã không hợp lệ");
    const [invoice] = await query(invoiceQuery + " AND o.order_id = ?", [req.params.id]);
    if (!invoice) return bad(res, 404, "Không tìm thấy hóa đơn.");
    const [payment] = await query(
        "SELECT payment_method, cash_received AS cash FROM payments WHERE order_id=? AND payment_status='SUCCESS' ORDER BY payment_id DESC LIMIT 1",
        [invoice.order_id]
    );
    const items = await query(
        `SELECT order_item_id, product_id, product_name_snapshot AS name, unit_price AS price, quantity
         FROM order_items WHERE order_id = ? ORDER BY order_item_id`, [invoice.order_id]
    );
    res.set("Cache-Control", "no-store");
    if (invoice.customer_id != null) {
        const ledger = await query(
            `SELECT transaction_type, points, balance_after FROM loyalty_transactions
             WHERE order_id = ? AND customer_id = ? AND transaction_type IN ('EARN', 'REDEEM')
             ORDER BY loyalty_transaction_id`,
            [invoice.order_id, invoice.customer_id]
        );
        const sum = type => ledger.reduce((n, row) =>
            row.transaction_type === type ? n + Number(row.points) : n, 0);
        invoice.earned_points = sum("EARN");
        invoice.used_points = Math.abs(sum("REDEEM")) || Number(invoice.discount) / 1000;
        // Older invoices predate the balance snapshot on orders.
        invoice.points_balance_after ??= ledger.at(-1)?.balance_after ?? null;
    }
    ok(res, { ...invoice, ...payment, items });
}));

r.get("/members", asyncHandler(async (req, res) => {
    const phone = String(req.query.phone ?? "").trim();
    if (!/^\d{3,20}$/.test(phone))
        return bad(res, 400, "Số điện thoại không hợp lệ");

    const members = await query(
        `SELECT cp.customer_id, u.full_name, u.phone, cp.loyalty_points
         FROM users u JOIN customer_profiles cp ON cp.customer_id = u.user_id
         WHERE u.status = 'ACTIVE' AND u.phone LIKE ?
         ORDER BY u.phone LIMIT 6`,
        [phone + "%"]
    );
    res.set("Cache-Control", "no-store");
    ok(res, members);
}));

r.post(
    "/sale",
    asyncHandler(async (req, res) => {

        const {
            customer_id = null,
            items,
            payment_method = "CASH",
            points_to_use = 0
        } = req.body;

        if (!items?.length)
            return bad(
                res,
                400,
                "Chưa có sản phẩm"
            );

        const c = await pool.getConnection();

        try {
            await c.beginTransaction();

            let sub = 0,
                ps = [];

            for (const it of items) {
                const [rows] = await c.execute(
                    "SELECT * FROM products WHERE product_id=? FOR UPDATE",
                    [it.product_id]
                );

                const p = rows[0];

                if (
                    !p ||
                    p.stock_quantity < it.quantity
                )
                    throw new Error(
                        "Sản phẩm không đủ tồn kho"
                    );

                if (it.price != null && Number(it.price) !== Number(p.sale_price)) {
                    await c.rollback();
                    return bad(res, 409, "Giá sản phẩm đã thay đổi. Vui lòng tải lại trang và lập lại hóa đơn.");
                }

                sub +=
                    Number(p.sale_price) *
                    it.quantity;

                ps.push({
                    ...p,
                    quantity: it.quantity
                });
            }

            let customer = null;
            let points = 0;

            if (customer_id) {
                const [[cp]] = await c.query(
                    "SELECT cp.*, u.phone, u.full_name FROM customer_profiles cp JOIN users u ON u.user_id=cp.customer_id WHERE cp.customer_id=? FOR UPDATE",
                    [customer_id]
                );

                customer = cp;
                points = Number(points_to_use);
                if (!cp || !Number.isSafeInteger(points) || points < 0 ||
                    points > cp.loyalty_points || points * 1000 > sub) {
                    await c.rollback();
                    return bad(res, 400, "Vui lòng kiểm tra lại hội viên và số điểm sử dụng.");
                }
            }

            const total = Math.max(
                0,
                sub - points * 1000
            );

            const earn = customer_id ? Math.floor(total / 10000) : null;
            const bal = customer ? Number(customer.loyalty_points) - points : null;
            const final = customer ? bal + earn : null;
            const cash = req.body.cash_received;
            if (payment_method === "CASH" && cash !== undefined &&
                (!Number.isSafeInteger(cash) || cash < total)) {
                await c.rollback();
                return bad(res, 400, "Số tiền khách đưa không hợp lệ hoặc chưa đủ.");
            }

            const code = `POS-${Date.now()}`;

            const [o] = await c.execute(
                `INSERT INTO orders(
                    order_code,
                    customer_id,
                    cashier_id, recipient_name, recipient_phone,
                    order_channel,
                    order_status,
                    payment_status,
                    subtotal_amount,
                    points_discount, points_balance_after,
                    total_amount,
                    confirmed_at,
                    completed_at
                 )
                 VALUES(
                    ?,
                    ?,
                    ?,
                    ?, ?, 'POS',
                    'COMPLETED',
                    'PAID',
                    ?,
                    ?, ?, ?, NOW(),
                    NOW()
                 )`,
                [
                    code,
                    customer_id,
                    req.user.user_id, customer?.full_name ?? null, customer?.phone ?? null,
                    sub,
                    points * 1000, final,
                    total
                ]
            );

            for (const p of ps) {
                await c.execute(
                    `INSERT INTO order_items(
                        order_id,
                        product_id,
                        sku_snapshot,
                        product_name_snapshot,
                        unit_price,
                        quantity,
                        line_total
                     )
                     VALUES(?,?,?,?,?,?,?)`,
                    [
                        o.insertId,
                        p.product_id,
                        p.sku,
                        p.product_name,
                        p.sale_price,
                        p.quantity,
                        Number(p.sale_price) * p.quantity
                    ]
                );

                await c.execute(
                    "UPDATE products SET stock_quantity=stock_quantity-? WHERE product_id=?",
                    [
                        p.quantity,
                        p.product_id
                    ]
                );

                await c.execute(
                    `INSERT INTO inventory_transactions(
                        product_id,
                        transaction_type,
                        quantity_change,
                        reference_type,
                        reference_id,
                        note,
                        created_by
                     )
                     VALUES(?,'SALE',?,'ORDER',?,'Ban hang tai quay',?)`,
                    [
                        p.product_id,
                        -p.quantity,
                        o.insertId,
                        req.user.user_id
                    ]
                );
            }

            await c.execute(
                "INSERT INTO payments(order_id,payment_method,amount,cash_received,payment_status,paid_at,transaction_code) VALUES(?,?,?,?,'SUCCESS',NOW(),?)",
                [
                    o.insertId,
                    payment_method,
                    total,
                    payment_method === "CASH" ? cash ?? null : null,
                    `${payment_method}-${Date.now()}`
                ]
            );

            if (customer_id) {
                await c.execute(
                    "UPDATE customer_profiles SET loyalty_points=loyalty_points-?+?,total_spent=total_spent+? WHERE customer_id=?",
                    [
                        points,
                        earn,
                        total,
                        customer_id
                    ]
                );

                if (points)
                    await c.execute(
                        `INSERT INTO loyalty_transactions(
                            customer_id,
                            order_id,
                            transaction_type,
                            points,
                            balance_after,
                            description,
                            created_by
                         )
                         VALUES(?,?, 'REDEEM',?,?,?,?)`,
                        [
                            customer_id,
                            o.insertId,
                            -points,
                            bal,
                            "Su dung diem",
                            req.user.user_id
                        ]
                    );

                if (earn)
                    await c.execute(
                        `INSERT INTO loyalty_transactions(
                            customer_id,
                            order_id,
                            transaction_type,
                            points,
                            balance_after,
                            description,
                            created_by
                         )
                         VALUES(?,?, 'EARN',?,?,?,?)`,
                        [
                            customer_id,
                            o.insertId,
                            earn,
                            final,
                            "Cong diem mua hang",
                            req.user.user_id
                        ]
                    );
            }

            await c.commit();

            ok(
                res,
                {
                    order_id: o.insertId,
                    order_code: code,
                    phone: customer?.phone ?? null,
                    earned_points: earn,
                    used_points: customer ? points : null,
                    points_balance_after: final,
                    paid_at: new Date().toISOString(),
                    total
                },
                "Đã thanh toán tại quầy"
            );

        } catch (e) {
            await c.rollback();
            throw e;
        } finally {
            c.release();
        }
    })
);

export default r;