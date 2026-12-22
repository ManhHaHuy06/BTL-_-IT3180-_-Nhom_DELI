import { Router } from "express";
import { meetsTier, withRemainingUses } from "../checkout.js";
import { pool, query } from "../db.js";
import {
    authenticate,
    requireRoles
} from "../middleware/auth.js";
import {
    asyncHandler,
    ok
} from "../utils/http.js";

const r = Router();

r.get("/available", authenticate, requireRoles("CUSTOMER"), asyncHandler(async (req, res) => {
    const promos = await query(
        "SELECT * FROM promotions WHERE status='ACTIVE' AND NOW() BETWEEN start_at AND end_at ORDER BY start_at DESC, promotion_id DESC"
    );
    res.set("Cache-Control", "private, no-store");
    const [profile] = await query("SELECT membership_tier FROM customer_profiles WHERE customer_id=?", [req.user.user_id]);
    const available = await withRemainingUses(pool, promos, req.user.user_id);
    ok(res, available.map(p => ({
        ...p,
        meets_tier: meetsTier(profile?.membership_tier, p.member_tier_required)
    })));
}));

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