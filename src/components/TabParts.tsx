import { Text, useWindowDimensions, type ColorValue, type TextStyle } from "react-native";
import { usePalette } from "@/constants/brand";

/**
 * A tab's name under its icon. The bar has one height, so the name grows only a little with the phone's letters (the
 * screen reader says it whole), and on a narrow phone (360 wide, common in Uganda) it shrinks to stay whole.
 */
export function TabLabel({ color, children }: { color: ColorValue; children: string }) {
  return <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.15} style={{ color, fontSize: 12, fontWeight: "600" }}>{children}</Text>;
}

/** The gold count on a tab: a circle of one size, so its number keeps one size too. */
export function useBadgeStyle(): TextStyle {
  const p = usePalette();
  const { fontScale } = useWindowDimensions();
  return { backgroundColor: p.gold, color: "#1F1300", fontWeight: "700", fontSize: 12 / fontScale };
}
