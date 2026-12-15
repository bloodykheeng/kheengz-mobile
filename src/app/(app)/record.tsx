import { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Controller, useFieldArray, useForm, useWatch, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { usePalette } from "@/constants/brand";
import { ugx } from "@/lib/format";
import { CHANNELS, lineTotal, paymentsFor, quantityWords, toMilli, unitPriceFor } from "@/lib/sales";
import type { SaleProduct, SaleVariant } from "@/lib/types";
import { isValidPhone, toPhoneDigits } from "@/lib/validation";
import { saleShops, searchProducts } from "@/db/local";
import { recordSale } from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { StepBar, StepFooter } from "@/components/ui/Steps";
import { FormTextField } from "@/components/ui/TextField";

const CHANNEL_VALUES = ["Walk-in", "Phone call", "WhatsApp"] as const;
const PAYMENT_VALUES = ["Pay on delivery", "Cash", "Mobile Money to the shop"] as const;
type Picked = Record<string, { product: SaleProduct; variant: SaleVariant }>;

/** The rules, with what the phone knows of each chosen product (its unit, how many are free). */
function makeSchema(picked: Picked) {
  return z
    .object({
      channel: z.enum(CHANNEL_VALUES),
      lines: z.array(z.object({ key: z.string(), variantId: z.string(), quantity: z.string(), price: z.string() })).min(1, "Add what was sold."),
      name: z.string(),
      phone: z.string(),
      fulfilment: z.enum(["Delivery", "Collect"]),
      street: z.string(),
      directions: z.string().max(300, "Keep it under 300 characters."),
      fee: z.string(),
      payment: z.enum(PAYMENT_VALUES),
      note: z.string().max(500, "Keep it under 500 characters."),
    })
    .superRefine((v, ctx) => {
      const walkIn = v.channel === "Walk-in";
      // How much of each kind this sale takes, to hold it against what is free.
      const asked = new Map<string, number>();
      v.lines.forEach((l) => asked.set(l.variantId, (asked.get(l.variantId) ?? 0) + toMilli(l.quantity)));
      v.lines.forEach((l, i) => {
        const chosen = picked[l.variantId];
        const milli = toMilli(l.quantity);
        if (milli <= 0) ctx.addIssue({ code: "custom", path: ["lines", i, "quantity"], message: "Enter how many." });
        else if (chosen && !chosen.variant.unit.allows_decimals && milli % 1000 !== 0) ctx.addIssue({ code: "custom", path: ["lines", i, "quantity"], message: `Whole ${chosen.variant.unit.plural} only.` });
        else if (chosen?.variant.track_stock && chosen.variant.free !== null && (asked.get(l.variantId) ?? 0) > toMilli(chosen.variant.free)) {
          ctx.addIssue({ code: "custom", path: ["lines", i, "quantity"], message: `Only ${quantityWords(chosen.variant.free, chosen.variant.unit)} available. Add stock first, or sell fewer.` });
        }
        if (l.price.trim() && !(Number(l.price) >= 1)) ctx.addIssue({ code: "custom", path: ["lines", i, "price"], message: "Enter a price, or leave it empty for the listed one." });
      });
      if (!walkIn && v.name.trim().length < 2) ctx.addIssue({ code: "custom", path: ["name"], message: "Enter the buyer's name." });
      if (!walkIn && !isValidPhone(toPhoneDigits(v.phone))) ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter the buyer's whole phone number: 10 digits starting with 07. The rider calls it." });
      if (walkIn && v.phone.trim() && !isValidPhone(toPhoneDigits(v.phone))) ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter the whole phone number, 10 digits starting with 07, or leave it empty." });
      if (!walkIn && v.fulfilment === "Delivery" && !v.street.trim()) ctx.addIssue({ code: "custom", path: ["street"], message: "Say where to deliver." });
      if (walkIn && v.payment === "Pay on delivery") ctx.addIssue({ code: "custom", path: ["payment"], message: "A walk-in pays there and then: cash or Mobile Money." });
    });
}
type Values = z.infer<ReturnType<typeof makeSchema>>;

/** Which step each field is on, to mark the steps with mistakes and go to the first. */
const STEP_OF: Record<string, number> = { channel: 0, lines: 0, name: 1, phone: 1, fulfilment: 1, street: 1, directions: 1, fee: 1, payment: 2, note: 2 };
const STEPS = ["The sale", "The buyer", "Payment"];

/**
 * Record a sale the shop made itself (D49), with or without a network, in three steps the person can move between
 * freely (bloodykheeng, 14 Dec 2026): the sale (how it came, what was sold), the buyer (and delivery or collection for
 * an order), and payment with the totals. Each mistake shows under its box with a red border (zod and react-hook-form,
 * as every form); a step holding one is marked. Saved on the phone at once and sent by the sync; Kheengz gives the
 * number and checks the stock again when it arrives.
 */
export default function RecordSale() {
  const p = usePalette();
  const dialog = useDialog();
  const shops = useLocalRead("sale-shops", saleShops);
  const [shopId, setShopId] = useState<string | null>(null);
  const shop = shops.find((s) => s.id === shopId) ?? shops[0] ?? null;
  const [picked, setPicked] = useState<Picked>({});
  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState<number[]>([0]);
  const [picking, setPicking] = useState(false);
  const schema = useMemo(() => makeSchema(picked), [picked]);

  const { control, handleSubmit, setValue, formState: { errors, isSubmitted } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { channel: "Walk-in", lines: [], name: "", phone: "", fulfilment: "Delivery", street: "", directions: "", fee: "", payment: "Cash", note: "" },
    mode: "onTouched",
  });
  const lines = useFieldArray({ control, name: "lines" });
  const values = useWatch({ control });
  const channel = values.channel ?? "Walk-in";
  const walkIn = channel === "Walk-in";
  const delivery = !walkIn && values.fulfilment === "Delivery";
  const payments = paymentsFor(channel, !walkIn && values.fulfilment === "Collect");

  const priced = (values.lines ?? []).map((l) => {
    const chosen = l.variantId ? picked[l.variantId] : undefined;
    const unit = l.price?.trim() ? Math.round(Number(l.price)) : chosen ? unitPriceFor(chosen.variant, l.quantity ?? "0") : 0;
    return { unit, total: lineTotal(unit, l.quantity ?? "0") };
  });
  const itemsTotal = priced.reduce((sum, l) => sum + l.total, 0);
  const deliveryFee = delivery ? Math.max(0, Math.round(Number(values.fee) || 0)) : 0;

  const wrongSteps = new Set(Object.keys(errors).map((k) => STEP_OF[k] ?? 0));
  const go = (i: number) => {
    setStep(i);
    setSeen((s) => (s.includes(i) ? s : [...s, i]));
  };

  const add = (product: SaleProduct, variant: SaleVariant) => {
    setPicked((now) => ({ ...now, [variant.id]: { product, variant } }));
    lines.append({ key: `${variant.id}-${Date.now()}`, variantId: variant.id, quantity: "1", price: "" });
    setPicking(false);
  };

  const save = handleSubmit(
    async (v) => {
      if (!shop) return;
      const what = walkIn ? "this walk-in sale" : `this ${channel === "WhatsApp" ? "WhatsApp" : "phone"} order`;
      const paid = payments.find((m) => m.value === v.payment)?.label.toLowerCase() ?? "";
      const ok = await dialog.confirm({
        title: `Record ${what}?`,
        message: `${ugx(itemsTotal + deliveryFee)}, ${paid}. It is saved on this phone now and sent to Kheengz, now or when the network is back.`,
        confirmLabel: "Record",
      });
      if (!ok) return;
      const id = recordSale({
        shop,
        channel: v.channel,
        name: v.name,
        phone: v.phone.trim() ? toPhoneDigits(v.phone) : "",
        fulfilment: v.fulfilment,
        payment_method: v.payment,
        delivery_fee: deliveryFee,
        street: v.street,
        directions: v.directions,
        note: v.note,
        lines: v.lines.map((l, i) => {
          const { product, variant } = picked[l.variantId];
          const quantity = String(Number(l.quantity));
          return {
            product_id: product.id,
            variant_id: variant.id,
            quantity,
            unit_price: priced[i].unit,
            item: { id: l.key, product_name: product.name, variant_label: variant.label || null, quantity, unit_name: variant.unit.name, unit_plural: variant.unit.plural, unit_price: priced[i].unit, line_total: priced[i].total },
          };
        }),
      });
      router.replace({ pathname: "/orders/[id]", params: { id } });
    },
    (found: FieldErrors<Values>) => go(Math.min(...Object.keys(found).map((k) => STEP_OF[k] ?? 0))),
  );

  const linesMessage = errors.lines?.root?.message ?? errors.lines?.message;

  return (
    <SafeAreaView edges={["bottom"]} style={[styles.screen, { backgroundColor: p.background }]}>
      <StepBar steps={STEPS.map((title, i) => ({ title, wrong: isSubmitted && wrongSteps.has(i), seen: seen.includes(i) }))} current={step} onGo={go} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {!shop && <Notice tone="warning">This phone has no products yet. Add them on the website, then sync.</Notice>}

          {step === 0 && (
            <>
              {shops.length > 1 && (
                <Section title="Which shop">
                  <View style={styles.chips}>
                    {shops.map((s) => (
                      <Chip key={s.id} label={s.name} on={s.id === shop?.id} onPress={() => { setShopId(s.id); lines.replace([]); }} />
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
                      setValue("channel", c.value, { shouldValidate: isSubmitted });
                      // Each way of coming starts on its usual payment: a walk-in in cash, an order on delivery.
                      setValue("payment", paymentsFor(c.value, false)[0].value, { shouldValidate: isSubmitted });
                    }}
                  />
                ))}
              </Section>
              <Section title="What was sold">
                {lines.fields.map((field, i) => {
                  const chosen = picked[field.variantId];
                  if (!chosen) return null;
                  const lineErrors = errors.lines?.[i];
                  const quantityError = lineErrors?.quantity?.message;
                  return (
                    <View key={field.id} style={[styles.line, { backgroundColor: p.card, borderColor: quantityError || lineErrors?.price ? p.danger : p.border }]}>
                      <View style={styles.row}>
                        <Text style={[styles.lineName, { color: p.text }]} numberOfLines={2}>
                          {chosen.product.name}
                          {chosen.variant.label ? ` (${chosen.variant.label})` : ""}
                        </Text>
                        <Pressable onPress={() => lines.remove(i)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${chosen.product.name}`}>
                          <Icon name="close" size={20} color={p.muted} />
                        </Pressable>
                      </View>
                      <Controller
                        control={control}
                        name={`lines.${i}.quantity`}
                        render={({ field: q }) => (
                          <View style={styles.row}>
                            <View style={[styles.stepper, { borderColor: quantityError ? p.danger : p.border, borderWidth: quantityError ? 1.5 : 1 }]}>
                              <Pressable onPress={() => q.onChange(String(Math.max(1000, toMilli(q.value) - 1000) / 1000))} style={styles.stepButton} accessibilityRole="button" accessibilityLabel="One less">
                                <Text style={[styles.stepText, { color: p.brandText }]}>−</Text>
                              </Pressable>
                              <TextInput value={q.value} onChangeText={(t) => q.onChange(t.replace(/[^0-9.]/g, ""))} onBlur={q.onBlur} keyboardType="decimal-pad" style={[styles.qty, { color: p.text }]} accessibilityLabel="How many" accessibilityHint={quantityError} />
                              <Pressable onPress={() => q.onChange(String((toMilli(q.value) + 1000) / 1000))} style={styles.stepButton} accessibilityRole="button" accessibilityLabel="One more">
                                <Text style={[styles.stepText, { color: p.brandText }]}>+</Text>
                              </Pressable>
                            </View>
                            <Text style={{ color: p.muted, flex: 1 }}>{chosen.variant.unit.plural}</Text>
                            <Text style={[styles.lineTotal, { color: p.text }]}>{ugx(priced[i]?.total ?? 0)}</Text>
                          </View>
                        )}
                      />
                      {quantityError ? (
                        <FieldMessage text={quantityError} />
                      ) : chosen.variant.track_stock && chosen.variant.free !== null ? (
                        <Text style={{ color: p.muted, fontSize: 13 }}>{`${quantityWords(chosen.variant.free, chosen.variant.unit)} available on this phone's count`}</Text>
                      ) : null}
                      <FormTextField control={control} name={`lines.${i}.price`} label="Price each" keyboardType="number-pad" transform={(t) => t.replace(/\D/g, "")} placeholder={`${ugx(unitPriceFor(chosen.variant, values.lines?.[i]?.quantity ?? "1"))}, the listed price`} />
                    </View>
                  );
                })}
                {linesMessage ? <FieldMessage text={linesMessage} /> : null}
                <Button variant="secondary" icon="orders" label="Add a product" onPress={() => setPicking(true)} disabled={!shop} />
              </Section>
            </>
          )}

          {step === 1 && (
            <>
              <Section title={walkIn ? "The buyer (optional for a walk-in)" : "The buyer"}>
                <FormTextField control={control} name="name" label="Name" autoCapitalize="words" placeholder="Enter the buyer's name" />
                <FormTextField control={control} name="phone" label="Phone" icon="phone" keyboardType="phone-pad" placeholder="Enter the buyer's phone number" hint={walkIn ? "For a receipt later, or leave it empty." : "The rider calls it; Kheengz texts the order number."} />
              </Section>
              {!walkIn && (
                <Section title="Delivery or collection">
                  <Controller
                    control={control}
                    name="fulfilment"
                    render={({ field }) => (
                      <View style={styles.chips}>
                        <Chip label="Deliver" on={field.value === "Delivery"} onPress={() => field.onChange("Delivery")} />
                        <Chip label="They collect" on={field.value === "Collect"} onPress={() => field.onChange("Collect")} />
                      </View>
                    )}
                  />
                  {delivery && (
                    <>
                      <FormTextField control={control} name="street" label="Where" icon="location" placeholder="Enter the delivery place" />
                      <FormTextField control={control} name="directions" label="Directions (optional)" placeholder="Enter the directions" />
                      <FormTextField control={control} name="fee" label="Delivery fee" keyboardType="number-pad" transform={(t) => t.replace(/\D/g, "")} placeholder="Enter the delivery fee" hint="UGX, added to the total." />
                    </>
                  )}
                </Section>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <Section title="How was it paid?">
                <Controller
                  control={control}
                  name="payment"
                  render={({ field, fieldState }) => (
                    <>
                      {payments.map((m) => (
                        <Choice key={m.value} label={m.label} on={m.value === field.value} wrong={!!fieldState.error} onPress={() => field.onChange(m.value)} />
                      ))}
                      {fieldState.error?.message ? <FieldMessage text={fieldState.error.message} /> : null}
                    </>
                  )}
                />
              </Section>
              <FormTextField control={control} name="note" label="Note (optional)" placeholder="Enter a note" multiline />
              <View style={[styles.summary, { backgroundColor: p.card, borderColor: p.border }]}>
                <Row label={`Items (${lines.fields.length})`} value={ugx(itemsTotal)} />
                {delivery && <Row label="Delivery" value={deliveryFee ? ugx(deliveryFee) : "Free"} />}
                <Row label="Total" value={ugx(itemsTotal + deliveryFee)} strong />
                {walkIn && <Text style={{ color: p.muted, fontSize: 13 }}>Walk-ins pay Kheengz no commission.</Text>}
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <StepFooter
        summary={<Text style={{ color: p.text, fontWeight: "800", fontSize: 16 }}>{`Total ${ugx(itemsTotal + deliveryFee)}`}</Text>}
        onBack={step > 0 ? () => go(step - 1) : undefined}
        next={step < STEPS.length - 1 ? <Button label="Next" onPress={() => go(step + 1)} /> : <Button label={walkIn ? "Record the sale" : "Record the order"} onPress={() => void save()} disabled={!shop} />}
      />
      {shop && <ProductPicker shopId={shop.id} visible={picking} onClose={() => setPicking(false)} onPick={add} />}
    </SafeAreaView>
  );
}

/** The shop's products on this phone, searched, 20 at a time with how many of how many; a kind chosen in place. */
function ProductPicker({ shopId, visible, onClose, onPick }: { shopId: string; visible: boolean; onClose: () => void; onPick: (p: SaleProduct, v: SaleVariant) => void }) {
  const p = usePalette();
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(20);
  const [open, setOpen] = useState<string | null>(null);
  const found = useLocalRead(`sale-products|${shopId}|${search.trim()}|${limit}`, () => searchProducts({ shopId, search, limit }));
  const none = (v: SaleVariant) => v.track_stock && v.free !== null && Number(v.free) <= 0;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.screen, { backgroundColor: p.background }]}>
        <View style={[styles.pickerHead, { borderColor: p.border, backgroundColor: p.card }]}>
          <Text style={[styles.pickerTitle, { color: p.text }]}>Add a product</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="close" size={24} color={p.muted} />
          </Pressable>
        </View>
        <View style={[styles.search, { borderColor: p.border, backgroundColor: p.card }]}>
          <Icon name="search" size={18} color={p.muted} />
          <TextInput value={search} onChangeText={(t) => { setSearch(t); setLimit(20); }} placeholder="Search products" placeholderTextColor={p.muted} style={{ flex: 1, color: p.text, fontSize: 16, paddingVertical: 10 }} accessibilityLabel="Search products" />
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
          ListHeaderComponent={found.total ? <Text style={{ color: p.muted, fontSize: 13 }}>{`Showing ${found.rows.length} of ${found.total}`}</Text> : undefined}
          ListEmptyComponent={<Text style={{ color: p.muted, textAlign: "center", marginTop: 24 }}>{search ? `No product matches "${search}".` : "No products on this phone yet."}</Text>}
          renderItem={({ item }) => {
            const several = item.variants.length > 1;
            const only = item.variants[0];
            const soldOut = !several && only !== undefined && none(only);
            return (
              <View style={[styles.line, { backgroundColor: p.card, borderColor: p.border, opacity: soldOut ? 0.55 : 1 }]}>
                <Pressable
                  disabled={soldOut}
                  onPress={() => (several ? setOpen(open === item.id ? null : item.id) : only && onPick(item, only))}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: soldOut }}
                  style={styles.row}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: p.text, fontWeight: "700", fontSize: 15 }}>{item.name}</Text>
                    <Text style={{ color: soldOut ? p.danger : p.muted, fontSize: 13 }}>
                      {several ? `${item.variants.length} kinds` : soldOut ? "Out of stock" : `${ugx(only?.price)} a ${only?.unit.name ?? "piece"}`}
                    </Text>
                  </View>
                  <Icon name={several ? "chevronRight" : "check"} size={20} color={soldOut ? p.muted : p.brandText} />
                </Pressable>
                {several && open === item.id && (
                  <View style={styles.chips}>
                    {item.variants.map((v) => (
                      <Chip
                        key={v.id}
                        disabled={none(v)}
                        label={`${v.label || "Standard"} · ${ugx(v.price)} · ${v.track_stock && v.free !== null ? (none(v) ? "out of stock" : `${quantityWords(v.free, v.unit)} available`) : "not counted"}`}
                        on={false}
                        onPress={() => onPick(item, v)}
                      />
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

function FieldMessage({ text }: { text: string }) {
  const p = usePalette();
  return (
    <View style={styles.message} accessibilityLiveRegion="polite">
      <Icon name="alert" size={14} color={p.danger} />
      <Text style={{ color: p.danger, fontSize: 13, flexShrink: 1 }}>{text}</Text>
    </View>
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

function Choice({ label, detail, on, wrong, onPress }: { label: string; detail?: string; on: boolean; wrong?: boolean; onPress: () => void }) {
  const p = usePalette();
  const border = wrong ? p.danger : on ? p.brand : p.border;
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.choice, { backgroundColor: on ? p.brandSoft : p.card, borderColor: border, borderWidth: on || wrong ? 1.5 : 1 }]}>
      <View style={[styles.dot, { borderColor: on ? p.brand : p.muted }]}>{on && <View style={[styles.dotInner, { backgroundColor: p.brand }]} />}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: on ? p.brandText : p.text, fontWeight: "700", fontSize: 15 }}>{label}</Text>
        {detail ? <Text style={{ color: p.muted, fontSize: 13 }}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

function Chip({ label, on, onPress, disabled }: { label: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled }}
      style={[styles.chip, { backgroundColor: on ? p.brand : p.card, borderColor: on ? p.brand : p.border, opacity: disabled ? 0.5 : 1 }]}
    >
      <Text style={{ color: on ? p.onBrand : disabled ? p.muted : p.text, fontWeight: "700" }}>{label}</Text>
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
  body: { padding: 16, gap: 18, paddingBottom: 24 },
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
  stepper: { flexDirection: "row", alignItems: "center", borderRadius: 10 },
  stepButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 22, fontWeight: "800" },
  qty: { minWidth: 48, textAlign: "center", fontSize: 16, fontWeight: "700" },
  summary: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  message: { flexDirection: "row", alignItems: "center", gap: 6 },
  pickerHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1 },
  pickerTitle: { fontSize: 19, fontWeight: "800" },
  search: { margin: 12, minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
});
