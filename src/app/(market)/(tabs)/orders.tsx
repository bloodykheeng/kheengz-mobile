import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { dateTime, ugx } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { buying, keptAnswer } from "@/market/api";
import { ConfirmPhone } from "@/market/ConfirmPhone";
import { buyerConfirmed, buyerToken, placedHere, setBuyerConfirmed, setBuyerToken, useMarketRead } from "@/market/store";
import { Heading } from "@/market/ui";

/**
 * A buyer's orders (D47): those placed on this phone open with no code; tracking takes a phone and an order number;
 * every order of a number, from any phone, after a code by SMS proves the number is theirs.
 */
export default function BuyerOrders() {
  const p = usePalette();
  const here = useMarketRead("placed", placedHere);
  // Read at once, so the first frame shows the right half (market/store.ts buyerConfirmed); a phone confirmed before
  // the flag existed is caught up from the secure store once.
  const confirmed = useMarketRead("buyer-confirmed", buyerConfirmed);
  useEffect(() => {
    void buyerToken().then((t) => setBuyerConfirmed(!!t));
  }, []);
  // Every order of the number as last seen opens at once, asked again behind it (market/api.ts keptAnswer).
  const mine = useQuery({ ...keptAnswer("buyer-orders", () => buying.mine(1)).query, enabled: confirmed });

  return (
    <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={{ padding: 12, gap: 12 }}>
      <Heading>Placed on this phone</Heading>
      {here.length === 0 ? (
        <Text style={{ color: p.muted }}>Orders you place on this phone show here, with no code needed.</Text>
      ) : (
        here.map((o) => (
          <Pressable
            key={o.number}
            onPress={() => router.push({ pathname: "/order/[number]", params: { number: o.number } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: p.text, fontWeight: "800", fontFamily: "monospace" }}>{o.number}</Text>
              <Text style={{ color: p.muted, fontSize: 13 }} numberOfLines={1}>{`${o.shops} · ${ugx(o.total)} · ${dateTime(o.placed_at)}`}</Text>
            </View>
            <Icon name="chevronRight" size={20} color={p.muted} />
          </Pressable>
        ))
      )}

      <Button variant="secondary" icon="search" label="Track an order" onPress={() => router.push("/track")} />

      <Heading>Every order of your number</Heading>
      {confirmed ? (
        <View style={{ gap: 8 }}>
          {mine.isPending ? (
            <Text style={{ color: p.muted }}>Getting your orders...</Text>
          ) : mine.isError && !mine.data ? (
            <Text style={{ color: p.danger }}>{mine.error instanceof Error ? mine.error.message : "Your orders did not load."}</Text>
          ) : (mine.data?.data ?? []).length === 0 ? (
            <Text style={{ color: p.muted }}>No orders on this number yet.</Text>
          ) : (
            (mine.data?.data ?? []).map((o) => (
              <Pressable key={o.number} onPress={() => router.push({ pathname: "/order/[number]", params: { number: o.number } })} accessibilityRole="button" style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: p.text, fontWeight: "800", fontFamily: "monospace" }}>{o.number}</Text>
                  <Text style={{ color: p.muted, fontSize: 13 }} numberOfLines={1}>{`${o.parts.map((x) => x.shop.name).join(", ")} · ${ugx(o.total)} · ${o.status}`}</Text>
                </View>
                <Icon name="chevronRight" size={20} color={p.muted} />
              </Pressable>
            ))
          )}
          <Pressable onPress={() => void setBuyerToken(null)} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: p.brandText, fontWeight: "700", textAlign: "center" }}>Use another number</Text>
          </Pressable>
        </View>
      ) : (
        <ConfirmPhone why="From any phone: we send a code by SMS to prove the number is yours." onConfirmed={() => void mine.refetch()} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 14, padding: 12 },
});
