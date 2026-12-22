import { refundCancelledOrder } from "../cancellation.js";
import { orderChanged } from "../supportRealtime.js";
import { eligibleOffers, SHIPPING_FEE, POINT_VALUE, EARN_UNIT } from "../checkout.js";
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

r.use(authenticate);


r.get(
    "/",
    asyncHandler(async (req, res) => {

        const { status, channel } = req.query;

        let where = ["1=1"],
            p = [];

        if (req.user.roles.includes("CUSTOMER")) {
            where.push("o.customer_id=?");
            p.push(req.user.user_id);
        }

        if (req.user.roles.includes("DELIVERY_STAFF")) {
            where.push("d.delivery_staff_id=? AND d.delivery_status <> 'CANCELLED'");
            p.push(req.user.user_id);
        }

        if (status) {
            where.push("o.order_status=?");
            p.push(status);
        }

        if (channel) {
            where.push("o.order_channel=?");
            p.push(channel);
        }

        const { code, buyer, date, hour, page } = req.query;
        const paged = page !== undefined;
        if (paged && !/^[1-9]\d{0,5}$/.test(page))
            return bad(res, 400, "Số trang không hợp lệ.");
        if (code) {
            where.push("LOCATE(?, o.order_code) > 0");
            p.push(String(code).trim());
        }
        if (buyer) {
            const term = String(buyer).trim();
            const phone = term.replace(/[\s.()-]/g, "");
            if (/^\+?\d+$/.test(phone)) {
                where.push("(LOCATE(?, o.recipient_phone) > 0 OR LOCATE(?, u.phone) > 0)");
                p.push(phone, phone);
            } else {
                where.push("(LOCATE(?, u.full_name) > 0 OR LOCATE(?, o.recipient_name) > 0)");
                p.push(term, term);
            }
        }
        if (date) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad(res, 400, "Ngày mua không hợp lệ.");
            where.push("o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)");
            p.push(date, date);
        }
        if (hour !== undefined && hour !== "") {
            if (!/^([01]?\d|2[0-3])$/.test(hour)) return bad(res, 400, "Giờ mua không hợp lệ.");
            where.push("HOUR(o.created_at) = ?");
            p.push(Number(hour));
        }

        const source = `FROM orders o LEFT JOIN users u ON u.user_id=o.customer_id LEFT JOIN deliveries d ON d.order_id=o.order_id
                        WHERE ${where.join(" AND ")}`;
        const pageSize = 50;
        const limit = paged ? `${pageSize} OFFSET ${(Number(page) - 1) * pageSize}` : "200";
        const rows = await query(
            `SELECT o.*, u.full_name customer_name, u.phone customer_phone, d.delivery_status, d.picked_up_at
             ${source} ORDER BY o.created_at DESC, o.order_id DESC LIMIT ${limit}`, p
        );
        if (!paged) return ok(res, rows);
        const [count] = await query(`SELECT COUNT(*) total ${source}`, p);
        ok(res, { items: rows, total: count.total, pageSize });
    })
);


r.get(
    "/:id",
    asyncHandler(async (req, res) => {
        if (req.user.roles.includes("DELIVERY_STAFF")) {
            const [order] = await query(
                `SELECT o.order_id, o.order_code, o.created_at, o.recipient_name, o.recipient_phone,
                        o.delivery_address, o.note, o.subtotal_amount, o.shipping_fee, o.promotion_discount,
                        o.points_discount, o.total_amount, o.payment_status, d.delivery_status, d.failure_reason
                 FROM orders o JOIN deliveries d ON d.order_id=o.order_id
                 WHERE o.order_id=? AND d.delivery_staff_id=? AND d.delivery_status <> 'CANCELLED'`,
                [req.params.id, req.user.user_id]
            );
            if (!order) return bad(res, 404, "Đơn giao không còn trong danh sách của bạn.");
            const items = await query(
                "SELECT order_item_id,product_name_snapshot,quantity,unit_price,line_total FROM order_items WHERE order_id=? ORDER BY order_item_id",
                [order.order_id]
            );
            return ok(res, { order, items });
        }


        const o = (
            await query(
                `SELECT
                    o.*,
                    u.full_name customer_name
                 FROM orders o
                 LEFT JOIN users u
                    ON u.user_id=o.customer_id
                 WHERE o.order_id=?`,
                [req.params.id]
            )
        )[0];

        if (!o)
            return bad(
                res,
                404,
                "Không tìm thấy đơn hàng"
            );

        if (
            req.user.roles.includes("CUSTOMER") &&
            o.customer_id !== req.user.user_id
        )
            return bad(
                res,
                403,
                "Không có quyền"
            );

        const items = await query(
            "SELECT * FROM order_items WHERE order_id=?",
            [req.params.id]
        );

        const hist = await query(
            "SELECT * FROM order_status_histories WHERE order_id=? ORDER BY created_at",
            [req.params.id]
        );

        const payments = await query(
            "SELECT * FROM payments WHERE order_id=? ORDER BY created_at",
            [req.params.id]
        );

        const delivery = (
            await query(
                "SELECT d.*,u.full_name delivery_staff_name FROM deliveries d LEFT JOIN users u ON u.user_id=d.delivery_staff_id WHERE d.order_id=?",
                [req.params.id]
            )
        )[0] || null;

        ok(res, {
            order: o,
            items,
            histories: hist,
            payments,
            delivery
        });
    })
);


r.post(
    "/",
    asyncHandler(async (req, res) => {

        const {
            items,
            cart_id, address_id,
            expected_total,
            note,
            payment_method = "ONLINE_GATEWAY",
            promotion_code,
            points_to_use = 0
        } = req.body;

        if (!req.user.roles.includes("CUSTOMER"))
            return bad(
                res,
                403,
                "Chỉ khách hàng được tạo đơn online"
            );

        if (payment_method !== "ONLINE_GATEWAY")
            return bad(res, 400, "Đơn online chỉ hỗ trợ thanh toán demo.");

        if (!Array.isArray(items) || !items.length)
            return bad(
                res,
                400,
                "Giỏ hàng trống"
            );

        const c = await pool.getConnection();

        try {
            await c.beginTransaction();

            const [[cart]] = await c.execute(
                "SELECT cart_id FROM carts WHERE cart_id=? AND customer_id=? AND status='ACTIVE' FOR UPDATE",
                [cart_id ?? null, req.user.user_id]
            );
            if (!cart) {
                await c.rollback();
                return bad(res, 409, "Giỏ hàng đã được xử lý. Vui lòng kiểm tra lại đơn hàng.");
            }
            const [lines] = await c.execute(
                "SELECT product_id, quantity FROM cart_items WHERE cart_id=? ORDER BY product_id FOR UPDATE",
                [cart_id]
            );
            const quantities = new Map(items.map(i => [i.product_id, i.quantity]));
            if (lines.length !== items.length || lines.some(i => quantities.get(i.product_id) !== i.quantity)) {
                await c.rollback();
                return bad(res, 409, "Giỏ hàng đã thay đổi. Vui lòng kiểm tra lại trước khi thanh toán.");
            }
            const [[address]] = await c.execute(
                `SELECT u.full_name, u.phone, a.address_line, a.ward, a.district, a.province
                 FROM customer_addresses a JOIN users u ON u.user_id=a.customer_id
                 WHERE a.address_id=? AND a.customer_id=? FOR UPDATE`,
                [address_id ?? null, req.user.user_id]
            );
            if (!address || !address.phone?.trim()) {
                await c.rollback();
                return bad(res, 400, "Vui lòng chọn địa chỉ đã lưu và kiểm tra số điện thoại tài khoản.");
            }
            const delivery_address = [address.address_line, address.ward, address.district, address.province]
                .filter(Boolean).join(", ");
            let subtotal = 0,
                resolved = [];

            for (const it of lines) {
                const [rows] = await c.execute(
                    "SELECT * FROM products WHERE product_id=? FOR UPDATE",
                    [it.product_id]
                );

                const p = rows[0];

                if (
                    !p ||
                    p.status !== "ACTIVE" ||
                    !Number.isSafeInteger(it.quantity) || it.quantity < 1 ||
                    it.quantity > p.stock_quantity
                )
                    throw new Error(
                        `Sản phẩm ${it.product_id} không đủ tồn kho`
                    );

                subtotal += Number(p.sale_price) * it.quantity;

                resolved.push({
                    ...p,
                    quantity: it.quantity
                });
            }

            const [[profile]] = await c.execute(
                "SELECT * FROM customer_profiles WHERE customer_id=? FOR UPDATE", [req.user.user_id]
            );
            const [promoRow] = promotion_code
                ? await eligibleOffers(c, profile, resolved, subtotal, promotion_code) : [];
            if (promotion_code && !promoRow) {
                await c.rollback();
                return bad(res, 409, "Mã khuyến mãi không còn áp dụng cho giỏ hàng này.");
            }
            const promo = promoRow?.discount ?? 0;
            const shipping = promoRow?.shipping ?? SHIPPING_FEE;
            const payable = subtotal - promo + shipping;
            const maxPoints = Math.min(profile.loyalty_points, Math.floor(payable / POINT_VALUE));
            const pts = Number(points_to_use);
            if (!Number.isSafeInteger(pts) || pts < 0 || pts > maxPoints) {
                await c.rollback();
                return bad(res, 400, `Bạn chỉ có thể dùng từ 0 đến ${maxPoints} điểm.`);
            }
            const pointDiscount = pts * POINT_VALUE;
            const total = payable - pointDiscount;
            if (expected_total != null && expected_total !== total) {
                await c.rollback();
                return bad(res, 409, "Tổng tiền đã thay đổi. Vui lòng kiểm tra lại trước khi đặt hàng.");
            }
            const code =
                `ORD-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${Date.now().toString().slice(-6)}`;

            const [o] = await c.execute(
                `INSERT INTO orders(
                    order_code,
                    customer_id,
                    order_channel,
                    order_status,
                    payment_status,
                    recipient_name,
                    recipient_phone,
                    delivery_address,
                    subtotal_amount,
                    promotion_discount,
                    points_discount,
                    shipping_fee,
                    total_amount,
                    note
                 )
                 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
                [
                    code,
                    req.user.user_id,
                    "ONLINE",
                    "PENDING_PAYMENT",
                    "PENDING",
                    address.full_name, address.phone, delivery_address, subtotal,
                    promo,
                    pointDiscount,
                    shipping,
                    total,
                    note || null
                ]
            );

            for (const p of resolved) {
                await c.execute(
                    `INSERT INTO order_items(
                        order_id,
                        product_id,
                        sku_snapshot,
                        product_name_snapshot,
                        unit_price,
                        quantity,
                        discount_amount,
                        line_total
                     )
                     VALUES(?,?,?,?,?,?,?,?)`,
                    [
                        o.insertId,
                        p.product_id,
                        p.sku,
                        p.product_name,
                        p.sale_price,
                        p.quantity,
                        0,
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
                     VALUES(?,'SALE',?,'ORDER',?,'Ban hang online',?)`,
                    [
                        p.product_id,
                        -p.quantity,
                        o.insertId,
                        req.user.user_id
                    ]
                );
            }

            await c.execute(
                "INSERT INTO order_status_histories(order_id,new_status,note,updated_by) VALUES(?,'PENDING_PAYMENT','Tao don hang',?)",
                [
                    o.insertId,
                    req.user.user_id
                ]
            );

            if (promoRow)
                await c.execute(
                    "INSERT INTO order_promotion_usages(order_id,promotion_id,discount_amount) VALUES(?,?,?)",
                    [
                        o.insertId,
                        promoRow.promotion_id,
                        promoRow.savings
                    ]
                );

            if (pts) {
                const balance =
                    Number(profile.loyalty_points) - pts;

                await c.execute(
                    "UPDATE customer_profiles SET loyalty_points=? WHERE customer_id=?",
                    [
                        balance,
                        req.user.user_id
                    ]
                );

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
                        req.user.user_id,
                        o.insertId,
                        -pts,
                        balance,
                        `Su dung ${pts} diem`,
                        req.user.user_id
                    ]
                );
            }

            await c.execute(
                "INSERT INTO payments(order_id,payment_method,amount,payment_status) VALUES(?,?,?,'PENDING')",
                [
                    o.insertId,
                    payment_method,
                    total
                ]
            );

            const payment = await payAndAssign(c, {
                order_id: o.insertId, order_code: code, customer_id: req.user.user_id, total_amount: total
            });
            await c.execute("UPDATE carts SET status='CHECKED_OUT' WHERE cart_id=?", [cart_id]);
            await c.commit();
            orderChanged(req, payment.order_id, req.user.user_id, payment.delivery_staff_id);
            ok(res, { ...payment, order_code: code, total_amount: total }, "Thanh toán demo thành công.");
        } catch (e) {
            await c.rollback();
            throw e;
        } finally {
            c.release();
        }
    })
);


function awaitingPayment(order) {
    return order.order_channel === "ONLINE" &&
        order.order_status === "PENDING_PAYMENT" &&
        ["PENDING", "UNPAID"].includes(order.payment_status);
}

r.post("/:id/cancel", requireRoles("CUSTOMER"), asyncHandler(async (req, res) => {
    const reason = typeof req.body?.cancel_reason === "string" ? req.body.cancel_reason.trim() : "";
    if (!reason || reason.length > 255)
        return bad(res, 400, "Vui lòng nhập lý do hủy đơn từ 1 đến 255 ký tự.");
    const customerId = req.user.user_id;
    const c = await pool.getConnection();
    try {
        await c.beginTransaction();
        // Pickup and cancellation lock the order first, then its delivery.
        const [[order]] = await c.execute(
            "SELECT * FROM orders WHERE order_id=? AND customer_id=? FOR UPDATE",
            [req.params.id, customerId]
        );
        if (!order) {
            await c.rollback();
            return bad(res, 404, "Không tìm thấy đơn hàng của bạn.");
        }
        const id = order.order_id;
        const [[delivery]] = await c.execute(
            "SELECT * FROM deliveries WHERE order_id=? FOR UPDATE", [id]
        );
        if (order.order_channel !== "ONLINE" || order.payment_status !== "PAID" ||
            order.order_status !== "READY_FOR_DELIVERY" || delivery?.delivery_status !== "ASSIGNED" ||
            delivery.picked_up_at) {
            await c.rollback();
            return bad(res, 409, "Chỉ được hủy đơn đang chuẩn bị giao hàng trước khi shipper nhận hàng.");
        }
        if (!await refundCancelledOrder(c, order)) {
            await c.rollback();
            return bad(res, 409, "Không tìm thấy giao dịch đã thanh toán hợp lệ.");
        }
        const [items] = await c.execute(
            "SELECT product_id, quantity FROM order_items WHERE order_id=? ORDER BY product_id", [id]
        );
        for (const item of items) {
            await c.execute("UPDATE products SET stock_quantity=stock_quantity+? WHERE product_id=?",
                [item.quantity, item.product_id]);
            await c.execute(
                `INSERT INTO inventory_transactions
                    (product_id,transaction_type,quantity_change,reference_type,reference_id,note,created_by)
                 VALUES(?,'CANCEL_ORDER',?,'ORDER',?,'Hoàn kho khi khách hủy đơn',?)`,
                [item.product_id, item.quantity, id, customerId]
            );
        }

        const [[ledger]] = await c.execute(
            `SELECT SUM(IF(transaction_type='REDEEM',-points,0)) redeemed,
                    SUM(IF(transaction_type='EARN',points,0)) earned
             FROM loyalty_transactions WHERE order_id=? AND customer_id=?`, [id, customerId]
        );
        const [[profile]] = await c.execute(
            "SELECT loyalty_points FROM customer_profiles WHERE customer_id=? FOR UPDATE", [customerId]
        );
        const points = Number(ledger.redeemed || 0);
        const restored = Number(profile.loyalty_points) + points;
        const reversed = Math.min(restored, Number(ledger.earned || 0));
        await c.execute(
            `UPDATE customer_profiles SET loyalty_points=?,total_spent=GREATEST(0,total_spent-?)
             WHERE customer_id=?`, [restored - reversed, order.total_amount, customerId]
        );
        for (const [type, delta, balance, label] of [
            ["REFUND", points, restored, "Hoàn điểm đã sử dụng"],
            ["ADJUST", -reversed, restored - reversed, "Thu hồi điểm tích từ đơn đã hủy"]
        ]) {
            if (delta) await c.execute(
                `INSERT INTO loyalty_transactions
                 (customer_id,order_id,transaction_type,points,balance_after,description,created_by)
                 VALUES(?,?,?,?,?,?,?)`, [customerId, id, type, delta, balance, label, customerId]
            );
        }
        await c.execute("UPDATE deliveries SET delivery_status='CANCELLED' WHERE delivery_id=?", [delivery.delivery_id]);
        await c.execute(
            "INSERT INTO delivery_status_histories(delivery_id,status,note,updated_by) VALUES(?,'CANCELLED',?,?)",
            [delivery.delivery_id, reason, customerId]
        );
        await c.execute("UPDATE orders SET order_status='CANCELLED',cancel_reason=? WHERE order_id=?", [reason, id]);
        await c.execute(
            `INSERT INTO order_status_histories(order_id,old_status,new_status,note,updated_by)
             VALUES(?,'READY_FOR_DELIVERY','CANCELLED',?,?)`, [id, reason, customerId]
        );
        await c.commit();
        orderChanged(req, id, customerId, delivery.delivery_staff_id);
        ok(res, { order_id: id, refunded_points: points, reversed_points: reversed }, "Đã hủy và hoàn tiền demo.");
    } catch (err) {
        await c.rollback();
        throw err;
    } finally {
        c.release();
    }
}));

// The caller holds the order lock (or just inserted it) and owns the transaction.
async function payAndAssign(c, order) {
    const { order_id: id, customer_id: customer, total_amount: total } = order;
    const [payment] = await c.execute(
        `UPDATE payments SET payment_status='SUCCESS', paid_at=NOW(), transaction_code=?
         WHERE order_id=? AND payment_status='PENDING'`,
        [`DEMO-${id}-${Date.now()}`, id]
    );
    if (payment.affectedRows !== 1) throw new Error("Giao dịch không còn chờ thanh toán.");

    const [[shipper]] = await c.query(
        `SELECT u.user_id, u.full_name FROM users u
         JOIN user_roles ur ON ur.user_id=u.user_id JOIN roles r ON r.role_id=ur.role_id
         LEFT JOIN deliveries d ON d.delivery_staff_id=u.user_id
             AND d.delivery_status IN ('ASSIGNED','PICKED_UP','DELIVERING')
         WHERE r.role_code='DELIVERY_STAFF' AND u.status='ACTIVE'
         GROUP BY u.user_id,u.full_name ORDER BY COUNT(d.delivery_id),u.user_id LIMIT 1`
    );
    if (!shipper) throw new Error("Chưa có nhân viên giao hàng. Vui lòng thử lại sau.");

    const earned = Math.floor(Number(total) / EARN_UNIT);
    await c.execute(
        "UPDATE customer_profiles SET loyalty_points=loyalty_points+?,total_spent=total_spent+? WHERE customer_id=?",
        [earned, total, customer]
    );
    if (earned) {
        await c.execute(
            `INSERT INTO loyalty_transactions(customer_id,order_id,transaction_type,points,balance_after,description,created_by)
             SELECT customer_id,?,'EARN',?,loyalty_points,?,? FROM customer_profiles WHERE customer_id=?`,
            [id, earned, `Cộng điểm đơn ${order.order_code}`, customer, customer]
        );
    }
    await c.execute(
        "UPDATE orders SET payment_status='PAID', order_status='READY_FOR_DELIVERY', confirmed_at=NOW() WHERE order_id=?", [id]
    );
    const [delivery] = await c.execute(
        "INSERT INTO deliveries(order_id,delivery_staff_id,delivery_status,assigned_at) VALUES(?,?,'ASSIGNED',NOW())",
        [id, shipper.user_id]
    );
    await c.execute(
        `INSERT INTO order_status_histories(order_id,old_status,new_status,note,updated_by)
         VALUES(?,'PENDING_PAYMENT','CONFIRMED','Thanh toán demo thành công',?),
               (?,'CONFIRMED','READY_FOR_DELIVERY','Đã phân công giao hàng',?)`,
        [id, customer, id, customer]
    );
    await c.execute(
        "INSERT INTO delivery_status_histories(delivery_id,status,note,updated_by) VALUES(?,'ASSIGNED',?,?)",
        [delivery.insertId, `Đã phân công cho ${shipper.full_name}`, customer]
    );
    return { order_id: id, delivery_id: delivery.insertId, delivery_staff_id: shipper.user_id,
        delivery_staff_name: shipper.full_name, delivery_status: "ASSIGNED", earned_points: earned };
}

// Allow customers to finish existing orders created before single-step checkout.
r.post("/:id/pay", requireRoles("CUSTOMER"), asyncHandler(async (req, res) => {
    const c = await pool.getConnection();
    try {
        await c.beginTransaction();
        const [[order]] = await c.execute("SELECT * FROM orders WHERE order_id=? AND customer_id=? FOR UPDATE",
            [req.params.id, req.user.user_id]);
        if (!order || !awaitingPayment(order)) {
            await c.rollback();
            return bad(res, 409, "Đơn hàng không còn chờ thanh toán.");
        }
        const payment = await payAndAssign(c, order);
        await c.commit();
        orderChanged(req, order.order_id, order.customer_id, payment.delivery_staff_id);
        ok(res, payment, "Thanh toán thành công.");
    } catch (err) {
        await c.rollback();
        throw err;
    } finally {
        c.release();
    }
}));

r.patch(
    "/:id/status",
    requireRoles(
        "CS_MANAGER",
        "DELIVERY_STAFF",
        "CS_AGENT"
    ),
    asyncHandler(async (req, res) => {

        const {
            status,
            note
        } = req.body;

        const allowed = [
            "CONFIRMED",
            "PREPARING",
            "READY_FOR_DELIVERY",
            "DELIVERING",
            "DELIVERED",
            "COMPLETED",
            "CANCELLED",
            "DELIVERY_FAILED"
        ];

        if (!allowed.includes(status))
            return bad(
                res,
                400,
                "Trạng thái không hợp lệ"
            );

        const c = await pool.getConnection();
        try {
            await c.beginTransaction();
            const [[order]] = await c.execute(
                "SELECT order_id,customer_id,order_status,payment_status FROM orders WHERE order_id=? FOR UPDATE",
                [req.params.id]
            );
            if (!order || order.order_status === "CANCELLED") {
                await c.rollback();
                return bad(res, order ? 409 : 404, order ? "Đơn đã hủy không thể cập nhật." : "Không tìm thấy đơn");
            }
            const [[delivery]] = await c.execute(
                "SELECT delivery_id,delivery_staff_id FROM deliveries WHERE order_id=? FOR UPDATE", [order.order_id]
            );
            if (req.user.roles.includes("DELIVERY_STAFF") && delivery?.delivery_staff_id !== req.user.user_id) {
                await c.rollback();
                return bad(res, 403, "Đơn hàng chưa được phân công cho bạn.");
            }
            if (status === "CANCELLED") {
                if (!await refundCancelledOrder(c, order)) {
                    await c.rollback();
                    return bad(res, 409, "Không tìm thấy giao dịch đã thanh toán hợp lệ.");
                }
                if (delivery) {
                    await c.execute("UPDATE deliveries SET delivery_status='CANCELLED' WHERE delivery_id=?", [delivery.delivery_id]);
                    await c.execute(
                        "INSERT INTO delivery_status_histories(delivery_id,status,note,updated_by) VALUES(?,'CANCELLED',?,?)",
                        [delivery.delivery_id, note || null, req.user.user_id]
                    );
                }
            }
            await c.execute("UPDATE orders SET order_status=?,completed_at=IF(?='COMPLETED',NOW(),completed_at) WHERE order_id=?",
                [status, status, order.order_id]);
            await c.execute(
                "INSERT INTO order_status_histories(order_id,old_status,new_status,note,updated_by) VALUES(?,?,?,?,?)",
                [order.order_id, order.order_status, status, note || null, req.user.user_id]
            );
            await c.commit();
            orderChanged(req, order.order_id, order.customer_id, delivery?.delivery_staff_id);
            ok(res, null, "Đã cập nhật trạng thái");
        } catch (err) {
            await c.rollback();
            throw err;
        } finally {
            c.release();
        }
    })
);

export default r;
