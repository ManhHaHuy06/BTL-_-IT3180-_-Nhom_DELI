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

const wards = ["Phường Hai Bà Trưng", "Phường Hoàng Mai", "Phường Đống Đa"];
const customerOnly = requireRoles("CUSTOMER");

// Serialize address changes for a member so concurrent edits keep a single default.
function changeAddress(action) {
    return asyncHandler(async (req, res) => {
        const customerId = req.user.user_id;
        const c = await pool.getConnection();
        try {
            await c.beginTransaction();
            const [[member]] = await c.execute(
                "SELECT full_name, phone FROM users WHERE user_id=? FOR UPDATE", [customerId]
            );
            const [addresses] = await c.execute(
                "SELECT address_id, is_default FROM customer_addresses WHERE customer_id=? ORDER BY is_default DESC, address_id DESC FOR UPDATE",
                [customerId]
            );
            const address = addresses.find(a => String(a.address_id) === req.params.id);
            if (action !== "add" && !address) {
                await c.rollback();
                return bad(res, 404, "Không tìm thấy địa chỉ của bạn.");
            }

            let defaultId = addresses[0]?.address_id;
            let addressId = address?.address_id;
            if (action === "add") {
                const { address_line, ward, is_default } = req.body;
                const line = typeof address_line === "string" ? address_line.trim() : "";
                if (!line || line.length > 255 || !wards.includes(ward)) {
                    await c.rollback();
                    return bad(res, 400, "Vui lòng chọn phường và nhập số nhà, tên đường hợp lệ.");
                }
                if (!member.phone?.trim()) {
                    await c.rollback();
                    return bad(res, 400, "Vui lòng cập nhật số điện thoại trong Tài khoản trước khi lưu địa chỉ.");
                }
                const [result] = await c.execute(
                    `INSERT INTO customer_addresses
                     (customer_id, recipient_name, recipient_phone, address_line, ward, province)
                     VALUES(?,?,?,?,?,'Hà Nội')`,
                    [customerId, member.full_name, member.phone, line, ward]
                );
                addressId = result.insertId;
                if (is_default === true || !defaultId) defaultId = addressId;
            } else if (action === "delete") {
                await c.execute("DELETE FROM customer_addresses WHERE customer_id=? AND address_id=?",
                    [customerId, addressId]);
                if (addressId === defaultId) defaultId = addresses[1]?.address_id;
            } else {
                defaultId = addressId;
            }
            if (defaultId) {
                await c.execute(
                    "UPDATE customer_addresses SET is_default=(address_id=?) WHERE customer_id=?",
                    [defaultId, customerId]
                );
            }
            await c.commit();
            ok(res, { address_id: addressId, default_id: defaultId ?? null });
        } catch (err) {
            await c.rollback();
            throw err;
        } finally {
            c.release();
        }
    });
}

r.post("/me/addresses", customerOnly, changeAddress("add"));
r.patch("/me/addresses/:id/default", customerOnly, changeAddress("default"));
r.delete("/me/addresses/:id", customerOnly, changeAddress("delete"));

export default r;
