import React, { useCallback, useEffect, useMemo, useState } from "react";
import { get, post } from "../lib/api";
import { formatNumber, money } from "../lib/format";
import {
  IconMinus,
  IconPlus,
  IconPos,
  IconSearch,
  IconTrash
} from "../components/Icons";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Panel,
  ProductCategoryVisual,
  TableSkeleton,
  useToast
} from "../components/ui";

const PAYMENT_METHODS = [
  { value: "CASH", label: "Tiền mặt" },
  { value: "CARD", label: "Thẻ ngân hàng" },
  { value: "BANK_TRANSFER", label: "Chuyển khoản" },
  { value: "EWALLET", label: "Ví điện tử" }
];

export function PosPage() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCat, setSelectedCat] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [pointsToUse, setPointsToUse] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [submitting, setSubmitting] = useState(false);
  const [saleError, setSaleError] = useState("");
  const toast = useToast();

  const loadProducts = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await get("/products?status=ACTIVE&limit=100");
      setProducts(data.items || []);
    } catch (err) {
      setError(err.message || "Không thể tải danh mục sản phẩm tại quầy.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
    get("/products/categories")
      .then(list => setCategories(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [loadProducts]);

  const qtyInReceipt = useMemo(() => {
    const map = new Map();
    for (const item of items) map.set(item.product_id, item.quantity);
    return map;
  }, [items]);

  const filteredProducts = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return products.filter(p => {
      if (selectedCat && String(p.category_id) !== selectedCat) return false;
      if (!keyword) return true;
      return (
        p.product_name.toLowerCase().includes(keyword) ||
        p.sku.toLowerCase().includes(keyword) ||
        (p.barcode && p.barcode.toLowerCase().includes(keyword))
      );
    });
  }, [products, query, selectedCat]);

  const addProduct = p => {
    setSaleError("");
    setItems(prev => {
      const existing = prev.find(x => x.product_id === p.product_id);
      if (existing) {
        return prev.map(x =>
          x.product_id === p.product_id
            ? { ...x, quantity: Math.min(Number(p.stock_quantity || 999), x.quantity + 1) }
            : x
        );
      }
      return [
        ...prev,
        {
          product_id: p.product_id,
          name: p.product_name,
          price: Number(p.sale_price),
          stock: Number(p.stock_quantity || 999),
          quantity: 1
        }
      ];
    });
  };

  const changeQty = (productId, delta) => {
    setItems(prev =>
      prev
        .map(x =>
          x.product_id === productId
            ? { ...x, quantity: Math.min(x.stock, x.quantity + delta) }
            : x
        )
        .filter(x => x.quantity > 0)
    );
  };

  const removeItem = productId => {
    setItems(prev => prev.filter(x => x.product_id !== productId));
  };

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const pointsDiscount = customerId.trim() ? Number(pointsToUse || 0) * 1000 : 0;
  const totalAmount = Math.max(0, subtotal - pointsDiscount);

  const handleCheckout = async e => {
    e.preventDefault();
    if (!items.length) return;
    setSaleError("");
    setSubmitting(true);
    try {
      await post("/pos/sale", {
        customer_id: customerId.trim() || null,
        items: items.map(({ product_id, name, price, quantity }) => ({
          product_id,
          name,
          price,
          quantity
        })),
        payment_method: paymentMethod,
        points_to_use: customerId.trim() ? Number(pointsToUse || 0) : 0
      });
      toast.success("Lập hóa đơn và thanh toán tại quầy thành công.");
      setItems([]);
      setCustomerId("");
      setPointsToUse("");
      loadProducts();
    } catch (err) {
      setSaleError(err.message || "Không thể thanh toán hóa đơn.");
    } finally {
      setSubmitting(false);
    }
  };

  const activeMethodLabel =
    PAYMENT_METHODS.find(m => m.value === paymentMethod)?.label || "Tiền mặt";

  return (
    <div className="grid-split">
      <Panel
        title="Danh mục bán tại quầy"
        subtitle={`${formatNumber(filteredProducts.length)} sản phẩm sẵn bán`}
        flush
      >
        <div style={{ padding: "var(--space-4) var(--space-5) var(--space-3)" }}>
          <div className="input-with-icon" style={{ marginBottom: "var(--space-3)" }}>
            <IconSearch className="input-lead-icon" />
            <label htmlFor="pos-search" className="sr-only">
              Tìm nhanh sản phẩm theo tên, SKU hoặc mã vạch
            </label>
            <input
              id="pos-search"
              type="search"
              className="control"
              placeholder="Quét mã vạch hoặc nhập tên, SKU…"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>

          {categories.length > 0 && (
            <div className="filter-chips" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className={`chip ${selectedCat === "" ? "is-active" : ""}`}
                onClick={() => setSelectedCat("")}
              >
                Tất cả
              </button>
              {categories.map(c => {
                const id = String(c.category_id);
                return (
                  <button
                    key={c.category_id}
                    type="button"
                    className={`chip ${selectedCat === id ? "is-active" : ""}`}
                    onClick={() => setSelectedCat(id)}
                  >
                    {c.category_name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {loading && products.length === 0 ? (
          <TableSkeleton rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadProducts} />
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            title="Không tìm thấy sản phẩm"
            description="Kiểm tra lại tên sản phẩm, mã SKU hoặc mã vạch."
          />
        ) : (
          <div className="pos-catalog-list">
            {filteredProducts.map(p => {
              const out = Number(p.stock_quantity) <= 0;
              const picked = qtyInReceipt.get(p.product_id) || 0;
              return (
                <div className="pos-row" key={p.product_id}>
                  <div className="product-cell-wrap" style={{ flex: 1 }}>
                    <ProductCategoryVisual product={p} compact />
                    <div className="pos-row-info">
                      <div className="cell-primary">
                        {p.product_name}{" "}
                        {picked > 0 && <Badge tone="brand">×{picked}</Badge>}
                      </div>
                      <span className="cell-sub num">
                        <span className="mono">{p.sku}</span> · {money(p.sale_price)} · Tồn{" "}
                        {formatNumber(p.stock_quantity)}
                      </span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={out}
                    onClick={() => addProduct(p)}
                    aria-label={`Thêm ${p.product_name} vào hóa đơn`}
                  >
                    <IconPlus />
                    Thêm
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel
        title="Hóa đơn hiện tại"
        subtitle={
          items.length ? `${formatNumber(items.length)} mặt hàng đã chọn` : "Chưa có sản phẩm"
        }
        action={
          items.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setItems([])}>
              Làm trống
            </Button>
          )
        }
      >
        <Alert>{saleError}</Alert>

        <form onSubmit={handleCheckout}>
          <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
            <Field
              label="ID hội viên (tùy chọn)"
              htmlFor="pos-customer"
              hint="Trống = khách lẻ"
            >
              <input
                id="pos-customer"
                className="control num"
                inputMode="numeric"
                placeholder="Ví dụ: 5…"
                value={customerId}
                onChange={e => setCustomerId(e.target.value)}
              />
            </Field>

            <Field label="Thanh toán" htmlFor="pos-method">
              <select
                id="pos-method"
                className="control"
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value)}
              >
                {PAYMENT_METHODS.map(m => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {customerId.trim() && (
            <Field
              label="Sử dụng điểm hội viên"
              htmlFor="pos-points"
              hint="1 điểm = 1.000₫"
            >
              <input
                id="pos-points"
                type="number"
                min="0"
                className="control num"
                placeholder="0"
                value={pointsToUse}
                onChange={e => setPointsToUse(e.target.value)}
              />
            </Field>
          )}

          {items.length === 0 ? (
            <EmptyState
              icon={<IconPos />}
              title="Hóa đơn chưa có sản phẩm"
              description="Chọn sản phẩm từ danh sách bên trái để thêm vào hóa đơn."
            />
          ) : (
            <div className="pos-receipt-list">
              {items.map(item => (
                <div className="pos-receipt-row" key={item.product_id}>
                  <div className="pos-row-info">
                    <div className="cell-primary">{item.name}</div>
                    <span className="cell-sub num">{money(item.price)} / sp</span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                    <div className="qty-stepper">
                      <button
                        type="button"
                        aria-label={`Giảm số lượng ${item.name}`}
                        onClick={() => changeQty(item.product_id, -1)}
                      >
                        <IconMinus />
                      </button>
                      <input
                        type="text"
                        readOnly
                        aria-label={`Số lượng ${item.name}`}
                        value={item.quantity}
                      />
                      <button
                        type="button"
                        disabled={item.quantity >= item.stock}
                        aria-label={`Tăng số lượng ${item.name}`}
                        onClick={() => changeQty(item.product_id, 1)}
                      >
                        <IconPlus />
                      </button>
                    </div>

                    <div className="num" style={{ minWidth: 86, textAlign: "right", fontWeight: 600 }}>
                      {money(item.price * item.quantity)}
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      aria-label={`Xóa ${item.name}`}
                      onClick={() => removeItem(item.product_id)}
                    >
                      <IconTrash />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {pointsDiscount > 0 && (
            <div className="cs-kv-row" style={{ paddingTop: 6 }}>
              <span className="text-secondary">Giảm trừ điểm hội viên</span>
              <span className="num">−{money(pointsDiscount)}</span>
            </div>
          )}

          <div className="pos-total-row">
            <span className="summary-total-label">Tổng thanh toán</span>
            <span className="summary-total-value">{money(totalAmount)}</span>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={!items.length}
            loading={submitting}
          >
            {submitting
              ? "Đang xử lý thanh toán…"
              : `Thanh toán (${activeMethodLabel})`}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
