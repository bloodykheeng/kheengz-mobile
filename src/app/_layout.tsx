import { useState } from "react";
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { useColorScheme } from "react-native";
import { StatusBar } from "expo-status-bar";
import { QueryClientProvider } from "@tanstack/react-query";
import { makeQueryClient } from "@/lib/queryClient";
import { SessionProvider, useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";
import { ThemeChoiceProvider } from "@/lib/theme";
import { DialogProvider } from "@/components/ui/Dialog";
import { Intro } from "@/components/Intro";

SplashScreen.preventAutoHideAsync();

/**
 * The app's root (Expo Router's authentication pattern, SDK 58): the marketplace for everyone (D46), then the screens
 * the session allows. Signed out, the screens before signing in (sign in, Sell on Kheengz, the email code, forgot
 * password); signed in, the shop side. The splash screen stays until the stored token has been read. Around it: the
 * light / dark choice and the app's own dialogs.
 */
export const unstable_settings = { anchor: "(market)" };
export default function Root() {
  const scheme = useColorScheme();
  // One client for the app's life: lists cached between screens, refetched when the phone comes back online or the
  // app comes back to the front (src/lib/queryClient.ts).
  const [queryClient] = useState(makeQueryClient);

  return (
    <ThemeChoiceProvider>
      <QueryClientProvider client={queryClient}>
        {/* First in its parent: a page or a photo full screen sets its own, and the clock goes back to this after it. */}
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <ThemeProvider value={scheme === "dark" ? DarkTheme : DefaultTheme}>
          <DialogProvider>
            <SessionProvider>
              <RootNavigator />
              <StartIntro />
            </SessionProvider>
          </DialogProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ThemeChoiceProvider>
  );
}

/** The opening animation over the first screen, until the stored session is read (it hides the native splash). */
function StartIntro() {
  const { isLoading } = useSession();
  return <Intro ready={!isLoading} />;
}

function RootNavigator() {
  const { token } = useSession();
  const p = usePalette();
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: p.card }, headerTintColor: p.brandText, headerTitleStyle: { color: p.text }, contentStyle: { backgroundColor: p.background } }}>
      {/* The marketplace, for everyone (D46): the app opens here; My shop and Sell on Kheengz lead to the rest. */}
      <Stack.Screen name="(market)" options={{ headerShown: false }} />
      <Stack.Protected guard={!!token}>
        <Stack.Screen name="(app)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!token}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}
