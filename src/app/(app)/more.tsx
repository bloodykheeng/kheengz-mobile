import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import Constants from "expo-constants";
import { useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";
import { localPhone } from "@/lib/format";
import { outboxCounts } from "@/db/local";
import { syncNow } from "@/sync/engine";
import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";

/**
 * More: who is signed in on this phone, signing out (or in as someone else), and what this app is (its version and
 * the server it talks to, for support). The business, shops, riders and notifications join here as they are built.
 */
export default function More() {
  const p = usePalette();
  const { user, signOut } = useSession();
  const server = (() => {
    try {
      return new URL(process.env.EXPO_PUBLIC_API_URL ?? "").host;
    } catch {
      return "not set";
    }
  })();

  // Work not yet sent is lost with a sign-out (the phone's copy leaves with the person): say so, and offer to send it.
  const confirmSignOut = () => {
    const { waiting } = outboxCounts();
    if (waiting > 0) {
      return Alert.alert(
        `${waiting} ${waiting === 1 ? "step is" : "steps are"} not sent yet`,
        "Signing out now loses them. Send them first: the phone needs the network for that.",
        [
          { text: "Stay signed in", style: "cancel" },
          { text: "Send now", onPress: () => void syncNow().catch(() => undefined) },
          { text: "Sign out anyway", style: "destructive", onPress: () => void signOut() },
        ],
      );
    }
    Alert.alert("Sign out of this phone?", "You can sign in again, as yourself or as someone else. Your shop's data is downloaded again then.", [
      { text: "Stay signed in", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void signOut() },
    ]);
  };

  return (
    <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={styles.body}>
      <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
        <View style={[styles.avatar, { backgroundColor: p.brandSoft }]}>
          <Text style={{ color: p.brandText, fontSize: 22, fontWeight: "800" }}>{(user?.name ?? "?").slice(0, 1).toUpperCase()}</Text>
        </View>
        <Text style={[styles.name, { color: p.text }]}>{user?.name ?? "Signed in"}</Text>
        <Line icon="mail" text={user?.email} />
        <Line icon="phone" text={user?.phone ? localPhone(user.phone) : null} />
      </View>

      <Button variant="danger" icon="logout" label="Sign out" onPress={confirmSignOut} />
      <Text style={{ color: p.muted, fontSize: 13, textAlign: "center" }}>To use another account, sign out and sign in as them.</Text>

      <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border, alignItems: "stretch" }]}>
        <Line icon="info" text={`Kheengz for shops ${Constants.expoConfig?.version ?? ""}`.trim()} />
        <Line icon="server" text={`Server: ${server}`} />
      </View>
    </ScrollView>
  );
}

function Line({ icon, text }: { icon: IconName; text: string | null | undefined }) {
  const p = usePalette();
  if (!text) return null;
  return (
    <View style={styles.line}>
      <Icon name={icon} size={18} color={p.muted} />
      <Text style={{ color: p.text, flexShrink: 1 }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 14, paddingBottom: 32 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 8, alignItems: "center" },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 18, fontWeight: "800" },
  line: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch" },
});
