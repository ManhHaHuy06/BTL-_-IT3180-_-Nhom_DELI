import React from "react";
import { Badge, Button, Modal, useToast } from "./ui";
import { formatDateTime, money, resolveStatusMeta, TIER_META } from "../lib/format";

export function formatDiscountValue(promo) {
  if (promo.promotion_type === "PERCENT") {
    const cap = promo.max_discount_amount
      ? ` (tối đa ${money(promo.max_discount_amount)})`
      : "";
    return `Giảm ${Number(promo.discount_value || 0)}%${cap}`;
  }
  if (promo.promotion_type === "FREE_SHIPPING") {
    return "Miễn phí vận chuyển";
  }
  return `Giảm ${money(promo.discount_value)}`;
}

export function CopyPromotionCode({ promo }) {
  const code = promo.promotion_code;
  const toast = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Đã sao chép mã ${code}.`);
    } catch {
      toast.error(`Không thể sao chép tự động. Mã ưu đãi là ${code}.`);
    }
  }
  return (
    <Button size="sm" variant="primary" className="promo-copy" disabled={!promo.meets_tier} onClick={copy}>
      Nhận mã
    </Button>
  );
}

export function PromotionDetails({ promo, onClose }) {
  const tier = promo.member_tier_required && resolveStatusMeta(TIER_META, promo.member_tier_required);
  return (
    <Modal title={promo.promotion_name} subtitle={promo.promotion_code} onClose={onClose}>
      <div className="promo-details">
        <div><Badge tone="brand">{formatDiscountValue(promo)}</Badge></div>
        {promo.description && <p>{promo.description}</p>}
        <dl>
          <dt>Đơn tối thiểu</dt><dd>{Number(promo.minimum_order_amount) > 0 ? money(promo.minimum_order_amount) : "Không giới hạn"}</dd>
          <dt>Đối tượng</dt><dd>{tier ? "Từ hạng " + tier.label : "Tất cả khách hàng"}</dd>
          <dt>Bắt đầu</dt><dd>{formatDateTime(promo.start_at)}</dd>
          <dt>Kết thúc</dt><dd>{formatDateTime(promo.end_at)}</dd>
          {promo.usage_per_customer != null && <><dt>Mỗi khách hàng</dt><dd>Tối đa {promo.usage_per_customer} lượt</dd></>}
          {promo.usage_limit != null && <><dt>Toàn chương trình</dt><dd>Tối đa {promo.usage_limit} lượt</dd></>}
        </dl>
        <p className="text-secondary">
          {tier && promo.meets_tier === false
            ? "Bạn cần đạt hạng " + tier.label + " để sử dụng ưu đãi này."
            : "Khi đơn hàng đủ điều kiện, bạn có thể chọn ưu đãi này trong giỏ hàng trước khi thanh toán."}
        </p>
        <CopyPromotionCode promo={promo} />
      </div>
    </Modal>
  );
}
