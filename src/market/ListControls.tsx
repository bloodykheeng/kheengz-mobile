import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePalette } from "@/constants/brand";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { SORTS, type Facet, type Sort } from "@/market/types";

/** What is chosen in each of a category's filters: the filter's id to the ids of its choices. */
export type Chosen = Record<string, string[]>;
export const NONE: Chosen = {};

/**
 * Sorting and filtering a list of products, the website's own (its ListControls): two buttons above the list, each
 * opening a sheet, and what is chosen as chips to take off.
 */
export function ListControls({ sort, onSort, facets = [], chosen = NONE, onChosen }: { sort: Sort; onSort: (sort: Sort) => void; facets?: Facet[]; chosen?: Chosen; onChosen?: (chosen: Chosen) => void }) {
  const p = usePalette();
  const [open, setOpen] = useState<"sort" | "filter" | null>(null);
  const on = facets.flatMap((f) => f.choices.filter((c) => chosen[f.id]?.includes(c.id)).map((c) => ({ facet: f.id, ...c })));
  const toggle = (from: Chosen, facet: string, id: string): Chosen => {
    const now = from[facet] ?? [];
    const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
    const { [facet]: _gone, ...rest } = from;
    return next.length ? { ...rest, [facet]: next } : rest;
  };
  const button = [styles.button, { backgroundColor: p.card, borderColor: p.border }];

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable onPress={() => setOpen("sort")} accessibilityRole="button" accessibilityLabel={`Sort, ${labelOf(sort)}`} style={button}>
          <Text style={{ color: p.text, fontWeight: "700" }} numberOfLines={1}>{labelOf(sort)}</Text>
          <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chevronRight" size={16} color={p.muted} /></View>
        </Pressable>
        {facets.length > 0 && onChosen && (
          <Pressable onPress={() => setOpen("filter")} accessibilityRole="button" accessibilityLabel={on.length ? `Filters, ${on.length} on` : "Filters"} style={[button, on.length > 0 && { borderColor: p.brand, backgroundColor: p.brandSoft }]}>
            <Icon name="filter" size={18} color={on.length ? p.brandText : p.muted} />
            <Text style={{ color: on.length ? p.brandText : p.text, fontWeight: "700" }}>{on.length ? `Filters (${on.length})` : "Filters"}</Text>
          </Pressable>
        )}
      </View>
      {on.length > 0 && onChosen && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {on.map((c) => (
            <Pressable key={c.id} onPress={() => onChosen(toggle(chosen, c.facet, c.id))} accessibilityRole="button" accessibilityLabel={`Remove filter ${c.value}`} style={[styles.chip, { backgroundColor: p.brandSoft, borderColor: p.brand }]}>
              <Text style={{ color: p.brandText, fontWeight: "700" }}>{c.value}</Text>
              <Icon name="x" size={12} color={p.brandText} />
            </Pressable>
          ))}
        </ScrollView>
      )}
      {open === "sort" && (
        <Sheet title="Sort by" onClose={() => setOpen(null)}>
          {SORTS.map((s) => (
            <Pressable key={s.value} onPress={() => { onSort(s.value); setOpen(null); }} accessibilityRole="radio" accessibilityState={{ checked: s.value === sort }} style={styles.line}>
              <Text style={{ color: s.value === sort ? p.brandText : p.text, fontSize: 16, fontWeight: s.value === sort ? "800" : "500", flex: 1 }}>{s.label}</Text>
              {s.value === sort && <Icon name="tick" size={20} color={p.brandText} />}
            </Pressable>
          ))}
        </Sheet>
      )}
      {open === "filter" && onChosen && <FilterSheet facets={facets} chosen={chosen} toggle={toggle} onClose={() => setOpen(null)} onApply={(next) => { onChosen(next); setOpen(null); }} />}
    </View>
  );
}

const labelOf = (sort: Sort) => SORTS.find((s) => s.value === sort)?.label ?? "Sort";

function FilterSheet({ facets, chosen, toggle, onClose, onApply }: { facets: Facet[]; chosen: Chosen; toggle: (from: Chosen, facet: string, id: string) => Chosen; onClose: () => void; onApply: (chosen: Chosen) => void }) {
  const p = usePalette();
  const [draft, setDraft] = useState(chosen);
  return (
    <Sheet title="Filters" onClose={onClose} actions={
      <>
        <View style={{ flex: 1 }}><Button variant="secondary" label="Clear" disabled={Object.keys(draft).length === 0} onPress={() => setDraft(NONE)} /></View>
        <View style={{ flex: 1 }}><Button label="Show products" onPress={() => onApply(draft)} /></View>
      </>
    }>
      {facets.map((f) => (
        <View key={f.id} style={{ gap: 8, marginBottom: 10 }}>
          <Text style={{ color: p.text, fontWeight: "800" }}>{f.name}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {f.choices.map((c) => {
              const on = !!draft[f.id]?.includes(c.id);
              return (
                <Pressable key={c.id} onPress={() => setDraft((d) => toggle(d, f.id, c.id))} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${c.value}, ${c.count} ${c.count === 1 ? "product" : "products"}`} style={[styles.chip, { backgroundColor: on ? p.brand : p.background, borderColor: on ? p.brand : p.border }]}>
                  <Text style={{ color: on ? p.onBrand : p.text, fontWeight: "600" }}>{`${c.value} (${c.count})`}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </Sheet>
  );
}

function Sheet({ title, onClose, actions, children }: { title: string; onClose: () => void; actions?: React.ReactNode; children: React.ReactNode }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: p.card, paddingBottom: insets.bottom + 16 }]}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text accessibilityRole="header" style={{ color: p.text, fontSize: 19, fontWeight: "800", flex: 1 }}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close"><Icon name="close" size={24} color={p.muted} /></Pressable>
          </View>
          <ScrollView style={{ flexGrow: 0 }}>{children}</ScrollView>
          {actions && <View style={{ flexDirection: "row", gap: 10 }}>{actions}</View>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 42, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 8 },
  chip: { minHeight: 38, borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 7 },
  line: { minHeight: 50, flexDirection: "row", alignItems: "center" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { maxHeight: "80%", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 14 },
});
