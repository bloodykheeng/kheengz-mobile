import { useSyncExternalStore } from "react";
import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import type { CartLine } from "@/market/types";

/**
 * The buyer's side kept on the phone (D46, D47), in its own file so signing out of a shop never touches it: the cart,
 * the orders placed on this phone with each one's key, the pages already seen (browsing them keeps working offline),
 * and, when the buyer confirmed their phone once, the token that lists every order of it (kept in the phone's secure
 * store, as the shop sign-in is).
 */

let opened: SQLiteDatabase | null = null;

function db(): SQLiteDatabase {
  if (opened) return opened;
  opened = openDatabaseSync("market.db");
  opened.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS seen (url TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL, saved_at TEXT NOT NULL);
  `);
  return opened;
}

function kvGet<T>(key: string, fallback: T): T {
  const row = db().getFirstSync<{ value: string }>("SELECT value FROM kv WHERE key = ?", [key]);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

function kvSet(key: string, value: unknown): void {
  db().runSync("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, JSON.stringify(value)]);
}

// ── What changed, for the screens that show it ───────────────────────────────

const listeners = new Set<() => void>();
let version = 0;
function changed() {
  version++;
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const cache = new Map<string, { v: number; value: unknown }>();

/** What `read` gives, read again only when the cart, the orders or the token changed (`key` names the read). */
export function useMarketRead<T>(key: string, read: () => T): T {
  return useSyncExternalStore(subscribe, () => {
    const hit = cache.get(key);
    if (hit && hit.v === version) return hit.value as T;
    const value = read();
    cache.set(key, { v: version, value });
    return value;
  });
}

// ── Pages already seen (D46: browsing what was seen works offline) ───────────

export function remember(url: string, body: unknown): void {
  db().runSync("INSERT INTO seen (url, body, saved_at) VALUES (?, ?, ?) ON CONFLICT(url) DO UPDATE SET body = excluded.body, saved_at = excluded.saved_at", [url, JSON.stringify(body), new Date().toISOString()]);
  // Keep the last 300 pages.
  db().runSync("DELETE FROM seen WHERE url NOT IN (SELECT url FROM seen ORDER BY saved_at DESC LIMIT 300)");
}

export function recall<T>(url: string): T | null {
  return seenAt<T>(url)?.body ?? null;
}

/** A page kept from last time with when it came (ms), so a screen opens with it at once (market/api.ts `pageQuery`). */
export function seenAt<T>(url: string): { body: T; at: number } | null {
  const row = db().getFirstSync<{ body: string; saved_at: string }>("SELECT body, saved_at FROM seen WHERE url = ?", [url]);
  if (!row) return null;
  try {
    return { body: JSON.parse(row.body) as T, at: Date.parse(row.saved_at) };
  } catch {
    return null;
  }
}

// ── What a tapped tile already showed, handed to the page it opens (its first frame is not empty) ──

const glimpses = new Map<string, unknown>();

export function setGlimpse(key: string, value: unknown): void {
  glimpses.set(key, value);
  // A handful is enough: only the page being opened reads it.
  if (glimpses.size > 50) glimpses.delete(glimpses.keys().next().value as string);
}

export function glimpse<T>(key: string): T | null {
  return (glimpses.get(key) as T | undefined) ?? null;
}

// ── The cart ─────────────────────────────────────────────────────────────────

export function cart(): CartLine[] {
  return kvGet<CartLine[]>("cart", []);
}

/** Adds to a line already there, or a new line at the top. */
export function addToCart(line: CartLine): void {
  const lines = cart();
  const at = lines.findIndex((l) => l.variant_id === line.variant_id);
  if (at >= 0) lines[at] = { ...lines[at], quantity: String(Number(lines[at].quantity) + Number(line.quantity)) };
  else lines.unshift(line);
  kvSet("cart", lines);
  changed();
}

export function setCartQuantity(variantId: string, quantity: string): void {
  kvSet("cart", cart().map((l) => (l.variant_id === variantId ? { ...l, quantity } : l)));
  changed();
}

export function removeFromCart(variantIds: string[]): void {
  kvSet("cart", cart().filter((l) => !variantIds.includes(l.variant_id)));
  changed();
}

export const cartCount = () => cart().length;

// ── Orders placed on this phone (D47: each one's key opens it) ───────────────

export interface PlacedHere {
  number: string;
  key: string;
  placed_at: string;
  total: number;
  shops: string;
}

export function placedHere(): PlacedHere[] {
  return kvGet<PlacedHere[]>("placed", []);
}

export function rememberOrder(order: PlacedHere): void {
  kvSet("placed", [order, ...placedHere().filter((o) => o.number !== order.number)].slice(0, 100));
  changed();
}

export const orderKey = (number: string) => placedHere().find((o) => o.number === number)?.key ?? null;

// ── The buyer's name and phone, to fill checkout next time (typed by them, on their own phone) ──

export interface BuyerDetails {
  name: string;
  phone: string;
  email: string;
  area: { id: string; label: string } | null;
  street: string;
  directions: string;
}

export const buyerDetails = (): BuyerDetails | null => kvGet<BuyerDetails | null>("buyer", null);
export const saveBuyerDetails = (details: BuyerDetails) => kvSet("buyer", details);

/** Said somewhere else in the app (a number confirmed, a name on a comment): checkout need not ask for it again. */
export function knowBuyer(said: { name?: string; phone?: string; email?: string }): void {
  const now = buyerDetails();
  saveBuyerDetails({
    name: now?.name || said.name || "",
    phone: now?.phone || said.phone || "",
    email: now?.email || said.email || "",
    area: now?.area ?? null,
    street: now?.street ?? "",
    directions: now?.directions ?? "",
  });
}

/** Where this phone's orders were delivered, the latest first: home, work, a parent's. Typed once, tapped after. */
export type SavedPlace = { area: { id: string; label: string }; street: string; directions: string };
const samePlace = (a: SavedPlace, b: SavedPlace) => a.area.id === b.area.id && a.street.trim().toLowerCase() === b.street.trim().toLowerCase();

export function savedPlaces(): SavedPlace[] {
  const last = buyerDetails();
  // Before places were kept, the last delivery's was all there was.
  return kvGet<SavedPlace[]>("places", last?.area && last.street ? [{ area: last.area, street: last.street, directions: last.directions }] : []);
}
export function savePlace(place: SavedPlace): void {
  kvSet("places", [place, ...savedPlaces().filter((x) => !samePlace(x, place))]);
  changed();
}
export function forgetPlace(place: SavedPlace): void {
  kvSet("places", savedPlaces().filter((x) => !samePlace(x, place)));
  changed();
}

// ── Which side the app was last on (D46: it opens where you left it) ─────────

export type Side = "market" | "shop";
export const lastSide = (): Side => kvGet<Side>("side", "market");
export const setSide = (side: Side) => kvSet("side", side);

// ── A confirmed phone (D40): lists every order of it ─────────────────────────

const TOKEN_KEY = "kheengz.buyer-token";

export const buyerToken = () => SecureStore.getItemAsync(TOKEN_KEY);
export async function setBuyerToken(token: string | null): Promise<void> {
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
  // The messages belong to the number, not to whoever holds this phone next.
  db().runSync("DELETE FROM seen WHERE url LIKE 'kept:chat%'");
  kvSet("buyer-turn", buyerTurn() + 1);
  setBuyerConfirmed(!!token);
}

/** Goes up each time a number is confirmed or left: part of the key of what is that number's own (src/chat). */
export const buyerTurn = () => kvGet<number>("buyer-turn", 0);

/**
 * Whether a phone is confirmed, read at once (the token itself is in the secure store, which answers only later): the
 * Orders tab draws the right half in its first frame, not the "confirm your number" form for a moment first.
 */
export const buyerConfirmed = () => kvGet<boolean>("buyer-confirmed", false);
export function setBuyerConfirmed(confirmed: boolean): void {
  if (buyerConfirmed() === confirmed) return;
  kvSet("buyer-confirmed", confirmed);
  changed();
}
