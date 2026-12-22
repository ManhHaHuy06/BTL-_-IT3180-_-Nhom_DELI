import { eligibleOffers, SHIPPING_FEE, POINT_VALUE, EARN_UNIT } from "../checkout.js";
import { Router } from "express";
import { query, pool } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { asyncHandler, ok, bad } from "../utils/http.js";

const r = Router();

r.use(authenticate);

async function getCart(customer) {
    let c = (
        await query(
            "SELECT * FROM carts WHERE customer_id=? AND status='ACTIVE' ORDER BY cart_id DESC LIMIT 1",
            [customer]
        )
    )[0];

    if (!c) {
        const x = await query(
            "INSERT INTO carts(customer_id) VALUES(?)",
            [customer]
        );

        c = {
            cart_id: x.insertId,
            customer_id: customer,
            status: "ACTIVE"
        };
    }

    return c;
}

r.get(
    "/",
    asyncHandler(async (req, res) => {
        const c = await getCart(req.user.user_id);

        const items = await query(
            `SELECT 
                ci.*,
                p.sku,
                p.product_name,
                p.sale_price,
                p.stock_quantity,
                p.image_url,
                p.status,
                (ci.quantity*p.sale_price) line_total
             FROM cart_items ci
             JOIN products p ON p.product_id=ci.product_id
             WHERE ci.cart_id=?
             ORDER BY ci.cart_item_id`,
            [c.cart_id]
        );

        const total = items.reduce((sum, item) => sum + Number(item.line_total), 0);
        const data = { ...c, items, total };
        if (req.query.checkout === "1") {
            const [profile] = await query(
                "SELECT customer_id, membership_tier, loyalty_points FROM customer_profiles WHERE customer_id=?",
                [req.user.user_id]
            );
            data.checkout = {
                offers: await eligibleOffers(pool, profile, items, total),
                shipping: items.length ? SHIPPING_FEE : 0,
                available: profile?.loyalty_points ?? 0,
                pointValue: POINT_VALUE,
                earnUnit: EARN_UNIT
            };
        }
        ok(res, data);
    })
);

r.post(
    "/items",
    asyncHandler(async (req, res) => {
        const {
            product_id,
            quantity = 1
        } = req.body;

        const p = (
            await query(
                "SELECT * FROM products WHERE product_id=?",
                [product_id]
            )
        )[0];

        if (!p || p.status !== "ACTIVE")
            return bad(
                res,
                400,
                "Sản phẩm không khả dụng"
            );

        if (quantity < 1 || quantity > p.stock_quantity)
            return bad(
                res,
                400,
                "Số lượng vượt quá tồn kho"
            );

        const c = await getCart(req.user.user_id);

        await query(
            `INSERT INTO cart_items(cart_id,product_id,quantity)
             VALUES(?,?,?)
             ON DUPLICATE KEY UPDATE quantity=quantity+VALUES(quantity)`,
            [
                c.cart_id,
                product_id,
                quantity
            ]
        );

        ok(
            res,
            null,
            "Đã thêm vào giỏ hàng"
        );
    })
);

r.put(
    "/items/:id",
    asyncHandler(async (req, res) => {
        const { quantity } = req.body;

        if (quantity < 1)
            return bad(
                res,
                400,
                "Số lượng không hợp lệ"
            );

        await query(
            `UPDATE cart_items ci
             JOIN carts c ON c.cart_id=ci.cart_id
             SET ci.quantity=?
             WHERE ci.cart_item_id=?
             AND c.customer_id=?`,
            [
                quantity,
                req.params.id,
                req.user.user_id
            ]
        );

        ok(
            res,
            null,
            "Đã cập nhật giỏ hàng"
        );
    })
);

r.delete("/:cartId/items", asyncHandler(async (req, res) => {
    await query(
        `DELETE ci FROM cart_items ci
         JOIN carts c ON c.cart_id=ci.cart_id
         WHERE c.cart_id=? AND c.customer_id=? AND c.status='ACTIVE'`,
        [req.params.cartId, req.user.user_id]
    );
    ok(res, null, "Đã làm trống giỏ hàng.");
}));

r.delete(
    "/items/:id",
    asyncHandler(async (req, res) => {
        await query(
            `DELETE ci
             FROM cart_items ci
             JOIN carts c ON c.cart_id=ci.cart_id
             WHERE ci.cart_item_id=?
             AND c.customer_id=?`,
            [
                req.params.id,
                req.user.user_id
            ]
        );

        ok(
            res,
            null,
            "Đã xóa sản phẩm"
        );
    })
);

export default r;