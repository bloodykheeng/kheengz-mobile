import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";

const GOLD = "#D99A1C";
const WORDS = ["Bad", "Not good", "It is fine", "Good", "Excellent"];

/** Stars out of five; a part of a star shows as that part of it. */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: "row", gap: 1 }} accessible accessibilityLabel={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const share = Math.min(1, Math.max(0, value - (n - 1)));
        return (
          <View key={n} style={{ width: size, height: size }}>
            <Icon name="star" size={size} color={p.border} />
            {share > 0 && (
              <View style={[StyleSheet.absoluteFill, { width: size * share, overflow: "hidden" }]}>
                <Icon name="star" size={size} color={GOLD} />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** The average with how many, on a tile or under a name; nothing before the first review. */
export function StarsLine({ rating, count, size = 13 }: { rating: number | null | undefined; count: number | undefined; size?: number }) {
  const p = usePalette();
  if (rating == null || !count) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }} accessible accessibilityLabel={`${rating.toFixed(1)} of 5 stars, ${count} ${count === 1 ? "review" : "reviews"}`}>
      <Icon name="star" size={size} color={GOLD} />
      <Text style={{ color: p.muted, fontSize: size - 1 }}>{`${rating.toFixed(1)} (${count})`}</Text>
    </View>
  );
}

/** Choosing the stars: five big ones, saying what the choice means. */
export function StarPicker({ value, onChange }: { value: number; onChange: (stars: number) => void }) {
  const p = usePalette();
  return (
    <View style={{ gap: 4, alignItems: "center" }}>
      <View style={{ flexDirection: "row", gap: 4 }} accessibilityRole="radiogroup" accessibilityLabel="How many stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => onChange(n)} accessibilityRole="radio" accessibilityState={{ checked: value === n }} accessibilityLabel={`${n} ${n === 1 ? "star" : "stars"}: ${WORDS[n - 1]}`} style={styles.star}>
            <Icon name="star" size={38} color={n <= value ? GOLD : p.border} />
          </Pressable>
        ))}
      </View>
      <Text style={{ color: p.text, fontWeight: "700", minHeight: 20 }}>{value > 0 ? WORDS[value - 1] : ""}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ star: { width: 52, height: 52, alignItems: "center", justifyContent: "center" } });
