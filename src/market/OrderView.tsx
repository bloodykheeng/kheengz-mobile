import { router } from "expo-router";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { dateTime, localPhone, ugx } from "@/lib/format";
import { Icon } from "@/components/ui/Icon";
import { Star, Stars } from "@/market/Stars";
import type { BuyerOrder, OrderPart, OwnReview, ShopOrderStatus } from "@/market/types";

/** What each step means to the buyer, in plain words. */
const SAYS: Record<ShopOrderStatus, string> = {
  "Awaiting payment": "Waiting for your payment.",
  Placed: "Sent to the shop. It confirms soon.",
  Confirmed: "The shop confirmed it and is getting it ready.",
  Packed: "Packed and ready to go.",
  "Out for delivery": "On its way with the rider.",
  "Ready for collection": "Ready for you to collect.",
  Delivered: "Delivered. Thank you for buying.",
  Collected: "Collected. Thank you for buying.",
  Cancelled: "Cancelled.",
  Returned: "Came back to the shop.",
};

export function StatusPill({ status }: { status: ShopOrderStatus }) {
  const p = usePalette();
  const done = status === "Delivered" || status === "Collected";
  const stopped = status === "Cancelled" || status === "Returned";
  return (
    <Text style={[styles.pill, { backgroundColor: done ? p.brandSoft : stopped ? p.dangerSoft : p.warningSoft, color: done ? p.brandText : stopped ? p.danger : p.warningText }]}>{status}</Text>
  );
}

/**
 * An order as its buyer sees it (OrderResource): each shop's part with where it is, its items, who brings it or where
 * to collect, the steps so far, and (when allowed) cancelling it. Tracked by phone and number, the address stays out.
 */
export function OrderView({ order, onCancel, onRate }: { order: BuyerOrder; onCancel?: (part: OrderPart) => void; onRate?: (part: OrderPart, item?: string) => void }) {
  const p = usePalette();
  return (
    <View style={{ gap: 12 }}>
      {order.parts.map((part) => (
        <View key={part.sequence} style={[styles.card, { backgroundColor: p.card, borderColor: p.border, borderTopColor: part.shop.primary, borderTopWidth: 4 }]}>
          <View style={styles.row}>
            <Text style={{ color: p.text, fontWeight: "800", fontSize: 16, flex: 1 }}>{part.shop.name}</Text>
            <StatusPill status={part.status} />
          </View>
          <Text style={{ color: p.text }}>{SAYS[part.status]}</Text>
          {part.status === "Placed" && part.confirm_by && <Text style={{ color: p.muted, fontSize: 13 }}>{`Confirmed by ${dateTime(part.confirm_by)}, or cancelled and you are told.`}</Text>}
          {part.items.map((i) => (
            <View key={i.id} style={{ gap: 2 }}>
            <View style={styles.row}>
              <Text style={{ color: p.text, flex: 1 }}>{`${i.variant_label ? `${i.product_name}, ${i.variant_label}` : i.product_name} · ${Number(i.quantity)} ${Number(i.quantity) === 1 ? i.unit_name : i.unit_plural}`}</Text>
              <Text style={{ color: p.text, fontWeight: "700" }}>{ugx(i.line_total)}</Text>
            </View>
            {part.can_review && onRate && <Rate label="Rate it" what={i.product_name} review={i.review ?? null} onPress={() => onRate(part, i.id)} />}
            </View>
          ))}
          <View style={styles.row}>
            <Text style={{ color: p.muted, flex: 1 }}>{part.fulfilment === "Delivery" ? "Delivery" : "Collect from the shop"}</Text>
            <Text style={{ color: p.text }}>{part.fulfilment === "Delivery" ? ugx(part.delivery_fee) : "Free"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={{ color: p.text, fontWeight: "800", flex: 1 }}>{part.paid_at ? `Total (paid by ${part.payment_method})` : `Total (${part.payment_method})`}</Text>
            <Text style={{ color: p.text, fontWeight: "800" }}>{ugx(part.total)}</Text>
          </View>
          {part.can_review && onRate && <Rate label="Rate the shop" what={part.shop.name} review={part.review ?? null} onPress={() => onRate(part)} />}
          {part.rider && <Call label={`Rider ${part.rider.name}`} phone={part.rider.phone} />}
          {part.collect_from && <Text style={{ color: p.muted }}>{[part.collect_from.name, part.collect_from.address, part.collect_from.area, part.collect_from.opening_hours].filter(Boolean).join(" · ")}</Text>}
          <Call label={`Call ${part.shop.name}`} phone={part.shop.phone} />
          {part.id && (
            <Pressable onPress={() => router.push({ pathname: "/chat", params: { shop: part.shop.slug, name: part.shop.name, kind: "order", about: part.id, label: `Order ${part.reference}` } })} accessibilityRole="button" style={styles.row} hitSlop={6}>
              <Icon name="chat" size={18} color={p.brandText} />
              <Text style={{ color: p.brandText, fontWeight: "700" }}>{`Chat with ${part.shop.name}`}</Text>
            </Pressable>
          )}
          {part.steps.length > 0 && (
            <View style={{ gap: 4 }}>
              {part.steps.map((s, i) => (
                <Text key={`${s.status}-${i}`} style={{ color: p.muted, fontSize: 13 }}>{`${dateTime(s.at)} · ${s.status}${s.reason ? `: ${s.reason}` : ""}`}</Text>
              ))}
            </View>
          )}
          {part.can_cancel && onCancel && (
            <Pressable onPress={() => onCancel(part)} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: p.danger, fontWeight: "700" }}>Cancel this part</Text>
            </Pressable>
          )}
        </View>
      ))}
      <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
        <View style={styles.row}><Text style={{ color: p.muted, flex: 1 }}>Items</Text><Text style={{ color: p.text }}>{ugx(order.items_total)}</Text></View>
        <View style={styles.row}><Text style={{ color: p.muted, flex: 1 }}>Delivery</Text><Text style={{ color: p.text }}>{order.delivery_total ? ugx(order.delivery_total) : "Free"}</Text></View>
        <View style={styles.row}><Text style={{ color: p.text, fontWeight: "800", flex: 1 }}>Total</Text><Text style={{ color: p.text, fontWeight: "800" }}>{ugx(order.total)}</Text></View>
        {order.street !== undefined && order.delivery_area_name && <Text style={{ color: p.muted }}>{[order.street, order.delivery_area_name, order.directions].filter(Boolean).join(" · ")}</Text>}
      </View>
    </View>
  );
}

/** Their stars once given, to change; else the way to give them. */
function Rate({ label, what, review, onPress }: { label: string; what: string; review: OwnReview | null; onPress: () => void }) {
  const p = usePalette();
  if (review?.hidden_reason) return <Text style={{ color: p.muted, fontSize: 13 }}>{`Kheengz hid your review: ${review.hidden_reason}`}</Text>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={review ? `Change your review of ${what}` : `${label}: ${what}`} hitSlop={6} style={[styles.row, { minHeight: 36 }]}>
      {review ? <Stars value={review.rating} size={16} /> : <Star size={18} color="#D99A1C" />}
      <Text style={{ color: p.brandText, fontWeight: "700" }}>{review ? "Change" : label}</Text>
    </Pressable>
  );
}

function Call({ label, phone }: { label: string; phone: string }) {
  const p = usePalette();
  return (
    <Pressable onPress={() => void Linking.openURL(`tel:+${phone.replace(/\D/g, "")}`)} accessibilityRole="button" accessibilityLabel={`${label}, ${localPhone(phone)}`} style={styles.row} hitSlop={6}>
      <Icon name="phone" size={18} color={p.brandText} />
      <Text style={{ color: p.brandText, fontWeight: "700", flexShrink: 1 }}>{`${label}: ${localPhone(phone)}`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  pill: { fontSize: 12, fontWeight: "800", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, overflow: "hidden" },
});
