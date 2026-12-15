import type { SaleProduct, SaleVariant } from "@/lib/types";

/**
 * Stock on the phone (plan step 3; kheengz-laravel `StockLedger`, docs/stock.md): the changes a shop's person makes by
 * hand, in the shop's words ("Add stock", bloodykheeng, 14 Dec 2026), and how each moves the phone's figures at once,
 * before Kheengz confirms it. Quantities in thousandths, as the API keeps them.
 */

export type StockAction = "add" | "count" | "damaged" | "move";

/** The API's reason for each action and its choice (`StockMovementReason`; Moved is written as two movements). */
export type StockReason = "Received" | "Returned" | "Counted" | "Damaged" | "Moved";

export const ACTIONS: { value: StockAction; label: string; detail: string }[] = [
  { value: "add", label: "Add stock", detail: "A new delivery, or something a buyer brought back." },
  { value: "count", label: "Count", detail: "Say how many are on the shelf now; the difference is recorded." },
  { value: "damaged", label: "Damaged", detail: "Broken, spoilt or lost: taken off the shelf." },
  { value: "move", label: "Move", detail: "From one place to another." },
];

/** Why stock is added. */
export const ADD_REASONS: { value: Extract<StockReason, "Received" | "Returned">; label: string }[] = [
  { value: "Received", label: "A new delivery" },
  { value: "Returned", label: "A buyer brought it back" },
];

const milli = (q: string | null | undefined) => Math.round(Number(q ?? 0) * 1000);
const fromMilli = (m: number) => String(m / 1000);

/** Free = on hand minus held, over every place. */
export function freeMilli(variant: SaleVariant): number {
  return variant.levels.reduce((sum, l) => sum + milli(l.on_hand) - milli(l.reserved), 0);
}

/** The state a kind is in: none free, running low (at or below its mark), fine, or not counted. */
export function stateOf(variant: SaleVariant): "out" | "low" | "ok" | "untracked" {
  if (!variant.track_stock) return "untracked";
  const free = variant.free !== null ? milli(variant.free) : freeMilli(variant);
  if (free <= 0) return "out";
  if (variant.low_stock_at !== null && free <= milli(variant.low_stock_at)) return "low";
  return "ok";
}

/** A product's state: its worst kind (out before low before fine). */
export function productState(product: SaleProduct): "out" | "low" | "ok" | "untracked" {
  const states = product.variants.map(stateOf);
  if (states.includes("out")) return "out";
  if (states.includes("low")) return "low";
  return states.every((s) => s === "untracked") ? "untracked" : "ok";
}

export interface StockChange {
  variantId: string;
  reason: StockReason;
  quantity: string;
  locationId: string;
  toLocationId?: string;
}

/**
 * The product as it will be once Kheengz takes the change: the place's on hand moved (a count sets it), free and the
 * total worked out again. Shown at once on the phone; the next sync brings Kheengz's own figures.
 */
export function applyChange(product: SaleProduct, change: StockChange): SaleProduct {
  const q = milli(change.quantity);
  const variants = product.variants.map((v) => {
    if (v.id !== change.variantId) return v;
    const levels = [...v.levels];
    const at = (locationId: string) => {
      let i = levels.findIndex((l) => l.location_id === locationId);
      if (i < 0) {
        levels.push({ location_id: locationId, on_hand: "0", reserved: "0" });
        i = levels.length - 1;
      }
      return i;
    };
    const shift = (locationId: string, by: number, setTo?: number) => {
      const i = at(locationId);
      const next = setTo ?? milli(levels[i].on_hand) + by;
      levels[i] = { ...levels[i], on_hand: fromMilli(Math.max(0, next)) };
    };
    if (change.reason === "Received" || change.reason === "Returned") shift(change.locationId, q);
    if (change.reason === "Damaged") shift(change.locationId, -q);
    if (change.reason === "Counted") shift(change.locationId, 0, q);
    if (change.reason === "Moved" && change.toLocationId) {
      shift(change.locationId, -q);
      shift(change.toLocationId, q);
    }
    const onHand = levels.reduce((sum, l) => sum + milli(l.on_hand), 0);
    const updated = { ...v, levels, on_hand: fromMilli(onHand) };
    return { ...updated, free: fromMilli(Math.max(0, freeMilli(updated))) };
  });
  return { ...product, variants };
}

/** How many of a kind are on hand at a place. */
export function onHandAt(variant: SaleVariant, locationId: string): number {
  return milli(variant.levels.find((l) => l.location_id === locationId)?.on_hand);
}

/** How many of a kind are free at a place (on hand minus held). */
export function freeAt(variant: SaleVariant, locationId: string): number {
  const level = variant.levels.find((l) => l.location_id === locationId);
  return level ? milli(level.on_hand) - milli(level.reserved) : 0;
}

export const words = (m: number) => String(m / 1000);

/** A product's status as the shop reads it (the API's `ProductStatus`). */
export const STATUS_LABEL: Record<string, string> = { Draft: "Draft", Active: "On sale", Hidden: "Hidden" };
