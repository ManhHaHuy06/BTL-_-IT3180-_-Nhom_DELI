import React, { useCallback, useEffect, useState } from "react";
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

export function DashboardPage({ mode = "dashboard" }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await get("/reports/dashboard");
      setData(res);
    } catch (err) {
      setError(err.message || "Không thể tải dữ liệu báo cáo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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
        <ErrorState message={error} onRetry={load} />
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
      <div className="toolbar-bar">
        <div className="text-secondary" style={{ fontSize: "var(--text-sm)" }}>
          {mode === "reports"
            ? "Báo cáo tổng hợp vận hành bán hàng, đơn hàng và hiệu suất CSKH."
            : "Tình hình vận hành siêu thị và chăm sóc khách hàng theo thời gian thực."}
        </div>
        <Button size="sm" onClick={load} loading={loading}>
          <IconRefresh />
          Làm mới
        </Button>
      </div>

      <div className="stat-grid">
        <StatTile
          label="Khách hàng hội viên"
          value={formatNumber(data.kpi.customers)}
          icon={<IconCustomers />}
        />
        <StatTile
          label="Tổng đơn hàng"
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
          subtitle="Số lượng yêu cầu tiếp nhận, đã xử lý và điểm hài lòng"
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
                          {Number(a.average_customer_rating || 0).toFixed(1)} / 5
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
