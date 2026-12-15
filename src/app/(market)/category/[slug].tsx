import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { market } from "@/market/api";
import { OfflineLine, ProductGrid } from "@/market/ui";

/**
 * A category's products from every shop, with the categories inside it as chips and the one above to go back up, as on
 * the website; more as the list scrolls.
 */
export default function Category() {
  const p = usePalette();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const page = useInfiniteQuery({
    queryKey: ["market", "category", slug],
    queryFn: ({ pageParam }) => market.category(slug, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.data.meta.current_page < last.data.meta.last_page ? last.data.meta.current_page + 1 : undefined),
  });
  const pages = page.data?.pages ?? [];
  const category = pages[0]?.data.category;
  const go = (to: string) => router.push({ pathname: "/category/[slug]", params: { slug: to } });

  const header = (
    <View style={{ gap: 10, marginBottom: 4 }}>
      <OfflineLine offline={pages.some((pg) => pg.offline)} />
      {category?.parent && (
        <Pressable onPress={() => go(category.parent!.slug)} accessibilityRole="button" hitSlop={6}>
          <Text style={{ color: p.brandText, fontWeight: "700" }}>{`‹ ${category.parent.name}`}</Text>
        </Pressable>
      )}
      {category && category.children.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {category.children.map((c) => (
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
      <Stack.Screen options={{ title: category?.name ?? "Category" }} />
      <ProductGrid
        products={pages.flatMap((pg) => pg.data.data)}
        meta={pages.at(-1)?.data.meta}
        onMore={() => void page.fetchNextPage()}
        loading={page.isPending}
        header={header}
        refreshing={page.isRefetching}
        onRefresh={() => void page.refetch()}
        empty={page.isError ? (page.error instanceof Error ? page.error.message : "This category did not load.") : "No products here yet."}
      />
    </>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 40, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, justifyContent: "center" },
});
