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
    "/tickets",
    asyncHandler(async (req, res) => {

        let where = [],
            p = [];

        if (req.user.roles.includes("CUSTOMER")) {
            where.push("st.customer_id=?");
            p.push(req.user.user_id);
        } else if (req.user.roles.includes("CS_AGENT")) {
            where.push(
                "(st.assigned_agent_id=? OR st.assigned_agent_id IS NULL)"
            );
            p.push(req.user.user_id);
        }

        const rows = await query(
            `SELECT
                st.*,
                cu.full_name customer_name,
                ag.full_name agent_name
             FROM support_tickets st
             JOIN users cu
                ON cu.user_id=st.customer_id
             LEFT JOIN users ag
                ON ag.user_id=st.assigned_agent_id
             ${where.length
                ? "WHERE " + where.join(" AND ")
                : ""}
             ORDER BY st.updated_at DESC`,
            p
        );

        ok(res, rows);
    })
);

r.get(
    "/tickets/:id",
    asyncHandler(async (req, res) => {

        const t = (
            await query(
                `SELECT
                    st.*,
                    cu.full_name customer_name,
                    ag.full_name agent_name
                 FROM support_tickets st
                 JOIN users cu
                    ON cu.user_id=st.customer_id
                 LEFT JOIN users ag
                    ON ag.user_id=st.assigned_agent_id
                 WHERE st.ticket_id=?`,
                [req.params.id]
            )
        )[0];

        if (!t)
            return bad(
                res,
                404,
                "Không tìm thấy yêu cầu"
            );

        if (
            req.user.roles.includes("CUSTOMER") &&
            t.customer_id !== req.user.user_id
        )
            return bad(
                res,
                403,
                "Không có quyền"
            );

        const messages = await query(
            `SELECT
                sm.*,
                u.full_name sender_name
             FROM support_messages sm
             LEFT JOIN users u
                ON u.user_id=sm.sender_id
             WHERE sm.ticket_id=?
             ORDER BY sm.sent_at`,
            [req.params.id]
        );

        ok(
            res,
            {
                ticket: t,
                messages
            }
        );
    })
);

r.post(
    "/tickets",
    asyncHandler(async (req, res) => {

        if (!req.user.roles.includes("CUSTOMER"))
            return bad(
                res,
                403,
                "Chỉ khách hàng tạo yêu cầu"
            );

        const {
            order_id,
            ticket_type = "INFORMATION",
            subject,
            priority = "MEDIUM",
            content
        } = req.body;

        const code =
            `TKT-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Date.now().toString().slice(-6)}`;

        const x = await query(
            `INSERT INTO support_tickets(
                ticket_code,
                customer_id,
                order_id,
                ticket_type,
                subject,
                priority
             )
             VALUES(?,?,?,?,?,?)`,
            [
                code,
                req.user.user_id,
                order_id || null,
                ticket_type,
                subject,
                priority
            ]
        );

        await query(
            "INSERT INTO support_messages(ticket_id,sender_id,content) VALUES(?,?,?)",
            [
                x.insertId,
                req.user.user_id,
                content
            ]
        );

        ok(
            res,
            {
                ticket_id: x.insertId,
                ticket_code: code
            },
            "Đã tạo yêu cầu hỗ trợ"
        );
    })
);

r.post(
    "/tickets/:id/messages",
    asyncHandler(async (req, res) => {

        const t = (
            await query(
                "SELECT * FROM support_tickets WHERE ticket_id=?",
                [req.params.id]
            )
        )[0];

        if (!t)
            return bad(
                res,
                404,
                "Không tìm thấy yêu cầu"
            );

        if (
            req.user.roles.includes("CUSTOMER") &&
            t.customer_id !== req.user.user_id
        )
            return bad(
                res,
                403,
                "Không có quyền"
            );

        await query(
            "INSERT INTO support_messages(ticket_id,sender_id,content) VALUES(?,?,?)",
            [
                req.params.id,
                req.user.user_id,
                req.body.content
            ]
        );

        await query(
            "UPDATE support_tickets SET status=? WHERE ticket_id=?",
            [
                req.user.roles.includes("CUSTOMER")
                    ? "OPEN"
                    : "IN_PROGRESS",
                req.params.id
            ]
        );

        ok(
            res,
            null,
            "Đã gửi tin nhắn"
        );
    })
);

r.patch(
    "/tickets/:id",
    requireRoles("CS_AGENT", "CS_MANAGER"),
    asyncHandler(async (req, res) => {

        const {
            status,
            priority,
            assigned_agent_id,
            resolution_note
        } = req.body;

        await query(
            `UPDATE support_tickets
             SET
                status=COALESCE(?,status),
                priority=COALESCE(?,priority),
                assigned_agent_id=COALESCE(?,assigned_agent_id),
                resolution_note=COALESCE(?,resolution_note),
                closed_at=IF(?='CLOSED',NOW(),closed_at)
             WHERE ticket_id=?`,
            [
                status || null,
                priority || null,
                assigned_agent_id || null,
                resolution_note || null,
                status || null,
                req.params.id
            ]
        );

        ok(
            res,
            null,
            "Đã cập nhật yêu cầu"
        );
    })
);

r.post(
    "/tickets/:id/review",
    asyncHandler(async (req, res) => {

        const t = (
            await query(
                "SELECT customer_id,status FROM support_tickets WHERE ticket_id=?",
                [req.params.id]
            )
        )[0];

        if (
            !t ||
            t.customer_id !== req.user.user_id ||
            !["RESOLVED", "CLOSED"].includes(t.status)
        )
            return bad(
                res,
                400,
                "Chưa thể đánh giá cuộc trò chuyện"
            );

        await query(
            "INSERT INTO ticket_reviews(ticket_id,customer_id,rating,comment) VALUES(?,?,?,?)",
            [
                req.params.id,
                req.user.user_id,
                req.body.rating,
                req.body.comment || null
            ]
        );

        ok(
            res,
            null,
            "Đã gửi đánh giá"
        );
    })
);

export default r;