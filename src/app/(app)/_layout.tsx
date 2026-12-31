import { Stack } from "expo-router";
import { usePalette } from "@/constants/brand";
import { SyncGate } from "@/sync/SyncGate";

/**
 * The signed-in app (D45): the tabs, and the inner pages opened over them full screen, with Back and without the tab
 * bar (bloodykheeng, 14 Dec 2026: on an inner page there is no need for the tabs; Back first, then elsewhere). Nothing
 * opens before the first download on this phone (SyncGate).
 */
export default function AppLayout() {
  const p = usePalette();
  return (
    <SyncGate>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: p.card },
          headerTintColor: p.brandText,
          headerTitleStyle: { color: p.text },
          contentStyle: { backgroundColor: p.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="orders/[id]" options={{ title: "Order" }} />
        <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
        <Stack.Screen name="record" options={{ title: "Record a sale" }} />
        <Stack.Screen name="products/[id]" options={{ title: "Product" }} />
        <Stack.Screen name="products/edit" options={{ title: "Product" }} />
        <Stack.Screen name="inbox" options={{ title: "Messages" }} />
        <Stack.Screen name="inbox-chat" options={{ title: "Chat" }} />
        <Stack.Screen name="unsent" options={{ title: "Not accepted" }} />
      </Stack>
    </SyncGate>
  );
}
