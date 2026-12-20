import React, { useCallback, useEffect, useMemo, useState } from "react";
import { get, patch } from "../lib/api";
import {
  DELIVERY_STATUS_META,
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
  const [filter, setFilter] = useState("ACTIVE");
  const [initializedFilter, setInitializedFilter] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [failModal, setFailModal] = useState(null);
  const [failReason, setFailReason] = useState("");
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await get("/delivery");
      const list = Array.isArray(data) ? data : [];
      setRows(list);
      setInitializedFilter(prev => {
        if (!prev) {
          const hasActive = list.some(r =>
            ["WAITING_ASSIGNMENT", "ASSIGNED", "PICKED_UP", "DELIVERING"].includes(
              r.delivery_status
            )
          );
          if (!hasActive && list.length > 0) {
            setFilter("ALL");
          }
        }
        return true;
      });
    } catch (err) {
      setError(err.message || "Không thể tải danh sách đơn giao hàng.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const activeRows = useMemo(
    () =>
      rows.filter(r =>
        ["WAITING_ASSIGNMENT", "ASSIGNED", "PICKED_UP", "DELIVERING"].includes(
          r.delivery_status
        )
      ),
    [rows]
  );

  const doneRows = useMemo(
    () =>
      rows.filter(r => ["DELIVERED", "FAILED", "RETURNED"].includes(r.delivery_status)),
    [rows]
  );

  const visibleRows =
    filter === "ACTIVE" ? activeRows : filter === "DONE" ? doneRows : rows;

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
                      Cập nhật: {formatDateTime(d.updated_at)}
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
