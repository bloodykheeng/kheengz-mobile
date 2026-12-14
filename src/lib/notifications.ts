import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { api } from "@/lib/api";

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

/** How many are unread, for the bell; refreshed each minute and after reading. */
export function useUnreadCount() {
  return useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => api<{ unread_count: number }>("GET", "notifications/unread-count").then((r) => r.unread_count),
    refetchInterval: 60_000,
  });
}

/** The order a notice is about, when the app has a screen for it ("/dashboard/orders/<id>"); null otherwise. */
export function orderOf(notice: Notice): string | null {
  return notice.link?.match(/^\/dashboard\/orders\/([0-9a-z]{26})/i)?.[1]?.toLowerCase() ?? null;
}

export function openOrder(id: string): void {
  router.push({ pathname: "/orders/[id]", params: { id } });
}
