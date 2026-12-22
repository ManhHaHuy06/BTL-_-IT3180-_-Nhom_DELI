import React, { useEffect, useState } from "react";
import { get, post } from "../lib/api";
import { formatDateTime, money, ORDER_STATUS_META, TICKET_STATUS_META, resolveStatusMeta } from "../lib/format";
import { Alert, Button, Field, Modal, useToast } from "./ui";

export function NewTicketModal({ initialOrder, onClose, onCreated }) {
  const toast = useToast();
  const [form, setForm] = useState({
    subject: "",
    ticket_type: initialOrder ? "ORDER_SUPPORT" : "INFORMATION",
    order_id: initialOrder ? String(initialOrder.order_id) : "",
    priority: "MEDIUM",
    content: ""
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [orders, setOrders] = useState(initialOrder ? [initialOrder] : null);
  const [ordersFailed, setOrdersFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (initialOrder) return;
    let active = true;
    setOrdersFailed(false);
    get("/support/orders")
      .then(rows => { if (active) setOrders(rows); })
      .catch(() => { if (active) setOrdersFailed(true); });
    return () => { active = false; };
  }, [attempt, initialOrder]);

  const [lookup, setLookup] = useState(null);
  const [retry, setRetry] = useState(0);
  const orderId = initialOrder ? "" : form.order_id;
  const checking = !!orderId && lookup?.orderId !== orderId;
  const activeTicket = orderId && !checking ? lookup?.ticket : null;
  const lookupFailed = orderId && !checking && lookup?.failed;
  const blocked = submitting || checking || !!activeTicket || !!lookupFailed;

  useEffect(() => {
    if (!orderId) return;
    let current = true;
    get(`/support/orders/${orderId}/active-ticket`)
      .then(ticket => { if (current) setLookup({ orderId, ticket }); })
      .catch(() => { if (current) setLookup({ orderId, failed: true }); });
    return () => { current = false; };
  }, [orderId, retry]);

  function openExisting(ticket) {
    if (form.content.trim()) {
      toast.success("Nội dung bạn đã nhập được giữ làm bản nháp trong hội thoại.");
    }
    onCreated(ticket.ticket_id, form.content, true);
    onClose();
  }

  const handleSubmit = async e => {
    e.preventDefault();
    if (blocked) return;
    setError("");
    setSubmitting(true);
    try {
      const created = await post("/support/tickets", {
        order_id: form.order_id || null,
        subject: form.subject.trim(),
        ticket_type: form.ticket_type,
        priority: form.priority,
        content: form.content.trim()
      });
      if (created.existing) return openExisting(created);
      onCreated(created.ticket_id, "", false);
      onClose();
    } catch (err) {
      setError(err.message || "Không thể tạo yêu cầu hỗ trợ.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title="Tạo yêu cầu CSKH" onClose={() => !submitting && onClose()}>
      <Alert>{error}</Alert>

      <form onSubmit={handleSubmit}>
        <Field label="Tiêu đề yêu cầu" htmlFor="ticket-subject" required>
          <input
            id="ticket-subject" autoFocus
            className="control"
            placeholder="Ví dụ: Kiểm tra tiến độ giao đơn ORD-…"
            required
            value={form.subject}
            onChange={e => setForm({ ...form, subject: e.target.value })}
          />
        </Field>

        <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
          <Field label="Phân loại" htmlFor="ticket-type" required>
            <select
              id="ticket-type"
              className="control"
              value={form.ticket_type}
              onChange={e => setForm({ ...form, ticket_type: e.target.value })}
            >
              <option value="INFORMATION">Thông tin</option>
              <option value="ORDER_SUPPORT">Hỗ trợ đơn hàng</option>
              <option value="COMPLAINT">Khiếu nại</option>
              <option value="RETURN_REFUND">Đổi trả / Hoàn tiền</option>
            </select>
          </Field>

          <Field label="Mức độ ưu tiên" htmlFor="ticket-priority">
            <select
              id="ticket-priority"
              className="control"
              value={form.priority}
              onChange={e => setForm({ ...form, priority: e.target.value })}
            >
              <option value="LOW">Thấp</option>
              <option value="MEDIUM">Trung bình</option>
              <option value="HIGH">Cao</option>
              <option value="URGENT">Khẩn cấp</option>
            </select>
          </Field>
        </div>

        <div style={{ marginBottom: "var(--space-4)", minWidth: 0 }}>
          <Field label={initialOrder ? "Đơn hàng cần hỗ trợ" : "Đơn hàng cần hỗ trợ (tùy chọn)"} htmlFor="ticket-order">
            <select id="ticket-order" className="control" value={form.order_id}
              disabled={!!initialOrder || !orders?.length || submitting}
              onChange={e => {
                setLookup(null);
                setError("");
                setForm({ ...form, order_id: e.target.value });
              }}>
              <option value="">
                {ordersFailed ? "Không thể tải đơn hàng" : !orders ? "Đang tải đơn hàng…"
                  : orders.length ? "Không liên quan đến đơn hàng" : "Bạn chưa có đơn hàng"}
              </option>
              {orders?.map(order => (
                <option key={order.order_id} value={order.order_id}>
                  {order.order_code} · {formatDateTime(order.created_at)} · {money(order.total_amount)} · {resolveStatusMeta(ORDER_STATUS_META, order.order_status).label}
                </option>
              ))}
            </select>
          </Field>
          {checking && <div role="status" className="cell-sub">Đang kiểm tra yêu cầu hỗ trợ…</div>}
          {lookupFailed && (
            <Alert>
              Không thể kiểm tra yêu cầu của đơn hàng này.{" "}
              <Button type="button" size="sm" onClick={() => {
                setLookup(null);
                setRetry(n => n + 1);
              }}>Thử lại</Button>
            </Alert>
          )}
          {activeTicket && (
            <div className="ticket-existing" role="status">
              <div>
                Đơn hàng này đã có yêu cầu <strong>{activeTicket.ticket_code}</strong>
                {" · "}{resolveStatusMeta(TICKET_STATUS_META, activeTicket.status).label}
              </div>
              <Button type="button" variant="primary" size="sm" onClick={() => openExisting(activeTicket)}>
                Mở hội thoại
              </Button>
            </div>
          )}
          {ordersFailed && (
            <Button type="button" size="sm" onClick={() => setAttempt(n => n + 1)}>Tải lại đơn hàng</Button>
          )}
        </div>

        <Field label="Nội dung chi tiết" htmlFor="ticket-content" required>
          <textarea
            id="ticket-content"
            className="control"
            placeholder="Mô tả vấn đề bạn đang gặp phải để nhân viên hỗ trợ nhanh nhất…"
            required
            value={form.content}
            onChange={e => setForm({ ...form, content: e.target.value })}
          />
        </Field>

        <div className="form-actions">
          <Button onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" disabled={blocked} loading={submitting}>
            {submitting ? "Đang gửi…" : "Tạo yêu cầu"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
