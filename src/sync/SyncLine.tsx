import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { usePalette } from "@/constants/brand";
import { useSyncState } from "@/sync/store";
import { Icon } from "@/components/ui/Icon";

/**
 * Sync is quiet, as in WhatsApp (bloodykheeng, 15 Dec 2026: "it doesn't put sync everywhere, things just happen"):
 * nothing shows while the phone is online and all is sent; work waiting shows on its own item (a small clock). Only
 * two things earn a line: no network ("Waiting for network", the work is kept), and Kheengz refusing something, which
 * opens the list of what was not accepted.
 */
export function SyncLine() {
  const p = usePalette();
  const s = useSyncState();

  if (s.refused > 0) {
    return (
      <Pressable
        onPress={() => router.push("/unsent")}
        accessibilityRole="button"
        accessibilityLabel={`${s.refused} not accepted by Kheengz. See why`}
        style={[styles.line, { backgroundColor: p.dangerSoft, borderColor: p.border }]}
      >
        <Icon name="alert" size={15} color={p.danger} />
        <Text style={[styles.text, { color: p.danger }]} numberOfLines={1}>
          {s.refused === 1 ? "1 change was not accepted" : `${s.refused} changes were not accepted`}
        </Text>
        <Text style={{ color: p.danger, fontSize: 13, fontWeight: "700" }}>See why</Text>
      </Pressable>
    );
  }
  if (!s.online) {
    return (
      <View accessibilityRole="text" accessibilityLabel="Waiting for network. Your work is kept and sends by itself." style={[styles.line, { backgroundColor: p.background, borderColor: p.border }]}>
        <Icon name="offline" size={15} color={p.muted} />
        <Text style={[styles.text, { color: p.muted }]} numberOfLines={1}>
          Waiting for network
        </Text>
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, minHeight: 30, borderBottomWidth: StyleSheet.hairlineWidth },
  text: { flex: 1, fontSize: 13, fontWeight: "600" },
});
