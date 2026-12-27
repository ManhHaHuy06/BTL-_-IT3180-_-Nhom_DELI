import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePageState } from "../lib/PageMemory";
import { get } from "../lib/api";
import {
  formatNumber,
  getInitials,
  getUserRoles,
  money,
  ORDER_STATUS_META,
  resolveStatusMeta,
  ROLE_LABELS
} from "../lib/format";
import {
  IconCalendar,
  IconChevronDown,
  IconCustomers,
  IconFileSpreadsheet,
  IconHeadset,
  IconReceipt,
  IconRefresh,
  IconWallet
} from "../components/Icons";
import { OrderStatusDonut, RevenueComboChart } from "../components/ReportCharts";
import { EmptyState, ErrorState, TableSkeleton, useToast } from "../components/ui";

const AVATAR_TONES = [
  "#10B981",
  "#3B82F6",
  "#6366F1",
  "#0D9488",
  "#D97706",
  "#EC4899"
];

function getTodayVN() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(
    new Date()
  );
}

function shiftDay(ymd, deltaDays) {
  const [y, m, d] = String(ymd).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function shiftMonth(ym, deltaMonths) {
  const [y, m] = String(ym).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return dt.toISOString().slice(0, 7);
}

function getDaysInMonth(ym) {
  const [y, m] = String(ym).split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function formatPeriodText(mode, period) {
  if (!period) return "";
  if (mode === "month") {
    const [y, m] = period.split("-");
    return `Tháng ${m}/${y}`;
  }
  const [y, m, d] = period.split("-");
  return `Ngày ${d}/${m}/${y}`;
}

function createEmptySeries(mode, period) {
  if (mode === "month") {
    const lastDay = getDaysInMonth(period);
    return [
      { key: "w1", label: "Tuần 1", rangeText: "Ngày 01–07", revenue: 0, orders: 0 },
      { key: "w2", label: "Tuần 2", rangeText: "Ngày 08–14", revenue: 0, orders: 0 },
      { key: "w3", label: "Tuần 3", rangeText: "Ngày 15–21", revenue: 0, orders: 0 },
      {
        key: "w4",
        label: "Tuần 4",
        rangeText: `Ngày 22–${String(lastDay).padStart(2, "0")}`,
        revenue: 0,
        orders: 0
      }
    ];
  }
  return [
    { key: "h0", label: "00h–06h", rangeText: "Đêm & Sáng sớm", revenue: 0, orders: 0 },
    { key: "h1", label: "06h–12h", rangeText: "Buổi sáng", revenue: 0, orders: 0 },
    { key: "h2", label: "12h–18h", rangeText: "Buổi chiều", revenue: 0, orders: 0 },
    { key: "h3", label: "18h–24h", rangeText: "Buổi tối", revenue: 0, orders: 0 }
  ];
}

function buildRevenueSeries(mode, period, orders) {
  const buckets = createEmptySeries(mode, period);
  if (!Array.isArray(orders) || orders.length === 0) return buckets;

  for (const order of orders) {
    if (order?.payment_status !== "PAID") continue;
    const rawTs = String(order.created_at || "").replace("T", " ");
    const amount = Number(order.total_amount || 0);
    if (!Number.isFinite(amount) || amount < 0) continue;

    if (mode === "month") {
      if (rawTs.slice(0, 7) !== period) continue;
      const dayNum = Number(rawTs.slice(8, 10));
      if (!Number.isFinite(dayNum) || dayNum < 1) continue;
      const idx = dayNum <= 7 ? 0 : dayNum <= 14 ? 1 : dayNum <= 21 ? 2 : 3;
      buckets[idx].revenue += amount;
      buckets[idx].orders += 1;
    } else {
      if (rawTs.slice(0, 10) !== period) continue;
      const hourNum = Number(rawTs.slice(11, 13));
      const idx =
        !Number.isFinite(hourNum) || hourNum < 6
          ? 0
          : hourNum < 12
          ? 1
          : hourNum < 18
          ? 2
          : 3;
      buckets[idx].revenue += amount;
      buckets[idx].orders += 1;
    }
  }

  return buckets;
}

async function fetchOrdersForPeriod(mode, period) {
  const collected = [];
  const maxPages = 10;

  if (mode === "day") {
    for (let page = 1; page <= maxPages; page++) {
      const res = await get(
        `/orders?date=${encodeURIComponent(period)}&page=${page}`
      );
      const items = Array.isArray(res?.items)
        ? res.items
        : Array.isArray(res)
        ? res
        : [];
      collected.push(...items);
      const pageSize = Number(res?.pageSize || 50);
      const total = Number(res?.total ?? collected.length);
      if (items.length < pageSize || collected.length >= total) break;
    }
    return collected;
  }

  const monthStart = `${period}-01`;
  for (let page = 1; page <= maxPages; page++) {
    const res = await get(`/orders?page=${page}`);
    const items = Array.isArray(res?.items)
      ? res.items
      : Array.isArray(res)
      ? res
      : [];
    if (items.length === 0) break;

    for (const item of items) {
      const ts = String(item.created_at || "").replace("T", " ");
      if (ts.slice(0, 7) === period) {
        collected.push(item);
      }
    }

    const pageSize = Number(res?.pageSize || 50);
    const oldestDate = String(items[items.length - 1]?.created_at || "")
      .replace("T", " ")
      .slice(0, 10);
    if (items.length < pageSize || (oldestDate && oldestDate < monthStart)) {
      break;
    }
  }
  return collected;
}

function buildDeltaMeta(currentVal, prevVal, hasPrev, compareLabel) {
  const curr = Number(currentVal || 0);
  const prev = Number(prevVal || 0);
  if (!hasPrev) {
    return { pill: "—", tone: "neutral", suffix: compareLabel };
  }
  if (prev > 0) {
    const pct = ((curr - prev) / prev) * 100;
    const isUp = pct >= 0;
    const formatted = Math.abs(pct).toFixed(1).replace(".", ",");
    return {
      pill: `${isUp ? "▲ +" : "▼ -"}${formatted}%`,
      tone: isUp ? "up" : "down",
      suffix: compareLabel
    };
  }
  if (curr > 0) {
    return { pill: "▲ Mới phát sinh", tone: "up", suffix: compareLabel };
  }
  return { pill: "0%", tone: "neutral", suffix: compareLabel };
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadReportCsv({ mode, period, data, revenueSeries, resolvedTickets }) {
  const monthly = mode === "month";
  const reportTitle = monthly ? "Báo cáo tháng" : "Báo cáo ngày";
  const periodText = formatPeriodText(mode, period);
  const exportedAt = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date());

  const totalTickets = Number(data?.kpi?.tickets || 0);
  const ticketRate =
    totalTickets > 0
      ? ((Math.min(resolvedTickets, totalTickets) / totalTickets) * 100)
          .toFixed(1)
          .replace(".", ",")
      : "0";

  const statusRows = data?.orderStatus || [];
  const totalOrdersByStatus = statusRows.reduce(
    (sum, item) => sum + Number(item.value || 0),
    0
  );
  const agents = data?.agents || [];

  const lines = [
    ["DELI Ops — Xuất báo cáo vận hành"],
    ["Loại báo cáo", reportTitle],
    ["Kỳ báo cáo", periodText],
    ["Thời điểm xuất", exportedAt],
    [],
    ["1. TỔNG QUAN CHỈ SỐ KPI"],
    ["Chỉ số", "Giá trị"],
    ["Doanh thu đã thanh toán (VND)", Number(data?.kpi?.revenue || 0)],
    ["Đơn hàng đã tạo", Number(data?.kpi?.orders || 0)],
    ["Hội viên mới", Number(data?.kpi?.customers || 0)],
    ["Yêu cầu CSKH", totalTickets],
    ["Yêu cầu CSKH đã xử lý", Math.min(resolvedTickets, totalTickets)],
    ["Tỷ lệ xử lý CSKH (%)", `${ticketRate}%`],
    [],
    [monthly ? "2. DOANH THU THEO TUẦN" : "2. DOANH THU THEO KHUNG GIỜ"],
    [monthly ? "Tuần" : "Khung giờ", "Khoảng thời gian", "Đơn đã thanh toán", "Doanh thu (VND)"],
    ...revenueSeries.map(b => [b.label, b.rangeText || "", b.orders, b.revenue]),
    [],
    ["3. PHÂN BỔ TRẠNG THÁI ĐƠN HÀNG"],
    ["Trạng thái", "Số lượng đơn", "Tỷ lệ (%)"],
    ...(statusRows.length > 0
      ? statusRows.map(row => {
          const count = Number(row.value || 0);
          const pct = totalOrdersByStatus
            ? Math.round((count / totalOrdersByStatus) * 100)
            : 0;
          const meta = resolveStatusMeta(ORDER_STATUS_META, row.label);
          return [meta.label, count, `${pct}%`];
        })
      : [["Chưa có dữ liệu đơn hàng", 0, "0%"]]),
    [],
    ["4. HIỆU SUẤT NHÂN VIÊN CSKH"],
    ["Nhân viên", "Vai trò", "Tiếp nhận", "Đã xử lý", "Tỷ lệ xong (%)", "Đánh giá"],
    ...(agents.length > 0
      ? agents.map(a => {
          const assigned = Number(a.assigned_ticket_count || 0);
          const resolved = Number(a.resolved_ticket_count || 0);
          const rate = assigned > 0 ? Math.round((resolved / assigned) * 100) : 0;
          const rating =
            a.average_customer_rating == null
              ? "—"
              : `${Number(a.average_customer_rating).toFixed(1)} / 5`;
          return [a.agent_name, "CSKH", assigned, resolved, `${rate}%`, rating];
        })
      : [["Chưa có dữ liệu nhân viên CSKH", "", 0, 0, "0%", "—"]])
  ];

  const csvContent =
    "\uFEFF" +
    lines.map(row => row.map(escapeCsvCell).join(",")).join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `bao-cao-${monthly ? "thang" : "ngay"}-${period}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DashboardPage({ mode, user, onNavigate }) {
  const monthly = mode === "month";
  const today = getTodayVN();
  const current = monthly ? today.slice(0, 7) : today;
  const previousQuick = monthly ? shiftMonth(current, -1) : shiftDay(current, -1);

  const [period, setPeriod] = usePageState("report." + mode, current);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null);
  const [prevData, setPrevData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const periodInputRef = useRef(null);
  const toast = useToast();

  const safePeriod = useMemo(() => {
    const pattern = monthly ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/;
    return pattern.test(String(period || "")) ? period : current;
  }, [monthly, period, current]);

  const comparePeriod = useMemo(
    () => (monthly ? shiftMonth(safePeriod, -1) : shiftDay(safePeriod, -1)),
    [monthly, safePeriod]
  );

  useEffect(() => {
    let active = true;
    setError("");
    if (!data) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    const queryParam = `${mode}=${encodeURIComponent(safePeriod)}`;
    const prevQueryParam = `${mode}=${encodeURIComponent(comparePeriod)}`;

    Promise.all([
      get(`/reports/period?${queryParam}`),
      get(`/reports/period?${prevQueryParam}`).catch(() => null),
      fetchOrdersForPeriod(mode, safePeriod).catch(() => [])
    ])
      .then(([currRes, prevRes, periodOrders]) => {
        if (!active) return;
        setData(currRes);
        setPrevData(prevRes);
        setOrders(Array.isArray(periodOrders) ? periodOrders : []);
      })
      .catch(err => {
        if (!active) return;
        setError(err.message || "Không thể tải dữ liệu báo cáo.");
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setRefreshing(false);
      });

    return () => {
      active = false;
    };
  }, [mode, safePeriod, comparePeriod, revision]);

  const roleText = useMemo(() => {
    const roles = getUserRoles(user);
    return roles.map(r => ROLE_LABELS[r] || r).join(" · ") || "Quản lý CSKH";
  }, [user]);

  const revenueSeries = useMemo(
    () => buildRevenueSeries(mode, safePeriod, orders),
    [mode, safePeriod, orders]
  );

  const periodText = formatPeriodText(mode, safePeriod);
  const pageTitle = monthly ? "Báo cáo tháng" : "Báo cáo ngày";
  const compareLabel = monthly
    ? "so với tháng trước"
    : safePeriod === current
    ? "so với hôm qua"
    : "so với hôm trước";

  const orderStatusRows = data?.orderStatus || [];
  const totalOrdersByStatus = orderStatusRows.reduce(
    (sum, item) => sum + Number(item.value || 0),
    0
  );
  const agents = data?.agents || [];

  const totalTickets = Number(data?.kpi?.tickets || 0);
  const resolvedTickets = agents.reduce(
    (sum, a) => sum + Number(a.resolved_ticket_count || 0),
    0
  );
  const clampedResolved = Math.min(resolvedTickets, totalTickets);
  const resolvedPctText =
    totalTickets > 0
      ? ((clampedResolved / totalTickets) * 100)
          .toFixed(1)
          .replace(/\.0$/, "")
          .replace(".", ",")
      : "0";

  const handleExport = () => {
    if (!data) return;
    downloadReportCsv({
      mode,
      period: safePeriod,
      data,
      revenueSeries,
      resolvedTickets: clampedResolved
    });
    toast.success(`Đã xuất ${pageTitle.toLowerCase()} (${periodText}) ra file Excel (.csv).`);
  };

  const handleRefresh = () => {
    setRevision(n => n + 1);
  };

  const revenueDelta = buildDeltaMeta(
    data?.kpi?.revenue,
    prevData?.kpi?.revenue,
    Boolean(prevData?.kpi),
    compareLabel
  );
  const ordersDelta = buildDeltaMeta(
    data?.kpi?.orders,
    prevData?.kpi?.orders,
    Boolean(prevData?.kpi),
    compareLabel
  );
  const customersDelta = buildDeltaMeta(
    data?.kpi?.customers,
    prevData?.kpi?.customers,
    Boolean(prevData?.kpi),
    compareLabel
  );

  return (
    <div className="report-page">
      {/* Full-bleed crisp white header matching mockup */}
      <header className="report-header">
        <div className="report-header-inner">
          <div className="report-header-top">
            <nav className="report-breadcrumb" aria-label="Đường dẫn báo cáo">
              <span>Báo cáo</span>
              <span className="report-breadcrumb-sep" aria-hidden="true">/</span>
              <span className="report-breadcrumb-current">{pageTitle}</span>
            </nav>
            <span className="report-role-badge">{roleText}</span>
          </div>

          <div className="report-header-main">
            <div className="report-heading-group">
              <h1 className="report-title">{pageTitle}</h1>
              <p className="report-subtitle">
                Tổng quan vận hành bán lẻ &amp; chăm sóc khách hàng · {periodText}
              </p>
            </div>

            <div className="report-controls">
              <div
                className="report-date-control"
                onClick={() => {
                  const input = periodInputRef.current;
                  if (!input) return;
                  input.focus();
                  if (typeof input.showPicker === "function") {
                    try {
                      input.showPicker();
                    } catch {
                      // fallback to native focus/click
                    }
                  }
                }}
              >
                <IconCalendar className="report-date-icon" />
                <span className="report-date-display num" aria-hidden="true">
                  {periodText}
                </span>
                <IconChevronDown className="report-date-chevron" />
                <input
                  ref={periodInputRef}
                  id="report-period"
                  type={monthly ? "month" : "date"}
                  className="report-date-input"
                  aria-label={monthly ? "Chọn tháng báo cáo" : "Chọn ngày báo cáo"}
                  value={safePeriod}
                  max={current}
                  onChange={e => setPeriod(e.target.value || current)}
                />
              </div>

              <div
                className="report-segmented"
                role="group"
                aria-label={monthly ? "Chọn nhanh tháng" : "Chọn nhanh ngày"}
              >
                <button
                  type="button"
                  className={`report-seg-btn ${safePeriod === current ? "is-active" : ""}`}
                  aria-pressed={safePeriod === current}
                  onClick={() => setPeriod(current)}
                >
                  {monthly ? "Tháng này" : "Hôm nay"}
                </button>
                <button
                  type="button"
                  className={`report-seg-btn ${safePeriod === previousQuick ? "is-active" : ""}`}
                  aria-pressed={safePeriod === previousQuick}
                  onClick={() => setPeriod(previousQuick)}
                >
                  {monthly ? "Tháng trước" : "Hôm qua"}
                </button>
              </div>

              <button
                type="button"
                className="report-btn report-btn-export"
                onClick={handleExport}
                disabled={!data || loading}
              >
                <IconFileSpreadsheet />
                <span>Xuất Excel</span>
              </button>

              <button
                type="button"
                className={`report-btn report-btn-refresh ${refreshing ? "is-loading" : ""}`}
                onClick={handleRefresh}
                disabled={loading}
              >
                <IconRefresh className={refreshing ? "report-spin" : ""} />
                <span>Làm mới</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main #F1F5F9 Dashboard Content Canvas */}
      <div className="report-canvas">
        <div className="report-canvas-inner">
          {loading && !data ? (
            <>
              <div className="report-kpi-grid">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div className="report-kpi-card report-kpi-skeleton" key={i}>
                    <div className="skeleton skeleton-line" style={{ width: "48%" }} />
                    <div className="skeleton" style={{ height: 30, width: "68%" }} />
                    <div className="skeleton skeleton-line" style={{ width: "58%" }} />
                  </div>
                ))}
              </div>
              <div className="report-charts-grid">
                <section className="report-card">
                  <div className="report-card-head">
                    <div className="skeleton skeleton-line" style={{ width: 200 }} />
                  </div>
                  <div className="skeleton" style={{ height: 220, margin: "0 20px 20px" }} />
                </section>
                <section className="report-card">
                  <div className="report-card-head">
                    <div className="skeleton skeleton-line" style={{ width: 180 }} />
                  </div>
                  <div className="skeleton" style={{ height: 220, margin: "0 20px 20px" }} />
                </section>
              </div>
              <section className="report-card">
                <div className="report-card-head">
                  <div className="skeleton skeleton-line" style={{ width: 220 }} />
                </div>
                <TableSkeleton rows={3} />
              </section>
            </>
          ) : error ? (
            <section className="report-card">
              <ErrorState message={error} onRetry={handleRefresh} />
            </section>
          ) : (
            <div className={`report-sections ${refreshing ? "is-refreshing" : ""}`}>
              {/* Row 1: 4 Color-Coded KPI Cards */}
              <div className="report-kpi-grid">
                <article className="report-kpi-card kpi-emerald">
                  <div className="report-kpi-top">
                    <div className="report-kpi-copy">
                      <span className="report-kpi-label">Doanh thu đã thanh toán</span>
                      <div className="report-kpi-value num">
                        {money(data?.kpi?.revenue)}
                      </div>
                    </div>
                    <span className="report-kpi-icon icon-emerald" aria-hidden="true">
                      <IconWallet />
                    </span>
                  </div>
                  <div className="report-kpi-footer">
                    <span className={`report-delta-pill tone-${revenueDelta.tone} num`}>
                      {revenueDelta.pill}
                    </span>
                    <span className="report-kpi-note">{revenueDelta.suffix}</span>
                  </div>
                </article>

                <article className="report-kpi-card kpi-blue">
                  <div className="report-kpi-top">
                    <div className="report-kpi-copy">
                      <span className="report-kpi-label">Đơn hàng đã tạo</span>
                      <div className="report-kpi-value num">
                        {formatNumber(data?.kpi?.orders)}
                      </div>
                    </div>
                    <span className="report-kpi-icon icon-blue" aria-hidden="true">
                      <IconReceipt />
                    </span>
                  </div>
                  <div className="report-kpi-footer">
                    <span className={`report-delta-pill tone-${ordersDelta.tone} is-blue-accent num`}>
                      {ordersDelta.pill}
                    </span>
                    <span className="report-kpi-note">{ordersDelta.suffix}</span>
                  </div>
                </article>

                <article className="report-kpi-card kpi-indigo">
                  <div className="report-kpi-top">
                    <div className="report-kpi-copy">
                      <span className="report-kpi-label">Hội viên mới</span>
                      <div className="report-kpi-value num">
                        {formatNumber(data?.kpi?.customers)}
                      </div>
                    </div>
                    <span className="report-kpi-icon icon-indigo" aria-hidden="true">
                      <IconCustomers />
                    </span>
                  </div>
                  <div className="report-kpi-footer">
                    <span className={`report-delta-pill tone-${customersDelta.tone} num`}>
                      {customersDelta.pill}
                    </span>
                    <span className="report-kpi-note">{customersDelta.suffix}</span>
                  </div>
                </article>

                <article className="report-kpi-card kpi-amber">
                  <div className="report-kpi-top">
                    <div className="report-kpi-copy">
                      <span className="report-kpi-label">Yêu cầu CSKH</span>
                      <div className="report-kpi-value num">
                        {formatNumber(totalTickets)}
                      </div>
                    </div>
                    <span className="report-kpi-icon icon-amber" aria-hidden="true">
                      <IconHeadset />
                    </span>
                  </div>
                  <div className="report-kpi-footer">
                    <span className="report-delta-pill tone-amber num">
                      {totalTickets > 0
                        ? `${formatNumber(clampedResolved)} đã xử lý · ${resolvedPctText}%`
                        : "0 đã xử lý · 0%"}
                    </span>
                  </div>
                </article>
              </div>

              {/* Row 2: 2 Visual Charts (~62% Left / ~38% Right) */}
              <div className="report-charts-grid">
                <RevenueComboChart
                  title={
                    monthly
                      ? "Biểu đồ doanh thu theo tuần"
                      : "Biểu đồ doanh thu trong ngày"
                  }
                  subtitle={
                    monthly
                      ? "Doanh thu đã thanh toán theo từng tuần trong tháng"
                      : "Doanh thu đã thanh toán theo khung giờ trong ngày"
                  }
                  totalRevenue={Number(data?.kpi?.revenue || 0)}
                  periodLabel={periodText}
                  series={revenueSeries}
                />

                <OrderStatusDonut
                  title="Phân bổ trạng thái đơn hàng"
                  subtitle={`Tổng số ${formatNumber(totalOrdersByStatus)} đơn hàng trong ${
                    monthly ? "tháng" : "ngày"
                  }`}
                  rows={orderStatusRows}
                />
              </div>

              {/* Row 3: Full-Width CSKH Agent Performance Table */}
              <section className="report-card report-table-card">
                <div className="report-card-head">
                  <div className="report-card-title-group">
                    <h2 className="report-card-title">Hiệu suất nhân viên CSKH</h2>
                    <p className="report-card-subtitle">
                      Tình trạng xử lý và đánh giá của các yêu cầu tạo trong kỳ
                    </p>
                  </div>
                  {onNavigate && (
                    <button
                      type="button"
                      className="report-btn report-btn-subtle"
                      onClick={() => onNavigate("support")}
                    >
                      Xem chi tiết
                    </button>
                  )}
                </div>

                {agents.length === 0 ? (
                  <EmptyState
                    title="Chưa có dữ liệu nhân viên CSKH"
                    description="Thống kê hiệu suất sẽ hiển thị khi có yêu cầu được phân công."
                  />
                ) : (
                  <div className="table-scroll">
                    <table className="data-table report-agent-table">
                      <thead>
                        <tr>
                          <th>Nhân viên</th>
                          <th className="col-num">Tiếp nhận</th>
                          <th className="col-num">Đã xử lý</th>
                          <th className="col-progress">Tỷ lệ xong</th>
                          <th className="col-num">Đánh giá</th>
                        </tr>
                      </thead>
                      <tbody>
                        {agents.map((a, idx) => {
                          const assigned = Number(a.assigned_ticket_count || 0);
                          const resolved = Number(a.resolved_ticket_count || 0);
                          const rate =
                            assigned > 0
                              ? Math.min(100, Math.round((resolved / assigned) * 100))
                              : 0;
                          const avatarColor =
                            AVATAR_TONES[
                              (Number(a.agent_id || idx) + idx) % AVATAR_TONES.length
                            ];
                          const ratingValue =
                            a.average_customer_rating == null
                              ? null
                              : Number(a.average_customer_rating);

                          return (
                            <tr key={a.agent_id || a.agent_name || idx}>
                              <td>
                                <div className="report-agent-cell">
                                  <span
                                    className="report-agent-avatar"
                                    style={{ backgroundColor: avatarColor }}
                                    aria-hidden="true"
                                  >
                                    {getInitials(a.agent_name)}
                                  </span>
                                  <span className="report-agent-name">
                                    {a.agent_name}
                                  </span>
                                  <span className="report-agent-badge">CSKH</span>
                                </div>
                              </td>
                              <td className="col-num report-cell-strong">
                                {formatNumber(assigned)}
                              </td>
                              <td className="col-num report-cell-strong">
                                {formatNumber(resolved)}
                              </td>
                              <td className="col-progress">
                                <div className="report-progress-cell">
                                  <div
                                    className="report-progress-track"
                                    role="progressbar"
                                    aria-valuenow={rate}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-label={`Tỷ lệ hoàn thành của ${a.agent_name}: ${rate}%`}
                                  >
                                    <div
                                      className="report-progress-fill"
                                      style={{ width: `${rate}%` }}
                                    />
                                  </div>
                                  <span
                                    className={`report-progress-pct num ${
                                      rate > 0 ? "has-val" : ""
                                    }`}
                                  >
                                    {rate}%
                                  </span>
                                </div>
                              </td>
                              <td className="col-num">
                                {ratingValue == null ? (
                                  <span className="report-rating-empty">—</span>
                                ) : (
                                  <span className="report-rating-badge num">
                                    <span className="report-rating-star" aria-hidden="true">
                                      ★
                                    </span>
                                    <span>{ratingValue.toFixed(1)}</span>
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
