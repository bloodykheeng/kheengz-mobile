import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { ulid } from "@/lib/ulid";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { ConfirmPhone } from "@/market/ConfirmPhone";
import { feedback, type Picked } from "@/market/feedback";
import { MediaPicker } from "@/market/MediaRow";
import { buyerConfirmed, buyerDetails, knowBuyer } from "@/market/store";
import type { MediaLimits } from "@/market/types";

/**
 * The box to write in. What was typed stays while the phone is confirmed and goes straight after; the comment's id is
 * made here, so a second tap or a dropped answer posts it once.
 */
export function CommentBox({ shop, product, about, label, limits, onPosted }: { shop: string; product?: string | null; about?: { parent_id?: string; review_id?: string }; label: string; limits: MediaLimits; onPosted: () => void }) {
  const p = usePalette();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<Picked[]>([]);
  const [name, setName] = useState(() => buyerDetails()?.name ?? "");
  const [step, setStep] = useState<"write" | "phone" | "name">("write");
  const [id, setId] = useState(ulid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!buyerConfirmed()) return setStep("phone");
    setBusy(true);
    setError(null);
    try {
      await feedback.comment(shop, product, { id, body: body.trim(), name: name.trim(), files, ...about });
      knowBuyer({ name: name.trim() });
      setBody("");
      setFiles([]);
      setId(ulid());
      setStep("write");
      onPosted();
    } catch (e) {
      if (e instanceof ApiError && e.field("name")) setStep("name");
      else if (e instanceof ApiError && e.status === 401) setStep("phone");
      setError(e instanceof ApiError ? e.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (step === "phone") {
    return (
      <View style={{ gap: 8 }}>
        <ConfirmPhone why="We send a code to check it, once. Your number is never shown." onConfirmed={() => { setStep("write"); void send(); }} />
        <Button compact variant="ghost" label="Back to what you wrote" onPress={() => setStep("write")} />
      </View>
    );
  }
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      <TextField label={label} value={body} onChangeText={setBody} multiline maxLength={2000} placeholder="Write here. Everyone can read it." editable={!busy} error={step === "name" ? undefined : (error ?? undefined)} />
      {step === "name" && <TextField label="Your name" value={name} onChangeText={setName} autoComplete="name" autoFocus placeholder="Enter your name" hint="Others see your first name and one letter." error={error && name === "" ? undefined : (error ?? undefined)} />}
      <MediaPicker files={files} onChange={setFiles} limits={limits} disabled={busy} />
      <Button label="Post" busy={busy} busyLabel={files.length ? "Sending..." : "Posting..."} disabled={body.trim() === "" && files.length === 0} onPress={() => void send()} />
    </View>
  );
}

const styles = StyleSheet.create({ card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 } });
