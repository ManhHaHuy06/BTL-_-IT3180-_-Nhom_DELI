import { CartCheckout } from "../components/CartCheckout";
import React, { useCallback, useEffect, useState } from "react";
import { del, get, put } from "../lib/api";
import { formatNumber, money } from "../lib/format";
import { IconCart, IconMinus, IconPlus, IconTrash } from "../components/Icons";
import {
  Button,
  EmptyState,
  ErrorState,
  Panel,
  ProductCategoryVisual,
  TableSkeleton,
  useToast
} from "../components/ui";

export function CartPage({ onNavigate, onCartChange }) {
  const [cart, setCart] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyItemId, setBusyItemId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setError("");
      const data = await get("/cart?checkout=1");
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
  }, [load]);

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
                const isBusy = submitting || !!busyItemId;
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

      <CartCheckout cart={cart} reload={load} busy={!!busyItemId}
        submitting={submitting} setSubmitting={setSubmitting} onNavigate={onNavigate} />
    </div>
  );
}
