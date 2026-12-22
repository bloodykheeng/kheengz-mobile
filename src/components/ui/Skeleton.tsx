import { useEffect } from "react";
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { usePalette } from "@/constants/brand";

/**
 * A skeleton is for a real wait only: nothing shows for the first 200 ms, so a page whose data comes from the phone
 * in a few milliseconds never flashes grey first (Letshego's lesson, coding-notes flutter/offline-first-data-flow-drift.md:
 * "a skeleton after 200 ms, never at once"). The space is kept, so nothing jumps.
 */
const SHOW_AFTER = 200;

/** A wrapper's fade-in after the wait (the card a row skeleton sits on). */
function useAppear() {
  const opacity = useSharedValue(0);
  useEffect(() => {
    opacity.value = withDelay(SHOW_AFTER, withTiming(1, { duration: 150 }));
  }, [opacity]);
  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

/**
 * A grey shape where content is coming, gently pulsing (never a spinner for a screen: the coding notes' loading
 * shapes). Shapes follow the real layout so nothing jumps when the content arrives.
 */
export function Skeleton({ width = "100%", height = 14, radius = 8, style }: { width?: DimensionValue; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  const opacity = useSharedValue(0);
  useEffect(() => {
    opacity.value = withDelay(SHOW_AFTER, withSequence(withTiming(0.55, { duration: 150 }), withRepeat(withTiming(1, { duration: 750 }), -1, true)));
  }, [opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width, height, borderRadius: radius, backgroundColor: p.border }, pulse, style]} />;
}

/** A list row's shape: a title with a tag, a line, a line with an amount. */
export function RowSkeleton() {
  const p = usePalette();
  const appear = useAppear();
  return (
    <Animated.View style={[styles.row, { backgroundColor: p.card, borderColor: p.border }, appear]}>
      <View style={styles.line}>
        <Skeleton width="40%" height={16} />
        <Skeleton width={70} height={20} radius={999} />
      </View>
      <Skeleton width="65%" />
      <View style={styles.line}>
        <Skeleton width="45%" height={12} />
        <Skeleton width={80} />
      </View>
    </Animated.View>
  );
}

/** A figure card's shape (Home). */
export function FigureSkeleton() {
  const p = usePalette();
  const appear = useAppear();
  return (
    <Animated.View style={[styles.figure, { backgroundColor: p.card, borderColor: p.border }, appear]}>
      <Skeleton width="60%" height={12} />
      <Skeleton width="75%" height={24} />
      <Skeleton width="50%" height={11} />
    </Animated.View>
  );
}

/** A card of label-and-value lines (an order's sections). */
export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  const p = usePalette();
  const appear = useAppear();
  return (
    <Animated.View style={[styles.row, { backgroundColor: p.card, borderColor: p.border }, appear]}>
      <Skeleton width="30%" height={11} />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === 0 ? "60%" : "85%"} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  figure: { width: "48%", flexGrow: 1, borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
});
