import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { ugx } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/Dialog";
import { buying, keptAnswer } from "@/market/api";
import { OrderView } from "@/market/OrderView";
import { OfflineLine } from "@/market/ui";
import type { BuyerOrder, OrderPart } from "@/market/types";

/**
 * An order placed on this phone (its key opens it, D47), or of the phone the buyer confirmed: right after placing it
 * says what happens next; while a payment prompt is out it looks every 3 seconds (the test phone approves or declines
 * it here), every 30 while a shop works on it; pay again, cancel a part the shop has not confirmed, call the shop.
 */
export default function Order() {
  const p = usePalette();
  const dialog = useDialog();
  const client = useQueryClient();
  const { number, placed } = useLocalSearchParams<{ number: string; placed?: string }>();
  const [payPhone, setPayPhone] = useState("");
  const [busy, setBusy] = useState(false);
  // Only for a pull: the page also looks by itself, quietly.
  const [pulled, setPulled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The order as last seen on this phone opens at once (market/api.ts keptAnswer); Kheengz is asked behind it.
  const { query: asked, keep } = keptAnswer(`order:${number}`, () => buying.show(number));
  const order = useQuery({
    ...asked,
    retry: false,
    refetchInterval: (q) => (q.state.data?.payment?.status === "Pending" && (q.state.data?.to_pay_online ?? 0) > 0 ? 3_000 : q.state.data?.status === "In progress" || q.state.data?.status === "Awaiting payment" ? 30_000 : false),
  });
  const data = order.data;
  const offline = order.isError && order.error instanceof ApiError && order.error.offline;
  const set = (next: BuyerOrder) => {
    client.setQueryData(asked.queryKey, next);
    keep(next);
  };

  const run = async (work: () => Promise<BuyerOrder>) => {
    setBusy(true);
    setError(null);
    try {
      set(await work());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (part: OrderPart) => {
    const yes = await dialog.confirm({ title: `Cancel ${part.shop.name}'s part?`, message: "The shop is told, and the items go back on sale.", confirmLabel: "Cancel it", cancelLabel: "Keep it", danger: true });
    if (yes) void run(() => buying.cancel(number, part.sequence, null));
  };

  if (!data) {
    return (
      <View style={[styles.centre, { backgroundColor: p.background }]}>
        <Stack.Screen options={{ title: `Order ${number}` }} />
        <Text style={{ color: p.muted, textAlign: "center" }}>
          {order.isPending ? "Getting your order..." : order.error instanceof ApiError && (order.error.status === 401 || order.error.status === 404) ? "This order is not on this phone. Track it with its number and your phone." : order.error instanceof Error ? order.error.message : "The order did not load."}
        </Text>
        {order.isError && <Button variant="secondary" label="Try again" onPress={() => void order.refetch()} />}
      </View>
    );
  }

  const waiting = data.to_pay_online > 0;
  const prompt = data.payment?.status === "Pending" ? data.payment : null;

  return (
    <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={{ padding: 12, gap: 12 }}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={() => { setPulled(true); void order.refetch().finally(() => setPulled(false)); }} tintColor={p.brand} colors={[p.brand]} />}>
      <Stack.Screen options={{ title: `Order ${data.number}` }} />
      <OfflineLine offline={offline} />
      {placed === "1" && !waiting && (
        <View style={[styles.hero, { backgroundColor: p.brand }]}>
          <Text style={{ color: p.onBrand, fontWeight: "700" }}>Order placed</Text>
          <Text style={{ color: p.onBrand, fontSize: 21, fontWeight: "800" }}>{`Thank you, ${data.buyer_name.split(" ")[0]}.`}</Text>
          <Text style={{ color: p.onBrand }}>{`We SMS you at each step. Keep your number: ${data.number}.`}</Text>
        </View>
      )}

      {waiting && (
        <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
          <Text style={{ color: p.text, fontWeight: "800", fontSize: 17 }}>{`Pay ${ugx(data.to_pay_online)} to go on`}</Text>
          {prompt ? (
            <>
              <Text style={{ color: p.text }}>{`Approve the prompt on ${prompt.phone ?? "your phone"}. This page updates by itself.`}</Text>
              {prompt.is_sandbox && (
                <View style={styles.pair}>
                  <View style={{ flex: 1 }}><Button variant="secondary" label="Decline (test)" busy={busy} onPress={() => void run(() => buying.sandbox(number, prompt.id, "decline"))} /></View>
                  <View style={{ flex: 1 }}><Button label="Approve (test)" busy={busy} onPress={() => void run(() => buying.sandbox(number, prompt.id, "approve"))} /></View>
                </View>
              )}
            </>
          ) : (
            <>
              {data.payment?.failure_reason && <Text style={{ color: p.danger }}>{data.payment.failure_reason}</Text>}
              <TextInput value={payPhone} onChangeText={setPayPhone} keyboardType="phone-pad" placeholder="Enter the Mobile Money number" placeholderTextColor={p.muted} accessibilityLabel="Mobile Money number"
                style={[styles.input, { color: p.text, borderColor: p.border, backgroundColor: p.background }]} />
              <Button label={`Pay ${ugx(data.to_pay_online)}`} busy={busy} onPress={() => void run(() => buying.pay(number, data.pay_gateways[0] ?? null, payPhone.trim() || null))} />
            </>
          )}
        </View>
      )}
      {error && <Text style={{ color: p.danger }}>{error}</Text>}

      <OrderView order={data} onCancel={(part) => void cancel(part)} onRate={(part, item) => router.push({ pathname: "/rate", params: { number, part: String(part.sequence), ...(item ? { item } : {}) } })} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centre: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  hero: { borderRadius: 16, padding: 16, gap: 4 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  pair: { flexDirection: "row", gap: 10 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
});
