import React, { useCallback, useEffect, useState } from "react";
import { del, get, post, put } from "../lib/api";
import { formatNumber, money } from "../lib/format";
import { IconCart, IconMinus, IconPlus, IconTrash } from "../components/Icons";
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

export function CartPage({ onNavigate, onCartChange }) {
  const [cart, setCart] = useState(null);
  const [memberInfo, setMemberInfo] = useState(null);
  const [activePromos, setActivePromos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyItemId, setBusyItemId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [form, setForm] = useState({
    recipient_name: "",
    recipient_phone: "",
    delivery_address: "",
    promotion_code: "",
    points_to_use: "",
    note: ""
  });
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setError("");
      const data = await get("/cart");
      setCart(data);
      if (onCartChange) onCartChange();
    } catch (err) {
      setError(err.message || "Không thể tải giỏ hàng.");
    } finally {
      setLoading(false);
    }
  }, [onCartChange]);

  useEffect(() => {
    load();
    get("/customers/me")
      .then(info => {
        setMemberInfo(info);
        const defAddr =
          info?.addresses?.find(a => a.is_default) || info?.addresses?.[0] || null;
        if (defAddr) {
          const fullAddr = [
            defAddr.address_line,
            defAddr.ward,
            defAddr.district,
            defAddr.province
          ]
            .filter(Boolean)
            .join(", ");
          setForm(prev => ({
            ...prev,
            recipient_name: prev.recipient_name || defAddr.recipient_name || "",
            recipient_phone: prev.recipient_phone || defAddr.recipient_phone || "",
            delivery_address: prev.delivery_address || fullAddr
          }));
        }
      })
      .catch(() => {});
    get("/promotions")
      .then(list =>
        setActivePromos(
          Array.isArray(list) ? list.filter(p => p.status === "ACTIVE").slice(0, 3) : []
        )
      )
      .catch(() => {});
  }, [load]);

  const applySavedAddress = addr => {
    const fullAddr = [addr.address_line, addr.ward, addr.district, addr.province]
      .filter(Boolean)
      .join(", ");
    setForm(prev => ({
      ...prev,
      recipient_name: addr.recipient_name || prev.recipient_name,
      recipient_phone: addr.recipient_phone || prev.recipient_phone,
      delivery_address: fullAddr
    }));
  };

  const updateQuantity = async (item, nextQty) => {
    const qty = Math.max(1, Math.min(Number(item.stock_quantity || 999), Number(nextQty || 1)));
    if (qty === item.quantity) return;
    try {
      setBusyItemId(item.cart_item_id);
      await put(`/cart/items/${item.cart_item_id}`, { quantity: qty });
      await load();
    } catch (err) {
      toast.error(err.message || "Không thể cập nhật số lượng.");
    } finally {
      setBusyItemId(null);
    }
  };

  const removeItem = async item => {
    try {
      setBusyItemId(item.cart_item_id);
      await del(`/cart/items/${item.cart_item_id}`);
      await load();
      toast.success(`Đã xóa “${item.product_name}” khỏi giỏ hàng.`);
    } catch (err) {
      toast.error(err.message || "Không thể xóa sản phẩm.");
    } finally {
      setBusyItemId(null);
    }
  };

  const handleCheckout = async e => {
    e.preventDefault();
    if (!cart?.items?.length) return;
    setSubmitError("");
    setSubmitting(true);

    try {
      const res = await post("/orders", {
        items: cart.items.map(i => ({
          product_id: i.product_id,
          quantity: i.quantity
        })),
        recipient_name: form.recipient_name.trim(),
        recipient_phone: form.recipient_phone.trim(),
        delivery_address: form.delivery_address.trim(),
        note: form.note.trim(),
        payment_method: "ONLINE_GATEWAY",
        promotion_code: form.promotion_code.trim() || undefined,
        points_to_use: Number(form.points_to_use || 0)
      });

      toast.success(`Đặt hàng thành công: ${res.order_code}`);
      setForm(prev => ({
        ...prev,
        promotion_code: "",
        points_to_use: "",
        note: ""
      }));
      await load();
    } catch (err) {
      setSubmitError(err.message || "Không thể tạo đơn hàng. Vui lòng kiểm tra thông tin.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !cart) {
    return (
      <div className="grid-split">
        <Panel title="Sản phẩm trong giỏ" flush>
          <TableSkeleton rows={4} />
        </Panel>
        <Panel title="Thông tin nhận hàng">
          <TableSkeleton rows={4} />
        </Panel>
      </div>
    );
  }

  if (error) {
    return (
      <Panel>
        <ErrorState message={error} onRetry={load} />
      </Panel>
    );
  }

  const items = cart?.items || [];
  const availablePoints = Number(memberInfo?.profile?.loyalty_points || 0);
  const addresses = memberInfo?.addresses || [];

  return (
    <div className="grid-split">
      <Panel
        title="Giỏ hàng siêu thị"
        subtitle={`${formatNumber(items.length)} mặt hàng`}
        flush
      >
        {items.length === 0 ? (
          <EmptyState
            icon={<IconCart />}
            title="Giỏ hàng đang trống"
            description="Hãy chọn sản phẩm từ siêu thị DELI để bắt đầu đặt hàng."
            action={
              onNavigate && (
                <Button variant="primary" size="sm" onClick={() => onNavigate("products")}>
                  Tiếp tục mua sắm
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="cart-list">
              {items.map(i => {
                const isBusy = busyItemId === i.cart_item_id;
                return (
                  <div className="cart-row" key={i.cart_item_id}>
                    <div className="product-cell-wrap" style={{ flex: 1 }}>
                      <ProductCategoryVisual product={i} compact />
                      <div className="cart-row-info">
                        <div className="cart-row-title">{i.product_name}</div>
                        <span className="cell-sub num">
                          {money(i.sale_price)} · Tồn kho {formatNumber(i.stock_quantity)}
                        </span>
                      </div>
                    </div>

                    <div className="cart-row-controls">
                      <div className="qty-stepper" aria-label={`Số lượng ${i.product_name}`}>
                        <button
                          type="button"
                          disabled={isBusy || i.quantity <= 1}
                          aria-label={`Giảm số lượng ${i.product_name}`}
                          onClick={() => updateQuantity(i, i.quantity - 1)}
                        >
                          <IconMinus />
                        </button>
                        <input
                          type="number"
                          min="1"
                          max={i.stock_quantity}
                          aria-label={`Nhập số lượng ${i.product_name}`}
                          value={i.quantity}
                          disabled={isBusy}
                          onChange={e => updateQuantity(i, e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={isBusy || i.quantity >= i.stock_quantity}
                          aria-label={`Tăng số lượng ${i.product_name}`}
                          onClick={() => updateQuantity(i, i.quantity + 1)}
                        >
                          <IconPlus />
                        </button>
                      </div>

                      <div className="num" style={{ minWidth: 96, textAlign: "right", fontWeight: 600 }}>
                        {money(Number(i.sale_price) * Number(i.quantity))}
                      </div>

                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        disabled={isBusy}
                        aria-label={`Xóa ${i.product_name}`}
                        onClick={() => removeItem(i)}
                      >
                        <IconTrash />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="cart-summary-bar">
              <span className="summary-total-label">Tạm tính</span>
              <span className="summary-total-value">{money(cart.total)}</span>
            </div>
          </>
        )}
      </Panel>

      <Panel
        title="Thông tin giao hàng & thanh toán"
        subtitle="Thanh toán trực tuyến (demo)"
      >
        <Alert>{submitError}</Alert>

        {addresses.length > 0 && (
          <div style={{ marginBottom: "var(--space-4)" }}>
            <div className="field-label" style={{ marginBottom: 6 }}>
              Chọn nhanh địa chỉ đã lưu
            </div>
            <div className="saved-addr-list" style={{ marginBottom: 0 }}>
              {addresses.slice(0, 2).map(addr => (
                <button
                  key={addr.address_id}
                  type="button"
                  className="saved-addr-btn"
                  onClick={() => applySavedAddress(addr)}
                >
                  <span style={{ fontSize: "var(--text-xs)", fontWeight: 600 }}>
                    {addr.recipient_name} · <span className="num">{addr.recipient_phone}</span>{" "}
                    {Boolean(addr.is_default) && <Badge tone="brand">Mặc định</Badge>}
                  </span>
                  <span className="cell-sub" style={{ marginTop: 0 }}>
                    {[addr.address_line, addr.ward, addr.district, addr.province]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleCheckout}>
          <div className="form-grid-2" style={{ marginBottom: "var(--space-4)" }}>
            <Field label="Tên người nhận" htmlFor="cart-name" required>
              <input
                id="cart-name"
                name="recipient_name"
                className="control"
                autoComplete="name"
                placeholder="Nguyễn Văn An…"
                required
                value={form.recipient_name}
                onChange={e => setForm({ ...form, recipient_name: e.target.value })}
              />
            </Field>

            <Field label="Số điện thoại" htmlFor="cart-phone" required>
              <input
                id="cart-phone"
                name="recipient_phone"
                type="tel"
                inputMode="tel"
                className="control num"
                autoComplete="tel"
                placeholder="0902000001…"
                required
                value={form.recipient_phone}
                onChange={e => setForm({ ...form, recipient_phone: e.target.value })}
              />
            </Field>
          </div>

          <Field label="Địa chỉ giao hàng" htmlFor="cart-address" required>
            <textarea
              id="cart-address"
              name="delivery_address"
              className="control"
              autoComplete="street-address"
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành…"
              required
              value={form.delivery_address}
              onChange={e => setForm({ ...form, delivery_address: e.target.value })}
            />
          </Field>

          <div className="form-grid-2" style={{ marginBottom: "var(--space-3)" }}>
            <Field label="Mã khuyến mãi" htmlFor="cart-promo">
              <input
                id="cart-promo"
                name="promotion_code"
                className="control mono"
                autoComplete="off"
                spellCheck={false}
                placeholder="WELCOME10…"
                value={form.promotion_code}
                onChange={e => setForm({ ...form, promotion_code: e.target.value })}
              />
            </Field>

            <Field
              label="Điểm hội viên sử dụng"
              htmlFor="cart-points"
              hint={`Khả dụng: ${formatNumber(availablePoints)} điểm (1đ = 1.000₫)`}
            >
              <input
                id="cart-points"
                name="points_to_use"
                type="number"
                min="0"
                max={availablePoints || undefined}
                inputMode="numeric"
                className="control num"
                placeholder="0"
                value={form.points_to_use}
                onChange={e => setForm({ ...form, points_to_use: e.target.value })}
              />
            </Field>
          </div>

          {activePromos.length > 0 && (
            <div className="filter-chips" style={{ marginBottom: "var(--space-4)" }}>
              {activePromos.map(p => (
                <button
                  key={p.promotion_id || p.promotion_code}
                  type="button"
                  className={`chip ${
                    form.promotion_code.toUpperCase() === p.promotion_code ? "is-active" : ""
                  }`}
                  onClick={() => setForm({ ...form, promotion_code: p.promotion_code })}
                >
                  <span className="mono">{p.promotion_code}</span>
                </button>
              ))}
            </div>
          )}

          <Field label="Ghi chú đơn hàng" htmlFor="cart-note">
            <textarea
              id="cart-note"
              name="note"
              className="control"
              placeholder="Ghi chú giờ giao hàng hoặc hướng dẫn cho tài xế…"
              value={form.note}
              onChange={e => setForm({ ...form, note: e.target.value })}
            />
          </Field>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={!items.length}
            loading={submitting}
          >
            {submitting ? "Đang tạo đơn hàng…" : "Đặt hàng & thanh toán"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
