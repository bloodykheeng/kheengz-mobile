import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { market } from "@/market/api";
import { ListControls } from "@/market/ListControls";
import type { Sort } from "@/market/types";
import { OfflineLine, ProductGrid } from "@/market/ui";

/**
 * One of a shop's sections (D53), as the website's: the way back up (the sections above it), "All" and the sections
 * inside it as chips, and its products with those of the sections inside it.
 */
export default function Section() {
  const p = usePalette();
  // `name`: what the chip tapped already said, for the title before the page is read.
  const { slug, section, name } = useLocalSearchParams<{ slug: string; section: string; name?: string }>();
  const [sort, setSort] = useState<Sort>("newest");
  const page = useInfiniteQuery({ ...market.shopProducts(slug, { section, sort }), placeholderData: keepPreviousData });
  const pages = page.data?.pages ?? [];
  const info = pages[0]?.data.section;
  const go = (to: string, toName: string) => router.push({ pathname: "/shop/[slug]/section/[section]", params: { slug, section: to, name: toName } });

  const header = (
    <View style={{ gap: 10, marginBottom: 4 }}>
      <OfflineLine offline={pages.some((pg) => pg.offline)} />
      {info && info.trail.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {info.trail.map((t) => (
            <Pressable key={t.slug} onPress={() => go(t.slug, t.name)} accessibilityRole="button" hitSlop={6}>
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
            <Pressable key={c.slug} onPress={() => go(c.slug, c.name)} accessibilityRole="button" style={[styles.chip, { backgroundColor: p.card, borderColor: p.border }]}>
              <Text style={{ color: p.text, fontWeight: "700" }}>{c.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {pages[0] && <ListControls sort={sort} onSort={setSort} />}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: info?.name ?? name ?? "Section" }} />
      <ProductGrid
        products={pages.flatMap((pg) => pg.data.data)}
        meta={pages.at(-1)?.data.meta}
        onMore={() => void page.fetchNextPage()}
        loading={page.isPending}
        header={header}
        showShop={false}
        refreshing={page.isRefetching && !page.isFetchingNextPage}
        onRefresh={() => void page.refetch()}
        empty={page.isError ? (page.error instanceof Error ? page.error.message : "This section did not load.") : "Nothing in this section yet."}
      />
    </>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 40, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, justifyContent: "center" },
});
