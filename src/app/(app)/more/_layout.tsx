import { Stack } from "expo-router";
import { usePalette } from "@/constants/brand";

/** The More tab's own stack: More, and what opens from it (Notifications), keeping More lit. */
export default function MoreLayout() {
  const p = usePalette();
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: p.card }, headerTintColor: p.brandText, headerTitleStyle: { color: p.text }, contentStyle: { backgroundColor: p.background } }}>
      <Stack.Screen name="index" options={{ title: "More", headerShown: false }} />
      <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
    </Stack>
  );
}
