import { usePageState } from "../lib/PageMemory";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ReceiptDialog, PAYMENT_METHODS } from "../components/ReceiptDialog";
import { get, post } from "../lib/api";
import { formatNumber, money } from "../lib/format";
import {
  IconClose,
  IconMinus,
  IconPlus,
  IconPos,
  IconSearch,
  IconTrash
} from "../components/Icons";
import {
  Alert,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  Panel,
  ProductCategoryVisual,
  TabsBar,
  TableSkeleton
} from "../components/ui";

function QuantityInput({ item, onChange }) {
  const [empty, setEmpty] = useState(false);
  const { name, quantity, stock } = item;
  return (
    <div className="qty-stepper">
      <button type="button" aria-label={`Giảm số lượng ${name}`} onClick={() => onChange(quantity - 1)}>
        <IconMinus />
      </button>
      <input type="text" inputMode="numeric" autoComplete="off" aria-label={`Số lượng ${name}`}
        value={empty ? "" : quantity} disabled={stock <= 0}
        onFocus={event => event.target.select()}
        onChange={event => {
          const value = event.target.value;
          if (!/^\d*$/.test(value)) return;
          setEmpty(!Number(value));
          if (Number(value) > 0) onChange(Number(value));
        }}
        onBlur={() => setEmpty(false)}
        onKeyDown={event => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }} />
      <button type="button" disabled={quantity >= stock} aria-label={`Tăng số lượng ${name}`}
        onClick={() => onChange(quantity + 1)}>
        <IconPlus />
      </button>
    </div>
  );
}

function newInvoice(id) {
  return {
    id,
    selectedCat: "",
    items: [],
    catalogTab: "picked",
    quickQuery: "",
    stockFilter: "all",
    query: "",
    phone: "",
    pointsToUse: "",
    paymentMethod: "CASH",
    cashInput: ""
  };
}

function closeInvoice(state, id) {
  const remaining = state.drafts.filter(item => item.id !== id);
  if (!remaining.length) {
    return { drafts: [newInvoice(state.next)], active: state.next, next: state.next + 1 };
  }
  const index = state.drafts.findIndex(item => item.id === id);
  const active = state.active === id ? remaining[Math.max(0, index - 1)].id : state.active;
  return { ...state, active, drafts: remaining };
}

function useInvoiceField(draft, update, field) {
  const set = useCallback(value => update(field, value), [field, update]);
  return [draft[field], set];
}

export function PosPage({ user }) {
  const [state, setState] = usePageState("PosPage.invoices", () => ({
    drafts: [newInvoice(1)], active: 1, next: 2
  }));
  const [closing, setClosing] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const activeTab = useRef(null);
  const { drafts, active } = state;
  const draft = drafts.find(item => item.id === active);

  useEffect(() => {
    activeTab.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);

  const update = useCallback((field, value) => {
    setState(prev => {
      const index = prev.drafts.findIndex(item => item.id === active);
      if (index < 0) return prev;
      const invoice = prev.drafts[index];
      const next = typeof value === "function" ? value(invoice[field]) : value;
      if (Object.is(next, invoice[field])) return prev;
      const drafts = [...prev.drafts];
      drafts[index] = { ...invoice, [field]: next };
      return { ...prev, drafts };
    });
  }, [active, setState]);

  function addInvoice() {
    setState(prev => ({
      drafts: [...prev.drafts, newInvoice(prev.next)],
      active: prev.next,
      next: prev.next + 1
    }));
  }

  function remove(id) {
    setState(prev => closeInvoice(prev, id));
    setClosing(null);
  }

  return (
    <>
      <div inert={receipt || closing ? "" : undefined}>
        <InvoiceEditor key={active} user={user} draft={draft} update={update}
          onPaid={sale => { setReceipt(sale); remove(active); }}>
          <div className="invoice-switcher">
            <div className="invoice-tabs" role="group" aria-label="Hóa đơn đang lập">
              {drafts.map(item => (
                <div key={item.id} className={item.id === active ? "invoice-tab current" : "invoice-tab"}
                  ref={item.id === active ? activeTab : null}>
                  <button type="button" aria-pressed={item.id === active}
                    onClick={() => setState(prev => ({ ...prev, active: item.id }))}>
                    <strong>Hóa đơn {item.id}</strong>
                    <span>{item.phone || "Khách lẻ"} · {item.items.length} mặt hàng</span>
                  </button>
                  <button type="button" aria-label={`Đóng hóa đơn ${item.id}`}
                    onClick={() => item.items.length || item.phone || item.cashInput
                      ? setClosing(item.id) : remove(item.id)}>
                    <IconClose />
                  </button>
                </div>
              ))}
            </div>
            <Button variant="primary" onClick={addInvoice}><IconPlus /> Hóa đơn mới</Button>
          </div>
        </InvoiceEditor>
      </div>
      {closing && (
        <ConfirmDialog title={`Đóng hóa đơn ${closing}?`}
          description="Hóa đơn chưa thanh toán. Nếu đóng, bạn sẽ mất các sản phẩm và thông tin đã nhập trong hóa đơn này."
          confirmLabel="Đóng hóa đơn" cancelLabel="Giữ lại"
          onClose={() => setClosing(null)} onConfirm={() => remove(closing)} />
      )}
      {receipt && <ReceiptDialog sale={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}

// Remount only the active editor so transient dialogs and member lookups stay isolated.
function InvoiceEditor({ user, draft, update, onPaid, children }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCat, setSelectedCat] = useInvoiceField(draft, update, "selectedCat");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [items, setItems] = useInvoiceField(draft, update, "items");
  const [catalogTab, setCatalogTab] = useInvoiceField(draft, update, "catalogTab");
  const [quickQuery, setQuickQuery] = useInvoiceField(draft, update, "quickQuery");
  const [stockFilter, setStockFilter] = useInvoiceField(draft, update, "stockFilter");
  const quickInput = useRef(null);
  const picking = catalogTab === "picked";
  const [query, setQuery] = useInvoiceField(draft, update, "query");
  const [phone, setPhone] = useInvoiceField(draft, update, "phone");
  const [member, setMember] = useState(null);
  const [matches, setMatches] = useState([]);
  const [notice, setNotice] = useState("");
  const [highlight, setHighlight] = useState(-1);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);
  const [pointsToUse, setPointsToUse] = useInvoiceField(draft, update, "pointsToUse");
  const [paymentMethod, setPaymentMethod] = useInvoiceField(draft, update, "paymentMethod");
  const [cashInput, setCashInput] = useInvoiceField(draft, update, "cashInput");
  const [confirming, setConfirming] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [saleError, setSaleError] = useState("");


  function changePhone(value, selected = null) {
    setPhone(value);
    setMember(selected);
    setMatches([]);
    setHighlight(-1);
    setPointsToUse("");
    setSaleError("");
    setNotice(value && !selected
      ? value.length < 3 ? "Nhập ít nhất 3 chữ số để tìm hội viên." : "Đang tìm hội viên…"
      : "");
  }

  useEffect(() => {
    if (member || phone.length < 3) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const list = await get(`/pos/members?phone=${phone}`);
        if (!active) return;
        const exact = list.find(m => m.phone === phone);
        if (exact) {
          setMember(exact);
          setMatches([]);
          setNotice("");
          return;
        }
        setMatches(list);
        setNotice(list.length ? "" : "Không tìm thấy hội viên. Xóa số để bán cho khách lẻ.");
      } catch {
        if (active) setNotice("Không thể tra cứu. Vui lòng nhập lại số điện thoại.");
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [phone, member]);

  const loadProducts = useCallback(async (signal) => {
    try {
      setLoading(true);
      setError("");
      const data = await get("/products?status=ACTIVE&limit=100");
      const catalog = [...(data.items || [])];
      for (let page = 2; catalog.length < data.total; page++) {
        const next = await get(`/products?status=ACTIVE&limit=100&page=${page}`);
        if (!next.items.length) break;
        catalog.push(...next.items);
      }
      if (signal?.aborted) return;
      setProducts(catalog);
      setItems(prev => prev.map(item => {
        const current = catalog.find(p => p.product_id === item.product_id);
        return current ? { ...item, name: current.product_name, price: Number(current.sale_price),
          stock: Number(current.stock_quantity) } : { ...item, stock: 0 };
      }));
    } catch (err) {
      setError(err.message || "Không thể tải danh mục sản phẩm tại quầy.");
    } finally {
      setLoading(false);
    }
  }, [setItems]);

  useEffect(() => {
    const controller = new AbortController();
    loadProducts(controller.signal);
    get("/products/categories")
      .then(list => setCategories(Array.isArray(list) ? list : []))
      .catch(() => {});
    return () => controller.abort();
  }, [loadProducts]);

  const receiptByProduct = useMemo(() => {
    const map = new Map();
    for (const item of items) map.set(item.product_id, item);
    return map;
  }, [items]);

  const filteredProducts = useMemo(() => {
    const keyword = (picking ? quickQuery : query).trim().toLowerCase();
    if (picking && !keyword) return [];
    return products.filter(p => {
      if (!picking) {
        if (selectedCat && String(p.category_id) !== selectedCat) return false;
        if (stockFilter === "in" && Number(p.stock_quantity) <= 0) return false;
        if (stockFilter === "out" && Number(p.stock_quantity) > 0) return false;
      }
      if (!keyword) return true;
      return (
        p.product_name.toLowerCase().includes(keyword) ||
        p.sku.toLowerCase().includes(keyword) ||
        (p.barcode && p.barcode.toLowerCase().includes(keyword))
      );
    });
  }, [products, picking, quickQuery, query, selectedCat, stockFilter]);

  const addProduct = p => {
    if (Number(p.stock_quantity) <= (receiptByProduct.get(p.product_id)?.quantity || 0)) return;
    if (picking) {
      setQuickQuery("");
      quickInput.current?.focus();
    }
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

  const setQuantity = (productId, quantity) => {
    setSaleError("");
    setItems(prev => prev.map(item => item.product_id === productId
      ? { ...item, quantity: Math.min(item.stock, quantity) }
      : item
    ).filter(item => item.quantity > 0));
  };

  const removeItem = productId => {
    setItems(prev => prev.filter(x => x.product_id !== productId));
  };

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const maxPoints = Math.min(Number(member?.loyalty_points || 0), Math.floor(subtotal / 1000));
  useEffect(() => {
    if (phone && !member) return;
    setPointsToUse(value => Number(value) > maxPoints ? String(maxPoints) : value);
  }, [maxPoints, phone, member]);
  const points = Math.min(Number(pointsToUse), maxPoints);
  const pointsDiscount = points * 1000;
  const totalAmount = Math.max(0, subtotal - pointsDiscount);
  useEffect(() => {
    if (!items.length) setCashInput("");
  }, [items.length]);

  const isCash = paymentMethod === "CASH";
  const expectedEarn = Math.floor(totalAmount / 10000);
  const change = Number(cashInput) - totalAmount;
  const insufficientStock = items.some(item => item.quantity > item.stock);
  const canPay = !loading && !error && !insufficientStock && items.length > 0 && (!phone || member) && !submitting &&
    (!isCash || change >= 0);

  const handleCheckout = async () => {
    if (!confirming || !canPay) return;
    setSaleError("");
    setSubmitting(true);
    try {
      const sale = await post("/pos/sale", {
        cash_received: isCash ? Number(cashInput) : undefined,
        customer_id: member?.customer_id ?? null,
        items: items.map(({ product_id, name, price, quantity }) => ({
          product_id,
          name,
          price,
          quantity
        })),
        payment_method: paymentMethod,
        points_to_use: points
      });
      onPaid({
        ...sale,
        paid_at: sale.paid_at || new Date(),
        cashier: user.full_name,
        customer: member?.full_name || "Khách lẻ",
        phone: sale.phone ?? member?.phone,
        items, subtotal, discount: pointsDiscount,
        method: activeMethodLabel,
        cash: isCash ? Number(cashInput) : null
      });

    } catch (err) {
      setSaleError(err.message || "Không thể thanh toán hóa đơn.");
    } finally {
      setConfirming(false);
      setSubmitting(false);
    }
  };

  const activeMethodLabel =
    PAYMENT_METHODS.find(m => m.value === paymentMethod)?.label || "Tiền mặt";

  return (
    <>
    <div inert={confirming ? "" : undefined}>
    {children}
    <div className="grid-split">
      <Panel
        title="Danh mục bán tại quầy"

        flush
      >
        <TabsBar active={catalogTab} onChange={setCatalogTab} ariaLabel="Danh mục tại quầy"
          tabs={[
            { id: "picked", label: "Sản phẩm khách chọn", count: items.length },
            { id: "store", label: "Sản phẩm của siêu thị" }
          ]} />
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
              ref={quickInput}
              value={picking ? quickQuery : query}
              onChange={e => (picking ? setQuickQuery : setQuery)(e.target.value)}
              onKeyDown={e => {
                if (!picking || e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                const term = quickQuery.trim().toLowerCase();
                const exact = filteredProducts.find(p => [p.sku, p.barcode].some(v => v && v.toLowerCase() === term));
                const product = exact || (filteredProducts.length === 1 && filteredProducts[0]);
                if (product) addProduct(product);
              }}
            />
          </div>

          {!picking && (
            <select className="control" aria-label="Tình trạng tồn kho" value={stockFilter}
              style={{ marginBottom: 12 }} onChange={e => setStockFilter(e.target.value)}>
              <option value="all">Tất cả trạng thái tồn kho</option>
              <option value="in">Còn hàng</option>
              <option value="out">Hết hàng</option>
            </select>
          )}
          {!picking && categories.length > 0 && (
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
        ) : picking ? (
          <>
            {quickQuery.trim() && (
              <div className="pos-search-results">
                {!filteredProducts.length && <p className="text-secondary">Không tìm thấy sản phẩm.</p>}
                {filteredProducts.map(p => {
                  const stock = Number(p.stock_quantity);
                  const full = (receiptByProduct.get(p.product_id)?.quantity || 0) >= stock;
                  return (
                    <button key={p.product_id} type="button" disabled={full} onClick={() => addProduct(p)}>
                      <span className="pos-row-info">
                        <strong>{p.product_name}</strong>
                        <span className="cell-sub">{p.sku} · {money(p.sale_price)} · Tồn {formatNumber(stock)}</span>
                      </span>
                      <span>{!stock ? "Hết hàng" : full ? "Đã chọn tối đa" : "+ Thêm"}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {(!quickQuery.trim() || items.length > 0) && (
              <div className="pos-selected">
                {items.length === 0 ? (
                  <EmptyState
                    icon={<IconPos />}
                    title="Hóa đơn chưa có sản phẩm"
                    description="Tìm sản phẩm ở ô trên hoặc chọn từ danh mục của siêu thị."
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
                          <QuantityInput item={item} onChange={value => setQuantity(item.product_id, value)} />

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
              </div>
            )}
          </>
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            title="Không tìm thấy sản phẩm"
            description="Kiểm tra lại tên sản phẩm, mã SKU hoặc mã vạch."
          />
        ) : (
          <div className="pos-catalog-list">
            {filteredProducts.map(p => {
              const out = Number(p.stock_quantity) <= 0;
              const picked = receiptByProduct.get(p.product_id);
              return (
                <div className="pos-row" key={p.product_id}>
                  <div className="product-cell-wrap" style={{ flex: 1 }}>
                    <ProductCategoryVisual product={p} compact />
                    <div className="pos-row-info">
                      <div className="cell-primary">{p.product_name}</div>
                      <span className="cell-sub num">
                        <span className="mono">{p.sku}</span> · {money(p.sale_price)} · Tồn{" "}
                        {formatNumber(p.stock_quantity)}
                      </span>
                    </div>
                  </div>
                  {picked ? (
                    <QuantityInput item={picked} onChange={value => setQuantity(p.product_id, value)} />
                  ) : (
                    <Button size="sm" variant="secondary" disabled={out} onClick={() => addProduct(p)}
                      aria-label={`Thêm ${p.product_name} vào hóa đơn`}>
                      <IconPlus /> Thêm
                    </Button>
                  )}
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
            <Button variant="danger" className="pos-clear" size="sm" onClick={() => { setItems([]); changePhone(""); setCashInput(""); }}>
              Làm trống
            </Button>
          )
        }
      >
        <Alert>{saleError}</Alert>

        <form onSubmit={e => {
          e.preventDefault();
          if (canPay) setConfirming(true);
        }}>
          <div className="pos-meta">
            <div>Nhân viên lập hóa đơn<strong>{user.full_name}</strong></div>
            <div>Ngày lập<strong>{now.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} · {now.toLocaleDateString("vi-VN")}</strong></div>
          </div>
          <div className="pos-member">
            <div className="pos-line">
              <label htmlFor="pos-customer">Số điện thoại hội viên</label>
              {phone ? <button type="button" onClick={() => changePhone("")}>Xóa số</button> : <span>Khách lẻ</span>}
            </div>
            <div className="input-with-icon">
              <IconSearch className="input-lead-icon" />
              <input id="pos-customer" type="tel" inputMode="numeric" autoComplete="off"
                className="control num" placeholder="Nhập số điện thoại…"
                role="combobox" aria-autocomplete="list" aria-expanded={!!matches.length}
                aria-controls="pos-results" aria-activedescendant={highlight >= 0 ? 'match-' + highlight : undefined}
                value={phone}
                onChange={e => changePhone(e.target.value.replace(/\D/g, "").slice(0, 20))}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const selected = matches[highlight];
                    if (selected) changePhone(selected.phone, selected);
                  }
                  if (e.key === "Escape") changePhone("");
                  if (matches.length && ["ArrowUp", "ArrowDown"].includes(e.key)) {
                    e.preventDefault();
                    setHighlight(e.key === "ArrowDown" ? (highlight + 1) % matches.length
                      : highlight <= 0 ? matches.length - 1 : highlight - 1);
                  }
                }}
              />
            </div>
            <div role="status" className="cell-sub">{notice}</div>
            <div id="pos-results" role="listbox" hidden={!matches.length}>
              {matches.map((m, i) => (
                <button type="button" key={m.customer_id} id={'match-' + i}
                  role="option" aria-selected={i === highlight} className="pos-line"
                  onClick={() => changePhone(m.phone, m)}>
                  <strong>{m.full_name}</strong><span>{m.phone}</span>
                </button>
              ))}
            </div>
            {member && (
              <div className="pos-balance">
                <div className="pos-line" role="status">
                  <strong>{member.full_name}</strong>
                  <span>Hiện có {formatNumber(member.loyalty_points)} điểm</span>
                </div>
                <div className="pos-line">
                  <label htmlFor="pos-points">Sử dụng điểm</label>
                  <input id="pos-points" className="control num" inputMode="numeric"
                    onKeyDown={e => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      e.currentTarget.blur();
                    }}
                    placeholder="0" value={pointsToUse ? points : ""}
                    onChange={e => {
                      const digits = e.target.value.replace(/\D/g, "");
                      setPointsToUse(digits ? String(Math.min(Number(digits), maxPoints)) : "");
                    }} />
                  <button type="button" disabled={!maxPoints}
                    onClick={() => setPointsToUse(String(maxPoints))}>Tối đa</button>
                </div>
                <small>1 điểm = 1.000₫ · Dùng tối đa {formatNumber(maxPoints)} điểm</small>
              </div>
            )}
          </div>
          {insufficientStock && <Alert>Số lượng vượt tồn kho. Vui lòng điều chỉnh hóa đơn.</Alert>}
          <div className='pos-payment'>
            <Field label="Thanh toán" htmlFor="pos-method">
              <select
                id="pos-method"
                className="control"
                value={paymentMethod}
                onChange={e => { setPaymentMethod(e.target.value); setCashInput(""); }}
              >
                {PAYMENT_METHODS.map(m => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="cs-kv-row">
            <span className="text-secondary">Tổng tiền sản phẩm</span>
            <strong className="num">{money(subtotal)}</strong>
          </div>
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
          {member && (
            <div style={{ display: "grid", gap: 6, marginBottom: 14, color: "var(--brand-700)" }}>

              <div className="pos-line">Điểm tích dự kiến <strong>+{formatNumber(expectedEarn)} điểm</strong></div>
              <div className="pos-line">Tổng điểm dự kiến <strong>{formatNumber(Number(member.loyalty_points) - points + expectedEarn)} điểm</strong></div>
            </div>
          )}

          {isCash && (
            <div className="pos-cash">
              <div className="pos-line">
                <label htmlFor="pos-cash">Tiền khách đưa (₫)</label>
                <Button size="sm" variant="ghost" onClick={() => setCashInput(String(totalAmount))}>Đưa đủ</Button>
              </div>
              <input id="pos-cash" inputMode="numeric" autoComplete="off" className="control num"
                placeholder="0" value={cashInput ? formatNumber(Number(cashInput)) : ""}
                onChange={e => setCashInput(e.target.value.replace(/\D/g, "").slice(0, 15))} />
              <div className="pos-line" aria-live="polite">
                {cashInput && change < 0 ? "Còn thiếu" : "Tiền thừa trả khách"}
                <strong className={cashInput && change < 0 ? "pos-short" : ""}>
                  {cashInput || !totalAmount ? money(Math.abs(change)) : "—"}
                </strong>
              </div>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={!canPay}
            loading={submitting}
          >
            {submitting
              ? "Đang xử lý thanh toán…"
              : `Thanh toán (${activeMethodLabel})`}
          </Button>
        </form>
      </Panel>
    </div>
    </div>
    {confirming && (
      <Modal title="Xác nhận lập hóa đơn" size="sm" onClose={() => !submitting && setConfirming(false)}>
        <div className="pos-check">
          <div className="pos-line">Khách hàng <strong>{member?.full_name || "Khách lẻ"}</strong></div>
          <div className="pos-line">Thanh toán <strong>{activeMethodLabel}</strong></div>
          <div className="pos-line">Tổng tiền ({items.length} mặt hàng) <strong>{money(totalAmount)}</strong></div>
          {isCash && <>
            <div className="pos-line">Tiền khách đưa <strong>{money(cashInput)}</strong></div>
            <div className="pos-line">Tiền thừa trả khách <strong>{money(change)}</strong></div>
          </>}
        </div>
        <div className="form-actions">
          <Button autoFocus disabled={submitting} onClick={() => setConfirming(false)}>Hủy</Button>
          <Button variant="primary" loading={submitting} disabled={!canPay} onClick={handleCheckout}>Xác nhận</Button>
        </div>
      </Modal>
    )}

    </>
  );
}
