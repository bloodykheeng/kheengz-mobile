import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { ChatRow } from "@/chat/ChatRow";
import { shopChats, type Box } from "@/chat/sources";
import { saleShops } from "@/db/local";

/** A shop's messages (D62): its buyers, and what it asked Kheengz. Opens with the last page the phone kept. */
export default function Inbox() {
  const p = usePalette();
  const [box, setBox] = useState<Box>("Buyers");
  const unread = useQuery({ ...shopChats.unread(), refetchInterval: 45_000 }).data;
  const list = useInfiniteQuery({
    ...shopChats.list(box),
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    refetchInterval: 15_000,
  });
  const rows = list.data?.pages.flatMap((pg) => pg.data) ?? [];
  const [asking, setAsking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const shops = saleShops();

  const ask = async (shopId: string) => {
    setAsking(shopId);
    setProblem(null);
    try {
      const chat = await shopChats.support(shopId);
      router.push({ pathname: "/inbox-chat", params: { id: chat.id, name: "Kheengz" } });
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : "The chat did not open. Try again.");
    } finally {
      setAsking(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.background }}>
      <View style={[styles.boxes, { backgroundColor: p.card, borderBottomColor: p.border }]} accessibilityRole="tablist">
        {(["Buyers", "Kheengz"] as const).map((b) => (
          <Pressable key={b} onPress={() => setBox(b)} accessibilityRole="tab" accessibilityState={{ selected: b === box }} style={[styles.box, { borderBottomColor: b === box ? p.brandText : "transparent" }]}>
            <Text style={{ color: b === box ? p.brandText : p.muted, fontWeight: "700" }}>{`${b}${unread?.[b] ? ` (${unread[b]})` : ""}`}</Text>
          </Pressable>
        ))}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => <ChatRow conversation={item} onPress={() => router.push({ pathname: "/inbox-chat", params: { id: item.id, name: item.with.name ?? "" } })} />}
        refreshing={false}
        onRefresh={() => void list.refetch()}
        onEndReachedThreshold={0.5}
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && void list.fetchNextPage()}
        ListHeaderComponent={list.isError && rows.length > 0 ? <View style={{ padding: 12 }}><Notice tone="warning">These are the last ones loaded.</Notice></View> : undefined}
        ListEmptyComponent={
          <View style={{ padding: 16 }}>
            {list.isPending ? <RowSkeleton /> : <Text style={{ color: list.isError ? p.danger : p.muted, textAlign: "center" }}>{list.isError ? (list.error instanceof Error ? list.error.message : "The messages did not load.") : box === "Buyers" ? "No messages yet. Buyers write to you from your products and their orders." : "Ask Kheengz anything about your shop, your orders or your money."}</Text>}
          </View>
        }
        ListFooterComponent={
          box === "Kheengz" ? (
            <View style={{ padding: 16, gap: 10 }}>
              {shops.map((s) => <Button key={s.id} variant="secondary" icon="help" label={shops.length > 1 ? `Ask about ${s.name}` : "Ask Kheengz"} busy={asking === s.id} disabled={asking !== null} onPress={() => void ask(s.id)} />)}
              {problem && <Text style={{ color: p.danger, textAlign: "center" }}>{problem}</Text>}
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  boxes: { flexDirection: "row", borderBottomWidth: 1 },
  box: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderBottomWidth: 3 },
});
