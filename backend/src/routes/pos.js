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

                sub +=
                    Number(p.sale_price) *
                    it.quantity;

                ps.push({
                    ...p,
                    quantity: it.quantity
                });
            }

            let points = 0;

            if (customer_id) {
                const [[cp]] = await c.query(
                    "SELECT * FROM customer_profiles WHERE customer_id=? FOR UPDATE",
                    [customer_id]
                );

                points = Math.min(
                    Number(points_to_use || 0),
                    Number(cp?.loyalty_points || 0)
                );
            }

            const total = Math.max(
                0,
                sub - points * 1000
            );

            const code = `POS-${Date.now()}`;

            const [o] = await c.execute(
                `INSERT INTO orders(
                    order_code,
                    customer_id,
                    cashier_id,
                    order_channel,
                    order_status,
                    payment_status,
                    subtotal_amount,
                    points_discount,
                    total_amount,
                    confirmed_at,
                    completed_at
                 )
                 VALUES(
                    ?,
                    ?,
                    ?,
                    'POS',
                    'COMPLETED',
                    'PAID',
                    ?,
                    ?,
                    ?,
                    NOW(),
                    NOW()
                 )`,
                [
                    code,
                    customer_id,
                    req.user.user_id,
                    sub,
                    points * 1000,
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
                "INSERT INTO payments(order_id,payment_method,amount,payment_status,paid_at,transaction_code) VALUES(?,?,?,'SUCCESS',NOW(),?)",
                [
                    o.insertId,
                    payment_method,
                    total,
                    `${payment_method}-${Date.now()}`
                ]
            );

            if (customer_id) {
                const [[cp]] = await c.query(
                    "SELECT loyalty_points FROM customer_profiles WHERE customer_id=? FOR UPDATE",
                    [customer_id]
                );

                const bal = Math.max(
                    0,
                    Number(cp.loyalty_points) - points
                );

                const earn = Math.floor(
                    total / 10000
                );

                const final = bal + earn;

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