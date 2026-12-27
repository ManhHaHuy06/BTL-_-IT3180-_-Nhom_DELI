import React from "react";
import { createPortal } from "react-dom";
import { formatDateTime, formatNumber, money } from "../lib/format";
import { Button, Modal } from "./ui";

export const PAYMENT_METHODS = [
  { value: "CASH", label: "Tiền mặt" },
  { value: "CARD", label: "Thẻ ngân hàng" },
  { value: "BANK_TRANSFER", label: "Chuyển khoản" },
  { value: "EWALLET", label: "Ví điện tử" }
];

function Receipt({ sale, preview = false, provisional = false }) {
  return (
    <article className="pos-ticket">
      <header>
        <strong>DELI</strong>
        <div>{provisional ? "PHIẾU TẠM TÍNH" : "HÓA ĐƠN BÁN HÀNG"}</div>
        <div>{sale.order_code} · {formatDateTime(sale.paid_at)}</div>
      </header>
      <div className="pos-line">Thu ngân <span>{sale.cashier}</span></div>
      <div className="pos-line">Khách hàng <span>{sale.customer}</span></div>
      {sale.phone && <div className="pos-line">Số điện thoại <span>{sale.phone}</span></div>}
      {sale.note && <div className="pos-line">Ghi chú <span>{sale.note}</span></div>}
      <section className={preview ? "order-product-scroll" : undefined}
        aria-label="Danh sách sản phẩm" tabIndex={preview ? 0 : undefined}>
        {sale.items.map(item => (
          <div key={item.order_item_id ?? item.product_id}>
            <strong>{item.name}</strong>
            <div className="pos-line">
              <span>{item.quantity} × {money(item.price)}</span>
              <span>{money(item.quantity * item.price)}</span>
            </div>
          </div>
        ))}
      </section>
      <div className="pos-line">Tạm tính <span>{money(sale.subtotal)}</span></div>
      {sale.promotion_discount > 0 && <div className="pos-line">Khuyến mãi <span>−{money(sale.promotion_discount)}</span></div>}
      {sale.discount > 0 && <div className="pos-line">Giảm điểm hội viên <span>−{money(sale.discount)}</span></div>}
      <strong className="pos-line">{provisional ? "Khách cần trả" : "Tổng thanh toán"} <span>{money(sale.total)}</span></strong>
      {sale.earned_points != null && (
        <>
          <div className="pos-line">Điểm đã sử dụng <span>{formatNumber(sale.used_points)} điểm</span></div>
          <div className="pos-line">Điểm tích thêm <strong>+{formatNumber(sale.earned_points)} điểm</strong></div>
          <div className="pos-line">Tổng điểm sau thanh toán
            <strong>{sale.points_balance_after == null ? "Chưa ghi nhận" : `${formatNumber(sale.points_balance_after)} điểm`}</strong>
          </div>
        </>
      )}
      <div className="pos-line">Thanh toán <span>{sale.method}</span></div>
      {sale.cash != null && <>
        <div className="pos-line">Tiền khách đưa <span>{money(sale.cash)}</span></div>
        <div className="pos-line">Tiền thừa trả khách <strong>{money(sale.cash - sale.total)}</strong></div>
      </>}
      <footer>{provisional ? "Phiếu tạm tính — chưa xác nhận thanh toán" : "Cảm ơn quý khách và hẹn gặp lại!"}</footer>
    </article>
  );
}

export function ReceiptDialog({ sale, onClose, reprint = false, provisional = false }) {
  const title = provisional
    ? "In tạm tính"
    : reprint
      ? "Chi tiết hóa đơn"
      : "Thanh toán thành công";
  const printLabel = provisional
    ? "In phiếu tạm"
    : reprint
      ? "In lại hóa đơn"
      : "In hóa đơn";

  return (
    <>
      <Modal title={title} size="sm" onClose={onClose}>
        <Receipt sale={sale} preview provisional={provisional} />
        <div className="form-actions">
          <Button onClick={onClose}>Đóng</Button>
          <Button variant="primary" onClick={() => window.print()}>
            {printLabel}
          </Button>
        </div>
      </Modal>
      {createPortal(<div className="pos-print"><Receipt sale={sale} provisional={provisional} /></div>, document.body)}
    </>
  );
}
