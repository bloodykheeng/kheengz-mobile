import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";
import { buyerChats, shopChats } from "@/chat/sources";
import { buyerConfirmed, useMarketRead } from "@/market/store";

/** Messages in Home's header, with how many conversations hold something new. */
function ChatButton({ unread, onPress }: { unread: number; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={unread ? `Messages, ${unread} new` : "Messages"} style={styles.button}>
      <Icon name="chat" size={24} color={p.text} />
      {unread > 0 && <View style={[styles.dot, { backgroundColor: p.gold, borderColor: p.card }]}><Text allowFontScaling={false} style={styles.count}>{unread > 99 ? "99+" : unread}</Text></View>}
    </Pressable>
  );
}

export function BuyerChatButton() {
  const confirmed = useMarketRead("buyer-confirmed", buyerConfirmed);
  const unread = useQuery({ ...buyerChats.unread(), enabled: confirmed, refetchInterval: 45_000 }).data ?? 0;
  return <ChatButton unread={confirmed ? unread : 0} onPress={() => router.push("/messages")} />;
}

export function ShopChatButton() {
  const boxes = useQuery({ ...shopChats.unread(), refetchInterval: 45_000 }).data;
  return <ChatButton unread={(boxes?.Buyers ?? 0) + (boxes?.Kheengz ?? 0)} onPress={() => router.push("/inbox")} />;
}

const styles = StyleSheet.create({
  button: { marginRight: 20, padding: 2 },
  dot: { position: "absolute", top: -6, right: -10, minWidth: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  count: { color: "#1F1300", fontSize: 11, fontWeight: "800" },
});
