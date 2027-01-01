import { useState } from "react";
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePalette } from "@/constants/brand";
import { ugx } from "@/lib/format";
import { mediaUrl } from "@/lib/api";
import { quantityWords } from "@/lib/sales";
import { productState, STATUS_LABEL } from "@/lib/stock";
import type { SaleProduct } from "@/lib/types";
import { getKit, listProducts, outboxFor, productFilterChoices, productStateCounts, saleShops, type ProductFilters } from "@/db/local";
import { syncNow } from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { SyncLine } from "@/sync/SyncLine";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { PhotoViewer } from "@/components/PhotoViewer";

const TABS = [
  { key: "all", label: "All", explain: "Every product. Tap one to manage its stock, photos and details." },
  { key: "low", label: "Low stock", explain: "At or below the reorder level you set: time to restock." },
  { key: "out", label: "Out of stock", explain: "Nothing available to sell. Add stock when it arrives." },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Rows shown at first, and added each time the list reaches its end. */
const STEP = 20;

type Chosen = Omit<ProductFilters, "search">;

/**
 * The shop's products from the phone (plan step 3), offline too: tabs for low and out of stock with their counts,
 * search, filters (category, status, section, shop) shown as chips to remove, 20 at a time with how many of how many,
 * and Add product. Each opens its page (stock, photos, details).
 */
export default function Products() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Chosen>({});
  const [filtering, setFiltering] = useState(false);
  const [viewing, setViewing] = useState<SaleProduct | null>(null);
  const filters: ProductFilters = { search, ...chosen };
  const key = `${tab}|${search.trim()}|${JSON.stringify(chosen)}`;
  const [shown, setShown] = useState({ key, n: STEP });
  const limit = shown.key === key ? shown.n : STEP;
  const counts = useLocalRead(`product-counts|${key}`, () => productStateCounts(filters));
  const shops = useLocalRead("sale-shops", saleShops);
  const choices = useLocalRead("product-filter-choices", productFilterChoices);
  const kit = useLocalRead("catalogue-kit", getKit);
  const found = useLocalRead(`products|${key}|${limit}`, () => listProducts({ ...filters, state: tab, limit }));
  const [refreshing, setRefreshing] = useState(false);
  const active = TABS.find((t) => t.key === tab) ?? TABS[0];

  const chips: { label: string; clear: () => void }[] = [];
  if (chosen.categoryId) chips.push({ label: choices.categories.find((c) => c.id === chosen.categoryId)?.name ?? "Category", clear: () => setChosen({ ...chosen, categoryId: null }) });
  if (chosen.status) chips.push({ label: STATUS_LABEL[chosen.status] ?? chosen.status, clear: () => setChosen({ ...chosen, status: null }) });
  if (chosen.shopId) chips.push({ label: shops.find((s) => s.id === chosen.shopId)?.name ?? "Shop", clear: () => setChosen({ ...chosen, shopId: null, sectionId: null }) });
  if (chosen.sectionId) {
    const section = kit?.shops.flatMap((s) => s.sections).find((s) => s.id === chosen.sectionId);
    chips.push({ label: section?.path ?? section?.name ?? "Section", clear: () => setChosen({ ...chosen, sectionId: null }) });
  }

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
        <View style={styles.searchRow}>
          <View style={[styles.search, { borderColor: p.border, backgroundColor: p.background }]}>
            <Icon name="search" size={18} color={p.muted} />
            <TextInput value={search} onChangeText={setSearch} placeholder="Search products" placeholderTextColor={p.muted} autoCorrect={false} style={[styles.searchInput, { color: p.text }]} accessibilityLabel="Search products" />
            {search.length > 0 && (
              <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear the search">
                <Icon name="close" size={18} color={p.muted} />
              </Pressable>
            )}
          </View>
          <Pressable
            onPress={() => setFiltering(true)}
            accessibilityRole="button"
            accessibilityLabel={chips.length ? `Filters, ${chips.length} on` : "Filters"}
            style={[styles.filterButton, { borderColor: chips.length ? p.brand : p.border, backgroundColor: chips.length ? p.brandSoft : p.background }]}
          >
            <Icon name="filter" size={20} color={chips.length ? p.brandText : p.muted} />
            {chips.length > 0 && <Text style={[styles.badge, { backgroundColor: p.brand, color: p.onBrand }]}>{chips.length}</Text>}
          </Pressable>
        </View>
        {chips.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {chips.map((c) => (
              <Pressable key={c.label} onPress={c.clear} accessibilityRole="button" accessibilityLabel={`Remove filter ${c.label}`} style={[styles.chip, { backgroundColor: p.brandSoft, borderColor: p.brand }]}>
                <Text style={{ color: p.brandText, fontWeight: "700", fontSize: 13 }}>{c.label}</Text>
                <Icon name="x" size={14} color={p.brandText} />
              </Pressable>
            ))}
            <Pressable onPress={() => setChosen({})} accessibilityRole="button" style={[styles.chip, { borderColor: p.border }]}>
              <Text style={{ color: p.muted, fontWeight: "700", fontSize: 13 }}>Clear all</Text>
            </Pressable>
          </ScrollView>
        )}
      </View>
      <FlatList
        data={found.rows}
        keyExtractor={(x) => x.id}
        contentContainerStyle={[styles.list, { paddingBottom: 96 }]}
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
        ListEmptyComponent={
          <Text style={[styles.empty, { color: p.muted }]}>
            {search ? `No product matches "${search}".` : chips.length ? "No product matches these filters." : tab === "all" ? "No products yet. Tap Add product to make the first." : "None here."}
          </Text>
        }
        renderItem={({ item }) => <ProductRow product={item} showShop={shops.length > 1} onPhoto={() => setViewing(item)} />}
      />
      <Pressable
        onPress={() => router.push("/products/edit")}
        accessibilityRole="button"
        accessibilityLabel="Add product"
        style={({ pressed }) => [styles.fab, { backgroundColor: p.brand, bottom: 16, right: 16 + insets.right, opacity: pressed ? 0.85 : 1 }]}
      >
        <Icon name="plus" size={22} color={p.onBrand} />
        <Text style={{ color: p.onBrand, fontWeight: "800", fontSize: 15 }}>Add product</Text>
      </Pressable>

      {viewing && (
        <PhotoViewer
          photos={(viewing.photos.length ? viewing.photos.map((ph) => ({ key: ph.id, uri: mediaUrl(ph.url) ?? ph.url })) : [{ key: "cover", uri: mediaUrl(viewing.photo_url) ?? "" }]).filter((ph) => ph.uri)}
          start={0}
          actions={[
            {
              label: "Open the product",
              icon: "products",
              onPress: () => {
                const id = viewing.id;
                setViewing(null);
                router.push({ pathname: "/products/[id]", params: { id } });
              },
            },
          ]}
          onClose={() => setViewing(null)}
        />
      )}
      {filtering && <FilterSheet onClose={() => setFiltering(false)} chosen={chosen} onApply={setChosen} choices={choices} shops={shops} sections={kit?.shops ?? []} />}
    </View>
  );
}

/** The filters, in a sheet opened from the list's own: each a row of chips; Show products applies them. */
function FilterSheet({
  onClose,
  chosen,
  onApply,
  choices,
  shops,
  sections,
}: {
  onClose: () => void;
  chosen: Chosen;
  onApply: (c: Chosen) => void;
  choices: ReturnType<typeof productFilterChoices>;
  shops: { id: string; name: string }[];
  sections: { id: string; sections: { id: string; name: string; path?: string }[] }[];
}) {
  const p = usePalette();
  const [draft, setDraft] = useState<Chosen>(chosen);
  const shopId = draft.shopId ?? (shops.length === 1 ? shops[0].id : null);
  const shopSections = sections.find((s) => s.id === shopId)?.sections ?? [];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: p.card }]}>
          <View style={styles.sheetHead}>
            <Text style={[styles.sheetTitle, { color: p.text }]}>Filters</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={24} color={p.muted} />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 16 }}>
            <Group title="Status">
              <Choice label="Any" on={!draft.status} onPress={() => setDraft({ ...draft, status: null })} />
              {choices.statuses.map((s) => (
                <Choice key={s.value} label={`${STATUS_LABEL[s.value] ?? s.value} (${s.n})`} on={draft.status === s.value} onPress={() => setDraft({ ...draft, status: s.value })} />
              ))}
            </Group>
            <Group title="Category">
              <Choice label="Any" on={!draft.categoryId} onPress={() => setDraft({ ...draft, categoryId: null })} />
              {choices.categories.map((c) => (
                <Choice key={c.id} label={`${c.name} (${c.n})`} on={draft.categoryId === c.id} onPress={() => setDraft({ ...draft, categoryId: c.id })} />
              ))}
            </Group>
            {shops.length > 1 && (
              <Group title="Shop">
                <Choice label="Any" on={!draft.shopId} onPress={() => setDraft({ ...draft, shopId: null, sectionId: null })} />
                {shops.map((s) => (
                  <Choice key={s.id} label={s.name} on={draft.shopId === s.id} onPress={() => setDraft({ ...draft, shopId: s.id, sectionId: null })} />
                ))}
              </Group>
            )}
            {shopSections.length > 0 && (
              <Group title="Section">
                <Choice label="Any" on={!draft.sectionId} onPress={() => setDraft({ ...draft, sectionId: null })} />
                {shopSections.map((s) => (
                  <Choice key={s.id} label={s.path ?? s.name} on={draft.sectionId === s.id} onPress={() => setDraft({ ...draft, sectionId: s.id })} />
                ))}
              </Group>
            )}
          </ScrollView>
          <View style={styles.sheetActions}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="Clear all" onPress={() => setDraft({})} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="Show products"
                onPress={() => {
                  onApply(draft);
                  onClose();
                }}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: p.muted, fontSize: 12, fontWeight: "800", letterSpacing: 1.1 }}>{title.toUpperCase()}</Text>
      <View style={styles.choiceWrap}>{children}</View>
    </View>
  );
}

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.choice, { backgroundColor: on ? p.brand : p.background, borderColor: on ? p.brand : p.border }]}>
      <Text style={{ color: on ? p.onBrand : p.text, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

/** A tap on the photo opens it full screen; a tap anywhere else opens the product. */
function ProductRow({ product, showShop, onPhoto }: { product: SaleProduct; showShop: boolean; onPhoto: () => void }) {
  const p = usePalette();
  const state = productState(product);
  const only = product.variants.length === 1 ? product.variants[0] : null;
  const prices = product.variants.map((v) => v.price);
  const waiting = outboxFor(product.id).some((r) => r.state === "waiting");
  const stock =
    state === "out"
      ? "Out of stock"
      : state === "low"
        ? only?.free
          ? `Low stock · ${quantityWords(only.free, only.unit)} left`
          : "Low stock"
        : state === "untracked"
          ? "Stock not tracked"
          : only?.free
            ? `${quantityWords(only.free, only.unit)} in stock`
            : "In stock";
  const stockColour = state === "out" ? p.danger : state === "low" ? p.warningText : p.muted;
  const status = product.status === "Active" ? null : STATUS_LABEL[product.status] ?? product.status;
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/products/[id]", params: { id: product.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${stock}${status ? `, ${status}` : ""}${waiting ? ", not sent yet" : ""}`}
      style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: state === "out" ? p.danger : p.border, opacity: pressed ? 0.85 : 1 }]}
    >
      {product.photo_url ? (
        <Pressable onPress={onPhoto} hitSlop={6} accessibilityRole="imagebutton" accessibilityLabel={`See the photos of ${product.name}`}>
          <Image source={{ uri: mediaUrl(product.photo_url) }} style={styles.thumb} contentFit="cover" cachePolicy="disk" accessibilityIgnoresInvertColors />
        </Pressable>
      ) : (
        <View style={[styles.thumb, styles.noPhoto, { backgroundColor: p.background }]}>
          <Icon name="photo" size={22} color={p.muted} />
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.nameRow}>
          <Text style={{ color: p.text, fontWeight: "700", fontSize: 15, flex: 1 }} numberOfLines={2}>
            {product.name}
          </Text>
          {waiting && <Icon name="clock" size={14} color={p.muted} />}
        </View>
        <Text style={{ color: p.muted, fontSize: 13 }} numberOfLines={1}>
          {prices.length === 0 ? "No price yet" : only ? ugx(only.price) : `${product.variants.length} options · ${Math.min(...prices) === Math.max(...prices) ? ugx(prices[0]) : `${ugx(Math.min(...prices))} to ${ugx(Math.max(...prices))}`}`}
          {showShop ? ` · ${product.shop_name}` : ""}
        </Text>
        <View style={styles.nameRow}>
          <Text style={{ color: stockColour, fontSize: 13, fontWeight: state === "ok" || state === "untracked" ? "400" : "700", flexShrink: 1 }}>{stock}</Text>
          {status && <Text style={[styles.status, { backgroundColor: p.border, color: p.text }]}>{status}</Text>}
        </View>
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
  searchRow: { flexDirection: "row", gap: 8, marginHorizontal: 12 },
  search: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  filterButton: { width: 48, minHeight: 44, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: -6, right: -6, overflow: "hidden", minWidth: 20, textAlign: "center", borderRadius: 999, fontSize: 11, fontWeight: "800", paddingHorizontal: 5, paddingVertical: 1 },
  chips: { paddingHorizontal: 12, gap: 8 },
  chip: { minHeight: 34, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 },
  list: { padding: 12, gap: 10 },
  row: { borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  thumb: { width: 56, height: 56, borderRadius: 10 },
  noPhoto: { alignItems: "center", justifyContent: "center" },
  status: { overflow: "hidden", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1, fontSize: 11, fontWeight: "800" },
  empty: { textAlign: "center", fontSize: 15, marginTop: 32 },
  fab: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 999, paddingHorizontal: 18, minHeight: 52, elevation: 4, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 14 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetTitle: { fontSize: 19, fontWeight: "800", flex: 1 },
  sheetActions: { flexDirection: "row", gap: 10 },
  choiceWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 38, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, justifyContent: "center" },
});
