import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { IconOrders, IconRefresh, IconSearch } from "../components/Icons";
import {
  Badge,
  Button,
  DeliveryStepTrack,
  Drawer,
  EmptyState,
  ErrorState,
  Panel,
  TableSkeleton,
  TabsBar,
  useToast
} from "../components/ui";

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

export function OrdersPage({ user }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [channelFilter, setChannelFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState(null);
  const [updating, setUpdating] = useState(false);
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
    try {
      setLoading(true);
      setError("");
      const data = await get("/orders");
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Không thể tải danh sách đơn hàng.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    if (isManager) {
      get("/delivery/staff")
        .then(list => {
          const arr = Array.isArray(list) ? list : [];
          setStaffList(arr);
          if (arr.length) setAssignStaffId(String(arr[0].user_id));
        })
        .catch(() => {});
    }
  }, [load, isManager]);

  const counts = useMemo(() => {
    const pending = rows.filter(o => o.order_status === "PENDING_PAYMENT").length;
    const progress = rows.filter(o =>
      ["CONFIRMED", "PREPARING", "READY_FOR_DELIVERY", "DELIVERING"].includes(o.order_status)
    ).length;
    const done = rows.filter(o => ["DELIVERED", "COMPLETED"].includes(o.order_status)).length;
    const cancelled = rows.filter(o =>
      ["CANCELLED", "DELIVERY_FAILED"].includes(o.order_status)
    ).length;
    return { all: rows.length, pending, progress, done, cancelled };
  }, [rows]);

  const tabs = [
    { id: "ALL", label: "Tất cả", count: counts.all },
    { id: "PENDING_PAYMENT", label: "Chờ thanh toán", count: counts.pending },
    { id: "IN_PROGRESS", label: "Đang xử lý & giao", count: counts.progress },
    { id: "DONE", label: "Hoàn thành", count: counts.done },
    { id: "CANCELLED", label: "Đã hủy / Lỗi", count: counts.cancelled }
  ];

  const filteredRows = useMemo(() => {
    const kw = query.trim().toLowerCase();
    return rows.filter(o => {
      if (statusFilter === "PENDING_PAYMENT" && o.order_status !== "PENDING_PAYMENT") return false;
      if (
        statusFilter === "IN_PROGRESS" &&
        !["CONFIRMED", "PREPARING", "READY_FOR_DELIVERY", "DELIVERING"].includes(o.order_status)
      ) {
        return false;
      }
      if (statusFilter === "DONE" && !["DELIVERED", "COMPLETED"].includes(o.order_status)) {
        return false;
      }
      if (
        statusFilter === "CANCELLED" &&
        !["CANCELLED", "DELIVERY_FAILED"].includes(o.order_status)
      ) {
        return false;
      }
      if (channelFilter !== "ALL" && o.order_channel !== channelFilter) return false;
      if (kw) {
        const hay = `${o.order_code || ""} ${o.customer_name || ""} ${o.recipient_name || ""} ${
          o.recipient_phone || ""
        }`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [rows, statusFilter, channelFilter, query]);

  const openDetail = async orderId => {
    try {
      setLoadingDetailId(orderId);
      const detail = await get(`/orders/${orderId}`);
      setSelected(detail);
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
        subtitle={`${formatNumber(filteredRows.length)} đơn hàng`}
        action={
          <Button size="sm" onClick={load} loading={loading}>
            <IconRefresh />
            Làm mới
          </Button>
        }
        flush
      >
        <div className="index-toolbar">
          <TabsBar
            tabs={tabs}
            active={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Lọc theo trạng thái đơn hàng"
          />

          <div className="index-filters-row">
            <div className="index-filters-left">
              <div className="input-with-icon index-search">
                <IconSearch className="input-lead-icon" />
                <label htmlFor="order-search" className="sr-only">
                  Tìm mã đơn hoặc tên khách hàng
                </label>
                <input
                  id="order-search"
                  type="search"
                  className="control"
                  style={{ minHeight: 36 }}
                  placeholder="Tìm mã đơn, khách hàng, SĐT…"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
              </div>

              {!isCustomer && (
                <>
                  <label htmlFor="order-channel" className="sr-only">
                    Lọc kênh bán
                  </label>
                  <select
                    id="order-channel"
                    className="control index-select"
                    value={channelFilter}
                    onChange={e => setChannelFilter(e.target.value)}
                  >
                    <option value="ALL">Tất cả kênh bán</option>
                    <option value="ONLINE">Trực tuyến (Online)</option>
                    <option value="POS">Tại quầy (POS)</option>
                  </select>
                </>
              )}

              {(query || channelFilter !== "ALL" || statusFilter !== "ALL") && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setChannelFilter("ALL");
                    setStatusFilter("ALL");
                  }}
                >
                  Xóa lọc
                </Button>
              )}
            </div>
          </div>
        </div>

        {loading && rows.length === 0 ? (
          <TableSkeleton rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            icon={<IconOrders />}
            title="Chưa có đơn hàng phù hợp"
            description={
              rows.length === 0
                ? "Các đơn hàng mới sẽ xuất hiện tại đây."
                : "Thử thay đổi bộ lọc trạng thái, kênh bán hoặc từ khóa tìm kiếm."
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
                {filteredRows.map(o => {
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
                          {o.recipient_phone && (
                            <span className="cell-sub num">{o.recipient_phone}</span>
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
      </Panel>

      {selected && (
        <Drawer
          title={`Đơn ${selected.order.order_code}`}
          subtitle={`${CHANNEL_LABELS[selected.order.order_channel] || selected.order.order_channel} · ${formatDateTime(
            selected.order.created_at
          )}`}
          onClose={() => setSelected(null)}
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

          {selected.delivery && (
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
          <div className="table-scroll">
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

              {isCustomer && selected.order.payment_status === "PENDING" && (
                <Button variant="primary" loading={paying} onClick={handlePayDemo}>
                  {paying ? "Đang thanh toán…" : "Thanh toán demo"}
                </Button>
              )}

              <Button onClick={() => setSelected(null)}>Đóng</Button>
            </div>
          </div>
        </Drawer>
      )}
    </>
  );
}
