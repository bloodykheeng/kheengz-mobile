import { useEffect } from "react";
import { StyleSheet, View, type TextStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { Icon } from "@/components/ui/Icon";

const GOLD = "#D9A21B";

/**
 * A line of the opening that arrives a word at a time (D48): each word rises and fades in after the one before; the
 * royal word ("king", "queen") lands last with a gold pop and a small crown that sparkles above it. `start` is when the
 * line begins (ms after the opening starts); `still` shows it all at once (reduce motion).
 */
export function IntroWords({ text, royal, start, still, style }: { text: string; royal: string; start: number; still: boolean; style: TextStyle }) {
  const words = text.split(" ");
  return (
    <View style={styles.line} accessible={false}>
      {words.map((word, i) => (
        <Word key={`${word}-${i}`} word={word} royal={word.replace(/[^a-z]/gi, "").toLowerCase() === royal} delay={start + i * 150} still={still} style={style} />
      ))}
    </View>
  );
}

function Word({ word, royal, delay, still, style }: { word: string; royal: boolean; delay: number; still: boolean; style: TextStyle }) {
  const shown = useSharedValue(still ? 1 : 0);
  const pop = useSharedValue(1);
  const sparkle = useSharedValue(0);

  useEffect(() => {
    if (still) return;
    shown.value = withDelay(delay, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
    if (royal) {
      pop.value = withDelay(delay + 260, withSequence(withSpring(1.12, { damping: 7, stiffness: 160 }), withSpring(1, { damping: 8, stiffness: 120 })));
      sparkle.value = withDelay(delay + 420, withSequence(withTiming(1, { duration: 320 }), withDelay(500, withTiming(0, { duration: 400 }))));
    }
  }, [still, delay, royal, shown, pop, sparkle]);

  const wordStyle = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * 16 }, { scale: pop.value }] }));
  const crownStyle = useAnimatedStyle(() => ({ opacity: sparkle.value, transform: [{ translateY: (1 - sparkle.value) * 6 }, { scale: 0.6 + sparkle.value * 0.4 }] }));

  return (
    <View style={[styles.wordWrap, royal && styles.royalWrap]}>
      {royal && (
        <Animated.View style={[styles.crown, crownStyle]}>
          <Icon name="crown" size={16} color={GOLD} />
        </Animated.View>
      )}
      <Animated.Text style={[style, royal && { color: GOLD }, wordStyle]}>{word}</Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "flex-end", columnGap: 7 },
  wordWrap: { alignItems: "center" },
  // Room for the gold word's pop (scaling does not push its neighbours aside) and for the crown above it.
  royalWrap: { marginHorizontal: 4, paddingTop: 16 },
  crown: { position: "absolute", top: 0 },
});
