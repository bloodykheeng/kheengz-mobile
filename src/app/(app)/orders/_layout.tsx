import { Stack } from "expo-router";
import { usePalette } from "@/constants/brand";

/** The Orders tab's own stack: the list, and an order on top of it (Back returns to the list as it was). */
export default function OrdersLayout() {
  const p = usePalette();
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: p.card }, headerTintColor: p.brandText, headerTitleStyle: { color: p.text }, contentStyle: { backgroundColor: p.background } }}>
      <Stack.Screen name="index" options={{ title: "Orders" }} />
      <Stack.Screen name="[id]" options={{ title: "Order" }} />
    </Stack>
  );
}
