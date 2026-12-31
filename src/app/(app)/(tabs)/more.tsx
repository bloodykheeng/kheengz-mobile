import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Constants from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";
import { localPhone } from "@/lib/format";
import { useUnreadCount } from "@/lib/notifications";
import { useThemeChoice, type ThemeChoice } from "@/lib/theme";
import { outboxCounts } from "@/db/local";
import { setSide } from "@/market/store";
import { syncNow } from "@/sync/engine";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/Dialog";
import { Icon, type IconName } from "@/components/ui/Icon";

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "As the phone" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/**
 * More: who is signed in on this phone, the notifications, light or dark, signing out (or in as someone else), and
 * what this app is (its version and server, for support). The business, shops and riders join here as they are built.
 */
export default function More() {
  const p = usePalette();
  const dialog = useDialog();
  const { user, signOut } = useSession();
  const { choice, setChoice } = useThemeChoice();
  const unread = useUnreadCount().data ?? 0;
  // No bar here (the tab already says More): the account card leads, below the status bar.
  const insets = useSafeAreaInsets();
  const server = (() => {
    try {
      return new URL(process.env.EXPO_PUBLIC_API_URL ?? "").host;
    } catch {
      return "not set";
    }
  })();

  // Work not yet sent is lost with a sign-out (the phone's copy leaves with the person): say so, and offer to send it.
  const confirmSignOut = async () => {
    const { waiting } = outboxCounts();
    const yes = await dialog.confirm(
      waiting > 0
        ? {
            title: `${waiting} ${waiting === 1 ? "step is" : "steps are"} not sent yet`,
            message: "Signing out now loses them. Send them first: the phone needs the network for that.",
            confirmLabel: "Sign out anyway",
            cancelLabel: "Stay signed in",
            danger: true,
            extra: { label: "Send now", onPress: () => void syncNow().catch(() => undefined) },
          }
        : {
            title: "Sign out of this phone?",
            message: "You can sign in again, as yourself or as someone else. Your shop's data is downloaded again then.",
            confirmLabel: "Sign out",
            cancelLabel: "Stay signed in",
            danger: true,
          },
    );
    if (yes) await signOut();
  };

  return (
    <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={[styles.body, { paddingTop: insets.top + 16 }]}>
      <View style={[styles.card, styles.centred, { backgroundColor: p.card, borderColor: p.border }]}>
        <View style={[styles.avatar, { backgroundColor: p.brandSoft }]}>
          <Text style={{ color: p.brandText, fontSize: 22, fontWeight: "800" }}>{(user?.name ?? "?").slice(0, 1).toUpperCase()}</Text>
        </View>
        <Text style={[styles.name, { color: p.text }]}>{user?.name ?? "Signed in"}</Text>
        <Line icon="mail" text={user?.email} />
        <Line icon="phone" text={user?.phone ? localPhone(user.phone) : null} />
      </View>

      <Pressable
        onPress={() => router.push("/notifications")}
        accessibilityRole="button"
        accessibilityLabel={unread ? `Notifications, ${unread} unread` : "Notifications"}
        style={({ pressed }) => [styles.card, styles.row, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}
      >
        <Icon name="bell" size={22} color={p.brandText} />
        <Text style={{ color: p.text, fontSize: 16, fontWeight: "600", flex: 1 }}>Notifications</Text>
        {unread > 0 && <Text style={[styles.badge, { backgroundColor: p.gold }]}>{unread}</Text>}
        <Icon name="chevronRight" size={20} color={p.muted} />
      </Pressable>

      <Pressable onPress={() => router.push("/inbox")} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.row, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}>
        <Icon name="chat" size={22} color={p.brandText} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: p.text, fontSize: 16, fontWeight: "600" }}>Messages</Text>
          <Text style={{ color: p.muted, fontSize: 13 }}>Your buyers, and help from Kheengz.</Text>
        </View>
        <Icon name="chevronRight" size={20} color={p.muted} />
      </Pressable>

      <Pressable
        onPress={() => {
          setSide("market");
          router.replace("/(market)/(tabs)");
        }}
        accessibilityRole="button"
        style={({ pressed }) => [styles.card, styles.row, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}
      >
        <Icon name="store" size={22} color={p.brandText} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: p.text, fontSize: 16, fontWeight: "600" }}>Shop on Kheengz</Text>
          <Text style={{ color: p.muted, fontSize: 13 }}>Every shop, as buyers see it. Your shop stays signed in.</Text>
        </View>
        <Icon name="chevronRight" size={20} color={p.muted} />
      </Pressable>

      <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
        <Text style={[styles.section, { color: p.muted }]}>LOOKS</Text>
        <View style={[styles.segments, { backgroundColor: p.background, borderColor: p.border }]} accessibilityRole="radiogroup" accessibilityLabel="Light or dark">
          {THEMES.map((t) => {
            const on = t.value === choice;
            return (
              <Pressable key={t.value} onPress={() => setChoice(t.value)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.segment, on && { backgroundColor: p.brand }]}>
                <Text style={{ color: on ? p.onBrand : p.text, fontWeight: "700" }}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Button variant="danger" icon="logout" label="Sign out" onPress={() => void confirmSignOut()} />
      <Text style={{ color: p.muted, fontSize: 13, textAlign: "center" }}>To use another account, sign out and sign in as them.</Text>

      <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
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
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  centred: { alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 18, fontWeight: "800" },
  line: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch" },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  segments: { flexDirection: "row", padding: 4, borderRadius: 12, borderWidth: 1, gap: 4 },
  segment: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  badge: { overflow: "hidden", minWidth: 24, textAlign: "center", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, fontWeight: "800", color: "#1F1300" },
});
