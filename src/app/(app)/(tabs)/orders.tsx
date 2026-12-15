import { useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { statusTone, usePalette } from "@/constants/brand";
import { api, ApiError } from "@/lib/api";
import { timeAgo, ugx } from "@/lib/format";
import { countFor, ORDER_VIEWS, useOrderCounts, type OrderViewKey } from "@/lib/orders";
import { rangeLabel } from "@/lib/period";
import type { Page, ShopOrder } from "@/lib/types";
import { listOrders, outboxFor, shopNames } from "@/db/local";
import { syncNow } from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { SyncLine } from "@/sync/SyncLine";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { RowSkeleton } from "@/components/ui/Skeleton";

/** What a home figure opened (its `moved` window, docs/dashboard.md), said in words above the list. */
const MOVED_WORDS: Record<string, string> = { placed: "Orders placed", handed_over: "Handed over", stopped: "Cancelled or returned" };

/** Rows shown at first, and added each time the list reaches its end. */
const STEP = 20;

type Params = { view?: OrderViewKey; q?: string; moved?: string; from?: string; to?: string };

/**
 * A shop's orders, read from the phone's own copy (D45: offline first), so the list, its tabs and counts, and the
 * search work with no network; the sync line on top says where the phone stands, and pulling down syncs now. A home
 * figure's orders (what moved between two days) is a report question for Kheengz, asked online. The tab, the search
 * and the figure's window are the screen's params, so Back from an order lands on the list as it was.
 */
export default function Orders() {
  const p = usePalette();
  const params = useLocalSearchParams<Params>();
  const view = ORDER_VIEWS.find((v) => v.key === params.view) ?? ORDER_VIEWS[0];
  const cardWindow = params.moved && params.from && params.to ? { moved: params.moved, from: params.from, to: params.to } : null;
  const [typed, setTyped] = useState(params.q ?? "");
  const counts = useOrderCounts();
  const manyShops = useLocalRead("shop-names", shopNames).length > 1;

  // The search is applied once typing pauses, and kept in the params.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.q ?? "") !== typed.trim()) router.setParams({ q: typed.trim() || undefined });
    }, 300);
    return () => clearTimeout(t);
  }, [typed, params.q]);

  // How many rows this list shows; a new tab or search starts again at the first rows.
  const listKey = `${view.key}|${params.q ?? ""}`;
  const [shown, setShown] = useState({ key: listKey, n: STEP });
  const limit = shown.key === listKey ? shown.n : STEP;

  // Read again whenever the phone's copy changes.
  const local = useLocalRead(`orders|${listKey}|${limit}`, () => listOrders({ statuses: view.statuses, search: params.q, limit }));

  const windowQuery = useInfiniteQuery({
    queryKey: ["shop-orders", "window", cardWindow, params.q ?? ""],
    enabled: cardWindow !== null,
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api<Page<ShopOrder>>("GET", "shop-orders", {
        query: { page: pageParam, per_page: STEP, "filter[search]": params.q, "filter[moved]": cardWindow?.moved, "filter[from]": cardWindow?.from, "filter[to]": cardWindow?.to },
      }),
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
  });

  const orders = cardWindow ? (windowQuery.data?.pages.flatMap((page) => page.data) ?? []) : local.rows;
  const total = cardWindow ? windowQuery.data?.pages[0]?.meta.total : local.total;
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      if (cardWindow) await windowQuery.refetch();
      else await syncNow();
    } catch {
      // The sync line says it is offline; nothing more to say here.
    } finally {
      setRefreshing(false);
    }
  };
  const more = () => {
    if (cardWindow) {
      if (windowQuery.hasNextPage && !windowQuery.isFetchingNextPage) void windowQuery.fetchNextPage();
    } else if (local.rows.length < local.total) {
      setShown({ key: listKey, n: limit + STEP });
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: p.background }]}>
      <SyncLine />
      <View style={[styles.top, { backgroundColor: p.card, borderColor: p.border }]}>
        {!cardWindow && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
              {ORDER_VIEWS.map((v) => {
                const on = v.key === view.key;
                const n = countFor(v, counts);
                const urgent = v.key === "waiting" && (n ?? 0) > 0;
                return (
                  <Pressable
                    key={v.key}
                    onPress={() => router.setParams({ view: v.key === "all" ? undefined : v.key })}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${v.label}, ${n ?? 0}`}
                    style={[styles.tab, { backgroundColor: on ? p.brand : p.background, borderColor: on ? p.brand : p.border }]}
                  >
                    <Text style={[styles.tabText, { color: on ? p.onBrand : p.text }]}>{v.label}</Text>
                    <Text style={[styles.count, { backgroundColor: on ? p.onBrand : urgent ? p.gold : p.border, color: on ? p.brand : urgent ? "#1F1300" : p.muted }]}>{n ?? 0}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text style={[styles.explain, { color: p.muted }]}>{view.explain}</Text>
          </>
        )}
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
          <View style={styles.window}>
            <Text style={{ color: p.text, flex: 1 }}>
              {MOVED_WORDS[cardWindow.moved] ?? "Orders"} · {rangeLabel(cardWindow.from, cardWindow.to)}
            </Text>
            <Pressable onPress={() => router.setParams({ moved: undefined, from: undefined, to: undefined })} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: p.brandText, fontWeight: "700" }}>Every order</Text>
            </Pressable>
          </View>
        )}
      </View>

      {cardWindow && windowQuery.isPending ? (
        <View style={styles.list}>
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
        </View>
      ) : cardWindow && windowQuery.isError ? (
        <View style={styles.banner}>
          <Notice tone={windowQuery.error instanceof ApiError && windowQuery.error.offline ? "warning" : "danger"}>
            {windowQuery.error instanceof ApiError && windowQuery.error.offline
              ? "These orders come from Kheengz and need the network. Tap Every order to see the orders on this phone."
              : windowQuery.error instanceof ApiError
                ? windowQuery.error.message
                : "The orders could not be loaded."}
          </Notice>
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={p.brand} colors={[p.brand]} />}
          onEndReachedThreshold={0.4}
          onEndReached={more}
          ListHeaderComponent={total ? <Text style={{ color: p.muted, fontSize: 13 }}>{`Showing ${orders.length} of ${total}`}</Text> : undefined}
          ListFooterComponent={windowQuery.isFetchingNextPage ? <RowSkeleton /> : undefined}
          ListEmptyComponent={<Text style={[styles.empty, { color: p.muted }]}>{params.q ? `No orders match "${params.q}".` : view.key === "waiting" ? "Nothing to confirm. New orders show here." : "No orders here."}</Text>}
          renderItem={({ item }) => <OrderRow order={item} showShop={manyShops} />}
        />
      )}
    </View>
  );
}

/** showShop: only when the person runs several shops; with one, the bar above already names it. */
function OrderRow({ order, showShop }: { order: ShopOrder; showShop: boolean }) {
  const p = usePalette();
  const tone = statusTone(order.status, p);
  const steps = outboxFor(order.id);
  const waiting = steps.some((s) => s.state === "waiting");
  const refused = steps.some((s) => s.state === "refused");
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/orders/[id]", params: { id: order.id } })}
      accessibilityRole="button"
      accessibilityLabel={`Order ${order.reference}, ${order.status}${waiting ? ", waiting to send" : ""}${refused ? ", not accepted" : ""}, ${order.buyer.name}, ${ugx(order.total)}`}
      style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: refused ? p.danger : p.border, opacity: pressed ? 0.8 : 1 }]}
    >
      <View style={styles.rowTop}>
        <Text style={[styles.reference, { color: p.text }]}>{order.reference}</Text>
        <Text style={[styles.tag, { backgroundColor: tone.bg, color: tone.fg }]}>{order.status}</Text>
      </View>
      <Text style={{ color: p.text, fontSize: 15 }}>
        {order.buyer.name}
        {showShop && order.shop ? ` · ${order.shop.name}` : ""}
      </Text>
      <View style={styles.rowTop}>
        <Text style={{ color: p.muted, fontSize: 13, flexShrink: 1 }}>
          {order.fulfilment === "Delivery" ? order.delivery?.area ?? order.delivery?.street ?? "Delivery" : "Collects"} · {timeAgo(order.created_at)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {/* Waiting to send: a small clock, as a message in WhatsApp; nothing louder. */}
          {waiting && !refused && <Icon name="clock" size={14} color={p.muted} />}
          <Text style={{ color: p.text, fontWeight: "700" }}>{ugx(order.total)}</Text>
        </View>
      </View>
      {refused && (
        <View style={styles.rowTop}>
          <Icon name="alert" size={14} color={p.danger} />
          <Text style={{ color: p.danger, fontSize: 12, fontWeight: "700", flex: 1 }}>Not accepted by Kheengz: open to see why</Text>
        </View>
      )}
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
  window: { marginHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 8 },
  banner: { paddingHorizontal: 12, paddingTop: 10 },
  list: { padding: 12, paddingBottom: 24, gap: 10 },
  row: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  reference: { fontWeight: "800", fontSize: 15, fontVariant: ["tabular-nums"] },
  tag: { overflow: "hidden", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, fontSize: 12, fontWeight: "700" },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  empty: { textAlign: "center", fontSize: 15, marginTop: 32 },
});
