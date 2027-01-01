import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { FlatList, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { ugx } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { ulid } from "@/lib/ulid";
import { isValidPhone, toPhoneDigits } from "@/lib/validation";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { buying } from "@/market/api";
import { buyerDetails, cart, forgetPlace, rememberOrder, removeFromCart, saveBuyerDetails, savedPlaces, savePlace, useMarketRead } from "@/market/store";
import type { Fulfilment, Gateway, PayMethod, QuoteShop, ShopChoice } from "@/market/types";
import { AboveKeyboard } from "@/components/ui/keyboard";

/** How a way to pay reads to the buyer, as on the website. */
function payLabel(method: PayMethod, fulfilment: Fulfilment | null): { title: string; detail: string } {
  if (method === "Pay on delivery") return fulfilment === "Collect" ? { title: "Pay when I collect", detail: "Cash or Mobile Money at the shop." } : { title: "Pay on delivery", detail: "Cash or Mobile Money to the rider." };
  if (method === "Mobile Money") return { title: "Pay now by Mobile Money", detail: "MTN or Airtel. A prompt comes to your phone." };
  return { title: "Pay now by card", detail: "Visa or Mastercard, on MarzPay's secure page." };
}

/**
 * Checkout with no account and no code (D47), the website's twin: your phone and name, where to deliver, each shop's
 * delivery or collection and how to pay it (Kheengz prices everything again), and Place order. Buy now checks out one
 * line (`?buy=<variant>:<quantity>`), otherwise the cart. Needs the network: said plainly.
 */
export default function Checkout() {
  const p = usePalette();
  const { buy } = useLocalSearchParams<{ buy?: string }>();
  const lines = useMemo(() => {
    const [variant_id, quantity] = (buy ?? "").split(":");
    if (variant_id && Number(quantity) > 0) return [{ variant_id, quantity }];
    return cart().map((l) => ({ variant_id: l.variant_id, quantity: l.quantity }));
  }, [buy]);
  const fromCart = !buy;
  const saved = useMemo(() => buyerDetails(), []);
  const [checkoutId] = useState(ulid);
  const [name, setName] = useState(saved?.name ?? "");
  const [phone, setPhone] = useState(saved?.phone ?? "");
  const [email, setEmail] = useState(saved?.email ?? "");
  const [area, setArea] = useState(saved?.area ?? null);
  const [street, setStreet] = useState(saved?.street ?? "");
  const [directions, setDirections] = useState(saved?.directions ?? "");
  const [note, setNote] = useState("");
  const places = useMarketRead("places", savedPlaces);
  const [choices, setChoices] = useState<Record<string, ShopChoice>>({});
  const [gateway, setGateway] = useState<Gateway | null>(null);
  const [payPhone, setPayPhone] = useState("");
  const [picking, setPicking] = useState(false);
  const streetBox = useRef<ComponentRef<typeof TextInput>>(null);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const quote = useQuery({
    queryKey: ["quote", lines, area?.id ?? null, choices],
    queryFn: () => buying.quote(lines, area?.id ?? null, choices),
    placeholderData: (previous) => previous,
    enabled: lines.length > 0,
  });
  const shops = quote.data?.shops ?? [];
  const delivering = shops.some((s) => s.fulfilment === "Delivery");
  const payOnline = quote.data?.pay_online ?? null;
  const onlineMethod = shops.find((s) => s.payment_method !== "Pay on delivery")?.payment_method ?? null;
  const wallet = gateway && payOnline?.gateways.includes(gateway) ? gateway : (payOnline?.gateways[0] ?? null);
  const phoneOk = isValidPhone(toPhoneDigits(phone));
  const missing = [
    !phoneOk && "your phone number",
    name.trim().length < 2 && "your name",
    delivering && !area && "where to deliver",
    delivering && !street.trim() && "the street or landmark",
  ].filter(Boolean) as string[];
  const ready = missing.length === 0 && !!quote.data?.can_place && (onlineMethod !== "Mobile Money" || !!wallet) && !quote.isFetching;

  useEffect(() => {
    if (lines.length === 0) router.back();
  }, [lines.length]);

  const place = async () => {
    setPlacing(true);
    setError(null);
    try {
      const placed = await buying.place({
        checkout_id: checkoutId,
        name: name.trim(),
        phone: toPhoneDigits(phone),
        email: email.trim() || null,
        delivery_area_id: delivering ? (area?.id ?? null) : null,
        street: delivering ? street.trim() : null,
        directions: delivering ? directions.trim() || null : null,
        note: note.trim() || null,
        lines,
        shops: Object.fromEntries(shops.map((s) => [s.shop.id, { fulfilment: s.fulfilment, payment_method: s.payment_method }])),
        source: "app",
        gateway: onlineMethod === "Mobile Money" ? wallet : null,
        pay_phone: onlineMethod === "Mobile Money" ? payPhone.trim() || null : null,
      });
      // This phone keeps the order's key (D47) and the buyer's details for next time; the cart lines leave.
      rememberOrder({ number: placed.data.number, key: checkoutId, placed_at: new Date().toISOString(), total: placed.data.total, shops: placed.data.parts.map((x) => x.shop.name).join(", ") });
      saveBuyerDetails({ name: name.trim(), phone, email: email.trim(), area, street: street.trim(), directions: directions.trim() });
      if (delivering && area) savePlace({ area, street: street.trim(), directions: directions.trim() });
      if (fromCart) removeFromCart(lines.map((l) => l.variant_id));
      router.replace({ pathname: "/order/[number]", params: { number: placed.data.number, placed: "1" } });
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("Something went wrong. Try again.", 0));
      void quote.refetch();
      setPlacing(false);
    }
  };

  // As the list closes Android would put the cursor in the page's first box, the phone number: go on to the street instead.
  const leavePicker = () => {
    setPicking(false);
    setTimeout(() => (street.trim() ? Keyboard.dismiss() : streetBox.current?.focus()), 400);
  };

  const field = [styles.input, { color: p.text, borderColor: p.border, backgroundColor: p.card }];

  return (
    <AboveKeyboard foot style={{ flex: 1, backgroundColor: p.background }}>
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          <Card title="You">
            <Label text="Phone number" />
            <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="Enter your phone number" placeholderTextColor={p.muted} style={[field, phone.trim() && !phoneOk ? { borderColor: p.danger } : null]} accessibilityLabel="Phone number" />
            <Text style={{ color: p.muted, fontSize: 13 }}>The rider calls it, and the order number comes by SMS. No account, no code.</Text>
            {(error?.field("phone") || (phone.trim() !== "" && !phoneOk)) && <Text style={{ color: p.danger }}>{error?.field("phone") ?? "Enter your whole phone number: 10 digits starting with 07."}</Text>}
            <Label text="Your name" />
            <TextInput value={name} onChangeText={setName} autoComplete="name" autoCapitalize="words" placeholder="Enter your name" placeholderTextColor={p.muted} style={field} accessibilityLabel="Your name" />
            {error?.field("name") && <Text style={{ color: p.danger }}>{error.field("name")}</Text>}
            <Label text="Email (optional, for a receipt)" />
            <TextInput value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="Enter your email" placeholderTextColor={p.muted} style={field} accessibilityLabel="Email" />
          </Card>

          <Card title="Where to?">
            {places.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Places you used before">
                {places.map((pl) => {
                  const on = area?.id === pl.area.id && street.trim().toLowerCase() === pl.street.trim().toLowerCase();
                  return (
                    <View key={`${pl.area.id}|${pl.street}`} style={[styles.place, { borderColor: on ? p.brand : p.border, backgroundColor: on ? p.brandSoft : p.background }]}>
                      <Pressable onPress={() => { setArea(pl.area); setStreet(pl.street); setDirections(pl.directions); }} accessibilityRole="radio" accessibilityState={{ checked: on }} style={{ flexShrink: 1, gap: 2 }}>
                        <Text style={{ color: p.text, fontWeight: "700" }} numberOfLines={1}>{pl.street}</Text>
                        <Text style={{ color: p.muted, fontSize: 13 }} numberOfLines={1}>{pl.area.label}</Text>
                      </Pressable>
                      <Pressable onPress={() => forgetPlace(pl)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Forget ${pl.street}`}><Icon name="x" size={14} color={p.muted} /></Pressable>
                    </View>
                  );
                })}
              </ScrollView>
            )}
            <Pressable onPress={() => setPicking(true)} accessibilityRole="button" style={[styles.select, { borderColor: p.border, backgroundColor: p.card }]}>
              <Icon name="location" size={18} color={p.muted} />
              <Text style={{ color: area ? p.text : p.muted, flex: 1 }} numberOfLines={2}>{area?.label ?? "Choose your area"}</Text>
              <Icon name="chevronRight" size={18} color={p.muted} />
            </Pressable>
            <Label text="Street, building or landmark" />
            <TextInput ref={streetBox} value={street} onChangeText={setStreet} placeholder="Enter the street, plot or building" placeholderTextColor={p.muted} style={field} accessibilityLabel="Street, building or landmark" />
            {error?.field("street") && <Text style={{ color: p.danger }}>{error.field("street")}</Text>}
            <Label text="Directions for the rider (optional)" />
            <TextInput value={directions} onChangeText={setDirections} placeholder="Enter directions for the rider" placeholderTextColor={p.muted} style={field} accessibilityLabel="Directions" />
          </Card>

          {quote.isPending ? (
            <Text style={{ color: p.muted, textAlign: "center" }}>Pricing your order...</Text>
          ) : quote.isError ? (
            <Text style={{ color: p.danger }}>{quote.error instanceof Error ? quote.error.message : "Your order could not be priced."}</Text>
          ) : (
            <>
              {(quote.data?.missing.length ?? 0) > 0 && <Text style={{ color: p.danger }}>Some items are no longer on sale: remove them in your cart.</Text>}
              {shops.map((s) => (
                <ShopPart key={s.shop.id} part={s} choose={(f) => setChoices((c) => ({ ...c, [s.shop.id]: { ...c[s.shop.id], fulfilment: f } }))} choosePay={(m) => setChoices((c) => ({ ...c, [s.shop.id]: { ...c[s.shop.id], payment_method: m } }))} />
              ))}
            </>
          )}

          {payOnline && payOnline.total > 0 && onlineMethod === "Mobile Money" && (
            <Card title={`Paying ${ugx(payOnline.total)} now`}>
              {payOnline.gateways.length > 1 &&
                payOnline.gateways.map((g) => <Choice key={g} on={wallet === g} title={g} detail="MTN or Airtel" onPress={() => setGateway(g)} />)}
              <Label text="Mobile Money number to prompt" />
              <TextInput value={payPhone} onChangeText={setPayPhone} keyboardType="phone-pad" placeholder={phone || "Enter your phone number"} placeholderTextColor={p.muted} style={field} accessibilityLabel="Mobile Money number" />
              <Text style={{ color: p.muted, fontSize: 13 }}>{`Leave it empty to use ${phone || "your number"}.`}</Text>
              {payOnline.sandbox && <Text style={{ color: p.warningText }}>Test mode: no money moves. You approve or decline the payment on the next screen.</Text>}
            </Card>
          )}

          <Card title="Summary">
            <View style={styles.sum}><Text style={{ color: p.muted }}>Items</Text><Text style={{ color: p.text }}>{ugx(quote.data?.items_total ?? 0)}</Text></View>
            <View style={styles.sum}><Text style={{ color: p.muted }}>Delivery</Text><Text style={{ color: p.text }}>{quote.data?.delivery_total ? ugx(quote.data.delivery_total) : "Free"}</Text></View>
          </Card>

          <Card title="A note for the shop (optional)">
            <TextInput value={note} onChangeText={setNote} multiline placeholder="Enter a note" placeholderTextColor={p.muted} style={[field, { minHeight: 70, textAlignVertical: "top", paddingTop: 10 }]} accessibilityLabel="A note for the shop" />
          </Card>
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: p.card, borderColor: p.border }]}>
          <View style={styles.sum}><Text style={{ color: p.text, fontWeight: "800", fontSize: 17 }}>Total</Text><Text style={{ color: p.text, fontWeight: "800", fontSize: 17 }}>{ugx(quote.data?.total ?? 0)}</Text></View>
          {error && !error.field("phone") && !error.field("name") && !error.field("street") && <Text style={{ color: p.danger }}>{error.message}</Text>}
          <Button
            label={placing ? "Placing your order..." : payOnline && payOnline.total > 0 ? `Place order and pay ${ugx(payOnline.total)}` : `Place order, ${ugx(quote.data?.total ?? 0)}`}
            busy={placing}
            disabled={!ready}
            onPress={() => void place()}
          />
          {missing.length > 0 && <Text style={{ color: p.muted, fontSize: 13, textAlign: "center" }}>{`Still needed: ${missing.join(", ")}.`}</Text>}
        </View>
      </View>

      {picking && <PlacePicker onPick={(pl) => { setArea(pl); leavePicker(); }} onClose={leavePicker} />}
    </AboveKeyboard>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      <Text style={{ color: p.text, fontWeight: "800", fontSize: 16 }}>{title}</Text>
      {children}
    </View>
  );
}

function Label({ text }: { text: string }) {
  const p = usePalette();
  return <Text style={{ color: p.text, fontWeight: "600" }}>{text}</Text>;
}

function Choice({ on, title, detail, onPress, disabled, aside }: { on: boolean; title: string; detail?: string | null; onPress: () => void; disabled?: boolean; aside?: string | null }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="radio" accessibilityState={{ checked: on, disabled }}
      style={[styles.choice, { borderColor: on ? p.brand : p.border, backgroundColor: on ? p.brandSoft : p.card, opacity: disabled ? 0.5 : 1 }]}>
      <View style={[styles.dot, { borderColor: on ? p.brand : p.muted }]}>{on && <View style={[styles.dotIn, { backgroundColor: p.brand }]} />}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: p.text, fontWeight: "700" }}>{title}</Text>
        {detail ? <Text style={{ color: p.muted, fontSize: 13 }}>{detail}</Text> : null}
      </View>
      {aside ? <Text style={{ color: p.text, fontWeight: "700" }}>{aside}</Text> : null}
    </Pressable>
  );
}

function ShopPart({ part, choose, choosePay }: { part: QuoteShop; choose: (f: Fulfilment) => void; choosePay: (m: PayMethod) => void }) {
  const p = usePalette();
  const ways = part.payment_methods.filter((m) => m.available || m.method === "Pay on delivery" || m.method === part.payment_method);
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border, borderTopColor: part.shop.primary, borderTopWidth: 4 }]}>
      <Text style={{ color: p.text, fontWeight: "800", fontSize: 16 }}>{part.shop.name}</Text>
      {part.items.map((i) => (
        <View key={i.variant_id} style={styles.sum}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: p.text, fontWeight: "600" }}>{i.variant_label ? `${i.product_name}, ${i.variant_label}` : i.product_name}</Text>
            <Text style={{ color: p.muted, fontSize: 13 }}>{`${Number(i.quantity)} x ${ugx(i.unit_price)}`}</Text>
            {i.problem && <Text style={{ color: p.danger, fontSize: 13 }}>{i.problem.charAt(0).toUpperCase() + i.problem.slice(1)}</Text>}
          </View>
          <Text style={{ color: p.text, fontWeight: "700" }}>{ugx(i.line_total)}</Text>
        </View>
      ))}
      <Choice on={part.fulfilment === "Delivery"} onPress={() => choose("Delivery")} disabled={!part.delivery.available}
        title="Deliver to me" detail={part.delivery.available ? `By boda. ${part.delivery.usual_time ?? ""}` : part.delivery.reason} aside={part.delivery.available ? ugx(part.delivery.fee ?? 0) : null} />
      <Choice on={part.fulfilment === "Collect"} onPress={() => choose("Collect")} disabled={!part.collect.available}
        title="I will collect" detail={part.collect.available ? (part.location ? `${part.location.name}, ${part.location.address}, ${part.location.area}` : null) : part.collect.reason} aside={part.collect.available ? "Free" : null} />
      {part.fulfilment && (
        <>
          <Text style={{ color: p.text, fontWeight: "600" }}>{`How to pay ${part.shop.name}`}</Text>
          {ways.map((m) => {
            const l = payLabel(m.method, part.fulfilment);
            return <Choice key={m.method} on={part.payment_method === m.method} onPress={() => choosePay(m.method)} disabled={!m.available} title={l.title} detail={m.available ? l.detail : m.reason} />;
          })}
        </>
      )}
      {part.problems.map((x) => <Text key={x} style={{ color: p.warningText }}>{x}</Text>)}
      <View style={styles.sum}><Text style={{ color: p.text, fontWeight: "800" }}>{`${part.shop.name} total`}</Text><Text style={{ color: p.text, fontWeight: "800" }}>{ugx(part.total)}</Text></View>
    </View>
  );
}

/** Find your place (D42): any place by name, else the places shops deliver to. */
function PlacePicker({ onPick, onClose }: { onPick: (place: { id: string; label: string }) => void; onClose: () => void }) {
  const p = usePalette();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const box = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    const t = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);
  const places = useQuery({ queryKey: ["places", search], queryFn: () => buying.places(search) });
  return (
    // Not `autoFocus`: in a pop-up Android gives the box the cursor and no keyboard, until the pop-up is fully shown.
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent onShow={() => void setTimeout(() => box.current?.focus(), 50)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: p.background }}>
        <View style={[styles.pickerHead, { borderColor: p.border, backgroundColor: p.card }]}>
          <Text style={{ color: p.text, fontSize: 19, fontWeight: "800", flex: 1 }}>Your area</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close"><Icon name="close" size={24} color={p.muted} /></Pressable>
        </View>
        <View style={[styles.select, { margin: 12, borderColor: p.border, backgroundColor: p.card }]}>
          <Icon name="search" size={18} color={p.muted} />
          <TextInput ref={box} value={typed} onChangeText={setTyped} placeholder="Search your village, town or area" placeholderTextColor={p.muted} style={{ flex: 1, color: p.text, fontSize: 15, paddingVertical: 8 }} accessibilityLabel="Search places" />
        </View>
        <FlatList
          data={places.data?.data ?? []}
          keyExtractor={(pl) => pl.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingBottom: 24 }}
          ListEmptyComponent={<Text style={{ color: p.muted, textAlign: "center", marginTop: 24 }}>{places.isPending ? "Searching..." : places.isError ? (places.error instanceof Error ? places.error.message : "Places did not load.") : "No place matches. Try another spelling."}</Text>}
          renderItem={({ item }) => (
            <Pressable onPress={() => onPick({ id: item.id, label: item.label })} accessibilityRole="button" style={[styles.choice, { borderColor: p.border, backgroundColor: p.card }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: p.text, fontWeight: "700" }}>{item.name}</Text>
                <Text style={{ color: p.muted, fontSize: 13 }}>{item.label}</Text>
              </View>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  select: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  choice: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 12 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dotIn: { width: 10, height: 10, borderRadius: 5 },
  place: { maxWidth: 240, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  sum: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 },
  footer: { borderTopWidth: 1, padding: 12, gap: 6 },
  pickerHead: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderBottomWidth: 1 },
});
