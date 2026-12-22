// Caller holds the order lock. Both payment records change in the same transaction.
export async function refundCancelledOrder(c, order) {
    if (order.payment_status !== "PAID") return true;
    const [refund] = await c.execute(
        "UPDATE payments SET payment_status='REFUNDED' WHERE order_id=? AND payment_status='SUCCESS'",
        [order.order_id]
    );
    if (refund.affectedRows !== 1) return false;
    await c.execute("UPDATE orders SET payment_status='REFUNDED' WHERE order_id=?", [order.order_id]);
    return true;
}
