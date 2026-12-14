import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { api, ApiError } from "@/lib/api";
import { dateTime, timeAgo } from "@/lib/format";
import { openOrder, orderOf, type Notice as NoticeItem } from "@/lib/notifications";
import { useDialog } from "@/components/ui/Dialog";
import type { Page } from "@/lib/types";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { RowSkeleton } from "@/components/ui/Skeleton";

const KIND_ICON: Record<string, IconName> = { warning: "clock", danger: "alert", success: "check" };

/**
 * The bell's notices (`GET v1/notifications`), newest first, unread ones marked. Tapping one opens it to read (and
 * marks it read); going to what it is about is a button inside it ("Open the order"), never every tap
 * (bloodykheeng, 14 Dec 2026: "not always one wants to route; they may just want to view or read it"). "Mark all read"
 * clears the bell. Needs the network; offline it keeps what was last loaded and says so.
 */
export default function Notifications() {
  const p = usePalette();
  const dialog = useDialog();
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ["notifications", "list"],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api<Page<NoticeItem>>("GET", "notifications", { query: { page: pageParam, per_page: 20 } }),
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
  });
  const items = query.data?.pages.flatMap((page) => page.data) ?? [];
  const total = query.data?.pages[0]?.meta.total;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });

  const read = useMutation({
    mutationFn: (id: string) => api("POST", `notifications/${id}/read`),
    onSettled: refresh,
  });
  const readAll = useMutation({ mutationFn: () => api("POST", "notifications/read-all"), onSettled: refresh });
  const unread = items.some((n) => !n.read_at);

  const view = async (item: NoticeItem) => {
    if (!item.read_at) read.mutate(item.id);
    const order = orderOf(item);
    const message = `${item.body}\n\n${dateTime(item.created_at)}`;
    if (order) {
      if (await dialog.confirm({ title: item.title, message, confirmLabel: "Open the order", cancelLabel: "Close" })) openOrder(order);
    } else {
      await dialog.notice({ title: item.title, message, confirmLabel: "Close" });
    }
  };
  const offline = query.isError && query.error instanceof ApiError && query.error.offline;

  return (
    <View style={[styles.screen, { backgroundColor: p.background }]}>
      <Stack.Screen
        options={{
          headerRight: () =>
            unread ? (
              <Pressable onPress={() => readAll.mutate()} accessibilityRole="button" hitSlop={10}>
                <Text style={{ color: p.brandText, fontWeight: "700" }}>Mark all read</Text>
              </Pressable>
            ) : null,
        }}
      />
      {query.isPending ? (
        <View style={styles.list}>
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => void refresh()} tintColor={p.brand} colors={[p.brand]} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
          }}
          ListHeaderComponent={
            !query.isError ? (
              total ? <Text style={{ color: p.muted, fontSize: 13 }}>{`Showing ${items.length} of ${total}`}</Text> : undefined
            ) : query.isError ? (
              <Notice tone={offline ? "warning" : "danger"}>
                {offline ? "Notifications need the network. These are the last ones loaded." : query.error instanceof ApiError ? query.error.message : "The notifications could not be loaded."}
              </Notice>
            ) : undefined
          }
          ListFooterComponent={query.isFetchingNextPage ? <RowSkeleton /> : undefined}
          ListEmptyComponent={query.isError ? undefined : <Text style={[styles.empty, { color: p.muted }]}>{"Nothing yet. New orders and Kheengz's messages show here."}</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => void view(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.read_at ? "" : "Unread. "}${item.title}. ${item.body}`}
              style={({ pressed }) => [styles.row, { backgroundColor: item.read_at ? p.card : p.brandSoft, borderColor: item.read_at ? p.border : p.brand, opacity: pressed ? 0.85 : 1 }]}
            >
              <Icon name={KIND_ICON[item.kind] ?? "info"} size={20} color={item.kind === "danger" ? p.danger : item.kind === "warning" ? p.warningText : p.brandText} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: p.text, fontWeight: item.read_at ? "600" : "800", fontSize: 15 }}>{item.title}</Text>
                <Text style={{ color: p.muted, fontSize: 14, lineHeight: 19 }} numberOfLines={2}>{item.body}</Text>
                <Text style={{ color: p.muted, fontSize: 12 }}>{timeAgo(item.created_at)}</Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { padding: 12, gap: 10, paddingBottom: 24 },
  row: { borderWidth: 1, borderRadius: 14, padding: 14, flexDirection: "row", gap: 12 },
  empty: { textAlign: "center", fontSize: 15, marginTop: 32 },
});
