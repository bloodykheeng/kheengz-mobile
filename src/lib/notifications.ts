import { useQuery, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { keptGet, keptSet } from "@/db/local";
import { keptQuery } from "@/lib/kept";
import type { Page } from "@/lib/types";

/** A notice as `GET v1/notifications` sends it (App\Notifications\KheengzNotification::toArray). */
export interface Notice {
  id: string;
  kind: "info" | "success" | "warning" | "danger" | string;
  title: string;
  body: string;
  /** The website's page for it ("/dashboard/orders/<id>"): the app opens its own screen for the ones it has. */
  link: string | null;
  read_at: string | null;
  created_at: string;
}

/**
 * Notices read on this phone and not yet told to Kheengz (read offline, or the call failed). Without this mark the
 * next refresh would put Kheengz's copy back, still unread, and the bell's count would come back (Letshego, 16 Dec 2026:
 * coding-notes flutter/offline-first-data-flow-drift.md "Server-owned lists the phone changes offline").
 */
interface UnsentReads {
  ids: string[];
  all: boolean;
}
const UNSENT_KEY = "notifications:unsent-read";
const unsent = (): UnsentReads => keptGet<UnsentReads>(UNSENT_KEY)?.data ?? { ids: [], all: false };
const setUnsent = (value: UnsentReads) => keptSet(UNSENT_KEY, value);

/** A refusal Kheengz will repeat (gone, not this person's): the mark is dropped. No network or a server fault: kept. */
const settled = (e: unknown) => e instanceof ApiError && !e.offline && e.status >= 400 && e.status < 500;

/** Sends the reads not yet sent, before the list or the count is asked for. Never throws: one bad notice holds nothing back. */
export async function sendUnsentReads(): Promise<void> {
  const marks = unsent();
  if (!marks.all && marks.ids.length === 0) return;
  if (marks.all) {
    try {
      await api("POST", "notifications/read-all");
      return setUnsent({ ids: [], all: false });
    } catch (e) {
      if (!settled(e)) return;
      marks.all = false;
    }
  }
  const left = [...marks.ids];
  for (const id of marks.ids) {
    try {
      await api("POST", `notifications/${id}/read`);
      left.splice(left.indexOf(id), 1);
    } catch (e) {
      if (settled(e)) left.splice(left.indexOf(id), 1);
      else break;
    }
  }
  setUnsent({ ids: left, all: false });
}

/** Kheengz's copy with this phone's reads on top, so a notice read offline stays read. */
export function withUnsentReads(items: Notice[]): Notice[] {
  const marks = unsent();
  if (!marks.all && marks.ids.length === 0) return items;
  const now = new Date().toISOString();
  return items.map((n) => (!n.read_at && (marks.all || marks.ids.includes(n.id)) ? { ...n, read_at: now } : n));
}

export const LIST_KEY = ["notifications", "list"] as const;
export const UNREAD_KEY = ["notifications", "unread"] as const;

/**
 * How many are unread, for the bell: the last count kept on the phone at once, refreshed each minute, less the ones
 * read here and not yet sent.
 */
export function useUnreadCount() {
  return useQuery({
    ...keptQuery(UNREAD_KEY, async () => {
      await sendUnsentReads();
      const n = (await api<{ unread_count: number }>("GET", "notifications/unread-count")).unread_count;
      const marks = unsent();
      return marks.all ? 0 : Math.max(0, n - marks.ids.length);
    }),
    refetchInterval: 60_000,
  });
}

/** One page of the list, the reads not yet sent sent first and laid over it. */
export async function noticesPage(page: number): Promise<Page<Notice>> {
  if (page === 1) await sendUnsentReads();
  const answer = await api<Page<Notice>>("GET", "notifications", { query: { page, per_page: 20 } });
  return { ...answer, data: withUnsentReads(answer.data) };
}

/**
 * Read on this phone: shown read at once (and the bell one fewer), told to Kheengz now, or kept with a mark until the
 * network is back. `id` null: every notice.
 */
export async function markRead(queryClient: QueryClient, id: string | null): Promise<void> {
  const now = new Date().toISOString();
  queryClient.setQueryData<InfiniteData<Page<Notice>, number>>(LIST_KEY, (old) =>
    old ? { ...old, pages: old.pages.map((pg) => ({ ...pg, data: pg.data.map((n) => (id === null || n.id === id) && !n.read_at ? { ...n, read_at: now } : n) })) } : old,
  );
  queryClient.setQueryData<number>(UNREAD_KEY, (n) => (id === null ? 0 : Math.max(0, (n ?? 1) - 1)));
  // The copies the next start opens with say the same (one owner: what is on screen is what is kept).
  const first = queryClient.getQueryData<InfiniteData<Page<Notice>, number>>(LIST_KEY)?.pages[0];
  if (first) keptSet(JSON.stringify(LIST_KEY), first);
  const count = queryClient.getQueryData<number>(UNREAD_KEY);
  if (count !== undefined) keptSet(JSON.stringify(UNREAD_KEY), count);
  try {
    await api("POST", id === null ? "notifications/read-all" : `notifications/${id}/read`);
  } catch (e) {
    if (settled(e)) return;
    const marks = unsent();
    setUnsent(id === null ? { ids: [], all: true } : { ...marks, ids: marks.ids.includes(id) ? marks.ids : [...marks.ids, id] });
  }
}

/** The order a notice is about, when the app has a screen for it ("/dashboard/orders/<id>"); null otherwise. */
export function orderOf(notice: Notice): string | null {
  return notice.link?.match(/^\/dashboard\/orders\/([0-9a-z]{26})/i)?.[1]?.toLowerCase() ?? null;
}

/** The chat a notice is about ("/dashboard/messages?chat=<id>"); null otherwise. */
export function chatOf(notice: Notice): string | null {
  return notice.link?.match(/^\/dashboard\/messages\?chat=([0-9a-z]{26})/i)?.[1]?.toLowerCase() ?? null;
}

export function openOrder(id: string): void {
  router.push({ pathname: "/orders/[id]", params: { id } });
}
