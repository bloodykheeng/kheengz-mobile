import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SplashScreen } from "expo-router";
import Animated, { Easing, FadeOut, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { Icon } from "@/components/ui/Icon";

/** Kheengz's royal green and gold (workspace D8), the native splash's own green so the hand-over does not flash. */
const GREEN = "#0E5E45";
const GOLD = "#D9A21B";

/** The brand line (bloodykheeng, 14 Dec 2026: "shop with us and you'll be served like a prince or princess"). */
export const TAGLINE = "Shop like royalty.";
export const SUBLINE = "Every buyer is royalty here.";

/**
 * The opening on a cold start: the crown drops onto the Kheengz mark, the name rises, the tagline follows, then it
 * fades into the app. It plays while the app starts (the session read, the first screen drawn), never as an extra wait:
 * once the app is ready and the animation has had its moment (about 1.4 s) it fades out. With "reduce motion" on, the
 * same picture without movement. Shown once per start of the app.
 */
export function Intro({ ready }: { ready: boolean }) {
  const reduce = useReducedMotion();
  // With reduce motion there is nothing to play: it is seen at once.
  const [played, setPlayed] = useState(reduce);

  const crownY = useSharedValue(reduce ? 0 : -40);
  const crownTurn = useSharedValue(reduce ? 0 : -18);
  const mark = useSharedValue(reduce ? 1 : 0.6);
  const markOpacity = useSharedValue(reduce ? 1 : 0);
  const name = useSharedValue(reduce ? 1 : 0);
  const line = useSharedValue(reduce ? 1 : 0);
  const shine = useSharedValue(0);

  useEffect(() => {
    // The native splash steps aside as soon as this, in the same green, is on screen.
    void SplashScreen.hideAsync();
    if (reduce) return;
    const ease = Easing.out(Easing.cubic);
    mark.value = withSpring(1, { damping: 12, stiffness: 140 });
    markOpacity.value = withTiming(1, { duration: 260 });
    crownY.value = withDelay(180, withSpring(0, { damping: 9, stiffness: 160 }));
    crownTurn.value = withDelay(180, withSequence(withTiming(8, { duration: 220 }), withSpring(0, { damping: 6 })));
    name.value = withDelay(420, withTiming(1, { duration: 420, easing: ease }));
    line.value = withDelay(760, withTiming(1, { duration: 420, easing: ease }));
    shine.value = withDelay(900, withTiming(1, { duration: 500, easing: Easing.inOut(Easing.quad) }, (done) => {
      if (done) runOnJS(setPlayed)(true);
    }));
  }, [reduce, crownY, crownTurn, mark, markOpacity, name, line, shine]);

  const crownStyle = useAnimatedStyle(() => ({ transform: [{ translateY: crownY.value }, { rotate: `${crownTurn.value}deg` }] }));
  const markStyle = useAnimatedStyle(() => ({ opacity: markOpacity.value, transform: [{ scale: mark.value }] }));
  const nameStyle = useAnimatedStyle(() => ({ opacity: name.value, transform: [{ translateY: (1 - name.value) * 14 }] }));
  const lineStyle = useAnimatedStyle(() => ({ opacity: line.value, transform: [{ translateY: (1 - line.value) * 10 }] }));
  const shineStyle = useAnimatedStyle(() => ({ opacity: shine.value < 1 ? 1 : 0, transform: [{ translateX: -120 + shine.value * 240 }] }));

  // Ready and seen: gone, fading out as it leaves.
  if (ready && played) return null;

  return (
    <Animated.View exiting={FadeOut.duration(320)} style={[StyleSheet.absoluteFill, styles.screen]} accessible accessibilityLabel={`Kheengz. ${TAGLINE} ${SUBLINE}`}>
      <View style={styles.centre}>
        <Animated.View style={crownStyle}>
          <Icon name="crown" size={44} color={GOLD} />
        </Animated.View>
        <Animated.View style={[styles.mark, markStyle]}>
          <Text style={styles.markText}>K</Text>
        </Animated.View>
        <Animated.View style={[styles.nameWrap, nameStyle]}>
          <Text style={styles.name}>Kheengz</Text>
          <View style={styles.rule}>
            <Animated.View style={[styles.shine, shineStyle]} />
          </View>
        </Animated.View>
        <Animated.View style={[styles.lines, lineStyle]}>
          <Text style={styles.tagline}>{TAGLINE}</Text>
          <Text style={styles.subline}>{SUBLINE}</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: GREEN, zIndex: 10, elevation: 10 },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 32 },
  mark: { width: 84, height: 84, borderRadius: 24, borderWidth: 3, borderColor: GOLD, backgroundColor: "#0A4A36", alignItems: "center", justifyContent: "center", marginTop: -6 },
  markText: { color: "#FFFFFF", fontSize: 46, fontWeight: "900" },
  nameWrap: { alignItems: "center", marginTop: 18, gap: 8 },
  name: { color: "#FFFFFF", fontSize: 40, fontWeight: "900", letterSpacing: 1 },
  rule: { width: 120, height: 3, borderRadius: 2, backgroundColor: "rgba(217,162,27,0.45)", overflow: "hidden" },
  shine: { width: 60, height: 3, backgroundColor: "#FFF3C4" },
  lines: { alignItems: "center", marginTop: 18, gap: 6 },
  tagline: { color: GOLD, fontSize: 22, fontWeight: "800", textAlign: "center" },
  subline: { color: "rgba(255,255,255,0.8)", fontSize: 15, textAlign: "center" },
});
