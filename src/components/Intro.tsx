import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SplashScreen } from "expo-router";
import { StatusBar } from "expo-status-bar";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { Icon } from "@/components/ui/Icon";
import { IntroWords } from "@/components/IntroWords";

/** Kheengz's royal green and gold (workspace D8), the native splash's own green so the hand-over does not flash. */
const GREEN = "#0E5E45";
const GOLD = "#D9A21B";

/**
 * The way out (bloodykheeng: "improve the exit"): the opening rises a little, grows and dissolves, like a curtain
 * lifting onto the app, instead of a plain fade.
 */
const liftAway = () => {
  "worklet";
  const curve = { duration: 650, easing: Easing.bezier(0.4, 0, 0.2, 1) };
  return {
    initialValues: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
    animations: { opacity: withTiming(0, curve), transform: [{ translateY: withTiming(-60, curve) }, { scale: withTiming(1.12, curve) }] },
  };
};

/** The brand line (D48; bloodykheeng chose it, 14 Dec 2026). */
export const TAGLINE = "Shop like a king.";
export const SUBLINE = "Be served like a queen.";

/**
 * The opening on a cold start: the crown drops onto the Kheengz mark, the name rises, the tagline follows, then it
 * fades into the app. It plays while the app starts (the session read, the first screen drawn), never as an extra wait:
 * once the app is ready and the animation has had its moment (about 3.5 s, unhurried: bloodykheeng found 1.4 s too fast)
 * it fades out. The tagline arrives a word at a time, \"king\" and \"queen\" landing in gold under a sparkling crown. With "reduce motion" on, the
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
  const shine = useSharedValue(0);

  useEffect(() => {
    // The native splash steps aside as soon as this, in the same green, is on screen.
    void SplashScreen.hideAsync();
    if (reduce) return;
    const ease = Easing.out(Easing.cubic);
    mark.value = withSpring(1, { damping: 14, stiffness: 70 });
    markOpacity.value = withTiming(1, { duration: 500 });
    crownY.value = withDelay(500, withSpring(0, { damping: 10, stiffness: 90 }));
    crownTurn.value = withDelay(500, withSequence(withTiming(8, { duration: 380 }), withSpring(0, { damping: 7, stiffness: 80 })));
    name.value = withDelay(1050, withTiming(1, { duration: 650, easing: ease }));
    // The shine crosses the rule as the last royal word lands; the opening is done when it has passed.
    shine.value = withDelay(2750, withTiming(1, { duration: 800, easing: Easing.inOut(Easing.quad) }, (done) => {
      if (done) runOnJS(setPlayed)(true);
    }));
  }, [reduce, crownY, crownTurn, mark, markOpacity, name, shine]);

  const crownStyle = useAnimatedStyle(() => ({ transform: [{ translateY: crownY.value }, { rotate: `${crownTurn.value}deg` }] }));
  const markStyle = useAnimatedStyle(() => ({ opacity: markOpacity.value, transform: [{ scale: mark.value }] }));
  const nameStyle = useAnimatedStyle(() => ({ opacity: name.value, transform: [{ translateY: (1 - name.value) * 14 }] }));
  const shineStyle = useAnimatedStyle(() => ({ opacity: shine.value < 1 ? 1 : 0, transform: [{ translateX: -120 + shine.value * 240 }] }));

  // Ready and seen: gone, fading out as it leaves.
  if (ready && played) return null;

  return (
    <Animated.View exiting={liftAway} style={[StyleSheet.absoluteFill, styles.screen]} accessible accessibilityLabel={`Kheengz. ${TAGLINE} ${SUBLINE}`}>
      <StatusBar style="light" />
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
        <View style={styles.lines}>
          <IntroWords text={TAGLINE} royal="king" start={1400} still={reduce} style={styles.tagline} />
          <IntroWords text={SUBLINE} royal="queen" start={2150} still={reduce} style={styles.subline} />
        </View>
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
  subline: { color: "#FFFFFF", fontSize: 19, fontWeight: "700", textAlign: "center" },
});
