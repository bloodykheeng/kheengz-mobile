import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { usePalette } from "@/constants/brand";

/**
 * The frame of the screens before signing in: the Kheengz mark, a title and one line under it, then the form,
 * scrolled above the keyboard, and a footer (the way to the other screen: "New to Kheengz? Sell on Kheengz").
 */
export function AuthScaffold({ title, lead, children, footer, mark = true }: { title: string; lead?: string; children: ReactNode; footer?: ReactNode; mark?: boolean }) {
  const p = usePalette();
  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={[styles.screen, { backgroundColor: p.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {mark && (
            <View style={[styles.mark, { backgroundColor: p.brand }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text style={styles.markText}>K</Text>
            </View>
          )}
          <Text accessibilityRole="header" style={[styles.title, { color: p.text }]}>
            {title}
          </Text>
          {lead && <Text style={[styles.lead, { color: p.muted }]}>{lead}</Text>}
          <View style={styles.form}>{children}</View>
          {footer && <View style={styles.footer}>{footer}</View>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** A heading inside a long form ("1. You", "2. Your business"). */
export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  const p = usePalette();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: p.gold }]}>
        {title.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flexGrow: 1, justifyContent: "center", padding: 24, paddingTop: 48, gap: 6 },
  mark: { width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  markText: { color: "#FFFFFF", fontSize: 28, fontWeight: "800" },
  title: { fontSize: 28, fontWeight: "800" },
  lead: { fontSize: 15, lineHeight: 21 },
  form: { gap: 16, marginTop: 20 },
  footer: { marginTop: 24, alignItems: "center", gap: 4 },
  section: { gap: 14 },
  sectionTitle: { fontSize: 12, fontWeight: "800", letterSpacing: 1.5 },
});
