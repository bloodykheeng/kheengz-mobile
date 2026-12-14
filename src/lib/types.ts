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
  shop?: { id: string; name: string; vendor_id: string };
  buyer: { name: string; phone: string };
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
}
