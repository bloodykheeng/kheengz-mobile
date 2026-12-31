import { Stack } from "expo-router";
import { usePalette } from "@/constants/brand";

/**
 * The marketplace (D46), for everyone, signed in or not: the tabs (Home, Categories, Cart, Orders, Account), and the
 * pages opened over them full screen with Back: a shop in its own look, a section, a category, a product, search,
 * checkout, an order, tracking.
 */
export default function MarketLayout() {
  const p = usePalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: p.card },
        headerTintColor: p.brandText,
        headerTitleStyle: { color: p.text },
        contentStyle: { backgroundColor: p.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="search" options={{ title: "Search" }} />
      <Stack.Screen name="category/[slug]" options={{ title: "Category" }} />
      <Stack.Screen name="shop/[slug]/index" options={{ title: "Shop" }} />
      <Stack.Screen name="shop/[slug]/section/[section]" options={{ title: "Section" }} />
      <Stack.Screen name="shop/[slug]/product/[product]" options={{ title: "Product" }} />
      <Stack.Screen name="shop/[slug]/reviews" options={{ title: "Reviews" }} />
      <Stack.Screen name="shop/[slug]/comments" options={{ title: "Comments" }} />
      <Stack.Screen name="rate" options={{ title: "Rate it" }} />
      <Stack.Screen name="details" options={{ title: "My details" }} />
      <Stack.Screen name="checkout" options={{ title: "Checkout" }} />
      <Stack.Screen name="order/[number]" options={{ title: "Order" }} />
      <Stack.Screen name="messages" options={{ title: "Messages" }} />
      <Stack.Screen name="chat" options={{ title: "Chat" }} />
      <Stack.Screen name="track" options={{ title: "Track an order" }} />
    </Stack>
  );
}
