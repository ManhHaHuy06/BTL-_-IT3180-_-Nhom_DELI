import { usePageState } from "../lib/PageMemory";
import { CopyPromotionCode, PromotionDetails, formatDiscountValue } from "../components/PromotionDetails";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { del, get, post, put } from "../lib/api";
import {
  formatDateTime,
  formatNumber,
  getUserRoles,
  money,
  PROMO_STATUS_META,
  PROMO_TYPE_LABELS,
  resolveStatusMeta,
  TIER_META
} from "../lib/format";
import {
  IconCopy,
  IconEdit,
  IconEye,
  IconPlus,
  IconPromotions,
  IconSearch,
  IconTrash
} from "../components/Icons";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  Panel,
  TableSkeleton,
  TabsBar,
  useToast
} from "../components/ui";



function toDatetimeLocal(value) {
  if (!value) return "";
  return String(value).replace(" ", "T").slice(0, 16);
}

export function PromotionsPage({ user }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusTab, setStatusTab] = usePageState("PromotionsPage.statusTab", "ALL");
  const [typeFilter, setTypeFilter] = usePageState("PromotionsPage.typeFilter", "ALL");
  const [query, setQuery] = usePageState("PromotionsPage.query", "");
  const [editing, setEditing] = useState(null); // null | "create" | promo object
  const [confirmDeactivate, setConfirmDeactivate] = useState(null);
  const [deactivating, setDeactivating] = useState(false);
  const toast = useToast();

  const roles = getUserRoles(user);
  const isManager = roles.includes("CS_MANAGER");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await get(isManager ? "/promotions" : "/promotions/available");
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Không thể tải danh sách khuyến mãi.");
    } finally {
      setLoading(false);
    }
  }, [isManager]);

  useEffect(() => {
    load();
  }, [load]);

  const copyCode = async code => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Đã sao chép mã ${code}.`);
    } catch {
      toast.success(`Mã khuyến mãi: ${code}`);
    }
  };

  const handleDeactivate = async () => {
    if (!confirmDeactivate) return;
    try {
      setDeactivating(true);
      await del(`/promotions/${confirmDeactivate.promotion_id}`);
      toast.success(`Đã tạm dừng chương trình ${confirmDeactivate.promotion_code}.`);
      setConfirmDeactivate(null);
      await load();
    } catch (err) {
      toast.error(err.message || "Không thể vô hiệu hóa chương trình.");
    } finally {
      setDeactivating(false);
    }
  };

  const [selectedPromo, setSelectedPromo] = useState(null);
  const [offerTab, setOfferTab] = usePageState("PromotionsPage.offerTab", "MINE");
  // Customer Storefront Voucher View
  if (!isManager) {
    const mine = rows.filter(p => p.meets_tier);
    const activePromos = offerTab === "MINE" ? mine : rows;
    return (
      <>
        {selectedPromo && <PromotionDetails promo={selectedPromo} onClose={() => setSelectedPromo(null)} />}
        <div className="sf-catalog-head">
          <div>
            <h1 className="sf-catalog-heading">Ưu đãi &amp; Mã giảm giá</h1>
          </div>
        </div>

        <TabsBar ariaLabel="Lọc ưu đãi" active={offerTab} onChange={setOfferTab}
          tabs={[
            { id: "MINE", label: "Ưu đãi của tôi", count: mine.length },
            { id: "ALL", label: "Tất cả ưu đãi", count: rows.length }
          ]}
        />

        {loading ? (
          <Panel flush>
            <TableSkeleton rows={4} />
          </Panel>
        ) : error ? (
          <Panel>
            <ErrorState message={error} onRetry={load} />
          </Panel>
        ) : activePromos.length === 0 ? (
          <Panel>
            <EmptyState
              icon={<IconPromotions />}
              title="Hiện chưa có ưu đãi nào"
              description="Quay lại sau để nhận mã giảm giá mới từ DELI."
            />
          </Panel>
        ) : (
          <div className="voucher-grid">
            {activePromos.map(p => {
              const tier = p.member_tier_required
                ? resolveStatusMeta(TIER_META, p.member_tier_required)
                : null;
              return (
                <article className="voucher-card" key={p.promotion_id || p.promotion_code}>
                  <div className="voucher-code-bar">
                    <span className="mono cell-primary" style={{ color: "var(--brand-700)" }}>
                      {p.promotion_code}
                    </span>
                    <div className="voucher-actions">
                      <button type="button" className="voucher-detail" onClick={() => setSelectedPromo(p)}
                        aria-label={`Xem chi tiết ${p.promotion_code}`} title="Xem chi tiết" aria-haspopup="dialog">
                        <IconEye />
                      </button>
                      <CopyPromotionCode promo={p} />
                    </div>
                  </div>

                  <div>
                    <div className="cell-primary">{p.promotion_name}</div>
                    {p.description && <p className="cell-sub">{p.description}</p>}
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <Badge tone="brand">{formatDiscountValue(p)}</Badge>
                    {tier && <Badge tone={p.meets_tier ? tier.tone : "warning"}>
                      {p.meets_tier ? "Từ hạng " : "Chưa đủ hạng · Cần hạng "}{tier.label}
                    </Badge>}
                  </div>

                  <div className="text-muted num" style={{ fontSize: "var(--text-xs)", marginTop: "auto" }}>
                    Đơn tối thiểu: <strong>{money(p.minimum_order_amount)}</strong>
                    <br />
                    Hiệu lực đến: {formatDateTime(p.end_at)}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </>
    );
  }

  // Backoffice Marketing Operations View (Medusa Promotions / Listmonk pattern)
  const counts = useMemo(() => {
    return {
      all: rows.length,
      active: rows.filter(r => r.status === "ACTIVE").length,
      draft: rows.filter(r => r.status === "DRAFT").length,
      inactive: rows.filter(r => r.status === "INACTIVE").length,
      ended: rows.filter(r => r.status === "ENDED").length
    };
  }, [rows]);

  const tabs = [
    { id: "ALL", label: "Tất cả", count: counts.all },
    { id: "ACTIVE", label: "Đang áp dụng", count: counts.active },
    { id: "DRAFT", label: "Nháp", count: counts.draft },
    { id: "INACTIVE", label: "Tạm dừng", count: counts.inactive },
    { id: "ENDED", label: "Đã kết thúc", count: counts.ended }
  ];

  const filteredRows = useMemo(() => {
    const kw = query.trim().toLowerCase();
    return rows.filter(p => {
      if (statusTab !== "ALL" && p.status !== statusTab) return false;
      if (typeFilter !== "ALL" && p.promotion_type !== typeFilter) return false;
      if (kw) {
        const hay = `${p.promotion_code || ""} ${p.promotion_name || ""} ${
          p.description || ""
        }`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [rows, statusTab, typeFilter, query]);

  return (
    <>
      <Panel
        title="Quản lý chương trình khuyến mãi"
        subtitle={`${formatNumber(filteredRows.length)} chương trình`}
        action={
          <Button variant="primary" size="sm" onClick={() => setEditing("create")}>
            <IconPlus />
            Tạo khuyến mãi
          </Button>
        }
        flush
      >
        <div className="index-toolbar">
          <TabsBar
            tabs={tabs}
            active={statusTab}
            onChange={setStatusTab}
            ariaLabel="Lọc khuyến mãi theo trạng thái"
          />

          <div className="index-filters-row">
            <div className="index-filters-left">
              <div className="input-with-icon index-search">
                <IconSearch className="input-lead-icon" />
                <label htmlFor="promo-search" className="sr-only">
                  Tìm mã hoặc tên chương trình
                </label>
                <input
                  id="promo-search"
                  type="search"
                  className="control"
                  style={{ minHeight: 36 }}
                  placeholder="Tìm mã khuyến mãi, tên chương trình…"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
              </div>

              <label htmlFor="promo-type-filter" className="sr-only">
                Lọc loại khuyến mãi
              </label>
              <select
                id="promo-type-filter"
                className="control index-select"
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value)}
              >
                <option value="ALL">Tất cả loại ưu đãi</option>
                <option value="PERCENT">Giảm theo %</option>
                <option value="FIXED_AMOUNT">Giảm số tiền cố định</option>
                <option value="FREE_SHIPPING">Miễn phí vận chuyển</option>
              </select>

              {(query || typeFilter !== "ALL" || statusTab !== "ALL") && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setTypeFilter("ALL");
                    setStatusTab("ALL");
                  }}
                >
                  Xóa lọc
                </Button>
              )}
            </div>
          </div>
        </div>

        {loading && rows.length === 0 ? (
          <TableSkeleton rows={4} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            icon={<IconPromotions />}
            title="Không có chương trình khuyến mãi phù hợp"
            description="Tạo chương trình ưu đãi mới hoặc thay đổi bộ lọc trạng thái."
            action={
              <Button variant="primary" size="sm" onClick={() => setEditing("create")}>
                <IconPlus />
                Tạo khuyến mãi
              </Button>
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Chương trình</th>
                  <th>Loại &amp; Ưu đãi</th>
                  <th className="col-num">Điều kiện đơn</th>
                  <th>Hiệu lực</th>
                  <th>Trạng thái</th>
                  <th className="col-actions">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((p, idx) => {
                  const statusMeta = resolveStatusMeta(PROMO_STATUS_META, p.status);
                  const tier = p.member_tier_required
                    ? resolveStatusMeta(TIER_META, p.member_tier_required)
                    : null;
                  return (
                    <tr key={p.promotion_id || p.promotion_code || idx}>
                      <td>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span className="mono cell-primary">{p.promotion_code}</span>
                          <Button
                            variant="ghost"
                            size="sm"
                            iconOnly
                            aria-label={`Sao chép mã ${p.promotion_code}`}
                            onClick={() => copyCode(p.promotion_code)}
                          >
                            <IconCopy />
                          </Button>
                        </div>
                      </td>
                      <td>
                        <span className="cell-primary">{p.promotion_name}</span>
                        {p.description && <span className="cell-sub">{p.description}</span>}
                      </td>
                      <td>
                        <span>{PROMO_TYPE_LABELS[p.promotion_type] || p.promotion_type}</span>
                        <span className="cell-sub num">{formatDiscountValue(p)}</span>
                      </td>
                      <td className="col-num">
                        <span>{money(p.minimum_order_amount)}</span>
                        {tier && <span className="cell-sub">Hạng {tier.label}</span>}
                      </td>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>
                        <span>{formatDateTime(p.start_at)}</span>
                        <span className="cell-sub">đến {formatDateTime(p.end_at)}</span>
                      </td>
                      <td>
                        <Badge tone={statusMeta.tone} dot>
                          {statusMeta.label}
                        </Badge>
                      </td>
                      <td className="col-actions">
                        <div style={{ display: "inline-flex", gap: 6 }}>
                          <Button size="sm" onClick={() => setEditing(p)}>
                            <IconEdit />
                            Sửa
                          </Button>
                          {p.status !== "INACTIVE" && (
                            <Button
                              size="sm"
                              variant="danger"
                              iconOnly
                              aria-label={`Tạm dừng ${p.promotion_code}`}
                              onClick={() => setConfirmDeactivate(p)}
                            >
                              <IconTrash />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {editing && (
        <PromoFormModal
          promo={editing === "create" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            load();
            toast.success(
              editing === "create"
                ? "Đã tạo chương trình khuyến mãi mới."
                : "Đã cập nhật chương trình khuyến mãi."
            );
          }}
        />
      )}

      {confirmDeactivate && (
        <ConfirmDialog
          title={`Tạm dừng mã ${confirmDeactivate.promotion_code}?`}
          description={`Chương trình “${confirmDeactivate.promotion_name}” sẽ chuyển sang trạng thái Tạm dừng và khách hàng không thể áp dụng khi thanh toán.`}
          confirmLabel="Tạm dừng chương trình"
          loading={deactivating}
          onConfirm={handleDeactivate}
          onClose={() => setConfirmDeactivate(null)}
        />
      )}
    </>
  );
}

function PromoFormModal({ promo, onClose, onSaved }) {
  const isEdit = Boolean(promo);
  const [form, setForm] = useState({
    promotion_code: promo?.promotion_code || "",
    promotion_name: promo?.promotion_name || "",
    description: promo?.description || "",
    promotion_type: promo?.promotion_type || "PERCENT",
    discount_value: promo?.discount_value ?? "",
    max_discount_amount: promo?.max_discount_amount ?? "",
    minimum_order_amount: promo?.minimum_order_amount ?? "0",
    member_tier_required: promo?.member_tier_required || "",
    start_at: toDatetimeLocal(promo?.start_at),
    end_at: toDatetimeLocal(promo?.end_at),
    status: promo?.status || "ACTIVE"
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async e => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const payload = {
        promotion_code: form.promotion_code.trim().toUpperCase(),
        promotion_name: form.promotion_name.trim(),
        description: form.description.trim() || null,
        promotion_type: form.promotion_type,
        discount_value:
          form.promotion_type === "FREE_SHIPPING" ? 0 : Number(form.discount_value || 0),
        max_discount_amount: form.max_discount_amount
          ? Number(form.max_discount_amount)
          : null,
        minimum_order_amount: Number(form.minimum_order_amount || 0),
        member_tier_required: form.member_tier_required || null,
        start_at: form.start_at.replace("T", " "),
        end_at: form.end_at.replace("T", " "),
        status: form.status
      };

      if (isEdit) {
        await put(`/promotions/${promo.promotion_id}`, payload);
      } else {
        await post("/promotions", payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message || "Không thể lưu chương trình khuyến mãi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={isEdit ? `Chỉnh sửa mã ${promo.promotion_code}` : "Tạo chương trình khuyến mãi"}
      onClose={onClose}
      size="lg"
    >
      <Alert>{error}</Alert>

      <form onSubmit={handleSubmit}>
        <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
          <Field label="Mã khuyến mãi" htmlFor="promo-code" required>
            <input
              id="promo-code"
              className="control mono"
              spellCheck={false}
              disabled={isEdit}
              placeholder="SUMMER15…"
              required
              value={form.promotion_code}
              onChange={e => setForm({ ...form, promotion_code: e.target.value })}
            />
          </Field>

          <Field label="Trạng thái" htmlFor="promo-status" required>
            <select
              id="promo-status"
              className="control"
              value={form.status}
              onChange={e => setForm({ ...form, status: e.target.value })}
            >
              <option value="ACTIVE">Đang áp dụng</option>
              <option value="DRAFT">Nháp</option>
              <option value="INACTIVE">Tạm dừng</option>
              <option value="ENDED">Đã kết thúc</option>
            </select>
          </Field>
        </div>

        <Field label="Tên chương trình" htmlFor="promo-name" required>
          <input
            id="promo-name"
            className="control"
            placeholder="Ví dụ: Giảm 15% đơn hàng cuối tuần…"
            required
            value={form.promotion_name}
            onChange={e => setForm({ ...form, promotion_name: e.target.value })}
          />
        </Field>

        <Field label="Mô tả điều kiện" htmlFor="promo-desc">
          <input
            id="promo-desc"
            className="control"
            placeholder="Mô tả ngắn hiển thị cho khách hàng…"
            value={form.description}
            onChange={e => setForm({ ...form, description: e.target.value })}
          />
        </Field>

        <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
          <Field label="Loại khuyến mãi" htmlFor="promo-type" required>
            <select
              id="promo-type"
              className="control"
              value={form.promotion_type}
              onChange={e => setForm({ ...form, promotion_type: e.target.value })}
            >
              <option value="PERCENT">Giảm theo phần trăm (%)</option>
              <option value="FIXED_AMOUNT">Giảm số tiền cố định (VND)</option>
              <option value="FREE_SHIPPING">Miễn phí vận chuyển</option>
            </select>
          </Field>

          <Field
            label={
              form.promotion_type === "PERCENT"
                ? "Giá trị giảm (%)"
                : "Giá trị giảm (VND)"
            }
            htmlFor="promo-value"
            required={form.promotion_type !== "FREE_SHIPPING"}
          >
            <input
              id="promo-value"
              type="number"
              min="0"
              className="control num"
              disabled={form.promotion_type === "FREE_SHIPPING"}
              required={form.promotion_type !== "FREE_SHIPPING"}
              placeholder={form.promotion_type === "PERCENT" ? "10" : "50000"}
              value={form.promotion_type === "FREE_SHIPPING" ? "0" : form.discount_value}
              onChange={e => setForm({ ...form, discount_value: e.target.value })}
            />
          </Field>
        </div>

        <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
          <Field label="Đơn tối thiểu (VND)" htmlFor="promo-min">
            <input
              id="promo-min"
              type="number"
              min="0"
              className="control num"
              placeholder="0"
              value={form.minimum_order_amount}
              onChange={e => setForm({ ...form, minimum_order_amount: e.target.value })}
            />
          </Field>

          <Field label="Yêu cầu hạng hội viên" htmlFor="promo-tier">
            <select
              id="promo-tier"
              className="control"
              value={form.member_tier_required}
              onChange={e => setForm({ ...form, member_tier_required: e.target.value })}
            >
              <option value="">Tất cả khách hàng</option>
              <option value="STANDARD">Tiêu chuẩn trở lên</option>
              <option value="SILVER">Hạng Bạc</option>
              <option value="GOLD">Hạng Vàng</option>
              <option value="PLATINUM">Hạng Bạch kim</option>
            </select>
          </Field>
        </div>

        <div className="form-grid-2">
          <Field label="Thời gian bắt đầu" htmlFor="promo-start" required>
            <input
              id="promo-start"
              type="datetime-local"
              className="control num"
              required
              value={form.start_at}
              onChange={e => setForm({ ...form, start_at: e.target.value })}
            />
          </Field>

          <Field label="Thời gian kết thúc" htmlFor="promo-end" required>
            <input
              id="promo-end"
              type="datetime-local"
              className="control num"
              required
              value={form.end_at}
              onChange={e => setForm({ ...form, end_at: e.target.value })}
            />
          </Field>
        </div>

        <div className="form-actions">
          <Button onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            {submitting ? "Đang lưu…" : isEdit ? "Lưu thay đổi" : "Lưu chương trình"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
