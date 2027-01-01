import { useState, type ReactNode } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { isValidPhone, toPhoneDigits } from "@/lib/validation";
import { FormTextField } from "@/components/ui/TextField";
import { Icon } from "@/components/ui/Icon";
import { statusTone, usePalette, type Palette } from "@/constants/brand";
import { api, ApiError } from "@/lib/api";
import { keptQuery } from "@/lib/kept";
import { dateTime, localPhone, ugx } from "@/lib/format";
import type { Page, Rider, ShopOrder, ShopOrderStatus } from "@/lib/types";
import { getOrder, outboxFor, saveOrders } from "@/db/local";
import { currentId, dismissRefusal, moveOrder, removeLocalSale, retryRefused } from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { useDialog } from "@/components/ui/Dialog";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { SyncLine } from "@/sync/SyncLine";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Pending } from "@/components/ui/Pending";
import { AboveKeyboard } from "@/components/ui/keyboard";

/** The words on each move's button, as the web dashboard says them. */
const MOVE_LABEL: Partial<Record<ShopOrderStatus, string>> = {
  Placed: "Mark paid",
  Confirmed: "Confirm order",
  Packed: "Packed",
  "Out for delivery": "Send out",
  "Ready for collection": "Ready to collect",
  Delivered: "Delivered",
  Collected: "Collected",
  Cancelled: "Cancel order",
  Returned: "Came back",
};
/** Moves that need a reason the buyer is told. */
const NEEDS_REASON: ShopOrderStatus[] = ["Cancelled", "Returned"];

/**
 * One order, from the phone's own copy (D45: offline first): who, where, what, and the steps it may take next. A step
 * is confirmed, then saved on the phone at once with its own id and time and sent by the sync (now when there is a
 * network); the order shows it waiting until Kheengz accepts it, or Kheengz's reason when it refuses. Sending out asks
 * which rider; cancelling or a return asks why, which the buyer is told. An order not on the phone is read from
 * Kheengz.
 */
export default function OrderScreen() {
  const { id: opened } = useLocalSearchParams<{ id: string }>();
  // A sale recorded here follows to the order Kheengz made of it once it arrives.
  const id = useLocalRead(`current-id|${opened}`, () => currentId(opened));
  const p = usePalette();
  const dialog = useDialog();
  const [asking, setAsking] = useState<ShopOrderStatus | null>(null);

  // Read again whenever the phone's copy changes.
  const local = useLocalRead(`order|${id}`, () => getOrder(id));
  const steps = useLocalRead(`order-steps|${id}`, () => outboxFor(id));
  const query = useQuery({ queryKey: ["shop-order", id], enabled: !local && !id.startsWith("local-"), queryFn: () => api<{ data: ShopOrder }>("GET", `shop-orders/${id}`).then((r) => r.data) });
  const order = local ?? query.data;

  const send = (body: { status: ShopOrderStatus; reason?: string; rider_id?: string; rider_name?: string; rider_phone?: string }) => {
    if (!order) return;
    const label = MOVE_LABEL[body.status] ?? body.status;
    if (!local) saveOrders([order]);
    // Saved at once; the order shows it waiting (or the sync line, sent) without a pop-up after every step.
    moveOrder(order, body, label);
    setAsking(null);
  };

  // A sale recorded here that Kheengz refused: removed from the phone, after asking.
  const removeSale = async () => {
    if (!order) return;
    if (await dialog.confirm({ title: "Remove this sale?", message: "It was never accepted by Kheengz, so nothing else changes. It cannot be undone.", confirmLabel: "Remove", danger: true })) {
      removeLocalSale(order.id);
      router.back();
    }
  };

  const press = async (to: ShopOrderStatus) => {
    if (to === "Out for delivery" || NEEDS_REASON.includes(to)) return setAsking(to);
    const label = MOVE_LABEL[to] ?? to;
    if (await dialog.confirm({ title: `${label}?`, message: `${order?.local ? "This order" : `Order ${order?.reference}`}. It is saved on this phone at once and sent to Kheengz, now or when the network is back.`, confirmLabel: label })) {
      send({ status: to });
    }
  };

  if (!order && query.isPending) {
    return (
      <View style={styles.body}>
        <CardSkeleton lines={2} />
        <CardSkeleton lines={3} />
        <CardSkeleton lines={4} />
      </View>
    );
  }
  if (!order) {
    return (
      <View style={styles.centre}>
        <Text style={{ color: p.danger, textAlign: "center" }}>{query.error instanceof ApiError ? query.error.message : "This order could not be loaded."}</Text>
        <Pressable onPress={() => void query.refetch()} accessibilityRole="button" style={[styles.secondary, { borderColor: p.border }]}>
          <Text style={{ color: p.brandText, fontWeight: "700" }}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  const tone = statusTone(order.status, p);
  const buyerPhone = order.buyer.phone;
  const moves = (order.next ?? []).filter((s) => MOVE_LABEL[s]);
  const forward = moves.filter((s) => !NEEDS_REASON.includes(s));
  const stops = moves.filter((s) => NEEDS_REASON.includes(s));

  return (
    <>
      <Stack.Screen options={{ title: order.reference }} />
      <SyncLine />
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.head}>
          <Text style={[styles.tag, { backgroundColor: tone.bg, color: tone.fg }]}>{order.status}</Text>
          {order.channel && order.channel !== "Marketplace" && <Text style={[styles.tag, { backgroundColor: p.border, color: p.text }]}>{order.channel}</Text>}
          {order.confirm_by && order.status === "Placed" && <Text style={{ color: p.warningText }}>Confirm by {dateTime(order.confirm_by)}</Text>}
        </View>
        {order.local && <Notice tone="info">Kheengz gives this sale its number when it arrives.</Notice>}

        {steps.map((s) =>
          s.state === "refused" && s.kind === "recorded_order" ? (
            <Notice
              key={s.id}
              tone="danger"
              action={
                <View style={styles.actions}>
                  <Button compact variant="secondary" label="Remove this sale" onPress={() => void removeSale()} />
                  <Button compact label="Send again" onPress={() => retryRefused(s.id)} />
                </View>
              }
            >
              {`${s.label} was not accepted by Kheengz: ${s.message ?? "no reason given"}`}
            </Notice>
          ) : s.state === "refused" ? (
            <Notice key={s.id} tone="danger" action={<Button compact variant="secondary" label="Understood" onPress={() => dismissRefusal(s.id)} />}>
              {`${s.label} was not accepted by Kheengz: ${s.message ?? "no reason given"} The order is shown as Kheengz has it.`}
            </Notice>
          ) : (
            <Pending key={s.id}>{`${s.label}, ${dateTime(s.created_at)}`}</Pending>
          ),
        )}

        <Card p={p} title="Buyer">
          <Text style={[styles.strong, { color: p.text }]}>{order.buyer.name}</Text>
          {buyerPhone ? (
            <Pressable onPress={() => void Linking.openURL(`tel:${dialable(buyerPhone)}`)} accessibilityRole="link" accessibilityLabel={`Call ${order.buyer.name}`}>
              <Text style={[styles.link, { color: p.brandText }]}>Call {localPhone(buyerPhone)}</Text>
            </Pressable>
          ) : (
            <Text style={{ color: p.muted }}>No phone given</Text>
          )}
        </Card>

        <Card p={p} title={order.fulfilment === "Delivery" ? "Deliver to" : "Collects from the shop"}>
          {order.delivery ? (
            <>
              {order.delivery.area ? <Text style={[styles.strong, { color: p.text }]}>{order.delivery.area}</Text> : null}
              {order.delivery.street ? <Text style={order.delivery.area ? { color: p.text } : [styles.strong, { color: p.text }]}>{order.delivery.street}</Text> : null}
              {order.delivery.directions ? <Text style={{ color: p.muted }}>{order.delivery.directions}</Text> : null}
              <Pressable onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([order.delivery?.street, order.delivery?.area, "Uganda"].filter(Boolean).join(", "))}`)}
                accessibilityRole="link" accessibilityLabel="Directions in Google Maps">
                <Text style={[styles.link, { color: p.brandText }]}>Directions</Text>
              </Pressable>
            </>
          ) : (
            <Text style={{ color: p.text }}>The buyer comes to the shop.</Text>
          )}
          {order.rider ? <Text style={{ color: p.muted, marginTop: 6 }}>Rider: {order.rider.name}, {localPhone(order.rider.phone)}</Text> : null}
        </Card>

        <Card p={p} title="Items">
          {(order.items ?? []).map((item) => (
            <View key={item.id} style={styles.line}>
              <Text style={{ color: p.text, flex: 1 }}>
                {item.product_name}{item.variant_label ? ` (${item.variant_label})` : ""} × {Number(item.quantity)} {Number(item.quantity) === 1 ? item.unit_name : item.unit_plural}
              </Text>
              <Text style={{ color: p.text, fontWeight: "600" }}>{ugx(item.line_total)}</Text>
            </View>
          ))}
          <View style={[styles.line, styles.total, { borderColor: p.border }]}>
            <Text style={{ color: p.muted }}>Delivery</Text>
            <Text style={{ color: p.text }}>{order.delivery_fee ? ugx(order.delivery_fee) : "Free"}</Text>
          </View>
          <View style={styles.line}>
            <Text style={[styles.strong, { color: p.text }]}>Total · {order.payment_method}</Text>
            <Text style={[styles.strong, { color: p.text }]}>{ugx(order.total)}</Text>
          </View>
          {order.note ? <Text style={{ color: p.muted, marginTop: 6 }}>Note: {order.note}</Text> : null}
        </Card>

        {forward.map((to) => (
          <Pressable key={to} onPress={() => void press(to)} accessibilityRole="button"
            style={({ pressed }) => [styles.primary, { backgroundColor: p.brand, opacity: pressed ? 0.85 : 1 }]}>
            <Text style={[styles.primaryText, { color: p.onBrand }]}>{MOVE_LABEL[to]}</Text>
          </Pressable>
        ))}
        {stops.map((to) => (
          <Pressable key={to} onPress={() => void press(to)} accessibilityRole="button" style={[styles.secondary, { borderColor: p.danger }]}>
            <Text style={{ color: p.danger, fontWeight: "700" }}>{MOVE_LABEL[to]}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <MoveSheet to={asking} order={order} onClose={() => setAsking(null)} onSend={send} />
    </>
  );
}

/** A number the phone can dial: digits with + and the country code, or as typed when local (0772...). */
function dialable(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("0") ? digits : `+${digits}`;
}

function Card({ p, title, children }: { p: Palette; title: string; children: ReactNode }) {
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      <Text style={[styles.cardTitle, { color: p.muted }]}>{title}</Text>
      {children}
    </View>
  );
}

const moveSchema = (sendingOut: boolean) =>
  z
    .object({ riderId: z.string(), name: z.string(), phone: z.string(), reason: z.string() })
    .superRefine((v, ctx) => {
      if (sendingOut) {
        if (v.riderId) return;
        if (v.name.trim().length < 2) ctx.addIssue({ code: "custom", path: ["name"], message: "Enter the rider's name, or choose a saved rider." });
        if (!isValidPhone(toPhoneDigits(v.phone))) ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter the rider's whole phone number: 10 digits starting with 07, or with the country code." });
      } else if (v.reason.trim().length < 3) {
        ctx.addIssue({ code: "custom", path: ["reason"], message: "Say why, in a few words. The buyer is told." });
      }
    });
type MoveValues = z.infer<ReturnType<typeof moveSchema>>;

/**
 * Sending out (which rider: a saved one, or a new name and phone, kept for next time) or stopping (why), as every form:
 * zod and react-hook-form, each mistake under its box with a red border; a header with the title and an X. The saved
 * riders need the network; offline a new name and phone are typed.
 */
function MoveSheet({ to, order, onClose, onSend }: {
  to: ShopOrderStatus | null;
  order: ShopOrder;
  onClose: () => void;
  onSend: (body: { status: ShopOrderStatus; reason?: string; rider_id?: string; rider_name?: string; rider_phone?: string }) => void;
}) {
  const p = usePalette();
  const sendingOut = to === "Out for delivery";
  const vendorId = order.shop?.vendor_id;
  // The riders kept from last time, so sending an order out offline still lists them (src/lib/kept.ts).
  const riders = useQuery({
    ...keptQuery(["riders", vendorId], () => api<Page<Rider>>("GET", `vendors/${vendorId}/riders`, { query: { active: 1, per_page: 50 } })),
    enabled: sendingOut && !!vendorId,
  });
  const { control, handleSubmit, setValue, reset } = useForm<MoveValues>({
    resolver: zodResolver(moveSchema(sendingOut)),
    defaultValues: { riderId: "", name: "", phone: "", reason: "" },
    mode: "onTouched",
  });
  const riderId = useWatch({ control, name: "riderId" });

  const close = () => {
    reset();
    onClose();
  };
  const send = handleSubmit((v) => {
    if (!to) return;
    if (sendingOut) onSend(v.riderId ? { status: to, rider_id: v.riderId } : { status: to, rider_name: v.name.trim(), rider_phone: toPhoneDigits(v.phone) });
    else onSend({ status: to, reason: v.reason.trim() });
    reset();
  });

  return (
    <Modal visible={!!to} animationType="slide" transparent onRequestClose={close} statusBarTranslucent>
      <AboveKeyboard foot style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: p.card }]}>
          <View style={styles.sheetHead}>
            <Text style={[styles.sheetTitle, { color: p.text }]}>{to ? MOVE_LABEL[to] : ""}</Text>
            <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={24} color={p.muted} />
            </Pressable>
          </View>
          <Text style={{ color: p.muted }}>{order.local ? "This order" : `Order ${order.reference}`}</Text>
          {/* Saved riders grow with the shop: the list scrolls, the buttons stay. */}
          <ScrollView style={styles.sheetBody} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
          {sendingOut ? (
            <>
              {riders.isError && !riders.data && <Notice tone="info">Saved riders need the network. Type the rider below; they are saved for next time.</Notice>}
              {(riders.data?.data ?? []).map((r) => (
                <Pressable
                  key={r.id}
                  onPress={() => setValue("riderId", r.id === riderId ? "" : r.id, { shouldValidate: true })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: r.id === riderId }}
                  style={[styles.choice, { borderColor: r.id === riderId ? p.brand : p.border, backgroundColor: r.id === riderId ? p.brandSoft : "transparent" }]}
                >
                  <Text style={{ color: p.text, fontWeight: "600" }}>{r.name}</Text>
                  <Text style={{ color: p.muted }}>{localPhone(r.phone)}</Text>
                </Pressable>
              ))}
              {!riderId && (
                <>
                  <Text style={{ color: p.muted, marginTop: 4 }}>{riders.data?.data.length ? "Or someone new:" : "Who takes it?"}</Text>
                  <FormTextField control={control} name="name" label="Rider's name" icon="person" autoCapitalize="words" placeholder="Enter the rider's name" />
                  <FormTextField control={control} name="phone" label="Rider's phone" icon="phone" keyboardType="phone-pad" placeholder="Enter the rider's phone number" />
                </>
              )}
            </>
          ) : (
            <FormTextField control={control} name="reason" label="Why?" placeholder="Enter the reason" multiline hint="A few words, sent to the buyer." />
          )}
          </ScrollView>
          <View style={styles.sheetButtons}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="Not now" onPress={close} />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant={sendingOut ? "primary" : "danger"} label={to ? MOVE_LABEL[to] ?? to : ""} onPress={() => void send()} />
            </View>
          </View>
        </View>
      </AboveKeyboard>
    </Modal>
  );
}
const styles = StyleSheet.create({
  body: { padding: 12, gap: 12, paddingBottom: 32 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  tag: { overflow: "hidden", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, fontSize: 13, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  cardTitle: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 4 },
  strong: { fontSize: 16, fontWeight: "700" },
  link: { fontWeight: "700", marginTop: 6, minHeight: 32, textAlignVertical: "center" },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 4 },
  total: { borderTopWidth: 1, marginTop: 6, paddingTop: 8 },
  primary: { minHeight: 52, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 4 },
  primaryText: { fontSize: 17, fontWeight: "700" },
  secondary: { minHeight: 48, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  sheetBody: { flexGrow: 0, flexShrink: 1 },
  sheet: { maxHeight: "94%", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 10 },
  sheetTitle: { fontSize: 19, fontWeight: "800", flex: 1 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  choice: { borderWidth: 1, borderRadius: 12, padding: 12 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  sheetButtons: { flexDirection: "row", gap: 10, marginTop: 8 },
  actions: { flexDirection: "row", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" },
});
