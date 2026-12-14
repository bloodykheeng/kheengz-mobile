import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";

/**
 * Sign in with the account used on the Kheengz dashboard: email, phone or username, and the password. The API's own
 * words come back under the form ("These details do not match"), never a generic failure.
 */
export default function SignIn() {
  const { signIn } = useSession();
  const p = usePalette();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!login.trim() || !password) {
      setError("Enter your email, phone or username, and your password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(login, password);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  };

  const input = [styles.input, { backgroundColor: p.card, borderColor: p.border, color: p.text }];
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: p.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={[styles.mark, { backgroundColor: p.brand }]}>
            <Text style={styles.markText}>K</Text>
          </View>
          <Text style={[styles.title, { color: p.text }]}>Kheengz for shops</Text>
          <Text style={[styles.lead, { color: p.muted }]}>Sign in with the account you use on the Kheengz dashboard.</Text>

          <Text style={[styles.label, { color: p.text }]}>Email, phone or username</Text>
          <TextInput value={login} onChangeText={setLogin} autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username"
            keyboardType="email-address" returnKeyType="next" style={input} placeholder="you@example.com" placeholderTextColor={p.muted} accessibilityLabel="Email, phone or username" />

          <Text style={[styles.label, { color: p.text }]}>Password</Text>
          <TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" returnKeyType="go"
            onSubmitEditing={() => void submit()} style={input} placeholderTextColor={p.muted} accessibilityLabel="Password" />

          {error && (
            <Text accessibilityRole="alert" style={[styles.error, { backgroundColor: p.dangerSoft, color: p.danger }]}>{error}</Text>
          )}

          <Pressable onPress={() => void submit()} disabled={busy} accessibilityRole="button" accessibilityLabel="Sign in"
            style={({ pressed }) => [styles.button, { backgroundColor: p.brand, opacity: busy ? 0.6 : pressed ? 0.85 : 1 }]}>
            {busy ? <ActivityIndicator color={p.onBrand} /> : <Text style={[styles.buttonText, { color: p.onBrand }]}>Sign in</Text>}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 8 },
  mark: { width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  markText: { color: "#FFFFFF", fontSize: 28, fontWeight: "800" },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 15, marginBottom: 16 },
  label: { fontSize: 14, fontWeight: "600", marginTop: 8 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  error: { marginTop: 8, padding: 12, borderRadius: 10, fontSize: 14 },
  button: { minHeight: 52, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 16 },
  buttonText: { fontSize: 17, fontWeight: "700" },
});
