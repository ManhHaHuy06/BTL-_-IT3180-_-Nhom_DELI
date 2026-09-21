import { Router } from "express";
import { query } from "../db.js";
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
    "/products/:id",
    asyncHandler(async (req, res) =>
        ok(
            res,
            await query(
                `SELECT
                    pr.*,
                    u.full_name
                 FROM product_reviews pr
                 JOIN users u
                    ON u.user_id=pr.customer_id
                 WHERE pr.product_id=?
                   AND pr.status='APPROVED'
                 ORDER BY pr.created_at DESC`,
                [req.params.id]
            )
        )
    )
);

r.post(
    "/products",
    asyncHandler(async (req, res) => {

        const {
            product_id,
            order_item_id,
            rating,
            comment
        } = req.body;

        const x = await query(
            "INSERT INTO product_reviews(product_id,customer_id,order_item_id,rating,comment) VALUES(?,?,?,?,?)",
            [
                product_id,
                req.user.user_id,
                order_item_id,
                rating,
                comment || null
            ]
        );

        ok(
            res,
            {
                id: x.insertId
            },
            "Đã gửi đánh giá sản phẩm"
        );
    })
);

r.post(
    "/orders",
    asyncHandler(async (req, res) => {

        const {
            order_id,
            rating,
            comment
        } = req.body;

        const x = await query(
            "INSERT INTO order_reviews(order_id,customer_id,rating,comment) VALUES(?,?,?,?)",
            [
                order_id,
                req.user.user_id,
                rating,
                comment || null
            ]
        );

        ok(
            res,
            {
                id: x.insertId
            },
            "Đã gửi đánh giá đơn hàng"
        );
    })
);

r.get(
    "/pending",
    asyncHandler(async (req, res) => {

        const rows = await query(
            `SELECT
                oi.order_item_id,
                oi.order_id,
                oi.product_id,
                oi.product_name_snapshot,
                p.order_code
             FROM order_items oi
             JOIN orders p
                ON p.order_id=oi.order_id
             LEFT JOIN product_reviews pr
                ON pr.order_item_id=oi.order_item_id
                AND pr.customer_id=?
             WHERE p.customer_id=?
               AND p.order_status IN ('DELIVERED','COMPLETED')
               AND pr.product_review_id IS NULL`,
            [
                req.user.user_id,
                req.user.user_id
            ]
        );

        ok(
            res,
            rows
        );
    })
);

r.get(
    "/moderation",
    requireRoles("CS_MANAGER"),
    asyncHandler(async (req, res) =>
        ok(
            res,
            await query(
                `SELECT
                    pr.*,
                    p.product_name,
                    u.full_name
                 FROM product_reviews pr
                 JOIN products p
                    ON p.product_id=pr.product_id
                 JOIN users u
                    ON u.user_id=pr.customer_id
                 ORDER BY pr.created_at DESC`
            )
        )
    )
);

r.patch(
    "/products/:id/status",
    requireRoles("CS_MANAGER"),
    asyncHandler(async (req, res) => {

        await query(
            "UPDATE product_reviews SET status=? WHERE product_review_id=?",
            [
                req.body.status,
                req.params.id
            ]
        );

        ok(
            res,
            null,
            "Đã cập nhật đánh giá"
        );
    })
);

export default r;