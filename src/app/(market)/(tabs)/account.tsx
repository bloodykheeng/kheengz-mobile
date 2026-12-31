import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Constants from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";
import { useThemeChoice, type ThemeChoice } from "@/lib/theme";
import { Icon, type IconName } from "@/components/ui/Icon";
import { setSide } from "@/market/store";

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "As the phone" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/**
 * Account on the marketplace side (D46): buyers need no account (D47); shop people go to their shop from here, and
 * anyone can sign in to a shop or start selling. Light or dark, and what this app is.
 */
export default function Account() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { token, user } = useSession();
  const { choice, setChoice } = useThemeChoice();

  return (
    <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={[styles.body, { paddingTop: insets.top + 16 }]}>
      <Text style={{ color: p.text, fontSize: 24, fontWeight: "800" }}>Account</Text>
      <Text style={{ color: p.muted }}>You need no account to buy: your name and phone at checkout are enough.</Text>

      {token ? (
        <Row
          icon="store"
          title="My shop"
          detail={user?.name ? `Signed in as ${user.name}. Orders, products, stock and sales.` : "Orders, products, stock and sales."}
          onPress={() => {
            setSide("shop");
            router.replace("/(app)/(tabs)");
          }}
        />
      ) : (
        <>
          <Row icon="store" title="Sign in to your shop" detail="For shop owners and their staff." onPress={() => router.push("/sign-in")} />
          <Row icon="sale" title="Sell on Kheengz" detail="Open your own shop. Kheengz checks your details once." onPress={() => router.push("/sell")} />
        </>
      )}
      <Row icon="receipt" title="My orders" detail="Orders placed on this phone, and tracking." onPress={() => router.navigate("/(market)/(tabs)/orders")} />
      <Row icon="chat" title="Messages" detail="Your chats with shops." onPress={() => router.push("/messages")} />
      <Row icon="help" title="Help from Kheengz" detail="Write to us about an order, a shop or your money." onPress={() => router.push("/chat")} />
      <Row icon="person" title="My details" detail="Your name, email and birthday." onPress={() => router.push("/details")} />

      <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
        <Text style={{ color: p.muted, fontSize: 12, fontWeight: "800", letterSpacing: 1.2 }}>LOOKS</Text>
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

      <Text style={{ color: p.muted, fontSize: 13, textAlign: "center" }}>{`Kheengz ${Constants.expoConfig?.version ?? ""}`.trim()}</Text>
    </ScrollView>
  );
}

function Row({ icon, title, detail, onPress }: { icon: IconName; title: string; detail: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.row, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}>
      <Icon name={icon} size={22} color={p.brandText} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: p.text, fontSize: 16, fontWeight: "700" }}>{title}</Text>
        <Text style={{ color: p.muted, fontSize: 13 }}>{detail}</Text>
      </View>
      <Icon name="chevronRight" size={20} color={p.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 12 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  segments: { flexDirection: "row", borderWidth: 1, borderRadius: 12, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: "center", justifyContent: "center" },
});
