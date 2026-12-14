import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Link, Stack } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useSession } from "@/ctx";
import { statusTone, usePalette } from "@/constants/brand";
import { api, ApiError } from "@/lib/api";
import { timeAgo, ugx } from "@/lib/format";
import type { Page, ShopOrder } from "@/lib/types";

/** The lists a shop works from: everything by default, Waiting and Open a tap away (the web's Orders list). */
const VIEWS = [
  { key: "all", label: "All" },
  { key: "waiting", label: "Waiting" },
  { key: "open", label: "Open" },
] as const;
type View_ = (typeof VIEWS)[number]["key"];

/**
 * A shop's orders (`GET v1/shop-orders`): the API answers with the shops this person runs, or every shop for
 * Kheengz. Paged five at a time and loaded on as the list scrolls; pull to refresh. Waiting is oldest first, since
 * each must be confirmed within 24 hours or it is cancelled.
 */
export default function Orders() {
  const p = usePalette();
  const { user, signOut } = useSession();
  const [view, setView] = useState<View_>("all");

  const query = useInfiniteQuery({
    queryKey: ["shop-orders", view],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api<Page<ShopOrder>>("GET", "shop-orders", {
      query: {
        page: pageParam,
        per_page: 10,
        "filter[status]": view === "waiting" ? "Placed" : undefined,
        "filter[open]": view === "open" ? 1 : undefined,
        sort: view === "waiting" ? "created_at" : undefined,
      },
    }),
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    refetchInterval: 60_000,
  });
  const orders = query.data?.pages.flatMap((page) => page.data) ?? [];
  const waiting = query.data?.pages[0]?.waiting ?? 0;

  return (
    <View style={[styles.screen, { backgroundColor: p.background }]}>
      <Stack.Screen options={{
        title: "Orders",
        headerRight: () => (
          <Pressable onPress={() => void signOut()} accessibilityRole="button" accessibilityLabel="Sign out" hitSlop={12}>
            <Text style={{ color: p.brandText, fontWeight: "600" }}>Sign out</Text>
          </Pressable>
        ),
      }} />

      <View style={[styles.tabs, { backgroundColor: p.card, borderColor: p.border }]} accessibilityRole="tablist">
        {VIEWS.map((v) => {
          const on = v.key === view;
          return (
            <Pressable key={v.key} onPress={() => setView(v.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              style={[styles.tab, on && { backgroundColor: p.brand }]}>
              <Text style={[styles.tabText, { color: on ? p.onBrand : p.text }]}>
                {v.key === "waiting" && waiting > 0 ? `${v.label} (${waiting})` : v.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {query.isPending ? (
        <ActivityIndicator style={styles.centre} color={p.brand} />
      ) : query.isError ? (
        <View style={styles.centre}>
          <Text style={[styles.empty, { color: p.danger }]}>{query.error instanceof ApiError ? query.error.message : "The orders could not be loaded."}</Text>
          <Pressable onPress={() => void query.refetch()} accessibilityRole="button" style={[styles.retry, { borderColor: p.border }]}>
            <Text style={{ color: p.brandText, fontWeight: "700" }}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => void query.refetch()} tintColor={p.brand} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
          ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color={p.brand} style={{ marginVertical: 16 }} /> : undefined}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: p.muted }]}>
              {view === "waiting" ? "Nothing waiting. New orders show here." : `No orders yet${user ? `, ${user.name.split(" ")[0]}` : ""}.`}
            </Text>
          }
          renderItem={({ item }) => <OrderRow order={item} />}
        />
      )}
    </View>
  );
}

function OrderRow({ order }: { order: ShopOrder }) {
  const p = usePalette();
  const tone = statusTone(order.status, p);
  return (
    <Link href={{ pathname: "/orders/[id]", params: { id: order.id } }} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={`Order ${order.reference}, ${order.status}, ${ugx(order.total)}`}
        style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.8 : 1 }]}>
        <View style={styles.rowTop}>
          <Text style={[styles.reference, { color: p.text }]}>{order.reference}</Text>
          <Text style={[styles.tag, { backgroundColor: tone.bg, color: tone.fg }]}>{order.status}</Text>
        </View>
        <Text style={{ color: p.text, fontSize: 15 }}>{order.buyer.name}{order.shop ? ` · ${order.shop.name}` : ""}</Text>
        <View style={styles.rowTop}>
          <Text style={{ color: p.muted, fontSize: 13 }}>{order.fulfilment === "Delivery" ? order.delivery?.area ?? "Delivery" : "Collects"} · {timeAgo(order.created_at)}</Text>
          <Text style={{ color: p.text, fontWeight: "700" }}>{ugx(order.total)}</Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  tabs: { flexDirection: "row", margin: 12, padding: 4, borderRadius: 12, borderWidth: 1, gap: 4 },
  tab: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  tabText: { fontWeight: "600", fontSize: 14 },
  list: { paddingHorizontal: 12, paddingBottom: 24, gap: 10 },
  row: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  reference: { fontWeight: "800", fontSize: 15, fontVariant: ["tabular-nums"] },
  tag: { overflow: "hidden", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, fontSize: 12, fontWeight: "700" },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  empty: { textAlign: "center", fontSize: 15, marginTop: 32 },
  retry: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
});
