import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { Appearance } from "react-native";
import * as SecureStore from "expo-secure-store";

/**
 * Light, dark, or as the phone is set: one choice for the whole app (as the website's switch), kept on the phone. It
 * sets the app's appearance, so every screen (`usePalette`), the navigation bars and the system's own pickers follow
 * it.
 */
export type ThemeChoice = "system" | "light" | "dark";

const KEY = "kheengz.theme";

const ThemeChoiceContext = createContext<{ choice: ThemeChoice; setChoice: (choice: ThemeChoice) => void } | null>(null);

function apply(choice: ThemeChoice) {
  Appearance.setColorScheme(choice === "system" ? "unspecified" : choice);
}

export function ThemeChoiceProvider({ children }: PropsWithChildren) {
  const [choice, setState] = useState<ThemeChoice>("system");

  useEffect(() => {
    void SecureStore.getItemAsync(KEY).then((stored) => {
      if (stored === "light" || stored === "dark" || stored === "system") {
        apply(stored);
        setState(stored);
      }
    });
  }, []);

  const setChoice = useCallback((next: ThemeChoice) => {
    apply(next);
    setState(next);
    void SecureStore.setItemAsync(KEY, next);
  }, []);

  const value = useMemo(() => ({ choice, setChoice }), [choice, setChoice]);
  return <ThemeChoiceContext value={value}>{children}</ThemeChoiceContext>;
}

export function useThemeChoice() {
  const value = use(ThemeChoiceContext);
  if (!value) throw new Error("useThemeChoice must be used inside <ThemeChoiceProvider>");
  return value;
}
