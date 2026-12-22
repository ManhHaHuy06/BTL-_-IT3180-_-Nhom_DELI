import { Router } from "express";
import { query } from "../db.js";
import {
    authenticate,
    requireRoles
} from "../middleware/auth.js";
import {
    asyncHandler, bad,
    ok
} from "../utils/http.js";

const r = Router();

r.use(
    authenticate,
    requireRoles("CS_MANAGER")
);

r.get("/period", asyncHandler(async (req, res) => {
    const { day, month } = req.query;
    const monthly = month !== undefined;
    const value = monthly ? month : day;
    const pattern = monthly ? /^[1-9]\d{3}-\d{2}$/ : /^[1-9]\d{3}-\d{2}-\d{2}$/;
    if ((monthly && day !== undefined) || typeof value !== "string" || !pattern.test(value))
        return bad(res, 400, "Kỳ báo cáo không hợp lệ.");
    const start = monthly ? month + "-01" : day;
    const next = new Date(start + "T00:00:00Z");
    if (!Number.isFinite(next.getTime()) || next.toISOString().slice(0, 10) !== start)
        return bad(res, 400, "Ngày báo cáo không hợp lệ.");
    if (monthly) next.setUTCMonth(next.getUTCMonth() + 1);
    else next.setUTCDate(next.getUTCDate() + 1);
    const range = [start, next.toISOString().slice(0, 10)];

    const [[customers], orderStatus, [revenue], [tickets], agents] = await Promise.all([
        query("SELECT COUNT(*) total FROM customer_profiles WHERE joined_at >= ? AND joined_at < ?", range),
        query(`SELECT order_status label, COUNT(*) value FROM orders
               WHERE created_at >= ? AND created_at < ? GROUP BY order_status ORDER BY value DESC`, range),
        query(`SELECT COALESCE(SUM(p.amount),0) total FROM payments p JOIN orders o ON o.order_id=p.order_id
               WHERE p.payment_status='SUCCESS' AND o.payment_status='PAID'
                 AND p.paid_at >= ? AND p.paid_at < ?`, range),
        query("SELECT COUNT(*) total FROM support_tickets WHERE created_at >= ? AND created_at < ?", range),
        query(`SELECT u.user_id agent_id, u.full_name agent_name, COUNT(t.ticket_id) assigned_ticket_count,
                      SUM(t.status IN ('RESOLVED','CLOSED')) resolved_ticket_count, AVG(v.rating) average_customer_rating
               FROM users u JOIN user_roles ur ON ur.user_id=u.user_id
               JOIN roles r ON r.role_id=ur.role_id AND r.role_code='CS_AGENT'
               LEFT JOIN support_tickets t ON t.assigned_agent_id=u.user_id AND t.created_at >= ? AND t.created_at < ?
               LEFT JOIN ticket_reviews v ON v.ticket_id=t.ticket_id
               GROUP BY u.user_id,u.full_name ORDER BY resolved_ticket_count DESC,u.full_name`, range)
    ]);
    ok(res, {
        kpi: {
            customers: customers.total,
            orders: orderStatus.reduce((sum, row) => sum + Number(row.value), 0),
            revenue: Number(revenue.total),
            tickets: tickets.total
        },
        orderStatus, agents
    });
}));

r.get(
    "/dashboard",
    asyncHandler(async (req, res) => {

        const [[customers]] = await Promise.all([
            query(
                "SELECT COUNT(*) count FROM customer_profiles"
            )
        ]);

        const [[orders]] = await Promise.all([
            query(
                "SELECT COUNT(*) count FROM orders"
            )
        ]);

        const [[revenue]] = await Promise.all([
            query(
                "SELECT COALESCE(SUM(total_amount),0) total FROM orders WHERE payment_status='PAID'"
            )
        ]);

        const [[tickets]] = await Promise.all([
            query(
                "SELECT COUNT(*) count FROM support_tickets"
            )
        ]);

        const [status] = await Promise.all([
            query(
                "SELECT order_status label,COUNT(*) value FROM orders GROUP BY order_status ORDER BY value DESC"
            )
        ]);

        const [monthly] = await Promise.all([
            query(
                `SELECT
                    DATE_FORMAT(created_at,'%Y-%m') label,
                    COUNT(*) orders,
                    COALESCE(
                        SUM(
                            CASE
                                WHEN payment_status='PAID'
                                THEN total_amount
                                ELSE 0
                            END
                        ),
                        0
                    ) revenue
                 FROM orders
                 GROUP BY DATE_FORMAT(created_at,'%Y-%m')
                 ORDER BY label DESC
                 LIMIT 12`
            )
        ]);

        const customersSummary = await query(
            "SELECT * FROM vw_customer_purchase_summary ORDER BY total_paid_amount DESC LIMIT 20"
        );

        const products = await query(
            "SELECT * FROM vw_product_review_summary ORDER BY average_rating DESC,review_count DESC LIMIT 20"
        );

        const agents = await query(
            "SELECT * FROM vw_cskh_agent_performance ORDER BY resolved_ticket_count DESC"
        );

        ok(
            res,
            {
                kpi: {
                    customers: customers.count,
                    orders: orders.count,
                    revenue: Number(revenue.total),
                    tickets: tickets.count
                },
                orderStatus: status,
                monthly,
                customersSummary,
                products,
                agents
            }
        );
    })
);

export default r;