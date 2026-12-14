import { useEffect } from "react";
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { usePalette } from "@/constants/brand";

/**
 * A grey shape where content is coming, gently pulsing (never a spinner for a screen: the coding notes' loading
 * shapes). Shapes follow the real layout so nothing jumps when the content arrives.
 */
export function Skeleton({ width = "100%", height = 14, radius = 8, style }: { width?: DimensionValue; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  const opacity = useSharedValue(0.55);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(1, { duration: 750 }), -1, true);
  }, [opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width, height, borderRadius: radius, backgroundColor: p.border }, pulse, style]} />;
}

/** A list row's shape: a title with a tag, a line, a line with an amount. */
export function RowSkeleton() {
  const p = usePalette();
  return (
    <View style={[styles.row, { backgroundColor: p.card, borderColor: p.border }]}>
      <View style={styles.line}>
        <Skeleton width="40%" height={16} />
        <Skeleton width={70} height={20} radius={999} />
      </View>
      <Skeleton width="65%" />
      <View style={styles.line}>
        <Skeleton width="45%" height={12} />
        <Skeleton width={80} />
      </View>
    </View>
  );
}

/** A figure card's shape (Home). */
export function FigureSkeleton() {
  const p = usePalette();
  return (
    <View style={[styles.figure, { backgroundColor: p.card, borderColor: p.border }]}>
      <Skeleton width="60%" height={12} />
      <Skeleton width="75%" height={24} />
      <Skeleton width="50%" height={11} />
    </View>
  );
}

/** A card of label-and-value lines (an order's sections). */
export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  const p = usePalette();
  return (
    <View style={[styles.row, { backgroundColor: p.card, borderColor: p.border }]}>
      <Skeleton width="30%" height={11} />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === 0 ? "60%" : "85%"} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  figure: { width: "48%", flexGrow: 1, borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
});
