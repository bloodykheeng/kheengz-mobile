import { useState } from "react";
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { useColorScheme } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider, useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";

SplashScreen.preventAutoHideAsync();

/**
 * The app's root (Expo Router's authentication pattern, SDK 58): the session, then the screens it allows. Signed out,
 * the screens before signing in (sign in, Sell on Kheengz, the email code, forgot password); signed in, the app. The splash screen stays until the stored token has been read.
 */
export default function Root() {
  const scheme = useColorScheme();
  // One client for the app's life: lists cached between screens, refetched when the phone comes back online.
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } }));

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={scheme === "dark" ? DarkTheme : DefaultTheme}>
        <SessionProvider>
          <SplashController />
          <RootNavigator />
        </SessionProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function SplashController() {
  const { isLoading } = useSession();
  if (!isLoading) SplashScreen.hide();
  return null;
}

function RootNavigator() {
  const { token } = useSession();
  const p = usePalette();
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: p.card }, headerTintColor: p.brandText, headerTitleStyle: { color: p.text }, contentStyle: { backgroundColor: p.background } }}>
      <Stack.Protected guard={!!token}>
        <Stack.Screen name="(app)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!token}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}
