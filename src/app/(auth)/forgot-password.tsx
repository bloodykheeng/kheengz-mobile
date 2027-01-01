import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { usePalette } from "@/constants/brand";
import { api } from "@/lib/api";
import { applyServerErrors, credential, digitsOf, newPassword, sixDigitCode } from "@/lib/validation";
import { AuthScaffold } from "@/components/ui/AuthScaffold";
import { FormTextField } from "@/components/ui/TextField";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Icon } from "@/components/ui/Icon";

type Step = 1 | 2 | 3;
const STEPS = ["Your account", "The code", "New password"];

/**
 * Forgot password, as on the website (`POST auth/otp/request`, `otp/validate`, `otp/reset-password`): the account,
 * a 6-digit code sent to its email and phone, then a new password; then back to Sign in with a note that it worked.
 * Online only (D45).
 */
export default function ForgotPassword() {
  const [step, setStep] = useState<Step>(1);
  const [account, setAccount] = useState("");
  const [code, setCode] = useState("");
  const [sentNote, setSentNote] = useState("");

  return (
    <AuthScaffold mark={false} title="Reset your password" lead="We send a code to the email and phone on your account.">
      <StepDots current={step} />
      {step === 1 && (
        <AccountStep
          onSent={(value, note) => {
            setAccount(value);
            setSentNote(note);
            setStep(2);
          }}
        />
      )}
      {step === 2 && (
        <CodeStep
          account={account}
          sentNote={sentNote}
          onValid={(value) => {
            setCode(value);
            setStep(3);
          }}
          onBack={() => setStep(1)}
        />
      )}
      {step === 3 && <PasswordStep account={account} code={code} />}
    </AuthScaffold>
  );
}

function StepDots({ current }: { current: Step }) {
  const p = usePalette();
  return (
    <View style={styles.steps} accessibilityLabel={`Step ${current} of 3: ${STEPS[current - 1]}`}>
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const on = n === current;
        return (
          <View key={label} style={styles.step}>
            <View style={[styles.dot, { backgroundColor: done || on ? p.brand : p.card, borderColor: done || on ? p.brand : p.border }]}>
              {done ? <Icon name="check" size={16} color={p.onBrand} /> : <Text style={{ color: on ? p.onBrand : p.muted, fontWeight: "700" }}>{n}</Text>}
            </View>
            <Text style={[styles.stepText, { color: on ? p.brandText : p.muted }]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

function AccountStep({ onSent }: { onSent: (account: string, note: string) => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const schema = z.object({ email: credential() });
  const { control, handleSubmit, setError, formState: { isSubmitting } } = useForm<{ email: string }>({ resolver: zodResolver(schema), defaultValues: { email: "" }, mode: "onTouched" });

  const send = handleSubmit(async (v) => {
    setFormError(null);
    try {
      const result = await api<{ message: string }>("POST", "auth/otp/request", { body: { email: v.email.trim() } });
      onSent(v.email.trim(), result.message);
    } catch (e) {
      setFormError(applyServerErrors(e, setError, ["email"]));
    }
  });

  return (
    <>
      <FormTextField control={control} name="email" label="Email, phone or username" icon="person" placeholder="Enter your email, phone or username" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" editable={!isSubmitting} returnKeyType="send" onSubmitEditing={() => void send()} />
      {formError && <Notice tone="danger">{formError}</Notice>}
      <Button label="Send the code" busyLabel="Sending…" busy={isSubmitting} onPress={() => void send()} />
    </>
  );
}

function CodeStep({ account, sentNote, onValid, onBack }: { account: string; sentNote: string; onValid: (code: string) => void; onBack: () => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const schema = z.object({ otp: sixDigitCode() });
  const { control, handleSubmit, setError, formState: { isSubmitting } } = useForm<{ otp: string }>({ resolver: zodResolver(schema), defaultValues: { otp: "" } });

  const check = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await api("POST", "auth/otp/validate", { body: { email: account, otp: v.otp } });
      onValid(v.otp);
    } catch (e) {
      setFormError(applyServerErrors(e, setError, ["otp"]));
    }
  });

  return (
    <>
      <Notice tone="info">{sentNote || `A 6-digit code was sent for ${account}.`}</Notice>
      <FormTextField control={control} name="otp" label="Code" placeholder="Enter the 6-digit code" keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} autoFocus transform={(t) => digitsOf(t).slice(0, 6)} editable={!isSubmitting} returnKeyType="done" onSubmitEditing={() => void check()} />
      {formError && <Notice tone="danger">{formError}</Notice>}
      <Button label="Check the code" busyLabel="Checking…" busy={isSubmitting} onPress={() => void check()} />
      <Button variant="ghost" label="Use a different account" onPress={onBack} />
    </>
  );
}

function PasswordStep({ account, code }: { account: string; code: string }) {
  const [formError, setFormError] = useState<string | null>(null);
  const schema = z
    .object({ password: newPassword(), password_confirmation: z.string() })
    .refine((v) => v.password === v.password_confirmation, { path: ["password_confirmation"], message: "The passwords do not match." });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError, setFocus, formState: { isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { password: "", password_confirmation: "" }, mode: "onTouched" });

  const save = handleSubmit(async (v) => {
    setFormError(null);
    try {
      const result = await api<{ message: string }>("POST", "auth/otp/reset-password", { body: { email: account, otp: code, ...v } });
      router.dismissTo({ pathname: "/sign-in", params: { notice: result.message } });
    } catch (e) {
      setFormError(applyServerErrors(e, setError, ["password", "password_confirmation"]));
    }
  });

  return (
    <>
      <FormTextField control={control} name="password" label="New password" icon="lock" secret placeholder="Enter a new password" hint="Letters and numbers, 8 or more." autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" autoFocus editable={!isSubmitting} returnKeyType="next" onSubmitEditing={() => setFocus("password_confirmation")} />
      <FormTextField control={control} name="password_confirmation" label="New password again" icon="lock" secret placeholder="Enter the password again" autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" editable={!isSubmitting} returnKeyType="done" onSubmitEditing={() => void save()} />
      {formError && <Notice tone="danger">{formError}</Notice>}
      <Button label="Save the new password" busyLabel="Saving…" busy={isSubmitting} onPress={() => void save()} />
    </>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  step: { flex: 1, alignItems: "center", gap: 6 },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 12, fontWeight: "600" },
});
