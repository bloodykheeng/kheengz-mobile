import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { Icon, type IconName } from "@/components/ui/Icon";

type Variant = "primary" | "secondary" | "ghost" | "danger";

/**
 * The app's buttons: primary (filled brand), secondary (outlined), ghost (text only, for links like "Forgot
 * password?"), danger (outlined red). While `busy` the button shows a spinner and its words ("Signing in…"), and
 * cannot be pressed twice.
 */
export function Button({
  label,
  onPress,
  variant = "primary",
  busy = false,
  busyLabel,
  disabled = false,
  icon,
  compact = false,
}: {
  label: string;
  onPress: () => void;
  variant?: Variant;
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
  icon?: IconName;
  compact?: boolean;
}) {
  const p = usePalette();
  const off = disabled || busy;
  const look = {
    primary: { bg: p.brand, fg: p.onBrand, border: p.brand },
    secondary: { bg: p.card, fg: p.brandText, border: p.border },
    ghost: { bg: "transparent", fg: p.brandText, border: "transparent" },
    danger: { bg: p.card, fg: p.danger, border: p.danger },
  }[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        variant === "ghost" && styles.ghost,
        { backgroundColor: look.bg, borderColor: look.border, opacity: off ? 0.6 : pressed ? 0.85 : 1 },
      ]}
    >
      <View style={styles.inner}>
        {busy ? <ActivityIndicator color={look.fg} /> : icon ? <Icon name={icon} size={18} color={look.fg} /> : null}
        <Text style={[styles.text, compact && styles.compactText, { color: look.fg }]}>{busy && busyLabel ? busyLabel : label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 52, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  compact: { minHeight: 40, borderRadius: 10, paddingHorizontal: 12 },
  ghost: { minHeight: 44, paddingHorizontal: 4 },
  inner: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { fontSize: 16, fontWeight: "700" },
  compactText: { fontSize: 14 },
});
