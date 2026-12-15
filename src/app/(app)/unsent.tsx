import { FlatList, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { usePalette } from "@/constants/brand";
import { dateTime } from "@/lib/format";
import { outboxRefused, type OutboxRow } from "@/db/local";
import { currentId, dismissRefusal, retryRefused } from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { Button } from "@/components/ui/Button";

/**
 * What Kheengz did not accept, with its reason, in one place (the quiet sync line links here): open the order or the
 * product it was for, send it again once fixed, or let it go.
 */
export default function Unsent() {
  const p = usePalette();
  const rows = useLocalRead("outbox-refused", outboxRefused);

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={rows.length ? <Text style={{ color: p.muted }}>Kheengz said no to these. Fix what it says, then send again, or let them go.</Text> : undefined}
      ListEmptyComponent={<Text style={[styles.empty, { color: p.muted }]}>Everything was accepted.</Text>}
      renderItem={({ item }) => <Refused row={item} />}
    />
  );
}

function Refused({ row }: { row: OutboxRow }) {
  const p = usePalette();
  const isOrder = row.kind === "order_move" || row.kind === "recorded_order";
  const open = () =>
    isOrder ? router.push({ pathname: "/orders/[id]", params: { id: currentId(row.record_id) } }) : router.push({ pathname: "/products/[id]", params: { id: row.record_id } });
  // A move refused means the order changed on Kheengz: it already shows as Kheengz has it, so there is nothing to resend.
  const canRetry = row.kind !== "order_move";
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      <Text style={{ color: p.text, fontWeight: "800", fontSize: 15 }}>{row.label}</Text>
      <Text style={{ color: p.danger }}>{row.message ?? "No reason given."}</Text>
      <Text style={{ color: p.muted, fontSize: 12 }}>{`Done ${dateTime(row.created_at)}`}</Text>
      <View style={styles.actions}>
        <Button compact variant="secondary" label={isOrder ? "Open the order" : "Open the product"} onPress={open} />
        <Button compact variant="secondary" label="Let it go" onPress={() => dismissRefusal(row.id)} />
        {canRetry && <Button compact label="Send again" onPress={() => retryRefused(row.id)} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: 12, gap: 10, paddingBottom: 32 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "flex-end", marginTop: 4 },
  empty: { textAlign: "center", marginTop: 32, fontSize: 15 },
});
