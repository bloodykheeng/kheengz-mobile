import { Stack } from "expo-router";
import { usePalette } from "@/constants/brand";

/** Signed out, the app always opens on Sign in (never on whichever screen of the group happens to be first). */
export const unstable_settings = { anchor: "sign-in" };

/** The screens before signing in. Sign in has no bar; the others have one with Back to where the person came from. */
export default function AuthLayout() {
  const p = usePalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: p.background },
        headerShadowVisible: false,
        headerTintColor: p.brandText,
        headerTitle: "",
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: p.background },
      }}
    >
      <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      <Stack.Screen name="sell" />
      <Stack.Screen name="verify-email" />
      <Stack.Screen name="forgot-password" />
    </Stack>
  );
}
