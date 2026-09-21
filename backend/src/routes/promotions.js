import { Router } from "express";
import { query } from "../db.js";
import {
    authenticate,
    requireRoles
} from "../middleware/auth.js";
import {
    asyncHandler,
    ok
} from "../utils/http.js";

const r = Router();

r.get(
    "/",
    asyncHandler(
        async (req, res) =>
            ok(
                res,
                await query(
                    "SELECT p.*,u.full_name creator_name FROM promotions p JOIN users u ON u.user_id=p.created_by ORDER BY p.start_at DESC"
                )
            )
    )
);

r.post(
    "/",
    authenticate,
    requireRoles("CS_MANAGER"),
    asyncHandler(async (req, res) => {

        const {
            promotion_code,
            promotion_name,
            description,
            promotion_type,
            discount_value,
            max_discount_amount,
            minimum_order_amount,
            start_at,
            end_at,
            usage_limit,
            usage_per_customer,
            member_tier_required,
            status = "ACTIVE"
        } = req.body;

        const x = await query(
            `INSERT INTO promotions(
                promotion_code,
                promotion_name,
                description,
                promotion_type,
                discount_value,
                max_discount_amount,
                minimum_order_amount,
                start_at,
                end_at,
                usage_limit,
                usage_per_customer,
                member_tier_required,
                status,
                created_by
             )
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [
                promotion_code,
                promotion_name,
                description || null,
                promotion_type,
                discount_value || null,
                max_discount_amount || null,
                minimum_order_amount || 0,
                start_at,
                end_at,
                usage_limit || null,
                usage_per_customer || null,
                member_tier_required || null,
                status,
                req.user.user_id
            ]
        );

        ok(
            res,
            {
                promotion_id: x.insertId
            },
            "Đã tạo chương trình"
        );
    })
);

r.put(
    "/:id",
    authenticate,
    requireRoles("CS_MANAGER"),
    asyncHandler(async (req, res) => {

        const {
            promotion_name,
            description,
            promotion_type,
            discount_value,
            max_discount_amount,
            minimum_order_amount,
            start_at,
            end_at,
            usage_limit,
            usage_per_customer,
            member_tier_required,
            status
        } = req.body;

        await query(
            `UPDATE promotions
             SET
                promotion_name=?,
                description=?,
                promotion_type=?,
                discount_value=?,
                max_discount_amount=?,
                minimum_order_amount=?,
                start_at=?,
                end_at=?,
                usage_limit=?,
                usage_per_customer=?,
                member_tier_required=?,
                status=?
             WHERE promotion_id=?`,
            [
                promotion_name,
                description || null,
                promotion_type,
                discount_value || null,
                max_discount_amount || null,
                minimum_order_amount || 0,
                start_at,
                end_at,
                usage_limit || null,
                usage_per_customer || null,
                member_tier_required || null,
                status,
                req.params.id
            ]
        );

        ok(
            res,
            null,
            "Đã cập nhật chương trình"
        );
    })
);

r.delete(
    "/:id",
    authenticate,
    requireRoles("CS_MANAGER"),
    asyncHandler(async (req, res) => {

        await query(
            "UPDATE promotions SET status='INACTIVE' WHERE promotion_id=?",
            [req.params.id]
        );

        ok(
            res,
            null,
            "Đã vô hiệu hóa chương trình"
        );
    })
);

export default r;