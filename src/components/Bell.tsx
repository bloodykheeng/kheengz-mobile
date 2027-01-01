import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { usePalette } from "@/constants/brand";
import { useUnreadCount } from "@/lib/notifications";
import { Icon } from "@/components/ui/Icon";

/** The bell in Home's header, as on the dashboard: the unread count on it, opening the notifications. */
export function Bell() {
  const p = usePalette();
  const unread = useUnreadCount().data ?? 0;
  return (
    <Pressable
      onPress={() => router.push("/notifications")}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={unread ? `Notifications, ${unread} unread` : "Notifications"}
      style={styles.bell}
    >
      <Icon name="bell" size={24} color={p.text} />
      {unread > 0 && (
        <View style={[styles.dot, { backgroundColor: p.gold, borderColor: p.card }]}>
          <Text allowFontScaling={false} style={styles.count}>{unread > 99 ? "99+" : unread}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bell: { marginRight: 16, padding: 2 },
  dot: { position: "absolute", top: -6, right: -10, minWidth: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  count: { color: "#1F1300", fontSize: 11, fontWeight: "800" },
});
