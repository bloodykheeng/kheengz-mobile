import { useState } from "react";
import { Text } from "react-native";
import { router } from "expo-router";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { usePalette } from "@/constants/brand";
import { api } from "@/lib/api";
import { applyServerErrors, email, newPassword, requiredText, toPhoneDigits, typedPhone } from "@/lib/validation";
import { AuthScaffold, FormSection } from "@/components/ui/AuthScaffold";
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

/**
 * Sell on Kheengz (D35), as on the website: the person's account and their business in one form, then the 6-digit
 * code sent to the email, then straight in. Kheengz checks the business before its shops open. Needs the internet
 * (D45: sign-up is online only).
 */
export default function Sell() {
  const p = usePalette();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, setFocus, formState: { isSubmitting } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", phone: "", password: "", password_confirmation: "", vendor_name: "", kind: "Individual", national_id_number: "", registration_number: "", address: "", accept_terms: false },
    mode: "onTouched",
  });
  const kind = useWatch({ control, name: "kind" });

  const submit = handleSubmit(async (v) => {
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
      setFormError(applyServerErrors(e, setError, FIELDS) ?? "Some details need fixing: see the red boxes.");
    }
  }, () => setFormError("Some details need fixing: see the red boxes."));

  const off = isSubmitting;
  return (
    <AuthScaffold
      mark={false}
      title="Sell on Kheengz"
      lead="Open your shops and get paid to your Mobile Money or bank as each order is paid. We check every seller before their shops open."
      footer={
        <>
          <Text style={{ color: p.muted, fontSize: 15 }}>Already selling?</Text>
          <Button variant="ghost" label="Sign in" onPress={() => router.back()} />
        </>
      }
    >
      <FormSection title="1. You">
        <FormTextField control={control} name="name" label="Full name" placeholder="As on your national ID" autoComplete="name" textContentType="name" autoCapitalize="words" returnKeyType="next" editable={!off} onSubmitEditing={() => setFocus("email")} />
        <FormTextField control={control} name="email" label="Email" icon="mail" placeholder="you@example.com" autoComplete="email" textContentType="emailAddress" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} returnKeyType="next" editable={!off} onSubmitEditing={() => setFocus("phone")} hint="We send a code here to confirm it." />
        <FormTextField control={control} name="phone" label="Phone" icon="phone" placeholder="0772 123 456" autoComplete="tel" textContentType="telephoneNumber" keyboardType="phone-pad" returnKeyType="next" editable={!off} onSubmitEditing={() => setFocus("password")} />
        <FormTextField control={control} name="password" label="Password" icon="lock" secret placeholder="Letters and numbers, 8 or more" autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" returnKeyType="next" editable={!off} onSubmitEditing={() => setFocus("password_confirmation")} />
        <FormTextField control={control} name="password_confirmation" label="Password again" icon="lock" secret placeholder="Type it again" autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" returnKeyType="next" editable={!off} onSubmitEditing={() => setFocus("vendor_name")} />
      </FormSection>

      <FormSection title="2. Your business">
        <FormTextField control={control} name="vendor_name" label="Business name" icon="store" placeholder="Home Nest" autoCapitalize="words" returnKeyType="next" editable={!off} hint="The name you trade and are paid under. Each shop gets its own name later." />
        <Controller
          control={control}
          name="kind"
          render={({ field }) => (
            <ChoiceCards label="You sell as" value={field.value} onChange={field.onChange} options={[{ value: "Individual", label: "Myself" }, { value: "Company", label: "A registered company" }]} />
          )}
        />
        <FormTextField
          control={control}
          name="national_id_number"
          label="National ID Number (NIN)"
          icon="id"
          placeholder="CM 9012 3456 78AB"
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!off}
          hint={kind === "Company" ? "The owner's or a director's." : undefined}
        />
        {kind === "Company" && <FormTextField control={control} name="registration_number" label="URSB registration number" placeholder="80020001234567" keyboardType="number-pad" editable={!off} />}
        <FormTextField control={control} name="address" label="Business address" icon="location" placeholder="Kikuubo, Kampala" autoComplete="street-address" editable={!off} hint="Optional. Where you work from." />
      </FormSection>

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
      <Button label="Apply to sell" busyLabel="Sending…" busy={off} onPress={() => void submit()} />
    </AuthScaffold>
  );
}
