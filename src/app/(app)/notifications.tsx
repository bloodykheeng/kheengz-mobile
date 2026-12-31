import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { dateTime, timeAgo } from "@/lib/format";
import { keptPagesQuery } from "@/lib/kept";
import { chatOf, LIST_KEY, markRead, noticesPage, openOrder, orderOf, type Notice as NoticeItem } from "@/lib/notifications";
import { useDialog } from "@/components/ui/Dialog";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { RowSkeleton } from "@/components/ui/Skeleton";

const KIND_ICON: Record<string, IconName> = { warning: "clock", danger: "alert", success: "check" };

/**
 * The bell's notices (`GET v1/notifications`), newest first, unread ones marked. Tapping one opens it to read (and
 * marks it read); going to what it is about is a button inside it ("Open the order"), never every tap
 * (bloodykheeng, 14 Dec 2026: "not always one wants to route; they may just want to view or read it"). "Mark all read"
 * clears the bell. Opens with the last page kept on the phone; offline it says so, and a notice read offline stays
 * read and is told to Kheengz when the network is back.
 */
export default function Notifications() {
  const p = usePalette();
  const dialog = useDialog();
  const queryClient = useQueryClient();
  // The last page kept on the phone opens at once; Kheengz is asked behind it (src/lib/kept.ts).
  const query = useInfiniteQuery({
    ...keptPagesQuery(LIST_KEY, noticesPage),
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
  });
  const items = query.data?.pages.flatMap((page) => page.data) ?? [];
  const total = query.data?.pages[0]?.meta.total;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const unread = items.some((n) => !n.read_at);

  const view = async (item: NoticeItem) => {
    // Shown read at once; sent now, or when the network is back (lib/notifications.ts).
    if (!item.read_at) void markRead(queryClient, item.id);
    const order = orderOf(item);
    const chat = chatOf(item);
    const message = `${item.body}\n\n${dateTime(item.created_at)}`;
    if (order) {
      if (await dialog.confirm({ title: item.title, message, confirmLabel: "Open the order", cancelLabel: "Close" })) openOrder(order);
    } else if (chat) {
      if (await dialog.confirm({ title: item.title, message, confirmLabel: "Open the chat", cancelLabel: "Close" })) router.push({ pathname: "/inbox-chat", params: { id: chat } });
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
              <Pressable onPress={() => void markRead(queryClient, null)} accessibilityRole="button" hitSlop={10}>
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
