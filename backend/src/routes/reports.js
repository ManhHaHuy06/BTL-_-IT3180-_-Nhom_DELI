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

r.use(
    authenticate,
    requireRoles("CS_MANAGER")
);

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