import { usePageState } from "../lib/PageMemory";
import { ConversationActions } from "../components/ConversationActions";
import { NewTicketModal } from "../components/NewTicketModal";
import { OrderCancelReason } from "../components/OrderCancelReason";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DelegateTicket, DelegationInbox } from "../components/TicketDelegations";
import { io } from "socket.io-client";
import { BASE, get, patch, post } from "../lib/api";
import {
  formatDateTime,
  formatNumber,
  getInitials,
  getUserRoles,
  money,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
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

function isInProgress(ticket) {
  return ["IN_PROGRESS", "WAITING_CUSTOMER"].includes(ticket.status);
}

function isMyActiveTicket(ticket, userId) {
  return ticket.assigned_agent_id === userId && isInProgress(ticket);
}

export function SupportPage({ user, initialTicketId, initialDraft = "" }) {
  const roles = getUserRoles(user);
  const isStaff = roles.includes("CS_AGENT") || roles.includes("CS_MANAGER");
  const isCustomer = roles.includes("CUSTOMER") && !isStaff;

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [queueTab, setQueueTab] = usePageState("SupportPage.queueTab", "ALL");
  const [query, setQuery] = usePageState("SupportPage.query", "");
  const [selected, setSelected] = useState(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [customerCtx, setCustomerCtx] = useState(null);
  const [orderCtx, setOrderCtx] = useState(null);
  const [delegating, setDelegating] = useState(null);
  const [showRequest, setShowRequest] = useState(false);
  const [orderError, setOrderError] = useState(false);
  const requestVersion = useRef(0);
  const [contextOpen, setContextOpen] = usePageState("SupportPage.contextOpen", false);

  // Composer & Ticket Controls
  const [lastTicket, setLastTicket] = usePageState("SupportPage.lastTicket", null);
  const [drafts, setDrafts] = usePageState("SupportPage.drafts", {});
  const ticketId = selected?.ticket.ticket_id;
  const msg = drafts[ticketId] || "";
  const setMsg = (text, id = ticketId) => {
    if (!id) return;
    setDrafts(prev => {
      const next = { ...prev };
      if (text) next[id] = text;
      else delete next[id];
      return next;
    });
  };
  const [sending, setSending] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaDraft, setMetaDraft] = useState({
    status: "OPEN",
    priority: "MEDIUM",
    resolution_note: ""
  });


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
      const version = ++requestVersion.current;
      setShowRequest(false);
      setOrderError(false);
      try {
        setLoadingThread(true);
        setCustomerCtx(null);
        setOrderCtx(null);
        const detail = await get(`/support/tickets/${ticketId}`);
        if (version !== requestVersion.current) return;
        setSelected(detail);
        setLastTicket(detail.ticket.ticket_id);
        setMetaDraft({
          status: detail.ticket.status || "OPEN",
          priority: detail.ticket.priority || "MEDIUM",
          resolution_note: detail.ticket.resolution_note || ""
        });

        if (isStaff && detail.ticket.customer_id) {
          get(`/customers/${detail.ticket.customer_id}`)
            .then(data => { if (version === requestVersion.current) setCustomerCtx(data); })
            .catch(() => {});
        }
        if (detail.ticket.order_id) {
          get(`/orders/${detail.ticket.order_id}`)
            .then(data => { if (version === requestVersion.current) setOrderCtx(data); })
            .catch(() => { if (version === requestVersion.current) setOrderError(true); });
        }
      } catch (err) {
        if (version !== requestVersion.current) return;
        setSelected(null);
        toast.error(err.message || "Không thể tải hội thoại.");
      } finally {
        if (version === requestVersion.current) setLoadingThread(false);
      }
    },
    [isStaff, toast, setLastTicket]
  );

  const [revision, setRevision] = useState(0);
  const [delegationRevision, setDelegationRevision] = useState(0);
  const [connected, setConnected] = useState(false);
  const synced = useRef(0);

  useEffect(() => {
    const socket = io(new URL(BASE, window.location.href).origin, {
      auth: { token: localStorage.getItem("cskh_token") },
      autoConnect: false
    });
    const refresh = () => setRevision(n => n + 1);
    const refreshDelegations = () => setDelegationRevision(n => n + 1);
    socket.on("tickets:changed", refresh);
    socket.on("delegations:changed", refreshDelegations);
    socket.on("connect", () => {
      setConnected(true);
      refresh();
      refreshDelegations();
    });
    socket.on("disconnect", () => setConnected(false));
    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [user.user_id]);

  // Refresh shared assignments and messages without replacing unsaved staff edits.
  useEffect(() => {
    if (loadingThread || sending || savingMeta) return;
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const [rows, detail] = await Promise.all([
          get("/support/tickets"),
          selected ? get(`/support/tickets/${selected.ticket.ticket_id}`) : null
        ]);
        if (!active) return;
        synced.current = revision;
        setTickets(rows);
        if (detail) {
          const previous = selected.ticket;
          setMetaDraft(draft => ({
            status: draft.status === previous.status ? detail.ticket.status : draft.status,
            priority: draft.priority === previous.priority ? detail.ticket.priority : draft.priority,
            resolution_note: draft.resolution_note === (previous.resolution_note || "")
              ? detail.ticket.resolution_note || "" : draft.resolution_note
          }));
          setSelected(detail);
        }
      } catch {
        // Keep the current thread until the next refresh.
      } finally {
        pending = false;
      }
    };
    if (synced.current !== revision) refresh();
    // Poll only while disconnected. A reconnect always requests the latest state.
    const timer = connected ? null : setInterval(refresh, 10000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [selected, loadingThread, sending, savingMeta, revision, connected]);

  // Open the exact ticket returned by the order form, independent of queue order.
  useEffect(() => {
    if (requestVersion.current) return;
    const saved = tickets.find(t => t.ticket_id === lastTicket);
    const target = initialTicketId ?? saved?.ticket_id ?? (isCustomer ? tickets[0]?.ticket_id : null);
    if (initialTicketId) {
      setQueueTab("ALL");
      setQuery("");
      if (initialDraft) setMsg(initialDraft, initialTicketId);
    }
    if (target) openTicket(target);
  }, [isCustomer, initialTicketId, initialDraft, lastTicket, tickets, openTicket]);

  const pendingScroll = useRef(initialTicketId);
  useEffect(() => {
    if (!pendingScroll.current || ticketId !== pendingScroll.current || loading || loadingThread) return;
    pendingScroll.current = null;
    threadRef.current?.scrollIntoView({ block: "center" });
  }, [ticketId, loading, loadingThread]);

  const unreadId = isStaff && tickets.find(t => t.ticket_id === ticketId)?.latest_unread_id;

  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [selected?.messages?.length, ticketId, loadingThread]);

  useEffect(() => {
    if (!unreadId || loadingThread || showRequest || delegating || contextOpen) return;
    const bubble = threadRef.current?.querySelector(`[data-message-id="${unreadId}"]`);
    if (!bubble) return;

    let visible = false;
    let pending = false;
    const markRead = async () => {
      if (pending || !visible || document.hidden || document.querySelector('[role="dialog"]')) return;
      pending = true;
      try {
        await patch(`/support/tickets/${ticketId}/read`, { message_id: unreadId });
        await loadTickets();
      } catch {
        pending = false;
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      markRead();
    });
    observer.observe(bubble);
    document.addEventListener("visibilitychange", markRead);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", markRead);
    };
  }, [ticketId, unreadId, selected, loadingThread, showRequest, delegating, contextOpen, loadTickets]);

  const filteredTickets = useMemo(() => {
    const kw = query.trim().toLowerCase();
    return tickets.filter(t => {
      if (queueTab === "UNREAD" && !t.unread_count) return false;
      if (queueTab === "OPEN" && t.status !== "OPEN") return false;
      if (queueTab === "IN_PROGRESS" && !isInProgress(t)) return false;
      if (queueTab === "MINE" && !isMyActiveTicket(t, user.user_id)) return false;
      if (queueTab === "CLOSED" && !["RESOLVED", "CLOSED"].includes(t.status)) {
        return false;
      }
      if (kw) {
        const fields = isCustomer
          ? [t.subject, t.order_code]
          : [t.ticket_code, t.subject, t.customer_name];
        return fields.some(value => value?.toLowerCase().includes(kw));
      }
      return true;
    });
  }, [tickets, queueTab, query, user.user_id, isCustomer]);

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

  const unassigned = isStaff && selected?.ticket.assigned_agent_id == null;
  const canReply = isCustomer || selected?.ticket.assigned_agent_id === user.user_id;
  const readOnly = unassigned || (!canReply && !roles.includes("CS_MANAGER"));

  const claimTicket = async () => {
    if (!unassigned || savingMeta || !ticketId) return;
    const version = requestVersion.current;
    setSavingMeta(true);
    try {
      await post(`/support/tickets/${ticketId}/claim`, {});
      toast.success("Đã nhận xử lý ticket.");
    } catch (err) {
      toast.error(err.message || "Không thể nhận xử lý ticket.");
    } finally {
      if (version === requestVersion.current) await openTicket(ticketId);
      setSavingMeta(false);
      setRevision(n => n + 1);
    }
  };

  const handleSend = async e => {
    e.preventDefault();
    if (!canReply || !msg.trim() || !selected?.ticket?.ticket_id) return;
    try {
      const version = requestVersion.current;
      setSending(true);
      await post(`/support/tickets/${selected.ticket.ticket_id}/messages`, {
        content: msg.trim()
      });
      setMsg("");
      const detail = await get(`/support/tickets/${selected.ticket.ticket_id}`);
      if (version !== requestVersion.current) return;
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
    if (readOnly) return;
    if (!selected?.ticket?.ticket_id) return;
    try {
      const version = requestVersion.current;
      setSavingMeta(true);
      await patch(`/support/tickets/${selected.ticket.ticket_id}`, patchBody);
      const detail = await get(`/support/tickets/${selected.ticket.ticket_id}`);
      if (version !== requestVersion.current) return;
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

  const unreadCount = tickets.filter(t => t.unread_count > 0).length;
  const openCount = tickets.filter(t => t.status === "OPEN").length;
  const inProgressCount = tickets.filter(isInProgress).length;
  const mineCount = tickets.filter(t => isMyActiveTicket(t, user.user_id)).length;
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
            {isStaff && (
              <DelegationInbox revision={delegationRevision} connected={connected} userId={user.user_id} onSelect={id => {
                setQuery("");
                setQueueTab("ALL");
                setContextOpen(false);
                openTicket(id);
              }} />
            )}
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
                {isCustomer ? "Tìm theo tiêu đề hoặc mã đơn hàng" : "Tìm kiếm yêu cầu hỗ trợ"}
              </label>
              <input
                id="cs-queue-search"
                type="search"
                className="control"
                style={{ minHeight: 34, fontSize: "var(--text-xs)" }}
                placeholder={isCustomer ? "Tìm tiêu đề hoặc mã đơn hàng…" : "Tìm mã ticket, tiêu đề, khách hàng…"}
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </div>

            <div className="cs-queue-tabs" role="tablist" aria-label="Lọc hàng đợi">
              {[
                { id: "ALL", label: `Tất cả (${tickets.length})` },
                { id: "OPEN", label: `Đang mở (${openCount})` },
                { id: "IN_PROGRESS", label: `Xử lý (${inProgressCount})` },
                { id: "CLOSED", label: `Xong (${closedCount})` },
                ...(isStaff ? [
                  { id: "MINE", label: `Tôi đang xử lý (${mineCount})` },
                  { id: "UNREAD", label: `Chưa đọc (${unreadCount})` }
                ] : [])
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
                    className={`ticket-item ${isSelected ? "is-selected" : ""} ${isStaff && t.unread_count > 0 ? "has-unread" : ""}`}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => openTicket(t.ticket_id)}
                  >
                    <div className="ticket-item-top">
                      <div className="ticket-customer-row">
                        <span className="user-avatar ticket-avatar" aria-hidden="true">
                          {getInitials(t.customer_name || "KH")}
                        </span>
                        <span className="truncate text-secondary" style={{ fontSize: "var(--text-xs)", fontWeight: 600 }}>
                          {t.customer_name || (isCustomer ? "Khách hàng" : t.ticket_code)}
                        </span>
                      </div>
                      <Badge tone={statusMeta.tone} dot>
                        {statusMeta.label}
                      </Badge>
                    </div>
                    <span className="ticket-subject">{t.subject}</span>
                    {isStaff && (
                      <span className="cell-sub">
                        {t.agent_name ? `Phụ trách: ${t.agent_name}` : "Chưa có người phụ trách"}
                      </span>
                    )}
                    <div className="ticket-meta">
                      <span className="mono text-muted" style={{ fontSize: "0.6875rem" }}>
                        {isCustomer
                          ? t.order_code || TICKET_TYPE_LABELS[t.ticket_type] || t.ticket_type
                          : t.ticket_code}
                      </span>
                      <Badge tone={priorityMeta.tone}>{priorityMeta.label}</Badge>
                      {isStaff && t.unread_count > 0 && (
                        <span className="ticket-unread">{formatNumber(t.unread_count)} tin mới</span>
                      )}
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
                    {(!isCustomer || selected.ticket.order_code) && (
                      <><span className="mono">{isCustomer ? selected.ticket.order_code : selected.ticket.ticket_code}</span> ·{" "}</>
                    )}
                    {TICKET_TYPE_LABELS[selected.ticket.ticket_type] || selected.ticket.ticket_type}
                    {isStaff && selected.ticket.agent_name ? ` · Phụ trách: ${selected.ticket.agent_name}` : ""}
                  </p>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {isCustomer && (
                    <ConversationActions key={ticketId} ticketId={ticketId} review={selected.review}
                      onSaved={review => setSelected(prev => prev?.ticket.ticket_id === ticketId ? { ...prev, review } : prev)} />
                  )}
                  {isStaff && !readOnly &&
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
                    const fromCustomer = m.sender_id === selected.ticket.customer_id;
                    const alignRight = isStaff ? !fromCustomer && m.message_type !== "SYSTEM" : fromCustomer;
                    return (
                      <div
                        key={m.message_id || idx}
                        data-message-id={m.message_id}
                        className={`chat-bubble ${alignRight ? "is-mine" : ""}`}
                      >
                        <div className="chat-sender">{isCustomer && !fromCustomer ? "Bộ phận CSKH" : m.sender_name || "Hệ thống"}</div>
                        <p className="chat-text">{m.content}</p>
                        <span className="chat-time">{formatDateTime(m.sent_at)}</span>
                      </div>
                    );
                  })
                )}

              </div>

              {unassigned && selected.ticket.status !== "RESOLVED" ? (
                <div className="chat-composer" style={{ flexWrap: "wrap", justifyContent: "space-between" }}>
                  <span className="text-secondary">Nhận xử lý để trả lời khách hàng.</span>
                  <Button variant="primary" loading={savingMeta} onClick={claimTicket}>
                    <IconUserCheck /> Nhận xử lý
                  </Button>
                </div>
              ) : !canReply ? (
                <div className="chat-composer text-secondary" role="status">
                  {unassigned ? "Ticket đã được giải quyết." :
                    `Chỉ xem hội thoại · ${selected.ticket.agent_name || "Nhân viên khác"} đang phụ trách yêu cầu này.`}
                </div>
              ) : (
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
              )}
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
                  <Button fullWidth disabled={loadingThread} onClick={() => setShowRequest(true)}>
                    <IconPanelRight /> Xem chi tiết yêu cầu
                  </Button>
                  {selected.ticket.assigned_agent_id === user.user_id &&
                    !["RESOLVED", "CLOSED"].includes(selected.ticket.status) && (
                      <Button fullWidth variant="primary" style={{ marginTop: 8 }}
                        disabled={loadingThread || savingMeta || sending}
                        onClick={() => setDelegating(selected.ticket)}>
                        <IconUserCheck /> Ủy quyền xử lý
                      </Button>
                    )}
                </div>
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
                    <OrderCancelReason order={orderCtx.order} />
                    <div className="cs-kv-row">
                      <span className="text-muted">Tổng tiền</span>
                      <strong className="num">{money(orderCtx.order.total_amount)}</strong>
                    </div>
                  </div>
                )}

                <div className="cs-context-section">
                  <div className="cs-context-title">Thuộc tính &amp; Trạng thái ticket</div>
                  {readOnly ? (
                    <>
                      <div className="cs-kv-row">
                        <span>Trạng thái</span>
                        <strong>{resolveStatusMeta(TICKET_STATUS_META, selected.ticket.status).label}</strong>
                      </div>
                      <div className="cs-kv-row">
                        <span>Ưu tiên</span>
                        <strong>{resolveStatusMeta(TICKET_PRIORITY_META, selected.ticket.priority).label}</strong>
                      </div>
                    </>
                  ) : (
                    <form
                      onSubmit={e => {
                        e.preventDefault();
                        handleUpdateMeta({
                          status: metaDraft.status === selected.ticket.status ? undefined : metaDraft.status,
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
                          {selected.ticket.status === "OPEN" && (
                            <option value="OPEN" disabled>Đang mở</option>
                          )}
                          <option value="IN_PROGRESS">Đang xử lý</option>
                          <option value="RESOLVED">Đã giải quyết</option>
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
                  )}
                </div>
              </>
            )}
          </aside>
        )}
      </div>

      {isStaff && delegating && (
        <DelegateTicket ticket={delegating} onClose={() => setDelegating(null)}
          onSuccess={person => {
            setDelegating(null);
            setMsg("");
            setSelected(prev => ({
              ...prev,
              ticket: { ...prev.ticket, assigned_agent_id: person.user_id, agent_name: person.full_name }
            }));
            openTicket(delegating.ticket_id);
            loadTickets();
            toast.success(`Đã ủy quyền cho ${person.full_name}.`);
          }}
        />
      )}

      {isStaff && selected && showRequest && (
        <RequestDetails detail={selected} orderCtx={orderCtx} orderError={orderError}
          onClose={() => setShowRequest(false)} />
      )}

      {showNew && isCustomer && (
        <NewTicketModal
          onClose={() => setShowNew(false)}
          onCreated={(ticketId, draft, existing) => {
            pendingScroll.current = ticketId;
            setQueueTab("ALL");
            setQuery("");
            if (draft) setMsg(draft, ticketId);
            openTicket(ticketId);
            loadTickets();
            if (!existing) toast.success("Đã tạo yêu cầu hỗ trợ mới.");
          }}
        />
      )}
    </>
  );
}

function RequestDetails({ detail, orderCtx, orderError, onClose }) {
  const { ticket, messages } = detail;
  const request = messages.find(m => m.sender_id === ticket.customer_id);
  const order = orderCtx?.order;
  const status = resolveStatusMeta(TICKET_STATUS_META, ticket.status);
  const priority = resolveStatusMeta(TICKET_PRIORITY_META, ticket.priority);

  return (
    <Modal title="Chi tiết yêu cầu" subtitle={ticket.ticket_code} onClose={onClose}>
      <div className="cs-request-details">
        <div>
          <h3 className="panel-title">{ticket.subject}</h3>
          <p className="text-secondary">{ticket.customer_name} · {formatDateTime(ticket.created_at)}</p>
          <div className="cs-request-tags">
            <Badge tone={status.tone}>{status.label}</Badge>
            <Badge tone={priority.tone}>{priority.label}</Badge>
            <span>{TICKET_TYPE_LABELS[ticket.ticket_type] || ticket.ticket_type}</span>
          </div>
        </div>
        <section>
          <h4 className="cs-context-title">Yêu cầu của khách hàng</h4>
          <div className="cs-request-message">{request?.content || ticket.subject}</div>
        </section>
        <section>
          <h4 className="cs-context-title">Đơn hàng liên quan</h4>
          {!ticket.order_id ? <p>Yêu cầu này chưa liên kết với đơn hàng nào.</p>
            : orderError ? <Alert>Không thể tải đơn hàng. Vui lòng chọn lại ticket.</Alert>
            : !order ? <p role="status">Đang tải đơn hàng…</p>
            : <>
              <div className="cs-kv-row">
                <strong>{order.order_code}</strong>
                <span>{formatDateTime(order.created_at)}</span>
              </div>
              <div className="cs-kv-row">
                <span>{resolveStatusMeta(ORDER_STATUS_META, order.order_status).label}</span>
                <span>{resolveStatusMeta(PAYMENT_STATUS_META, order.payment_status).label}</span>
              </div>
              <OrderCancelReason order={order} />
              <div className="order-product-scroll" role="region" aria-label="Danh sách sản phẩm" tabIndex={0}>
                {orderCtx.items.map(item => (
                  <div className="cs-kv-row cs-request-product" key={item.order_item_id}>
                    <div>{item.product_name_snapshot}
                      <div className="cell-sub">{item.quantity} × {money(item.unit_price)}</div>
                    </div>
                    <strong className="num">{money(item.line_total)}</strong>
                  </div>
                ))}
              </div>
              <div className="cs-kv-row"><strong>Tổng đơn hàng</strong><strong>{money(order.total_amount)}</strong></div>
              {order.delivery_address && <div>Giao đến · {order.delivery_address}</div>}
            </>}
        </section>
        {ticket.resolution_note && (
          <section>
            <h4 className="cs-context-title">Ghi chú xử lý</h4>
            <div className="cs-request-message">{ticket.resolution_note}</div>
          </section>
        )}
      </div>
      <div className="form-actions"><Button autoFocus onClick={onClose}>Đóng</Button></div>
    </Modal>
  );
}
