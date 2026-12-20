import React, { useCallback, useEffect, useMemo, useState } from "react";
import { get, post } from "../lib/api";
import {
  formatDateTime,
  formatNumber,
  getInitials,
  getUserRoles,
  money,
  resolveStatusMeta,
  TIER_META
} from "../lib/format";
import {
  IconCustomers,
  IconMapPin,
  IconPlus,
  IconSearch,
  IconStar,
  IconWallet
} from "../components/Icons";
import {
  Alert,
  Badge,
  Button,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  Panel,
  StatTile,
  TableSkeleton,
  TabsBar,
  useToast
} from "../components/ui";

export function CustomersPage({ user }) {
  const roles = getUserRoles(user);
  const isStaff = roles.includes("CS_AGENT") || roles.includes("CS_MANAGER");

  if (!isStaff) {
    return <CustomerMemberHub />;
  }

  return <StaffCustomersDirectory />;
}

/* ================================================================
   1. Customer Member Hub & Saved Address Book (GET /customers/me)
   ================================================================ */

function CustomerMemberHub() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAddAddress, setShowAddAddress] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await get("/customers/me");
      setData(res);
    } catch (err) {
      setError(err.message || "Không thể tải thông tin hội viên.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return (
      <Panel title="Thông tin hội viên" flush>
        <TableSkeleton rows={4} />
      </Panel>
    );
  }

  if (error) {
    return (
      <Panel>
        <ErrorState message={error} onRetry={load} />
      </Panel>
    );
  }

  const profile = data?.profile || {};
  const addresses = Array.isArray(data?.addresses) ? data.addresses : [];
  const tierMeta = resolveStatusMeta(TIER_META, profile.membership_tier || "STANDARD");
  const points = Number(profile.loyalty_points || 0);

  return (
    <>
      <div className="sf-catalog-head">
        <div>
          <h1 className="sf-catalog-heading">Thẻ hội viên &amp; Sổ địa chỉ</h1>
          <span className="text-muted" style={{ fontSize: "var(--text-xs)" }}>
            Quản lý điểm thưởng tích lũy và địa chỉ giao hàng nhanh tại DELI
          </span>
        </div>
      </div>

      <div className="member-banner-grid">
        <StatTile
          label="Mã hội viên"
          value={<span className="mono">{profile.member_code || "—"}</span>}
          icon={<IconCustomers />}
        />
        <StatTile
          label="Hạng thành viên"
          value={
            <Badge tone={tierMeta.tone} dot>
              {tierMeta.label}
            </Badge>
          }
          meta={profile.joined_at ? `Tham gia ${formatDateTime(profile.joined_at)}` : undefined}
          icon={<IconStar />}
        />
        <StatTile
          label="Điểm tích lũy"
          value={formatNumber(points)}
          meta={`Quy đổi khoảng ${money(points * 1000)}`}
          icon={<IconWallet />}
        />
        <StatTile
          label="Tổng chi tiêu"
          value={money(profile.total_spent)}
          icon={<IconWallet />}
        />
      </div>

      <Panel
        title="Sổ địa chỉ giao hàng"
        subtitle={`${formatNumber(addresses.length)} địa chỉ đã lưu`}
        action={
          <Button variant="primary" size="sm" onClick={() => setShowAddAddress(true)}>
            <IconPlus />
            Thêm địa chỉ
          </Button>
        }
        flush
      >
        {addresses.length === 0 ? (
          <EmptyState
            icon={<IconMapPin />}
            title="Chưa có địa chỉ giao hàng nào"
            description="Thêm địa chỉ để điền tự động nhanh hơn khi thanh toán giỏ hàng."
            action={
              <Button variant="primary" size="sm" onClick={() => setShowAddAddress(true)}>
                <IconPlus />
                Thêm địa chỉ đầu tiên
              </Button>
            }
          />
        ) : (
          <div className="cart-list">
            {addresses.map(addr => {
              const fullAddress = [addr.address_line, addr.ward, addr.district, addr.province]
                .filter(Boolean)
                .join(", ");
              return (
                <div className="cart-row" key={addr.address_id}>
                  <div className="cart-row-info">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="cell-primary">{addr.recipient_name}</span>
                      <span className="text-secondary num" style={{ fontSize: "var(--text-sm)" }}>
                        {addr.recipient_phone}
                      </span>
                      {Boolean(addr.is_default) && <Badge tone="brand">Mặc định</Badge>}
                    </div>
                    <span className="cell-sub">{fullAddress}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      {showAddAddress && (
        <AddAddressModal
          defaultName={data?.user?.full_name || ""}
          defaultPhone={data?.user?.phone || ""}
          onClose={() => setShowAddAddress(false)}
          onSaved={() => {
            load();
            toast.success("Đã thêm địa chỉ giao hàng mới.");
          }}
        />
      )}
    </>
  );
}

function AddAddressModal({ defaultName, defaultPhone, onClose, onSaved }) {
  const [form, setForm] = useState({
    recipient_name: defaultName,
    recipient_phone: defaultPhone,
    address_line: "",
    ward: "",
    district: "",
    province: "",
    is_default: true
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async e => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await post("/customers/me/addresses", {
        ...form,
        recipient_name: form.recipient_name.trim(),
        recipient_phone: form.recipient_phone.trim(),
        address_line: form.address_line.trim(),
        ward: form.ward.trim() || null,
        district: form.district.trim() || null,
        province: form.province.trim()
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message || "Không thể lưu địa chỉ giao hàng.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title="Thêm địa chỉ giao hàng" onClose={onClose}>
      <Alert>{error}</Alert>
      <form onSubmit={handleSubmit}>
        <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
          <Field label="Tên người nhận" htmlFor="addr-name" required>
            <input
              id="addr-name"
              className="control"
              required
              value={form.recipient_name}
              onChange={e => setForm({ ...form, recipient_name: e.target.value })}
            />
          </Field>
          <Field label="Số điện thoại" htmlFor="addr-phone" required>
            <input
              id="addr-phone"
              type="tel"
              inputMode="tel"
              className="control num"
              required
              value={form.recipient_phone}
              onChange={e => setForm({ ...form, recipient_phone: e.target.value })}
            />
          </Field>
        </div>

        <Field label="Số nhà, tên đường" htmlFor="addr-line" required>
          <input
            id="addr-line"
            className="control"
            required
            placeholder="Ví dụ: 123 Đường Nguyễn Huệ…"
            value={form.address_line}
            onChange={e => setForm({ ...form, address_line: e.target.value })}
          />
        </Field>

        <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
          <Field label="Phường / Xã" htmlFor="addr-ward">
            <input
              id="addr-ward"
              className="control"
              placeholder="Bến Nghé…"
              value={form.ward}
              onChange={e => setForm({ ...form, ward: e.target.value })}
            />
          </Field>
          <Field label="Quận / Huyện" htmlFor="addr-district">
            <input
              id="addr-district"
              className="control"
              placeholder="Quận 1…"
              value={form.district}
              onChange={e => setForm({ ...form, district: e.target.value })}
            />
          </Field>
        </div>

        <Field label="Tỉnh / Thành phố" htmlFor="addr-province" required>
          <input
            id="addr-province"
            className="control"
            required
            placeholder="TP. Hồ Chí Minh…"
            value={form.province}
            onChange={e => setForm({ ...form, province: e.target.value })}
          />
        </Field>

        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontSize: "var(--text-sm)",
            cursor: "pointer"
          }}
        >
          <input
            type="checkbox"
            checked={form.is_default}
            onChange={e => setForm({ ...form, is_default: e.target.checked })}
          />
          <span>Đặt làm địa chỉ mặc định</span>
        </label>

        <div className="form-actions">
          <Button onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            {submitting ? "Đang lưu…" : "Lưu địa chỉ"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ================================================================
   2. Backoffice Customer Directory (CS_AGENT / CS_MANAGER)
   ================================================================ */

function StaffCustomersDirectory() {
  const [query, setQuery] = useState("");
  const [tierTab, setTierTab] = useState("ALL");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState(null);
  const toast = useToast();

  const load = useCallback(async (search = "") => {
    try {
      setLoading(true);
      setError("");
      const data = await get(`/customers?q=${encodeURIComponent(search)}`);
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Không thể tải danh sách hội viên.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load("");
  }, [load]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      platinum: rows.filter(r => r.membership_tier === "PLATINUM").length,
      gold: rows.filter(r => r.membership_tier === "GOLD").length,
      silver: rows.filter(r => r.membership_tier === "SILVER").length,
      standard: rows.filter(r => r.membership_tier === "STANDARD").length
    }),
    [rows]
  );

  const tabs = [
    { id: "ALL", label: "Tất cả", count: counts.all },
    { id: "PLATINUM", label: "Bạch kim", count: counts.platinum },
    { id: "GOLD", label: "Vàng", count: counts.gold },
    { id: "SILVER", label: "Bạc", count: counts.silver },
    { id: "STANDARD", label: "Tiêu chuẩn", count: counts.standard }
  ];

  const visibleRows = useMemo(
    () => (tierTab === "ALL" ? rows : rows.filter(r => r.membership_tier === tierTab)),
    [rows, tierTab]
  );

  const openDetail = async userId => {
    try {
      setLoadingDetailId(userId);
      const detail = await get(`/customers/${userId}`);
      setSelected(detail);
    } catch (err) {
      toast.error(err.message || "Không thể tải hồ sơ khách hàng.");
    } finally {
      setLoadingDetailId(null);
    }
  };

  return (
    <>
      <Panel
        title="Danh sách hội viên"
        subtitle={`${formatNumber(visibleRows.length)} khách hàng`}
        flush
      >
        <div className="index-toolbar">
          <TabsBar
            tabs={tabs}
            active={tierTab}
            onChange={setTierTab}
            ariaLabel="Lọc theo hạng hội viên"
          />

          <div className="index-filters-row">
            <form
              className="index-filters-left"
              onSubmit={e => {
                e.preventDefault();
                load(query.trim());
              }}
              role="search"
            >
              <div className="input-with-icon index-search">
                <IconSearch className="input-lead-icon" />
                <label htmlFor="customer-search" className="sr-only">
                  Tra cứu hội viên
                </label>
                <input
                  id="customer-search"
                  type="search"
                  className="control"
                  style={{ minHeight: 36 }}
                  placeholder="Tìm tên, email, SĐT, mã hội viên…"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm">
                Tra cứu
              </Button>
              {query && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    load("");
                  }}
                >
                  Xóa lọc
                </Button>
              )}
            </form>
          </div>
        </div>

        {loading && rows.length === 0 ? (
          <TableSkeleton rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => load(query.trim())} />
        ) : visibleRows.length === 0 ? (
          <EmptyState
            icon={<IconCustomers />}
            title="Không tìm thấy hội viên"
            description="Thử tìm kiếm với tên, email, số điện thoại hoặc hạng hội viên khác."
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã hội viên</th>
                  <th>Họ và tên</th>
                  <th>Liên hệ</th>
                  <th>Hạng</th>
                  <th className="col-num">Điểm tích lũy</th>
                  <th className="col-num">Tổng chi tiêu</th>
                  <th className="col-actions">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((x, idx) => {
                  const tier = resolveStatusMeta(TIER_META, x.membership_tier);
                  return (
                    <tr key={x.user_id || x.member_code || idx}>
                      <td>
                        <span className="mono cell-primary">{x.member_code}</span>
                      </td>
                      <td className="cell-primary">{x.full_name}</td>
                      <td>
                        <span className="num">{x.phone || "—"}</span>
                        {x.email && <span className="cell-sub">{x.email}</span>}
                      </td>
                      <td>
                        <Badge tone={tier.tone}>{tier.label}</Badge>
                      </td>
                      <td className="col-num">{formatNumber(x.loyalty_points)}</td>
                      <td className="col-num cell-primary">{money(x.total_spent)}</td>
                      <td className="col-actions">
                        <Button
                          size="sm"
                          loading={loadingDetailId === x.user_id}
                          onClick={() => openDetail(x.user_id)}
                        >
                          Hồ sơ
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
          title={selected.user?.full_name || "Hồ sơ khách hàng"}
          subtitle={selected.profile?.member_code || ""}
          onClose={() => setSelected(null)}
        >
          <div className="profile-summary">
            <span className="profile-avatar-lg" aria-hidden="true">
              {getInitials(selected.user?.full_name)}
            </span>
            <div>
              <div className="cell-primary" style={{ fontSize: "var(--text-lg)" }}>
                {selected.user?.full_name}
              </div>
              <div style={{ marginTop: 4 }}>
                {selected.profile?.membership_tier && (
                  <Badge
                    tone={resolveStatusMeta(TIER_META, selected.profile.membership_tier).tone}
                    dot
                  >
                    Hạng {resolveStatusMeta(TIER_META, selected.profile.membership_tier).label}
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <div className="detail-kv-grid">
            <div>
              <span className="detail-kv-label">Điện thoại</span>
              <span className="detail-kv-value num">{selected.user?.phone || "—"}</span>
            </div>
            <div>
              <span className="detail-kv-label">Email</span>
              <span className="detail-kv-value">{selected.user?.email || "—"}</span>
            </div>
            <div>
              <span className="detail-kv-label">Điểm tích lũy</span>
              <span className="detail-kv-value num">
                {formatNumber(selected.profile?.loyalty_points)} điểm
              </span>
            </div>
            <div>
              <span className="detail-kv-label">Tổng chi tiêu</span>
              <span className="detail-kv-value num">
                {money(selected.profile?.total_spent)}
              </span>
            </div>
          </div>

          <div className="detail-section-title">Địa chỉ giao hàng đã lưu</div>
          {!selected.addresses?.length ? (
            <p className="text-muted" style={{ fontSize: "var(--text-sm)" }}>
              Khách hàng chưa lưu địa chỉ giao hàng nào.
            </p>
          ) : (
            <div className="saved-addr-list">
              {selected.addresses.map(a => (
                <div
                  key={a.address_id}
                  style={{
                    padding: "10px 12px",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "var(--radius-md)",
                    background: "var(--bg-subtle)"
                  }}
                >
                  <div className="cell-primary" style={{ fontSize: "var(--text-sm)" }}>
                    {a.recipient_name} · <span className="num">{a.recipient_phone}</span>{" "}
                    {Boolean(a.is_default) && <Badge tone="brand">Mặc định</Badge>}
                  </div>
                  <div className="cell-sub">
                    {[a.address_line, a.ward, a.district, a.province].filter(Boolean).join(", ")}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Drawer>
      )}
    </>
  );
}
