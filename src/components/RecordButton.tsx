import { Pressable, StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { usePalette } from "@/constants/brand";

/** "Record" in the Orders bar: a sale the shop made itself, a walk-in, a call or WhatsApp (D49), offline too. */
export function RecordButton() {
  const p = usePalette();
  return (
    <Pressable onPress={() => router.push("/record")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Record a sale" style={[styles.button, { backgroundColor: p.brand }]}>
      <Text style={[styles.text, { color: p.onBrand }]}>+ Record</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { marginRight: 12, paddingHorizontal: 14, minHeight: 36, borderRadius: 999, justifyContent: "center" },
  text: { fontWeight: "800", fontSize: 14 },
});