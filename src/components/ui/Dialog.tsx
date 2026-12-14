import { createContext, use, useCallback, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

/**
 * The app's own dialogs, in its colours, light and dark (the phone's built-in alerts stay white in dark mode). As the
 * coding notes ask: a header with the title and an X, the words, then the buttons on the right, the safe one first.
 * `confirm` resolves true only for the confirming button; `notice` has one OK.
 */
interface Ask {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** A step that stops or removes something: the confirming button is red. */
  danger?: boolean;
  /** A third choice between Cancel and the confirming button ("Send now"). */
  extra?: { label: string; onPress: () => void };
}

type Shown = Ask & { kind: "confirm" | "notice" };

const DialogContext = createContext<{ confirm: (ask: Ask) => Promise<boolean>; notice: (ask: Omit<Ask, "danger" | "extra" | "cancelLabel">) => Promise<void> } | null>(null);

export function useDialog() {
  const value = use(DialogContext);
  if (!value) throw new Error("useDialog must be used inside <DialogProvider>");
  return value;
}

export function DialogProvider({ children }: PropsWithChildren) {
  const p = usePalette();
  const [shown, setShown] = useState<Shown | null>(null);
  const answer = useRef<((yes: boolean) => void) | null>(null);

  const open = useCallback((ask: Shown) => new Promise<boolean>((resolve) => {
    answer.current?.(false);
    answer.current = resolve;
    setShown(ask);
  }), []);

  const close = useCallback((yes: boolean) => {
    answer.current?.(yes);
    answer.current = null;
    setShown(null);
  }, []);

  const value = useMemo(
    () => ({
      confirm: (ask: Ask) => open({ ...ask, kind: "confirm" }),
      notice: async (ask: Omit<Ask, "danger" | "extra" | "cancelLabel">) => {
        await open({ ...ask, kind: "notice" });
      },
    }),
    [open],
  );

  return (
    <DialogContext value={value}>
      {children}
      <Modal visible={shown !== null} transparent animationType="fade" statusBarTranslucent onRequestClose={() => close(false)}>
        <View style={styles.backdrop}>
          {shown && (
            <View accessibilityViewIsModal style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
              <View style={styles.header}>
                <Text accessibilityRole="header" style={[styles.title, { color: p.text }]}>
                  {shown.title}
                </Text>
                <Pressable onPress={() => close(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
                  <Icon name="close" size={22} color={p.muted} />
                </Pressable>
              </View>
              {shown.message ? <Text style={[styles.message, { color: p.muted }]}>{shown.message}</Text> : null}
              <View style={styles.buttons}>
                {shown.kind === "confirm" && <Button compact variant="secondary" label={shown.cancelLabel ?? "Not now"} onPress={() => close(false)} />}
                {shown.extra && (
                  <Button
                    compact
                    variant="secondary"
                    label={shown.extra.label}
                    onPress={() => {
                      const run = shown.extra?.onPress;
                      close(false);
                      run?.();
                    }}
                  />
                )}
                <Button compact variant={shown.danger ? "danger" : "primary"} label={shown.confirmLabel ?? "OK"} onPress={() => close(true)} />
              </View>
            </View>
          )}
        </View>
      </Modal>
    </DialogContext>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 24 },
  card: { borderRadius: 18, borderWidth: 1, padding: 20, gap: 12 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { flex: 1, fontSize: 19, fontWeight: "800" },
  message: { fontSize: 15, lineHeight: 21 },
  buttons: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 10, marginTop: 4 },
});
