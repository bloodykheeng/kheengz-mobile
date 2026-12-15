import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { market } from "@/market/api";
import { OfflineLine, ProductGrid } from "@/market/ui";

/**
 * One of a shop's sections (D53), as the website's: the way back up (the sections above it), "All" and the sections
 * inside it as chips, and its products with those of the sections inside it.
 */
export default function Section() {
  const p = usePalette();
  const { slug, section } = useLocalSearchParams<{ slug: string; section: string }>();
  const page = useInfiniteQuery({
    queryKey: ["market", "shop-section", slug, section],
    queryFn: ({ pageParam }) => market.shopProducts(slug, { section, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.data.meta.current_page < last.data.meta.last_page ? last.data.meta.current_page + 1 : undefined),
  });
  const pages = page.data?.pages ?? [];
  const info = pages[0]?.data.section;
  const go = (to: string) => router.push({ pathname: "/shop/[slug]/section/[section]", params: { slug, section: to } });

  const header = (
    <View style={{ gap: 10, marginBottom: 4 }}>
      <OfflineLine offline={pages.some((pg) => pg.offline)} />
      {info && info.trail.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {info.trail.map((t) => (
            <Pressable key={t.slug} onPress={() => go(t.slug)} accessibilityRole="button" hitSlop={6}>
              <Text style={{ color: p.brandText, fontWeight: "700" }}>{`${t.name} ›`}</Text>
            </Pressable>
          ))}
          <Text style={{ color: p.text, fontWeight: "700" }}>{info.name}</Text>
        </View>
      )}
      {info && info.children.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <View style={[styles.chip, { backgroundColor: p.brand, borderColor: p.brand }]}><Text style={{ color: p.onBrand, fontWeight: "800" }}>All</Text></View>
          {info.children.map((c) => (
            <Pressable key={c.slug} onPress={() => go(c.slug)} accessibilityRole="button" style={[styles.chip, { backgroundColor: p.card, borderColor: p.border }]}>
              <Text style={{ color: p.text, fontWeight: "700" }}>{c.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: info?.name ?? "Section" }} />
      <ProductGrid
        products={pages.flatMap((pg) => pg.data.data)}
        meta={pages.at(-1)?.data.meta}
        onMore={() => void page.fetchNextPage()}
        loading={page.isPending}
        header={header}
        showShop={false}
        empty={page.isError ? (page.error instanceof Error ? page.error.message : "This section did not load.") : "Nothing in this section yet."}
      />
    </>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 40, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, justifyContent: "center" },
});
