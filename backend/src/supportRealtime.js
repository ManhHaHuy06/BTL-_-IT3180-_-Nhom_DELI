import { Server } from "socket.io";
import { userFromToken } from "./middleware/auth.js";
import { query } from "./db.js";

export function attachSupportSocket(app, server) {
    const io = new Server(server, {
        cors: { origin: process.env.CORS_ORIGIN || true }
    });
    app.set("supportSocket", io);
    io.use(async (socket, next) => {
        try {
            const user = await userFromToken(socket.handshake.auth.token);
            if (user?.roles.some(role => ["CUSTOMER", "CS_AGENT", "CS_MANAGER", "DELIVERY_STAFF"].includes(role))) {
                socket.data.user = user;
                return next();
            }
        } catch {
            // Do not send token verification details to the client.
        }
        next(new Error("Phiên đăng nhập không hợp lệ."));
    });
    io.on("connection", socket => {
        const { user_id, roles, exp } = socket.data.user;
        socket.join("user:" + user_id);
        if (roles.some(role => ["CS_MANAGER", "CS_AGENT"].includes(role))) socket.join("support-staff");
        if (exp) {
            const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, exp * 1000 - Date.now()));
            socket.once("disconnect", () => clearTimeout(expiry));
        }
    });
    return io;
}

// Only send a change signal. REST enforces ticket visibility and masks agent names.
export async function ticketChanged(req, ticketId) {
    const io = req.app.get("supportSocket");
    if (!io) return;
    io.to("support-staff").emit("tickets:changed");
    try {
        const [ticket] = await query("SELECT customer_id FROM support_tickets WHERE ticket_id=?", [ticketId]);
        if (ticket) io.to("user:" + ticket.customer_id).emit("tickets:changed");
    } catch (error) {
        // The write already committed. A notification failure must not prompt a duplicate write.
        console.error("Ticket notification failed", error.code);
    }
}

export function orderChanged(req, orderId, customerId, shipperId) {
    const io = req.app.get("supportSocket");
    if (!io) return;
    io.to("user:" + customerId).to("user:" + shipperId)
        .emit("orders:changed", { orderId });
}
