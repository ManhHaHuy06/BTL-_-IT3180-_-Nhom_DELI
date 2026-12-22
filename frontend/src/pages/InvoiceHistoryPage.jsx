import { usePageState } from "../lib/PageMemory";
import React, { useEffect, useState } from "react";
import { get } from "../lib/api";
import { formatDateTime, money } from "../lib/format";
import { Button, EmptyState, ErrorState, Field, Panel, TableSkeleton, Alert } from "../components/ui";
import { ReceiptDialog, PAYMENT_METHODS } from "../components/ReceiptDialog";

const initial = { code: "", phone: "", date: "", cashier: "", page: 1 };

export function InvoiceHistoryPage() {
  const [filters, setFilters] = usePageState("InvoiceHistoryPage.filters", initial);
  const [cashiers, setCashiers] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [opening, setOpening] = useState(null);
  const [sale, setSale] = useState(null);

  useEffect(() => {
    let active = true;
    setResult(null);
    setError("");
    setDetailError("");
    const timer = setTimeout(() => {
      get("/pos/invoices?" + new URLSearchParams({ ...filters, code: filters.code.trim() }))
        .then(data => {
          if (!active) return;
          setCashiers(data.cashiers);
          setResult(data);
        })
        .catch(err => { if (active) setError(err.message); });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filters]);

  function filter(key, value) {
    setFilters(prev => ({ ...prev, [key]: value, page: 1 }));
  }

  async function showInvoice(id) {
    setOpening(id);
    setDetailError("");
    try {
      const data = await get("/pos/invoices/" + id);
      const method = PAYMENT_METHODS.find(m => m.value === data.payment_method);
      setSale({ ...data, method: method?.label || data.payment_method || "—" });
    } catch (err) {
      setDetailError(err.message);
    } finally {
      setOpening(null);
    }
  }

  return (
    <Panel title="Lịch sử hóa đơn" subtitle="Tất cả hóa đơn đã thanh toán tại quầy">
      <div className="invoice-filters">
        <Field label="Mã hóa đơn" htmlFor="invoice-code">
          <input className="control" id="invoice-code" type="search" placeholder="Nhập toàn bộ hoặc một phần mã"
            maxLength={30} value={filters.code} onChange={e => filter("code", e.target.value)} />
        </Field>
        <Field label="Số điện thoại khách hàng" htmlFor="invoice-phone">
          <input className="control" id="invoice-phone" type="tel" inputMode="numeric" placeholder="Nhập số điện thoại"
            value={filters.phone} onChange={e => filter("phone", e.target.value.replace(/\D/g, "").slice(0, 20))} />
        </Field>
        <Field label="Ngày lập" htmlFor="invoice-date">
          <input className="control" id="invoice-date" type="date" value={filters.date}
            onChange={e => filter("date", e.target.value)} />
        </Field>
        <Field label="Nhân viên lập hóa đơn" htmlFor="invoice-cashier">
          <select id="invoice-cashier" className="control" value={filters.cashier}
            onChange={e => filter("cashier", e.target.value)}>
            <option value="">Tất cả nhân viên</option>
            {cashiers.map(staff => (
              <option key={staff.cashier_id} value={staff.cashier_id}>
                {staff.full_name} · #{staff.cashier_id}
              </option>
            ))}
          </select>
        </Field>
        <Button onClick={() => setFilters(initial)}>Xóa bộ lọc</Button>
      </div>
      <Alert>{detailError}</Alert>
      {error ? <ErrorState message={error} onRetry={() => setFilters({ ...filters })} />
        : !result ? <TableSkeleton />
        : !result.items.length ? <EmptyState title="Không tìm thấy hóa đơn" description="Thử đổi mã, số điện thoại hoặc ngày lập." />
        : <>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr>
                <th>Mã hóa đơn</th><th>Ngày lập</th><th>Khách hàng</th><th>Nhân viên lập hóa đơn</th>
                <th style={{ textAlign: "right" }}>Tổng thanh toán</th><th>Thao tác</th>
              </tr></thead>
              <tbody>
                {result.items.map(row => (
                  <tr key={row.order_id}>
                    <td className="cell-primary">{row.order_code}</td>
                    <td>{formatDateTime(row.paid_at)}</td>
                    <td>{row.customer}<div className="cell-sub">{row.phone}</div></td>
                    <td>{row.cashier}</td>
                    <td className="num" style={{ textAlign: "right" }}>{money(row.total)}</td>
                    <td>
                      <Button size="sm" disabled={!!opening} loading={opening === row.order_id}
                        onClick={() => showInvoice(row.order_id)}>Xem chi tiết</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(filters.page > 1 || result.hasNext) && (
            <div className="form-actions">
              <Button disabled={filters.page === 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Trang trước</Button>
              <span>Trang {filters.page}</span>
              <Button disabled={!result.hasNext} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Trang sau</Button>
            </div>
          )}
        </>}
      {sale && <ReceiptDialog sale={sale} reprint onClose={() => setSale(null)} />}
    </Panel>
  );
}
