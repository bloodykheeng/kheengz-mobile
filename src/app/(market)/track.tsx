import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { buying } from "@/market/api";
import { OrderView } from "@/market/OrderView";
import type { BuyerOrder } from "@/market/types";
import { AboveKeyboard } from "@/components/ui/keyboard";

/** Follow any order with the phone used and its number (D47), from any phone: where it is, not the address. */
export default function Track() {
  const p = usePalette();
  const { order: given } = useLocalSearchParams<{ order?: string }>();
  const [phone, setPhone] = useState("");
  const [number, setNumber] = useState(given ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<BuyerOrder | null>(null);

  const track = async () => {
    setBusy(true);
    setError(null);
    try {
      setFound(await buying.track(phone, number.trim().toUpperCase()));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = [styles.input, { color: p.text, borderColor: error ? p.danger : p.border, backgroundColor: p.card }];
  return (
    <AboveKeyboard style={{ backgroundColor: p.background }}>
      <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={{ padding: 12, gap: 12 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 8 }}>
          <Text style={{ color: p.text, fontWeight: "600" }}>Order number</Text>
          <TextInput value={number} onChangeText={setNumber} autoCapitalize="characters" placeholder="Enter the order number" placeholderTextColor={p.muted} style={field} accessibilityLabel="Order number" />
          <Text style={{ color: p.text, fontWeight: "600" }}>Phone number used</Text>
          <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Enter the phone number used to order" placeholderTextColor={p.muted} style={field} accessibilityLabel="Phone number used" />
          {error && <Text style={{ color: p.danger }}>{error}</Text>}
          <Button label="Track" icon="search" busy={busy} disabled={!number.trim() || phone.trim().length < 9} onPress={() => void track()} />
        </View>
        {found && <OrderView order={found} />}
      </ScrollView>
    </AboveKeyboard>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
});
