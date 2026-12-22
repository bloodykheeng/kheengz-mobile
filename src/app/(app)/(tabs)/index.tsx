import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";
import { api, ApiError } from "@/lib/api";
import { keptQuery } from "@/lib/kept";
import { dateTime, ugx } from "@/lib/format";
import { PERIODS, periodRange, rangeLabel, type PeriodKey } from "@/lib/period";
import type { AttentionKey, Compared, Overview } from "@/lib/types";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { Button } from "@/components/ui/Button";
import { FigureSkeleton, Skeleton } from "@/components/ui/Skeleton";
import { SyncLine } from "@/sync/SyncLine";

/** "Needs you now" in words (the web's Overview.tsx), and where each one is worked in the app. */
const ATTENTION: Partial<Record<AttentionKey, { icon: IconName; one: string; many: string; open?: () => void }>> = {
  waiting: { icon: "clock", one: "order waiting to be confirmed", many: "orders waiting to be confirmed", open: () => router.push({ pathname: "/orders", params: { view: "waiting" } }) },
  my_debt: { icon: "wallet", one: "of your shops owes Kheengz", many: "of your shops owe Kheengz" },
  failed_payouts: { icon: "alert", one: "payout failed", many: "payouts failed" },
  refunds: { icon: "wallet", one: "refund to send", many: "refunds to send" },
};

/** The figures shown, each opening the orders it counted (the orders list's `moved` window). */
const FIGURES: { key: keyof Overview["figures"]; label: string; money?: boolean; moved?: string; goodWhenDown?: boolean }[] = [
  { key: "orders", label: "Orders placed", moved: "placed" },
  { key: "ordered_value", label: "Value ordered", money: true, moved: "placed" },
  { key: "handed_over", label: "Handed over", moved: "handed_over" },
  { key: "average_order", label: "Average order", money: true },
  { key: "stopped", label: "Cancelled or returned", moved: "stopped", goodWhenDown: true },
  { key: "commission", label: "Commission", money: true, goodWhenDown: true },
];

/**
 * Home (`GET v1/dashboard/overview`, D44): what needs the shop now, then the figures for a period of the business's
 * days (Today, Week, Month, Year so far) against the same days just before, each opening the very orders it counted,
 * and the products that sold most. Offline it keeps the last figures and says when they are from.
 */
export default function Home() {
  const p = usePalette();
  const { user } = useSession();
  const [period, setPeriod] = useState<PeriodKey>("today");
  const range = periodRange(period);

  // Opens with the last figures this phone was given for the period (no skeleton after the first time), asked again
  // behind them (src/lib/kept.ts).
  const query = useQuery({
    ...keptQuery(["overview", range.from, range.to], () => api<{ data: Overview }>("GET", "dashboard/overview", { query: range }).then((r) => r.data)),
    refetchInterval: 120_000,
  });
  const data = query.data;
  const offline = query.isError && query.error instanceof ApiError && query.error.offline;
  const needs = (data?.attention ?? []).filter((a) => a.count > 0 && ATTENTION[a.key]);

  return (
    <View style={{ flex: 1, backgroundColor: p.background }}>
    <SyncLine />
    <ScrollView
      style={{ backgroundColor: p.background }}
      contentContainerStyle={styles.body}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={p.brand} colors={[p.brand]} />}
    >
      <Text style={[styles.hello, { color: p.text }]}>{greeting()}{user ? `, ${user.name.split(" ")[0]}` : ""}</Text>

      <Button icon="orders" label="Record a sale" variant="secondary" onPress={() => router.push("/record")} />

      {offline && data && <Notice tone="warning">{`Offline. These figures are from ${dateTime(new Date(query.dataUpdatedAt).toISOString())}.`}</Notice>}

      <Text style={[styles.section, { color: p.muted }]}>NEEDS YOU NOW</Text>
      {query.isPending ? (
        <Skeleton height={56} radius={14} />
      ) : query.isError && !data ? (
        <Notice tone="danger" action={<Text onPress={() => void query.refetch()} style={{ color: p.brandText, fontWeight: "700" }}>Try again</Text>}>
          {query.error instanceof ApiError ? query.error.message : "The figures could not be loaded."}
        </Notice>
      ) : needs.length === 0 ? (
        <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
          <View style={styles.row}>
            <Icon name="check" size={20} color={p.brandText} />
            <Text style={{ color: p.text, flex: 1 }}>Nothing waiting on you. New orders show here.</Text>
          </View>
        </View>
      ) : (
        needs.map((a) => {
          const words = ATTENTION[a.key]!;
          return (
            <Pressable
              key={a.key}
              onPress={words.open}
              disabled={!words.open}
              accessibilityRole={words.open ? "button" : undefined}
              style={({ pressed }) => [styles.card, { backgroundColor: p.card, borderColor: a.key === "waiting" ? p.gold : p.border, opacity: pressed ? 0.85 : 1 }]}
            >
              <View style={styles.row}>
                <Icon name={words.icon} size={22} color={a.key === "waiting" ? p.gold : p.brandText} />
                <Text style={{ color: p.text, flex: 1, fontSize: 15 }}>
                  <Text style={{ fontWeight: "800" }}>{a.count}</Text> {a.count === 1 ? words.one : words.many}
                  {a.amount ? ` · ${ugx(a.amount)}` : ""}
                </Text>
                {words.open && <Icon name="chevronRight" size={20} color={p.muted} />}
              </View>
            </Pressable>
          );
        })
      )}

      <View style={styles.periodHead}>
        <Text style={[styles.section, { color: p.muted }]}>HOW THE SHOP IS DOING</Text>
      </View>
      <View style={[styles.periods, { backgroundColor: p.card, borderColor: p.border }]} accessibilityRole="tablist">
        {PERIODS.map((o) => {
          const on = o.value === period;
          return (
            <Pressable key={o.value} onPress={() => setPeriod(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.period, on && { backgroundColor: p.brand }]}>
              <Text style={{ color: on ? p.onBrand : p.text, fontWeight: "700" }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: p.muted, fontSize: 13 }}>
        {rangeLabel(range.from, range.to)}
        {data ? `, against ${rangeLabel(data.period.previous.from, data.period.previous.to)}` : ""}
      </Text>

      {!data && query.isPending && (
        <View style={styles.grid}>
          {FIGURES.map((f) => (
            <FigureSkeleton key={f.key} />
          ))}
        </View>
      )}
      {data && (
        <View style={styles.grid}>
          {FIGURES.map((f) => (
            <FigureCard
              key={f.key}
              label={f.label}
              figure={data.figures[f.key]}
              money={f.money}
              goodWhenDown={f.goodWhenDown}
              onPress={f.moved ? () => router.push({ pathname: "/orders", params: { moved: f.moved, from: range.from, to: range.to } }) : undefined}
            />
          ))}
        </View>
      )}

      {data && data.top_products.length > 0 && (
        <>
          <Text style={[styles.section, { color: p.muted }]}>SOLD MOST</Text>
          <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border, gap: 10 }]}>
            {data.top_products.map((item, i) => (
              <View key={item.id} style={styles.row}>
                <Text style={{ color: p.muted, width: 18, fontWeight: "700" }}>{i + 1}</Text>
                <Text style={{ color: p.text, flex: 1 }} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={{ color: p.text, fontWeight: "700" }}>{ugx(item.value)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
    </View>
  );
}

function FigureCard({ label, figure, money, goodWhenDown, onPress }: { label: string; figure: Compared; money?: boolean; goodWhenDown?: boolean; onPress?: () => void }) {
  const p = usePalette();
  const change = figure.previous === 0 ? null : Math.round(((figure.value - figure.previous) / figure.previous) * 100);
  const up = figure.value > figure.previous;
  const good = figure.value === figure.previous ? null : up !== !!goodWhenDown;
  const show = (n: number) => (money ? ugx(n) : n.toLocaleString("en-UG"));
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${label}: ${show(figure.value)}, before: ${show(figure.previous)}`}
      style={({ pressed }) => [styles.figure, { backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}
    >
      <Text style={{ color: p.muted, fontSize: 13 }}>{label}</Text>
      <Text style={[styles.value, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {show(figure.value)}
      </Text>
      <View style={styles.row}>
        {good !== null && <Icon name={up ? "up" : "down"} size={16} color={good ? p.brandText : p.danger} />}
        <Text style={{ color: good === null ? p.muted : good ? p.brandText : p.danger, fontSize: 12, flex: 1 }} numberOfLines={1}>
          {change === null ? (figure.value === 0 ? "None before either" : "None before") : `${change > 0 ? "+" : ""}${change}% · was ${show(figure.previous)}`}
        </Text>
        {onPress && <Icon name="chevronRight" size={16} color={p.muted} />}
      </View>
    </Pressable>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 10, paddingBottom: 32 },
  hello: { fontSize: 24, fontWeight: "800", marginBottom: 4 },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, marginTop: 10 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  periodHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  periods: { flexDirection: "row", padding: 4, borderRadius: 12, borderWidth: 1, gap: 4 },
  period: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  figure: { width: "48%", flexGrow: 1, borderWidth: 1, borderRadius: 14, padding: 12, gap: 4 },
  value: { fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
