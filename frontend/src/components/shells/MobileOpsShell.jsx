import React from "react";
import { getInitials } from "../../lib/format";
import { IconDelivery, IconLogout, IconProfile } from "../Icons";
import { Button } from "../ui";

const SHIPPER_TABS = [
  { id: "delivery", label: "Đơn giao", icon: IconDelivery },
  { id: "profile", label: "Tài khoản", icon: IconProfile }
];

export function MobileOpsShell({ user, active, onNav, onLogout, children }) {
  return (
    <div className="mob-ops-shell">
      <a className="skip-link" href="#main-content">
        Bỏ qua đến nội dung chính
      </a>

      <header className="mob-ops-header">
        <div className="mob-ops-header-inner">
          <div className="brand-lockup" translate="no">
            <span className="brand-mark" aria-hidden="true">D</span>
            <div className="mob-ops-brand-meta">
              <span className="brand-name">DELI Giao nhận</span>
              <span className="mob-ops-driver">{user.full_name}</span>
            </div>
          </div>

          <div className="mob-ops-header-actions">
            <button
              type="button"
              className="mob-ops-avatar-btn"
              onClick={() => onNav("profile")}
              aria-label="Thông tin tài khoản tài xế"
            >
              <span className="user-avatar" aria-hidden="true">
                {getInitials(user.full_name)}
              </span>
            </button>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={onLogout}
              aria-label="Đăng xuất"
              title="Đăng xuất"
            >
              <IconLogout />
            </Button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mob-ops-main" tabIndex={-1}>
        {children}
      </main>

      <nav className="mobile-bottom-nav mob-ops-bottom-nav" aria-label="Điều hướng tài xế">
        {SHIPPER_TABS.map(tab => {
          const Icon = tab.icon;
          const isActive = active === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`mobile-tab ${isActive ? "is-active" : ""}`}
              aria-current={isActive ? "page" : undefined}
              onClick={() => onNav(tab.id)}
            >
              <Icon />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
