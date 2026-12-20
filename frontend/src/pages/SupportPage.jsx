import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { get, patch, post } from "../lib/api";
import {
  formatDateTime,
  formatNumber,
  getInitials,
  getUserRoles,
  money,
  ORDER_STATUS_META,
  resolveStatusMeta,
  TICKET_PRIORITY_META,
  TICKET_STATUS_META,
  TICKET_TYPE_LABELS,
  TIER_META
} from "../lib/format";
import {
  IconCheck,
  IconPanelRight,
  IconPlus,
  IconSearch,
  IconSend,
  IconStar,
  IconSupport,
  IconUserCheck
} from "../components/Icons";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  TableSkeleton,
  useToast
} from "../components/ui";

export function SupportPage({ user }) {
  const roles = getUserRoles(user);
  const isStaff = roles.includes("CS_AGENT") || roles.includes("CS_MANAGER");
  const isCustomer = roles.includes("CUSTOMER") && !isStaff;

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [queueTab, setQueueTab] = useState("ALL");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [customerCtx, setCustomerCtx] = useState(null);
  const [orderCtx, setOrderCtx] = useState(null);
  const [contextOpen, setContextOpen] = useState(false);

  // Composer & Ticket Controls
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaDraft, setMetaDraft] = useState({
    status: "OPEN",
    priority: "MEDIUM",
    resolution_note: ""
  });

  // Customer post-resolution review
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewedIds, setReviewedIds] = useState([]);

  const threadRef = useRef(null);
  const toast = useToast();

  const loadTickets = useCallback(async () => {
    try {
      setError("");
      const data = await get("/support/tickets");
      setTickets(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Không thể tải danh sách yêu cầu hỗ trợ.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const openTicket = useCallback(
    async ticketId => {
      try {
        setLoadingThread(true);
        setCustomerCtx(null);
        setOrderCtx(null);
        const detail = await get(`/support/tickets/${ticketId}`);
        setSelected(detail);
        setMetaDraft({
          status: detail.ticket.status || "OPEN",
          priority: detail.ticket.priority || "MEDIUM",
          resolution_note: detail.ticket.resolution_note || ""
        });

        if (isStaff && detail.ticket.customer_id) {
          get(`/customers/${detail.ticket.customer_id}`)
            .then(setCustomerCtx)
            .catch(() => {});
        }
        if (detail.ticket.order_id) {
          get(`/orders/${detail.ticket.order_id}`)
            .then(setOrderCtx)
            .catch(() => {});
        }
      } catch (err) {
        toast.error(err.message || "Không thể tải hội thoại.");
      } finally {
        setLoadingThread(false);
      }
    },
    [isStaff, toast]
  );

  // Auto-select first ticket for agents so workspace opens populated
  useEffect(() => {
    if (!loading && tickets.length > 0 && !selected) {
      openTicket(tickets[0].ticket_id);
    }
  }, [loading, tickets, selected, openTicket]);

  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [selected?.messages?.length, selected?.ticket?.ticket_id]);

  const filteredTickets = useMemo(() => {
    const kw = query.trim().toLowerCase();
    return tickets.filter(t => {
      if (queueTab === "OPEN" && t.status !== "OPEN") return false;
      if (
        queueTab === "IN_PROGRESS" &&
        !["IN_PROGRESS", "WAITING_CUSTOMER"].includes(t.status)
      ) {
        return false;
      }
      if (queueTab === "CLOSED" && !["RESOLVED", "CLOSED"].includes(t.status)) {
        return false;
      }
      if (kw) {
        const hay = `${t.ticket_code || ""} ${t.subject || ""} ${
          t.customer_name || ""
        }`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [tickets, queueTab, query]);

  const handleQueueKeyDown = e => {
    if (!filteredTickets.length) return;
    const idx = filteredTickets.findIndex(
      t => t.ticket_id === selected?.ticket?.ticket_id
    );
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = filteredTickets[Math.min(filteredTickets.length - 1, idx + 1)];
      if (next) openTicket(next.ticket_id);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = filteredTickets[Math.max(0, idx - 1)];
      if (prev) openTicket(prev.ticket_id);
    }
  };

  const handleSend = async e => {
    e.preventDefault();
    if (!msg.trim() || !selected?.ticket?.ticket_id) return;
    try {
      setSending(true);
      await post(`/support/tickets/${selected.ticket.ticket_id}/messages`, {
        content: msg.trim()
      });
      setMsg("");
      const detail = await get(`/support/tickets/${selected.ticket.ticket_id}`);
      setSelected(detail);
      setMetaDraft({
        status: detail.ticket.status,
        priority: detail.ticket.priority,
        resolution_note: detail.ticket.resolution_note || ""
      });
      loadTickets();
    } catch (err) {
      toast.error(err.message || "Không thể gửi tin nhắn.");
    } finally {
      setSending(false);
    }
  };

  const handleUpdateMeta = async patchBody => {
    if (!selected?.ticket?.ticket_id) return;
    try {
      setSavingMeta(true);
      await patch(`/support/tickets/${selected.ticket.ticket_id}`, patchBody);
      const detail = await get(`/support/tickets/${selected.ticket.ticket_id}`);
      setSelected(detail);
      setMetaDraft({
        status: detail.ticket.status,
        priority: detail.ticket.priority,
        resolution_note: detail.ticket.resolution_note || ""
      });
      await loadTickets();
      toast.success("Đã cập nhật trạng thái yêu cầu.");
    } catch (err) {
      toast.error(err.message || "Không thể cập nhật yêu cầu.");
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSubmitReview = async e => {
    e.preventDefault();
    if (!selected?.ticket?.ticket_id) return;
    try {
      setSubmittingReview(true);
      await post(`/support/tickets/${selected.ticket.ticket_id}/review`, {
        rating: Number(reviewRating),
        comment: reviewComment.trim() || undefined
      });
      setReviewedIds(prev => [...prev, selected.ticket.ticket_id]);
      setReviewComment("");
      toast.success("Cảm ơn bạn đã đánh giá chất lượng hỗ trợ.");
    } catch (err) {
      toast.error(err.message || "Không thể gửi đánh giá (có thể bạn đã đánh giá trước đó).");
    } finally {
      setSubmittingReview(false);
    }
  };

  const openCount = tickets.filter(t => t.status === "OPEN").length;
  const inProgressCount = tickets.filter(t =>
    ["IN_PROGRESS", "WAITING_CUSTOMER"].includes(t.status)
  ).length;
  const closedCount = tickets.filter(t => ["RESOLVED", "CLOSED"].includes(t.status)).length;

  return (
    <>
      <div className={`cs-workspace ${isCustomer ? "cs-workspace-customer" : ""}`}>
        {/* Panel 1: Ticket Queue */}
        <section className="cs-pane cs-pane-queue" aria-label="Hàng đợi yêu cầu hỗ trợ">
          <div className="cs-pane-head">
            <div>
              <h2 className="panel-title">Hàng đợi CSKH</h2>
              <span className="text-muted num" style={{ fontSize: "var(--text-xs)" }}>
                {formatNumber(filteredTickets.length)} yêu cầu
              </span>
            </div>
            {isCustomer && (
              <Button variant="primary" size="sm" onClick={() => setShowNew(true)}>
                <IconPlus />
                Tạo yêu cầu
              </Button>
            )}
          </div>

          <div className="cs-queue-controls">
            <div className="input-with-icon">
              <IconSearch className="input-lead-icon" />
              <label htmlFor="cs-queue-search" className="sr-only">
                Tìm kiếm yêu cầu hỗ trợ
              </label>
              <input
                id="cs-queue-search"
                type="search"
                className="control"
                style={{ minHeight: 34, fontSize: "var(--text-xs)" }}
                placeholder="Tìm mã ticket, tiêu đề, khách hàng…"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </div>

            <div className="cs-queue-tabs" role="tablist" aria-label="Lọc hàng đợi">
              {[
                { id: "ALL", label: `Tất cả (${tickets.length})` },
                { id: "OPEN", label: `Mở (${openCount})` },
                { id: "IN_PROGRESS", label: `Xử lý (${inProgressCount})` },
                { id: "CLOSED", label: `Xong (${closedCount})` }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={queueTab === tab.id}
                  className={`cs-qtab ${queueTab === tab.id ? "is-active" : ""}`}
                  onClick={() => setQueueTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading && tickets.length === 0 ? (
            <TableSkeleton rows={5} />
          ) : error ? (
            <ErrorState message={error} onRetry={loadTickets} />
          ) : filteredTickets.length === 0 ? (
            <EmptyState
              icon={<IconSupport />}
              title="Không có yêu cầu nào"
              description={
                isCustomer
                  ? "Tạo yêu cầu mới để trao đổi trực tiếp với nhân viên CSKH."
                  : "Không có ticket nào thuộc bộ lọc hiện tại."
              }
              action={
                isCustomer && (
                  <Button variant="primary" size="sm" onClick={() => setShowNew(true)}>
                    <IconPlus />
                    Tạo yêu cầu
                  </Button>
                )
              }
            />
          ) : (
            <div
              className="ticket-list"
              role="list"
              onKeyDown={handleQueueKeyDown}
            >
              {filteredTickets.map(t => {
                const isSelected = selected?.ticket?.ticket_id === t.ticket_id;
                const statusMeta = resolveStatusMeta(TICKET_STATUS_META, t.status);
                const priorityMeta = resolveStatusMeta(TICKET_PRIORITY_META, t.priority);
                return (
                  <button
                    key={t.ticket_id}
                    type="button"
                    className={`ticket-item ${isSelected ? "is-selected" : ""}`}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => openTicket(t.ticket_id)}
                  >
                    <div className="ticket-item-top">
                      <div className="ticket-customer-row">
                        <span className="user-avatar ticket-avatar" aria-hidden="true">
                          {getInitials(t.customer_name || "KH")}
                        </span>
                        <span className="truncate text-secondary" style={{ fontSize: "var(--text-xs)", fontWeight: 600 }}>
                          {t.customer_name || t.ticket_code}
                        </span>
                      </div>
                      <Badge tone={statusMeta.tone} dot>
                        {statusMeta.label}
                      </Badge>
                    </div>
                    <span className="ticket-subject">{t.subject}</span>
                    <div className="ticket-meta">
                      <span className="mono text-muted" style={{ fontSize: "0.6875rem" }}>
                        {t.ticket_code}
                      </span>
                      <Badge tone={priorityMeta.tone}>{priorityMeta.label}</Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Panel 2: Active Conversation Thread */}
        <section className="cs-pane cs-pane-thread" aria-label="Hội thoại chi tiết">
          {loadingThread ? (
            <TableSkeleton rows={5} />
          ) : selected ? (
            <>
              <div className="cs-pane-head">
                <div style={{ minWidth: 0 }}>
                  <h2 className="panel-title truncate">{selected.ticket.subject}</h2>
                  <p className="panel-subtitle">
                    <span className="mono">{selected.ticket.ticket_code}</span> ·{" "}
                    {TICKET_TYPE_LABELS[selected.ticket.ticket_type] || selected.ticket.ticket_type}
                    {selected.ticket.agent_name ? ` · Phụ trách: ${selected.ticket.agent_name}` : ""}
                  </p>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {isStaff && selected.ticket.assigned_agent_id !== user.user_id && (
                    <Button
                      size="sm"
                      loading={savingMeta}
                      onClick={() =>
                        handleUpdateMeta({
                          assigned_agent_id: user.user_id,
                          status:
                            selected.ticket.status === "OPEN"
                              ? "IN_PROGRESS"
                              : selected.ticket.status
                        })
                      }
                    >
                      <IconUserCheck />
                      Nhận xử lý
                    </Button>
                  )}

                  {isStaff &&
                    !["RESOLVED", "CLOSED"].includes(selected.ticket.status) && (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={savingMeta}
                        onClick={() => handleUpdateMeta({ status: "RESOLVED" })}
                      >
                        <IconCheck />
                        Giải quyết
                      </Button>
                    )}

                  {isStaff && (
                    <Button
                      size="sm"
                      iconOnly
                      className="cs-context-toggle"
                      aria-label="Mở bảng thông tin khách hàng"
                      aria-expanded={contextOpen}
                      onClick={() => setContextOpen(v => !v)}
                    >
                      <IconPanelRight />
                    </Button>
                  )}
                </div>
              </div>

              <div className="chat-thread" ref={threadRef} aria-live="polite">
                {selected.messages.length === 0 ? (
                  <EmptyState
                    title="Chưa có tin nhắn"
                    description="Gửi tin nhắn đầu tiên ở khung bên dưới."
                  />
                ) : (
                  selected.messages.map((m, idx) => {
                    const isMine = m.sender_id === user.user_id;
                    return (
                      <div
                        key={m.message_id || idx}
                        className={`chat-bubble ${isMine ? "is-mine" : ""}`}
                      >
                        <div className="chat-sender">{m.sender_name || "Hệ thống"}</div>
                        <p className="chat-text">{m.content}</p>
                        <span className="chat-time">{formatDateTime(m.sent_at)}</span>
                      </div>
                    );
                  })
                )}

                {isCustomer &&
                  ["RESOLVED", "CLOSED"].includes(selected.ticket.status) &&
                  !reviewedIds.includes(selected.ticket.ticket_id) && (
                    <form
                      onSubmit={handleSubmitReview}
                      style={{
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-default)",
                        borderRadius: "var(--radius-md)",
                        padding: "var(--space-4)",
                        marginTop: "var(--space-2)"
                      }}
                    >
                      <div className="cell-primary" style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                        <IconStar style={{ width: 15, height: 15, color: "var(--warning-text)" }} />
                        <span>Đánh giá mức độ hài lòng về hỗ trợ này</span>
                      </div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <label htmlFor="review-rating" className="sr-only">
                          Số sao đánh giá
                        </label>
                        <select
                          id="review-rating"
                          className="control index-select"
                          value={reviewRating}
                          onChange={e => setReviewRating(e.target.value)}
                        >
                          <option value="5">5 sao — Rất hài lòng</option>
                          <option value="4">4 sao — Hài lòng</option>
                          <option value="3">3 sao — Bình thường</option>
                          <option value="2">2 sao — Chưa tốt</option>
                          <option value="1">1 sao — Không hài lòng</option>
                        </select>
                        <input
                          className="control"
                          style={{ flex: 1, minWidth: 160, minHeight: 36 }}
                          placeholder="Góp ý thêm (tùy chọn)…"
                          value={reviewComment}
                          onChange={e => setReviewComment(e.target.value)}
                        />
                        <Button type="submit" size="sm" variant="primary" loading={submittingReview}>
                          Gửi đánh giá
                        </Button>
                      </div>
                    </form>
                  )}
              </div>

              <form className="chat-composer" onSubmit={handleSend}>
                <label htmlFor="support-message-input" className="sr-only">
                  Nhập tin nhắn phản hồi
                </label>
                <input
                  id="support-message-input"
                  className="control"
                  value={msg}
                  onChange={e => setMsg(e.target.value)}
                  placeholder="Nhập phản hồi và nhấn Enter để gửi…"
                  disabled={sending}
                />
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!msg.trim()}
                  loading={sending}
                >
                  <IconSend />
                  {sending ? "Đang gửi…" : "Gửi"}
                </Button>
              </form>
            </>
          ) : (
            <EmptyState
              icon={<IconSupport />}
              title="Chọn một yêu cầu để xử lý"
              description="Chọn yêu cầu trong hàng đợi bên trái để xem lịch sử trao đổi và thông tin khách hàng."
            />
          )}
        </section>

        {/* Panel 3: Agent Context Inspector (Chatwoot ContactPanel pattern) */}
        {isStaff && (
          <aside
            className={`cs-pane cs-pane-context ${contextOpen ? "is-open" : ""}`}
            aria-label="Thông tin khách hàng và xử lý yêu cầu"
          >
            <div className="cs-pane-head">
              <h2 className="panel-title">Bối cảnh &amp; Xử lý</h2>
              <Button
                variant="ghost"
                size="sm"
                className="cs-context-toggle"
                onClick={() => setContextOpen(false)}
              >
                Đóng
              </Button>
            </div>

            {!selected ? (
              <div className="cs-context-section text-muted" style={{ fontSize: "var(--text-xs)" }}>
                Chọn một yêu cầu để xem hồ sơ khách hàng và trạng thái xử lý.
              </div>
            ) : (
              <>
                <div className="cs-context-section">
                  <div className="cs-context-title">Hồ sơ khách hàng</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                    <span className="user-avatar" aria-hidden="true">
                      {getInitials(selected.ticket.customer_name || "KH")}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div className="cell-primary truncate">
                        {selected.ticket.customer_name || "Khách hàng"}
                      </div>
                      {customerCtx?.profile?.member_code && (
                        <span className="mono text-muted" style={{ fontSize: "var(--text-xs)" }}>
                          {customerCtx.profile.member_code}
                        </span>
                      )}
                    </div>
                  </div>

                  {customerCtx ? (
                    <>
                      <div className="cs-kv-row">
                        <span className="text-muted">Điện thoại</span>
                        <span className="num">{customerCtx.user?.phone || "—"}</span>
                      </div>
                      <div className="cs-kv-row">
                        <span className="text-muted">Email</span>
                        <span className="truncate">{customerCtx.user?.email || "—"}</span>
                      </div>
                      {customerCtx.profile && (
                        <>
                          <div className="cs-kv-row">
                            <span className="text-muted">Hạng hội viên</span>
                            <Badge
                              tone={
                                resolveStatusMeta(TIER_META, customerCtx.profile.membership_tier)
                                  .tone
                              }
                            >
                              {
                                resolveStatusMeta(TIER_META, customerCtx.profile.membership_tier)
                                  .label
                              }
                            </Badge>
                          </div>
                          <div className="cs-kv-row">
                            <span className="text-muted">Điểm tích lũy</span>
                            <strong className="num">
                              {formatNumber(customerCtx.profile.loyalty_points)}
                            </strong>
                          </div>
                          <div className="cs-kv-row">
                            <span className="text-muted">Tổng chi tiêu</span>
                            <strong className="num">
                              {money(customerCtx.profile.total_spent)}
                            </strong>
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <span className="text-muted" style={{ fontSize: "var(--text-xs)" }}>
                      Đang tải hồ sơ hội viên…
                    </span>
                  )}
                </div>

                {orderCtx?.order && (
                  <div className="cs-context-section">
                    <div className="cs-context-title">Đơn hàng liên quan</div>
                    <div className="cs-kv-row">
                      <span className="text-muted">Mã đơn</span>
                      <span className="mono cell-primary">{orderCtx.order.order_code}</span>
                    </div>
                    <div className="cs-kv-row">
                      <span className="text-muted">Trạng thái</span>
                      <Badge
                        tone={resolveStatusMeta(ORDER_STATUS_META, orderCtx.order.order_status).tone}
                        dot
                      >
                        {resolveStatusMeta(ORDER_STATUS_META, orderCtx.order.order_status).label}
                      </Badge>
                    </div>
                    <div className="cs-kv-row">
                      <span className="text-muted">Tổng tiền</span>
                      <strong className="num">{money(orderCtx.order.total_amount)}</strong>
                    </div>
                  </div>
                )}

                <div className="cs-context-section">
                  <div className="cs-context-title">Thuộc tính &amp; Trạng thái ticket</div>
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      handleUpdateMeta({
                        status: metaDraft.status,
                        priority: metaDraft.priority,
                        resolution_note: metaDraft.resolution_note
                      });
                    }}
                  >
                    <Field label="Trạng thái xử lý" htmlFor="cs-status-select">
                      <select
                        id="cs-status-select"
                        className="control"
                        style={{ minHeight: 34, fontSize: "var(--text-xs)" }}
                        value={metaDraft.status}
                        onChange={e => setMetaDraft({ ...metaDraft, status: e.target.value })}
                      >
                        <option value="OPEN">Mới mở</option>
                        <option value="IN_PROGRESS">Đang xử lý</option>
                        <option value="WAITING_CUSTOMER">Chờ khách hàng</option>
                        <option value="RESOLVED">Đã giải quyết</option>
                        <option value="CLOSED">Đã đóng</option>
                      </select>
                    </Field>

                    <Field label="Mức độ ưu tiên" htmlFor="cs-priority-select">
                      <select
                        id="cs-priority-select"
                        className="control"
                        style={{ minHeight: 34, fontSize: "var(--text-xs)" }}
                        value={metaDraft.priority}
                        onChange={e => setMetaDraft({ ...metaDraft, priority: e.target.value })}
                      >
                        <option value="LOW">Thấp</option>
                        <option value="MEDIUM">Trung bình</option>
                        <option value="HIGH">Cao</option>
                        <option value="URGENT">Khẩn cấp</option>
                      </select>
                    </Field>

                    <Field label="Ghi chú kết quả xử lý" htmlFor="cs-resolution-note">
                      <textarea
                        id="cs-resolution-note"
                        className="control"
                        style={{ minHeight: 72, fontSize: "var(--text-xs)" }}
                        placeholder="Tóm tắt hướng xử lý cho yêu cầu này…"
                        value={metaDraft.resolution_note}
                        onChange={e =>
                          setMetaDraft({ ...metaDraft, resolution_note: e.target.value })
                        }
                      />
                    </Field>

                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      fullWidth
                      loading={savingMeta}
                    >
                      {savingMeta ? "Đang lưu…" : "Lưu cập nhật ticket"}
                    </Button>
                  </form>
                </div>
              </>
            )}
          </aside>
        )}
      </div>

      {showNew && isCustomer && (
        <NewTicketModal
          onClose={() => setShowNew(false)}
          onCreated={() => {
            loadTickets();
            toast.success("Đã tạo yêu cầu hỗ trợ mới.");
          }}
        />
      )}
    </>
  );
}

function NewTicketModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    subject: "",
    ticket_type: "INFORMATION",
    priority: "MEDIUM",
    content: ""
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async e => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await post("/support/tickets", {
        subject: form.subject.trim(),
        ticket_type: form.ticket_type,
        priority: form.priority,
        content: form.content.trim()
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err.message || "Không thể tạo yêu cầu hỗ trợ.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title="Tạo yêu cầu CSKH" onClose={onClose}>
      <Alert>{error}</Alert>

      <form onSubmit={handleSubmit}>
        <Field label="Tiêu đề yêu cầu" htmlFor="ticket-subject" required>
          <input
            id="ticket-subject"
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
          <Button type="submit" variant="primary" loading={submitting}>
            {submitting ? "Đang gửi…" : "Tạo yêu cầu"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
