import { useEffect } from "react";
import { Text } from "react-native";
import { router, Tabs } from "expo-router";
import { useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";
import { BrandTitle } from "@/components/HeaderTitles";
import { BuyerChatButton } from "@/chat/ChatButton";
import { cartCount, lastSide, useMarketRead } from "@/market/store";

/**
 * The marketplace's tabs (D46): Home, Categories, Cart (with how many lines), Orders and Account. The app opens here,
 * or on the shop side when that is where its signed-in person was last (and after signing in).
 */
export default function MarketTabs() {
  const p = usePalette();
  const { token, isLoading } = useSession();
  const inCart = useMarketRead("cart-count", cartCount);

  // When the app opens, and when someone signs in (signing in sets the side to the shop): the shop side if it is theirs.
  useEffect(() => {
    if (!isLoading && token && lastSide() === "shop") router.replace("/(app)/(tabs)");
  }, [token, isLoading]);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: p.card },
        headerTintColor: p.brandText,
        headerTitleStyle: { color: p.text, fontWeight: "800" },
        tabBarActiveTintColor: p.brandText,
        tabBarInactiveTintColor: p.muted,
        tabBarStyle: { backgroundColor: p.card, borderTopColor: p.border },
        // Five tabs on a narrow phone (360 wide, common in Uganda): a label shrinks a little to stay whole, never "Categ...".
        tabBarLabel: ({ color, children }) => (
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color, fontSize: 12, fontWeight: "600" }}>{children}</Text>
        ),
        tabBarItemStyle: { paddingHorizontal: 0 },
        sceneStyle: { backgroundColor: p.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", headerTitle: () => <BrandTitle />, headerTitleAlign: "left", headerRight: () => <BuyerChatButton />, tabBarIcon: ({ color }) => <Icon name="home" size={24} color={color} /> }} />
      <Tabs.Screen name="categories" options={{ title: "Categories", tabBarIcon: ({ color }) => <Icon name="categories" size={24} color={color} /> }} />
      <Tabs.Screen
        name="cart"
        options={{
          title: "Cart",
          tabBarIcon: ({ color }) => <Icon name="cart" size={24} color={color} />,
          tabBarBadge: inCart > 0 ? inCart : undefined,
          tabBarBadgeStyle: { backgroundColor: p.gold, color: "#1F1300", fontWeight: "700" },
          tabBarAccessibilityLabel: inCart > 0 ? `Cart, ${inCart} ${inCart === 1 ? "item" : "items"}` : "Cart",
        }}
      />
      <Tabs.Screen name="orders" options={{ title: "Orders", tabBarIcon: ({ color }) => <Icon name="receipt" size={24} color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: "Account", headerShown: false, tabBarIcon: ({ color }) => <Icon name="person" size={24} color={color} /> }} />
    </Tabs>
  );
}
