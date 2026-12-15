import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { dateTime, ugx } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { buying } from "@/market/api";
import { buyerToken, placedHere, setBuyerToken, useMarketRead } from "@/market/store";
import { Heading } from "@/market/ui";

/**
 * A buyer's orders (D47): those placed on this phone open with no code; tracking takes a phone and an order number;
 * every order of a number, from any phone, after a code by SMS proves the number is theirs.
 */
export default function BuyerOrders() {
  const p = usePalette();
  const here = useMarketRead("placed", placedHere);
  const token = useQuery({ queryKey: ["buyer-token", here.length], queryFn: buyerToken });
  const mine = useQuery({ queryKey: ["buyer-orders"], queryFn: () => buying.mine(1), enabled: !!token.data });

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
      {token.data ? (
        <View style={{ gap: 8 }}>
          {mine.isPending ? (
            <Text style={{ color: p.muted }}>Getting your orders...</Text>
          ) : mine.isError ? (
            <Text style={{ color: p.danger }}>{mine.error instanceof Error ? mine.error.message : "Your orders did not load."}</Text>
          ) : (mine.data?.data ?? []).length === 0 ? (
            <Text style={{ color: p.muted }}>No orders on this number yet.</Text>
          ) : (
            (mine.data?.data ?? []).map((o) => (
              <View key={o.number} style={[styles.row, { backgroundColor: p.card, borderColor: p.border }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: p.text, fontWeight: "800", fontFamily: "monospace" }}>{o.number}</Text>
                  <Text style={{ color: p.muted, fontSize: 13 }} numberOfLines={1}>{`${o.parts.map((x) => x.shop.name).join(", ")} · ${ugx(o.total)} · ${o.status}`}</Text>
                </View>
              </View>
            ))
          )}
          <Pressable onPress={() => void setBuyerToken(null).then(() => token.refetch())} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: p.brandText, fontWeight: "700", textAlign: "center" }}>Use another number</Text>
          </Pressable>
        </View>
      ) : (
        <ConfirmPhone onConfirmed={() => void token.refetch()} />
      )}
    </ScrollView>
  );
}

/** The number, a code by SMS, the code: then every order of the number shows here (D40, D47). */
function ConfirmPhone({ onConfirmed }: { onConfirmed: () => void }) {
  const p = usePalette();
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState<{ token: string; sent_to: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      <Text style={{ color: p.muted }}>From any phone: we send a code by SMS to prove the number is yours.</Text>
      {!sent ? (
        <>
          <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Enter your phone number" placeholderTextColor={p.muted} accessibilityLabel="Your phone number"
            style={[styles.input, { color: p.text, borderColor: error ? p.danger : p.border, backgroundColor: p.background }]} />
          <Button label="Send the code" busy={busy} onPress={() => void run(async () => setSent(await buying.startCode(phone)))} />
        </>
      ) : (
        <>
          <Text style={{ color: p.text }}>{`Enter the code sent to ${sent.sent_to}.`}</Text>
          <TextInput value={code} onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" placeholder="Enter the 6-digit code" placeholderTextColor={p.muted} accessibilityLabel="The code"
            style={[styles.input, { color: p.text, borderColor: error ? p.danger : p.border, backgroundColor: p.background }]} />
          <Button label="Confirm" busy={busy} onPress={() => void run(async () => { await buying.confirmCode(sent.token, code); onConfirmed(); })} />
          <Pressable onPress={() => { setSent(null); setCode(""); }} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: p.brandText, fontWeight: "700", textAlign: "center" }}>Use another number</Text>
          </Pressable>
        </>
      )}
      {error && <Text style={{ color: p.danger }}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 14, padding: 12 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
});
