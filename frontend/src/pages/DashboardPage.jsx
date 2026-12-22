import { usePageState } from "../lib/PageMemory";
import React, { useEffect, useState } from "react";
import { get } from "../lib/api";
import {
  formatNumber,
  money,
  ORDER_STATUS_META,
  resolveStatusMeta
} from "../lib/format";
import {
  IconCustomers,
  IconOrders,
  IconRefresh,
  IconSupport,
  IconWallet
} from "../components/Icons";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Panel,
  StatTile,
  TableSkeleton
} from "../components/ui";

export function DashboardPage({ mode }) {
  const monthly = mode === "month";
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
  const current = monthly ? today.slice(0, 7) : today;
  const [period, setPeriod] = usePageState("report." + mode, current);
  const [revision, setRevision] = useState(0);
  return (
    <>
      <div className="toolbar-bar">
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <label className="field-label" htmlFor="report-period">{monthly ? "Tháng báo cáo" : "Ngày báo cáo"}</label>
          <input id="report-period" type={monthly ? "month" : "date"} className="control"
            style={{ width: "auto" }} value={period} max={current}
            onChange={e => setPeriod(e.target.value || current)} />
          <Button size="sm" onClick={() => setPeriod(current)} disabled={period === current}>
            {monthly ? "Tháng này" : "Hôm nay"}
          </Button>
        </div>
        <Button size="sm" onClick={() => setRevision(n => n + 1)}>
          <IconRefresh /> Làm mới
        </Button>
      </div>
      <ReportResults key={period} mode={mode} period={period} revision={revision} />
    </>
  );
}

function ReportResults({ mode, period, revision }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    setLoading(true);
    get(`/reports/period?${mode}=${encodeURIComponent(period)}`)
      .then(result => { if (active) setData(result); })
      .catch(err => { if (active) setError(err.message || "Không thể tải dữ liệu báo cáo."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mode, period, revision, retry]);

  if (loading && !data) {
    return (
      <>
        <div className="stat-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="stat-tile" key={i}>
              <div className="skeleton skeleton-line" style={{ width: "50%" }} />
              <div className="skeleton" style={{ height: 28, width: "68%" }} />
            </div>
          ))}
        </div>
        <div className="grid-2">
          <Panel title="Trạng thái đơn hàng" flush>
            <TableSkeleton rows={4} />
          </Panel>
          <Panel title="Hiệu suất nhân viên CSKH" flush>
            <TableSkeleton rows={4} />
          </Panel>
        </div>
      </>
    );
  }

  if (error) {
    return (
      <Panel>
        <ErrorState message={error} onRetry={() => setRetry(n => n + 1)} />
      </Panel>
    );
  }

  const orderStatusRows = data?.orderStatus || [];
  const totalOrdersByStatus = orderStatusRows.reduce(
    (sum, item) => sum + Number(item.value || 0),
    0
  );
  const agents = data?.agents || [];

  return (
    <>
      <div className="stat-grid">
        <StatTile
          label="Hội viên mới"
          value={formatNumber(data.kpi.customers)}
          icon={<IconCustomers />}
        />
        <StatTile
          label="Đơn hàng đã tạo"
          value={formatNumber(data.kpi.orders)}
          icon={<IconOrders />}
        />
        <StatTile
          label="Doanh thu đã thanh toán"
          value={money(data.kpi.revenue)}
          icon={<IconWallet />}
        />
        <StatTile
          label="Yêu cầu CSKH"
          value={formatNumber(data.kpi.tickets)}
          icon={<IconSupport />}
        />
      </div>

      <div className="grid-2">
        <Panel
          title="Phân bổ trạng thái đơn hàng"
          subtitle={
            totalOrdersByStatus
              ? `Tổng cộng ${formatNumber(totalOrdersByStatus)} đơn`
              : undefined
          }
        >
          {orderStatusRows.length === 0 ? (
            <EmptyState
              title="Chưa có dữ liệu đơn hàng"
              description="Các trạng thái đơn hàng sẽ xuất hiện khi phát sinh giao dịch."
            />
          ) : (
            <div className="status-bar-list">
              {orderStatusRows.map(row => {
                const count = Number(row.value || 0);
                const pct = totalOrdersByStatus
                  ? Math.round((count / totalOrdersByStatus) * 100)
                  : 0;
                const meta = resolveStatusMeta(ORDER_STATUS_META, row.label);
                return (
                  <div className="status-bar-item" key={row.label}>
                    <div className="status-bar-meta">
                      <Badge tone={meta.tone} dot>
                        {meta.label}
                      </Badge>
                      <span className="num">
                        <strong>{formatNumber(count)}</strong>{" "}
                        <span className="text-muted">({pct}%)</span>
                      </span>
                    </div>
                    <div className="status-bar-track" aria-hidden="true">
                      <div
                        className="status-bar-fill"
                        style={{ width: `${Math.max(pct, count > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel
          title="Hiệu suất nhân viên CSKH"
          subtitle="Tình trạng xử lý và đánh giá của các yêu cầu tạo trong kỳ"
          flush
        >
          {agents.length === 0 ? (
            <EmptyState
              title="Chưa có dữ liệu nhân viên CSKH"
              description="Thống kê hiệu suất sẽ hiển thị khi có yêu cầu được phân công."
            />
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nhân viên</th>
                    <th className="col-num">Tiếp nhận</th>
                    <th className="col-num">Đã xử lý</th>
                    <th className="col-num">Tỷ lệ xong</th>
                    <th className="col-num">Đánh giá</th>
                  </tr>
                </thead>
                <tbody>
                  {agents.map((a, idx) => {
                    const assigned = Number(a.assigned_ticket_count || 0);
                    const resolved = Number(a.resolved_ticket_count || 0);
                    const rate = assigned > 0 ? Math.round((resolved / assigned) * 100) : 0;
                    return (
                      <tr key={a.agent_id || a.agent_name || idx}>
                        <td className="cell-primary">{a.agent_name}</td>
                        <td className="col-num">{formatNumber(assigned)}</td>
                        <td className="col-num">{formatNumber(resolved)}</td>
                        <td className="col-num">{rate}%</td>
                        <td className="col-num">
                          {a.average_customer_rating == null ? "—" : Number(a.average_customer_rating).toFixed(1) + " / 5"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
