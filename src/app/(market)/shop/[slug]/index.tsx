import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { mediaUrl } from "@/lib/api";
import { Icon } from "@/components/ui/Icon";
import { market } from "@/market/api";
import { glimpse } from "@/market/store";
import { ListControls } from "@/market/ListControls";
import type { ShopCard, Sort } from "@/market/types";
import { StarsLine } from "@/market/Stars";
import { OfflineLine, ProductGrid } from "@/market/ui";

/**
 * A shop in its own look (D19, D46): its colour, banner, logo and line, where it is, its top sections (each opens the
 * ones inside it, D53), and its products, more as the list scrolls.
 */
export default function Shop() {
  const p = usePalette();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  // Kept copies open at once (market/api.ts); a shop never opened here draws its name, colour and logo from the tile
  // that was tapped, so the first frame is never an empty "?" (setGlimpse in market/ui.tsx).
  const shop = useQuery(market.shop(slug));
  const [sort, setSort] = useState<Sort>("newest");
  const products = useInfiniteQuery({ ...market.shopProducts(slug, { sort }), placeholderData: keepPreviousData });
  const s = shop.data?.data.data;
  const card: ShopCard | null = s ?? glimpse<ShopCard>(`shop:${slug}`);
  const pages = products.data?.pages ?? [];
  const where = s?.locations.find((l) => l.is_default) ?? s?.locations[0];
  const color = card?.look.primary ?? p.brand;
  const dark = useColorScheme() === "dark";

  const header = (
    <View style={{ gap: 12, marginBottom: 4 }}>
      <OfflineLine offline={!!shop.data?.offline} />
      <View style={[styles.hero, { backgroundColor: color }]}>
        {card?.look.banner_url && <Image source={{ uri: mediaUrl(card.look.banner_url) }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} contentFit="cover" />}
        <View style={styles.heroRow}>
          <View style={styles.logo}>
            {card?.look.logo_url ? (
              <Image source={{ uri: mediaUrl(card.look.logo_url) }} style={StyleSheet.absoluteFill} contentFit="contain" />
            ) : (
              <Text style={{ color, fontWeight: "800", fontSize: 22 }}>{(card?.name ?? " ").slice(0, 1).toUpperCase()}</Text>
            )}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: "#fff", fontSize: 20, fontWeight: "800" }}>{card?.name ?? " "}</Text>
            {card?.look.tagline ? <Text style={{ color: "rgba(255,255,255,0.9)" }}>{card.look.tagline}</Text> : null}
          </View>
        </View>
      </View>
      {where && (
        <View style={styles.line}>
          <Icon name="location" size={16} color={p.muted} />
          <Text style={{ color: p.muted, flex: 1 }}>{[where.name, where.address, where.area, where.opening_hours].filter(Boolean).join(" · ")}</Text>
        </View>
      )}
      {s?.description ? <Text style={{ color: p.text }}>{s.description}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {([["chat", "Chat"], ["reviews", "Reviews"], ["comments", "Comments"]] as const).map(([page, label]) => (
          <Pressable key={page} onPress={() => (page === "chat" ? router.push({ pathname: "/chat", params: { shop: slug, name: card?.name ?? "" } }) : router.push({ pathname: page === "reviews" ? "/shop/[slug]/reviews" : "/shop/[slug]/comments", params: { slug } }))} accessibilityRole="button" accessibilityLabel={page === "chat" ? `Chat with ${card?.name ?? "this shop"}` : `${label} of ${card?.name ?? "this shop"}`}
            style={({ pressed }) => [styles.chip, { flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 10, backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}>
            <Text style={{ color: p.text, fontWeight: "700" }}>{label}</Text>
            {page === "reviews" && <StarsLine rating={s?.rating} count={s?.reviews_count} />}
          </Pressable>
        ))}
      </View>
      {(s?.sections ?? []).some((x) => !x.parent_slug) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(s?.sections ?? []).filter((x) => !x.parent_slug).map((x) => (
            <Pressable key={x.slug} onPress={() => router.push({ pathname: "/shop/[slug]/section/[section]", params: { slug, section: x.slug, name: x.name } })} accessibilityRole="button"
              style={[styles.chip, { backgroundColor: p.card, borderColor: color }]}>
              <Text style={{ color: p.text, fontWeight: "700" }}>{x.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {pages[0] && <ListControls sort={sort} onSort={setSort} />}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{
          title: card?.name ?? "Shop",
          headerTintColor: dark ? p.brandText : color, // a shop's own colour is chosen for white
          headerRight: () => (
            <Pressable onPress={() => router.push({ pathname: "/search", params: { shop: slug, name: card?.name ?? "" } })} accessibilityRole="button" accessibilityLabel={`Search ${card?.name ?? "this shop"}`} hitSlop={10}>
              <Icon name="search" size={22} color={p.text} />
            </Pressable>
          ),
        }} />
      <ProductGrid
        products={pages.flatMap((pg) => pg.data.data)}
        meta={pages.at(-1)?.data.meta}
        onMore={() => void products.fetchNextPage()}
        loading={products.isPending}
        header={header}
        showShop={false}
        refreshing={shop.isRefetching || (products.isRefetching && !products.isFetchingNextPage)}
        onRefresh={() => {
          void shop.refetch();
          void products.refetch();
        }}
        empty={shop.isError ? (shop.error instanceof Error ? shop.error.message : "This shop did not load.") : "No products on sale yet."}
      />
    </>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 16, padding: 16, overflow: "hidden" },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 56, height: 56, borderRadius: 12, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  chip: { minHeight: 40, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 14, justifyContent: "center" },
});
