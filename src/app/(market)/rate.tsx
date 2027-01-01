import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { buying, keptAnswer } from "@/market/api";
import { feedback, LIMITS, type Picked, type Rated } from "@/market/feedback";
import { MediaPicker } from "@/market/MediaRow";
import { StarPicker } from "@/market/Stars";
import type { BuyerOrder } from "@/market/types";
import { AboveKeyboard } from "@/components/ui/keyboard";

/**
 * Rating something from an order that was handed over (D57), or the shop it came from: stars, words, photos and video.
 * No code to enter: the order on this phone is the proof. Opened again, it changes the same review.
 */
export default function Rate() {
  const p = usePalette();
  const dialog = useDialog();
  const client = useQueryClient();
  const { number, item, part } = useLocalSearchParams<{ number: string; item?: string; part: string }>();
  // The order the page came from, already on this phone.
  const { query: asked, keep } = keptAnswer(`order:${number}`, () => buying.show(number));
  const order = useQuery({ ...asked, retry: false }).data;
  const shopPart = order?.parts.find((x) => String(x.sequence) === part);
  const line = item ? shopPart?.items.find((i) => i.id === item) : undefined;
  const own = (item ? line?.review : shopPart?.review) ?? null;
  const about: Rated = item ? { item } : { part: Number(part) };

  const [rating, setRating] = useState<number | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [files, setFiles] = useState<Picked[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stars = rating ?? own?.rating ?? 0;

  const run = async (work: () => Promise<BuyerOrder>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await work();
      client.setQueryData(asked.queryKey, next);
      keep(next);
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That did not work. Try again.");
      setBusy(false);
    }
  };
  const remove = async () => {
    if (await dialog.confirm({ title: "Remove your review?", message: "Its photos and replies go too.", confirmLabel: "Remove it", cancelLabel: "Keep it", danger: true })) void run(() => feedback.removeRating(number, about));
  };

  return (
    <AboveKeyboard style={{ backgroundColor: p.background }}>
      <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={{ padding: 16, gap: 18 }} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: own ? "Your review" : item ? "Rate it" : "Rate the shop" }} />
        <Text style={{ color: p.text, fontSize: 19, fontWeight: "800", textAlign: "center" }}>{item ? (line?.product_name ?? "") : shopPart ? `${shopPart.shop.name}: service and ${shopPart.fulfilment === "Delivery" ? "delivery" : "collection"}` : ""}</Text>
        <StarPicker value={stars} onChange={(n) => { setRating(n); setError(null); }} />
        <TextField label="Tell others about it (optional)" value={body ?? own?.body ?? ""} onChangeText={setBody} multiline maxLength={2000} placeholder="Write what was good or bad about it" hint="Everyone can read it, with your first name and one letter." editable={!busy} />
        <MediaPicker files={files} onChange={setFiles} limits={order?.media_limits ?? LIMITS} kept={(own?.media ?? []).filter((m) => !removed.includes(m.id))} onRemoveKept={(id) => setRemoved((r) => [...r, id])} disabled={busy} />
        {error && <Text style={{ color: p.danger }}>{error}</Text>}
        <View style={styles.buttons}>
          <Button label={own ? "Save" : "Post review"} busy={busy} busyLabel={files.length ? "Sending..." : "Saving..."}
            onPress={() => (stars === 0 ? setError("Choose how many stars.") : void run(() => feedback.rate(number, about, { rating: stars, body: (body ?? own?.body ?? "").trim(), files, remove: removed })))} />
          {own && <Button variant="danger" label="Remove your review" disabled={busy} onPress={() => void remove()} />}
        </View>
      </ScrollView>
    </AboveKeyboard>
  );
}

const styles = StyleSheet.create({ buttons: { gap: 10 } });
