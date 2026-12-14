import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { statusTone, usePalette } from "@/constants/brand";
import { api, ApiError } from "@/lib/api";
import { timeAgo, ugx } from "@/lib/format";
import { countFor, ORDER_VIEWS, type OrderViewKey } from "@/lib/orders";
import { rangeLabel } from "@/lib/period";
import type { Page, ShopOrder } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";

/** What a home figure opened (its `moved` cardWindow, docs/dashboard.md), said in words above the list. */
const MOVED_WORDS: Record<string, string> = { placed: "Orders placed", handed_over: "Handed over", stopped: "Cancelled or returned" };

type Params = { view?: OrderViewKey; q?: string; moved?: string; from?: string; to?: string };

/**
 * A shop's orders (`GET v1/shop-orders`, its shops only): one list, with a tab per step of the work, each counted
 * and explained in a sentence, and a search (order number, buyer, phone). The tab, the search and a home figure's
 * cardWindow are the screen's params, so Back from an order lands on the list as it was. Paged, loaded on as it scrolls,
 * pull to refresh.
 */
export default function Orders() {
  const p = usePalette();
  const params = useLocalSearchParams<Params>();
  const view = ORDER_VIEWS.find((v) => v.key === params.view) ?? ORDER_VIEWS[0];
  const cardWindow = params.moved && params.from && params.to ? { moved: params.moved, from: params.from, to: params.to } : null;
  const [typed, setTyped] = useState(params.q ?? "");

  // The search is sent once typing pauses, and kept in the params.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.q ?? "") !== typed.trim()) router.setParams({ q: typed.trim() || undefined });
    }, 400);
    return () => clearTimeout(t);
  }, [typed, params.q]);

  const query = useInfiniteQuery({
    queryKey: ["shop-orders", "list", view.key, params.q ?? "", cardWindow],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api<Page<ShopOrder>>("GET", "shop-orders", {
        query: {
          page: pageParam,
          per_page: 10,
          "filter[status]": view.statuses.length ? view.statuses.join(",") : undefined,
          "filter[search]": params.q,
          "filter[moved]": cardWindow?.moved,
          "filter[from]": cardWindow?.from,
          "filter[to]": cardWindow?.to,
          sort: view.key === "waiting" ? "created_at" : undefined,
        },
      }),
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    refetchInterval: 60_000,
  });
  const orders = query.data?.pages.flatMap((page) => page.data) ?? [];
  const statuses = query.data?.pages[0]?.statuses;
  const total = query.data?.pages[0]?.meta.total;
  const offlineWithData = query.isError && query.error instanceof ApiError && query.error.offline && orders.length > 0;

  return (
    <View style={[styles.screen, { backgroundColor: p.background }]}>
      <View style={[styles.top, { backgroundColor: p.card, borderColor: p.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {ORDER_VIEWS.map((v) => {
            const on = v.key === view.key;
            const n = countFor(v, statuses);
            return (
              <Pressable
                key={v.key}
                onPress={() => router.setParams({ view: v.key === "all" ? undefined : v.key })}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={n === undefined ? v.label : `${v.label}, ${n}`}
                style={[styles.tab, { backgroundColor: on ? p.brand : p.background, borderColor: on ? p.brand : p.border }]}
              >
                <Text style={[styles.tabText, { color: on ? p.onBrand : p.text }]}>{v.label}</Text>
                {n !== undefined && (
                  <Text style={[styles.count, { backgroundColor: on ? p.onBrand : v.key === "waiting" && n > 0 ? p.gold : p.border, color: on ? p.brand : v.key === "waiting" && n > 0 ? "#1F1300" : p.muted }]}>{n}</Text>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
        <Text style={[styles.explain, { color: p.muted }]}>{view.explain}</Text>
        <View style={[styles.search, { borderColor: p.border, backgroundColor: p.background }]}>
          <Icon name="search" size={18} color={p.muted} />
          <TextInput
            value={typed}
            onChangeText={setTyped}
            placeholder="Search order number, buyer or phone"
            placeholderTextColor={p.muted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search orders"
            style={[styles.searchInput, { color: p.text }]}
          />
          {typed.length > 0 && (
            <Pressable onPress={() => setTyped("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear the search">
              <Icon name="close" size={18} color={p.muted} />
            </Pressable>
          )}
        </View>
        {cardWindow && (
          <View style={styles.cardWindow}>
            <Text style={{ color: p.text, flex: 1 }}>
              {MOVED_WORDS[cardWindow.moved] ?? "Orders"} · {rangeLabel(cardWindow.from, cardWindow.to)}
            </Text>
            <Pressable onPress={() => router.setParams({ moved: undefined, from: undefined, to: undefined })} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: p.brandText, fontWeight: "700" }}>Every order</Text>
            </Pressable>
          </View>
        )}
      </View>

      {offlineWithData && (
        <View style={styles.banner}>
          <Notice tone="warning">Offline. These are the orders as last loaded; pull down to refresh when the network is back.</Notice>
        </View>
      )}

      {query.isPending ? (
        <ActivityIndicator style={styles.centre} color={p.brand} />
      ) : query.isError && !offlineWithData ? (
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
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => void query.refetch()} tintColor={p.brand} colors={[p.brand]} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
          }}
          ListHeaderComponent={total ? <Text style={{ color: p.muted, fontSize: 13 }}>{`Showing ${orders.length} of ${total}`}</Text> : undefined}
          ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color={p.brand} style={{ marginVertical: 16 }} /> : undefined}
          ListEmptyComponent={<Text style={[styles.empty, { color: p.muted }]}>{params.q ? `No orders match "${params.q}".` : view.key === "waiting" ? "Nothing to confirm. New orders show here." : "No orders here."}</Text>}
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
    <Pressable
      onPress={() => router.push({ pathname: "/orders/[id]", params: { id: order.id } })}
      accessibilityRole="button"
      accessibilityLabel={`Order ${order.reference}, ${order.status}, ${order.buyer.name}, ${ugx(order.total)}`}
      style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.8 : 1 }]}
    >
      <View style={styles.rowTop}>
        <Text style={[styles.reference, { color: p.text }]}>{order.reference}</Text>
        <Text style={[styles.tag, { backgroundColor: tone.bg, color: tone.fg }]}>{order.status}</Text>
      </View>
      <Text style={{ color: p.text, fontSize: 15 }}>
        {order.buyer.name}
        {order.shop ? ` · ${order.shop.name}` : ""}
      </Text>
      <View style={styles.rowTop}>
        <Text style={{ color: p.muted, fontSize: 13, flexShrink: 1 }}>
          {order.fulfilment === "Delivery" ? order.delivery?.area ?? "Delivery" : "Collects"} · {timeAgo(order.created_at)}
        </Text>
        <Text style={{ color: p.text, fontWeight: "700" }}>{ugx(order.total)}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { borderBottomWidth: 1, paddingVertical: 10, gap: 8 },
  tabs: { paddingHorizontal: 12, gap: 8 },
  tab: { minHeight: 40, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 8 },
  tabText: { fontWeight: "700", fontSize: 14 },
  count: { overflow: "hidden", minWidth: 22, textAlign: "center", paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, fontSize: 12, fontWeight: "800" },
  explain: { paddingHorizontal: 14, fontSize: 13, lineHeight: 18 },
  search: { marginHorizontal: 12, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  cardWindow: { marginHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 8 },
  banner: { paddingHorizontal: 12, paddingTop: 10 },
  list: { padding: 12, paddingBottom: 24, gap: 10 },
  row: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  reference: { fontWeight: "800", fontSize: 15, fontVariant: ["tabular-nums"] },
  tag: { overflow: "hidden", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, fontSize: 12, fontWeight: "700" },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  empty: { textAlign: "center", fontSize: 15, marginTop: 32 },
  retry: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
});
