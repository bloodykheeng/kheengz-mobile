import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { dateTime } from "@/lib/format";
import { syncNow } from "@/sync/engine";
import { useSyncState } from "@/sync/store";
import { Icon } from "@/components/ui/Icon";

/**
 * Where the phone stands, always in sight (D45; coding notes: "no sync indicator" is an anti-pattern): offline since
 * when, how many steps wait to be sent or were refused, or all sent and when. Tap to sync now.
 */
export function SyncLine() {
  const p = usePalette();
  const s = useSyncState();
  const time = (iso: string | null) => (iso ? dateTime(iso).split(" ").slice(1).join(" ") : "");

  const [icon, color, words] = !s.online
    ? (["offline", p.warningText, `Offline since ${time(s.offlineSince)}${s.waiting ? ` · ${s.waiting} waiting to send` : " · your work is kept"}`] as const)
    : s.refused > 0
      ? (["alert", p.danger, `${s.refused} not accepted by Kheengz · open the order to see why`] as const)
      : s.waiting > 0
        ? (["clock", p.warningText, `${s.waiting} waiting to send`] as const)
        : (["check", p.brandText, s.lastSynced ? `All sent · updated ${time(s.lastSynced)}` : "All sent"] as const);

  return (
    <Pressable
      onPress={() => void syncNow().catch(() => undefined)}
      accessibilityRole="button"
      accessibilityLabel={`${words}. Sync now`}
      style={[styles.line, { backgroundColor: !s.online ? p.warningSoft : s.refused ? p.dangerSoft : p.card, borderColor: p.border }]}
    >
      <Icon name={icon} size={16} color={color} />
      <Text style={[styles.text, { color }]} numberOfLines={1}>
        {words}
      </Text>
      <View style={styles.right}>{s.syncing ? <ActivityIndicator size="small" color={p.brand} /> : <Text style={{ color: p.brandText, fontSize: 12, fontWeight: "700" }}>Sync</Text>}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, minHeight: 36, borderBottomWidth: 1 },
  text: { flex: 1, fontSize: 13, fontWeight: "600" },
  right: { minWidth: 32, alignItems: "flex-end" },
});
