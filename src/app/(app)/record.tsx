import { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { usePalette } from "@/constants/brand";
import { ugx } from "@/lib/format";
import { CHANNELS, lineTotal, paymentsFor, quantityWords, toMilli, unitPriceFor } from "@/lib/sales";
import type { OrderChannel, RecordedPayment, SaleProduct, SaleVariant } from "@/lib/types";
import { isValidPhone, toPhoneDigits } from "@/lib/validation";
import { saleShops, searchProducts } from "@/db/local";
import { recordSale } from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { TextField } from "@/components/ui/TextField";

type Channel = Exclude<OrderChannel, "Marketplace">;
interface Line {
  key: string;
  product: SaleProduct;
  variant: SaleVariant;
  quantity: string;
  /** The price the shop sold at; empty means the listed price (with its quantity breaks). */
  price: string;
}

/**
 * Record a sale the shop made itself (D49), with or without a network: how it came (walk-in, phone call, WhatsApp),
 * what was sold from the shop's products on the phone (at the listed price or the shop's own), the buyer, delivery or
 * collection, and how it was paid. Saved on the phone at once and sent by the sync; Kheengz gives the number and
 * checks the stock when it arrives.
 */
export default function RecordSale() {
  const p = usePalette();
  const dialog = useDialog();
  const shops = useLocalRead("sale-shops", saleShops);
  const [shopId, setShopId] = useState<string | null>(null);
  const shop = shops.find((s) => s.id === shopId) ?? shops[0] ?? null;
  const [channel, setChannel] = useState<Channel>("Walk-in");
  const [lines, setLines] = useState<Line[]>([]);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [fulfilment, setFulfilment] = useState<"Delivery" | "Collect">("Delivery");
  const [fee, setFee] = useState("");
  const [street, setStreet] = useState("");
  const [directions, setDirections] = useState("");
  const [note, setNote] = useState("");
  const [payment, setPayment] = useState<RecordedPayment>("Cash");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const walkIn = channel === "Walk-in";
  const delivery = !walkIn && fulfilment === "Delivery";
  const payments = paymentsFor(channel, !walkIn && fulfilment === "Collect");
  const chosenPayment = payments.some((m) => m.value === payment) ? payment : payments[0].value;
  const priced = lines.map((l) => {
    const unit = l.price.trim() ? Math.round(Number(l.price)) : unitPriceFor(l.variant, l.quantity);
    return { ...l, unit, total: lineTotal(unit, l.quantity) };
  });
  const itemsTotal = priced.reduce((sum, l) => sum + l.total, 0);
  const deliveryFee = delivery ? Math.max(0, Math.round(Number(fee) || 0)) : 0;

  const add = (product: SaleProduct, variant: SaleVariant) => {
    setLines((now) => [...now, { key: `${variant.id}-${Date.now()}`, product, variant, quantity: "1", price: "" }]);
    setPicking(false);
    setErrors((e) => ({ ...e, lines: "" }));
  };
  const change = (key: string, patch: Partial<Line>) => setLines((now) => now.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const step = (line: Line, by: number) => {
    const next = Math.max(0, (toMilli(line.quantity) + by * 1000) / 1000);
    change(line.key, { quantity: next > 0 ? String(next) : "1" });
  };

  const check = (): boolean => {
    const found: Record<string, string> = {};
    if (!shop) found.shop = "This phone has no products yet. Add them on the website, then sync.";
    if (lines.length === 0) found.lines = "Add what was sold.";
    priced.forEach((l) => {
      const milli = toMilli(l.quantity);
      if (milli <= 0) found[`q-${l.key}`] = "Enter how many.";
      else if (!l.variant.unit.allows_decimals && milli % 1000 !== 0) found[`q-${l.key}`] = `Whole ${l.variant.unit.plural} only.`;
      if (l.price.trim() && !(Number(l.price) >= 1)) found[`p-${l.key}`] = "Enter a price, or leave it for the listed one.";
    });
    if (!walkIn && name.trim().length < 2) found.name = "Enter the buyer's name.";
    if (!walkIn && !isValidPhone(toPhoneDigits(phone))) found.phone = "Enter the buyer's phone, like 0772 123 456: the rider calls it.";
    if (walkIn && phone.trim() && !isValidPhone(toPhoneDigits(phone))) found.phone = "Enter the whole number, like 0772 123 456, or leave it empty.";
    if (delivery && !street.trim()) found.street = "Say where to deliver.";
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const save = async () => {
    if (!check() || !shop) return;
    const what = walkIn ? "this walk-in sale" : `this ${channel === "WhatsApp" ? "WhatsApp" : "phone"} order`;
    const ok = await dialog.confirm({
      title: `Record ${what}?`,
      message: `${ugx(itemsTotal + deliveryFee)}, ${payments.find((m) => m.value === chosenPayment)?.label.toLowerCase()}. It is saved on this phone now and sent to Kheengz, now or when the network is back.`,
      confirmLabel: "Record",
    });
    if (!ok) return;
    const id = recordSale({
      shop,
      channel,
      name,
      phone: phone.trim() ? toPhoneDigits(phone) : "",
      fulfilment,
      payment_method: chosenPayment,
      delivery_fee: deliveryFee,
      street,
      directions,
      note,
      lines: priced.map((l) => ({
        variant_id: l.variant.id,
        quantity: String(Number(l.quantity)),
        unit_price: l.unit,
        item: {
          id: l.key,
          product_name: l.product.name,
          variant_label: l.variant.label || null,
          quantity: String(Number(l.quantity)),
          unit_name: l.variant.unit.name,
          unit_plural: l.variant.unit.plural,
          unit_price: l.unit,
          line_total: l.total,
        },
      })),
    });
    router.replace({ pathname: "/orders/[id]", params: { id } });
  };

  return (
    <SafeAreaView edges={["bottom"]} style={[styles.screen, { backgroundColor: p.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {errors.shop && <Notice tone="warning">{errors.shop}</Notice>}
          {shops.length > 1 && (
            <Section title="Which shop">
              <View style={styles.chips}>
                {shops.map((s) => (
                  <Chip key={s.id} label={s.name} on={s.id === shop?.id} onPress={() => { setShopId(s.id); setLines([]); }} />
                ))}
              </View>
            </Section>
          )}

          <Section title="How did it come?">
            {CHANNELS.map((c) => (
              <Choice
                key={c.value}
                label={c.label}
                detail={c.detail}
                on={c.value === channel}
                onPress={() => {
                  setChannel(c.value);
                  // Each way of coming starts on its usual payment: a walk-in in cash, an order on delivery.
                  setPayment(paymentsFor(c.value, false)[0].value);
                }}
              />
            ))}
          </Section>

          <Section title="What was sold">
            {priced.map((l) => (
              <View key={l.key} style={[styles.line, { backgroundColor: p.card, borderColor: errors[`q-${l.key}`] || errors[`p-${l.key}`] ? p.danger : p.border }]}>
                <View style={styles.row}>
                  <Text style={[styles.lineName, { color: p.text }]} numberOfLines={2}>
                    {l.product.name}
                    {l.variant.label ? ` (${l.variant.label})` : ""}
                  </Text>
                  <Pressable onPress={() => setLines((now) => now.filter((x) => x.key !== l.key))} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${l.product.name}`}>
                    <Icon name="close" size={20} color={p.muted} />
                  </Pressable>
                </View>
                <View style={styles.row}>
                  <View style={[styles.stepper, { borderColor: p.border }]}>
                    <Pressable onPress={() => step(l, -1)} style={styles.stepButton} accessibilityRole="button" accessibilityLabel="One less">
                      <Text style={[styles.stepText, { color: p.brandText }]}>−</Text>
                    </Pressable>
                    <TextInput value={l.quantity} onChangeText={(t) => change(l.key, { quantity: t.replace(/[^0-9.]/g, "") })} keyboardType="decimal-pad" style={[styles.qty, { color: p.text }]} accessibilityLabel="How many" />
                    <Pressable onPress={() => step(l, 1)} style={styles.stepButton} accessibilityRole="button" accessibilityLabel="One more">
                      <Text style={[styles.stepText, { color: p.brandText }]}>+</Text>
                    </Pressable>
                  </View>
                  <Text style={{ color: p.muted, flex: 1 }}>{l.variant.unit.plural}</Text>
                  <Text style={[styles.lineTotal, { color: p.text }]}>{ugx(l.total)}</Text>
                </View>
                <TextField
                  label="Price each"
                  value={l.price}
                  onChangeText={(t) => change(l.key, { price: t.replace(/\D/g, "") })}
                  keyboardType="number-pad"
                  placeholder={`${ugx(unitPriceFor(l.variant, l.quantity))}, the listed price`}
                  hint={l.variant.track_stock && l.variant.free !== null ? `About ${l.variant.free} free when last synced` : undefined}
                  error={errors[`q-${l.key}`] || errors[`p-${l.key}`] || undefined}
                />
              </View>
            ))}
            {errors.lines ? <Notice tone="danger">{errors.lines}</Notice> : null}
            <Button variant="secondary" icon="orders" label="Add a product" onPress={() => setPicking(true)} disabled={!shop} />
          </Section>

          <Section title={walkIn ? "The buyer (optional)" : "The buyer"}>
            <TextField label="Name" value={name} onChangeText={setName} autoCapitalize="words" placeholder={walkIn ? "Walk-in buyer" : "Their name"} error={errors.name} />
            <TextField label="Phone" icon="phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="0772 123 456" error={errors.phone} hint={walkIn ? "For a receipt later, or leave it empty." : undefined} />
          </Section>

          {!walkIn && (
            <Section title="Delivery or collection">
              <View style={styles.chips}>
                <Chip label="Deliver" on={fulfilment === "Delivery"} onPress={() => setFulfilment("Delivery")} />
                <Chip label="They collect" on={fulfilment === "Collect"} onPress={() => setFulfilment("Collect")} />
              </View>
              {delivery && (
                <>
                  <TextField label="Where" icon="location" value={street} onChangeText={setStreet} placeholder="Ntinda, near the stage" error={errors.street} />
                  <TextField label="Directions (optional)" value={directions} onChangeText={setDirections} placeholder="The blue gate" />
                  <TextField label="Delivery fee" value={fee} onChangeText={(t) => setFee(t.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="0" hint="UGX, added to the total." />
                </>
              )}
            </Section>
          )}

          <Section title="How was it paid?">
            {payments.map((m) => (
              <Choice key={m.value} label={m.label} on={m.value === chosenPayment} onPress={() => setPayment(m.value)} />
            ))}
          </Section>

          <TextField label="Note (optional)" value={note} onChangeText={setNote} placeholder="Anything to remember" multiline />

          <View style={[styles.summary, { backgroundColor: p.card, borderColor: p.border }]}>
            <Row label="Items" value={ugx(itemsTotal)} />
            {delivery && <Row label="Delivery" value={deliveryFee ? ugx(deliveryFee) : "Free"} />}
            <Row label="Total" value={ugx(itemsTotal + deliveryFee)} strong />
            {walkIn && <Text style={{ color: p.muted, fontSize: 13 }}>Walk-ins pay Kheengz no commission.</Text>}
          </View>
          <Button label={walkIn ? "Record the sale" : "Record the order"} onPress={() => void save()} />
        </ScrollView>
      </KeyboardAvoidingView>
      {shop && <ProductPicker shopId={shop.id} visible={picking} onClose={() => setPicking(false)} onPick={add} />}
    </SafeAreaView>
  );
}

/** The shop's products on this phone, searched, 20 at a time with how many of how many; a variant chosen in place. */
function ProductPicker({ shopId, visible, onClose, onPick }: { shopId: string; visible: boolean; onClose: () => void; onPick: (p: SaleProduct, v: SaleVariant) => void }) {
  const p = usePalette();
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(20);
  const [open, setOpen] = useState<string | null>(null);
  const found = useLocalRead(`sale-products|${shopId}|${search.trim()}|${limit}`, () => searchProducts({ shopId, search, limit }));
  const words = useMemo(() => (found.total ? `Showing ${found.rows.length} of ${found.total}` : ""), [found]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.screen, { backgroundColor: p.background }]}>
        <View style={[styles.pickerHead, { borderColor: p.border, backgroundColor: p.card }]}>
          <Text style={[styles.pickerTitle, { color: p.text }]}>Add a product</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="close" size={24} color={p.muted} />
          </Pressable>
        </View>
        <View style={{ padding: 12 }}>
          <TextField label="Search" icon="search" value={search} onChangeText={(t) => { setSearch(t); setLimit(20); }} placeholder="Product name" autoFocus />
        </View>
        <FlatList
          data={found.rows}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: 12, gap: 10 }}
          keyboardShouldPersistTaps="handled"
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (found.rows.length < found.total) setLimit((n) => n + 20);
          }}
          ListHeaderComponent={words ? <Text style={{ color: p.muted, fontSize: 13 }}>{words}</Text> : undefined}
          ListEmptyComponent={<Text style={{ color: p.muted, textAlign: "center", marginTop: 24 }}>{search ? `No product matches "${search}".` : "No products on this phone yet."}</Text>}
          renderItem={({ item }) => {
            const several = item.variants.length > 1;
            return (
              <View style={[styles.line, { backgroundColor: p.card, borderColor: p.border }]}>
                <Pressable
                  onPress={() => (several ? setOpen(open === item.id ? null : item.id) : item.variants[0] && onPick(item, item.variants[0]))}
                  accessibilityRole="button"
                  style={styles.row}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: p.text, fontWeight: "700", fontSize: 15 }}>{item.name}</Text>
                    <Text style={{ color: p.muted, fontSize: 13 }}>
                      {several ? `${item.variants.length} kinds` : `${ugx(item.variants[0]?.price)} a ${item.variants[0]?.unit.name ?? "piece"}`}
                    </Text>
                  </View>
                  <Icon name={several ? "chevronRight" : "check"} size={20} color={p.brandText} />
                </Pressable>
                {several && open === item.id && (
                  <View style={styles.chips}>
                    {item.variants.map((v) => (
                      <Chip key={v.id} label={`${v.label || "Standard"} · ${ugx(v.price)}${v.track_stock && v.free !== null ? ` · ${quantityWords(v.free, v.unit)}` : ""}`} on={false} onPress={() => onPick(item, v)} />
                    ))}
                  </View>
                )}
              </View>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: p.muted }]}>
        {title.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

function Choice({ label, detail, on, onPress }: { label: string; detail?: string; on: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.choice, { backgroundColor: on ? p.brandSoft : p.card, borderColor: on ? p.brand : p.border, borderWidth: on ? 1.5 : 1 }]}>
      <View style={[styles.dot, { borderColor: on ? p.brand : p.muted }]}>{on && <View style={[styles.dotInner, { backgroundColor: p.brand }]} />}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: on ? p.brandText : p.text, fontWeight: "700", fontSize: 15 }}>{label}</Text>
        {detail ? <Text style={{ color: p.muted, fontSize: 13 }}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, { backgroundColor: on ? p.brand : p.card, borderColor: on ? p.brand : p.border }]}>
      <Text style={{ color: on ? p.onBrand : p.text, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const p = usePalette();
  return (
    <View style={styles.row}>
      <Text style={{ color: strong ? p.text : p.muted, fontWeight: strong ? "800" : "400", fontSize: strong ? 17 : 15 }}>{label}</Text>
      <Text style={{ color: p.text, fontWeight: strong ? "800" : "600", fontSize: strong ? 17 : 15 }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, gap: 18, paddingBottom: 40 },
  section: { gap: 10 },
  sectionTitle: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  choice: { borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dotInner: { width: 10, height: 10, borderRadius: 5 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, justifyContent: "center" },
  line: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  lineName: { flex: 1, fontSize: 15, fontWeight: "700" },
  lineTotal: { fontSize: 15, fontWeight: "800" },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10 },
  stepButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 22, fontWeight: "800" },
  qty: { minWidth: 48, textAlign: "center", fontSize: 16, fontWeight: "700" },
  summary: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  pickerHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1 },
  pickerTitle: { fontSize: 19, fontWeight: "800" },
});
