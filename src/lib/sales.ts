import type { OrderChannel, RecordedPayment, SaleVariant } from "@/lib/types";

/**
 * The arithmetic of a sale the shop records (D49), the same as the API's (kheengz-laravel `ProductVariant::unitPriceFor`,
 * `RecordedOrders`): quantities in thousandths, a line's price the cheapest quantity break it reaches (never above the
 * listed price), totals in whole shillings. The API works them out again when the sale arrives.
 */

/** "1.5" to 1500 thousandths; anything not a quantity to 0. */
export function toMilli(quantity: string): number {
  const n = Number(quantity);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : 0;
}

/** The listed price for this many, with the quantity breaks. */
export function unitPriceFor(variant: SaleVariant, quantity: string): number {
  const milli = toMilli(quantity);
  const breaks = variant.price_breaks.filter((b) => toMilli(b.min_quantity) <= milli).map((b) => b.unit_price);
  return breaks.length ? Math.min(variant.price, ...breaks) : variant.price;
}

export function lineTotal(unitPrice: number, quantity: string): number {
  return Math.round((unitPrice * toMilli(quantity)) / 1000);
}

/** How each way of coming reads, and what it asks for. */
export const CHANNELS: { value: Exclude<OrderChannel, "Marketplace">; label: string; detail: string }[] = [
  { value: "Walk-in", label: "Walk-in", detail: "Bought at the shop and taken now. No commission." },
  { value: "Phone call", label: "Phone call", detail: "Ordered by calling the shop. Delivered or collected later." },
  { value: "WhatsApp", label: "WhatsApp", detail: "Ordered on WhatsApp. Delivered or collected later." },
];

/** The ways a recorded sale is paid: a walk-in there and then; an order also on delivery or collection. */
export function paymentsFor(channel: Exclude<OrderChannel, "Marketplace">, collect: boolean): { value: RecordedPayment; label: string }[] {
  const paid: { value: RecordedPayment; label: string }[] = [
    { value: "Cash", label: channel === "Walk-in" ? "Cash" : "Already paid in cash" },
    { value: "Mobile Money to the shop", label: channel === "Walk-in" ? "Mobile Money to the shop" : "Already paid by Mobile Money" },
  ];
  return channel === "Walk-in" ? paid : [{ value: "Pay on delivery", label: collect ? "Pays when collecting" : "Pays on delivery" }, ...paid];
}

/** "2 pieces", "1.5 metres". */
export function quantityWords(quantity: string, unit: SaleVariant["unit"]): string {
  return `${Number(quantity)} ${Number(quantity) === 1 ? unit.name : unit.plural}`;
}
