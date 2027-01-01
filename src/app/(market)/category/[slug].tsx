import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { market } from "@/market/api";
import { ListControls, NONE, type Chosen } from "@/market/ListControls";
import type { Sort } from "@/market/types";
import { OfflineLine, ProductGrid } from "@/market/ui";

/**
 * A category's products from every shop, with the categories inside it as chips and the one above to go back up, as on
 * the website, sorted and filtered as there; more as the list scrolls.
 */
export default function Category() {
  const p = usePalette();
  // `name`: what the chip tapped already said, for the title before the page is read.
  const { slug, name } = useLocalSearchParams<{ slug: string; name?: string }>();
  const [sort, setSort] = useState<Sort>("newest");
  const [chosen, setChosen] = useState<Chosen>(NONE);
  // The last products stay on screen while the next order or filter is asked for.
  const page = useInfiniteQuery({ ...market.category(slug, sort, chosen), placeholderData: keepPreviousData });
  const pages = page.data?.pages ?? [];
  const category = pages[0]?.data.category;
  const go = (to: string, toName: string) => router.push({ pathname: "/category/[slug]", params: { slug: to, name: toName } });

  const header = (
    <View style={{ gap: 10, marginBottom: 4 }}>
      <OfflineLine offline={pages.some((pg) => pg.offline)} />
      {category?.parent && (
        <Pressable onPress={() => category.parent && go(category.parent.slug, category.parent.name)} accessibilityRole="button" hitSlop={6}>
          <Text style={{ color: p.brandText, fontWeight: "700" }}>{`‹ ${category.parent.name}`}</Text>
        </Pressable>
      )}
      {category && category.children.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {category.children.map((c) => (
            <Pressable key={c.slug} onPress={() => go(c.slug, c.name)} accessibilityRole="button" style={[styles.chip, { backgroundColor: p.card, borderColor: p.border }]}>
              <Text style={{ color: p.text, fontWeight: "700" }}>{c.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {pages[0] && <ListControls sort={sort} onSort={setSort} facets={pages[0].data.facets} chosen={chosen} onChosen={setChosen} />}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: category?.name ?? name ?? "Category" }} />
      <ProductGrid
        products={pages.flatMap((pg) => pg.data.data)}
        meta={pages.at(-1)?.data.meta}
        onMore={() => void page.fetchNextPage()}
        loading={page.isPending}
        header={header}
        refreshing={page.isRefetching && !page.isFetchingNextPage}
        onRefresh={() => void page.refetch()}
        empty={page.isError ? (page.error instanceof Error ? page.error.message : "This category did not load.") : Object.keys(chosen).length ? "No product has all of these. Take a filter off." : "No products here yet."}
      />
    </>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 40, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, justifyContent: "center" },
});
