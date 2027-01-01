import { useEffect, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode } from "react";
import { AppState, Keyboard, Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * The keyboard, for every screen with a box to type in (from Majis Core, tried on a Galaxy S10). Never use
 * `KeyboardAvoidingView` or the bottom safe area on such a screen: the first needs a guess of the header's height, and the
 * second counts the keyboard on some Androids (377 instead of 15), so the foot swelled until the page was gone.
 */

/**
 * Where the keyboard begins, from the top of the window; null while it is down. Listened to once and for good, never page
 * by page: it often closes between two pages, and the next page would leave room for a keyboard that is gone.
 */
let top: number | null = null;
const pages = new Set<() => void>();
const set = (to: number | null) => {
  if (to === top) return;
  top = to;
  pages.forEach((tell) => tell());
};
const [show, hide] = Platform.OS === "ios" ? (["keyboardWillShow", "keyboardWillHide"] as const) : (["keyboardDidShow", "keyboardDidHide"] as const);
Keyboard.addListener(show, (e) => set(e.endCoordinates.screenY));
Keyboard.addListener(hide, () => set(null));
// Closed while the app was away: nobody may have said so.
AppState.addEventListener("change", (now) => now === "active" && !Keyboard.isVisible() && set(null));
const watch = (tell: () => void) => {
  pages.add(tell);
  return () => void pages.delete(tell);
};
const useKeyboardTop = () => useSyncExternalStore(watch, () => top, () => null);

/** Three buttons at the foot of an Android phone take 48. */
const TALLEST_BAR = 60;

/** The room to leave at the foot for the phone's own buttons; none while the keyboard is up. */
export function useFoot(): number {
  const { bottom } = useSafeAreaInsets();
  return useKeyboardTop() === null ? Math.min(bottom, TALLEST_BAR) : 0;
}

/**
 * Keeps what is inside above the keyboard. It measures how much of itself the keyboard covers, so it is also right on a
 * phone that makes the window smaller by itself. `foot` leaves room for the phone's own buttons while the keyboard is down.
 */
export function AboveKeyboard({ children, style, foot = false }: { children: ReactNode; style?: StyleProp<ViewStyle>; foot?: boolean }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const keyboard = useKeyboardTop();
  const room = useFoot();
  const [covered, setCovered] = useState(0);
  // `measure`, not `measureInWindow`: on Android the second leaves out the status bar, and the keyboard's place counts it.
  const measure = () => box.current?.measure((_x, _y, _width, height, _left, y) => setCovered(top === null ? 0 : Math.max(0, y + height - top)));
  useEffect(measure, [keyboard]);
  return <View ref={box} onLayout={measure} style={[{ flex: 1 }, style, { paddingBottom: keyboard === null ? (foot ? room : 0) : covered }]}>{children}</View>;
}
