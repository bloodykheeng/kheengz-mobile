import { ScrollView, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Chat } from "@/chat/Chat";
import { buyerChat, buyerChats } from "@/chat/sources";
import type { Card } from "@/chat/types";
import { ConfirmPhone } from "@/market/ConfirmPhone";
import { buyerConfirmed, useMarketRead } from "@/market/store";
import { productHref } from "@/market/ui";

/**
 * A buyer's chat (D62): one they have (`id`), with a shop (`shop`, about a product or an order: `kind`, `about`,
 * `label`), or, with neither, with Kheengz.
 */
export default function BuyerChat() {
  const p = usePalette();
  const params = useLocalSearchParams<{ id?: string; shop?: string; name?: string; kind?: string; about?: string; label?: string }>();
  const confirmed = useMarketRead("buyer-confirmed", buyerConfirmed);
  const opened = useQuery({ ...buyerChats.open(params.shop ?? null), enabled: confirmed && !params.id });
  const id = params.id ?? opened.data?.id;
  const title = params.name || (params.shop || params.id ? "Chat" : "Kheengz");
  const card: Card | null = params.about && params.label && (params.kind === "product" || params.kind === "order") ? { kind: params.kind, id: params.about, label: params.label } : null;

  if (!confirmed) {
    return (
      <ScrollView style={{ backgroundColor: p.background }} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title }} />
        <ConfirmPhone why="We send a code to check it, once. Answers come here, and by SMS if you are away." onConfirmed={() => undefined} />
      </ScrollView>
    );
  }
  if (!id) {
    return (
      <View style={{ flex: 1, padding: 16, gap: 12, backgroundColor: p.background }}>
        <Stack.Screen options={{ title }} />
        {opened.isError ? (
          <>
            <Text style={{ color: p.danger, textAlign: "center" }}>{opened.error instanceof Error ? opened.error.message : "The chat did not open."}</Text>
            <Button variant="secondary" label="Try again" onPress={() => void opened.refetch()} />
          </>
        ) : (
          <CardSkeleton />
        )}
      </View>
    );
  }
  return <Chat key={id} source={buyerChat} id={id} title={title} card={card} onProduct={(shop, product) => router.push(productHref(shop, product))} onOrder={(o) => router.push({ pathname: "/order/[number]", params: { number: o.number } })} />;
}
