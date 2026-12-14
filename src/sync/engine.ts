import NetInfo from "@react-native-community/netinfo";
import { api, ApiError } from "@/lib/api";
import { ulid } from "@/lib/ulid";
import { nextSteps } from "@/lib/orders";
import type { ShopOrder, ShopOrderStatus } from "@/lib/types";
import {
  cursorOf,
  getOrder,
  keepOnlyOrders,
  outboxAdd,
  outboxCounts,
  outboxDone,
  outboxRefuse,
  outboxTried,
  outboxWaiting,
  saveCursor,
  saveOrders,
} from "@/db/local";
import { bumpVersion, getSyncState, setSyncState } from "@/sync/store";

/**
 * The phone's side of the sync (D45; kheengz-laravel docs/phone-app.md; coding notes
 * `architecture/offline-first-sync-at-scale.md`). One pass at a time: first the outbox (work done on the phone, sent
 * in the order it was done, each step with its own id so a repeat is the same step), then what changed on Kheengz
 * (one probe on the server's clock, then pages by cursor, each page saved in one transaction and its cursor kept, so a
 * dropped network carries on from that page). A refusal is kept with Kheengz's reason and the record put back as
 * Kheengz has it; no network just waits for the next pass.
 */

/** The kinds this version of the app knows; others the server lists are left for a later app. */
const KNOWN = ["shop_orders"] as const;
type Kind = (typeof KNOWN)[number];

/** Rows a request: small for 2G and 3G (Letshego's choice); the API allows 2,000. */
const PAGE = 200;

type Probe = { server_time: string; kinds: string[]; changed: string[]; counts?: Record<string, number> };
type PageOf<T> = { data: T[]; next: string | null; server_time: string };

let running: Promise<void> | null = null;

function refreshCounts() {
  const { waiting, refused } = outboxCounts();
  setSyncState({ waiting, refused });
}

function markOffline() {
  const s = getSyncState();
  setSyncState({ online: false, offlineSince: s.offlineSince ?? new Date().toISOString() });
}

/** Run a pass now, or join the one running (never two at once: the notes' "two sync passes" trap). */
export function syncNow(): Promise<void> {
  running ??= pass().finally(() => {
    running = null;
  });
  return running;
}

/** Whether the first download on this phone has finished (each known kind done once). */
export function firstDownloadDone(): boolean {
  return KNOWN.every((k) => cursorOf(k)?.done === 1);
}

/**
 * The first download, before the app opens (coding notes: never half-empty screens): every known kind, with "rows of
 * rows" for the screen. Throws when there is no network; it resumes from the last page saved.
 */
export async function firstDownload(): Promise<void> {
  const probe = await api<Probe>("GET", "sync/changes");
  const kinds = KNOWN.filter((k) => probe.kinds.includes(k));
  const total = kinds.reduce((sum, k) => sum + (probe.counts?.[k] ?? 0), 0);
  let done = 0;
  setSyncState({ firstDownload: { done, total } });
  for (const kind of kinds) {
    if (cursorOf(kind)?.done === 1) continue;
    await pullKind(kind, null, probe.server_time, (n) => {
      done += n;
      setSyncState({ firstDownload: { done, total } });
    });
  }
  setSyncState({ firstDownload: null, online: true, offlineSince: null, lastSynced: new Date().toISOString() });
  bumpVersion();
}

async function pass(): Promise<void> {
  refreshCounts();
  const net = await NetInfo.fetch();
  if (net.isConnected === false) {
    markOffline();
    return;
  }
  setSyncState({ syncing: true });
  try {
    await pushOutbox();
    await pullChanges();
    setSyncState({ online: true, offlineSince: null, lastSynced: new Date().toISOString() });
  } catch (e) {
    if (e instanceof ApiError && (e.offline || e.status >= 500)) markOffline();
    else throw e;
  } finally {
    refreshCounts();
    setSyncState({ syncing: false });
    bumpVersion();
  }
}

/** Each waiting step in the order it was done. A refusal is kept with its reason; no network stops the pass. */
async function pushOutbox(): Promise<void> {
  for (const row of outboxWaiting()) {
    try {
      const result = await api<{ message: string; data: ShopOrder }>("POST", `shop-orders/${row.record_id}/status`, { body: JSON.parse(row.body) });
      saveOrders([result.data]);
      outboxDone(row.id);
    } catch (e) {
      if (!(e instanceof ApiError) || e.offline || e.status >= 500 || e.status === 429) {
        outboxTried(row.id);
        throw e instanceof ApiError ? e : new ApiError("No connection to Kheengz.", 0);
      }
      // Kheengz said no (the buyer cancelled, someone else moved it, the 24 hours ran out): keep why, and put the
      // order back as Kheengz has it.
      outboxRefuse(row.id, e.message);
      await refetchOrders([row.record_id]);
    }
    refreshCounts();
    bumpVersion();
  }
}

async function refetchOrders(ids: string[]): Promise<void> {
  const query: Record<string, string> = {};
  ids.forEach((id, i) => (query[`ids[${i}]`] = id));
  const page = await api<PageOf<ShopOrder>>("GET", "sync/shop_orders", { query });
  saveOrders(page.data);
}

/** One probe; each changed kind pulled from its own cursor; then what left reach is forgotten. */
async function pullChanges(): Promise<void> {
  const since = KNOWN.map((k) => cursorOf(k)?.server_time).filter((t): t is string => !!t).sort()[0];
  const probe = await api<Probe>("GET", "sync/changes", { query: { since } });
  for (const kind of KNOWN) {
    if (!probe.kinds.includes(kind)) continue;
    if (probe.changed.includes(kind)) await pullKind(kind, cursorOf(kind)?.server_time ?? null, probe.server_time);
  }
  const reach = await api<{ ids: string[] }>("GET", "sync/shop_orders/ids");
  keepOnlyOrders(reach.ids);
}

/** Pages of one kind since `since`, from where the last pass stopped; the kind's time moves on only at the end. */
async function pullKind(kind: Kind, since: string | null, serverTime: string, onRows?: (n: number) => void): Promise<void> {
  let after = cursorOf(kind)?.next ?? null;
  do {
    const page = await api<PageOf<ShopOrder>>("GET", `sync/${kind}`, { query: { since, after, limit: PAGE } });
    // A move waiting on this phone stays as the phone shows it until it is sent.
    const waiting = new Set(outboxWaiting().map((r) => r.record_id));
    saveOrders(page.data.filter((o) => !waiting.has(o.id)));
    after = page.next;
    saveCursor(kind, { next: after });
    onRows?.(page.data.length);
  } while (after);
  saveCursor(kind, { server_time: serverTime, next: null, done: 1 });
}

/**
 * Move an order on, from the phone, online or not: saved at once as a step with its own id and the time it was done,
 * the order shown moved, then sent by the next pass (now, when there is a network).
 */
export function moveOrder(order: ShopOrder, body: { status: ShopOrderStatus; reason?: string; rider_id?: string; rider_name?: string; rider_phone?: string }, label: string): void {
  const id = ulid();
  const at = new Date().toISOString();
  outboxAdd({ id, kind: "order_move", record_id: order.id, label, body: JSON.stringify({ ...body, id, moved_at: at }), created_at: at });
  const current = getOrder(order.id) ?? order;
  saveOrders([{ ...current, status: body.status, next: nextSteps(body.status, current.fulfilment), ...(body.rider_name ? { rider: { name: body.rider_name, phone: body.rider_phone ?? "" } } : {}) }]);
  refreshCounts();
  bumpVersion();
  void syncNow().catch(() => undefined);
}

/** Forget a refusal the person has read. */
export function dismissRefusal(id: string): void {
  outboxDone(id);
  refreshCounts();
  bumpVersion();
}
