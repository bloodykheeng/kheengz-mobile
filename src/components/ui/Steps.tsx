import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";

/**
 * A long form in steps (bloodykheeng, 14 Dec 2026: "the form feels so long; make it steps, and I can switch easily from
 * 1 to 3 or 3 to 2"): the steps across the top, each tappable at any time; a step with a mistake in it is marked red
 * after a try to send, so the person sees where to go. The current step is filled, ones already seen are ticked.
 */
export function StepBar({ steps, current, onGo }: { steps: { title: string; wrong?: boolean; seen?: boolean }[]; current: number; onGo: (i: number) => void }) {
  const p = usePalette();
  return (
    <View style={[styles.bar, { backgroundColor: p.card, borderColor: p.border }]} accessibilityRole="tablist">
      {steps.map((s, i) => {
        const on = i === current;
        const color = s.wrong ? p.danger : on || s.seen ? p.brand : p.border;
        return (
          <Pressable
            key={s.title}
            onPress={() => onGo(i)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Step ${i + 1} of ${steps.length}: ${s.title}${s.wrong ? ", needs fixing" : ""}`}
            style={styles.step}
          >
            <View style={[styles.dot, { backgroundColor: on ? color : "transparent", borderColor: color }]}>
              {s.wrong ? (
                <Icon name="alert" size={16} color={on ? p.onBrand : p.danger} />
              ) : s.seen && !on ? (
                <Icon name="check" size={16} color={p.brandText} />
              ) : (
                <Text style={{ color: on ? p.onBrand : p.muted, fontWeight: "800" }}>{i + 1}</Text>
              )}
            </View>
            <Text style={[styles.title, { color: s.wrong ? p.danger : on ? p.text : p.muted, fontWeight: on ? "800" : "600" }]} numberOfLines={1}>
              {s.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The bar under a stepped form: what matters so far (a total), Back, and Next or the last step's own button. */
export function StepFooter({ summary, onBack, next }: { summary?: ReactNode; onBack?: () => void; next: ReactNode }) {
  const p = usePalette();
  return (
    <View style={[styles.footer, { backgroundColor: p.card, borderColor: p.border }]}>
      {summary ? <View style={styles.summary}>{summary}</View> : null}
      <View style={styles.buttons}>
        {onBack && (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back a step" style={[styles.back, { borderColor: p.border }]}>
            <Icon name="back" size={18} color={p.brandText} />
            <Text style={{ color: p.brandText, fontWeight: "700" }}>Back</Text>
          </Pressable>
        )}
        <View style={{ flex: 1 }}>{next}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderBottomWidth: 1, paddingVertical: 10, paddingHorizontal: 8 },
  step: { flex: 1, alignItems: "center", gap: 6 },
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 12 },
  footer: { borderTopWidth: 1, padding: 12, gap: 10 },
  summary: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  buttons: { flexDirection: "row", gap: 10, alignItems: "center" },
  back: { minHeight: 52, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 6 },
});
