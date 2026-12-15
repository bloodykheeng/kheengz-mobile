import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { market } from "@/market/api";
import { OfflineLine } from "@/market/ui";

/** Kheengz's top categories with how many products each holds; each opens its products and the categories inside it. */
export default function Categories() {
  const p = usePalette();
  const list = useQuery({ queryKey: ["market", "categories"], queryFn: market.categories });
  const rows = list.data?.data.data ?? [];

  return (
    <FlatList
      data={rows}
      keyExtractor={(c) => c.slug}
      contentContainerStyle={{ padding: 12, gap: 8 }}
      refreshing={list.isRefetching}
      onRefresh={() => void list.refetch()}
      ListHeaderComponent={<OfflineLine offline={!!list.data?.offline} />}
      ListEmptyComponent={
        list.isPending ? (
          <View style={{ gap: 8 }}>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={56} radius={14} />)}</View>
        ) : (
          <Text style={{ color: p.muted, textAlign: "center", marginTop: 24 }}>{list.isError ? (list.error instanceof Error ? list.error.message : "Categories did not load.") : "No categories yet."}</Text>
        )
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => router.push({ pathname: "/category/[slug]", params: { slug: item.slug } })}
          accessibilityRole="button"
          accessibilityLabel={`${item.name}, ${item.products_count} products`}
          style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}
        >
          <Text style={{ color: p.text, fontWeight: "700", fontSize: 16, flex: 1 }}>{item.name}</Text>
          <Text style={{ color: p.muted }}>{item.products_count}</Text>
          <Icon name="chevronRight" size={20} color={p.muted} />
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14 },
});
