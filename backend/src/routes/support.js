import { ticketChanged } from "../supportRealtime.js";
import { Router } from "express";
import { pool, query } from "../db.js";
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

r.use(authenticate, requireRoles("CUSTOMER", "CS_AGENT", "CS_MANAGER"));

const staffOnly = requireRoles("CS_AGENT", "CS_MANAGER");
const eligibleStaff = `SELECT u.user_id, u.full_name FROM users u
    WHERE u.status='ACTIVE' AND u.user_id <> ?
      AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.role_id=ur.role_id
                  WHERE ur.user_id=u.user_id AND r.role_code IN ('CS_AGENT','CS_MANAGER'))`;

r.get("/delegates", staffOnly, asyncHandler(async (req, res) => {
    ok(res, await query(eligibleStaff + " ORDER BY u.full_name", [req.user.user_id]));
}));

r.get("/delegations/unread", staffOnly, asyncHandler(async (req, res) => {
    const [row] = await query(
        "SELECT COUNT(*) AS unread FROM ticket_delegations WHERE recipient_id=? AND read_at IS NULL",
        [req.user.user_id]
    );
    ok(res, row.unread);
}));

r.get("/delegations", staffOnly, asyncHandler(async (req, res) => {
    const id = req.user.user_id;
    const rows = await query(
        `SELECT d.*, t.ticket_code, t.subject, sender.full_name AS sender_name,
                recipient.full_name AS recipient_name
         FROM ticket_delegations d JOIN support_tickets t ON t.ticket_id=d.ticket_id
         JOIN users sender ON sender.user_id=d.sender_id
         JOIN users recipient ON recipient.user_id=d.recipient_id
         WHERE d.sender_id=? OR d.recipient_id=? ORDER BY d.delegation_id DESC`,
        [id, id]
    );
    res.set("Cache-Control", "no-store");
    ok(res, rows);
}));

r.patch("/delegations/:id/read", staffOnly, asyncHandler(async (req, res) => {
    await query(
        "UPDATE ticket_delegations SET read_at=COALESCE(read_at,NOW()) WHERE delegation_id=? AND recipient_id=?",
        [req.params.id, req.user.user_id]
    );
    ok(res, null);
}));

r.post("/tickets/:id/delegate", staffOnly, asyncHandler(async (req, res) => {
    const { recipient_id, note } = req.body;
    const sender = req.user.user_id;
    if (typeof note !== "string" || !note.trim() || note.length > 2000 ||
        !Number.isSafeInteger(recipient_id) || recipient_id < 1 || recipient_id === sender)
        return bad(res, 400, "Hãy chọn người nhận khác và nhập lời nhắn tối đa 2.000 ký tự.");

    let recipient;
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        [[recipient]] = await conn.execute(
            eligibleStaff + " AND u.user_id=? FOR UPDATE", [sender, recipient_id]
        );
        if (!recipient) {
            await conn.rollback();
            return bad(res, 400, "Người nhận không còn đủ điều kiện xử lý ticket.");
        }
        const [result] = await conn.execute(
            `UPDATE support_tickets SET assigned_agent_id=?, updated_at=NOW(),
             status=IF(status='OPEN','IN_PROGRESS',status)
             WHERE ticket_id=? AND assigned_agent_id=? AND status NOT IN ('CLOSED','RESOLVED')`,
            [recipient_id, req.params.id, sender]
        );
        if (!result.affectedRows) {
            await conn.rollback();
            return bad(res, 409, "Bạn chỉ có thể ủy quyền ticket chưa giải quyết do mình phụ trách.");
        }
        await conn.execute(
            "INSERT INTO ticket_delegations(ticket_id,sender_id,recipient_id,note) VALUES(?,?,?,?)",
            [req.params.id, sender, recipient_id, note.trim()]
        );
        await conn.commit();
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
    await ticketChanged(req, req.params.id);
    req.app.get("supportSocket")?.to("user:" + recipient_id).to("user:" + sender).emit("delegations:changed");
    ok(res, recipient);
}));

const readOnlyMessage = "Ticket đã có nhân viên khác phụ trách. Bạn chỉ có thể xem hội thoại.";

// Preserve historical closure records while exposing the current workflow.
function normalizeTicket(ticket) {
    if (ticket.status === "CLOSED") ticket.status = "RESOLVED";
    if (ticket.status === "WAITING_CUSTOMER") ticket.status = "IN_PROGRESS";
}

function customerTicket({ assigned_agent_id, agent_name, resolution_note, ...ticket }) {
    return ticket;
}

r.get("/orders", requireRoles("CUSTOMER"), asyncHandler(async (req, res) => {
    const orders = await query(
        `SELECT order_id, order_code, created_at, total_amount, order_status
         FROM orders WHERE customer_id = ?
         ORDER BY created_at DESC, order_id DESC`,
        [req.user.user_id]
    );
    ok(res, orders);
}));

r.get("/tickets", asyncHandler(async (req, res) => {
    const customer = req.user.roles.includes("CUSTOMER");
    const rows = await query(
        `SELECT st.*, o.order_code, cu.full_name customer_name, ag.full_name agent_name
            ${customer ? "" : ", COALESCE(inbox.unread_count, 0) unread_count, inbox.latest_unread_id"}
         FROM support_tickets st
         JOIN users cu ON cu.user_id=st.customer_id
         LEFT JOIN orders o ON o.order_id=st.order_id AND o.customer_id=st.customer_id
         LEFT JOIN users ag ON ag.user_id=st.assigned_agent_id
         ${customer ? "WHERE st.customer_id=?" : `
         LEFT JOIN (
             SELECT m.ticket_id, m.sender_id, COUNT(*) unread_count, MAX(m.message_id) latest_unread_id
             FROM support_messages m
             LEFT JOIN ticket_reads tr ON tr.ticket_id=m.ticket_id AND tr.staff_id=?
             WHERE m.message_id > COALESCE(tr.last_message_id, 0) AND m.message_type <> 'SYSTEM'
             GROUP BY m.ticket_id, m.sender_id
         ) inbox ON inbox.ticket_id=st.ticket_id AND inbox.sender_id=st.customer_id
           AND (st.assigned_agent_id IS NULL OR st.assigned_agent_id=?)`}
         ORDER BY ${customer ? "" : "inbox.latest_unread_id DESC,"} st.updated_at DESC, st.ticket_id DESC`,
        customer ? [req.user.user_id] : [req.user.user_id, req.user.user_id]
    );
    res.set("Cache-Control", "no-store");
    rows.forEach(normalizeTicket);
    ok(res, customer ? rows.map(customerTicket) : rows);
}));

r.patch("/tickets/:id/read", staffOnly, asyncHandler(async (req, res) => {
    const messageId = req.body.message_id;
    if (!Number.isSafeInteger(messageId) || messageId < 1)
        return bad(res, 400, "Tin nhắn không hợp lệ.");

    // Only advance through the customer message actually displayed in this browser.
    await query(
        `INSERT INTO ticket_reads(ticket_id, staff_id, last_message_id)
         SELECT m.ticket_id, ?, m.message_id FROM support_messages m
         JOIN support_tickets t ON t.ticket_id=m.ticket_id AND t.customer_id=m.sender_id
         WHERE m.ticket_id=? AND m.message_id=? AND m.message_type <> 'SYSTEM'
           AND (t.assigned_agent_id IS NULL OR t.assigned_agent_id=?)
         ON DUPLICATE KEY UPDATE last_message_id=GREATEST(last_message_id, ?)`,
        [req.user.user_id, req.params.id, messageId, req.user.user_id, messageId]
    );
    ok(res, null);
}));

r.get(
    "/tickets/:id",
    asyncHandler(async (req, res) => {

        const t = (
            await query(
                `SELECT
                    st.*,
                    o.order_code,
                    cu.full_name customer_name,
                    ag.full_name agent_name
                 FROM support_tickets st
                 JOIN users cu
                    ON cu.user_id=st.customer_id
                 LEFT JOIN orders o ON o.order_id=st.order_id AND o.customer_id=st.customer_id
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

        normalizeTicket(t);
        const messages = await query(
            `SELECT
                sm.*,
                u.full_name sender_name
             FROM support_messages sm
             LEFT JOIN users u
                ON u.user_id=sm.sender_id
             WHERE sm.ticket_id=?
             ORDER BY sm.sent_at, sm.message_id`,
            [req.params.id]
        );

        const customer = req.user.roles.includes("CUSTOMER");
        ok(res, {
            ticket: customer ? customerTicket(t) : t,
            review: customer ? (await query(
                "SELECT rating,comment FROM ticket_reviews WHERE ticket_id=? AND customer_id=?",
                [req.params.id, req.user.user_id]
            ))[0] || null : undefined,
            messages: customer ? messages.map(message => {
                if (message.sender_id === t.customer_id) return message;
                return { ...message, sender_id: null, sender_name: "Bộ phận CSKH" };
            }) : messages
        });
    })
);

const activeTicketSql = `SELECT ticket_id, ticket_code, status FROM support_tickets
    WHERE customer_id=? AND order_id=? AND status IN ('OPEN','IN_PROGRESS','WAITING_CUSTOMER')
    ORDER BY updated_at DESC, ticket_id DESC LIMIT 1`;

r.get("/orders/:id/active-ticket", requireRoles("CUSTOMER"), asyncHandler(async (req, res) => {
    if (!/^[1-9]\d{0,19}$/.test(req.params.id)) return bad(res, 400, "Đơn hàng không hợp lệ.");
    const [ticket] = await query(activeTicketSql, [req.user.user_id, req.params.id]);
    res.set("Cache-Control", "no-store");
    ok(res, ticket ?? null);
}));

r.post("/tickets", requireRoles("CUSTOMER"), asyncHandler(async (req, res) => {
    const { order_id, ticket_type = "INFORMATION", subject, priority = "MEDIUM", content } = req.body;
    const customer = req.user.user_id;
    const orderId = order_id === "" ? null : order_id ?? null;
    if (orderId != null && (!["number", "string"].includes(typeof orderId) ||
        !/^[1-9]\d{0,19}$/.test(orderId))) return bad(res, 400, "Đơn hàng không hợp lệ.");

    const conn = await pool.getConnection();
    let ticket;
    try {
        await conn.beginTransaction();
        if (orderId != null) {
            // Serialize submissions for the same order, including two tabs opened before creation.
            const [[order]] = await conn.execute(
                "SELECT order_id FROM orders WHERE order_id=? AND customer_id=? FOR UPDATE",
                [orderId, customer]
            );
            if (!order) {
                await conn.rollback();
                return bad(res, 404, "Không tìm thấy đơn hàng trong tài khoản của bạn.");
            }
            const [[active]] = await conn.execute(activeTicketSql + " FOR UPDATE", [customer, orderId]);
            if (active) {
                await conn.commit();
                return ok(res, { ...active, existing: true }, "Đã có yêu cầu hỗ trợ cho đơn hàng này.");
            }
        }

        const code = `TKT-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Date.now().toString().slice(-6)}`;
        const [result] = await conn.execute(
            `INSERT INTO support_tickets(ticket_code,customer_id,order_id,ticket_type,subject,priority,status)
             VALUES(?,?,?,?,?,?,'OPEN')`,
            [code, customer, orderId, ticket_type, subject, priority]
        );
        await conn.execute(
            "INSERT INTO support_messages(ticket_id,sender_id,content) VALUES(?,?,?)",
            [result.insertId, customer, content]
        );
        ticket = { ticket_id: result.insertId, ticket_code: code };
        await conn.commit();
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
    await ticketChanged(req, ticket.ticket_id);
    ok(res, ticket, "Đã tạo yêu cầu hỗ trợ");
}));

r.post(
    "/tickets/:id/messages",
    asyncHandler(async (req, res) => {

        const customer = req.user.roles.includes("CUSTOMER");
        const content = req.body.content;
        if (typeof content !== "string" || !content.trim())
            return bad(res, 400, "Vui lòng nhập tin nhắn.");

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            const [[ticket]] = await conn.execute(
                "SELECT customer_id, status, assigned_agent_id FROM support_tickets WHERE ticket_id=? FOR UPDATE",
                [req.params.id]
            );
            if (!ticket || (customer && ticket.customer_id !== req.user.user_id)) {
                await conn.rollback();
                return bad(res, 404, "Không tìm thấy yêu cầu.");
            }

            if (!customer && ticket.assigned_agent_id !== req.user.user_id) {
                await conn.rollback();
                return ticket.assigned_agent_id == null
                    ? bad(res, 409, "Hãy nhận xử lý ticket trước khi gửi tin nhắn.")
                    : bad(res, 403, readOnlyMessage);
            }
            const agent = ticket.assigned_agent_id;
            const status = !agent && ticket.status === "OPEN" ? "OPEN" : "IN_PROGRESS";
            await conn.execute(
                "INSERT INTO support_messages(ticket_id,sender_id,content) VALUES(?,?,?)",
                [req.params.id, req.user.user_id, content.trim()]
            );
            await conn.execute(
                `UPDATE support_tickets SET status=?, assigned_agent_id=?, closed_at=NULL,
                 updated_at=NOW() WHERE ticket_id=?`,
                [status, agent, req.params.id]
            );
            await conn.commit();
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
        await ticketChanged(req, req.params.id);
        ok(
            res,
            null,
            "Đã gửi tin nhắn"
        );
    })
);

r.post("/tickets/:id/claim", staffOnly, asyncHandler(async (req, res) => {
    // A single conditional UPDATE makes ownership exclusive even for simultaneous requests.
    const result = await query(
        `UPDATE support_tickets SET assigned_agent_id=?, status='IN_PROGRESS', updated_at=NOW()
         WHERE ticket_id=? AND assigned_agent_id IS NULL AND status NOT IN ('RESOLVED','CLOSED')`,
        [req.user.user_id, req.params.id]
    );
    if (!result.affectedRows) {
        const [current] = await query(
            `SELECT u.full_name FROM support_tickets t
             LEFT JOIN users u ON u.user_id=t.assigned_agent_id WHERE t.ticket_id=?`,
            [req.params.id]
        );
        if (!current) return bad(res, 404, "Không tìm thấy yêu cầu.");
        return bad(res, 409, current.full_name
            ? `Ticket đã được ${current.full_name} tiếp nhận.`
            : "Ticket đã được giải quyết.");
    }
    await ticketChanged(req, req.params.id);
    ok(res, null, "Đã nhận xử lý.");
}));

r.patch("/tickets/:id", staffOnly, asyncHandler(async (req, res) => {
    const { status, priority, resolution_note } = req.body;
    if ("assigned_agent_id" in req.body)
        return bad(res, 400, "Hãy dùng chức năng nhận xử lý hoặc ủy quyền.");
    if (status != null && !["IN_PROGRESS", "RESOLVED"].includes(status))
        return bad(res, 400, "Chỉ có thể chuyển sang Đang xử lý hoặc Đã giải quyết.");

    const result = await query(
        `UPDATE support_tickets SET status=COALESCE(?,status), priority=COALESCE(?,priority),
            resolution_note=COALESCE(?,resolution_note), closed_at=IF(?='IN_PROGRESS',NULL,closed_at)
         WHERE ticket_id=? AND assigned_agent_id IS NOT NULL AND (assigned_agent_id=? OR ?=1)`,
        [status ?? null, priority || null, resolution_note ?? null, status ?? null,
         req.params.id, req.user.user_id, req.user.roles.includes("CS_MANAGER") ? 1 : 0]
    );
    if (!result.affectedRows) return bad(res, 403, "Bạn cần nhận xử lý trước khi cập nhật ticket.");
    await ticketChanged(req, req.params.id);
    ok(res, null, "Đã cập nhật yêu cầu.");
}));

r.post(
    "/tickets/:id/review",
    requireRoles("CUSTOMER"),
    asyncHandler(async (req, res) => {
        const { rating, comment = "" } = req.body;
        if (!Number.isInteger(rating) || rating < 1 || rating > 5 ||
            typeof comment !== "string" || comment.trim().length > 1000)
            return bad(res, 400, "Chọn từ 1 đến 5 sao và nhập tối đa 1.000 ký tự.");
        const [ticket] = await query(
            "SELECT ticket_id FROM support_tickets WHERE ticket_id=? AND customer_id=?",
            [req.params.id, req.user.user_id]
        );
        if (!ticket) return bad(res, 404, "Không tìm thấy cuộc hội thoại.");
        try {
            await query(
                "INSERT INTO ticket_reviews(ticket_id,customer_id,rating,comment) VALUES(?,?,?,?)",
                [ticket.ticket_id, req.user.user_id, rating, comment.trim() || null]
            );
        } catch (err) {
            if (err.code === "ER_DUP_ENTRY") return bad(res, 409, "Bạn đã đánh giá cuộc hội thoại này.");
            throw err;
        }

        ok(
            res,
            null,
            "Đã gửi đánh giá"
        );
    })
);

export default r;