import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePageState } from "../lib/PageMemory";
import { ReceiptDialog, PAYMENT_METHODS } from "../components/ReceiptDialog";
import { BACKOFFICE_NAV_ITEMS } from "../components/shells/BackofficeShell";
import { get, post } from "../lib/api";
import { formatNumber, getInitials, getUserRoles, money, ROLE_LABELS } from "../lib/format";
import {
  IconBarcode,
  IconChevronDown,
  IconChevronUp,
  IconClose,
  IconKeyboard,
  IconLogout,
  IconMaximize,
  IconMinimize,
  IconMinus,
  IconNote,
  IconPlus,
  IconPos,
  IconPrinter,
  IconSearch,
  IconTrash
} from "../components/Icons";
import {
  Alert,
  Button,
  ConfirmDialog,
  ErrorState,
  Field,
  Modal,
  ProductCategoryVisual,
  useToast
} from "../components/ui";

const POS_PAYMENT_OPTIONS = [
  { value: "CASH", label: "Tiền mặt" },
  { value: "BANK_TRANSFER", label: "Chuyển khoản QR" },
  { value: "CARD", label: "Thẻ" }
];

const STANDARD_BILLS = [10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 5000000];

function getCashSuggestions(amount) {
  const target = Math.max(0, Math.round(Number(amount) || 0));
  if (target <= 0) return [50000, 100000, 200000, 500000];

  const picked = [];
  const pushUnique = val => {
    if (val >= target && !picked.includes(val) && picked.length < 4) {
      picked.push(val);
    }
  };

  pushUnique(target);
  pushUnique(Math.ceil(target / 10000) * 10000);
  pushUnique(Math.ceil(target / 50000) * 50000);
  pushUnique(Math.ceil(target / 100000) * 100000);

  for (const bill of STANDARD_BILLS) {
    if (bill > target) pushUnique(bill);
  }

  let step = Math.ceil(target / 500000) * 500000;
  while (picked.length < 4) {
    step += 500000;
    pushUnique(step);
  }

  return picked.sort((a, b) => a - b);
}

function formatPosDateTime(date) {
  const time = date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const day = date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
  return `${time} - ${day}`;
}

function QuantityInput({ item, onChange }) {
  const [empty, setEmpty] = useState(false);
  const { name, quantity, stock } = item;
  return (
    <div className="pos-qty-stepper">
      <button
        type="button"
        aria-label={`Giảm số lượng ${name}`}
        onClick={() => onChange(quantity - 1)}
      >
        <IconMinus />
      </button>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={`Số lượng ${name}`}
        value={empty ? "" : quantity}
        disabled={stock <= 0}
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
        }}
      />
      <button
        type="button"
        disabled={quantity >= stock}
        aria-label={`Tăng số lượng ${name}`}
        onClick={() => onChange(quantity + 1)}
      >
        <IconPlus />
      </button>
    </div>
  );
}

function newInvoice(id) {
  return {
    id,
    items: [],
    quickQuery: "",
    phone: "",
    pointsToUse: "",
    paymentMethod: "CASH",
    cashInput: "",
    note: ""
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

function QuickRegisterMemberModal({ initialPhone = "", onClose, onCreated }) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState(initialPhone);
  const [password, setPassword] = useState("123456");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  const handleSubmit = async e => {
    e.preventDefault();
    const cleanPhone = phone.replace(/\D/g, "");
    if (!fullName.trim()) {
      setErr("Vui lòng nhập họ và tên hội viên.");
      return;
    }
    if (cleanPhone.length < 9 || cleanPhone.length > 15) {
      setErr("Số điện thoại cần từ 9 đến 15 chữ số.");
      return;
    }
    if (password.length < 6) {
      setErr("Mật khẩu tối thiểu 6 ký tự.");
      return;
    }
    setSubmitting(true);
    setErr("");
    try {
      const data = await post("/auth/register", {
        full_name: fullName.trim(),
        phone: cleanPhone,
        password
      });
      onCreated({
        customer_id: data.user.user_id,
        full_name: data.user.full_name,
        phone: data.user.phone || cleanPhone,
        loyalty_points: 0
      });
    } catch (error) {
      setErr(error.message || "Không thể tạo hội viên mới.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title="Thêm nhanh hội viên" size="sm" onClose={() => !submitting && onClose()}>
      <Alert>{err}</Alert>
      <form onSubmit={handleSubmit}>
        <Field label="Họ và tên" htmlFor="pos-new-member-name" required>
          <input
            id="pos-new-member-name"
            className="control"
            autoFocus
            placeholder="Ví dụ: Nguyễn Văn A"
            value={fullName}
            onChange={e => setFullName(e.target.value)}
            required
          />
        </Field>
        <Field label="Số điện thoại" htmlFor="pos-new-member-phone" required>
          <input
            id="pos-new-member-phone"
            type="tel"
            inputMode="numeric"
            className="control num"
            placeholder="09xxxxxxxx"
            value={phone}
            onChange={e => setPhone(e.target.value.replace(/\D/g, "").slice(0, 15))}
            required
          />
        </Field>
        <Field
          label="Mật khẩu tạm"
          htmlFor="pos-new-member-pw"
          hint="Tối thiểu 6 ký tự để khách hàng đăng nhập tra cứu điểm."
          required
        >
          <input
            id="pos-new-member-pw"
            type="text"
            className="control"
            value={password}
            onChange={e => setPassword(e.target.value)}
            minLength={6}
            required
          />
        </Field>
        <div className="form-actions">
          <Button disabled={submitting} onClick={onClose}>Hủy</Button>
          <Button type="submit" variant="primary" loading={submitting}>
            Tạo hội viên
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function PosPage({ user, onNav, onLogout }) {
  const [state, setState] = usePageState("PosPage.invoices", () => ({
    drafts: [newInvoice(1)],
    active: 1,
    next: 2
  }));
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [closing, setClosing] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const { drafts, active } = state;
  const draft = drafts.find(item => item.id === active) || drafts[0];

  const loadProducts = useCallback(async (signal) => {
    try {
      setLoadingProducts(true);
      setCatalogError("");
      const data = await get("/products?status=ACTIVE&limit=100");
      const catalog = [...(data.items || [])];
      for (let page = 2; catalog.length < data.total; page++) {
        const next = await get(`/products?status=ACTIVE&limit=100&page=${page}`);
        if (!next.items.length) break;
        catalog.push(...next.items);
      }
      if (signal?.aborted) return;
      setProducts(catalog);
      setState(prev => {
        let changed = false;
        const nextDrafts = prev.drafts.map(inv => {
          if (!inv.items.length) return inv;
          let invChanged = false;
          const nextItems = inv.items.map(item => {
            const current = catalog.find(p => p.product_id === item.product_id);
            const updated = current
              ? {
                  ...item,
                  name: current.product_name,
                  sku: current.sku,
                  unit: current.unit,
                  price: Number(current.sale_price),
                  stock: Number(current.stock_quantity)
                }
              : { ...item, stock: 0 };
            if (
              updated.name !== item.name ||
              updated.sku !== item.sku ||
              updated.unit !== item.unit ||
              updated.price !== item.price ||
              updated.stock !== item.stock
            ) {
              invChanged = true;
            }
            return updated;
          });
          if (!invChanged) return inv;
          changed = true;
          return { ...inv, items: nextItems };
        });
        return changed ? { ...prev, drafts: nextDrafts } : prev;
      });
    } catch (err) {
      if (!signal?.aborted) {
        setCatalogError(err.message || "Không thể tải danh mục sản phẩm tại quầy.");
      }
    } finally {
      if (!signal?.aborted) setLoadingProducts(false);
    }
  }, [setState]);

  useEffect(() => {
    const controller = new AbortController();
    loadProducts(controller.signal);
    return () => controller.abort();
  }, [loadProducts]);

  const update = useCallback(
    (field, value) => {
      setState(prev => {
        const index = prev.drafts.findIndex(item => item.id === active);
        if (index < 0) return prev;
        const invoice = prev.drafts[index];
        const next = typeof value === "function" ? value(invoice[field]) : value;
        if (Object.is(next, invoice[field])) return prev;
        const nextDrafts = [...prev.drafts];
        nextDrafts[index] = { ...invoice, [field]: next };
        return { ...prev, drafts: nextDrafts };
      });
    },
    [active, setState]
  );

  const addInvoice = useCallback(() => {
    setState(prev => ({
      drafts: [...prev.drafts, newInvoice(prev.next)],
      active: prev.next,
      next: prev.next + 1
    }));
  }, [setState]);

  const selectInvoice = useCallback(
    id => setState(prev => ({ ...prev, active: id })),
    [setState]
  );

  const remove = useCallback(
    id => {
      setState(prev => closeInvoice(prev, id));
      setClosing(null);
    },
    [setState]
  );

  const requestCloseInvoice = useCallback(
    item => {
      if (item.items.length || item.phone || item.cashInput || item.note) {
        setClosing(item.id);
      } else {
        remove(item.id);
      }
    },
    [remove]
  );

  const handlePaid = useCallback(
    sale => {
      setReceipt(sale);
      remove(active);
      loadProducts();
    },
    [active, remove, loadProducts]
  );

  const hasParentModal = Boolean(receipt || closing || showShortcuts);

  return (
    <>
      <div className="pos-screen-host" inert={hasParentModal ? "" : undefined}>
        <InvoiceEditor
          key={draft.id}
          user={user}
          draft={draft}
          drafts={drafts}
          activeId={active}
          products={products}
          loadingProducts={loadingProducts}
          catalogError={catalogError}
          onReloadProducts={() => loadProducts()}
          update={update}
          onSelectInvoice={selectInvoice}
          onAddInvoice={addInvoice}
          onCloseInvoice={requestCloseInvoice}
          onPaid={handlePaid}
          onNav={onNav}
          onLogout={onLogout}
          onOpenShortcuts={() => setShowShortcuts(true)}
          parentModalOpen={hasParentModal}
        />
      </div>

      {closing && (
        <ConfirmDialog
          title={`Đóng hóa đơn ${closing}?`}
          description="Hóa đơn chưa thanh toán. Nếu đóng, bạn sẽ mất các sản phẩm và thông tin đã nhập trong hóa đơn này."
          confirmLabel="Đóng hóa đơn"
          cancelLabel="Giữ lại"
          onClose={() => setClosing(null)}
          onConfirm={() => remove(closing)}
        />
      )}

      {receipt && <ReceiptDialog sale={receipt} onClose={() => setReceipt(null)} />}

      {showShortcuts && (
        <Modal title="Phím tắt bán hàng (POS)" size="sm" onClose={() => setShowShortcuts(false)}>
          <div className="pos-shortcut-list">
            <div className="pos-shortcut-row">
              <span>Mở hướng dẫn phím tắt</span>
              <kbd>F1</kbd>
            </div>
            <div className="pos-shortcut-row">
              <span>Quét mã vạch / Tìm sản phẩm</span>
              <kbd>F3</kbd>
            </div>
            <div className="pos-shortcut-row">
              <span>Tìm kiếm hội viên / Nhập điểm</span>
              <kbd>F4</kbd>
            </div>
            <div className="pos-shortcut-row">
              <span>Xem trước & In tạm tính</span>
              <kbd>F8</kbd>
            </div>
            <div className="pos-shortcut-row">
              <span>Thanh toán hóa đơn</span>
              <kbd>F9</kbd>
            </div>
            <div className="pos-shortcut-row">
              <span>Đóng danh sách gợi ý / hộp thoại</span>
              <kbd>Esc</kbd>
            </div>
          </div>
          <div className="form-actions">
            <Button variant="primary" onClick={() => setShowShortcuts(false)}>
              Đã hiểu
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

// Remount only the active editor so transient dialogs and member lookups stay isolated.
function InvoiceEditor({
  user,
  draft,
  drafts,
  activeId,
  products,
  loadingProducts,
  catalogError,
  onReloadProducts,
  update,
  onSelectInvoice,
  onAddInvoice,
  onCloseInvoice,
  onPaid,
  onNav,
  onLogout,
  onOpenShortcuts,
  parentModalOpen
}) {
  const toast = useToast();
  const [items, setItems] = useInvoiceField(draft, update, "items");
  const [quickQuery, setQuickQuery] = useInvoiceField(draft, update, "quickQuery");
  const [phone, setPhone] = useInvoiceField(draft, update, "phone");
  const [pointsToUse, setPointsToUse] = useInvoiceField(draft, update, "pointsToUse");
  const [paymentMethod, setPaymentMethod] = useInvoiceField(draft, update, "paymentMethod");
  const [cashInput, setCashInput] = useInvoiceField(draft, update, "cashInput");
  const [note, setNote] = useInvoiceField(draft, update, "note");

  const [member, setMember] = useState(null);
  const [matches, setMatches] = useState([]);
  const [notice, setNotice] = useState("");
  const [memberHighlight, setMemberHighlight] = useState(-1);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchHighlight, setSearchHighlight] = useState(0);
  const [quickSelectOpen, setQuickSelectOpen] = useState(true);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const [now, setNow] = useState(() => new Date());

  const [confirming, setConfirming] = useState(false);
  const [provisional, setProvisional] = useState(null);
  const [showAddMember, setShowAddMember] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saleError, setSaleError] = useState("");

  const searchInputRef = useRef(null);
  const searchWrapRef = useRef(null);
  const memberInputRef = useRef(null);
  const pointsInputRef = useRef(null);
  const cashInputRef = useRef(null);
  const adminMenuRef = useRef(null);
  const activeTabRef = useRef(null);

  const safeNote = note || "";

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    const onDocMouseDown = event => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target)) {
        setSearchOpen(false);
      }
      if (adminMenuRef.current && !adminMenuRef.current.contains(event.target)) {
        setAdminMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  const changePhone = useCallback(
    (value, selected = null) => {
      setPhone(value);
      setMember(selected);
      setMatches([]);
      setMemberHighlight(-1);
      setPointsToUse("");
      setSaleError("");
      setNotice(
        value && !selected
          ? value.length < 3
            ? "Nhập ít nhất 3 chữ số để tìm hội viên."
            : "Đang tìm hội viên…"
          : ""
      );
    },
    [setPhone, setPointsToUse]
  );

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

  const productById = useMemo(() => {
    const map = new Map();
    for (const p of products) map.set(p.product_id, p);
    return map;
  }, [products]);

  const receiptByProduct = useMemo(() => {
    const map = new Map();
    for (const item of items) map.set(item.product_id, item);
    return map;
  }, [items]);

  const searchMatches = useMemo(() => {
    const keyword = (quickQuery || "").trim().toLowerCase();
    if (!keyword) return [];
    return products.filter(
      p =>
        p.product_name.toLowerCase().includes(keyword) ||
        p.sku.toLowerCase().includes(keyword) ||
        (p.barcode && p.barcode.toLowerCase().includes(keyword))
    );
  }, [products, quickQuery]);

  useEffect(() => {
    setSearchHighlight(0);
  }, [quickQuery]);

  const addProduct = useCallback(
    (p, fromSearch = false) => {
      const stock = Number(p.stock_quantity || 0);
      const currentQty = receiptByProduct.get(p.product_id)?.quantity || 0;
      if (stock <= currentQty) {
        if (fromSearch) {
          toast.error(stock <= 0 ? "Sản phẩm đã hết hàng." : "Đã đạt số lượng tồn kho tối đa.");
        }
        return;
      }

      if (fromSearch) {
        setQuickQuery("");
        setSearchOpen(false);
        searchInputRef.current?.focus();
      }
      setSaleError("");
      setItems(prev => {
        const existing = prev.find(x => x.product_id === p.product_id);
        if (existing) {
          return prev.map(x =>
            x.product_id === p.product_id
              ? {
                  ...x,
                  sku: p.sku || x.sku,
                  unit: p.unit || x.unit,
                  stock,
                  quantity: Math.min(stock || 999, x.quantity + 1)
                }
              : x
          );
        }
        return [
          ...prev,
          {
            product_id: p.product_id,
            sku: p.sku || "",
            unit: p.unit || "",
            name: p.product_name,
            price: Number(p.sale_price),
            stock: stock || 999,
            quantity: 1
          }
        ];
      });
    },
    [receiptByProduct, setItems, setQuickQuery, toast]
  );

  const setQuantity = useCallback(
    (productId, quantity) => {
      setSaleError("");
      setItems(prev =>
        prev
          .map(item =>
            item.product_id === productId
              ? { ...item, quantity: Math.min(item.stock, quantity) }
              : item
          )
          .filter(item => item.quantity > 0)
      );
    },
    [setItems]
  );

  const removeItem = useCallback(
    productId => {
      setSaleError("");
      setItems(prev => prev.filter(x => x.product_id !== productId));
    },
    [setItems]
  );

  const clearCurrentInvoice = useCallback(() => {
    setItems([]);
    changePhone("");
    setCashInput("");
    setNote("");
    setSaleError("");
  }, [setItems, changePhone, setCashInput, setNote]);

  const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const maxPoints = Math.min(Number(member?.loyalty_points || 0), Math.floor(subtotal / 1000));

  useEffect(() => {
    if (phone && !member) return;
    setPointsToUse(value => (Number(value) > maxPoints ? String(maxPoints) : value));
  }, [maxPoints, phone, member, setPointsToUse]);

  const points = Math.min(Number(pointsToUse || 0), maxPoints);
  const pointsDiscount = points * 1000;
  const totalAmount = Math.max(0, subtotal - pointsDiscount);

  useEffect(() => {
    if (!items.length) setCashInput("");
  }, [items.length, setCashInput]);

  const isCash = paymentMethod === "CASH";
  const expectedEarn = Math.floor(totalAmount / 10000);
  const change = Number(cashInput || 0) - totalAmount;
  const insufficientStock = items.some(item => item.quantity > item.stock);
  const canPay =
    !loadingProducts &&
    !catalogError &&
    !insufficientStock &&
    items.length > 0 &&
    (!phone || Boolean(member)) &&
    !submitting &&
    (!isCash || change >= 0);

  const activeMethodLabel =
    POS_PAYMENT_OPTIONS.find(m => m.value === paymentMethod)?.label ||
    PAYMENT_METHODS.find(m => m.value === paymentMethod)?.label ||
    "Tiền mặt";

  const cashSuggestions = useMemo(() => getCashSuggestions(totalAmount), [totalAmount]);

  const openProvisionalPrint = useCallback(() => {
    if (!items.length) {
      toast.error("Chưa có sản phẩm để in phiếu tạm.");
      return;
    }
    setProvisional({
      order_code: `TAM-HD${draft.id}`,
      paid_at: new Date(),
      cashier: user.full_name,
      customer: member?.full_name || "Khách lẻ",
      phone: member?.phone || null,
      note: safeNote.trim() || null,
      items,
      subtotal,
      discount: pointsDiscount,
      total: totalAmount,
      method: activeMethodLabel,
      cash: isCash && cashInput ? Number(cashInput) : null
    });
  }, [
    items,
    draft.id,
    user.full_name,
    member,
    safeNote,
    subtotal,
    pointsDiscount,
    totalAmount,
    activeMethodLabel,
    isCash,
    cashInput,
    toast
  ]);

  const handleCheckout = useCallback(async () => {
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
        note: safeNote.trim() || null,
        items,
        subtotal,
        discount: pointsDiscount,
        method: activeMethodLabel,
        cash: isCash ? Number(cashInput) : null
      });
    } catch (err) {
      setSaleError(err.message || "Không thể thanh toán hóa đơn.");
    } finally {
      setConfirming(false);
      setSubmitting(false);
    }
  }, [
    confirming,
    canPay,
    isCash,
    cashInput,
    member,
    items,
    paymentMethod,
    points,
    onPaid,
    user.full_name,
    safeNote,
    subtotal,
    pointsDiscount,
    activeMethodLabel
  ]);

  const triggerPayment = useCallback(() => {
    if (canPay) {
      setConfirming(true);
      return;
    }
    if (!items.length) {
      searchInputRef.current?.focus();
      toast.error("Vui lòng thêm sản phẩm trước khi thanh toán.");
    } else if (isCash && change < 0) {
      cashInputRef.current?.focus();
      cashInputRef.current?.select();
      toast.error("Vui lòng nhập đủ tiền khách đưa.");
    } else if (phone && !member) {
      memberInputRef.current?.focus();
      toast.error("Vui lòng chọn hội viên hoặc xóa số để bán cho khách lẻ.");
    }
  }, [canPay, items.length, isCash, change, phone, member, toast]);

  // Global keyboard shortcuts: F1, F3, F4, F8, F9
  useEffect(() => {
    const onKeyDown = e => {
      if (parentModalOpen || showAddMember) return;

      if (e.key === "F1") {
        e.preventDefault();
        if (!confirming && !provisional) onOpenShortcuts();
        return;
      }
      if (e.key === "F3") {
        e.preventDefault();
        if (!confirming && !provisional) {
          setAdminMenuOpen(false);
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
          if ((quickQuery || "").trim()) setSearchOpen(true);
        }
        return;
      }
      if (e.key === "F4") {
        e.preventDefault();
        if (!confirming && !provisional) {
          setAdminMenuOpen(false);
          if (memberInputRef.current) {
            memberInputRef.current.focus();
            memberInputRef.current.select();
          } else if (pointsInputRef.current) {
            pointsInputRef.current.focus();
            pointsInputRef.current.select();
          }
        }
        return;
      }
      if (e.key === "F8") {
        e.preventDefault();
        if (provisional) {
          window.print();
        } else if (!confirming) {
          openProvisionalPrint();
        }
        return;
      }
      if (e.key === "F9") {
        e.preventDefault();
        if (provisional) return;
        if (confirming) {
          if (canPay && !submitting) handleCheckout();
        } else {
          triggerPayment();
        }
        return;
      }
      if (e.key === "Escape") {
        setAdminMenuOpen(false);
        setSearchOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    parentModalOpen,
    showAddMember,
    confirming,
    provisional,
    quickQuery,
    canPay,
    submitting,
    onOpenShortcuts,
    openProvisionalPrint,
    handleCheckout,
    triggerPayment
  ]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const roles = getUserRoles(user);
  const roleShortLabel = roles.includes("CASHIER")
    ? "Thu ngân"
    : roles.map(r => ROLE_LABELS[r] || r).join(" · ");

  const adminNavItems = useMemo(
    () =>
      BACKOFFICE_NAV_ITEMS.filter(
        item => item.id !== "pos" && item.roles.some(r => roles.includes(r))
      ),
    [roles]
  );

  const hasClearableData = Boolean(items.length || phone || cashInput || safeNote.trim());
  const localModalOpen = Boolean(confirming || provisional || showAddMember);

  return (
    <>
      <div className="pos-screen" inert={localModalOpen ? "" : undefined}>
        {/* ================= TOP BAR + INVOICE TABS ================= */}
        <header className="pos-topbar">
          <div className="pos-topbar-main">
            {/* Brand */}
            <div className="pos-brand" translate="no">
              <span className="pos-brand-mark" aria-hidden="true">D</span>
              <span className="pos-brand-name">DELI POS</span>
            </div>

            {/* Wide Product / Barcode Search */}
            <div className="pos-search-wrap" ref={searchWrapRef}>
              <div className="pos-search-box">
                <IconSearch className="pos-search-icon" />
                <label htmlFor="pos-search" className="sr-only">
                  Quét mã vạch hoặc tìm sản phẩm (F3)
                </label>
                <input
                  id="pos-search"
                  ref={searchInputRef}
                  type="text"
                  autoComplete="off"
                  className="pos-search-input"
                  placeholder="Quét mã vạch hoặc tìm sản phẩm (F3)"
                  value={quickQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={e => {
                    setQuickQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={e => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Escape") {
                      setSearchOpen(false);
                      setQuickQuery("");
                      return;
                    }
                    if (e.key === "ArrowDown" && searchMatches.length) {
                      e.preventDefault();
                      setSearchOpen(true);
                      setSearchHighlight(prev => (prev + 1) % searchMatches.length);
                      return;
                    }
                    if (e.key === "ArrowUp" && searchMatches.length) {
                      e.preventDefault();
                      setSearchOpen(true);
                      setSearchHighlight(prev => (prev <= 0 ? searchMatches.length - 1 : prev - 1));
                      return;
                    }
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const term = (quickQuery || "").trim().toLowerCase();
                      if (!term) return;
                      const exact = searchMatches.find(p =>
                        [p.sku, p.barcode].some(v => v && v.toLowerCase() === term)
                      );
                      const highlighted =
                        searchMatches[searchHighlight] || searchMatches[0];
                      const picked = exact || highlighted;
                      if (picked) addProduct(picked, true);
                    }
                  }}
                />
                {quickQuery && (
                  <button
                    type="button"
                    className="pos-search-clear"
                    aria-label="Xóa từ khóa tìm sản phẩm"
                    onClick={() => {
                      setQuickQuery("");
                      searchInputRef.current?.focus();
                    }}
                  >
                    <IconClose />
                  </button>
                )}
                <span className="pos-search-barcode" aria-hidden="true">
                  <IconBarcode />
                </span>
              </div>

              {searchOpen && (quickQuery || "").trim() && (
                <div className="pos-search-dropdown" role="listbox" aria-label="Kết quả tìm sản phẩm">
                  {!searchMatches.length ? (
                    <div className="pos-search-empty">Không tìm thấy sản phẩm phù hợp.</div>
                  ) : (
                    searchMatches.slice(0, 12).map((p, idx) => {
                      const stock = Number(p.stock_quantity || 0);
                      const pickedQty = receiptByProduct.get(p.product_id)?.quantity || 0;
                      const full = pickedQty >= stock;
                      return (
                        <button
                          key={p.product_id}
                          type="button"
                          role="option"
                          aria-selected={idx === searchHighlight}
                          className={`pos-search-option ${idx === searchHighlight ? "is-active" : ""}`}
                          disabled={full}
                          onMouseDown={e => e.preventDefault()}
                          onMouseEnter={() => setSearchHighlight(idx)}
                          onClick={() => addProduct(p, true)}
                        >
                          <div className="pos-search-option-thumb">
                            <ProductCategoryVisual product={p} compact />
                          </div>
                          <div className="pos-search-option-info">
                            <div className="pos-search-option-name">{p.product_name}</div>
                            <div className="pos-search-option-meta num">
                              <span className="mono">{p.sku}</span>
                              {p.unit ? ` · ${p.unit}` : ""} · Tồn {formatNumber(stock)}
                            </div>
                          </div>
                          <div className="pos-search-option-right num">
                            <strong>{money(p.sale_price)}</strong>
                            <span className={full ? "pos-tag-muted" : "pos-tag-add"}>
                              {!stock ? "Hết hàng" : full ? "Đã tối đa" : "+ Thêm"}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Right Utilities */}
            <div className="pos-topbar-actions">
              <button
                type="button"
                className="pos-top-btn"
                onClick={onOpenShortcuts}
                title="Phím tắt bán hàng (F1)"
              >
                <IconKeyboard />
                <span>/F1</span>
              </button>

              <button
                type="button"
                className="pos-top-btn"
                onClick={() => {
                  if (items.length) openProvisionalPrint();
                  else toast.success("Máy in hóa đơn đã sẵn sàng.");
                }}
                title="Trạng thái máy in"
              >
                <IconPrinter />
                <span className="pos-top-btn-label">Sẵn sàng</span>
              </button>

              <button
                type="button"
                className="pos-top-btn pos-top-icon-btn"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
                title={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
              >
                {isFullscreen ? <IconMinimize /> : <IconMaximize />}
              </button>

              <div className="pos-cashier-badge" title={`${user.full_name} · ${roleShortLabel}`}>
                {user.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt=""
                    className="pos-cashier-avatar-img"
                  />
                ) : (
                  <span className="pos-cashier-avatar" aria-hidden="true">
                    {getInitials(user.full_name)}
                  </span>
                )}
                <div className="pos-cashier-meta">
                  <span className="pos-cashier-name">{user.full_name}</span>
                  <span className="pos-cashier-role">{roleShortLabel}</span>
                </div>
              </div>

              <div className="pos-admin-wrap" ref={adminMenuRef}>
                <button
                  type="button"
                  className={`pos-top-btn pos-admin-btn ${adminMenuOpen ? "is-open" : ""}`}
                  aria-expanded={adminMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setAdminMenuOpen(v => !v)}
                >
                  <span>Quản trị</span>
                  <IconChevronDown className="pos-admin-chevron" />
                </button>

                {adminMenuOpen && (
                  <div className="pos-admin-menu" role="menu">
                    {adminNavItems.map(item => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          className="pos-admin-item"
                          onClick={() => {
                            setAdminMenuOpen(false);
                            onNav?.(item.id);
                          }}
                        >
                          <Icon />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                    <div className="pos-admin-divider" role="separator" />
                    <button
                      type="button"
                      role="menuitem"
                      className="pos-admin-item is-danger"
                      onClick={() => {
                        setAdminMenuOpen(false);
                        onLogout?.();
                      }}
                    >
                      <IconLogout />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Browser-style Invoice Tabs */}
          <div className="pos-tabstrip" role="tablist" aria-label="Danh sách hóa đơn treo">
            <div className="pos-tabstrip-list">
              {drafts.map(item => {
                const isActive = item.id === activeId;
                const count = item.items.reduce((s, x) => s + x.quantity, 0);
                return (
                  <div
                    key={item.id}
                    ref={isActive ? activeTabRef : null}
                    className={`pos-tab ${isActive ? "is-active" : ""}`}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className="pos-tab-trigger"
                      onClick={() => onSelectInvoice(item.id)}
                    >
                      <span>Hóa đơn {item.id}</span>
                      {count > 0 && <span className="pos-tab-count num">{count}</span>}
                    </button>
                    <button
                      type="button"
                      className="pos-tab-close"
                      aria-label={`Đóng hóa đơn ${item.id}`}
                      onClick={e => {
                        e.stopPropagation();
                        onCloseInvoice(item);
                      }}
                    >
                      <IconClose />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                className="pos-tab-add"
                aria-label="Tạo hóa đơn mới"
                title="Tạo hóa đơn mới"
                onClick={onAddInvoice}
              >
                <IconPlus />
              </button>
            </div>
          </div>
        </header>

        {/* ================= MAIN 2-COLUMN WORKSPACE ================= */}
        <div className="pos-workspace">
          {/* LEFT COLUMN (~64%): Dense Line-Item Table */}
          <section className="pos-left-pane" aria-label="Danh sách sản phẩm trong hóa đơn">
            {catalogError ? (
              <div className="pos-table-state">
                <ErrorState message={catalogError} onRetry={onReloadProducts} />
              </div>
            ) : (
              <div className="pos-table-scroll">
                <table className="pos-table">
                  <thead>
                    <tr>
                      <th className="pos-col-del"><span className="sr-only">Xóa</span></th>
                      <th className="pos-col-stt">STT</th>
                      <th className="pos-col-sku">Mã SKU</th>
                      <th className="pos-col-name">Tên sản phẩm</th>
                      <th className="pos-col-unit">ĐVT</th>
                      <th className="pos-col-qty">SL</th>
                      <th className="pos-col-price">Đơn giá</th>
                      <th className="pos-col-total">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.length === 0 ? (
                      <tr className="pos-empty-row">
                        <td colSpan={8}>
                          <div className="pos-table-empty">
                            <span className="pos-table-empty-icon">
                              <IconPos />
                            </span>
                            <strong>Hóa đơn {draft.id} chưa có sản phẩm</strong>
                            <span>
                              Quét mã vạch, tìm sản phẩm ở thanh trên (<kbd>F3</kbd>) hoặc bấm chọn nhanh ở cột bên phải.
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      items.map((item, idx) => {
                        const catalogItem = productById.get(item.product_id);
                        const sku = item.sku || catalogItem?.sku || "—";
                        const unit = item.unit || catalogItem?.unit || "—";
                        const overStock = item.quantity > item.stock;
                        return (
                          <tr
                            key={item.product_id}
                            className={overStock ? "pos-row-warning" : undefined}
                          >
                            <td className="pos-col-del">
                              <button
                                type="button"
                                className="pos-del-btn"
                                aria-label={`Xóa ${item.name}`}
                                onClick={() => removeItem(item.product_id)}
                              >
                                <IconTrash />
                              </button>
                            </td>
                            <td className="pos-col-stt num">{idx + 1}</td>
                            <td className="pos-col-sku mono">{sku}</td>
                            <td className="pos-col-name">
                              <span className="pos-item-name">{item.name}</span>
                              {overStock && (
                                <span className="pos-stock-warn">
                                  Vượt tồn (còn {formatNumber(item.stock)})
                                </span>
                              )}
                            </td>
                            <td className="pos-col-unit">{unit}</td>
                            <td className="pos-col-qty">
                              <QuantityInput
                                item={item}
                                onChange={value => setQuantity(item.product_id, value)}
                              />
                            </td>
                            <td className="pos-col-price num">{formatNumber(item.price)}</td>
                            <td className="pos-col-total num">
                              {formatNumber(item.price * item.quantity)} ₫
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Fixed Footer inside Left Column */}
            <div className="pos-left-footer">
              <div className="pos-note-wrap">
                <IconNote className="pos-note-icon" />
                <label htmlFor="pos-order-note" className="sr-only">
                  Ghi chú đơn hàng
                </label>
                <input
                  id="pos-order-note"
                  type="text"
                  className="pos-note-input"
                  placeholder="Ghi chú đơn hàng..."
                  maxLength={180}
                  value={safeNote}
                  onChange={e => setNote(e.target.value)}
                />
              </div>

              <div className="pos-left-summary">
                <span className="pos-left-stat">
                  Tổng số lượng: <strong className="num">{formatNumber(totalQty)}</strong>
                </span>
                <span className="pos-left-dot" aria-hidden="true">·</span>
                <span className="pos-left-stat">
                  Tổng tiền hàng: <strong className="num">{money(subtotal)}</strong>
                </span>
                {hasClearableData && (
                  <button
                    type="button"
                    className="pos-clear-btn"
                    onClick={clearCurrentInvoice}
                    title="Xóa toàn bộ sản phẩm và thông tin hóa đơn hiện tại"
                  >
                    Làm trống
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN (~36%): Member + Quick Select + Payment */}
          <aside className="pos-right-pane" aria-label="Hội viên, chọn nhanh và thanh toán">
            {/* Upper Box: Member + Quick Select */}
            <div className={`pos-card pos-upper-card ${quickSelectOpen ? "" : "is-collapsed"}`}>
              {/* 1. Member Lookup Block */}
              <div className="pos-member-block">
                {member ? (
                  <div className="pos-member-selected" role="status">
                    <div className="pos-member-selected-info">
                      <strong className="pos-member-name">{member.full_name}</strong>
                      <span className="pos-member-phone num">{member.phone}</span>
                      <span className="pos-member-pts num">
                        {formatNumber(member.loyalty_points)} điểm
                      </span>
                    </div>
                    <div className="pos-member-selected-right">
                      <span className="pos-invoice-time num">{formatPosDateTime(now)}</span>
                      <button
                        type="button"
                        className="pos-member-remove"
                        aria-label="Bỏ chọn hội viên về Khách lẻ"
                        title="Bỏ chọn hội viên"
                        onClick={() => changePhone("")}
                      >
                        <IconClose />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pos-member-row">
                    <div className="pos-member-input-wrap">
                      <IconSearch className="pos-member-search-icon" />
                      <label htmlFor="pos-customer" className="sr-only">
                        Tìm SĐT hoặc mã hội viên (F4)
                      </label>
                      <input
                        id="pos-customer"
                        ref={memberInputRef}
                        type="tel"
                        inputMode="numeric"
                        autoComplete="off"
                        className="pos-member-input num"
                        placeholder="Tìm SĐT hoặc mã hội viên (F4)"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded={Boolean(matches.length)}
                        aria-controls="pos-results"
                        aria-activedescendant={
                          memberHighlight >= 0 ? `match-${memberHighlight}` : undefined
                        }
                        value={phone}
                        onChange={e =>
                          changePhone(e.target.value.replace(/\D/g, "").slice(0, 20))
                        }
                        onKeyDown={e => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const selected = matches[memberHighlight] || matches[0];
                            if (selected) changePhone(selected.phone, selected);
                          }
                          if (e.key === "Escape") changePhone("");
                          if (matches.length && ["ArrowUp", "ArrowDown"].includes(e.key)) {
                            e.preventDefault();
                            setMemberHighlight(
                              e.key === "ArrowDown"
                                ? (memberHighlight + 1) % matches.length
                                : memberHighlight <= 0
                                  ? matches.length - 1
                                  : memberHighlight - 1
                            );
                          }
                        }}
                      />
                      {phone && (
                        <button
                          type="button"
                          className="pos-member-clear-text"
                          aria-label="Xóa số điện thoại"
                          onClick={() => changePhone("")}
                        >
                          <IconClose />
                        </button>
                      )}

                      {matches.length > 0 && (
                        <div id="pos-results" className="pos-member-dropdown" role="listbox">
                          {matches.map((m, i) => (
                            <button
                              type="button"
                              key={m.customer_id}
                              id={`match-${i}`}
                              role="option"
                              aria-selected={i === memberHighlight}
                              className={`pos-member-option ${i === memberHighlight ? "is-active" : ""}`}
                              onClick={() => changePhone(m.phone, m)}
                            >
                              <span className="pos-member-option-name">{m.full_name}</span>
                              <span className="pos-member-option-meta num">
                                {m.phone} · {formatNumber(m.loyalty_points)}đ
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className="pos-member-add-btn"
                      aria-label="Thêm hội viên mới"
                      title="Thêm nhanh hội viên mới"
                      onClick={() => setShowAddMember(true)}
                    >
                      <IconPlus />
                    </button>

                    <div className="pos-guest-meta">
                      <span className="pos-guest-label">Khách lẻ</span>
                      <span className="pos-invoice-time num">{formatPosDateTime(now)}</span>
                    </div>
                  </div>
                )}

                {notice && (
                  <div role="status" className="pos-member-notice">
                    {notice}
                  </div>
                )}
              </div>

              {/* 2. Quick Select Products Block */}
              <div className="pos-quick-block">
                <button
                  type="button"
                  className="pos-quick-head"
                  aria-expanded={quickSelectOpen}
                  onClick={() => setQuickSelectOpen(v => !v)}
                >
                  <span>Chọn nhanh sản phẩm</span>
                  {quickSelectOpen ? <IconChevronUp /> : <IconChevronDown />}
                </button>

                {quickSelectOpen && (
                  <div className="pos-quick-body">
                    {loadingProducts && products.length === 0 ? (
                      <div className="pos-quick-grid">
                        {Array.from({ length: 6 }).map((_, idx) => (
                          <div key={idx} className="pos-quick-skeleton skeleton" />
                        ))}
                      </div>
                    ) : products.length === 0 ? (
                      <div className="pos-quick-empty">Chưa có sản phẩm đang kinh doanh.</div>
                    ) : (
                      <div className="pos-quick-grid">
                        {products.map(p => {
                          const stock = Number(p.stock_quantity || 0);
                          const pickedQty = receiptByProduct.get(p.product_id)?.quantity || 0;
                          const disabled = stock <= 0 || pickedQty >= stock;
                          return (
                            <button
                              key={p.product_id}
                              type="button"
                              className={`pos-quick-tile ${pickedQty > 0 ? "is-picked" : ""}`}
                              disabled={disabled}
                              title={`${p.product_name} (${p.sku}) — Tồn: ${formatNumber(stock)}`}
                              onClick={() => addProduct(p)}
                            >
                              <div className="pos-quick-thumb">
                                <ProductCategoryVisual product={p} compact />
                              </div>
                              <div className="pos-quick-info">
                                <span className="pos-quick-name">{p.product_name}</span>
                                <div className="pos-quick-meta-row">
                                  <strong className="pos-quick-price num">
                                    {formatNumber(p.sale_price)} ₫
                                  </strong>
                                  {pickedQty > 0 && (
                                    <span className="pos-quick-qty num">×{pickedQty}</span>
                                  )}
                                  {stock <= 0 && <span className="pos-quick-oos">Hết</span>}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 3. Payment Card (Bottom, always visible) */}
            <form
              className="pos-card pos-pay-card"
              onSubmit={e => {
                e.preventDefault();
                triggerPayment();
              }}
            >
              {(saleError || insufficientStock) && (
                <div className="pos-pay-alerts">
                  {saleError && <Alert>{saleError}</Alert>}
                  {insufficientStock && (
                    <Alert>Số lượng vượt tồn kho. Vui lòng điều chỉnh hóa đơn.</Alert>
                  )}
                </div>
              )}

              {/* Totals Summary */}
              <div className="pos-pay-summary">
                <div className="pos-pay-line">
                  <span>Tổng tiền hàng ({formatNumber(totalQty)} sp)</span>
                  <strong className="num">{money(subtotal)}</strong>
                </div>

                <div className="pos-pay-line">
                  <span>Giảm giá / Khuyến mãi</span>
                  <span className={`num ${pointsDiscount > 0 ? "pos-discount-val" : ""}`}>
                    {pointsDiscount > 0 ? `−${money(pointsDiscount)}` : "0 ₫"}
                  </span>
                </div>

                {member && (
                  <div className="pos-points-box">
                    <div className="pos-points-row">
                      <label htmlFor="pos-points" className="pos-points-label">
                        Dùng điểm hội viên
                      </label>
                      <div className="pos-points-controls">
                        <input
                          id="pos-points"
                          ref={pointsInputRef}
                          className="pos-points-input num"
                          inputMode="numeric"
                          placeholder="0"
                          value={pointsToUse ? points : ""}
                          onKeyDown={e => {
                            if (e.key !== "Enter") return;
                            e.preventDefault();
                            e.currentTarget.blur();
                          }}
                          onChange={e => {
                            const digits = e.target.value.replace(/\D/g, "");
                            setPointsToUse(
                              digits ? String(Math.min(Number(digits), maxPoints)) : ""
                            );
                          }}
                        />
                        <button
                          type="button"
                          className="pos-points-max"
                          disabled={!maxPoints}
                          onClick={() => setPointsToUse(String(maxPoints))}
                        >
                          Tối đa
                        </button>
                        <span className="pos-points-money num">
                          −{formatNumber(pointsDiscount)} ₫
                        </span>
                      </div>
                    </div>
                    <div className="pos-points-hint num">
                      <span>1 điểm = 1.000₫ · Tối đa {formatNumber(maxPoints)} điểm</span>
                      <span>
                        Tích dự kiến <strong>+{formatNumber(expectedEarn)}đ</strong> (còn{" "}
                        {formatNumber(Number(member.loyalty_points) - points + expectedEarn)}đ)
                      </span>
                    </div>
                  </div>
                )}

                <div className="pos-due-row">
                  <span>Khách cần trả</span>
                  <strong className="pos-due-value num">{money(totalAmount)}</strong>
                </div>
              </div>

              {/* Payment Method + Cash + Action Buttons */}
              <div className="pos-pay-body">
                <div
                  className="pos-method-seg"
                  role="radiogroup"
                  aria-label="Phương thức thanh toán"
                >
                  {POS_PAYMENT_OPTIONS.map(option => {
                    const activeMethod = paymentMethod === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={activeMethod}
                        className={`pos-method-btn ${activeMethod ? "is-active" : ""}`}
                        onClick={() => {
                          setPaymentMethod(option.value);
                          setCashInput("");
                        }}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>

                {isCash ? (
                  <div className="pos-cash-section">
                    <div className="pos-cash-input-row">
                      <label htmlFor="pos-cash" className="pos-cash-label">
                        Tiền khách đưa
                      </label>
                      <div className="pos-cash-field">
                        <input
                          id="pos-cash"
                          ref={cashInputRef}
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          className="pos-cash-input num"
                          placeholder="0"
                          value={cashInput ? formatNumber(Number(cashInput)) : ""}
                          onFocus={e => e.target.select()}
                          onChange={e =>
                            setCashInput(e.target.value.replace(/\D/g, "").slice(0, 15))
                          }
                        />
                        <span className="pos-cash-currency" aria-hidden="true">₫</span>
                      </div>
                    </div>

                    <div className="pos-denom-grid" aria-label="Mệnh giá gợi ý nhanh">
                      {cashSuggestions.map(amount => {
                        const isPicked =
                          Boolean(cashInput) && Number(cashInput) === amount;
                        return (
                          <button
                            key={amount}
                            type="button"
                            className={`pos-denom-btn num ${isPicked ? "is-active" : ""}`}
                            disabled={!items.length}
                            onClick={() => setCashInput(String(amount))}
                          >
                            {formatNumber(amount)}
                          </button>
                        );
                      })}
                    </div>

                    <div
                      className={`pos-change-bar ${cashInput && change < 0 ? "is-short" : ""}`}
                      aria-live="polite"
                    >
                      <span>{cashInput && change < 0 ? "Còn thiếu" : "Tiền thừa trả khách"}</span>
                      <strong className="num">
                        {cashInput || !totalAmount ? money(Math.abs(change)) : "0 ₫"}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div className="pos-noncash-bar">
                    <span>{activeMethodLabel}</span>
                    <strong className="num">Thu đúng {money(totalAmount)}</strong>
                  </div>
                )}

                <div className="pos-pay-actions">
                  <button
                    type="button"
                    className="pos-btn-temp"
                    disabled={!items.length}
                    onClick={openProvisionalPrint}
                  >
                    In tạm (F8)
                  </button>
                  <button
                    type="submit"
                    className="pos-btn-checkout"
                    disabled={!canPay}
                    aria-busy={submitting || undefined}
                  >
                    {submitting && <span className="btn-spinner" aria-hidden="true" />}
                    <span>{submitting ? "ĐANG XỬ LÝ…" : "THANH TOÁN (F9)"}</span>
                  </button>
                </div>
              </div>
            </form>
          </aside>
        </div>

        {/* ================= BOTTOM STATUS BAR ================= */}
        <footer className="pos-statusbar">
          <div className="pos-status-shortcuts">
            <button
              type="button"
              className="pos-status-hint"
              onClick={() => searchInputRef.current?.focus()}
            >
              <kbd>F3</kbd> Tìm hàng
            </button>
            <span className="pos-status-sep" aria-hidden="true">·</span>
            <button
              type="button"
              className="pos-status-hint"
              onClick={() => (memberInputRef.current || pointsInputRef.current)?.focus()}
            >
              <kbd>F4</kbd> Khách hàng
            </button>
            <span className="pos-status-sep" aria-hidden="true">·</span>
            <button
              type="button"
              className="pos-status-hint"
              onClick={openProvisionalPrint}
            >
              <kbd>F8</kbd> In tạm
            </button>
            <span className="pos-status-sep" aria-hidden="true">·</span>
            <button
              type="button"
              className="pos-status-hint"
              onClick={triggerPayment}
            >
              <kbd>F9</kbd> Thanh toán
            </button>
          </div>

          <div className="pos-status-right">
            <span>Quầy thu ngân 01</span>
            <span className="pos-status-sep" aria-hidden="true">·</span>
            <span className="pos-scanner-status">
              <span className="pos-status-dot" aria-hidden="true" />
              Máy quét sẵn sàng
            </span>
          </div>
        </footer>
      </div>

      {/* Confirm Checkout Modal */}
      {confirming && (
        <Modal
          title="Xác nhận lập hóa đơn"
          size="sm"
          onClose={() => !submitting && setConfirming(false)}
        >
          <div className="pos-check">
            <div className="pos-line">
              Khách hàng <strong>{member?.full_name || "Khách lẻ"}</strong>
            </div>
            <div className="pos-line">
              Thanh toán <strong>{activeMethodLabel}</strong>
            </div>
            <div className="pos-line">
              Tổng tiền ({formatNumber(totalQty)} sp / {items.length} mặt hàng){" "}
              <strong>{money(totalAmount)}</strong>
            </div>
            {pointsDiscount > 0 && (
              <div className="pos-line">
                Dùng điểm hội viên{" "}
                <strong>
                  {formatNumber(points)} điểm (−{money(pointsDiscount)})
                </strong>
              </div>
            )}
            {isCash && (
              <>
                <div className="pos-line">
                  Tiền khách đưa <strong>{money(cashInput)}</strong>
                </div>
                <div className="pos-line">
                  Tiền thừa trả khách <strong>{money(change)}</strong>
                </div>
              </>
            )}
            {safeNote.trim() && (
              <div className="pos-line">
                Ghi chú <strong>{safeNote.trim()}</strong>
              </div>
            )}
          </div>
          <div className="form-actions">
            <Button disabled={submitting} onClick={() => setConfirming(false)}>
              Hủy
            </Button>
            <Button
              autoFocus
              variant="primary"
              loading={submitting}
              disabled={!canPay}
              onClick={handleCheckout}
            >
              Xác nhận
            </Button>
          </div>
        </Modal>
      )}

      {/* Provisional Print Dialog (In tạm F8) */}
      {provisional && (
        <ReceiptDialog
          sale={provisional}
          provisional
          onClose={() => setProvisional(null)}
        />
      )}

      {/* Quick Register Member Modal (+) */}
      {showAddMember && (
        <QuickRegisterMemberModal
          initialPhone={phone}
          onClose={() => setShowAddMember(false)}
          onCreated={created => {
            setShowAddMember(false);
            changePhone(created.phone, created);
            toast.success(`Đã tạo hội viên ${created.full_name}`);
          }}
        />
      )}
    </>
  );
}
