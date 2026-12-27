import { usePageState } from "../lib/PageMemory";
import { useOrderUpdates } from "../lib/useOrderUpdates";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { get, patch } from "../lib/api";
import {
  DELIVERY_STATUS_META,
  PAYMENT_STATUS_META,
  formatDateTime,
  formatNumber,
  money,
  resolveStatusMeta
} from "../lib/format";
import {
  IconDelivery,
  IconExternalLink,
  IconMapPin,
  IconPhone,
  IconRefresh
} from "../components/Icons";
import {
  Alert,
  Badge,
  Button,
  DeliveryStepTrack,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  Panel,
  TableSkeleton,
  useToast
} from "../components/ui";

const IN_PROGRESS_STATUSES = new Set(["DELIVERING", "PICKED_UP"]);
const ASSIGNED_STATUSES = new Set(["ASSIGNED", "WAITING_ASSIGNMENT"]);
const DONE_STATUSES = new Set(["DELIVERED", "FAILED", "RETURNED"]);

function toTimestamp(value) {
  if (!value) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const normalized = typeof value === "string" ? value.trim().replace(" ", "T") : value;
  const time = Date.parse(normalized);
  return Number.isNaN(time) ? null : time;
}

function getDeliveryGroup(status) {
  if (IN_PROGRESS_STATUSES.has(status)) return 0; // Đang thực hiện
  if (ASSIGNED_STATUSES.has(status)) return 1; // Được phân công
  if (DONE_STATUSES.has(status)) return 2; // Đã hoàn thành / đã xong
  return 3;
}

function compareTimeAsc(aTime, bTime, aId, bId) {
  const aVal = aTime ?? Number.POSITIVE_INFINITY;
  const bVal = bTime ?? Number.POSITIVE_INFINITY;
  if (aVal !== bVal) return aVal - bVal;
  return Number(aId || 0) - Number(bId || 0);
}

function compareTimeDesc(aTime, bTime, aId, bId) {
  const aVal = aTime ?? Number.NEGATIVE_INFINITY;
  const bVal = bTime ?? Number.NEGATIVE_INFINITY;
  if (aVal !== bVal) return bVal - aVal;
  return Number(bId || 0) - Number(aId || 0);
}

function compareDeliveries(a, b) {
  const groupA = getDeliveryGroup(a.delivery_status);
  const groupB = getDeliveryGroup(b.delivery_status);
  if (groupA !== groupB) return groupA - groupB;

  if (groupA === 0) {
    // Đang thực hiện: gần nhất lên đầu
    return compareTimeDesc(
      toTimestamp(a.updated_at) ?? toTimestamp(a.picked_up_at) ?? toTimestamp(a.assigned_at),
      toTimestamp(b.updated_at) ?? toTimestamp(b.picked_up_at) ?? toTimestamp(b.assigned_at),
      a.delivery_id,
      b.delivery_id
    );
  }

  if (groupA === 1) {
    // Được phân công: đến trước xếp trước
    return compareTimeAsc(
      toTimestamp(a.assigned_at) ?? toTimestamp(a.updated_at),
      toTimestamp(b.assigned_at) ?? toTimestamp(b.updated_at),
      a.delivery_id,
      b.delivery_id
    );
  }

  // Đã hoàn thành: hoàn thành sớm nhất lên đầu
  return compareTimeAsc(
    toTimestamp(a.delivered_at) ?? toTimestamp(a.updated_at),
    toTimestamp(b.delivered_at) ?? toTimestamp(b.updated_at),
    a.delivery_id,
    b.delivery_id
  );
}

function getCardTimestampMeta(delivery) {
  if (delivery.delivery_status === "ASSIGNED" && delivery.assigned_at) {
    return { label: "Phân công", value: delivery.assigned_at };
  }
  if (delivery.delivery_status === "DELIVERED" && delivery.delivered_at) {
    return { label: "Hoàn thành", value: delivery.delivered_at };
  }
  return { label: "Cập nhật", value: delivery.updated_at };
}

function getNextStatus(status) {
  if (status === "ASSIGNED") return "PICKED_UP";
  if (status === "PICKED_UP") return "DELIVERING";
  if (status === "DELIVERING") return "DELIVERED";
  return null;
}

function getActionText(status) {
  if (status === "ASSIGNED") return "Xác nhận nhận hàng";
  if (status === "PICKED_UP") return "Bắt đầu giao hàng";
  if (status === "DELIVERING") return "Xác nhận đã giao thành công";
  return "";
}

export function DeliveryPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = usePageState("DeliveryPage.filter", "ACTIVE");
  const [updatingId, setUpdatingId] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [failModal, setFailModal] = useState(null);
  const [failReason, setFailReason] = useState("");
  const toast = useToast();

  const version = useRef(0);
  const load = useCallback(async () => {
    const current = ++version.current;
    try {
      setLoading(true);
      setError("");
      const data = await get("/delivery");
      if (current !== version.current) return;
      const list = Array.isArray(data) ? data : [];
      setRows(list);
      setDetailId(id => list.some(row => row.order_id === id) ? id : null);

    } catch (err) {
      if (current === version.current) setError(err.message || "Không thể tải danh sách đơn giao hàng.");
    } finally {
      if (current === version.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useOrderUpdates(true, load);

  const sortedRows = useMemo(
    () => [...rows].sort(compareDeliveries),
    [rows]
  );

  const activeRows = useMemo(
    () =>
      sortedRows.filter(
        r =>
          IN_PROGRESS_STATUSES.has(r.delivery_status) ||
          ASSIGNED_STATUSES.has(r.delivery_status)
      ),
    [sortedRows]
  );

  const doneRows = useMemo(
    () => sortedRows.filter(r => DONE_STATUSES.has(r.delivery_status)),
    [sortedRows]
  );

  const visibleRows =
    filter === "ACTIVE" ? activeRows : filter === "DONE" ? doneRows : sortedRows;

  const handleAdvance = async (delivery, nextStatus, extra = {}) => {
    try {
      setUpdatingId(delivery.delivery_id);
      await patch(`/delivery/${delivery.delivery_id}`, {
        status: nextStatus,
        ...extra
      });
      toast.success(`Đã cập nhật đơn ${delivery.order_code}.`);
      setFailModal(null);
      setFailReason("");
      await load();
    } catch (err) {
      toast.error(err.message || "Không thể cập nhật trạng thái giao hàng.");
      await load();
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <>
      <div className="shipper-shift-strip" aria-label="Tổng quan ca giao hàng">
        <div className="shipper-stat">
          <span className="shipper-stat-label">Đơn cần giao</span>
          <span className="shipper-stat-num">{formatNumber(activeRows.length)}</span>
        </div>
        <div className="shipper-stat">
          <span className="shipper-stat-label">Đã hoàn tất</span>
          <span className="shipper-stat-num">{formatNumber(doneRows.length)}</span>
        </div>
      </div>

      <div className="shipper-toolbar">
        <div className="shipper-seg" role="tablist" aria-label="Lọc đơn giao nhận">
          <button
            type="button"
            role="tab"
            aria-selected={filter === "ACTIVE"}
            className={`shipper-seg-btn ${filter === "ACTIVE" ? "is-active" : ""}`}
            onClick={() => setFilter("ACTIVE")}
          >
            Cần xử lý ({activeRows.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "DONE"}
            className={`shipper-seg-btn ${filter === "DONE" ? "is-active" : ""}`}
            onClick={() => setFilter("DONE")}
          >
            Đã xong ({doneRows.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "ALL"}
            className={`shipper-seg-btn ${filter === "ALL" ? "is-active" : ""}`}
            onClick={() => setFilter("ALL")}
          >
            Tất cả
          </button>
        </div>

        <Button size="sm" iconOnly onClick={load} loading={loading} aria-label="Làm mới danh sách">
          <IconRefresh />
        </Button>
      </div>

      {loading && rows.length === 0 ? (
        <Panel flush>
          <TableSkeleton rows={4} />
        </Panel>
      ) : error ? (
        <Panel>
          <ErrorState message={error} onRetry={load} />
        </Panel>
      ) : visibleRows.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<IconDelivery />}
            title={
              filter === "ACTIVE"
                ? "Không còn đơn chờ giao"
                : "Chưa có lịch sử giao hàng"
            }
            description={
              filter === "ACTIVE"
                ? "Bạn đã xử lý xong các đơn được phân công. Nhấn làm mới để kiểm tra đơn mới."
                : "Các đơn hàng đã hoàn tất hoặc gặp sự cố sẽ lưu tại đây."
            }
            action={
              filter !== "ALL" && rows.length > 0 ? (
                <Button size="sm" onClick={() => setFilter("ALL")}>
                  Xem tất cả ({rows.length})
                </Button>
              ) : null
            }
          />
        </Panel>
      ) : (
        <div className="shipper-task-list">
          {visibleRows.map(d => {
            const nextStatus = getNextStatus(d.delivery_status);
            const statusMeta = resolveStatusMeta(DELIVERY_STATUS_META, d.delivery_status);
            const timeMeta = getCardTimestampMeta(d);
            const isBusy = updatingId === d.delivery_id;
            const mapsUrl = d.delivery_address
              ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  d.delivery_address
                )}`
              : null;

            return (
              <article className="task-card" key={d.delivery_id}>
                <div className="task-card-head">
                  <div>
                    <span className="mono cell-primary" style={{ fontSize: "var(--text-base)" }}>
                      {d.order_code}
                    </span>
                    <span className="cell-sub num">
                      {timeMeta.label}: {formatDateTime(timeMeta.value)}
                    </span>
                  </div>
                  <Badge tone={statusMeta.tone} dot>
                    {statusMeta.label}
                  </Badge>
                </div>

                <div className="task-card-body">
                  <DeliveryStepTrack status={d.delivery_status} />

                  <div className="task-contact-row">
                    <div style={{ minWidth: 0 }}>
                      <span className="detail-kv-label">Người nhận</span>
                      <div className="cell-primary">{d.recipient_name || "Khách hàng"}</div>
                      <div className="text-secondary num" style={{ fontSize: "var(--text-sm)" }}>
                        {d.recipient_phone || "Không có SĐT"}
                      </div>
                    </div>

                    {d.recipient_phone && (
                      <a
                        className="task-call-link"
                        href={`tel:${d.recipient_phone}`}
                        aria-label={`Gọi cho ${d.recipient_name || "khách hàng"}`}
                      >
                        <IconPhone />
                        <span>Gọi điện</span>
                      </a>
                    )}
                  </div>

                  <div className="task-address-box">
                    <div className="task-address-main">
                      <IconMapPin />
                      <span>{d.delivery_address || "Chưa có địa chỉ cụ thể"}</span>
                    </div>
                    {mapsUrl && (
                      <a
                        className="task-map-link"
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Mở bản đồ chỉ đường"
                      >
                        <span>Bản đồ</span>
                        <IconExternalLink />
                      </a>
                    )}
                  </div>

                  {d.failure_reason && (
                    <Alert>{`Lý do sự cố: ${d.failure_reason}`}</Alert>
                  )}

                  <Button fullWidth aria-haspopup="dialog" onClick={() => setDetailId(d.order_id)}>
                    Xem chi tiết đơn hàng
                  </Button>

                  <div className="task-amount-row">
                    <span className="text-secondary" style={{ fontSize: "var(--text-sm)" }}>
                      Giá trị đơn hàng
                    </span>
                    <span className="summary-total-value">{money(d.total_amount)}</span>
                  </div>
                </div>

                {nextStatus && (
                  <div className="task-actions">
                    <Button
                      variant="primary"
                      fullWidth
                      className="task-primary-btn"
                      loading={isBusy}
                      onClick={() => handleAdvance(d, nextStatus)}
                    >
                      {isBusy ? "Đang cập nhật…" : getActionText(d.delivery_status)}
                    </Button>

                    {d.delivery_status === "DELIVERING" && (
                      <Button
                        variant="danger"
                        fullWidth
                        disabled={isBusy}
                        onClick={() => {
                          setFailModal(d);
                          setFailReason("");
                        }}
                      >
                        Báo giao thất bại
                      </Button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {detailId && (
        <DeliveryDetails delivery={rows.find(row => row.order_id === detailId)} onClose={() => setDetailId(null)} />
      )}

      {failModal && (
        <Modal
          title={`Báo sự cố đơn ${failModal.order_code}`}
          onClose={() => setFailModal(null)}
          size="sm"
        >
          <form
            onSubmit={e => {
              e.preventDefault();
              handleAdvance(failModal, "FAILED", {
                failure_reason: failReason.trim() || "Không liên hệ được người nhận"
              });
            }}
          >
            <Field label="Lý do giao thất bại" htmlFor="fail-reason" required>
              <textarea
                id="fail-reason"
                className="control"
                required
                placeholder="Ví dụ: Khách không nghe máy sau 3 lần gọi, hẹn giao lại…"
                value={failReason}
                onChange={e => setFailReason(e.target.value)}
              />
            </Field>
            <div className="form-actions">
              <Button onClick={() => setFailModal(null)}>Hủy</Button>
              <Button
                type="submit"
                variant="danger"
                loading={updatingId === failModal.delivery_id}
              >
                Xác nhận thất bại
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function DeliveryDetails({ delivery, onClose }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setError("");
    get(`/orders/${delivery.order_id}`)
      .then(data => { if (active) setDetail(data); })
      .catch(err => { if (active) setError(err.message || "Không thể tải chi tiết đơn hàng."); });
    return () => { active = false; };
  }, [delivery]);

  const order = detail?.order;
  const payment = order && resolveStatusMeta(PAYMENT_STATUS_META, order.payment_status);
  const status = resolveStatusMeta(DELIVERY_STATUS_META, delivery.delivery_status);
  return (
    <Modal title="Chi tiết đơn hàng" subtitle={delivery.order_code} onClose={onClose}>
      {error ? <Alert>{error}</Alert> : !order ? <p role="status">Đang tải đơn hàng…</p> : (
        <div className="delivery-details">
          <div className="checkout-row">
            <Badge tone={status.tone}>{status.label}</Badge>
            <Badge tone={payment.tone}>{payment.label}</Badge>
          </div>
          <div>
            <div className="text-secondary">Ngày đặt · {formatDateTime(order.created_at)}</div>
            <strong>{order.recipient_name}</strong>
            {order.recipient_phone && <> · <a href={`tel:${order.recipient_phone}`}>{order.recipient_phone}</a></>}
            <div>{order.delivery_address}</div>
          </div>
          {order.note && <div className="checkout-contact"><strong>Ghi chú của khách</strong>{order.note}</div>}
          {order.failure_reason && <Alert>{order.failure_reason}</Alert>}
          <strong>Sản phẩm ({formatNumber(detail.items.reduce((sum, item) => sum + Number(item.quantity), 0))})</strong>
          <div className="order-product-scroll" role="region" aria-label="Danh sách sản phẩm" tabIndex={0}>
            {detail.items.map(item => (
              <div className="checkout-row" key={item.order_item_id}>
                <div>
                  <div>{item.product_name_snapshot}</div>
                  <span className="cell-sub">{item.quantity} × {money(item.unit_price)}</span>
                </div>
                <strong>{money(item.line_total)}</strong>
              </div>
            ))}
          </div>
          <div className="checkout-totals">
            <div className="checkout-row">Tiền hàng <span>{money(order.subtotal_amount)}</span></div>
            <div className="checkout-row">Phí giao hàng <span>{money(order.shipping_fee)}</span></div>
            {Number(order.promotion_discount) > 0 && <div className="checkout-row">Khuyến mãi <span>−{money(order.promotion_discount)}</span></div>}
            {Number(order.points_discount) > 0 && <div className="checkout-row">Giảm từ điểm <span>−{money(order.points_discount)}</span></div>}
            <div className="checkout-row checkout-total"><strong>Tổng thanh toán</strong><strong>{money(order.total_amount)}</strong></div>
          </div>
          <Button fullWidth onClick={onClose}>Đóng</Button>
        </div>
      )}
    </Modal>
  );
}
