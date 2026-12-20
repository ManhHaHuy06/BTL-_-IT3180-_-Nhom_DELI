import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import {
  IconAlertCircle,
  IconBottle,
  IconCheck,
  IconCheckCircle,
  IconClose,
  IconGrain,
  IconHomeCare,
  IconInbox,
  IconPersonalCare,
  IconProducts,
  IconRefresh
} from "./Icons";

/* ================================================================
   Button
   ================================================================ */

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  fullWidth = false,
  iconOnly = false,
  disabled,
  className = "",
  type = "button",
  children,
  ...rest
}) {
  const classes = [
    "btn",
    variant === "primary" && "btn-primary",
    variant === "danger" && "btn-danger",
    variant === "ghost" && "btn-ghost",
    variant === "link" && "btn-link",
    size === "sm" && "btn-sm",
    size === "lg" && "btn-lg",
    iconOnly && "btn-icon",
    fullWidth && "btn-full",
    className
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <span className="btn-spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

/* ================================================================
   Badge
   ================================================================ */

export function Badge({ tone = "neutral", dot = false, children, className = "" }) {
  const toneClass = tone && tone !== "neutral" ? `badge-${tone}` : "";
  return (
    <span className={`badge ${toneClass} ${className}`.trim()}>
      {dot && <span className="badge-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

/* ================================================================
   Panel
   ================================================================ */

export function Panel({ title, subtitle, action, flush = false, className = "", children }) {
  return (
    <section className={`panel ${className}`.trim()}>
      {(title || action) && (
        <div className="panel-head">
          <div className="panel-title-wrap">
            {title && <h2 className="panel-title">{title}</h2>}
            {subtitle && <p className="panel-subtitle">{subtitle}</p>}
          </div>
          {action && <div className="panel-head-actions">{action}</div>}
        </div>
      )}
      <div className={flush ? "panel-body-flush" : "panel-body"}>{children}</div>
    </section>
  );
}

/* ================================================================
   TabsBar (Polaris / Medusa integrated index tabs)
   ================================================================ */

export function TabsBar({ tabs, active, onChange, ariaLabel = "Bộ lọc trạng thái" }) {
  return (
    <div className="index-tabs" role="tablist" aria-label={ariaLabel}>
      {tabs.map(tab => {
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`index-tab ${isActive ? "is-active" : ""}`}
            onClick={() => onChange(tab.id)}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="index-tab-count num">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ================================================================
   StatTile (KPI)
   ================================================================ */

export function StatTile({ label, value, meta, icon }) {
  return (
    <div className="stat-tile">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {icon && <span className="stat-icon">{icon}</span>}
      </div>
      <div className="stat-value">{value}</div>
      {meta && <div className="stat-meta">{meta}</div>}
    </div>
  );
}

/* ================================================================
   Field (Accessible Label + Hint + Inline Error)
   ================================================================ */

export function Field({ label, htmlFor, required = false, hint, error, children }) {
  return (
    <div className="field">
      {label && (
        <label className="field-label" htmlFor={htmlFor}>
          <span>
            {label}
            {required && (
              <span className="field-req" aria-hidden="true">
                *
              </span>
            )}
          </span>
        </label>
      )}
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/* ================================================================
   Alert Banner
   ================================================================ */

export function Alert({ variant = "error", children }) {
  if (!children) return null;
  return (
    <div
      className={`alert ${variant === "info" ? "alert-info" : ""}`.trim()}
      role={variant === "error" ? "alert" : "status"}
    >
      <IconAlertCircle />
      <span>{children}</span>
    </div>
  );
}

/* ================================================================
   ProductCategoryVisual (Clean category-coded grocery emblem)
   ================================================================ */

export function getCategoryVisualConfig(categoryName = "") {
  const lower = String(categoryName).toLowerCase();
  if (lower.includes("thuc pham") || lower.includes("thực phẩm")) {
    return { Icon: IconGrain, tone: "food", short: "Thực phẩm khô" };
  }
  if (lower.includes("do uong") || lower.includes("đồ uống")) {
    return { Icon: IconBottle, tone: "drink", short: "Đồ uống" };
  }
  if (lower.includes("cham soc") || lower.includes("chăm sóc")) {
    return { Icon: IconPersonalCare, tone: "personal", short: "Chăm sóc cá nhân" };
  }
  if (lower.includes("gia dung") || lower.includes("gia dụng")) {
    return { Icon: IconHomeCare, tone: "household", short: "Gia dụng" };
  }
  return { Icon: IconProducts, tone: "default", short: categoryName || "Sản phẩm" };
}

export function ProductCategoryVisual({ product, compact = false }) {
  if (product.image_url) {
    return (
      <img
        src={product.image_url}
        alt={product.product_name}
        width={compact ? 44 : 320}
        height={compact ? 44 : 144}
        loading="lazy"
      />
    );
  }
  const { Icon, tone } = getCategoryVisualConfig(product.category_name);
  if (compact) {
    return (
      <span className={`cat-thumb cat-tone-${tone}`} aria-hidden="true">
        <Icon />
      </span>
    );
  }
  return (
    <div className={`cat-stage cat-tone-${tone}`} aria-hidden="true">
      <div className="cat-stage-icon">
        <Icon />
      </div>
      <span className="cat-stage-unit">{product.unit}</span>
    </div>
  );
}

/* ================================================================
   DeliveryStepTrack (Fleetbase Navigator inspired 4-step tracker)
   ================================================================ */

const DELIVERY_STEPS = [
  { key: "ASSIGNED", label: "Phân công" },
  { key: "PICKED_UP", label: "Đã lấy" },
  { key: "DELIVERING", label: "Đang giao" },
  { key: "DELIVERED", label: "Đã giao" }
];

export function DeliveryStepTrack({ status }) {
  const isTerminalError = status === "FAILED" || status === "RETURNED";
  const currentIdx = DELIVERY_STEPS.findIndex(s => s.key === status);
  const resolvedIdx = status === "WAITING_ASSIGNMENT" ? -1 : currentIdx;

  return (
    <div className={`step-track ${isTerminalError ? "is-error" : ""}`} aria-label={`Tiến độ giao hàng: ${status}`}>
      {DELIVERY_STEPS.map((step, idx) => {
        const done =
          !isTerminalError &&
          (resolvedIdx > idx || (status === "DELIVERED" && idx === DELIVERY_STEPS.length - 1));
        const active = !isTerminalError && !done && resolvedIdx === idx;
        return (
          <div
            key={step.key}
            className={`step-node ${done ? "is-done" : ""} ${active ? "is-active" : ""}`}
          >
            <div className="step-dot" aria-hidden="true">
              {done ? <IconCheck /> : <span>{idx + 1}</span>}
            </div>
            <span className="step-label">{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ================================================================
   EmptyState & ErrorState & Skeletons
   ================================================================ */

export function EmptyState({ title, description, action, icon }) {
  return (
    <div className="state-box">
      <div className="state-icon">{icon || <IconInbox />}</div>
      <div className="state-title">{title}</div>
      {description && <p className="state-desc">{description}</p>}
      {action && <div className="state-action">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = "Không thể tải dữ liệu", message, onRetry }) {
  return (
    <div className="state-box" role="alert">
      <div className="state-icon is-error">
        <IconAlertCircle />
      </div>
      <div className="state-title">{title}</div>
      <p className="state-desc">
        {message || "Đã xảy ra sự cố khi kết nối tới máy chủ. Vui lòng thử lại."}
      </p>
      {onRetry && (
        <div className="state-action">
          <Button variant="secondary" size="sm" onClick={onRetry}>
            <IconRefresh />
            Thử lại
          </Button>
        </div>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="skeleton-rows" aria-busy="true" aria-label="Đang tải dữ liệu…">
      {Array.from({ length: rows }).map((_, idx) => (
        <div className="skeleton-row" key={idx}>
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line" />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ count = 8 }) {
  return (
    <div className="product-grid" aria-busy="true" aria-label="Đang tải danh sách sản phẩm…">
      {Array.from({ length: count }).map((_, idx) => (
        <div className="product-card" key={idx}>
          <div className="product-media">
            <div className="skeleton" style={{ width: "100%", height: "100%", borderRadius: 0 }} />
          </div>
          <div className="product-body">
            <div className="skeleton skeleton-line" style={{ width: "42%" }} />
            <div className="skeleton skeleton-line" style={{ width: "86%" }} />
            <div className="skeleton skeleton-line" style={{ width: "60%" }} />
            <div className="skeleton" style={{ height: 34, marginTop: 12 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ================================================================
   Modal Dialog (Keyboard Escape, Backdrop Click, ARIA)
   ================================================================ */

export function Modal({ title, subtitle, onClose, size = "md", children }) {
  const titleId = useId();
  const dialogRef = useRef(null);

  useEffect(() => {
    const onKeyDown = e => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`modal-dialog ${size === "sm" ? "modal-sm" : size === "lg" ? "modal-lg" : ""}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="modal-head">
          <div>
            <h2 className="modal-title" id={titleId}>
              {title}
            </h2>
            {subtitle && <p className="panel-subtitle">{subtitle}</p>}
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Đóng hộp thoại"
          >
            <IconClose />
          </Button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/* ================================================================
   Slide-over Drawer (Right detail sheet for Orders / Customers)
   ================================================================ */

export function Drawer({ title, subtitle, onClose, children }) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = e => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="drawer-overlay"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="drawer-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="modal-head">
          <div style={{ minWidth: 0 }}>
            <h2 className="modal-title truncate" id={titleId}>
              {title}
            </h2>
            {subtitle && <p className="panel-subtitle">{subtitle}</p>}
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Đóng bảng chi tiết"
          >
            <IconClose />
          </Button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/* ================================================================
   ConfirmDialog (Safe confirmation for destructive mutations)
   ================================================================ */

export function ConfirmDialog({
  title,
  description,
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  danger = true,
  loading = false,
  onConfirm,
  onClose
}) {
  return (
    <Modal title={title} onClose={onClose} size="sm">
      <p className="text-secondary" style={{ fontSize: "var(--text-sm)", lineHeight: 1.55 }}>
        {description}
      </p>
      <div className="form-actions">
        <Button onClick={onClose} disabled={loading}>
          {cancelLabel}
        </Button>
        <Button
          variant={danger ? "danger" : "primary"}
          loading={loading}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

/* ================================================================
   Toast Notification System (replaces window.alert)
   ================================================================ */

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback(id => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const push = useCallback((message, type = "success") => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3600);
  }, []);

  const api = {
    success: msg => push(msg, "success"),
    error: msg => push(msg, "error")
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="true">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.type}`} role="status">
            <span className="toast-icon">
              {t.type === "error" ? <IconAlertCircle /> : <IconCheckCircle />}
            </span>
            <span className="toast-msg">{t.message}</span>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={() => dismiss(t.id)}
              aria-label="Đóng thông báo"
            >
              <IconClose />
            </Button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      success: () => {},
      error: () => {}
    };
  }
  return ctx;
}
