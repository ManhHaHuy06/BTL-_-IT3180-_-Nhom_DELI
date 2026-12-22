import React from "react";

export function OrderCancelReason({ order }) {
  if (order.order_status !== "CANCELLED") return null;
  return (
    <p className="order-failure-reason">
      <strong>Lý do hủy đơn</strong> · {order.cancel_reason?.trim() || "Chưa ghi nhận lý do."}
    </p>
  );
}
