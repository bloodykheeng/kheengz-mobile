import { useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";
import { market } from "@/market/api";
import { ListControls } from "@/market/ListControls";
import type { Sort } from "@/market/types";
import { OfflineLine, ProductGrid } from "@/market/ui";
import { AboveKeyboard } from "@/components/ui/keyboard";

/**
 * Search by name, 2 letters or more, more as the list scrolls: every shop's products, or one shop's (`shop`, opened
 * from the shop), as the website's two searches do.
 */
export default function Search() {
  const p = usePalette();
  const { shop, name } = useLocalSearchParams<{ shop?: string; name?: string }>();
  const where = shop ? `Search ${name || "this shop"}` : "Search products";
  const [sort, setSort] = useState<Sort>("newest");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 350);
    return () => clearTimeout(t);
  }, [typed]);

  // A word searched before opens with its kept results; while a new word is asked for, the last results stay on screen
  // rather than a grey flash between letters.
  const results = useInfiniteQuery({ ...market.search(q, sort, shop), enabled: q.length >= 2, placeholderData: keepPreviousData });
  const pages = q.length >= 2 ? (results.data?.pages ?? []) : [];
  const products = pages.flatMap((pg) => pg.data.data);

  return (
    <AboveKeyboard style={{ backgroundColor: p.background }}>
      <Stack.Screen options={{ title: shop && name ? name : "Search" }} />
      <View style={[styles.box, { backgroundColor: p.card, borderColor: p.border }]}>
        <Icon name="search" size={20} color={p.muted} />
        <TextInput value={typed} onChangeText={setTyped} placeholder={where} placeholderTextColor={p.muted} autoFocus returnKeyType="search"
          style={{ flex: 1, color: p.text, fontSize: 16, paddingVertical: 10 }} accessibilityLabel={where} />
      </View>
      <ProductGrid
        products={products}
        meta={pages.at(-1)?.data.meta}
        onMore={() => void results.fetchNextPage()}
        loading={q.length >= 2 && results.isPending}
        showShop={!shop}
        header={
          <View style={{ gap: 10 }}>
            <OfflineLine offline={pages.some((pg) => pg.offline)} />
            {products.length > 1 && <ListControls sort={sort} onSort={setSort} />}
          </View>
        }
        empty={q.length < 2 ? "Type at least 2 letters." : results.isError ? (results.error instanceof Error ? results.error.message : "Search did not work.") : `Nothing matches "${q}". Try a shorter word.`}
      />
    </AboveKeyboard>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: 10, margin: 12, marginBottom: 0, minHeight: 48, borderWidth: 1, borderRadius: 999, paddingHorizontal: 16 },
});
