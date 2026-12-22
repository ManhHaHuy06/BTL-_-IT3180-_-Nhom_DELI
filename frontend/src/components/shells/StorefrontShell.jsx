import React, { useState } from "react";
import { getInitials } from "../../lib/format";
import {
  IconCart,
  IconCustomers,
  IconLogout,
  IconOrders,
  IconProfile,
  IconPromotions,
  IconSearch,
  IconStore,
  IconSupport
} from "../Icons";
import { Button } from "../ui";

const STORE_NAV = [
  { id: "products", label: "Siêu thị", icon: IconStore },
  { id: "promotions", label: "Ưu đãi", icon: IconPromotions },
  { id: "orders", label: "Đơn hàng", icon: IconOrders },
  { id: "customers", label: "Hội viên", icon: IconCustomers },
  { id: "support", label: "Hỗ trợ", icon: IconSupport }
];

const MOBILE_TABS = [
  { id: "products", label: "Siêu thị", icon: IconStore },
  { id: "cart", label: "Giỏ hàng", icon: IconCart },
  { id: "orders", label: "Đơn hàng", icon: IconOrders },
  { id: "customers", label: "Hội viên", icon: IconCustomers },
  { id: "support", label: "Hỗ trợ", icon: IconSupport },
  { id: "profile", label: "Tài khoản", icon: IconProfile }
];

export function StorefrontShell({
  user,
  active,
  onNav,
  onLogout,
  cartCount = 0,
  globalSearch = "",
  onGlobalSearch,
  children
}) {
  const [searchDraft, setSearchDraft] = useState(globalSearch);

  const handleSearchSubmit = e => {
    e.preventDefault();
    if (onGlobalSearch) onGlobalSearch(searchDraft.trim());
    if (active !== "products") onNav("products");
  };

  return (
    <div className="sf-shell">
      <a className="skip-link" href="#main-content">
        Bỏ qua đến nội dung chính
      </a>

      <header className="sf-header">
        <div className="sf-header-inner">
          <button
            type="button"
            className="sf-brand-btn"
            onClick={() => onNav("products")}
            aria-label="DELI Siêu thị — Trang chủ"
          >
            <span className="brand-mark" aria-hidden="true" translate="no">
              D
            </span>
            <span className="sf-brand-text" translate="no">
              <span className="brand-name">DELI</span>
              <span className="sf-brand-sub">Siêu thị trực tuyến</span>
            </span>
          </button>

          <form className="sf-search" onSubmit={handleSearchSubmit} role="search">
            <div className="input-with-icon">
              <IconSearch className="input-lead-icon" />
              <label htmlFor="sf-global-search" className="sr-only">
                Tìm kiếm sản phẩm siêu thị DELI
              </label>
              <input
                id="sf-global-search"
                type="search"
                className="control sf-search-input"
                placeholder="Tìm gạo, đồ uống, gia dụng, mã SKU…"
                value={searchDraft}
                onChange={e => {
                  setSearchDraft(e.target.value);
                  if (e.target.value === "" && onGlobalSearch) {
                    onGlobalSearch("");
                  }
                }}
              />
            </div>
            <Button type="submit" variant="primary" size="sm" className="sf-search-btn">
              Tìm
            </Button>
          </form>

          <div className="sf-header-actions">
            <button
              type="button"
              className={`sf-cart-btn ${active === "cart" ? "is-active" : ""}`}
              onClick={() => onNav("cart")}
              aria-label={`Giỏ hàng (${cartCount} sản phẩm)`}
            >
              <IconCart />
              <span className="sf-cart-label">Giỏ hàng</span>
              <span className="sf-cart-badge num">{cartCount}</span>
            </button>

            <button
              type="button"
              className={`sf-user-btn ${active === "profile" ? "is-active" : ""}`}
              onClick={() => onNav("profile")}
              title="Tài khoản cá nhân"
            >
              <span className="user-avatar sf-avatar" aria-hidden="true">
                {getInitials(user.full_name)}
              </span>
              <span className="sf-user-name">{user.full_name}</span>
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

        <nav className="sf-subnav" aria-label="Điều hướng cửa hàng">
          <div className="sf-subnav-inner">
            {STORE_NAV.map(item => {
              const Icon = item.icon;
              const isActive = active === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`sf-nav-link ${isActive ? "is-active" : ""}`}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => onNav(item.id)}
                >
                  <Icon />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              className={`sf-nav-link ${active === "profile" ? "is-active" : ""}`}
              aria-current={active === "profile" ? "page" : undefined}
              onClick={() => onNav("profile")}
            >
              <IconProfile />
              <span>Tài khoản</span>
            </button>
          </div>
        </nav>
      </header>

      <main id="main-content" className="sf-main" tabIndex={-1}>
        {children}
      </main>

      <nav className="mobile-bottom-nav sf-mobile-nav" aria-label="Điều hướng nhanh di động">
        {MOBILE_TABS.map(tab => {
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
              <span className="mobile-tab-icon-wrap">
                <Icon />
                {tab.id === "cart" && cartCount > 0 && (
                  <span className="mobile-tab-badge num">{cartCount}</span>
                )}
              </span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
