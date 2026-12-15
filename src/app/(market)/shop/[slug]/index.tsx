import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { mediaUrl } from "@/lib/api";
import { Icon } from "@/components/ui/Icon";
import { market } from "@/market/api";
import { OfflineLine, ProductGrid } from "@/market/ui";

/**
 * A shop in its own look (D19, D46): its colour, banner, logo and line, where it is, its top sections (each opens the
 * ones inside it, D53), and its products, more as the list scrolls.
 */
export default function Shop() {
  const p = usePalette();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const shop = useQuery({ queryKey: ["market", "shop", slug], queryFn: () => market.shop(slug) });
  const products = useInfiniteQuery({
    queryKey: ["market", "shop-products", slug],
    queryFn: ({ pageParam }) => market.shopProducts(slug, { page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.data.meta.current_page < last.data.meta.last_page ? last.data.meta.current_page + 1 : undefined),
  });
  const s = shop.data?.data.data;
  const pages = products.data?.pages ?? [];
  const where = s?.locations.find((l) => l.is_default) ?? s?.locations[0];
  const color = s?.look.primary ?? p.brand;

  const header = (
    <View style={{ gap: 12, marginBottom: 4 }}>
      <OfflineLine offline={!!shop.data?.offline} />
      <View style={[styles.hero, { backgroundColor: color }]}>
        {s?.look.banner_url && <Image source={{ uri: mediaUrl(s.look.banner_url) }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} contentFit="cover" />}
        <View style={styles.heroRow}>
          <View style={styles.logo}>
            {s?.look.logo_url ? (
              <Image source={{ uri: mediaUrl(s.look.logo_url) }} style={StyleSheet.absoluteFill} contentFit="contain" />
            ) : (
              <Text style={{ color, fontWeight: "800", fontSize: 22 }}>{(s?.name ?? "?").slice(0, 1).toUpperCase()}</Text>
            )}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: "#fff", fontSize: 20, fontWeight: "800" }}>{s?.name ?? " "}</Text>
            {s?.look.tagline ? <Text style={{ color: "rgba(255,255,255,0.9)" }}>{s.look.tagline}</Text> : null}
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
      {(s?.sections ?? []).some((x) => !x.parent_slug) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(s?.sections ?? []).filter((x) => !x.parent_slug).map((x) => (
            <Pressable key={x.slug} onPress={() => router.push({ pathname: "/shop/[slug]/section/[section]", params: { slug, section: x.slug } })} accessibilityRole="button"
              style={[styles.chip, { backgroundColor: p.card, borderColor: color }]}>
              <Text style={{ color: p.text, fontWeight: "700" }}>{x.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: s?.name ?? "Shop", headerTintColor: color }} />
      <ProductGrid
        products={pages.flatMap((pg) => pg.data.data)}
        meta={pages.at(-1)?.data.meta}
        onMore={() => void products.fetchNextPage()}
        loading={products.isPending}
        header={header}
        showShop={false}
        refreshing={shop.isRefetching || products.isRefetching}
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
