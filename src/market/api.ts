import type { InfiniteData } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { buyerToken, orderKey, recall, remember, seenAt, setBuyerToken } from "@/market/store";
import type { BuyerOrder, CardPage, CategoryLink, CategoryPage, Fulfilment, Gateway, MarketHome, PageMeta, PayMethod, PlaceOption, Quote, ShopChoice, Sort, StoreProduct, StoreSectionPage, StoreShop } from "@/market/types";

/**
 * The marketplace from the phone (D46): the same public API the website reads (`/v1/public/...`), with no sign-in.
 * Browsing keeps a copy of every page it got, so what was seen opens offline, marked as such; buying needs the network
 * (said plainly). A buyer sends the key of an order placed on this phone (X-Order-Key, D47), or the token of a phone
 * they confirmed (X-Buyer-Token, D40) to list every order of it.
 */

const BASE = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");
type Query = Record<string, string | number | undefined | null>;

function url(path: string, query: Query = {}): string {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  });
  return `${BASE}/v1/public/${path}${params.size ? `?${params}` : ""}`;
}

/** The API's address and what says who is asking, for a post with files (market/feedback.ts). */
export const apiBase = () => {
  if (!BASE) throw new ApiError("The app has no server address. Set EXPO_PUBLIC_API_URL in .env and restart Expo.", 0);
  return BASE;
};
export async function buyerHeaders(number?: string): Promise<Record<string, string>> {
  const token = await buyerToken();
  const key = number ? orderKey(number) : null;
  return { Accept: "application/json", ...(token ? { "X-Buyer-Token": token } : {}), ...(key ? { "X-Order-Key": key } : {}) };
}

/** The API's answer read: the JSON, or an ApiError in its own words. A phone's token it no longer takes is forgotten. */
export async function answerOf<T>(status: number, text: string): Promise<T> {
  let json: { message?: string; errors?: Record<string, string[]> } & Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    // Not JSON: the status says enough.
  }
  if (status < 200 || status >= 300) {
    if (status === 401 && (await buyerToken())) await setBuyerToken(null);
    const first = json.errors ? Object.values(json.errors)[0]?.[0] : undefined;
    const message = status === 429 ? "Too many tries. Wait a minute, then try again." : status === 413 ? "The files are too big together. Send fewer." : (first ?? json.message ?? "Something went wrong. Try again.");
    throw new ApiError(message, status, json.errors ?? {});
  }
  return json as T;
}

export async function request<T>(method: "GET" | "POST" | "DELETE", path: string, options: { query?: Query; body?: unknown; number?: string } = {}): Promise<T> {
  apiBase();
  let response: Response;
  try {
    response = await fetch(url(path, options.query), {
      method,
      headers: { ...(await buyerHeaders(options.number)), ...(options.body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError("No connection. Check the phone's internet and try again.", 0);
  }
  return answerOf<T>(response.status, await response.text().catch(() => ""));
}

/** A page to look at: fresh when online (and kept), the kept copy when offline (`offline: true`). */
export async function browse<T>(path: string, query: Query = {}): Promise<{ data: T; offline: boolean }> {
  const address = url(path, query);
  try {
    const data = await request<T>("GET", path, { query });
    remember(address, data);
    return { data, offline: false };
  } catch (e) {
    const kept = e instanceof ApiError && e.offline ? recall<T>(address) : null;
    if (kept) return { data: kept, offline: true };
    throw e;
  }
}

export type Browsed<T> = { data: T; offline: boolean };

/**
 * A page's query (`useQuery(market.home())`): it opens at once with the copy kept from last time, read from the phone
 * as the screen is drawn, and asks Kheengz behind it; the screen redraws only if the answer differs. Only a page never
 * seen on this phone waits for the network (Letshego's lesson, coding-notes flutter/offline-first-data-flow-drift.md:
 * nothing on screen waits for the network).
 */
export function pageQuery<T>(path: string, query: Query = {}) {
  const address = url(path, query);
  let kept: { body: T; at: number } | null | undefined;
  const read = () => (kept === undefined ? (kept = seenAt<T>(address)) : kept);
  return {
    queryKey: ["market", address],
    queryFn: () => browse<T>(path, query),
    // Read only when React Query holds nothing for this page yet (the first open since the app started).
    initialData: (): Browsed<T> | undefined => {
      const k = read();
      return k ? { data: k.body, offline: false } : undefined;
    },
    initialDataUpdatedAt: () => read()?.at,
  };
}

/** The same for a list read a page at a time (`useInfiniteQuery`): its first page is kept and opens at once. */
export function pagesQuery<T extends { meta: PageMeta }>(path: string, query: Query = {}) {
  const first = url(path, { ...query, page: 1 });
  let kept: { body: T; at: number } | null | undefined;
  const read = () => (kept === undefined ? (kept = seenAt<T>(first)) : kept);
  return {
    queryKey: ["market", url(path, query), "pages"],
    initialPageParam: 1,
    queryFn: ({ pageParam }: { pageParam: number }) => browse<T>(path, { ...query, page: pageParam }),
    getNextPageParam: (last: Browsed<T>) => (last.data.meta.current_page < last.data.meta.last_page ? last.data.meta.current_page + 1 : undefined),
    initialData: (): InfiniteData<Browsed<T>, number> | undefined => {
      const k = read();
      return k ? { pages: [{ data: k.body, offline: false }], pageParams: [1] } : undefined;
    },
    initialDataUpdatedAt: () => read()?.at,
  };
}

/**
 * An answer only this buyer's phone asks for (an order, every order of their number), kept in the buyer's own file
 * (market.db) and shown at once next time, then asked again behind it.
 */
export function keptAnswer<T>(key: string, fetch: () => Promise<T>) {
  const address = `kept:${key}`;
  let kept: { body: T; at: number } | null | undefined;
  const read = () => (kept === undefined ? (kept = seenAt<T>(address)) : kept);
  return {
    query: {
      queryKey: ["market", address],
      queryFn: async () => {
        const data = await fetch();
        remember(address, data);
        return data;
      },
      initialData: (): T | undefined => read()?.body,
      initialDataUpdatedAt: () => read()?.at,
    },
    /** Keeps an answer the screen got another way (a payment, a cancel), so the next open shows it. */
    keep: (data: T) => remember(address, data),
  };
}

const enc = encodeURIComponent;

/** Newest is what the API gives unasked: left out, so the page kept from before sorting came is the same page. */
const plain = (sort?: Sort) => (sort === "newest" ? undefined : sort);

export const market = {
  home: () => pageQuery<{ data: MarketHome }>("home"),
  categories: () => pageQuery<{ data: CategoryLink[] }>("categories"),
  category: (slug: string, sort?: Sort, chosen: Record<string, string[]> = {}) =>
    pagesQuery<CategoryPage>(`categories/${enc(slug)}/products`, { sort: plain(sort), ...Object.fromEntries(Object.entries(chosen).map(([id, choices]) => [`filter[${id}]`, choices.join(",")])) }),
  /** Every shop's products by name, or one shop's. */
  search: (q: string, sort?: Sort, shop?: string) => pagesQuery<CardPage>(shop ? `shops/${enc(shop)}/products` : "search", { q, sort: plain(sort) }),
  shop: (slug: string) => pageQuery<{ data: StoreShop }>(`shops/${enc(slug)}`),
  shopProducts: (slug: string, query: { section?: string; q?: string; sort?: Sort } = {}) =>
    pagesQuery<CardPage & { section: StoreSectionPage | null }>(`shops/${enc(slug)}/products`, { ...query, sort: plain(query.sort) }),
  product: (shop: string, product: string) => pageQuery<{ data: StoreProduct }>(`shops/${enc(shop)}/products/${enc(product)}`),
};

export interface PlaceInput {
  checkout_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  delivery_area_id: string | null;
  street: string | null;
  directions: string | null;
  note: string | null;
  lines: { variant_id: string; quantity: string }[];
  shops: Record<string, { fulfilment: Fulfilment | null; payment_method: PayMethod }>;
  source: string;
  gateway: Gateway | null;
  pay_phone: string | null;
}

export const buying = {
  places: async (search: string, page = 1) => request<{ data: PlaceOption[]; meta: { current_page: number; last_page: number; total: number } }>("GET", "delivery-areas", { query: { search, page } }),
  quote: async (lines: { variant_id: string; quantity: string }[], areaId: string | null, shops: Record<string, ShopChoice>) =>
    (await request<{ data: Quote }>("POST", "checkout/quote", { body: { lines, delivery_area_id: areaId, shops } })).data,
  place: async (input: PlaceInput) => request<{ message: string; data: BuyerOrder; payment_error: string | null }>("POST", "orders", { body: input }),
  show: async (number: string) => (await request<{ data: BuyerOrder }>("GET", `orders/${encodeURIComponent(number)}`, { number })).data,
  pay: async (number: string, gateway: Gateway | null, payPhone: string | null) =>
    (await request<{ data: BuyerOrder }>("POST", `orders/${encodeURIComponent(number)}/pay`, { body: { gateway, pay_phone: payPhone }, number })).data,
  /** The sandbox phone (PAYMENT_DRIVER=sandbox): no money moves. */
  sandbox: async (number: string, paymentId: string, outcome: "approve" | "decline") =>
    (await request<{ data: BuyerOrder }>("POST", `orders/${encodeURIComponent(number)}/payments/${paymentId}/sandbox`, { body: { outcome }, number })).data,
  cancel: async (number: string, sequence: number, reason: string | null) =>
    (await request<{ data: BuyerOrder }>("POST", `orders/${encodeURIComponent(number)}/parts/${sequence}/cancel`, { body: { reason }, number })).data,
  track: async (phone: string, number: string) => (await request<{ data: BuyerOrder }>("POST", "orders/track", { body: { phone, number } })).data,
  mine: async (page: number) => request<{ data: BuyerOrder[]; meta: { total: number; current_page: number; last_page: number } }>("GET", "orders", { query: { page } }),
  startCode: async (phone: string) => (await request<{ data: { token: string; sent_to: string } }>("POST", "phone-codes", { body: { phone } })).data,
  confirmCode: async (codeToken: string, code: string) => {
    const data = (await request<{ data: { buyer_token: string } }>("POST", `phone-codes/${codeToken}/confirm`, { body: { code } })).data;
    await setBuyerToken(data.buyer_token);
  },
};
