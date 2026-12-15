import { StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";

/**
 * Work done on the phone that Kheengz has not had yet: a small clock and a few muted words, as a message waiting in
 * WhatsApp. Never a coloured banner: waiting is normal, it sends by itself.
 */
export function Pending({ children }: { children: string }) {
  const p = usePalette();
  return (
    <View style={styles.row} accessibilityLabel={`${children}. Not sent yet`}>
      <Icon name="clock" size={13} color={p.muted} />
      <Text style={[styles.text, { color: p.muted }]} numberOfLines={2}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  text: { flex: 1, fontSize: 12 },
});
