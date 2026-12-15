import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { usePalette } from "@/constants/brand";
import { api, ApiError } from "@/lib/api";
import { applyServerErrors, email, newPassword, requiredText, toPhoneDigits, typedPhone } from "@/lib/validation";
import { FormSection } from "@/components/ui/AuthScaffold";
import { StepBar, StepFooter } from "@/components/ui/Steps";
import { FormTextField } from "@/components/ui/TextField";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Checkbox, ChoiceCards } from "@/components/ui/Choice";

/** A NIN as printed on the national ID: 14 letters and digits starting CM or CF (spaces allowed while typing). */
const NIN = /^C[MF][A-Z0-9]{12}$/;
const ninOf = (value: string) => value.replace(/\s+/g, "").toUpperCase();

const schema = z
  .object({
    name: requiredText("Enter your full name.", 2).max(120),
    email: email(),
    phone: typedPhone(),
    password: newPassword(),
    password_confirmation: z.string(),
    vendor_name: requiredText("Enter the name you trade under.", 2).max(160),
    kind: z.enum(["Individual", "Company"]),
    national_id_number: z.string().refine((v) => NIN.test(ninOf(v)), "Enter the 14-character NIN from your ID card, starting CM or CF."),
    registration_number: z.string().max(40),
    address: z.string().max(255),
    accept_terms: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.password !== v.password_confirmation) ctx.addIssue({ code: "custom", path: ["password_confirmation"], message: "The passwords do not match." });
    if (v.kind === "Company" && !v.registration_number.trim()) ctx.addIssue({ code: "custom", path: ["registration_number"], message: "Enter the company registration number from URSB." });
    if (!v.accept_terms) ctx.addIssue({ code: "custom", path: ["accept_terms"], message: "Agree to the Seller Terms and the Privacy Policy to apply." });
  });
type Values = z.infer<typeof schema>;
const FIELDS = ["name", "email", "phone", "password", "password_confirmation", "vendor_name", "kind", "national_id_number", "registration_number", "address", "accept_terms"] as const;

/** Which step each field is on: a mistake marks its step, and sending goes to the first one with a mistake. */
const STEP_OF: Record<(typeof FIELDS)[number], number> = { name: 0, email: 0, phone: 0, password: 0, password_confirmation: 0, vendor_name: 1, kind: 1, national_id_number: 1, registration_number: 1, address: 1, accept_terms: 2 };
const STEPS = ["You", "Your business", "Agree and send"];

/**
 * Sell on Kheengz (D35), as on the website, in three steps the person moves between freely (bloodykheeng, 14 Dec 2026:
 * long forms in steps): you, your business, then agree and send; then the 6-digit code sent to the email, then
 * straight in. Each mistake shows under its box with a red border; a step holding one is marked, and sending goes to
 * the first. Kheengz checks the business before its shops open. Needs the internet (D45: sign-up is online only).
 */
export default function Sell() {
  const p = usePalette();
  const [formError, setFormError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState<number[]>([0]);
  const { control, handleSubmit, setError, setFocus, formState: { isSubmitting, errors, isSubmitted } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", phone: "", password: "", password_confirmation: "", vendor_name: "", kind: "Individual", national_id_number: "", registration_number: "", address: "", accept_terms: false },
    mode: "onTouched",
  });
  const kind = useWatch({ control, name: "kind" });
  const wrongSteps = new Set(Object.keys(errors).map((k) => STEP_OF[k as (typeof FIELDS)[number]] ?? 0));
  const go = (i: number) => {
    setStep(i);
    setSeen((s) => (s.includes(i) ? s : [...s, i]));
  };
  const firstWrong = (keys: string[]) => go(Math.min(...keys.map((k) => STEP_OF[k as (typeof FIELDS)[number]] ?? 2)));

  const submit = handleSubmit(
    async (v) => {
      setFormError(null);
      try {
        const result = await api<{ message: string; data: { email: string } }>("POST", "vendor-applications", {
          body: {
            ...v,
            phone: toPhoneDigits(v.phone),
            national_id_number: ninOf(v.national_id_number),
            registration_number: v.kind === "Company" ? v.registration_number.trim() : null,
            address: v.address.trim() || null,
          },
        });
        // Pushed, so "Change my details" comes back to this form as it was typed.
        router.push({ pathname: "/verify-email", params: { email: result.data.email, message: result.message } });
      } catch (e) {
        setFormError(applyServerErrors(e, setError, FIELDS));
        if (e instanceof ApiError) firstWrong(Object.keys(e.errors));
      }
    },
    (found) => firstWrong(Object.keys(found)),
  );

  const off = isSubmitting;
  return (
    <SafeAreaView edges={["bottom"]} style={[styles.screen, { backgroundColor: p.background }]}>
      <StepBar steps={STEPS.map((title, i) => ({ title, wrong: isSubmitted && wrongSteps.has(i), seen: seen.includes(i) }))} current={step} onGo={go} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {step === 0 && (
            <>
              <Text accessibilityRole="header" style={[styles.title, { color: p.text }]}>Sell on Kheengz</Text>
              <Text style={{ color: p.muted, fontSize: 15, lineHeight: 21 }}>Open your shops and get paid to your Mobile Money or bank as each order is paid. We check every seller before their shops open.</Text>
              <FormSection title="You">
                <FormTextField control={control} name="name" label="Full name" placeholder="Enter your full name" hint="As on your national ID." autoComplete="name" textContentType="name" autoCapitalize="words" returnKeyType="next" editable={!off} onSubmitEditing={() => setFocus("email")} />
                <FormTextField control={control} name="email" label="Email" icon="mail" placeholder="Enter your email" autoComplete="email" textContentType="emailAddress" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} returnKeyType="next" editable={!off} onSubmitEditing={() => setFocus("phone")} hint="We send a code here to confirm it." />
                <FormTextField control={control} name="phone" label="Phone" icon="phone" placeholder="Enter your phone number" autoComplete="tel" textContentType="telephoneNumber" keyboardType="phone-pad" returnKeyType="next" editable={!off} onSubmitEditing={() => setFocus("password")} />
                <FormTextField control={control} name="password" label="Password" icon="lock" secret placeholder="Enter a password" hint="Letters and numbers, 8 or more." autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" returnKeyType="next" editable={!off} onSubmitEditing={() => setFocus("password_confirmation")} />
                <FormTextField control={control} name="password_confirmation" label="Password again" icon="lock" secret placeholder="Enter the password again" autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" editable={!off} />
              </FormSection>
            </>
          )}

          {step === 1 && (
            <FormSection title="Your business">
              <FormTextField control={control} name="vendor_name" label="Business name" icon="store" placeholder="Enter your business name" autoCapitalize="words" editable={!off} hint="The name you trade and are paid under. Each shop gets its own name later." />
              <Controller
                control={control}
                name="kind"
                render={({ field }) => (
                  <ChoiceCards label="You sell as" value={field.value} onChange={field.onChange} options={[{ value: "Individual", label: "Myself" }, { value: "Company", label: "A registered company" }]} />
                )}
              />
              <FormTextField control={control} name="national_id_number" label="National ID Number (NIN)" icon="id" placeholder="Enter your NIN" autoCapitalize="characters" autoCorrect={false} editable={!off} hint={kind === "Company" ? "The owner's or a director's." : undefined} />
              {kind === "Company" && <FormTextField control={control} name="registration_number" label="URSB registration number" placeholder="Enter the registration number" keyboardType="number-pad" editable={!off} />}
              <FormTextField control={control} name="address" label="Business address" icon="location" placeholder="Enter your business address" autoComplete="street-address" editable={!off} hint="Optional. Where you work from." />
            </FormSection>
          )}

          {step === 2 && (
            <FormSection title="Agree and send">
              <Controller
                control={control}
                name="accept_terms"
                render={({ field, fieldState }) => (
                  <Checkbox checked={field.value} onChange={field.onChange} error={fieldState.error?.message}>
                    I agree to the Seller Terms and the Privacy Policy, and that my ID is checked before my shops open.
                  </Checkbox>
                )}
              />
              {formError && <Notice tone="danger">{formError}</Notice>}
              <Text style={{ color: p.muted, fontSize: 14, lineHeight: 20 }}>Next we send a 6-digit code to your email. Enter it and you are in: add your papers and your first shop.</Text>
            </FormSection>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <StepFooter
        summary={
          <>
            <Text style={{ color: p.muted, fontSize: 14 }}>Already selling?</Text>
            <Button compact variant="ghost" label="Sign in" onPress={() => (router.canGoBack() ? router.back() : router.replace("/sign-in"))} />
          </>
        }
        onBack={step > 0 ? () => go(step - 1) : undefined}
        next={step < STEPS.length - 1 ? <Button label="Next" onPress={() => go(step + 1)} /> : <Button label="Apply to sell" busyLabel="Sending…" busy={off} onPress={() => void submit()} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 20, gap: 16, paddingBottom: 24 },
  title: { fontSize: 26, fontWeight: "800" },
});