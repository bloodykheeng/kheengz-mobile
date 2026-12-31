import { FlatList, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { Button } from "@/components/ui/Button";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { ChatRow } from "@/chat/ChatRow";
import { buyerChats } from "@/chat/sources";
import { ConfirmPhone } from "@/market/ConfirmPhone";
import { buyerConfirmed, useMarketRead } from "@/market/store";

/** A buyer's conversations with shops and with Kheengz (D62), the latest first. They belong to the confirmed number. */
export default function Messages() {
  const p = usePalette();
  const confirmed = useMarketRead("buyer-confirmed", buyerConfirmed);
  const list = useQuery({ ...buyerChats.list(), enabled: confirmed, refetchInterval: 15_000 });

  if (!confirmed) {
    return (
      <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <ConfirmPhone why="Your messages belong to your number: we send a code by SMS to prove it is yours, once." onConfirmed={() => undefined} />
      </ScrollView>
    );
  }
  return (
    <FlatList
      style={{ backgroundColor: p.background }}
      data={list.data?.data ?? []}
      keyExtractor={(c) => c.id}
      renderItem={({ item }) => <ChatRow conversation={item} onPress={() => router.push({ pathname: "/chat", params: { id: item.id, name: item.with.name ?? "" } })} />}
      refreshing={false}
      onRefresh={() => void list.refetch()}
      ListEmptyComponent={
        <View style={{ padding: 16, gap: 12 }}>
          {list.isPending ? <RowSkeleton /> : <Text style={{ color: list.isError ? p.danger : p.muted, textAlign: "center" }}>{list.isError ? (list.error instanceof Error ? list.error.message : "The messages did not load.") : "No messages yet. Open a product and tap Chat to ask its shop anything."}</Text>}
        </View>
      }
      ListFooterComponent={<View style={{ padding: 16 }}><Button variant="secondary" icon="help" label="Ask Kheengz for help" onPress={() => router.push("/chat")} /></View>}
    />
  );
}
