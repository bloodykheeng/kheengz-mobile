import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { Icon, type IconName } from "@/components/ui/Icon";

type Tone = "danger" | "info" | "success" | "warning";

/** A message in a coloured band: what went wrong, where a code was sent, what is waiting. */
export function Notice({ tone, children, action }: { tone: Tone; children: ReactNode; action?: ReactNode }) {
  const p = usePalette();
  const look: Record<Tone, { bg: string; fg: string; icon: IconName }> = {
    danger: { bg: p.dangerSoft, fg: p.danger, icon: "alert" },
    info: { bg: p.brandSoft, fg: p.brandText, icon: "info" },
    success: { bg: p.brandSoft, fg: p.brandText, icon: "check" },
    warning: { bg: p.warningSoft, fg: p.warningText, icon: "alert" },
  };
  const t = look[tone];
  return (
    <View accessibilityRole={tone === "danger" ? "alert" : undefined} accessibilityLiveRegion="polite" style={[styles.box, { backgroundColor: t.bg }]}>
      <View style={styles.row}>
        <Icon name={t.icon} size={18} color={t.fg} />
        <Text style={[styles.text, { color: t.fg }]}>{children}</Text>
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 12, padding: 12, gap: 8 },
  row: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  text: { flex: 1, fontSize: 14, lineHeight: 20 },
});
