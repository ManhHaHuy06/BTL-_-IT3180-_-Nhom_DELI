import { usePageState } from "../lib/PageMemory";
import React, { useCallback, useEffect, useState } from "react";
import { del, get, post } from "../lib/api";
import { formatNumber, money } from "../lib/format";
import { AddAddressModal } from "./AddAddressModal";
import { IconMapPin, IconPlus } from "./Icons";
import { Alert, Badge, Button, ConfirmDialog, Field, Modal, Panel, useToast } from "./ui";

function addressText(address) {
  return [address.address_line, address.ward, address.district, address.province].filter(Boolean).join(", ");
}

function offerLabel(offer) {
  const amount = money(offer.savings);
  if (offer.promotion_type === "FREE_SHIPPING") return `Miễn phí giao hàng (−${amount})`;
  if (offer.promotion_type === "PERCENT") return `Giảm ${offer.discount_value}% (−${amount})`;
  return `Giảm ${amount}`;
}

export function CartCheckout({ cart, reload, busy, submitting, setSubmitting, onNavigate }) {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [addressId, setAddressId] = usePageState(`CartCheckout.${cart.cart_id}.addressId`, null);
  const [dialog, setDialog] = useState("");
  const [loadingAddress, setLoadingAddress] = useState(true);
  const [contactError, setContactError] = useState("");
  const [error, setError] = useState("");
  const [code, setCode] = usePageState(`CartCheckout.${cart.cart_id}.code`, "");
  const [draftCode, setDraftCode] = usePageState(`CartCheckout.${cart.cart_id}.draftCode`, "");
  const [promoFeedback, setPromoFeedback] = useState(null);
  const promoError = promoFeedback?.type === "error";
  const [pointInput, setPointInput] = usePageState(`CartCheckout.${cart.cart_id}.pointInput`, "");
  const [note, setNote] = usePageState(`CartCheckout.${cart.cart_id}.note`, "");

  const loadAddresses = useCallback(async () => {
    setLoadingAddress(true);
    setContactError("");
    try {
      setInfo(await get("/customers/me"));
    } catch (err) {
      setContactError(err.message || "Không thể tải sổ địa chỉ.");
    } finally {
      setLoadingAddress(false);
    }
  }, []);

  useEffect(() => { loadAddresses(); }, [loadAddresses]);

  const addresses = info?.addresses || [];
  const address = addresses.find(a => a.address_id === addressId)
    || addresses.find(a => a.is_default) || addresses[0];
  const user = info?.user;
  const { offers, shipping, available, pointValue, earnUnit } = cart.checkout;
  const selected = offers.find(o => o.promotion_code === code);
  async function clearCart() {
    if (!cart.items.length || busy || submitting) return;
    setSubmitting(true);
    try {
      await del(`/cart/${cart.cart_id}/items`);
      choosePromo("");
      setDraftCode("");
      setPointInput("");
      setNote("");
      await reload();
      toast.success("Đã làm trống giỏ hàng.");
    } catch (err) {
      toast.error(err.message || "Không thể làm trống giỏ hàng.");
    } finally {
      setSubmitting(false);
      setDialog("");
    }
  }

  function choosePromo(value) {
    setCode(value);
    setPromoFeedback(null);
    setError("");
  }

  function applyPromo() {
    const input = draftCode.trim().toUpperCase();
    const match = offers.find(o => o.promotion_code.toUpperCase() === input);
    if (!match) {
      setPromoFeedback({ type: "error", message: input ? "Mã không hợp lệ hoặc chưa đủ điều kiện áp dụng cho giỏ hàng này." : "Vui lòng nhập mã khuyến mãi." });
      return;
    }
    choosePromo(match.promotion_code);
    setDraftCode("");
    setPromoFeedback({ type: "success", message: `Áp dụng mã ${match.promotion_code} thành công!` });
  }

  const payable = cart.total + shipping - (selected?.savings || 0);
  const maxPoints = Math.min(available, Math.floor(payable / pointValue));
  const points = Math.min(Number(pointInput), maxPoints);
  const total = payable - points * pointValue;
  const canSubmit = cart.items.length > 0 && address && user?.phone && !loadingAddress && !contactError && !busy && !submitting;

  useEffect(() => {
    if (code && !selected) {
      choosePromo("");
      if (cart.items.length) setError("Mã đã chọn không còn phù hợp với giỏ hàng. Vui lòng kiểm tra lại tổng tiền.");
    }
    setPointInput(prev => Number(prev) > maxPoints ? String(maxPoints) : prev);
  }, [code, selected, maxPoints, cart.items.length]);

  const summary = (
    <section className="checkout-totals" aria-label="Chi tiết thanh toán" aria-live="polite">
          <div className="checkout-row">Tiền hàng <span>{money(cart.total)}</span></div>
          <div className="checkout-row">Phí giao hàng <span>{money(shipping)}</span></div>
          <div className="checkout-row">Giảm khuyến mãi <span>{selected ? "−" : ""}{money(selected?.savings || 0)}</span></div>
          <div className="checkout-row">Giảm từ điểm <span>{points ? "−" : ""}{money(points * pointValue)}</span></div>
          <div className="checkout-row checkout-total">
            <strong>Tổng thanh toán</strong><strong className="summary-total-value">{money(total)}</strong>
          </div>
          <div className="checkout-row checkout-earn">
            Điểm cộng sau thanh toán <strong>+{formatNumber(Math.floor(total / earnUnit))} điểm</strong>
          </div>
        </section>
  );

  async function placeOrder() {

    if (!canSubmit) return;
    setSubmitting(true);
    setError("");
    try {
      const result = await post("/orders", {
        cart_id: cart.cart_id,
        items: cart.items.map(({ product_id, quantity }) => ({ product_id, quantity })),
        address_id: address.address_id,
        payment_method: "ONLINE_GATEWAY",
        promotion_code: selected?.promotion_code,
        points_to_use: points,
        expected_total: total,
        note: note.trim()
      });
      toast.success(`Đã thanh toán demo đơn ${result.order_code}. Đang chuẩn bị giao hàng.`);
      choosePromo("");
      setPointInput("");
      setNote("");
      await reload();
      onNavigate("orders");
    } catch (err) {
      setDialog("");
      setError(err.message || "Không thể tạo đơn hàng.");
      await Promise.all([loadAddresses(), reload()]);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Panel title="Giao hàng & thanh toán" subtitle="Thanh toán trực tuyến (demo)"
      action={
        <Button size="sm" variant="danger" className="cart-clear" aria-haspopup="dialog"
          disabled={!cart.items.length || busy || submitting} onClick={() => setDialog("clear")}>
          Làm trống giỏ hàng
        </Button>
      }>
      <form onSubmit={e => { e.preventDefault(); if (canSubmit) setDialog("confirm"); }} className="checkout-form">
        {contactError ? (
          <div>
            <Alert>{contactError}</Alert>
            <Button size="sm" onClick={() => loadAddresses()}>Thử lại</Button>
          </div>
        ) : loadingAddress || !info ? <span role="status">Đang tải thông tin nhận hàng…</span> : (
          <section className="checkout-contact">
            <div className="checkout-row">
              <strong>{user.full_name}</strong>
              {user.phone ? <span className="num">{user.phone}</span> :
                <Button size="sm" onClick={() => onNavigate("profile")}>Cập nhật số điện thoại</Button>}
            </div>
            <div className="checkout-row">
              <span className="checkout-address-label">
                <IconMapPin /> Địa chỉ giao hàng
                {!!address?.is_default && <Badge tone="brand">Mặc định</Badge>}
              </span>
              <Button variant="ghost" size="sm" disabled={submitting}
                onClick={() => setDialog(address ? "choose" : "add")}>
                {address ? "Thay đổi" : "Thêm địa chỉ"}
              </Button>
            </div>
            <div className="text-secondary">
              {address ? addressText(address) : "Thêm địa chỉ giao hàng để đặt đơn."}
            </div>
          </section>
        )}

        <Field label="Mã khuyến mãi" htmlFor="cart-promo-input">
          <div className="promo-entry">
            <input id="cart-promo-input" className="control" placeholder="Nhập hoặc dán mã" autoComplete="off"
              disabled={busy || submitting} value={draftCode} aria-invalid={promoError}
              aria-describedby={promoFeedback ? "promo-" + promoFeedback.type : undefined}
              onChange={e => { setDraftCode(e.target.value); setPromoFeedback(null); }}
              onKeyDown={e => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyPromo();
                }
              }} />
            <Button type="button" variant="primary" disabled={busy || submitting}
              onClick={applyPromo}>Áp dụng</Button>
          </div>
          {promoFeedback && (
            <div role={promoError ? "alert" : "status"} id={"promo-" + promoFeedback.type}>
              {promoFeedback.message}
            </div>
          )}
        </Field>
        <Field label="Chọn mã phù hợp" htmlFor="cart-promo">
          <select id="cart-promo" className="control" disabled={!offers.length || busy || submitting}
            value={selected?.promotion_code || ""} onChange={e => choosePromo(e.target.value)}>
            <option value="">{offers.length ? "Không áp dụng mã" : "Chưa có mã phù hợp"}</option>
            {offers.map(o => (
              <option key={o.promotion_id} value={o.promotion_code}>
                {o.promotion_code} · {offerLabel(o)}
              </option>
            ))}
          </select>
        </Field>

        <div className="checkout-points">
          <div className="checkout-row">
            <label className="field-label" htmlFor="cart-points">Sử dụng điểm</label>
            <span>Khả dụng <strong>{formatNumber(available)} điểm</strong></span>
          </div>
          <div className="checkout-input">
            <input id="cart-points" type="text" inputMode="numeric" className="control num"
              onKeyDown={e => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                e.currentTarget.blur();
              }}
              placeholder="0" value={pointInput === "" ? "" : points}
              disabled={!maxPoints || busy || submitting} aria-describedby="cart-points-hint"
              onChange={e => {
                const value = e.target.value;
                if (/^\d*$/.test(value)) setPointInput(value ? String(Math.min(Number(value), maxPoints)) : "");
              }} />
            <Button disabled={!maxPoints || busy || submitting} onClick={() => setPointInput(String(maxPoints))}>
              Tối đa
            </Button>
          </div>
          <span id="cart-points-hint" className="cell-sub">
            1 điểm = {money(pointValue)} · Dùng tối đa {formatNumber(maxPoints)} điểm
          </span>
        </div>

        <Field label="Ghi chú đơn hàng" htmlFor="cart-note">
          <textarea id="cart-note" className="control" rows={2} value={note} maxLength={500}
            disabled={submitting} placeholder="Hướng dẫn giao hàng (nếu có)"
            onChange={e => setNote(e.target.value)} />
        </Field>

        {summary}
        {error && <Alert>{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" fullWidth disabled={!canSubmit} loading={submitting && dialog === "confirm"}>
          {submitting && dialog === "confirm" ? "Đang tạo đơn hàng…" : "Đặt hàng & thanh toán"}
        </Button>
      </form>
      {dialog === "clear" && (
        <ConfirmDialog title="Làm trống giỏ hàng?"
          description={`Bạn có muốn xóa tất cả ${cart.items.length} mặt hàng khỏi giỏ hàng không?`}
          confirmLabel="Xóa tất cả" cancelLabel="Hủy" loading={submitting}
          onClose={() => !submitting && setDialog("")} onConfirm={clearCart} />
      )}
      {dialog === "confirm" && address && (
        <Modal title="Xác nhận đặt hàng" onClose={() => !submitting && setDialog("")}>
          <div className="checkout-form">
            <div className="checkout-contact">
              <strong>{user.full_name} · {user.phone}</strong>
              <div>{addressText(address)}</div>
            </div>
            {summary}
            <p className="text-secondary">Thanh toán demo không trừ tiền thật. Bạn chỉ có thể hủy đơn trước khi shipper xác nhận nhận hàng.</p>
            <div className="checkout-row">
              <Button disabled={submitting} onClick={() => setDialog("")}>Quay lại</Button>
              <Button variant="primary" loading={submitting} disabled={!canSubmit} onClick={placeOrder}>Xác nhận thanh toán demo</Button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "choose" && (
        <Modal title="Chọn địa chỉ giao hàng" onClose={() => setDialog("")}>
          <div className="saved-addr-list">
            {addresses.map(a => (
              <button key={a.address_id} type="button" className="saved-addr-btn"
                aria-pressed={address?.address_id === a.address_id}
                onClick={() => { setAddressId(a.address_id); setDialog(""); }}>
                {addressText(a)} {a.is_default ? <Badge tone="brand">Mặc định</Badge> : null}
              </button>
            ))}
          </div>
          <Button fullWidth onClick={() => setDialog("add")}><IconPlus /> Thêm địa chỉ mới</Button>
        </Modal>
      )}
      {dialog === "add" && (
        <AddAddressModal firstAddress={!addresses.length} onClose={() => setDialog("")}
          onSaved={id => {
            setAddressId(id);
            loadAddresses();

          }} />
      )}
    </Panel>
  );
}
