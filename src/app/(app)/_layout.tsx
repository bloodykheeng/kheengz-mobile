import { Tabs } from "expo-router";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";
import { useOrderCounts } from "@/lib/orders";
import { SyncGate } from "@/sync/SyncGate";
import { Bell } from "@/components/Bell";
import { BrandTitle } from "@/components/HeaderTitles";

/**
 * The signed-in app: a bar at the bottom with one tab per area (plan-mobile-app.md §1). Each tab keeps its own
 * stack, so an order opened from Orders keeps Orders lit. The Orders tab carries how many wait to be confirmed (from the
 * phone's own copy, offline too). Nothing opens before the first download on this phone (SyncGate).
 * Leaving More resets it to its menu (it is a menu, not a place of work: bloodykheeng, 14 Dec 2026); Orders keeps the order
 * you were on, and tapping the tab you are on goes back to its list. Products and Money join the bar as they are built.
 */
export default function AppLayout() {
  const p = usePalette();
  const waiting = useOrderCounts().Placed ?? 0;

  return (
    <SyncGate>
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: p.card },
        headerTintColor: p.brandText,
        headerTitleStyle: { color: p.text, fontWeight: "800" },
        tabBarActiveTintColor: p.brandText,
        tabBarInactiveTintColor: p.muted,
        tabBarStyle: { backgroundColor: p.card, borderTopColor: p.border },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        sceneStyle: { backgroundColor: p.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", headerTitle: () => <BrandTitle />, headerTitleAlign: "left", headerRight: () => <Bell />, tabBarIcon: ({ color }) => <Icon name="home" size={24} color={color} /> }} />
      <Tabs.Screen
        name="orders"
        options={{
          title: "Orders",
          headerShown: false,
          tabBarIcon: ({ color }) => <Icon name="orders" size={24} color={color} />,
          tabBarBadge: waiting > 0 ? waiting : undefined,
          tabBarBadgeStyle: { backgroundColor: p.gold, color: "#1F1300", fontWeight: "700" },
          tabBarAccessibilityLabel: waiting > 0 ? `Orders, ${waiting} to confirm` : "Orders",
        }}
      />
      <Tabs.Screen name="more" options={{ title: "More", headerShown: false, popToTopOnBlur: true, tabBarIcon: ({ color }) => <Icon name="more" size={24} color={color} /> }} />
    </Tabs>
    </SyncGate>
  );
}
