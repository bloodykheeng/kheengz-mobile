import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { feedback } from "@/market/feedback";
import { ReviewCard } from "@/market/Post";
import { Stars } from "@/market/Stars";
import { setGlimpse } from "@/market/store";
import { REVIEW_SORTS, type ReviewSort } from "@/market/types";
import { OfflineLine } from "@/market/ui";

/**
 * Every review of a product, or of the whole shop (D57): the average, how many of each star (a tap shows only those),
 * then the reviews, more as the list scrolls. Opens with what was read last time.
 */
export default function Reviews() {
  const p = usePalette();
  const { slug, product } = useLocalSearchParams<{ slug: string; product?: string }>();
  const [sort, setSort] = useState<ReviewSort>("newest");
  const [rating, setRating] = useState<number | null>(null);
  const [withMedia, setWithMedia] = useState(false);
  const query = useInfiniteQuery({ ...feedback.reviews(slug, product, { sort, rating, with_media: withMedia }), placeholderData: (previous) => previous });
  const pages = query.data?.pages ?? [];
  const summary = pages[0]?.data.summary;
  const meta = pages.at(-1)?.data.meta;
  const reviews = pages.flatMap((pg) => pg.data.data);
  const chip = (label: string, on: boolean, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, { backgroundColor: on ? p.brand : p.card, borderColor: on ? p.brand : p.border }]}>
      <Text style={{ color: on ? p.onBrand : p.text, fontWeight: "700", fontSize: 13 }}>{label}</Text>
    </Pressable>
  );

  return (
    <>
      <Stack.Screen options={{ title: summary ? `Reviews (${summary.count})` : "Reviews" }} />
      <FlatList
        data={reviews}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 12, gap: 10 }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <OfflineLine offline={!!pages[0]?.offline} />
            {summary && summary.count > 0 && (
              <>
                <View style={[styles.summary, { backgroundColor: p.card, borderColor: p.border }]}>
                  <View style={{ alignItems: "center", gap: 4 }}>
                    <Text style={{ color: p.text, fontSize: 34, fontWeight: "800" }}>{summary.average?.toFixed(1)}</Text>
                    <Stars value={summary.average ?? 0} size={16} />
                  </View>
                  <View style={{ flex: 1 }}>
                    {[5, 4, 3, 2, 1].map((n) => {
                      const count = summary.stars[n] ?? 0;
                      const on = rating === n;
                      return (
                        <Pressable key={n} disabled={count === 0} onPress={() => setRating(on ? null : n)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${n} stars: ${count}. ${on ? "Show every review" : "Show only these"}`} style={styles.bar}>
                          <Text style={{ color: on ? p.brandText : p.muted, width: 14, fontWeight: on ? "800" : "400" }}>{n}</Text>
                          <View style={[styles.track, { backgroundColor: p.border }]}><View style={{ height: 8, borderRadius: 4, backgroundColor: "#D99A1C", width: `${(count / summary.count) * 100}%` }} /></View>
                          <Text style={{ color: p.muted, width: 28, textAlign: "right" }}>{count}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
                <View style={styles.chips}>
                  {REVIEW_SORTS.map((s) => chip(s.label, sort === s.value, () => setSort(s.value)))}
                  {chip("With photos", withMedia, () => setWithMedia((w) => !w))}
                  {rating !== null && chip(`${rating} stars ×`, true, () => setRating(null))}
                </View>
              </>
            )}
          </View>
        }
        renderItem={({ item }) => <ReviewCard review={item} showProduct={!product} onReply={() => {
          setGlimpse(`said:${item.id}`, item);
          router.push({ pathname: "/shop/[slug]/comments", params: { slug, ...(product ? { product } : {}), review: item.id } });
        }} />}
        ListEmptyComponent={
          query.isPending ? <CardSkeleton /> : query.isError ? (
            <Text style={{ color: p.danger, textAlign: "center" }}>{query.error instanceof Error ? query.error.message : "The reviews did not load."}</Text>
          ) : (
            <Text style={{ color: p.muted, textAlign: "center", marginTop: 24 }}>{summary?.count ? "No reviews match." : "No reviews yet. Buyers rate what they bought from their order, once it is in their hands."}</Text>
          )
        }
        ListFooterComponent={meta && reviews.length > 0 ? <Text style={{ color: p.muted, textAlign: "center", fontSize: 13, paddingVertical: 8 }}>{`Showing ${reviews.length} of ${meta.total}`}</Text> : undefined}
        onEndReachedThreshold={0.5}
        onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={() => void query.refetch()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", alignItems: "center", gap: 18, borderWidth: 1, borderRadius: 14, padding: 14 },
  bar: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: "hidden" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 38, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, justifyContent: "center" },
});
