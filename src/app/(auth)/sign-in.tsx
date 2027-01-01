import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { setSide } from "@/market/store";
import { applyServerErrors, credential } from "@/lib/validation";
import { AuthScaffold } from "@/components/ui/AuthScaffold";
import { FormTextField } from "@/components/ui/TextField";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";

const schema = z.object({
  email: credential(),
  password: z.string().min(1, "Enter your password."),
});
type Values = z.infer<typeof schema>;

/**
 * Sign in with the account used on the Kheengz website: email, phone or username, and the password (Show to check
 * it). Each box says what is wrong under it; the API's answer lands under the box it is about, or above the button.
 * An email not yet confirmed goes to its code; an account that is not a shop's is told where to go, and stays here
 * free to try another account (never a dead end, D45).
 */
export default function SignIn() {
  const { signIn } = useSession();
  const p = usePalette();
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, setFocus, formState: { isSubmitting } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
    mode: "onTouched",
  });

  const submit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      // Signed in: the shop side, now and when the app next opens (D46).
      setSide("shop");
      await signIn(v.email, v.password);
    } catch (e) {
      if (e instanceof ApiError && e.code === "email_unverified") {
        router.push({ pathname: "/verify-email", params: { email: String(e.data?.email ?? v.email), message: e.message } });
        return;
      }
      setFormError(applyServerErrors(e, setError, ["email", "password"]));
    }
  });

  return (
    <AuthScaffold
      title="Kheengz for shops"
      lead="Run your shop from your phone: orders, products, stock and money, even when the network is off."
      footer={
        <>
          <Text style={{ color: p.muted, fontSize: 15 }}>New to Kheengz?</Text>
          <Button variant="ghost" label="Sell on Kheengz" onPress={() => router.push("/sell")} />
        </>
      }
    >
      {notice && <Notice tone="success">{notice}</Notice>}
      <FormTextField
        control={control}
        name="email"
        label="Email, phone or username"
        icon="person"
        placeholder="Enter your email, phone or username"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        keyboardType="email-address"
        returnKeyType="next"
        submitBehavior="submit"
        editable={!isSubmitting}
        onSubmitEditing={() => setFocus("password")}
      />
      <FormTextField
        control={control}
        name="password"
        label="Password"
        icon="lock"
        secret
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        editable={!isSubmitting}
        onSubmitEditing={() => void submit()}
      />
      <View style={styles.forgot}>
        <Button variant="ghost" label="Forgot password?" onPress={() => router.push("/forgot-password")} />
      </View>
      {formError && <Notice tone="danger">{formError}</Notice>}
      <Button label="Sign in" busyLabel="Signing in…" busy={isSubmitting} onPress={() => void submit()} />
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  forgot: { alignItems: "flex-end", marginTop: -12 },
});
