import { router, useLocalSearchParams } from "expo-router";
import { Chat } from "@/chat/Chat";
import { shopChat } from "@/chat/sources";
import { productHref } from "@/market/ui";

/** A shop's chat with a buyer, or with Kheengz (D62). A product opens as its buyers see it, an order on the shop side. */
export default function InboxChat() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  return <Chat key={id} source={shopChat} id={id} title={name || "Chat"} onProduct={(shop, product) => router.push(productHref(shop, product))} onOrder={(o) => router.push({ pathname: "/orders/[id]", params: { id: o.id } })} />;
}
