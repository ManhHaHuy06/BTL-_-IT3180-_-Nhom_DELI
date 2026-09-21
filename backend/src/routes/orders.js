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

        if (status) {
            where.push("o.order_status=?");
            p.push(status);
        }

        if (channel) {
            where.push("o.order_channel=?");
            p.push(channel);
        }

        const rows = await query(
            `SELECT
                o.*,
                u.full_name customer_name
             FROM orders o
             LEFT JOIN users u
                ON u.user_id=o.customer_id
             WHERE ${where.join(" AND ")}
             ORDER BY o.created_at DESC
             LIMIT 200`,
            p
        );

        ok(res, rows);
    })
);


r.get(
    "/:id",
    asyncHandler(async (req, res) => {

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
            recipient_name,
            recipient_phone,
            delivery_address,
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

        if (!Array.isArray(items) || !items.length)
            return bad(
                res,
                400,
                "Giỏ hàng trống"
            );

        const c = await pool.getConnection();

        try {
            await c.beginTransaction();

            let subtotal = 0,
                resolved = [];

            for (const it of items) {
                const [rows] = await c.execute(
                    "SELECT * FROM products WHERE product_id=? FOR UPDATE",
                    [it.product_id]
                );

                const p = rows[0];

                if (
                    !p ||
                    p.status !== "ACTIVE" ||
                    it.quantity < 1 ||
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

            let promo = 0,
                promoRow = null;

            if (promotion_code) {
                const [pr] = await c.execute(
                    `SELECT *
                     FROM promotions
                     WHERE promotion_code=?
                       AND status='ACTIVE'
                       AND start_at<=NOW()
                       AND end_at>=NOW()
                     LIMIT 1`,
                    [promotion_code]
                );

                promoRow = pr[0];

                if (!promoRow)
                    throw new Error(
                        "Mã khuyến mãi không hợp lệ"
                    );

                if (
                    subtotal <
                    Number(promoRow.minimum_order_amount)
                )
                    throw new Error(
                        "Đơn hàng chưa đạt giá trị tối thiểu"
                    );

                if (
                    promoRow.promotion_type === "PERCENT"
                )
                    promo = Math.min(
                        subtotal *
                            Number(promoRow.discount_value) /
                            100,
                        Number(
                            promoRow.max_discount_amount ||
                            Infinity
                        )
                    );
                else if (
                    promoRow.promotion_type === "FIXED_AMOUNT"
                )
                    promo = Math.min(
                        subtotal,
                        Number(promoRow.discount_value)
                    );
            }

            const profile = (
                await c.query(
                    "SELECT * FROM customer_profiles WHERE customer_id=? FOR UPDATE",
                    [req.user.user_id]
                )
            )[0][0];

            const pts = Math.max(
                0,
                Math.min(
                    Number(points_to_use || 0),
                    Number(profile.loyalty_points)
                )
            );

            const pointDiscount = pts * 1000;

            const shipping =
                promoRow?.promotion_type === "FREE_SHIPPING"
                    ? 0
                    : 30000;

            const total = Math.max(
                0,
                subtotal - promo - pointDiscount + shipping
            );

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
                    payment_method ? "PENDING" : "UNPAID",
                    recipient_name,
                    recipient_phone,
                    delivery_address,
                    subtotal,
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
                        promo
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

            await c.execute(
                "UPDATE carts SET status='CHECKED_OUT' WHERE customer_id=? AND status='ACTIVE'",
                [req.user.user_id]
            );

            await c.commit();

            ok(
                res,
                {
                    order_id: o.insertId,
                    order_code: code,
                    total_amount: total
                },
                "Tạo đơn hàng thành công"
            );

        } catch (e) {
            await c.rollback();
            throw e;
        } finally {
            c.release();
        }
    })
);


r.post(
    "/:id/pay",
    asyncHandler(async (req, res) => {

        const c = await pool.getConnection();

        try {

            await c.beginTransaction();


            // =====================================================
            // 1. LẤY ĐƠN HÀNG
            // =====================================================

            const [orderRows] = await c.query(
                `SELECT *
                 FROM orders
                 WHERE order_id=?
                 FOR UPDATE`,
                [req.params.id]
            );

            const o = orderRows[0];

            if (!o) {
                return bad(
                    res,
                    404,
                    "Không tìm thấy đơn"
                );
            }


            // =====================================================
            // 2. KIỂM TRA QUYỀN
            // =====================================================

            if (
                req.user.roles.includes("CUSTOMER") &&
                o.customer_id !== req.user.user_id
            ) {
                return bad(
                    res,
                    403,
                    "Không có quyền"
                );
            }


            // =====================================================
            // 3. THANH TOÁN
            // =====================================================

            await c.execute(
                `UPDATE payments
                 SET
                    payment_status='SUCCESS',
                    paid_at=NOW(),
                    transaction_code=?
                 WHERE order_id=?
                   AND payment_status='PENDING'`,
                [
                    `DEMO-${Date.now()}`,
                    o.order_id
                ]
            );


            // =====================================================
            // 4. CẬP NHẬT ĐƠN ĐÃ THANH TOÁN
            // =====================================================

            await c.execute(
                `UPDATE orders
                 SET
                    payment_status='PAID',
                    order_status='CONFIRMED',
                    confirmed_at=NOW()
                 WHERE order_id=?`,
                [o.order_id]
            );


            // =====================================================
            // 5. LƯU LỊCH SỬ
            // =====================================================

            await c.execute(
                `INSERT INTO order_status_histories(
                    order_id,
                    old_status,
                    new_status,
                    note,
                    updated_by
                 )
                 VALUES(
                    ?,
                    'PENDING_PAYMENT',
                    'CONFIRMED',
                    'Thanh toan thanh cong',
                    ?
                 )`,
                [
                    o.order_id,
                    req.user.user_id
                ]
            );


            // =====================================================
            // 6. TÌM SHIPPER ACTIVE
            // =====================================================

            const [shipperRows] = await c.query(`
                SELECT
                    u.user_id,
                    u.full_name,
                    u.email,
                    COUNT(
                        CASE
                            WHEN d.delivery_status IN (
                                'ASSIGNED',
                                'PICKED_UP',
                                'DELIVERING'
                            )
                            THEN 1
                        END
                    ) AS current_deliveries
                FROM users u

                INNER JOIN user_roles ur
                    ON ur.user_id = u.user_id

                INNER JOIN roles r
                    ON r.role_id = ur.role_id

                LEFT JOIN deliveries d
                    ON d.delivery_staff_id = u.user_id

                WHERE r.role_code = 'DELIVERY_STAFF'
                  AND u.status = 'ACTIVE'

                GROUP BY
                    u.user_id,
                    u.full_name,
                    u.email

                ORDER BY
                    current_deliveries ASC,
                    u.user_id ASC

                LIMIT 1
            `);


            // =====================================================
            // 7. KIỂM TRA CÓ SHIPPER HAY KHÔNG
            // =====================================================

            console.log(
                "AUTO ASSIGN - SHIPPER FOUND:",
                shipperRows
            );

            if (shipperRows.length === 0) {
                throw new Error(
                    "Không tìm thấy shipper ACTIVE"
                );
            }

            const shipper = shipperRows[0];

            const shipperId = shipper.user_id;

            console.log(
                "AUTO ASSIGN - ORDER:",
                o.order_id,
                "SHIPPER:",
                shipperId,
                shipper.full_name
            );


            // =====================================================
            // 8. TẠO DELIVERY VÀ GÁN SHIPPER
            // =====================================================

            const [deliveryResult] = await c.execute(
                `INSERT INTO deliveries(
                    order_id,
                    delivery_staff_id,
                    delivery_status,
                    assigned_at
                 )
                 VALUES(
                    ?,
                    ?,
                    'ASSIGNED',
                    NOW()
                 )`,
                [
                    o.order_id,
                    shipperId
                ]
            );

            console.log(
                "AUTO ASSIGN - DELIVERY CREATED:",
                deliveryResult.insertId
            );


            // =====================================================
            // 9. ĐƠN SẴN SÀNG GIAO
            // =====================================================

            await c.execute(
                `UPDATE orders
                 SET order_status='READY_FOR_DELIVERY'
                 WHERE order_id=?`,
                [o.order_id]
            );


            // =====================================================
            // 10. LƯU LỊCH SỬ ASSIGNED
            // =====================================================

            await c.execute(
                `INSERT INTO delivery_status_histories(
                    delivery_id,
                    status,
                    note,
                    updated_by
                 )
                 VALUES(
                    ?,
                    'ASSIGNED',
                    ?,
                    ?
                 )`,
                [
                    deliveryResult.insertId,
                    `He thong tu dong phan cong cho ${shipper.full_name}`,
                    req.user.user_id
                ]
            );


            // =====================================================
            // 11. COMMIT
            // =====================================================

            await c.commit();

            console.log(
                "AUTO ASSIGN SUCCESS - ORDER:",
                o.order_id,
                "SHIPPER:",
                shipper.full_name
            );

            ok(
                res,
                {
                    order_id: o.order_id,
                    delivery_id: deliveryResult.insertId,
                    delivery_staff_id: shipperId,
                    delivery_staff_name: shipper.full_name,
                    delivery_status: "ASSIGNED"
                },
                "Thanh toán thành công và đã tự động phân công shipper"
            );

        } catch (e) {

            await c.rollback();

            console.error(
                "AUTO ASSIGN ERROR:",
                e
            );

            throw e;

        } finally {
            c.release();
        }
    })
);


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

        const o = (
            await query(
                "SELECT order_status FROM orders WHERE order_id=?",
                [req.params.id]
            )
        )[0];

        if (!o)
            return bad(
                res,
                404,
                "Không tìm thấy đơn"
            );

        await query(
            "UPDATE orders SET order_status=?,completed_at=IF(?='COMPLETED',NOW(),completed_at) WHERE order_id=?",
            [
                status,
                status,
                req.params.id
            ]
        );

        await query(
            "INSERT INTO order_status_histories(order_id,old_status,new_status,note,updated_by) VALUES(?,?,?,?,?)",
            [
                req.params.id,
                o.order_status,
                status,
                note || null,
                req.user.user_id
            ]
        );

        ok(
            res,
            null,
            "Đã cập nhật trạng thái"
        );
    })
);


export default r;