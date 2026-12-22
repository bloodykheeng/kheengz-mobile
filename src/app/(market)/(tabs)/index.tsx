import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { market } from "@/market/api";
import { Heading, OfflineLine, ProductGrid, ShopTile } from "@/market/ui";

/**
 * The marketplace's home (D46), as the website's: search, the top categories, what is new, and the shops. What was seen
 * opens offline too (the kept copy, said once).
 */
export default function MarketHome() {
  const p = usePalette();
  // The home kept from last time opens at once; Kheengz is asked behind it (market/api.ts pageQuery).
  const home = useQuery(market.home());
  const data = home.data?.data.data;

  const header = (
    <View style={{ gap: 14, marginBottom: 4 }}>
      <Pressable onPress={() => router.push("/search")} accessibilityRole="search" accessibilityLabel="Search products" style={[styles.search, { backgroundColor: p.card, borderColor: p.border }]}>
        <Icon name="search" size={20} color={p.muted} />
        <Text style={{ color: p.muted, fontSize: 15 }}>Search products</Text>
      </Pressable>
      <OfflineLine offline={!!home.data?.offline} />
      {home.isError && !data ? (
        <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
          <Text style={{ color: p.text, fontWeight: "700" }}>{home.error instanceof Error ? home.error.message : "The marketplace did not load."}</Text>
          <Pressable onPress={() => void home.refetch()} accessibilityRole="button"><Text style={{ color: p.brandText, fontWeight: "700", marginTop: 8 }}>Try again</Text></Pressable>
        </View>
      ) : null}

      <Heading action={{ label: "All", onPress: () => router.push("/(market)/(tabs)/categories") }}>Categories</Heading>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {home.isPending
          ? [0, 1, 2, 3].map((i) => <Skeleton key={i} width={110} height={40} radius={999} />)
          : (data?.categories ?? []).map((c) => (
              <Pressable key={c.slug} onPress={() => router.push({ pathname: "/category/[slug]", params: { slug: c.slug, name: c.name } })} accessibilityRole="button" style={[styles.chip, { backgroundColor: p.card, borderColor: p.border }]}>
                <Text style={{ color: p.text, fontWeight: "700" }}>{c.name}</Text>
              </Pressable>
            ))}
      </ScrollView>

      {(data?.shops ?? []).length > 0 && (
        <>
          <Heading>Shops</Heading>
          <View style={{ gap: 8 }}>
            {(data?.shops ?? []).slice(0, 6).map((s) => <ShopTile key={s.slug} shop={s} />)}
          </View>
        </>
      )}
      <Heading>New in</Heading>
    </View>
  );

  return (
    <ProductGrid
      products={data?.new_in ?? []}
      header={header}
      loading={home.isPending}
      empty="No products on sale yet."
      refreshing={home.isRefetching}
      onRefresh={() => void home.refetch()}
    />
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, borderWidth: 1, borderRadius: 999, paddingHorizontal: 16 },
  chip: { minHeight: 40, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, justifyContent: "center" },
  card: { borderWidth: 1, borderRadius: 14, padding: 14 },
});
