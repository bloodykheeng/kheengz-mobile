import { ApiError } from "@/lib/api";
import { buyerToken, orderKey, recall, remember, setBuyerToken } from "@/market/store";
import type { BuyerOrder, CardPage, CategoryLink, CategoryPage, Fulfilment, Gateway, MarketHome, PayMethod, PlaceOption, Quote, ShopChoice, StoreProduct, StoreSectionPage, StoreShop } from "@/market/types";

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

async function request<T>(method: "GET" | "POST", path: string, options: { query?: Query; body?: unknown; number?: string } = {}): Promise<T> {
  if (!BASE) throw new ApiError("The app has no server address. Set EXPO_PUBLIC_API_URL in .env and restart Expo.", 0);
  const token = await buyerToken();
  const key = options.number ? orderKey(options.number) : null;
  let response: Response;
  try {
    response = await fetch(url(path, options.query), {
      method,
      headers: {
        Accept: "application/json",
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { "X-Buyer-Token": token } : {}),
        ...(key ? { "X-Order-Key": key } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError("No connection. Check the phone's internet and try again.", 0);
  }
  const text = await response.text().catch(() => "");
  let json: { message?: string; errors?: Record<string, string[]> } & Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    // Not JSON: the status says enough.
  }
  if (!response.ok) {
    // A confirmed phone's token that stopped working is forgotten; the next step asks again.
    if (response.status === 401 && token) await setBuyerToken(null);
    const first = json.errors ? Object.values(json.errors)[0]?.[0] : undefined;
    const message = response.status === 429 ? "Too many tries. Wait a minute, then try again." : (first ?? json.message ?? "Something went wrong. Try again.");
    throw new ApiError(message, response.status, json.errors ?? {});
  }
  return json as T;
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

export const market = {
  home: () => browse<{ data: MarketHome }>("home"),
  categories: () => browse<{ data: CategoryLink[] }>("categories"),
  category: (slug: string, page = 1, sort?: string) => browse<CategoryPage>(`categories/${encodeURIComponent(slug)}/products`, { page, sort }),
  search: (q: string, page = 1) => browse<CardPage>("search", { q, page }),
  shop: (slug: string) => browse<{ data: StoreShop }>(`shops/${encodeURIComponent(slug)}`),
  shopProducts: (slug: string, query: { section?: string; q?: string; page?: number; sort?: string }) =>
    browse<CardPage & { section: StoreSectionPage | null }>(`shops/${encodeURIComponent(slug)}/products`, query),
  product: (shop: string, product: string) => browse<{ data: StoreProduct }>(`shops/${encodeURIComponent(shop)}/products/${encodeURIComponent(product)}`),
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
