import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { setSide } from "@/market/store";
import { useSession } from "@/ctx";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import { applyServerErrors, digitsOf, sixDigitCode } from "@/lib/validation";
import { AuthScaffold } from "@/components/ui/AuthScaffold";
import { FormTextField } from "@/components/ui/TextField";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";

const schema = z.object({ code: sixDigitCode("Enter the 6-digit code from the email.") });
type Values = z.infer<typeof schema>;

/** Seconds before another code may be asked for (the API allows three a minute). */
const RESEND_AFTER = 30;

/**
 * Confirming the email with the 6-digit code it was sent (after Sell on Kheengz, or signing in before confirming).
 * A right code signs the person in. "Send a new code" waits 30 seconds between tries; "Change my details" goes back.
 */
export default function VerifyEmail() {
  const { finishSignIn } = useSession();
  const { email = "", message } = useLocalSearchParams<{ email: string; message?: string }>();
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(message ?? null);
  const [wait, setWait] = useState(RESEND_AFTER);
  const [resending, setResending] = useState(false);
  const { control, handleSubmit, setError, formState: { isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { code: "" } });

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const verify = handleSubmit(async (v) => {
    setFormError(null);
    try {
      const result = await api<{ token: string; user: User }>("POST", "auth/email/verify", { body: { email, code: v.code } });
      setSide("shop");
      await finishSignIn(result.token, result.user);
    } catch (e) {
      setFormError(applyServerErrors(e, setError, ["code"]));
    }
  });

  const resend = async () => {
    setResending(true);
    setFormError(null);
    try {
      const result = await api<{ message: string }>("POST", "auth/email/resend", { body: { email } });
      setNotice(result.message);
      setWait(RESEND_AFTER);
    } catch (e) {
      setFormError(applyServerErrors(e, setError, []));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthScaffold mark={false} title="Check your email" lead={`We sent a 6-digit code to ${email}. Enter it to confirm the address and sign in. It works for 10 minutes.`}>
      {notice && <Notice tone="info">{notice}</Notice>}
      <FormTextField
        control={control}
        name="code"
        label="Code"
        placeholder="Enter the 6-digit code"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        autoFocus
        transform={(t) => digitsOf(t).slice(0, 6)}
        editable={!isSubmitting}
        returnKeyType="done"
        onSubmitEditing={() => void verify()}
      />
      {formError && <Notice tone="danger">{formError}</Notice>}
      <Button label="Confirm and sign in" busyLabel="Confirming…" busy={isSubmitting} onPress={() => void verify()} />
      <View style={styles.links}>
        <Button variant="ghost" label={resending ? "Sending…" : wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"} disabled={wait > 0 || resending} onPress={() => void resend()} />
        <Button variant="ghost" label="Change my details" onPress={() => (router.canGoBack() ? router.back() : router.replace("/sign-in"))} />
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap" },
});
