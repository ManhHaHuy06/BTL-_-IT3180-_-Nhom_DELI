import React, { useId, useMemo, useState } from "react";
import { formatNumber, money, ORDER_STATUS_META, resolveStatusMeta } from "../lib/format";

export const ORDER_STATUS_COLORS = {
  COMPLETED: "#10B981",
  DELIVERED: "#0EA5E9",
  DELIVERING: "#3B82F6",
  READY_FOR_DELIVERY: "#6366F1",
  PREPARING: "#8B5CF6",
  CONFIRMED: "#14B8A6",
  PENDING_PAYMENT: "#F59E0B",
  CANCELLED: "#EF4444",
  DELIVERY_FAILED: "#E11D48"
};

function getStatusColor(statusKey, index) {
  if (ORDER_STATUS_COLORS[statusKey]) return ORDER_STATUS_COLORS[statusKey];
  const fallback = ["#10B981", "#3B82F6", "#F59E0B", "#EF4444", "#6366F1", "#14B8A6"];
  return fallback[index % fallback.length];
}

function niceCeil(rawMax) {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 1000000;
  const padded = rawMax * 1.14;
  const mag = Math.pow(10, Math.floor(Math.log10(padded)));
  const norm = padded / mag;
  const steps = [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 4.8, 6, 8, 10];
  const chosen = steps.find(s => s >= norm) || 10;
  return chosen * mag;
}

function formatCompactTick(value) {
  if (value <= 0) return "0";
  const clean = n => {
    const fixed = n >= 10 || Number.isInteger(n) ? n.toFixed(0) : n.toFixed(1);
    return fixed.replace(/\.0$/, "").replace(".", ",");
  };
  if (value >= 1_000_000_000) return `${clean(value / 1_000_000_000)}T đ`;
  if (value >= 1_000_000) return `${clean(value / 1_000_000)}M đ`;
  if (value >= 1_000) return `${clean(value / 1_000)}K đ`;
  return `${Math.round(value)} đ`;
}

function topRoundedRectPath(x, y, w, h, radius) {
  if (h <= 0 || w <= 0) return "";
  const r = Math.min(radius, h, w / 2);
  return [
    `M ${x} ${y + h}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    `L ${x + w - r} ${y}`,
    `Q ${x + w} ${y} ${x + w} ${y + r}`,
    `L ${x + w} ${y + h}`,
    "Z"
  ].join(" ");
}

/**
 * Fritsch-Carlson monotone cubic spline so the smooth trend line
 * matches bar tops cleanly without ever dipping below the 0 baseline.
 */
function buildMonotonePath(points) {
  if (!points || points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  const n = points.length;
  const dx = [];
  const dy = [];
  const slopes = [];

  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1].x - points[i].x);
    dy.push(points[i + 1].y - points[i].y);
    slopes.push(dy[i] / dx[i]);
  }

  const tangents = new Array(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      const common = dx[i - 1] + dx[i];
      tangents[i] =
        (3 * common) /
        ((common + dx[i]) / slopes[i - 1] + (common + dx[i - 1]) / slopes[i]);
    }
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const segDx = dx[i] / 3;
    const cp1x = points[i].x + segDx;
    const cp1y = points[i].y + tangents[i] * segDx;
    const cp2x = points[i + 1].x - segDx;
    const cp2y = points[i + 1].y - tangents[i + 1] * segDx;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`;
  }
  return d;
}

export function RevenueComboChart({
  title,
  subtitle,
  totalRevenue = 0,
  periodLabel,
  series = [],
  emptyNote
}) {
  const gradId = useId().replace(/:/g, "");
  const [hoverIndex, setHoverIndex] = useState(null);

  const width = 620;
  const height = 252;
  const padTop = 20;
  const padRight = 22;
  const padBottom = 34;
  const padLeft = 60;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const yBase = padTop + plotH;

  const { maxVal, yMax, ticks, bars, linePath, hasSeriesRevenue } = useMemo(() => {
    const rawMax = series.reduce((m, item) => Math.max(m, Number(item.revenue || 0)), 0);
    const hasRev = rawMax > 0;
    const ceilVal = niceCeil(rawMax);
    const tickValues = [0, 0.25, 0.5, 0.75, 1].map(ratio => ({
      value: ceilVal * ratio,
      y: yBase - plotH * ratio,
      label: formatCompactTick(ceilVal * ratio)
    }));

    const count = Math.max(series.length, 1);
    const slotW = plotW / count;
    const barW = Math.min(54, Math.max(24, slotW * 0.42));

    const computedBars = series.map((item, idx) => {
      const rev = Number(item.revenue || 0);
      const cx = padLeft + slotW * idx + slotW / 2;
      const barH = hasRev && rev > 0 ? Math.max((rev / ceilVal) * plotH, 4) : 0;
      const y = yBase - barH;
      return {
        ...item,
        index: idx,
        revenue: rev,
        orders: Number(item.orders || 0),
        cx,
        x: cx - barW / 2,
        w: barW,
        h: barH,
        y,
        slotX: padLeft + slotW * idx,
        slotW
      };
    });

    const curvePoints = computedBars.map(b => ({
      x: b.cx,
      y: b.h > 0 ? b.y : yBase
    }));

    return {
      maxVal: rawMax,
      yMax: ceilVal,
      ticks: tickValues,
      bars: computedBars,
      linePath: hasRev ? buildMonotonePath(curvePoints) : "",
      hasSeriesRevenue: hasRev
    };
  }, [series, plotW, plotH, yBase]);

  const activeBar = hoverIndex != null && bars[hoverIndex] ? bars[hoverIndex] : null;
  const prevBar =
    activeBar && activeBar.index > 0 ? bars[activeBar.index - 1] : null;
  const bucketDeltaPct =
    activeBar && prevBar && prevBar.revenue > 0
      ? ((activeBar.revenue - prevBar.revenue) / prevBar.revenue) * 100
      : null;

  const tooltipLeftPct = activeBar ? (activeBar.cx / width) * 100 : 0;
  const tooltipTopPct = activeBar
    ? Math.max(12, Math.min(72, ((Math.min(activeBar.y, yBase - 36)) / height) * 100))
    : 30;
  const alignRight = activeBar ? activeBar.cx / width > 0.6 : false;

  return (
    <section className="report-card report-chart-card">
      <div className="report-card-head">
        <div className="report-card-title-group">
          <h2 className="report-card-title">{title}</h2>
          {subtitle && <p className="report-card-subtitle">{subtitle}</p>}
        </div>
        <div className="report-chart-summary">
          <div className="report-chart-total num">Tổng: {money(totalRevenue)}</div>
          {periodLabel && <div className="report-chart-period">{periodLabel}</div>}
        </div>
      </div>

      <div
        className="report-bar-stage"
        onMouseLeave={() => setHoverIndex(null)}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="report-bar-svg"
          role="img"
          aria-label={`${title}. Tổng doanh thu ${money(totalRevenue)}`}
        >
          <defs>
            <linearGradient id={`barGrad-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#17C48B" />
              <stop offset="100%" stopColor="#0EA672" />
            </linearGradient>
            <linearGradient id={`barGradActive-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#12B47E" />
              <stop offset="100%" stopColor="#0F6B4E" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y-Axis Labels */}
          {ticks.map((tick, i) => (
            <g key={i}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={width - padRight}
                y2={tick.y}
                stroke={i === 0 ? "#CBD5E1" : "#E2E8F0"}
                strokeWidth={1}
                strokeDasharray={i === 0 ? undefined : "3 3"}
              />
              <text
                x={padLeft - 10}
                y={tick.y + 4}
                textAnchor="end"
                className={`report-axis-text ${!hasSeriesRevenue && i > 0 ? "is-muted" : ""}`}
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Active vertical hover hairline */}
          {activeBar && hasSeriesRevenue && (
            <line
              x1={activeBar.cx}
              y1={padTop}
              x2={activeBar.cx}
              y2={yBase}
              stroke="#CBD5E1"
              strokeWidth={1.25}
              strokeDasharray="3 3"
            />
          )}

          {/* Bars */}
          {bars.map(bar => {
            const isHovered = hoverIndex === bar.index;
            const pathD = topRoundedRectPath(bar.x, bar.y, bar.w, bar.h, 6);
            return (
              <g key={bar.key || bar.label}>
                {bar.h > 0 ? (
                  <path
                    d={pathD}
                    fill={
                      isHovered
                        ? `url(#barGradActive-${gradId})`
                        : `url(#barGrad-${gradId})`
                    }
                    opacity={hoverIndex == null || isHovered ? 1 : 0.72}
                    className="report-bar-rect"
                  />
                ) : (
                  <rect
                    x={bar.x}
                    y={yBase - 3}
                    width={bar.w}
                    height={3}
                    rx={1.5}
                    fill="#E2E8F0"
                  />
                )}

                {/* X-Axis label */}
                <text
                  x={bar.cx}
                  y={height - 10}
                  textAnchor="middle"
                  className={`report-axis-text report-xaxis-text ${isHovered ? "is-active" : ""}`}
                >
                  {bar.label}
                </text>
              </g>
            );
          })}

          {/* Smooth trend curve connecting bucket tops */}
          {hasSeriesRevenue && linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#0F6B4E"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}

          {/* Trend points */}
          {hasSeriesRevenue &&
            bars.map(bar => {
              const isHovered = hoverIndex === bar.index;
              const py = bar.h > 0 ? bar.y : yBase;
              return (
                <circle
                  key={`pt-${bar.key || bar.label}`}
                  cx={bar.cx}
                  cy={py}
                  r={isHovered ? 5.5 : 3.5}
                  fill="#FFFFFF"
                  stroke="#0F6B4E"
                  strokeWidth={isHovered ? 2.5 : 2}
                  pointerEvents="none"
                />
              );
            })}

          {/* Full-column hit targets for smooth hover & keyboard focus */}
          {bars.map(bar => (
            <rect
              key={`hit-${bar.key || bar.label}`}
              x={bar.slotX}
              y={padTop}
              width={bar.slotW}
              height={plotH + padBottom}
              fill="transparent"
              className="report-bar-hit"
              tabIndex={0}
              role="button"
              aria-label={`${bar.label}: ${money(bar.revenue)}, ${formatNumber(bar.orders)} đơn đã thanh toán`}
              onMouseEnter={() => setHoverIndex(bar.index)}
              onFocus={() => setHoverIndex(bar.index)}
              onBlur={() => setHoverIndex(null)}
            />
          ))}
        </svg>

        {/* Floating interactive tooltip */}
        {activeBar && hasSeriesRevenue && (
          <div
            className={`report-tooltip ${alignRight ? "is-left" : "is-right"}`}
            style={{
              left: `${tooltipLeftPct}%`,
              top: `${tooltipTopPct}%`
            }}
            role="status"
          >
            <div className="report-tooltip-title">
              <span>{activeBar.label}</span>
              {activeBar.rangeText && (
                <span className="report-tooltip-range">({activeBar.rangeText})</span>
              )}
              <span className="num">: {money(activeBar.revenue)}</span>
            </div>
            <div className="report-tooltip-meta">
              <span className="num">
                {formatNumber(activeBar.orders)} đơn đã thanh toán
              </span>
              {bucketDeltaPct != null && (
                <span
                  className={`report-tooltip-delta num ${
                    bucketDeltaPct >= 0 ? "is-up" : "is-down"
                  }`}
                >
                  {bucketDeltaPct >= 0 ? "▲ +" : "▼ "}
                  {Math.abs(bucketDeltaPct).toFixed(1).replace(".", ",")}%
                </span>
              )}
            </div>
          </div>
        )}

        {/* Clean empty-state overlay inside intact chart grid */}
        {!hasSeriesRevenue && (
          <div className="report-chart-empty-pill">
            {emptyNote ||
              (Number(totalRevenue) > 0
                ? `Phát sinh ${money(totalRevenue)} thanh toán từ đơn tạo trước kỳ này`
                : "Chưa có doanh thu thanh toán trong kỳ này")}
          </div>
        )}
      </div>
    </section>
  );
}

export function OrderStatusDonut({
  title = "Phân bổ trạng thái đơn hàng",
  subtitle,
  rows = []
}) {
  const [hoveredKey, setHoveredKey] = useState(null);

  const normalized = useMemo(() => {
    const parsed = (rows || [])
      .map((row, idx) => {
        const count = Number(row.value || 0);
        const meta = resolveStatusMeta(ORDER_STATUS_META, row.label);
        return {
          key: row.label,
          label: meta.label,
          count,
          color: getStatusColor(row.label, idx)
        };
      })
      .filter(item => item.count > 0);

    const total = parsed.reduce((sum, item) => sum + item.count, 0);
    return {
      total,
      items: parsed.map(item => ({
        ...item,
        pct: total > 0 ? Math.round((item.count / total) * 100) : 0
      }))
    };
  }, [rows]);

  const size = 180;
  const cx = 90;
  const cy = 90;
  const radius = 66;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    const { items, total } = normalized;
    if (total <= 0) return [];
    const gap = items.length > 1 ? 2.5 : 0;
    let offset = 0;

    return items.map(item => {
      const rawLen = (item.count / total) * circumference;
      const visibleLen = Math.max(rawLen - gap, items.length > 1 ? 2 : rawLen);
      const seg = {
        ...item,
        dashArray: `${visibleLen.toFixed(2)} ${(circumference - visibleLen).toFixed(2)}`,
        dashOffset: -offset
      };
      offset += rawLen;
      return seg;
    });
  }, [normalized, circumference]);

  const activeSeg = hoveredKey
    ? segments.find(s => s.key === hoveredKey) || null
    : null;

  return (
    <section className="report-card report-donut-card">
      <div className="report-card-head">
        <div className="report-card-title-group">
          <h2 className="report-card-title">{title}</h2>
          {subtitle && <p className="report-card-subtitle">{subtitle}</p>}
        </div>
      </div>

      <div
        className="report-donut-body"
        onMouseLeave={() => setHoveredKey(null)}
      >
        <div className="report-donut-visual">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            className="report-donut-svg"
            role="img"
            aria-label={`${title}: Tổng ${formatNumber(normalized.total)} đơn hàng`}
          >
            {/* Base track (always visible when empty, subtle backing when populated) */}
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth={strokeWidth}
            />

            {/* Status slices starting at 12 o'clock */}
            {segments.length > 0 && (
              <g transform={`rotate(-90 ${cx} ${cy})`}>
                {segments.map(seg => {
                  const isActive = hoveredKey === seg.key;
                  const dimmed = hoveredKey != null && !isActive;
                  return (
                    <circle
                      key={seg.key}
                      cx={cx}
                      cy={cy}
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isActive ? strokeWidth + 3 : strokeWidth}
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      opacity={dimmed ? 0.38 : 1}
                      className="report-donut-slice"
                      onMouseEnter={() => setHoveredKey(seg.key)}
                    />
                  );
                })}
              </g>
            )}
          </svg>

          <div className="report-donut-center">
            <div className="report-donut-value num">
              {formatNumber(activeSeg ? activeSeg.count : normalized.total)}
            </div>
            <div className="report-donut-label truncate">
              {activeSeg ? activeSeg.label : "đơn hàng"}
            </div>
          </div>
        </div>

        <div className="report-donut-legend">
          {segments.length === 0 ? (
            <div className="report-donut-empty">
              <p className="report-donut-empty-title">Chưa có đơn hàng</p>
              <p className="report-donut-empty-desc">
                Tỷ lệ trạng thái sẽ hiển thị khi phát sinh đơn hàng trong kỳ.
              </p>
            </div>
          ) : (
            <ul className="report-legend-list">
              {segments.map(seg => {
                const isActive = hoveredKey === seg.key;
                return (
                  <li
                    key={seg.key}
                    className={`report-legend-item ${isActive ? "is-active" : ""}`}
                    onMouseEnter={() => setHoveredKey(seg.key)}
                  >
                    <span className="report-legend-left">
                      <span
                        className="report-legend-dot"
                        style={{ backgroundColor: seg.color }}
                        aria-hidden="true"
                      />
                      <span className="report-legend-name">{seg.label}</span>
                    </span>
                    <span className="report-legend-val num">
                      <strong>{formatNumber(seg.count)}</strong>{" "}
                      <span className="report-legend-pct">({seg.pct}%)</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
