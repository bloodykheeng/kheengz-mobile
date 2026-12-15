/**
 * The API's shapes this app reads, as the web app has them (`kheengz-nextjs/services/types/orders.ts`): only the
 * fields used here, never invented ones.
 */

export type ShopOrderStatus =
  | "Awaiting payment"
  | "Placed"
  | "Confirmed"
  | "Packed"
  | "Out for delivery"
  | "Ready for collection"
  | "Delivered"
  | "Collected"
  | "Cancelled"
  | "Returned";

export type OrderChannel = "Marketplace" | "Walk-in" | "Phone call" | "WhatsApp";

export type RecordedPayment = "Pay on delivery" | "Cash" | "Mobile Money to the shop";

/** A shop's product as the phone gets it to record a sale (kheengz-laravel SaleProductResource). */
export interface SaleVariant {
  id: string;
  label: string;
  price: number;
  price_breaks: { min_quantity: string; unit_price: number }[];
  unit: { name: string; plural: string; allows_decimals: boolean };
  track_stock: boolean;
  /** Free when the phone last heard: a hint, Kheengz checks when the sale arrives. */
  free: string | null;
  /** On the shelves in every place (null when stock is not counted). */
  on_hand: string | null;
  /** At or below this many free it is running low (null: no mark set). */
  low_stock_at: string | null;
  /** Each place's figures: on hand, and held for orders. */
  levels: { location_id: string; on_hand: string; reserved: string }[];
  /** What the product form edits (ProductController's shape). */
  option_values: string[];
  sku: string | null;
  barcode: string | null;
  unit_id: string;
  compare_at_price: number | null;
  weight_grams: number | null;
  is_active: boolean;
}

/** A detail filled in for a product (a choice, a number or text). */
export interface ProductAttributeValue {
  attribute_id: string;
  option_id: string | null;
  number: string | null;
  text: string | null;
}

export interface SaleProduct {
  id: string;
  shop_id: string;
  shop_name: string;
  name: string;
  status: string;
  category: { id: string; name: string } | null;
  description: string | null;
  collect_only: boolean;
  blocked_reason: string | null;
  published_at: string | null;
  section_ids: string[];
  attributes: ProductAttributeValue[];
  options: { name: string; values: string[] }[];
  photo_url: string | null;
  photos: { id: string; url: string; thumb_url: string }[];
  /** The shop's places that hold stock. */
  locations: { id: string; name: string; is_default: boolean }[];
  variants: SaleVariant[];
  updated_at: string;
  /** Made on this phone and not yet accepted by Kheengz (the phone's own copy). */
  local?: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
}

export interface ShopOrderItem {
  id: string;
  product_name: string;
  variant_label: string | null;
  quantity: string;
  unit_name: string;
  unit_plural: string;
  unit_price: number;
  line_total: number;
}

export interface ShopOrder {
  id: string;
  reference: string;
  status: ShopOrderStatus;
  /** The moves the API allows from here (ShopOrderStatus::next). */
  next?: ShopOrderStatus[];
  fulfilment: "Delivery" | "Collect";
  payment_method: string;
  delivery_fee: number;
  items_total: number;
  total: number;
  items_count?: number;
  confirm_by: string | null;
  created_at: string;
  /** Kheengz's last change: the phone's download cursor. */
  updated_at?: string;
  /** Each step: when it happened (`at`, the phone's time for a step taken offline) and when it reached Kheengz. */
  changes?: { id: string; from: string | null; to: ShopOrderStatus; actor: string; by: string | null; reason: string | null; at: string; reached_at: string; device: string | null }[];
  shop?: { id: string; name: string; vendor_id: string };
  /** A walk-in may leave no phone (D49). */
  buyer: { name: string; phone: string | null };
  /** How it came (D49): the marketplace, or a sale the shop recorded. */
  channel?: OrderChannel;
  recorded_at?: string | null;
  /** On this phone only: a sale recorded here and not yet accepted by Kheengz (no number yet). */
  local?: boolean;
  delivery?: { area: string | null; street: string | null; directions: string | null } | null;
  note?: string | null;
  rider?: { name: string; phone: string } | null;
  items?: ShopOrderItem[];
}

export interface Rider {
  id: string;
  name: string;
  phone: string;
  is_active: boolean;
}

export interface Page<T> {
  data: T[];
  meta: { current_page: number; last_page: number; total: number };
  /** On the orders list: how many are waiting to be confirmed. */
  waiting?: number;
  /** On the orders list: how many of this person's orders stand at each status. */
  statuses?: Partial<Record<ShopOrderStatus, number>>;
}

/** A headline figure and the same number of days just before (`GET v1/dashboard/overview`, docs/dashboard.md). */
export interface Compared {
  value: number;
  previous: number;
}

export type AttentionKey = "waiting" | "refunds" | "failed_payouts" | "owing" | "my_debt" | "vendors" | "shops" | "category_requests" | "place_requests";

export interface Overview {
  period: { from: string; to: string; days: number; previous: { from: string; to: string }; shop_id: string | null };
  figures: {
    orders: Compared;
    ordered_value: Compared;
    average_order: Compared;
    handed_over: Compared;
    handed_over_value: Compared;
    stopped: Compared;
    commission: Compared;
  };
  statuses: { status: string; orders: number }[];
  top_products: { id: string; name: string; quantity: number; value: number }[];
  attention: { key: AttentionKey; count: number; amount: number | null; href: string }[];
}

/** The product form's lists kept on the phone (kheengz-laravel PhoneCatalogueController). */
export interface CatalogueKit {
  categories: { id: string; name: string; parent_id: string | null; path: string; sort_order: number; attributes: { id: string; is_required: boolean }[] }[];
  attributes: { id: string; name: string; input_type: "List" | "Number" | "Text"; unit: string | null; hint: string | null; options: { id: string; value: string }[] }[];
  units: { id: string; name: string; plural: string; allows_decimals: boolean }[];
  /** `category_ids`: the top categories the shop's type sells in, offered first (D52). */
  /** A section's `parent_id` and `path` ("Audio › Earphones"): sections sit inside each other (D53). */
  shops: { id: string; name: string; category_ids: string[]; sections: { id: string; name: string; parent_id?: string | null; path?: string }[]; locations: { id: string; name: string; is_default: boolean }[] }[];
}