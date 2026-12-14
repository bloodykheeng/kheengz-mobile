import { useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { usePalette } from "@/constants/brand";
import { ugx } from "@/lib/format";
import { mediaUrl } from "@/lib/api";
import { productState } from "@/lib/stock";
import type { SaleProduct } from "@/lib/types";
import { listProducts, productStateCounts, saleShops } from "@/db/local";
import { syncNow } from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { SyncLine } from "@/sync/SyncLine";
import { Icon } from "@/components/ui/Icon";

const TABS = [
  { key: "all", label: "All", explain: "Every product. Tap one to add stock, count it, or add photos." },
  { key: "low", label: "Running low", explain: "At or below the mark you set for them: time to order more." },
  { key: "out", label: "None free", explain: "Nothing left to sell. Add stock when it comes in." },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Rows shown at first, and added each time the list reaches its end. */
const STEP = 20;

/**
 * The shop's products from the phone (plan step 3), offline too: tabs for running low and none free with their counts,
 * search, 20 at a time with how many of how many; each opens its page (stock and photos).
 */
export default function Products() {
  const p = usePalette();
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const key = `${tab}|${search.trim()}`;
  const [shown, setShown] = useState({ key, n: STEP });
  const limit = shown.key === key ? shown.n : STEP;
  const counts = useLocalRead("product-counts", productStateCounts);
  const manyShops = useLocalRead("sale-shops", saleShops).length > 1;
  const found = useLocalRead(`products|${key}|${limit}`, () => listProducts({ state: tab, search, limit }));
  const [refreshing, setRefreshing] = useState(false);
  const active = TABS.find((t) => t.key === tab) ?? TABS[0];

  return (
    <View style={[styles.screen, { backgroundColor: p.background }]}>
      <SyncLine />
      <View style={[styles.top, { backgroundColor: p.card, borderColor: p.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => {
            const on = t.key === tab;
            const n = counts[t.key];
            const urgent = t.key !== "all" && n > 0;
            return (
              <Pressable key={t.key} onPress={() => setTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${t.label}, ${n}`} style={[styles.tab, { backgroundColor: on ? p.brand : p.background, borderColor: on ? p.brand : p.border }]}>
                <Text style={[styles.tabText, { color: on ? p.onBrand : p.text }]}>{t.label}</Text>
                <Text style={[styles.count, { backgroundColor: on ? p.onBrand : urgent ? (t.key === "out" ? p.dangerSoft : p.gold) : p.border, color: on ? p.brand : urgent && t.key === "out" ? p.danger : urgent ? "#1F1300" : p.muted }]}>{n}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Text style={[styles.explain, { color: p.muted }]}>{active.explain}</Text>
        <View style={[styles.search, { borderColor: p.border, backgroundColor: p.background }]}>
          <Icon name="search" size={18} color={p.muted} />
          <TextInput value={search} onChangeText={setSearch} placeholder="Search products" placeholderTextColor={p.muted} autoCorrect={false} style={[styles.searchInput, { color: p.text }]} accessibilityLabel="Search products" />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear the search">
              <Icon name="close" size={18} color={p.muted} />
            </Pressable>
          )}
        </View>
      </View>
      <FlatList
        data={found.rows}
        keyExtractor={(x) => x.id}
        contentContainerStyle={styles.list}
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void syncNow().catch(() => undefined).finally(() => setRefreshing(false));
        }}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (found.rows.length < found.total) setShown({ key, n: limit + STEP });
        }}
        ListHeaderComponent={found.total ? <Text style={{ color: p.muted, fontSize: 13 }}>{`Showing ${found.rows.length} of ${found.total}`}</Text> : undefined}
        ListEmptyComponent={<Text style={[styles.empty, { color: p.muted }]}>{search ? `No product matches "${search}".` : tab === "all" ? "No products yet. Add them on the website for now." : "None here."}</Text>}
        renderItem={({ item }) => <ProductRow product={item} showShop={manyShops} />}
      />
    </View>
  );
}

function ProductRow({ product, showShop }: { product: SaleProduct; showShop: boolean }) {
  const p = usePalette();
  const state = productState(product);
  const only = product.variants.length === 1 ? product.variants[0] : null;
  const stateWords = { out: "None free", low: "Running low", ok: "", untracked: "Not counted" }[state];
  const stateColour = state === "out" ? p.danger : state === "low" ? p.warningText : p.muted;
  const prices = product.variants.map((v) => v.price);
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/products/[id]", params: { id: product.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}${stateWords ? `, ${stateWords}` : ""}`}
      style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: state === "out" ? p.danger : p.border, opacity: pressed ? 0.85 : 1 }]}
    >
      {product.photo_url ? (
        <Image source={{ uri: mediaUrl(product.photo_url) }} style={styles.thumb} contentFit="cover" cachePolicy="disk" accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.thumb, styles.noPhoto, { backgroundColor: p.background }]}>
          <Icon name="photo" size={22} color={p.muted} />
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: p.text, fontWeight: "700", fontSize: 15 }} numberOfLines={2}>
          {product.name}
        </Text>
        <Text style={{ color: p.muted, fontSize: 13 }} numberOfLines={1}>
          {only ? ugx(only.price) : `${product.variants.length} kinds · ${Math.min(...prices) === Math.max(...prices) ? ugx(prices[0]) : `${ugx(Math.min(...prices))} to ${ugx(Math.max(...prices))}`}`}
          {showShop ? ` · ${product.shop_name}` : ""}
        </Text>
        <Text style={{ color: stateColour, fontSize: 13, fontWeight: state === "ok" ? "400" : "700" }}>
          {state === "ok" && only ? `${only.free ?? "0"} free` : state === "ok" ? "In stock" : stateWords}
        </Text>
      </View>
      <Icon name="chevronRight" size={20} color={p.muted} />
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
  list: { padding: 12, paddingBottom: 24, gap: 10 },
  row: { borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: { width: 56, height: 56, borderRadius: 10 },
  noPhoto: { alignItems: "center", justifyContent: "center" },
  empty: { textAlign: "center", fontSize: 15, marginTop: 32 },
});
