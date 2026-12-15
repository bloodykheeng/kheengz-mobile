import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { usePalette } from "@/constants/brand";
import { ugx } from "@/lib/format";
import { mediaUrl } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { cart, removeFromCart, setCartQuantity, useMarketRead } from "@/market/store";
import type { CartLine } from "@/market/types";
import { productHref } from "@/market/ui";

/**
 * The cart, kept on the phone (D46; offline too): the lines grouped by shop, more or fewer of each, remove, and the
 * total as listed. Kheengz prices it again at checkout, with quantity breaks, delivery and what is still in stock.
 */
export default function Cart() {
  const p = usePalette();
  const lines = useMarketRead("cart", cart);
  const shops = [...new Set(lines.map((l) => l.shop_slug))];
  const total = lines.reduce((sum, l) => sum + Math.round(l.price * Number(l.quantity)), 0);

  if (lines.length === 0) {
    return (
      <View style={[styles.empty, { backgroundColor: p.background }]}>
        <Icon name="cart" size={40} color={p.muted} />
        <Text style={{ color: p.text, fontSize: 17, fontWeight: "700" }}>Your cart is empty</Text>
        <Text style={{ color: p.muted, textAlign: "center" }}>Add things from any shop, then check out once.</Text>
        <Button label="Start shopping" onPress={() => router.navigate("/(market)/(tabs)")} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.background }}>
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 24 }}>
        {shops.map((slug) => {
          const mine = lines.filter((l) => l.shop_slug === slug);
          return (
            <View key={slug} style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
              <Text style={{ color: p.text, fontWeight: "800", fontSize: 15 }}>{mine[0].shop_name}</Text>
              {mine.map((l) => <Line key={l.variant_id} line={l} />)}
            </View>
          );
        })}
      </ScrollView>
      <View style={[styles.footer, { backgroundColor: p.card, borderColor: p.border }]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ color: p.muted }}>{`${lines.length} ${lines.length === 1 ? "item" : "items"}${shops.length > 1 ? ` from ${shops.length} shops` : ""}`}</Text>
          <Text style={{ color: p.text, fontWeight: "800", fontSize: 17 }}>{ugx(total)}</Text>
        </View>
        <Text style={{ color: p.muted, fontSize: 12 }}>Delivery and bulk prices are worked out at checkout.</Text>
        <Button label="Check out" icon="cart" onPress={() => router.push("/checkout")} />
      </View>
    </View>
  );
}

function Line({ line }: { line: CartLine }) {
  const p = usePalette();
  const qty = Number(line.quantity);
  const step = (by: number) => {
    const next = Math.max(0, qty + by);
    if (next === 0) removeFromCart([line.variant_id]);
    else setCartQuantity(line.variant_id, String(next));
  };
  return (
    <View style={styles.line}>
      <Pressable onPress={() => router.push(productHref(line.shop_slug, line.product_slug))} accessibilityRole="button" accessibilityLabel={`Open ${line.product_name}`} style={[styles.photo, { backgroundColor: p.background }]}>
        {line.photo_url ? <Image source={{ uri: mediaUrl(line.photo_url) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Icon name="photo" size={20} color={p.muted} />}
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: p.text, fontWeight: "600" }} numberOfLines={2}>{line.variant_label ? `${line.product_name}, ${line.variant_label}` : line.product_name}</Text>
        <Text style={{ color: p.muted, fontSize: 13 }}>{`${ugx(line.price)} a ${line.unit.name} · `}<Text style={{ color: p.text, fontWeight: "800" }}>{ugx(Math.round(line.price * qty))}</Text></Text>
        <View style={styles.stepper}>
          <Pressable onPress={() => step(-1)} accessibilityRole="button" accessibilityLabel={qty === 1 ? "Remove" : "One fewer"} hitSlop={8} style={[styles.round, { borderColor: p.border }]}>
            <Icon name={qty === 1 ? "trash" : "minus"} size={18} color={qty === 1 ? p.danger : p.text} />
          </Pressable>
          <Text style={{ color: p.text, fontWeight: "800", minWidth: 28, textAlign: "center" }} accessibilityLabel={`${qty} ${qty === 1 ? line.unit.name : line.unit.plural}`}>{qty}</Text>
          <Pressable onPress={() => step(1)} accessibilityRole="button" accessibilityLabel="One more" hitSlop={8} style={[styles.round, { borderColor: p.border }]}>
            <Icon name="plus" size={18} color={p.text} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 12 },
  line: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  photo: { width: 64, height: 64, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 8 },
  round: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  footer: { borderTopWidth: 1, padding: 12, gap: 8 },
});
