import type { Picked } from "@/market/feedback";
import type { Media, MediaLimits, PageMeta, ShopOrderStatus } from "@/market/types";

/** Messages (workspace D62), as kheengz-laravel serves them and the website reads them (services/types/chat.ts). */

export interface Conversation {
  id: string;
  kind: "Shop" | "Support";
  side: "Asker" | "Answerer";
  with: { type: "Buyer" | "Shop" | "Kheengz"; name: string | null; slug: string | null; logo_url: string | null; colour: string | null; phone: string | null };
  shop: { id: string; name: string } | null;
  last: { gist: string; mine: boolean; at: string; sequence: number } | null;
  last_sequence: number;
  read_sequence: number;
  /** Up to here the other side has seen: the ticks. */
  their_read_sequence: number;
  unread: number;
}

export interface ChatMessage {
  id: string;
  sequence: number;
  mine: boolean;
  by: string | null;
  body: string | null;
  media: (Omit<Media, "kind"> & { kind: "Photo" | "Video" | "Voice" })[];
  product: { name: string; slug: string; shop_slug: string; photo_url: string | null; price: number } | null;
  order: { id: string; reference: string; number: string; status: ShopOrderStatus; total: number } | null;
  created_at: string;
}

export type ChatLimits = MediaLimits & { voice_seconds: number };

export interface ChatPage {
  conversation: Conversation;
  data: ChatMessage[];
  more: boolean;
  limits: ChatLimits;
}

export interface ConversationsPage {
  data: Conversation[];
  meta: PageMeta;
}

/** What the next message is about, sent with it. */
export interface Card {
  kind: "product" | "order";
  id: string;
  label: string;
}

/** Written on this phone and not with Kheengz yet: its id is made here, so sent twice it is still one message. */
export interface Unsent {
  id: string;
  body: string;
  files: Picked[];
  voice: string | null;
  card: Card | null;
  at: string;
  /** Kheengz refused it, in its words. None: it goes by itself when the network is there. */
  refused?: string;
}

/** Where a chat's messages come from and go: the buyer's API, or the signed-in shop's. */
export interface ChatSource {
  as: "buyer" | "shop";
  messages: (id: string, window: { before?: number; after?: number }) => Promise<ChatPage>;
  send: (id: string, message: Unsent) => Promise<ChatMessage>;
  read: (id: string, sequence: number) => Promise<unknown>;
  /** What the phone kept, so a chat opens complete and what is unsent outlives the app. */
  kept: <T>(key: string) => { data: T; at: number } | null;
  keep: (key: string, value: unknown) => void;
}
