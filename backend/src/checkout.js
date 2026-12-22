export const SHIPPING_FEE = 30000;
export const POINT_VALUE = 1000;
export const EARN_UNIT = 10000;
const tiers = ["STANDARD", "SILVER", "GOLD", "PLATINUM"];

export function meetsTier(tier, required) {
    return !required || (tiers.includes(required) && tiers.indexOf(tier) >= tiers.indexOf(required));
}

export async function withRemainingUses(db, promos, customerId) {
    if (!promos.length) return [];
    const ids = promos.map(p => p.promotion_id);
    const marks = ids.map(() => "?").join(",");
    const [usage] = await db.execute(
        `SELECT u.promotion_id, COUNT(*) AS uses_total, SUM(o.customer_id=?) AS uses_customer
         FROM order_promotion_usages u JOIN orders o ON o.order_id=u.order_id
         WHERE o.order_status NOT IN ('CANCELLED', 'DELIVERY_FAILED') AND u.promotion_id IN (${marks})
         GROUP BY u.promotion_id`, [customerId, ...ids]
    );

    const counts = new Map(usage.map(row => [row.promotion_id, row]));
    const available = promos.filter(promo => {
        const used = counts.get(promo.promotion_id);
        return (promo.usage_limit == null || Number(used?.uses_total ?? 0) < promo.usage_limit)
            && (promo.usage_per_customer == null || Number(used?.uses_customer ?? 0) < promo.usage_per_customer);
    });
    return available.map(p => ({ ...p, used_by_customer: Number(counts.get(p.promotion_id)?.uses_customer ?? 0) > 0 }));
}

// The cart preview and the final order share eligibility and discount rules.
export async function eligibleOffers(db, profile, items, subtotal, code = null) {
    if (!items.length || !profile) return [];
    const [candidates] = await db.execute(
        `SELECT promotion_id, promotion_code, promotion_type, discount_value,
                max_discount_amount, member_tier_required, usage_limit, usage_per_customer
         FROM promotions
         WHERE status='ACTIVE' AND NOW() BETWEEN start_at AND end_at
           AND minimum_order_amount <= ? AND promotion_type IN ('PERCENT','FIXED_AMOUNT','FREE_SHIPPING')
           ${code ? "AND promotion_code=? FOR UPDATE" : "ORDER BY promotion_code"}`,
        code ? [subtotal, code] : [subtotal]
    );
    const promos = await withRemainingUses(db, candidates, profile.customer_id);
    if (!promos.length) return [];
    const ids = promos.map(p => p.promotion_id);
    const marks = ids.map(() => "?").join(",");
    const [products] = await db.execute(
        `SELECT promotion_id, product_id FROM promotion_products WHERE promotion_id IN (${marks})`, ids
    );
    const offers = [];
    for (const promo of promos) {
        if (!meetsTier(profile.membership_tier, promo.member_tier_required)) continue;

        const restricted = products.filter(p => p.promotion_id === promo.promotion_id);
        const eligibleTotal = restricted.length ? items.reduce((sum, item) =>
            restricted.some(p => p.product_id === item.product_id)
                ? sum + Number(item.sale_price) * item.quantity : sum, 0) : subtotal;
        if (eligibleTotal <= 0) continue;

        const freeShipping = promo.promotion_type === "FREE_SHIPPING";
        const value = Number(promo.discount_value);
        const amount = promo.promotion_type === "PERCENT" ? eligibleTotal * value / 100 : value;
        const savings = freeShipping ? SHIPPING_FEE :
            Math.min(eligibleTotal, Math.round(amount), Number(promo.max_discount_amount ?? Infinity));
        if (savings > 0) offers.push({
            promotion_id: promo.promotion_id, promotion_code: promo.promotion_code,
            promotion_type: promo.promotion_type, discount_value: value,
            savings, discount: freeShipping ? 0 : savings, shipping: freeShipping ? 0 : SHIPPING_FEE
        });
    }
    return offers;
}
