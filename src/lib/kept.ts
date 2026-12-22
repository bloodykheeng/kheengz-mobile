import type { InfiniteData, QueryKey } from "@tanstack/react-query";
import { keptGet, keptSet } from "@/db/local";

/**
 * Screens that show what only Kheengz can answer (Home's figures, the notifications, the riders) open with Kheengz's
 * last answer at once, read from the phone as the screen is drawn, then ask Kheengz behind it and redraw only if the
 * answer changed. Nothing on screen waits for the network; a skeleton is only for a question never answered on this
 * phone (Letshego's lesson, coding-notes flutter/offline-first-data-flow-drift.md: "it should be like WhatsApp: you
 * open a chat and things are already there"). The orders and products are the phone's own copy and need none of this.
 *
 * Use: `useQuery({ ...keptQuery(["overview", from, to], () => api(...)), refetchInterval })`. The kept answers live in
 * the shop's database (`kept`), so a sign-out clears them with the rest.
 */
export function keptQuery<T>(queryKey: QueryKey, fetch: () => Promise<T>) {
  const key = JSON.stringify(queryKey);
  let kept: { data: T; at: number } | null | undefined;
  const read = () => (kept === undefined ? (kept = keptGet<T>(key)) : kept);
  return {
    queryKey,
    queryFn: async () => {
      const data = await fetch();
      keptSet(key, data);
      return data;
    },
    // Called by React Query only when it holds nothing for this question yet (the first open since the app started).
    initialData: (): T | undefined => read()?.data,
    // When the kept answer came, so it is asked again at once when older than the client's staleTime.
    initialDataUpdatedAt: () => read()?.at,
  };
}

/** The same for a list read a page at a time: the first page is kept and opens at once. */
export function keptPagesQuery<P>(queryKey: QueryKey, fetchPage: (page: number) => Promise<P>) {
  const key = JSON.stringify(queryKey);
  let kept: { data: P; at: number } | null | undefined;
  const read = () => (kept === undefined ? (kept = keptGet<P>(key)) : kept);
  return {
    queryKey,
    initialPageParam: 1,
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const data = await fetchPage(pageParam);
      if (pageParam === 1) keptSet(key, data);
      return data;
    },
    initialData: (): InfiniteData<P, number> | undefined => {
      const first = read();
      return first ? { pages: [first.data], pageParams: [1] } : undefined;
    },
    initialDataUpdatedAt: () => read()?.at,
  };
}
