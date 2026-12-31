import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { usePalette } from "@/constants/brand";
import { mediaUrl } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { Conversation } from "@/chat/types";

/** A conversation in the list: who, their last message in a line, when, and how many are new. */
export function ChatRow({ conversation: c, onPress }: { conversation: Conversation; onPress: () => void }) {
  const p = usePalette();
  const fresh = c.unread > 0;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${c.with.name}${fresh ? `, ${c.unread} new` : ""}. ${c.last?.gist ?? ""}`} style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderBottomColor: p.border, opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.face, { backgroundColor: c.with.logo_url ? "#fff" : (c.with.colour ?? p.brand) }]}>
        {c.with.logo_url ? <Image source={{ uri: mediaUrl(c.with.logo_url) }} style={StyleSheet.absoluteFill} contentFit="contain" cachePolicy="disk" /> : <Text style={{ color: "#fff", fontWeight: "800", fontSize: 18 }}>{(c.with.name ?? "?").slice(0, 1).toUpperCase()}</Text>}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.line}>
          <Text style={{ color: p.text, fontSize: 16, fontWeight: fresh ? "800" : "600", flex: 1 }} numberOfLines={1}>{c.with.name}</Text>
          {c.last && <Text style={{ color: fresh ? p.brandText : p.muted, fontSize: 12 }}>{timeAgo(c.last.at)}</Text>}
        </View>
        <View style={styles.line}>
          <Text style={{ color: fresh ? p.text : p.muted, flex: 1 }} numberOfLines={1}>{c.last ? `${c.last.mine ? "You: " : ""}${c.last.gist}` : "No messages yet"}</Text>
          {fresh && <Text style={[styles.count, { backgroundColor: p.brand, color: p.onBrand }]}>{c.unread}</Text>}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  face: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  count: { minWidth: 22, textAlign: "center", borderRadius: 11, overflow: "hidden", paddingHorizontal: 6, paddingVertical: 2, fontSize: 12, fontWeight: "800" },
});
