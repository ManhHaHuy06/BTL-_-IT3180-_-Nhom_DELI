import { Router } from "express";
import { query } from "../db.js";
import {
    asyncHandler,
    ok,
    bad
} from "../utils/http.js";
import {
    authenticate,
    requireRoles
} from "../middleware/auth.js";

const r = Router();

r.get(
    "/",
    asyncHandler(async (req, res) => {

        const {
            q = "",
            category_id,
            status = "ACTIVE",
            page = 1,
            limit = 20
        } = req.query;

        const p =
            (Math.max(1, Number(page)) - 1) *
            Number(limit);

        const l = Math.min(
            100,
            Number(limit)
        );

        let where = ["1=1"],
            params = [];

        if (q) {
            where.push(
                "(p.product_name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)"
            );

            params.push(
                `%${q}%`,
                `%${q}%`,
                `%${q}%`
            );
        }

        if (category_id) {
            where.push(
                "p.category_id=?"
            );

            params.push(category_id);
        }

        if (status !== "ALL") {
            where.push(
                "p.status=?"
            );

            params.push(status);
        }

        const rows = await query(
            `SELECT
                p.*,
                c.category_name
             FROM products p
             JOIN categories c
                ON c.category_id=p.category_id
             WHERE ${where.join(" AND ")}
             ORDER BY p.product_name
             LIMIT ${p},${l}`,
            params
        );

        const [{ total }] = await query(
            `SELECT
                COUNT(*) total
             FROM products p
             WHERE ${where.join(" AND ")}`,
            params
        );

        ok(
            res,
            {
                items: rows,
                total,
                page: Number(page),
                limit: l
            }
        );
    })
);


r.get(
    "/categories",
    asyncHandler(
        async (req, res) =>
            ok(
                res,
                await query(
                    "SELECT * FROM categories WHERE status='ACTIVE' ORDER BY category_name"
                )
            )
    )
);


r.get(
    "/:id",
    asyncHandler(async (req, res) => {

        const rows = await query(
            `SELECT
                p.*,
                c.category_name
             FROM products p
             JOIN categories c
                ON c.category_id=p.category_id
             WHERE p.product_id=?`,
            [req.params.id]
        );

        if (!rows.length)
            return bad(
                res,
                404,
                "Không tìm thấy sản phẩm"
            );

        ok(
            res,
            rows[0]
        );
    })
);


r.post(
    "/",
    authenticate,
    requireRoles("CS_MANAGER"),
    asyncHandler(async (req, res) => {

        const {
            category_id,
            sku,
            barcode,
            product_name,
            description,
            unit,
            sale_price,
            stock_quantity = 0,
            image_url
        } = req.body;

        const x = await query(
            `INSERT INTO products(
                category_id,
                sku,
                barcode,
                product_name,
                description,
                unit,
                sale_price,
                stock_quantity,
                image_url
             )
             VALUES(?,?,?,?,?,?,?,?,?)`,
            [
                category_id,
                sku,
                barcode || null,
                product_name,
                description || null,
                unit,
                sale_price,
                stock_quantity,
                image_url || null
            ]
        );

        ok(
            res,
            {
                product_id: x.insertId
            },
            "Tạo sản phẩm thành công"
        );
    })
);


r.put(
    "/:id",
    authenticate,
    requireRoles("CS_MANAGER"),
    asyncHandler(async (req, res) => {

        const {
            category_id,
            sku,
            barcode,
            product_name,
            description,
            unit,
            sale_price,
            stock_quantity,
            image_url,
            status
        } = req.body;

        await query(
            `UPDATE products
             SET
                category_id=?,
                sku=?,
                barcode=?,
                product_name=?,
                description=?,
                unit=?,
                sale_price=?,
                stock_quantity=?,
                image_url=?,
                status=?
             WHERE product_id=?`,
            [
                category_id,
                sku,
                barcode || null,
                product_name,
                description || null,
                unit,
                sale_price,
                stock_quantity,
                image_url || null,
                status || "ACTIVE",
                req.params.id
            ]
        );

        ok(
            res,
            null,
            "Cập nhật sản phẩm thành công"
        );
    })
);


export default r;