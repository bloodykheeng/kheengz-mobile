import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Page, ShopOrder, ShopOrderStatus } from "@/lib/types";

/**
 * The orders list's tabs: each a step of the work, in the order a shop does it, with one sentence that says what is
 * in it and what to do next. The counts come from the API's `statuses` (kheengz-laravel docs/orders.md).
 */
export const ORDER_VIEWS = [
  { key: "all", label: "All", statuses: [], explain: "Every order, newest first. Tap one to see it and move it on." },
  { key: "waiting", label: "To confirm", statuses: ["Placed"], explain: "New orders, oldest first. Confirm each within 24 hours, or Kheengz cancels it and tells the buyer." },
  { key: "pack", label: "To pack", statuses: ["Confirmed"], explain: "Confirmed. Pack each one, then mark it Packed." },
  { key: "ready", label: "Ready to go", statuses: ["Packed"], explain: "Packed. Send it out with a rider, or tell the buyer it is ready to collect." },
  { key: "on-the-way", label: "On the way", statuses: ["Out for delivery", "Ready for collection"], explain: "With a rider, or waiting at the shop for the buyer. Mark it Delivered or Collected once handed over." },
  { key: "done", label: "Handed over", statuses: ["Delivered", "Collected"], explain: "Delivered or collected. Nothing more to do." },
  { key: "stopped", label: "Stopped", statuses: ["Cancelled", "Returned"], explain: "Cancelled, or came back from the buyer." },
] as const satisfies readonly { key: string; label: string; statuses: readonly ShopOrderStatus[]; explain: string }[];

export type OrderViewKey = (typeof ORDER_VIEWS)[number]["key"];

/** How many orders a view holds, from the API's count per status. */
export function countFor(view: (typeof ORDER_VIEWS)[number], statuses: Partial<Record<ShopOrderStatus, number>> | undefined): number | undefined {
  if (!statuses) return undefined;
  const all = Object.entries(statuses).filter(([s]) => s !== "Awaiting payment");
  const wanted: readonly string[] = view.statuses;
  return all.filter(([s]) => wanted.length === 0 || wanted.includes(s)).reduce((sum, [, n]) => sum + (n ?? 0), 0);
}

/** The counts on their own, for the Orders tab's badge (refreshed each minute, and whenever an order moves). */
export function useOrderCounts() {
  return useQuery({
    queryKey: ["shop-orders", "counts"],
    queryFn: () => api<Page<ShopOrder>>("GET", "shop-orders", { query: { per_page: 1 } }).then((r) => ({ waiting: r.waiting ?? 0, statuses: r.statuses ?? {} })),
    refetchInterval: 60_000,
  });
}
