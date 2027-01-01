import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Stack } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { FormSkeletonLine } from "@/market/ui";
import { TextField } from "@/components/ui/TextField";
import { keptAnswer } from "@/market/api";
import { ConfirmPhone } from "@/market/ConfirmPhone";
import { feedback } from "@/market/feedback";
import { buyerConfirmed, knowBuyer, setBuyerToken, useMarketRead } from "@/market/store";
import type { BuyerProfile } from "@/market/types";
import { AboveKeyboard } from "@/components/ui/keyboard";

/**
 * The buyer's own details (D58): name, email and, only if they want to give it, their date of birth with a birthday SMS.
 * Behind the phone's code, once: they belong to the number, not to whoever holds this phone.
 */
export default function Details() {
  const p = usePalette();
  const client = useQueryClient();
  const confirmed = useMarketRead("buyer-confirmed", buyerConfirmed);
  const { query: asked, keep } = keptAnswer("me", feedback.me);
  const me = useQuery({ ...asked, enabled: confirmed });

  return (
    <AboveKeyboard style={{ backgroundColor: p.background }}>
      <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: "My details" }} />
        {!confirmed ? (
          <ConfirmPhone why="Your details belong to your number: we send a code by SMS to prove it is yours, once." onConfirmed={() => void me.refetch()} />
        ) : me.data ? (
          <>
            <DetailsForm buyer={me.data} onSaved={(next) => { client.setQueryData(asked.queryKey, next); keep(next); knowBuyer({ name: next.name ?? "", phone: next.phone, email: next.email ?? "" }); }} />
            <Pressable onPress={() => void setBuyerToken(null)} accessibilityRole="button" hitSlop={8} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: p.brandText, fontWeight: "700", textAlign: "center" }}>{`Not ${me.data.phone}? Use another number`}</Text>
            </Pressable>
          </>
        ) : me.isError ? (
          <View style={{ gap: 12 }}>
            <Text style={{ color: p.danger, textAlign: "center" }}>{me.error instanceof Error ? me.error.message : "Your details did not load."}</Text>
            <Button variant="secondary" label="Try again" onPress={() => void me.refetch()} />
          </View>
        ) : (
          <FormSkeletonLine />
        )}
      </ScrollView>
    </AboveKeyboard>
  );
}

/** "1998-03-01" as day, month, year boxes: quicker than turning a calendar back thirty years. */
const split = (day: string | null) => (day ? { y: day.slice(0, 4), m: String(Number(day.slice(5, 7))), d: String(Number(day.slice(8, 10))) } : { y: "", m: "", d: "" });

function DetailsForm({ buyer, onSaved }: { buyer: BuyerProfile; onSaved: (buyer: BuyerProfile) => void }) {
  const p = usePalette();
  const [name, setName] = useState(buyer.name ?? "");
  const [email, setEmail] = useState(buyer.email ?? "");
  const [born, setBorn] = useState(split(buyer.born_on));
  const [sms, setSms] = useState(buyer.birthday_sms);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const given = !!(born.d || born.m || born.y);
  const whole = born.d !== "" && born.m !== "" && born.y.length === 4;
  const digits = (max: number, set: (v: string) => void) => (t: string) => { setSaved(false); set(t.replace(/\D/g, "").slice(0, max)); };

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      // The day as written, checked by the API: never through a clock or a zone (D56).
      const day = whole ? `${born.y}-${born.m.padStart(2, "0")}-${born.d.padStart(2, "0")}` : null;
      if (given && !whole) throw new ApiError("", 422, { born_on: ["Enter the day, the month and the year, or leave all three empty."] });
      onSaved(await feedback.saveMe({ name: name.trim(), email: email.trim() || null, born_on: day, birthday_sms: !!day && sms }));
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("That did not work. Try again.", 0));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <TextField label="Name" value={name} onChangeText={setName} autoComplete="name" placeholder="Enter your name" error={error?.field("name")} />
      <TextField label="Email (optional)" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="Enter your email" error={error?.field("email")} />
      <View style={{ gap: 6 }}>
        <Text style={{ color: p.text, fontSize: 14, fontWeight: "600" }}>Date of birth (optional)</Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><TextField label="Day" value={born.d} onChangeText={digits(2, (d) => setBorn((b) => ({ ...b, d })))} keyboardType="number-pad" placeholder="Day" /></View>
          <View style={{ flex: 1 }}><TextField label="Month" value={born.m} onChangeText={digits(2, (m) => setBorn((b) => ({ ...b, m })))} keyboardType="number-pad" placeholder="Month" /></View>
          <View style={{ flex: 1.4 }}><TextField label="Year" value={born.y} onChangeText={digits(4, (y) => setBorn((b) => ({ ...b, y })))} keyboardType="number-pad" placeholder="Year" /></View>
        </View>
        {error?.field("born_on") ? <Text style={{ color: p.danger, fontSize: 13 }}>{error.field("born_on")}</Text> : null}
        <Text style={{ color: p.muted, fontSize: 13 }}>Only for your birthday and for showing you what suits you. Shops never see it. Leave it empty if you are under 18.</Text>
      </View>
      <View style={[styles.toggle, { opacity: whole ? 1 : 0.5 }]}>
        <Text style={{ color: p.text, flex: 1 }}>Send me an SMS on my birthday</Text>
        <Switch value={whole && sms} onValueChange={setSms} disabled={!whole} trackColor={{ true: p.brand }} accessibilityLabel="Send me an SMS on my birthday" />
      </View>
      {error && Object.keys(error.errors).length === 0 && <Text style={{ color: p.danger }}>{error.message}</Text>}
      {saved && <Text style={{ color: p.brandText, fontWeight: "700" }}>Saved.</Text>}
      <Button label="Save" busy={busy} busyLabel="Saving..." onPress={() => void save()} />
    </View>
  );
}

const styles = StyleSheet.create({ toggle: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 } });
