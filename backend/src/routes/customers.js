import { Router } from "express";
import { query, pool } from "../db.js";
import { authenticate, requireRoles } from "../middleware/auth.js";
import { asyncHandler, ok, bad } from "../utils/http.js";

const r = Router();

r.use(authenticate);

r.get(
    "/me",
    asyncHandler(async (req, res) => {
        const u = (
            await query(
                "SELECT user_id,email,phone,full_name,avatar_url,status FROM users WHERE user_id=?",
                [req.user.user_id]
            )
        )[0];

        const p = (
            await query(
                "SELECT * FROM customer_profiles WHERE customer_id=?",
                [req.user.user_id]
            )
        )[0];

        const a = await query(
            "SELECT * FROM customer_addresses WHERE customer_id=? ORDER BY is_default DESC,address_id DESC",
            [req.user.user_id]
        );

        ok(res, {
            user: u,
            profile: p,
            addresses: a
        });
    })
);

r.put(
    "/me",
    asyncHandler(async (req, res) => {
        const {
            full_name,
            phone,
            email,
            date_of_birth,
            gender
        } = req.body;

        await query(
            "UPDATE users SET full_name=?,phone=?,email=? WHERE user_id=?",
            [
                full_name,
                phone || null,
                email || null,
                req.user.user_id
            ]
        );

        await query(
            "UPDATE customer_profiles SET date_of_birth=?,gender=? WHERE customer_id=?",
            [
                date_of_birth || null,
                gender || null,
                req.user.user_id
            ]
        );

        ok(
            res,
            null,
            "Cập nhật thông tin thành công"
        );
    })
);

r.get(
    "/",
    requireRoles("CS_AGENT", "CS_MANAGER"),
    asyncHandler(async (req, res) => {
        const q = req.query.q || "";

        ok(
            res,
            await query(
                `SELECT 
                    u.user_id,
                    u.full_name,
                    u.email,
                    u.phone,
                    u.status,
                    cp.member_code,
                    cp.membership_tier,
                    cp.loyalty_points,
                    cp.total_spent,
                    cp.joined_at
                 FROM users u 
                 JOIN customer_profiles cp 
                    ON cp.customer_id=u.user_id
                 WHERE u.full_name LIKE ? 
                    OR u.email LIKE ? 
                    OR u.phone LIKE ? 
                    OR cp.member_code LIKE ?
                 ORDER BY u.full_name 
                 LIMIT 100`,
                [
                    `%${q}%`,
                    `%${q}%`,
                    `%${q}%`,
                    `%${q}%`
                ]
            )
        );
    })
);

r.get(
    "/:id",
    requireRoles("CS_AGENT", "CS_MANAGER"),
    asyncHandler(async (req, res) => {
        const user = (
            await query(
                "SELECT user_id,email,phone,full_name,avatar_url,status,created_at FROM users WHERE user_id=?",
                [req.params.id]
            )
        )[0];

        if (!user)
            return bad(
                res,
                404,
                "Không tìm thấy khách hàng"
            );

        const profile = (
            await query(
                "SELECT * FROM customer_profiles WHERE customer_id=?",
                [req.params.id]
            )
        )[0];

        const addresses = await query(
            "SELECT * FROM customer_addresses WHERE customer_id=? ORDER BY is_default DESC",
            [req.params.id]
        );

        ok(res, {
            user,
            profile,
            addresses
        });
    })
);

r.post(
    "/me/addresses",
    asyncHandler(async (req, res) => {
        const {
            recipient_name,
            recipient_phone,
            address_line,
            ward,
            district,
            province,
            is_default = false
        } = req.body;

        const c = await pool.getConnection();

        try {
            await c.beginTransaction();

            if (is_default)
                await c.execute(
                    "UPDATE customer_addresses SET is_default=FALSE WHERE customer_id=?",
                    [req.user.user_id]
                );

            const [x] = await c.execute(
                `INSERT INTO customer_addresses(
                    customer_id,
                    recipient_name,
                    recipient_phone,
                    address_line,
                    ward,
                    district,
                    province,
                    is_default
                 ) VALUES(?,?,?,?,?,?,?,?)`,
                [
                    req.user.user_id,
                    recipient_name,
                    recipient_phone,
                    address_line,
                    ward || null,
                    district || null,
                    province,
                    is_default
                ]
            );

            await c.commit();

            ok(
                res,
                {
                    address_id: x.insertId
                },
                "Đã thêm địa chỉ"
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