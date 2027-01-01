import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { buying } from "@/market/api";
import { buyerDetails, knowBuyer } from "@/market/store";

/** The number, a code by SMS, the code (D40): asked once, then this phone keeps the proof for 90 days. */
export function ConfirmPhone({ why, onConfirmed }: { why: string; onConfirmed: () => void }) {
  const p = usePalette();
  const [phone, setPhone] = useState(() => buyerDetails()?.phone ?? "");
  const [sent, setSent] = useState<{ token: string; sent_to: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      <Text style={{ color: p.muted }}>{why}</Text>
      {!sent ? (
        <>
          <TextField label="Your phone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="Enter your phone number" error={error ?? undefined} />
          <Button label="Send the code" busy={busy} onPress={() => void run(async () => setSent(await buying.startCode(phone)))} />
        </>
      ) : (
        <>
          <TextField label={`The code sent to ${sent.sent_to}`} value={code} onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" autoComplete="sms-otp" placeholder="Enter the 6-digit code" error={error ?? undefined} />
          <Button label="Confirm" busy={busy} disabled={code.length !== 6} onPress={() => void run(async () => { await buying.confirmCode(sent.token, code); knowBuyer({ phone: phone.trim() }); onConfirmed(); })} />
          <Pressable onPress={() => { setSent(null); setCode(""); setError(null); }} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: p.brandText, fontWeight: "700", textAlign: "center" }}>Use another number</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 } });
