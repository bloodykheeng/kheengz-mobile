import { fetch as expoFetch } from "expo/fetch";
import { keptGet, keptSet } from "@/db/local";
import { api, ApiError, formOf, postForm } from "@/lib/api";
import { keptPagesQuery, keptQuery } from "@/lib/kept";
import { answerOf, apiBase, buyerHeaders, keptAnswer, request } from "@/market/api";
import { buyerTurn, remember, seenAt } from "@/market/store";
import type { ChatMessage, ChatPage, ChatSource, Conversation, ConversationsPage, Unsent } from "@/chat/types";

/** The two sides of a chat on the phone (D62): a buyer by their confirmed number, a shop's people by their sign-in. */

const form = (m: Unsent) =>
  formOf({ id: m.id, body: m.body, product_id: m.card?.kind === "product" ? m.card.id : undefined, shop_order_id: m.card?.kind === "order" ? m.card.id : undefined }, [
    ...m.files.map((f) => ({ field: "media[]", uri: f.uri })),
    ...(m.voice ? [{ field: "voice", uri: m.voice }] : []),
  ]);

export const buyerChat: ChatSource = {
  as: "buyer",
  messages: (id, window) => request<ChatPage>("GET", `conversations/${id}/messages`, { query: window }),
  send: async (id, message) => {
    let response: Awaited<ReturnType<typeof expoFetch>>;
    try {
      response = await expoFetch(`${apiBase()}/v1/public/conversations/${id}/messages`, { method: "POST", headers: await buyerHeaders(), body: form(message) });
    } catch {
      throw new ApiError("No connection. Check the phone's internet and try again.", 0);
    }
    return (await answerOf<{ data: ChatMessage }>(response.status, await response.text().catch(() => ""))).data;
  },
  read: (id, sequence) => request("POST", `conversations/${id}/read`, { body: { sequence } }),
  // "kept:chat...": forgotten when the number changes (market/store.ts).
  kept: <T,>(key: string) => {
    const row = seenAt<T>(`kept:${key}`);
    return row ? { data: row.body, at: row.at } : null;
  },
  keep: (key, value) => remember(`kept:${key}`, value),
};

export const shopChat: ChatSource = {
  as: "shop",
  messages: (id, window) => api<ChatPage>("GET", `conversations/${id}/messages`, { query: window }),
  send: async (id, message) => (await postForm<{ data: ChatMessage }>(`conversations/${id}/messages`, form(message))).data,
  read: (id, sequence) => api("POST", `conversations/${id}/read`, { body: { sequence } }),
  kept: keptGet,
  keep: keptSet,
};

export const buyerChats = {
  list: () => keptAnswer(`chats:${buyerTurn()}`, () => request<ConversationsPage>("GET", "conversations")).query,
  unread: () => keptAnswer(`chat-unread:${buyerTurn()}`, async () => (await request<{ data: { unread: number } }>("GET", "conversations/unread")).data.unread).query,
  /** The chat with a shop, or with Kheengz when none is given: the same one every time. */
  open: (shop: string | null) => keptAnswer(`chat-open:${buyerTurn()}:${shop ?? "kheengz"}`, async () => (await request<{ data: Conversation }>("POST", "conversations", { body: shop ? { shop } : {} })).data).query,
};

export type Box = "Buyers" | "Kheengz";
export const shopChats = {
  list: (box: Box) => keptPagesQuery(["chats", box], (page) => api<ConversationsPage>("GET", "conversations", { query: { box, page } })),
  unread: () => keptQuery(["chat-unread"], async () => (await api<{ data: Partial<Record<Box, number>> }>("GET", "conversations/unread")).data),
  support: async (shopId: string) => (await api<{ data: Conversation }>("POST", `shops/${shopId}/support`)).data,
};
