import React, { useEffect, useState } from "react";
import { getInitials, getUserRoles, ROLE_LABELS } from "../../lib/format";
import {
  IconCalendar,
  IconClose,
  IconCustomers,
  IconHeadset,
  IconLogout,
  IconMenu,
  IconOrders,
  IconPos,
  IconProducts,
  IconProfile,
  IconPromotions,
  IconReports
} from "../Icons";
import { Button } from "../ui";

export const BACKOFFICE_NAV_ITEMS = [
  { id: "dashboard", label: "Báo cáo ngày", roles: ["CS_MANAGER"], icon: IconCalendar, group: "reports" },
  { id: "orders", label: "Đơn hàng", roles: ["CS_MANAGER", "CS_AGENT"], icon: IconOrders, group: "ops" },
  { id: "products", label: "Kho & Sản phẩm", roles: ["CS_MANAGER", "CS_AGENT", "CASHIER"], icon: IconProducts, group: "ops" },
  { id: "pos", label: "Bán tại quầy", roles: ["CASHIER"], icon: IconPos, group: "ops" },
  { id: "invoices", label: "Lịch sử hóa đơn", roles: ["CASHIER"], icon: IconOrders, group: "ops" },
  { id: "promotions", label: "Khuyến mãi", roles: ["CS_MANAGER"], icon: IconPromotions, group: "growth" },
  { id: "support", label: "CSKH & Ticket", roles: ["CS_AGENT", "CS_MANAGER"], icon: IconHeadset, group: "growth" },
  { id: "customers", label: "Hội viên", roles: ["CS_AGENT", "CS_MANAGER"], icon: IconCustomers, group: "growth" },
  { id: "reports", label: "Báo cáo tháng", roles: ["CS_MANAGER"], icon: IconReports, group: "reports" },
  { id: "profile", label: "Tài khoản", roles: ["CS_AGENT", "CS_MANAGER", "CASHIER"], icon: IconProfile, group: "account" }
];

const GROUP_LABELS = {
  reports: "Báo cáo",
  ops: "Vận hành bán lẻ",
  growth: "CSKH & Khuyến mãi",
  account: "Hệ thống"
};

export function BackofficeShell({
  user,
  onLogout,
  onNav,
  active,
  fullWidth = false,
  posFullscreen = false,
  reportLayout = false,
  children
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const roles = getUserRoles(user);
  const roleText = roles.map(r => ROLE_LABELS[r] || r).join(" · ");

  const visibleItems = BACKOFFICE_NAV_ITEMS.filter(item =>
    item.roles.some(r => roles.includes(r))
  );

  const activeItem =
    visibleItems.find(x => x.id === active) ||
    BACKOFFICE_NAV_ITEMS.find(x => x.id === active);

  const grouped = ["reports", "ops", "growth", "account"]
    .map(groupKey => ({
      key: groupKey,
      label: GROUP_LABELS[groupKey],
      items: visibleItems.filter(i => i.group === groupKey)
    }))
    .filter(g => g.items.length > 0);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = e => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const handleSelect = id => {
    onNav(id);
    setDrawerOpen(false);
  };

  return (
    <div className={`app-shell ${posFullscreen ? "app-shell-pos" : ""}`.trim()}>
      {!posFullscreen && (
        <a className="skip-link" href="#main-content">
          Bỏ qua đến nội dung chính
        </a>
      )}

      {!posFullscreen && drawerOpen && (
        <div
          className="drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {!posFullscreen && (
        <aside className={`sidebar ${drawerOpen ? "is-open" : ""}`} aria-label="Điều hướng vận hành">
          <div className="sidebar-top">
            <div className="brand-lockup" translate="no">
              <span className="brand-mark" aria-hidden="true">D</span>
              <span className="brand-name">DELI</span>
              <span className="brand-env">Ops</span>
            </div>

            <Button
              variant="ghost"
              size="sm"
              iconOnly
              className="sidebar-close"
              onClick={() => setDrawerOpen(false)}
              aria-label="Đóng thanh điều hướng"
            >
              <IconClose />
            </Button>
          </div>

          <nav className="sidebar-nav">
            {grouped.map((group, idx) => (
              <div key={group.key} className={idx > 0 ? "nav-group-sep" : ""}>
                <div className="nav-group-label">{group.label}</div>
                {group.items.map(item => {
                  const Icon = item.icon;
                  const isActive = active === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`nav-item ${isActive ? "is-active" : ""}`}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => handleSelect(item.id)}
                    >
                      <Icon />
                      <span className="truncate">{item.label}</span>
                      {isActive && <span className="nav-active-dot" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="sidebar-footer">
            <button
              type="button"
              className="sidebar-user"
              onClick={() => handleSelect("profile")}
              title="Mở thông tin tài khoản"
            >
              <span className="user-avatar" aria-hidden="true">
                {getInitials(user.full_name)}
              </span>
              <span className="sidebar-user-meta">
                <span className="sidebar-user-name">{user.full_name}</span>
                <span className="sidebar-user-role">{roleText}</span>
              </span>
            </button>

            <button
              type="button"
              className="nav-item nav-logout"
              onClick={onLogout}
            >
              <IconLogout />
              <span>Đăng xuất</span>
            </button>
          </div>
        </aside>
      )}

      <div className={`main-wrap ${posFullscreen ? "main-wrap-pos" : ""} ${reportLayout ? "main-wrap-report" : ""}`.trim()}>
        {!posFullscreen && (
          <header className={`topbar ${reportLayout ? "topbar-mobile-only" : ""}`.trim()}>
            <div className="topbar-left">
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                className="menu-btn"
                onClick={() => setDrawerOpen(true)}
                aria-label="Mở menu điều hướng"
                aria-expanded={drawerOpen}
              >
                <IconMenu />
              </Button>
              <h1 className="page-title">{activeItem?.label || "DELI"}</h1>
            </div>

            <div className="topbar-right">
              <span className="topbar-role-pill">{roleText}</span>
            </div>
          </header>
        )}

        <main
          id="main-content"
          className={
            posFullscreen
              ? "main-content-pos"
              : reportLayout
              ? "main-content-report"
              : `main-content ${fullWidth ? "main-content-wide" : ""}`.trim()
          }
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
