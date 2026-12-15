import { useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useInfiniteQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";
import { market } from "@/market/api";
import { OfflineLine, ProductGrid } from "@/market/ui";

/** Search every shop's products by name (the website's search), 2 letters or more, more as the list scrolls. */
export default function Search() {
  const p = usePalette();
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 350);
    return () => clearTimeout(t);
  }, [typed]);

  const results = useInfiniteQuery({
    queryKey: ["market", "search", q],
    queryFn: ({ pageParam }) => market.search(q, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.data.meta.current_page < last.data.meta.last_page ? last.data.meta.current_page + 1 : undefined),
    enabled: q.length >= 2,
  });
  const pages = results.data?.pages ?? [];
  const products = pages.flatMap((pg) => pg.data.data);

  return (
    <View style={{ flex: 1, backgroundColor: p.background }}>
      <View style={[styles.box, { backgroundColor: p.card, borderColor: p.border }]}>
        <Icon name="search" size={20} color={p.muted} />
        <TextInput value={typed} onChangeText={setTyped} placeholder="Search products" placeholderTextColor={p.muted} autoFocus returnKeyType="search"
          style={{ flex: 1, color: p.text, fontSize: 16, paddingVertical: 10 }} accessibilityLabel="Search products" />
      </View>
      <ProductGrid
        products={products}
        meta={pages.at(-1)?.data.meta}
        onMore={() => void results.fetchNextPage()}
        loading={q.length >= 2 && results.isPending}
        header={<OfflineLine offline={pages.some((pg) => pg.offline)} />}
        empty={q.length < 2 ? "Type at least 2 letters." : results.isError ? (results.error instanceof Error ? results.error.message : "Search did not work.") : `Nothing matches "${q}". Try a shorter word.`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: 10, margin: 12, marginBottom: 0, minHeight: 48, borderWidth: 1, borderRadius: 999, paddingHorizontal: 16 },
});
