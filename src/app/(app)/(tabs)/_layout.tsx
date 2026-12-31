import { Tabs } from "expo-router";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";
import { useOrderCounts } from "@/lib/orders";
import { Bell } from "@/components/Bell";
import { ShopChatButton } from "@/chat/ChatButton";
import { BrandTitle, ShopsTitle } from "@/components/HeaderTitles";
import { RecordButton } from "@/components/RecordButton";

/**
 * The tabs: a bar at the bottom with one tab per area (plan-mobile-app.md §1). Inner pages (an order, notifications)
 * open over the tabs, full screen ((app)/_layout.tsx). The Orders tab carries how many wait to be confirmed (from the
 * phone's own copy, offline too). Products and Money join the bar as they are built.
 */
export default function TabsLayout() {
  const p = usePalette();
  const waiting = useOrderCounts().Placed ?? 0;

  return (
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
      <Tabs.Screen name="index" options={{ title: "Home", headerTitle: () => <BrandTitle />, headerTitleAlign: "left", headerRight: () => <><ShopChatButton /><Bell /></>, tabBarIcon: ({ color }) => <Icon name="home" size={24} color={color} /> }} />
      <Tabs.Screen
        name="orders"
        options={{
          title: "Orders",
          headerTitle: () => <ShopsTitle />,
          headerTitleAlign: "left",
          headerRight: () => <RecordButton />,
          tabBarIcon: ({ color }) => <Icon name="orders" size={24} color={color} />,
          tabBarBadge: waiting > 0 ? waiting : undefined,
          tabBarBadgeStyle: { backgroundColor: p.gold, color: "#1F1300", fontWeight: "700" },
          tabBarAccessibilityLabel: waiting > 0 ? `Orders, ${waiting} to confirm` : "Orders",
        }}
      />
      <Tabs.Screen
        name="products"
        options={{
          title: "Products",
          headerTitle: () => <ShopsTitle />,
          headerTitleAlign: "left",
          tabBarIcon: ({ color }) => <Icon name="products" size={24} color={color} />,
        }}
      />
      <Tabs.Screen name="more" options={{ title: "More", headerShown: false, tabBarIcon: ({ color }) => <Icon name="more" size={24} color={color} /> }} />
    </Tabs>
  );
}
