import { Stack } from "expo-router";
import { usePalette } from "@/constants/brand";

/** The signed-in app: the orders, and an order on top of them. */
export default function AppLayout() {
  const p = usePalette();
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: p.card }, headerTintColor: p.brandText, headerTitleStyle: { color: p.text }, contentStyle: { backgroundColor: p.background } }}>
      <Stack.Screen name="index" options={{ title: "Orders" }} />
      <Stack.Screen name="orders/[id]" options={{ title: "Order" }} />
    </Stack>
  );
}
