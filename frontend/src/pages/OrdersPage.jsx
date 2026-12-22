import { usePageState } from "../lib/PageMemory";
import { useOrderUpdates } from "../lib/useOrderUpdates";
import { NewTicketModal } from "../components/NewTicketModal";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { OrderCancelReason } from "../components/OrderCancelReason";
import { get, patch, post } from "../lib/api";
import {
  CHANNEL_LABELS,
  DELIVERY_STATUS_META,
  formatDateTime,
  formatNumber,
  getUserRoles,
  money,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  resolveStatusMeta
} from "../lib/format";
import { IconOrders, IconRefresh, IconSupport } from "../components/Icons";
import {
  Badge,
  Button,
  Modal,
  DeliveryStepTrack,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  Panel,
  TableSkeleton,
  useToast
} from "../components/ui";

const CANCEL_REASONS = [
  "Tôi đặt nhầm sản phẩm hoặc số lượng",
  "Tôi đã đặt trùng đơn hàng",
  "Tôi muốn thay đổi địa chỉ giao hàng",
  "Tôi muốn thay đổi phương thức thanh toán",
  "Tôi muốn áp dụng mã giảm giá khác",
  "Tôi không còn nhu cầu mua hàng"
];

function CancelOrderDialog({ order, busy, onClose, onConfirm }) {
  const [choice, setChoice] = useState("");
  const [customReason, setCustomReason] = useState("");
  const reason = choice === "OTHER" ? customReason.trim() : choice;
  return (
    <Modal title="Hủy đơn hàng?" size="sm" onClose={() => !busy && onClose()}>
      <form onSubmit={e => {
        e.preventDefault();
        if (reason && !busy) onConfirm(reason);
      }}>
        <p className="text-secondary" style={{ marginBottom: 16 }}>
          Đơn <strong>{order.order_code}</strong> · {money(order.total_amount)}.
          {Number(order.points_discount) > 0 && " Điểm đã dùng sẽ được hoàn lại."}
          {" "}Hệ thống sẽ hoàn tiền demo và thu hồi điểm tích từ đơn này.
        </p>
        <Field label="Lý do hủy đơn" htmlFor="cancel-choice" required>
          <select id="cancel-choice" className="control" autoFocus required disabled={busy}
            value={choice} onChange={e => setChoice(e.target.value)}>
            <option value="" disabled>Chọn lý do hủy đơn</option>
            {CANCEL_REASONS.map(item => <option key={item} value={item}>{item}</option>)}
            <option value="OTHER">Lý do khác</option>
          </select>
        </Field>
        {choice === "OTHER" && (
          <Field label="Lý do khác" htmlFor="cancel-reason" required hint={`${customReason.length}/255 ký tự`}>
            <textarea id="cancel-reason" className="control" rows={3} required
              maxLength={255} value={customReason} disabled={busy}
              placeholder="Nhập lý do bạn muốn hủy đơn hàng…"
              onChange={e => setCustomReason(e.target.value)} />
          </Field>
        )}
        <div className="form-actions">
          <Button disabled={busy} onClick={onClose}>Giữ đơn hàng</Button>
          <Button type="submit" className="order-cancel" variant="danger" loading={busy}
            disabled={!reason || busy}>Xác nhận hủy đơn</Button>
        </div>
      </form>
    </Modal>
  );
}

function canCancelOrder(order, delivery = order) {
  return order.order_channel === "ONLINE" && order.payment_status === "PAID" &&
    order.order_status === "READY_FOR_DELIVERY" && delivery?.delivery_status === "ASSIGNED" && !delivery.picked_up_at;
}

function awaitingPayment(order) {
  return order.order_channel === "ONLINE" && order.order_status === "PENDING_PAYMENT" &&
    ["PENDING", "UNPAID"].includes(order.payment_status);
}

function nextDeliveryStatus(delivery) {
  if (delivery?.delivery_status === "ASSIGNED") return "PICKED_UP";
  if (delivery?.delivery_status === "PICKED_UP") return "DELIVERING";
  if (delivery?.delivery_status === "DELIVERING") return "DELIVERED";
  return null;
}

function deliveryActionLabel(delivery) {
  if (delivery?.delivery_status === "ASSIGNED") return "Nhận hàng";
  if (delivery?.delivery_status === "PICKED_UP") return "Bắt đầu giao";
  if (delivery?.delivery_status === "DELIVERING") return "Xác nhận đã giao";
  return null;
}

const emptyFilters = { code: "", buyer: "", date: "", hour: "", status: "", channel: "" };

function OrderFilters({ filters, onChange, isCustomer }) {
  const bind = key => ({
    id: "order-" + key,
    className: "control",
    value: filters[key],
    onChange: e => onChange({ ...filters, [key]: e.target.value })
  });

  return (
    <div className={isCustomer ? "order-filters order-filters-customer" : "order-filters"}>
      <Field label="Mã đơn hàng" htmlFor="order-code">
        <input {...bind("code")} type="search" placeholder="Nhập mã đơn hàng" />
      </Field>
      {!isCustomer && (
        <Field label="Khách hàng" htmlFor="order-buyer">
          <input {...bind("buyer")} type="search" placeholder="Số điện thoại hoặc họ tên" />
        </Field>
      )}
      <Field label="Ngày mua" htmlFor="order-date">
        <input {...bind("date")} type="date" />
      </Field>
      <Field label="Giờ mua" htmlFor="order-hour">
        <select {...bind("hour")}>
          <option value="">Tất cả khung giờ</option>
          {Array.from({ length: 24 }, (_, i) => {
            const hour = String(i).padStart(2, "0");
            return <option key={hour} value={hour}>{hour}:00 – {hour}:59</option>;
          })}
        </select>
      </Field>
      <Field label="Trạng thái" htmlFor="order-status">
        <select {...bind("status")}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(ORDER_STATUS_META).map(([value, meta]) => (
            <option key={value} value={value}>{meta.label}</option>
          ))}
        </select>
      </Field>
      <Field label="Kênh bán" htmlFor="order-channel">
        <select {...bind("channel")}>
          <option value="">Tất cả kênh bán</option>
          <option value="ONLINE">Trực tuyến (Online)</option>
          <option value="POS">Tại quầy (POS)</option>
        </select>
      </Field>
    </div>
  );
}

export function OrdersPage({ user, onOpenTicket }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = usePageState("OrdersPage.filters", emptyFilters);
  const [page, setPage] = usePageState("OrdersPage.page", 1);
  const [pagination, setPagination] = useState({ total: 0, pageSize: 50 });
  const requestId = useRef(0);
  const [selected, setSelected] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState(null);
  const [updating, setUpdating] = useState(false);
  const [checkingSupport, setCheckingSupport] = useState(false);
  const [supportOrder, setSupportOrder] = useState(null);
  const [cancelOrder, setCancelOrder] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [paying, setPaying] = useState(false);
  const [staffList, setStaffList] = useState([]);
  const [assignStaffId, setAssignStaffId] = useState("");
  const [assigning, setAssigning] = useState(false);
  const toast = useToast();

  const roles = getUserRoles(user);
  const isShipper = roles.includes("DELIVERY_STAFF");
  const isCustomer = roles.includes("CUSTOMER");
  const isManager = roles.includes("CS_MANAGER");

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({ page });
      for (const [key, value] of Object.entries(filters)) {
        if (value.trim()) params.set(key, value.trim());
      }
      const data = await get(`/orders?${params}`);
      if (id !== requestId.current) return;
      setRows(data.items);
      setPagination({ total: data.total, pageSize: data.pageSize });
    } catch (err) {
      if (id === requestId.current) setError(err.message || "Không thể tải danh sách đơn hàng.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    const timer = setTimeout(load, filters.code || filters.buyer ? 200 : 0);
    return () => {
      clearTimeout(timer);
      requestId.current++;
    };
  }, [load]);

  useEffect(() => {
    if (isManager) {
      get("/delivery/staff")
        .then(list => {
          const arr = Array.isArray(list) ? list : [];
          setStaffList(arr);
          if (arr.length) setAssignStaffId(String(arr[0].user_id));
        })
        .catch(() => {});
    }
  }, [isManager]);

  const detailVersion = useRef(0);
  useOrderUpdates(isCustomer, async orderId => {
    load();
    const id = selected?.order.order_id ?? cancelOrder?.order_id ?? loadingDetailId;
    if (!id || (orderId && orderId !== id)) return;
    const version = ++detailVersion.current;
    try {
      const detail = await get(`/orders/${id}`);
      if (version !== detailVersion.current) return;
      setSelected(prev => prev?.order.order_id === id || loadingDetailId === id ? detail : prev);
      if (!canCancelOrder(detail.order, detail.delivery)) {
        setCancelOrder(prev => prev?.order_id === id ? null : prev);
      }
    } catch (err) {
      toast.error(err.message || "Không thể đồng bộ đơn hàng.");
    }
  });

  const openDetail = async orderId => {
    const version = ++detailVersion.current;
    try {
      setLoadingDetailId(orderId);
      const detail = await get(`/orders/${orderId}`);
      if (version === detailVersion.current) setSelected(detail);
    } catch (err) {
      toast.error(err.message || "Không thể tải chi tiết đơn hàng.");
    } finally {
      setLoadingDetailId(null);
    }
  };

  const handleUpdateDelivery = async () => {
    const d = selected?.delivery;
    const status = nextDeliveryStatus(d);
    if (!d || !status) return;
    try {
      setUpdating(true);
      await patch(`/delivery/${d.delivery_id}`, { status });
      const detail = await get(`/orders/${selected.order.order_id}`);
      setSelected(detail);
      await load();
      toast.success("Đã cập nhật trạng thái giao hàng.");
    } catch (err) {
      toast.error(err.message || "Không thể cập nhật trạng thái giao hàng.");
    } finally {
      setUpdating(false);
    }
  };

  const handleAssignShipper = async () => {
    if (!selected?.order?.order_id || !assignStaffId) return;
    try {
      setAssigning(true);
      await post("/delivery/assign", {
        order_id: selected.order.order_id,
        delivery_staff_id: Number(assignStaffId)
      });
      const detail = await get(`/orders/${selected.order.order_id}`);
      setSelected(detail);
      await load();
      toast.success("Đã phân công nhân viên giao hàng.");
    } catch (err) {
      toast.error(err.message || "Không thể phân công giao hàng.");
    } finally {
      setAssigning(false);
    }
  };

  const handleSupport = async () => {
    if (checkingSupport || !selected) return;
    const { order } = selected;
    setCheckingSupport(true);
    try {
      const active = await get(`/support/orders/${order.order_id}/active-ticket`);
      if (active) onOpenTicket(active.ticket_id);
      else setSupportOrder(order);
    } catch (err) {
      toast.error(err.message || "Không thể kiểm tra yêu cầu hỗ trợ. Vui lòng thử lại.");
    } finally {
      setCheckingSupport(false);
    }
  };

  const handleCancel = async reason => {
    if (!cancelOrder || cancelling || paying) return;
    setCancelling(true);
    try {
      const result = await post(`/orders/${cancelOrder.order_id}/cancel`, { cancel_reason: reason });
      const refund = result.refunded_points ? ` Đã hoàn ${formatNumber(result.refunded_points)} điểm.` : "";
      toast.success(`Đã hủy và hoàn tiền demo cho đơn ${cancelOrder.order_code}.${refund}`);
    } catch (err) {
      toast.error(err.message || "Không thể hủy đơn hàng.");
    } finally {
      setCancelling(false);
      setCancelOrder(null);
      setSelected(null);
      await load();
    }
  };

  const handlePayDemo = async () => {
    if (!selected?.order?.order_id) return;
    try {
      setPaying(true);
      await post(`/orders/${selected.order.order_id}/pay`, {});
      toast.success(`Đã thanh toán thành công đơn ${selected.order.order_code}.`);
      setSelected(null);
      await load();
    } catch (err) {
      toast.error(err.message || "Không thể thực hiện thanh toán.");
    } finally {
      setPaying(false);
    }
  };

  return (
    <>
      <Panel
        title={isCustomer ? "Đơn hàng của tôi" : "Quản lý đơn hàng"}
        subtitle={`${formatNumber(pagination.total)} đơn hàng`}
        action={
          <div className="order-actions">
            {Object.values(filters).some(Boolean) && (
              <Button size="sm" variant="ghost" onClick={() => {
                setFilters(emptyFilters);
                setPage(1);
              }}>Xóa lọc</Button>
            )}
            <Button size="sm" onClick={load} loading={loading}>
              <IconRefresh />
              Làm mới
            </Button>
          </div>
        }
        flush
      >
        <div className="index-toolbar">
          <OrderFilters isCustomer={isCustomer} filters={filters} onChange={next => {
            setFilters(next);
            setPage(1);
          }} />
        </div>
        {loading && rows.length === 0 ? (
          <TableSkeleton rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<IconOrders />}
            title="Chưa có đơn hàng phù hợp"
            description={
              !Object.values(filters).some(Boolean)
                ? "Các đơn hàng mới sẽ xuất hiện tại đây."
                : "Thử thay đổi điều kiện tìm kiếm hoặc xóa bộ lọc."
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Thời gian</th>
                  {!isCustomer && <th>Khách hàng</th>}
                  <th>Kênh</th>
                  <th>Trạng thái</th>
                  <th>Thanh toán</th>
                  <th className="col-num">Tổng tiền</th>
                  <th className="col-actions">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(o => {
                  const orderMeta = resolveStatusMeta(ORDER_STATUS_META, o.order_status);
                  const payMeta = resolveStatusMeta(PAYMENT_STATUS_META, o.payment_status);
                  return (
                    <tr key={o.order_id}>
                      <td>
                        <span className="cell-primary mono">{o.order_code}</span>
                      </td>
                      <td className="num text-secondary" style={{ whiteSpace: "nowrap" }}>
                        {formatDateTime(o.created_at)}
                      </td>
                      {!isCustomer && (
                        <td>
                          <span className="cell-primary">
                            {o.customer_name || o.recipient_name || "Khách lẻ"}
                          </span>
                          {(o.recipient_phone || o.customer_phone) && (
                            <span className="cell-sub num">{o.recipient_phone || o.customer_phone}</span>
                          )}
                        </td>
                      )}
                      <td style={{ whiteSpace: "nowrap" }}>
                        {CHANNEL_LABELS[o.order_channel] || o.order_channel}
                      </td>
                      <td>
                        <Badge tone={orderMeta.tone} dot>
                          {orderMeta.label}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={payMeta.tone}>{payMeta.label}</Badge>
                      </td>
                      <td className="col-num cell-primary">{money(o.total_amount)}</td>
                      <td className="col-actions">
                        {isCustomer && canCancelOrder(o) && (
                          <Button size="sm" variant="danger" className="order-cancel"
                            disabled={!!loadingDetailId || cancelling} onClick={() => setCancelOrder(o)}>
                            Hủy đơn
                          </Button>
                        )}
                        <Button
                          size="sm"
                          loading={loadingDetailId === o.order_id}
                          onClick={() => openDetail(o.order_id)}
                        >
                          Chi tiết
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pagination.total > pagination.pageSize && (
          <div className="order-pagination">
            <Button size="sm" disabled={loading || page === 1} onClick={() => setPage(page - 1)}>Trang trước</Button>
            <span>Trang {page} / {Math.ceil(pagination.total / pagination.pageSize)}</span>
            <Button size="sm" disabled={loading || page * pagination.pageSize >= pagination.total}
              onClick={() => setPage(page + 1)}>Trang sau</Button>
          </div>
        )}
      </Panel>

      {selected && (
        <Drawer
          title={`Đơn ${selected.order.order_code}`}
          subtitle={`${CHANNEL_LABELS[selected.order.order_channel] || selected.order.order_channel} · ${formatDateTime(
            selected.order.created_at
          )}`}
          onClose={() => !checkingSupport && !supportOrder && !cancelOrder && !paying && setSelected(null)}
        >
          <div className="detail-kv-grid">
            <div>
              <span className="detail-kv-label">Người nhận</span>
              <span className="detail-kv-value">
                {selected.order.recipient_name || selected.order.customer_name || "Khách lẻ"}
              </span>
            </div>
            <div>
              <span className="detail-kv-label">Số điện thoại</span>
              <span className="detail-kv-value num">
                {selected.order.recipient_phone || "—"}
              </span>
            </div>
            <div className="detail-kv-full">
              <span className="detail-kv-label">Địa chỉ giao hàng</span>
              <span className="detail-kv-value">
                {selected.order.delivery_address || "Nhận trực tiếp tại quầy"}
              </span>
            </div>
            <div>
              <span className="detail-kv-label">Trạng thái đơn</span>
              <div style={{ marginTop: 4 }}>
                <Badge
                  tone={resolveStatusMeta(ORDER_STATUS_META, selected.order.order_status).tone}
                  dot
                >
                  {resolveStatusMeta(ORDER_STATUS_META, selected.order.order_status).label}
                </Badge>
              </div>
              <OrderCancelReason order={selected.order} />
              {selected.order.order_status === "DELIVERY_FAILED" && (
                <p className="order-failure-reason">
                  <strong>Lý do</strong> · {selected.delivery?.failure_reason?.trim() || "Chưa ghi nhận lý do giao hàng thất bại."}
                </p>
              )}
            </div>
            <div>
              <span className="detail-kv-label">Thanh toán</span>
              <div style={{ marginTop: 4 }}>
                <Badge
                  tone={resolveStatusMeta(PAYMENT_STATUS_META, selected.order.payment_status).tone}
                >
                  {resolveStatusMeta(PAYMENT_STATUS_META, selected.order.payment_status).label}
                </Badge>
              </div>
            </div>
          </div>

          {selected.delivery && selected.delivery.delivery_status !== "CANCELLED" && (
            <div style={{ marginBottom: "var(--space-4)" }}>
              <div className="detail-section-title" style={{ marginTop: 0 }}>
                Tiến độ giao nhận{" "}
                {selected.delivery.delivery_staff_name
                  ? `· Tài xế: ${selected.delivery.delivery_staff_name}`
                  : "· Chưa phân công tài xế"}
              </div>
              <DeliveryStepTrack status={selected.delivery.delivery_status} />
            </div>
          )}

          {isManager &&
            selected.order.order_channel === "ONLINE" &&
            (!selected.delivery ||
              selected.delivery.delivery_status === "WAITING_ASSIGNMENT") &&
            staffList.length > 0 && (
              <div className="dispatch-box">
                <div className="cell-primary" style={{ fontSize: "var(--text-sm)" }}>
                  Điều phối nhân viên giao hàng
                </div>
                <div className="dispatch-row">
                  <label htmlFor="assign-shipper-select" className="sr-only">
                    Chọn nhân viên vận chuyển
                  </label>
                  <select
                    id="assign-shipper-select"
                    className="control"
                    value={assignStaffId}
                    onChange={e => setAssignStaffId(e.target.value)}
                  >
                    {staffList.map(st => (
                      <option key={st.user_id} value={st.user_id}>
                        {st.full_name} ({st.phone || st.email})
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="primary"
                    loading={assigning}
                    onClick={handleAssignShipper}
                  >
                    Phân công
                  </Button>
                </div>
              </div>
            )}

          <div className="detail-section-title">Chi tiết mặt hàng</div>
          <div className="table-scroll order-product-scroll" role="region" aria-label="Danh sách sản phẩm" tabIndex={0}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th className="col-num">SL</th>
                  <th className="col-num">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {selected.items.map(i => (
                  <tr key={i.order_item_id}>
                    <td>
                      <span className="cell-primary">{i.product_name_snapshot}</span>
                      {i.sku_snapshot && <span className="cell-sub mono">{i.sku_snapshot}</span>}
                    </td>
                    <td className="col-num">×{formatNumber(i.quantity)}</td>
                    <td className="col-num cell-primary">{money(i.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {Array.isArray(selected.histories) && selected.histories.length > 0 && (
            <>
              <div className="detail-section-title">Lịch sử cập nhật trạng thái</div>
              <div className="timeline-list">
                {selected.histories.map(h => {
                  const meta = resolveStatusMeta(ORDER_STATUS_META, h.new_status);
                  return (
                    <div className="timeline-item" key={h.order_status_history_id}>
                      <div className="cell-primary" style={{ fontSize: "var(--text-sm)" }}>
                        {meta.label}
                      </div>
                      {h.note && <div className="cell-sub">{h.note}</div>}
                      <div className="cell-sub num">{formatDateTime(h.created_at)}</div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <div className="modal-footer-bar">
            <div>
              <span className="detail-kv-label">Tổng thanh toán</span>
              <span className="summary-total-value">{money(selected.order.total_amount)}</span>
            </div>

            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
              {isShipper &&
                selected.delivery &&
                deliveryActionLabel(selected.delivery) && (
                  <Button
                    variant="primary"
                    loading={updating}
                    onClick={handleUpdateDelivery}
                  >
                    {updating ? "Đang cập nhật…" : deliveryActionLabel(selected.delivery)}
                  </Button>
                )}

              {isCustomer && (
                <Button loading={checkingSupport} disabled={paying || cancelling} onClick={handleSupport}>
                  <IconSupport /> Yêu cầu hỗ trợ
                </Button>
              )}
              {isCustomer && canCancelOrder(selected.order, selected.delivery) && (
                <Button variant="danger" className="order-cancel" disabled={paying || cancelling || checkingSupport}
                  onClick={() => setCancelOrder(selected.order)}>Hủy đơn</Button>
              )}
              {isCustomer && awaitingPayment(selected.order) && (
                <Button variant="primary" loading={paying} disabled={checkingSupport} onClick={handlePayDemo}>
                  {paying ? "Đang thanh toán…" : "Thanh toán demo"}
                </Button>
              )}

              <Button disabled={paying || checkingSupport} onClick={() => setSelected(null)}>Đóng</Button>
            </div>
          </div>
        </Drawer>
      )}
      {supportOrder && (
        <NewTicketModal
          initialOrder={supportOrder}
          onClose={() => setSupportOrder(null)}
          onCreated={(ticketId, draft, existing) => {
            if (!existing) toast.success(`Đã gửi yêu cầu hỗ trợ cho đơn ${supportOrder.order_code}.`);
            onOpenTicket(ticketId, draft);
          }}
        />
      )}
      {cancelOrder && (
        <CancelOrderDialog order={cancelOrder} busy={cancelling}
          onClose={() => setCancelOrder(null)} onConfirm={handleCancel}
        />
      )}
    </>
  );
}
