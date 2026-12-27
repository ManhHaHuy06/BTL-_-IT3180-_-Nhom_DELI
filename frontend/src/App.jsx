import { PageMemory } from "./lib/PageMemory";
import { InvoiceHistoryPage } from "./pages/InvoiceHistoryPage";
import React, { useCallback, useEffect, useState } from "react";
import { api, get } from "./lib/api";
import { getUserRoles } from "./lib/format";
import { StorefrontShell } from "./components/shells/StorefrontShell";
import { BackofficeShell, BACKOFFICE_NAV_ITEMS } from "./components/shells/BackofficeShell";
import { MobileOpsShell } from "./components/shells/MobileOpsShell";
import { Panel, TableSkeleton, ToastProvider } from "./components/ui";
import { AuthPage } from "./pages/AuthPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ProductsPage } from "./pages/ProductsPage";
import { CartPage } from "./pages/CartPage";
import { OrdersPage } from "./pages/OrdersPage";
import { SupportPage } from "./pages/SupportPage";
import { CustomersPage } from "./pages/CustomersPage";
import { PromotionsPage } from "./pages/PromotionsPage";
import { DeliveryPage } from "./pages/DeliveryPage";
import { PosPage } from "./pages/PosPage";
import { ProfilePage } from "./pages/ProfilePage";

const ALL_ROUTE_META = [
  { id: "dashboard", label: "Báo cáo ngày", roles: ["CS_MANAGER"] },
  { id: "products", label: "Sản phẩm", roles: ["CUSTOMER", "CS_MANAGER", "CS_AGENT", "CASHIER"] },
  { id: "cart", label: "Giỏ hàng", roles: ["CUSTOMER"] },
  { id: "orders", label: "Đơn hàng", roles: ["CUSTOMER", "CS_MANAGER", "CS_AGENT"] },
  { id: "support", label: "CSKH & Hỗ trợ", roles: ["CUSTOMER", "CS_AGENT", "CS_MANAGER"] },
  { id: "customers", label: "Hội viên", roles: ["CUSTOMER", "CS_AGENT", "CS_MANAGER"] },
  { id: "promotions", label: "Khuyến mãi", roles: ["CUSTOMER", "CS_MANAGER"] },
  { id: "delivery", label: "Giao nhận", roles: ["DELIVERY_STAFF"] },
  { id: "pos", label: "Bán tại quầy", roles: ["CASHIER"] },
  { id: "invoices", label: "Lịch sử hóa đơn", roles: ["CASHIER"] },
  { id: "reports", label: "Báo cáo tháng", roles: ["CS_MANAGER"] },
  { id: "profile", label: "Tài khoản", roles: ["CUSTOMER", "CS_AGENT", "CS_MANAGER", "DELIVERY_STAFF", "CASHIER"] }
];

function getDefaultRoute(roles) {
  if (roles.includes("CS_MANAGER")) return "dashboard";
  if (roles.includes("CUSTOMER")) return "products";
  if (roles.includes("DELIVERY_STAFF")) return "delivery";
  if (roles.includes("CASHIER")) return "pos";
  return "support";
}

function getShellFamily(roles) {
  if (roles.includes("CS_MANAGER") || roles.includes("CS_AGENT") || roles.includes("CASHIER")) {
    return "backoffice";
  }
  if (roles.includes("DELIVERY_STAFF")) {
    return "mobile-ops";
  }
  return "storefront";
}

function getHashRoute() {
  return window.location.hash.replace(/^#\/?/, "").trim();
}

function useAuth() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(() => !localStorage.getItem("cskh_token"));

  useEffect(() => {
    const token = localStorage.getItem("cskh_token");
    if (!token) {
      setReady(true);
      return;
    }

    api("/auth/me")
      .then(u => setUser(u))
      .catch(() => localStorage.removeItem("cskh_token"))
      .finally(() => setReady(true));
  }, []);

  return { user, setUser, ready };
}

function AppShell() {
  const { user, setUser, ready } = useAuth();
  const [active, setActive] = useState("");
  const [supportTarget, setSupportTarget] = useState(null);

  const showSupportTicket = (ticketId, draft = "") => {
    setSupportTarget({ ticketId, draft });
    setActive("support");
  };

  useEffect(() => {
    if (active !== "support") setSupportTarget(null);
  }, [active]);

  const [storeSearch, setStoreSearch] = useState("");
  const [cartSnapshot, setCartSnapshot] = useState({ items: [], total: 0 });

  const roles = getUserRoles(user);
  const isCustomerOnly = user && getShellFamily(roles) === "storefront";

  const refreshCart = useCallback(async () => {
    if (!isCustomerOnly) return;
    try {
      const data = await get("/cart");
      setCartSnapshot({
        items: Array.isArray(data?.items) ? data.items : [],
        total: Number(data?.total || 0)
      });
    } catch {
      // ignore background cart sync errors
    }
  }, [isCustomerOnly]);

  useEffect(() => {
    if (isCustomerOnly) {
      refreshCart();
    } else {
      setCartSnapshot({ items: [], total: 0 });
    }
  }, [isCustomerOnly, refreshCart]);

  useEffect(() => {
    if (!user) {
      setActive("");
      document.title = "Đăng nhập — DELI";
      return;
    }

    const userRoles = getUserRoles(user);
    const allowedIds = ALL_ROUTE_META.filter(item =>
      item.roles.some(r => userRoles.includes(r))
    ).map(item => item.id);

    const hashRoute = getHashRoute();
    const initial =
      active && allowedIds.includes(active)
        ? active
        : allowedIds.includes(hashRoute)
        ? hashRoute
        : getDefaultRoute(userRoles);

    if (initial !== active) {
      setActive(initial);
    }
  }, [user, active]);

  useEffect(() => {
    if (!user || !active) return;
    const shell = getShellFamily(getUserRoles(user));
    const item =
      shell === "backoffice"
        ? BACKOFFICE_NAV_ITEMS.find(x => x.id === active) ||
          ALL_ROUTE_META.find(x => x.id === active)
        : ALL_ROUTE_META.find(x => x.id === active);
    const label =
      shell === "storefront" && active === "products"
        ? "Siêu thị"
        : item?.label;
    document.title = label ? `${label} — DELI` : "DELI — Quản lý bán hàng & CSKH";
    if (getHashRoute() !== active) {
      window.history.replaceState(null, "", `#${active}`);
    }
  }, [user, active]);

  useEffect(() => {
    if (!user) return;
    const onHashChange = () => {
      const userRoles = getUserRoles(user);
      const next = getHashRoute();
      const item = ALL_ROUTE_META.find(x => x.id === next);
      if (item && item.roles.some(r => userRoles.includes(r))) {
        setActive(next);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [user]);

  const handleLogout = () => {
    localStorage.removeItem("cskh_token");
    window.history.replaceState(null, "", window.location.pathname);
    setActive("");
    setStoreSearch("");
    setSupportTarget(null);
    setUser(null);
  };

  if (!ready) {
    return (
      <div className="auth-shell">
        <div className="auth-panel" style={{ textAlign: "center" }}>
          <div className="brand-lockup" style={{ justifyContent: "center", marginBottom: 16 }} translate="no">
            <span className="brand-mark" aria-hidden="true">D</span>
            <span className="brand-name">DELI</span>
          </div>
          <p className="text-secondary" style={{ fontSize: "var(--text-sm)" }}>
            Đang khôi phục phiên làm việc…
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage onLogin={account => {
      if (getUserRoles(account).includes("DELIVERY_STAFF")) setActive("delivery");
      setUser(account);
    }} />;
  }

  const cartCount = cartSnapshot.items.reduce(
    (sum, item) => sum + Number(item.quantity || 0),
    0
  );

  const shellFamily = getShellFamily(roles);

  const pages = {
    dashboard: <DashboardPage key="day" mode="day" user={user} onNavigate={setActive} />,
    products: (
      <ProductsPage
        user={user}
        externalQuery={isCustomerOnly ? storeSearch : undefined}
        cartItems={cartSnapshot.items}
        onCartChange={refreshCart}
        onNavigate={isCustomerOnly ? setActive : undefined}
      />
    ),
    cart: <CartPage onNavigate={setActive} onCartChange={refreshCart} />,
    orders: <OrdersPage user={user} onOpenTicket={showSupportTicket} />,
    support: <SupportPage user={user} initialTicketId={supportTarget?.ticketId} initialDraft={supportTarget?.draft} />,
    customers: <CustomersPage user={user} />,
    promotions: <PromotionsPage user={user} />,
    delivery: <DeliveryPage />,
    invoices: <InvoiceHistoryPage />,
    pos: <PosPage user={user} onNav={setActive} onLogout={handleLogout} />,
    reports: <DashboardPage key="month" mode="month" user={user} onNavigate={setActive} />,
    profile: <ProfilePage user={user} setUser={setUser} />
  };

  const page = <PageMemory key={user.user_id} route={active}>{pages[active] || (
    <Panel flush>
      <TableSkeleton rows={4} />
    </Panel>
  )}</PageMemory>;

  if (shellFamily === "storefront") {
    return (
      <StorefrontShell
        user={user}
        active={active}
        onNav={setActive}
        onLogout={handleLogout}
        cartCount={cartCount}
        globalSearch={storeSearch}
        onGlobalSearch={setStoreSearch}
      >
        {page}
      </StorefrontShell>
    );
  }

  if (shellFamily === "mobile-ops") {
    return (
      <MobileOpsShell
        user={user}
        active={active}
        onNav={setActive}
        onLogout={handleLogout}
      >
        {page}
      </MobileOpsShell>
    );
  }

  return (
    <BackofficeShell
      user={user}
      onLogout={handleLogout}
      onNav={setActive}
      active={active}
      fullWidth={active === "support"}
      posFullscreen={active === "pos"}
      reportLayout={active === "dashboard" || active === "reports"}
    >
      {page}
    </BackofficeShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
