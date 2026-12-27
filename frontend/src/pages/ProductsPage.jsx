import { usePageState } from "../lib/PageMemory";
import { PromotionDetails } from "../components/PromotionDetails";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { del, get, post, put } from "../lib/api";
import { formatNumber, getUserRoles, money } from "../lib/format";
import { getProductImageCandidates } from "../lib/productImages";
import {
  IconCart,
  IconEdit,
  IconMinus,
  IconPlus,
  IconPromotions,
  IconSearch
} from "../components/Icons";
import {
  Alert,
  Badge,
  Button,
  CardGridSkeleton,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  Panel,
  ProductCategoryVisual,
  TableSkeleton,
  TabsBar,
  getCategoryVisualConfig,
  useToast
} from "../components/ui";

export function ProductsPage({
  user,
  externalQuery,
  cartItems = [],
  onCartChange,
  onNavigate
}) {
  const roles = getUserRoles(user);
  const isStaff =
    roles.includes("CS_MANAGER") ||
    roles.includes("CS_AGENT") ||
    roles.includes("CASHIER");
  const isManager = roles.includes("CS_MANAGER");

  if (isStaff) {
    return <AdminProductsInventory isManager={isManager} />;
  }

  return (
    <CustomerStorefrontCatalog
      externalQuery={externalQuery}
      cartItems={cartItems}
      onCartChange={onCartChange}
      onNavigate={onNavigate}
    />
  );
}

/* ================================================================
   1. Client Supermarket Storefront Catalog (Bách Hóa Xanh / Medusa)
   ================================================================ */

function StorefrontProductMedia({ product }) {
  const candidates = useMemo(
    () => getProductImageCandidates(product),
    [product.image_url, product.sku, product.product_name]
  );
  const [candidateIdx, setCandidateIdx] = useState(0);

  useEffect(() => {
    setCandidateIdx(0);
  }, [product.product_id, product.image_url, product.sku, product.product_name]);

  const { tone } = getCategoryVisualConfig(product.category_name);
  const src = candidates[candidateIdx];

  if (!src) {
    return <ProductCategoryVisual product={{ ...product, image_url: "" }} />;
  }

  return (
    <div className={`sf-product-stage cat-tone-${tone}`}>
      <img
        src={src}
        alt={product.product_name}
        className="sf-product-img"
        loading="lazy"
        decoding="async"
        onError={() => setCandidateIdx(idx => idx + 1)}
      />
      {product.unit && <span className="sf-unit-badge">{product.unit}</span>}
    </div>
  );
}

function BannerGroceryIllustration() {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    return (
      <img
        src="/images/banner-grocery-bag.png"
        alt=""
        className="sf-promo-banner-img"
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
      />
    );
  }

  return (
    <svg
      className="sf-promo-banner-svg"
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="64" y="18" width="18" height="36" rx="4" fill="#38BDF8" />
      <rect x="68" y="12" width="10" height="8" rx="2" fill="#E0F2FE" />
      <ellipse cx="42" cy="40" rx="14" ry="18" transform="rotate(-18 42 40)" fill="#F59E0B" />
      <circle cx="54" cy="48" r="11" fill="#22C55E" />
      <circle cx="76" cy="50" r="10" fill="#EF4444" />
      <path d="M24 52h72l-6 54a6 6 0 0 1-6 5H36a6 6 0 0 1-6-5l-6-54Z" fill="#D4A373" />
      <path d="M24 52h72l-2 10H26l-2-10Z" fill="#C48F5C" />
      <path
        d="M46 64c0 12 6 20 14 20s14-8 14-20"
        stroke="#8B5E34"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CustomerStorefrontCatalog({
  externalQuery = "",
  cartItems = [],
  onCartChange,
  onNavigate
}) {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [promos, setPromos] = useState([]);
  const [selectedCat, setSelectedCat] = usePageState("ProductsPage.selectedCat", "");
  const [sortBy, setSortBy] = usePageState("ProductsPage.sortBy", "name");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyProductId, setBusyProductId] = useState(null);
  const toast = useToast();

  const loadProducts = useCallback(async (searchText, catId) => {
    try {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({
        q: searchText || "",
        status: "ALL"
      });
      if (catId) params.set("category_id", catId);
      const data = await get(`/products?${params.toString()}`);
      setItems(data.items || []);
    } catch (err) {
      setError(err.message || "Không thể tải danh sách sản phẩm.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts(externalQuery, selectedCat);
  }, [externalQuery, selectedCat, loadProducts]);

  useEffect(() => {
    get("/products/categories")
      .then(data => setCategories(Array.isArray(data) ? data : []))
      .catch(() => {});
    get("/promotions/available")
      .then(data =>
        setPromos(
          Array.isArray(data) ? data : []
        )
      )
      .catch(() => {});
  }, []);

  const cartByProductId = useMemo(() => {
    const map = new Map();
    for (const ci of cartItems) {
      map.set(Number(ci.product_id), ci);
    }
    return map;
  }, [cartItems]);

  const sortedItems = useMemo(() => {
    const copy = [...items];
    if (sortBy === "price_asc") {
      copy.sort((a, b) => Number(a.sale_price) - Number(b.sale_price));
    } else if (sortBy === "price_desc") {
      copy.sort((a, b) => Number(b.sale_price) - Number(a.sale_price));
    } else if (sortBy === "stock") {
      copy.sort((a, b) => Number(b.stock_quantity) - Number(a.stock_quantity));
    } else {
      copy.sort((a, b) => String(a.product_name).localeCompare(String(b.product_name)));
    }
    return copy;
  }, [items, sortBy]);

  const handleAdd = async product => {
    try {
      setBusyProductId(product.product_id);
      await post("/cart/items", {
        product_id: product.product_id,
        quantity: 1
      });
      if (onCartChange) await onCartChange();
      toast.success(`Đã thêm “${product.product_name}” vào giỏ hàng.`);
    } catch (err) {
      toast.error(err.message || "Không thể thêm sản phẩm vào giỏ.");
    } finally {
      setBusyProductId(null);
    }
  };

  const handleStep = async (product, cartItem, delta) => {
    const nextQty = Number(cartItem.quantity) + delta;
    try {
      setBusyProductId(product.product_id);
      if (nextQty <= 0) {
        await del(`/cart/items/${cartItem.cart_item_id}`);
      } else {
        await put(`/cart/items/${cartItem.cart_item_id}`, {
          quantity: Math.min(Number(product.stock_quantity || 999), nextQty)
        });
      }
      if (onCartChange) await onCartChange();
    } catch (err) {
      toast.error(err.message || "Không thể cập nhật giỏ hàng.");
    } finally {
      setBusyProductId(null);
    }
  };

  const [selectedPromo, setSelectedPromo] = useState(null);

  const marqueeGroup = useMemo(() => {
    if (promos.length === 0) return [];
    const repeat = Math.max(2, Math.ceil(6 / promos.length));
    const list = [];
    for (let r = 0; r < repeat; r += 1) {
      for (const p of promos) {
        list.push({
          promo: p,
          key: `${r}-${p.promotion_id || p.promotion_code}`
        });
      }
    }
    return list;
  }, [promos]);

  const marqueeDuration = Math.max(24, marqueeGroup.length * 4.5);

  const activeCategoryName =
    categories.find(c => String(c.category_id) === selectedCat)?.category_name ||
    "Tất cả sản phẩm";

  const handlePromoBannerClick = () => {
    if (onNavigate) {
      onNavigate("promotions");
    } else {
      window.location.hash = "#promotions";
    }
  };

  return (
    <>
      {selectedPromo && <PromotionDetails promo={selectedPromo} onClose={() => setSelectedPromo(null)} />}
      {promos.length > 0 && (
        <div className="sf-promo-strip" aria-label="Mã khuyến mãi đang áp dụng">
          <span className="sf-promo-label">
            <IconPromotions />
            Ưu đãi hiện có:
          </span>
          <div className="sf-promo-marquee">
            <div
              className="sf-promo-track"
              style={{ "--sf-marquee-duration": `${marqueeDuration}s` }}
            >
              {[0, 1].map(copyIdx => (
                <div
                  key={copyIdx}
                  className="sf-promo-group"
                  aria-hidden={copyIdx === 1 ? "true" : undefined}
                >
                  {marqueeGroup.map(({ promo: p, key }, idx) => {
                    const isPrimaryFocus = copyIdx === 0 && idx < promos.length;
                    return (
                      <button
                        key={`${copyIdx}-${key}`}
                        type="button"
                        className="sf-promo-chip"
                        tabIndex={isPrimaryFocus ? 0 : -1}
                        onClick={() => setSelectedPromo(p)}
                        aria-haspopup="dialog"
                        title="Xem chi tiết ưu đãi"
                      >
                        <strong className="mono">{p.promotion_code}</strong>
                        <span>— {p.promotion_name}</span>
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path
                            d="m6 3 5 5-5 5"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {categories.length > 0 && (
        <div
          className="filter-chips sf-cat-mobile-chips"
          role="group"
          aria-label="Chọn danh mục sản phẩm"
        >
          <button
            type="button"
            className={`chip ${selectedCat === "" ? "is-active" : ""}`}
            aria-pressed={selectedCat === ""}
            onClick={() => setSelectedCat("")}
          >
            Tất cả
          </button>
          {categories.map(cat => {
            const id = String(cat.category_id);
            return (
              <button
                key={cat.category_id}
                type="button"
                className={`chip ${selectedCat === id ? "is-active" : ""}`}
                aria-pressed={selectedCat === id}
                onClick={() => setSelectedCat(id)}
              >
                {cat.category_name}
              </button>
            );
          })}
        </div>
      )}

      <div className="sf-catalog-layout">
        <div className="sf-sidebar-col">
          <aside className="sf-cat-rail" aria-label="Danh mục siêu thị">
            <div className="sf-cat-rail-title">Danh mục ngành hàng</div>
            <button
              type="button"
              className={`sf-cat-btn ${selectedCat === "" ? "is-active" : ""}`}
              aria-pressed={selectedCat === ""}
              onClick={() => setSelectedCat("")}
            >
              <span>Tất cả sản phẩm</span>
            </button>
            {categories.map(cat => {
              const id = String(cat.category_id);
              return (
                <button
                  key={cat.category_id}
                  type="button"
                  className={`sf-cat-btn ${selectedCat === id ? "is-active" : ""}`}
                  aria-pressed={selectedCat === id}
                  onClick={() => setSelectedCat(id)}
                >
                  <span className="truncate">{cat.category_name}</span>
                </button>
              );
            })}
          </aside>

          <section className="sf-promo-banner" aria-label="Khuyến mãi Siêu sale cuối tuần">
            <span className="sf-promo-banner-badge">SIÊU SALE CUỐI TUẦN</span>
            <h2 className="sf-promo-banner-title">
              GIẢM ĐẾN <span className="sf-promo-banner-accent">30%</span>
            </h2>
            <p className="sf-promo-banner-desc">
              Thực phẩm khô &amp; Đồ uống · Giao nhanh 2H
            </p>
            <div className="sf-promo-banner-art" aria-hidden="true">
              <BannerGroceryIllustration />
            </div>
            <button
              type="button"
              className="sf-promo-banner-cta"
              onClick={handlePromoBannerClick}
            >
              <span>Mua ngay</span>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="m6 3 5 5-5 5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </section>
        </div>

        <div style={{ minWidth: 0 }}>
          <div className="sf-catalog-head">
            <div>
              <h1 className="sf-catalog-heading">
                {externalQuery ? `Kết quả cho “${externalQuery}”` : activeCategoryName}
              </h1>
              <span className="text-muted num" style={{ fontSize: "var(--text-xs)" }}>
                {!loading && !error ? `${formatNumber(sortedItems.length)} mặt hàng` : ""}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
              <label htmlFor="sf-sort" className="text-muted" style={{ fontSize: "var(--text-xs)" }}>
                Sắp xếp:
              </label>
              <select
                id="sf-sort"
                className="control index-select"
                value={sortBy}
                onChange={e => setSortBy(e.target.value)}
              >
                <option value="name">Tên A – Z</option>
                <option value="price_asc">Giá thấp đến cao</option>
                <option value="price_desc">Giá cao đến thấp</option>
                <option value="stock">Còn hàng nhiều nhất</option>
              </select>
            </div>
          </div>

          {loading ? (
            <CardGridSkeleton count={8} />
          ) : error ? (
            <Panel>
              <ErrorState
                message={error}
                onRetry={() => loadProducts(externalQuery, selectedCat)}
              />
            </Panel>
          ) : sortedItems.length === 0 ? (
            <Panel>
              <EmptyState
                title="Không tìm thấy sản phẩm phù hợp"
                description="Thử tìm từ khóa khác hoặc chuyển về danh mục Tất cả sản phẩm."
                action={
                  selectedCat && (
                    <Button size="sm" onClick={() => setSelectedCat("")}>
                      Xem tất cả sản phẩm
                    </Button>
                  )
                }
              />
            </Panel>
          ) : (
            <div className="product-grid">
              {sortedItems.map(p => {
                const inStock = Number(p.stock_quantity) > 0;
                const cartItem = cartByProductId.get(Number(p.product_id));
                const isBusy = busyProductId === p.product_id;
                return (
                  <article className="product-card" key={p.product_id}>
                    <div className="product-media">
                      <StorefrontProductMedia product={p} />
                    </div>

                    <div className="product-body">
                      <div className="product-category">{p.category_name}</div>
                      <h2 className="product-name" title={p.product_name}>
                        {p.product_name}
                      </h2>
                      <div className="product-meta">
                        <span className="mono">{p.sku}</span> · {p.unit}
                      </div>

                      <div className="product-price-row">
                        <span className="product-price">{money(p.sale_price)}</span>
                        <Badge tone={inStock ? "success" : "danger"} dot>
                          {inStock ? `Còn ${formatNumber(p.stock_quantity)}` : "Hết hàng"}
                        </Badge>
                      </div>

                      <div className="product-actions">
                        {cartItem ? (
                          <div
                            className="qty-stepper card-stepper"
                            aria-label={`Số lượng ${p.product_name} trong giỏ`}
                          >
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Giảm ${p.product_name}`}
                              onClick={() => handleStep(p, cartItem, -1)}
                            >
                              <IconMinus />
                            </button>
                            <span className="card-stepper-val">
                              {isBusy ? "…" : `${cartItem.quantity} trong giỏ`}
                            </span>
                            <button
                              type="button"
                              disabled={isBusy || cartItem.quantity >= p.stock_quantity}
                              aria-label={`Tăng ${p.product_name}`}
                              onClick={() => handleStep(p, cartItem, 1)}
                            >
                              <IconPlus />
                            </button>
                          </div>
                        ) : (
                          <Button
                            variant={inStock ? "primary" : "secondary"}
                            fullWidth
                            disabled={!inStock}
                            loading={isBusy}
                            onClick={() => handleAdd(p)}
                          >
                            <IconCart />
                            {isBusy
                              ? "Đang thêm…"
                              : inStock
                              ? "Thêm vào giỏ"
                              : "Tạm hết hàng"}
                          </Button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ================================================================
   2. Backoffice Operational Inventory Table (Medusa / Polaris)
   ================================================================ */

function AdminProductsInventory({ isManager }) {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [query, setQuery] = usePageState("ProductsPage.query", "");
  const [selectedCat, setSelectedCat] = usePageState("ProductsPage.selectedCat", "");
  const [stockTab, setStockTab] = usePageState("ProductsPage.stockTab", "ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // null | "create" | product object
  const toast = useToast();

  const searchTimer = useRef(null);
  const requestId = useRef(0);
  const load = useCallback(async () => {
    clearTimeout(searchTimer.current);
    const id = ++requestId.current;
    try {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({ q: query.trim(), status: "ALL", limit: "100" });
      if (selectedCat) params.set("category_id", selectedCat);
      const data = await get(`/products?${params.toString()}`);
      if (id === requestId.current) setItems(data.items || []);
    } catch (err) {
      if (id === requestId.current) setError(err.message || "Không thể tải danh sách kho sản phẩm.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [query, selectedCat]);

  useEffect(() => {
    searchTimer.current = setTimeout(load, query.trim() ? 200 : 0);
    return () => {
      clearTimeout(searchTimer.current);
      requestId.current++;
    };
  }, [load, query]);

  useEffect(() => {
    get("/products/categories")
      .then(data => setCategories(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const counts = useMemo(() => {
    const inStock = items.filter(p => Number(p.stock_quantity) > 0 && p.status === "ACTIVE").length;
    const out = items.filter(p => Number(p.stock_quantity) <= 0 || p.status === "OUT_OF_STOCK").length;
    const inactive = items.filter(p => p.status === "INACTIVE").length;
    return { all: items.length, inStock, out, inactive };
  }, [items]);

  const visibleItems = useMemo(() => {
    if (stockTab === "IN_STOCK") {
      return items.filter(p => Number(p.stock_quantity) > 0 && p.status === "ACTIVE");
    }
    if (stockTab === "OUT") {
      return items.filter(p => Number(p.stock_quantity) <= 0 || p.status === "OUT_OF_STOCK");
    }
    if (stockTab === "INACTIVE") {
      return items.filter(p => p.status === "INACTIVE");
    }
    return items;
  }, [items, stockTab]);

  const tabs = [
    { id: "ALL", label: "Tất cả", count: counts.all },
    { id: "IN_STOCK", label: "Đang bán", count: counts.inStock },
    { id: "OUT", label: "Hết hàng", count: counts.out },
    { id: "INACTIVE", label: "Ngừng kinh doanh", count: counts.inactive }
  ];

  const handleSearchSubmit = e => {
    e.preventDefault();
    load();
  };

  return (
    <>
      <Panel
        title="Danh mục kho & sản phẩm"
        subtitle={`${formatNumber(visibleItems.length)} mặt hàng hiển thị`}
        action={
          isManager && (
            <Button variant="primary" size="sm" onClick={() => setEditing("create")}>
              <IconPlus />
              Thêm sản phẩm
            </Button>
          )
        }
        flush
      >
        <div className="index-toolbar">
          <TabsBar
            tabs={tabs}
            active={stockTab}
            onChange={setStockTab}
            ariaLabel="Lọc theo tình trạng kho"
          />

          <div className="index-filters-row">
            <form className="index-filters-left" onSubmit={handleSearchSubmit} role="search">
              <div className="input-with-icon index-search">
                <IconSearch className="input-lead-icon" />
                <label htmlFor="admin-prod-search" className="sr-only">
                  Tìm theo tên, SKU hoặc mã vạch
                </label>
                <input
                  id="admin-prod-search"
                  type="search"
                  className="control"
                  style={{ minHeight: 36 }}
                  placeholder="Tìm tên sản phẩm, SKU, mã vạch…"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
              </div>

              <label htmlFor="admin-cat-filter" className="sr-only">
                Lọc danh mục
              </label>
              <select
                id="admin-cat-filter"
                className="control index-select"
                value={selectedCat}
                onChange={e => setSelectedCat(e.target.value)}
              >
                <option value="">Tất cả danh mục</option>
                {categories.map(c => (
                  <option key={c.category_id} value={c.category_id}>
                    {c.category_name}
                  </option>
                ))}
              </select>

              {(query || selectedCat) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setSelectedCat("");

                  }}
                >
                  Xóa lọc
                </Button>
              )}
            </form>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <TableSkeleton rows={6} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => load()} />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            title="Không có sản phẩm nào phù hợp"
            description="Thử thay đổi bộ lọc tồn kho, danh mục hoặc từ khóa tìm kiếm."
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Mã SKU / Barcode</th>
                  <th>Danh mục</th>
                  <th>Đơn vị</th>
                  <th className="col-num">Giá bán</th>
                  <th className="col-num">Tồn kho</th>
                  <th>Trạng thái</th>
                  {isManager && <th className="col-actions">Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {visibleItems.map(p => {
                  const qty = Number(p.stock_quantity || 0);
                  const tone =
                    p.status === "INACTIVE"
                      ? "neutral"
                      : qty <= 0 || p.status === "OUT_OF_STOCK"
                      ? "danger"
                      : qty < 20
                      ? "warning"
                      : "success";
                  const statusLabel =
                    p.status === "INACTIVE"
                      ? "Ngừng bán"
                      : qty <= 0 || p.status === "OUT_OF_STOCK"
                      ? "Hết hàng"
                      : "Đang bán";
                  return (
                    <tr key={p.product_id}>
                      <td>
                        <div className="product-cell-wrap">
                          <ProductCategoryVisual product={p} compact />
                          <div style={{ minWidth: 0 }}>
                            <span className="cell-primary">{p.product_name}</span>
                            {p.description && (
                              <span className="cell-sub truncate" style={{ maxWidth: 260 }}>
                                {p.description}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="mono cell-primary">{p.sku}</span>
                        {p.barcode && <span className="cell-sub mono">{p.barcode}</span>}
                      </td>
                      <td>{p.category_name}</td>
                      <td>{p.unit}</td>
                      <td className="col-num cell-primary">{money(p.sale_price)}</td>
                      <td className="col-num">{formatNumber(qty)}</td>
                      <td>
                        <Badge tone={tone} dot>
                          {statusLabel}
                        </Badge>
                      </td>
                      {isManager && (
                        <td className="col-actions">
                          <Button size="sm" onClick={() => setEditing(p)}>
                            <IconEdit />
                            Sửa
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {editing && (
        <ProductFormModal
          product={editing === "create" ? null : editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            load();
            toast.success(
              editing === "create" ? "Đã thêm sản phẩm mới." : "Đã cập nhật sản phẩm."
            );
          }}
        />
      )}
    </>
  );
}

function ProductFormModal({ product, categories, onClose, onSaved }) {
  const isEdit = Boolean(product);
  const [form, setForm] = useState({
    category_id: product?.category_id || categories[0]?.category_id || "",
    sku: product?.sku || "",
    barcode: product?.barcode || "",
    product_name: product?.product_name || "",
    description: product?.description || "",
    unit: product?.unit || "Chai",
    sale_price: product?.sale_price ?? "",
    stock_quantity: product?.stock_quantity ?? 0,
    image_url: product?.image_url || "",
    status: product?.status || "ACTIVE"
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async e => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        category_id: Number(form.category_id),
        sku: form.sku.trim(),
        barcode: form.barcode.trim() || null,
        product_name: form.product_name.trim(),
        description: form.description.trim() || null,
        unit: form.unit.trim(),
        sale_price: Number(form.sale_price || 0),
        stock_quantity: Number(form.stock_quantity || 0),
        image_url: form.image_url.trim() || null
      };
      if (isEdit) {
        await put(`/products/${product.product_id}`, payload);
      } else {
        await post("/products", payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message || "Không thể lưu thông tin sản phẩm.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={isEdit ? `Chỉnh sửa ${product.sku}` : "Thêm sản phẩm mới"}
      onClose={onClose}
    >
      <Alert>{error}</Alert>
      <form onSubmit={handleSubmit}>
        <Field label="Tên sản phẩm" htmlFor="prod-name" required>
          <input
            id="prod-name"
            className="control"
            required
            placeholder="Ví dụ: Gạo ST25 5kg…"
            value={form.product_name}
            onChange={e => setForm({ ...form, product_name: e.target.value })}
          />
        </Field>

        <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
          <Field label="Mã SKU" htmlFor="prod-sku" required>
            <input
              id="prod-sku"
              className="control mono"
              required
              spellCheck={false}
              placeholder="GAO-ST25-5KG…"
              value={form.sku}
              onChange={e => setForm({ ...form, sku: e.target.value })}
            />
          </Field>

          <Field label="Mã vạch (Barcode)" htmlFor="prod-barcode">
            <input
              id="prod-barcode"
              className="control mono"
              spellCheck={false}
              placeholder="8930000000019…"
              value={form.barcode}
              onChange={e => setForm({ ...form, barcode: e.target.value })}
            />
          </Field>
        </div>

        <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
          <Field label="Danh mục" htmlFor="prod-cat" required>
            <select
              id="prod-cat"
              className="control"
              required
              value={form.category_id}
              onChange={e => setForm({ ...form, category_id: e.target.value })}
            >
              {categories.map(c => (
                <option key={c.category_id} value={c.category_id}>
                  {c.category_name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Đơn vị tính" htmlFor="prod-unit" required>
            <input
              id="prod-unit"
              className="control"
              required
              placeholder="Túi, Thùng, Chai, Hộp…"
              value={form.unit}
              onChange={e => setForm({ ...form, unit: e.target.value })}
            />
          </Field>
        </div>

        <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
          <Field label="Giá bán (VND)" htmlFor="prod-price" required>
            <input
              id="prod-price"
              type="number"
              min="0"
              className="control num"
              required
              value={form.sale_price}
              onChange={e => setForm({ ...form, sale_price: e.target.value })}
            />
          </Field>

          <Field label="Số lượng tồn kho" htmlFor="prod-stock" required>
            <input
              id="prod-stock"
              type="number"
              min="0"
              className="control num"
              required
              value={form.stock_quantity}
              onChange={e => setForm({ ...form, stock_quantity: e.target.value })}
            />
          </Field>
        </div>

        {isEdit && (
          <Field label="Trạng thái kinh doanh" htmlFor="prod-status">
            <select
              id="prod-status"
              className="control"
              value={form.status}
              onChange={e => setForm({ ...form, status: e.target.value })}
            >
              <option value="ACTIVE">Đang bán</option>
              <option value="OUT_OF_STOCK">Hết hàng</option>
              <option value="INACTIVE">Ngừng kinh doanh</option>
            </select>
          </Field>
        )}

        <Field label="Mô tả ngắn" htmlFor="prod-desc">
          <textarea
            id="prod-desc"
            className="control"
            placeholder="Quy cách đóng gói, xuất xứ hoặc đặc điểm nổi bật…"
            value={form.description}
            onChange={e => setForm({ ...form, description: e.target.value })}
          />
        </Field>

        <div className="form-actions">
          <Button onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            {submitting ? "Đang lưu…" : isEdit ? "Lưu thay đổi" : "Thêm sản phẩm"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
