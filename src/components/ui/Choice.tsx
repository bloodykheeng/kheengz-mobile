import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";

/** One answer out of a few, as cards side by side ("Myself" / "A registered company"). */
export function ChoiceCards<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const p = usePalette();
  return (
    <View style={styles.block} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={[styles.label, { color: p.text }]}>{label}</Text>
      <View style={styles.row}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => onChange(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[styles.card, { borderColor: on ? p.brand : p.border, backgroundColor: on ? p.brandSoft : p.card, borderWidth: on ? 1.5 : 1 }]}
            >
              <View style={[styles.dot, { borderColor: on ? p.brand : p.muted }]}>{on && <View style={[styles.dotInner, { backgroundColor: p.brand }]} />}</View>
              <Text style={[styles.cardText, { color: on ? p.brandText : p.text }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A tick box with its sentence, and the message under it when it must be ticked. */
export function Checkbox({ checked, onChange, children, error }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode; error?: string }) {
  const p = usePalette();
  return (
    <View style={styles.block}>
      <Pressable onPress={() => onChange(!checked)} accessibilityRole="checkbox" accessibilityState={{ checked }} style={styles.tickRow} hitSlop={6}>
        <View style={[styles.box, { borderColor: error ? p.danger : checked ? p.brand : p.muted, backgroundColor: checked ? p.brand : "transparent" }]}>
          {checked && <Icon name="check" size={16} color={p.onBrand} />}
        </View>
        <Text style={[styles.tickText, { color: p.text }]}>{children}</Text>
      </Pressable>
      {error && (
        <View style={styles.message}>
          <Icon name="alert" size={14} color={p.danger} />
          <Text style={{ color: p.danger, fontSize: 13, flexShrink: 1 }}>{error}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 6 },
  label: { fontSize: 14, fontWeight: "600" },
  row: { flexDirection: "row", gap: 10 },
  card: { flex: 1, minHeight: 52, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dotInner: { width: 10, height: 10, borderRadius: 5 },
  cardText: { fontSize: 15, fontWeight: "600", flexShrink: 1 },
  tickRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center", marginTop: 1 },
  tickText: { flex: 1, fontSize: 14, lineHeight: 20 },
  message: { flexDirection: "row", alignItems: "center", gap: 6 },
});
