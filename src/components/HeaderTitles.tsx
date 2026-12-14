import { StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { shopNames } from "@/db/local";
import { useLocalRead } from "@/sync/store";
import { Icon } from "@/components/ui/Icon";

/**
 * What the top bars say instead of repeating the tab's name (bloodykheeng, 14 Dec 2026: "professional apps don't show
 * Home twice"): the tab bar already says where you are, so the bar says something more.
 */

/** Home's bar: the brand, the crown and the name. */
export function BrandTitle() {
  const p = usePalette();
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="Kheengz">
      <Icon name="crown" size={20} color={p.gold} />
      <Text style={[styles.brand, { color: p.text }]}>Kheengz</Text>
    </View>
  );
}

/** The Orders bar: whose orders these are, the shop's name, or how many shops when there are several. */
export function ShopsTitle() {
  const p = usePalette();
  const names = useLocalRead("shop-names", shopNames);
  const title = names.length === 1 ? names[0] : names.length > 1 ? `Your ${names.length} shops` : "Your shop";
  return (
    <View style={styles.row} accessibilityRole="header">
      <Icon name="store" size={20} color={p.brandText} />
      <Text style={[styles.shop, { color: p.text }]} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: 260 },
  brand: { fontSize: 21, fontWeight: "900", letterSpacing: 0.5 },
  shop: { fontSize: 18, fontWeight: "800", flexShrink: 1 },
});
