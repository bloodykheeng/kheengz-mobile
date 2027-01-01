/**
 * What the public marketplace API returns (kheengz-laravel app/Services/Storefront.php, BuyerOrderController), as the
 * website has them (kheengz-nextjs services/types/storefront.ts and orders.ts): only the fields the app uses, never
 * invented ones (D46).
 */

export interface ShopLook {
  primary: string;
  accent: string;
  logo_url: string | null;
  banner_url: string | null;
  tagline: string | null;
}

export interface StoredImage {
  url: string;
  thumb_url: string;
  width: number;
  height: number;
}

export interface ProductCard {
  id: string;
  slug: string;
  name: string;
  cover: StoredImage | null;
  price: number;
  was_price: number | null;
  in_stock: boolean;
  /** Null before the first review (D57). A copy kept from before reviews has neither. */
  rating?: number | null;
  reviews_count?: number;
  shop: { name: string; slug: string };
}

export interface PageMeta {
  total: number;
  per_page: number;
  current_page: number;
  last_page: number;
}

export interface CardPage {
  data: ProductCard[];
  meta: PageMeta;
}

export interface ShopCard {
  name: string;
  slug: string;
  shop_type: string;
  address: string;
  phone: string;
  look: ShopLook;
}

export interface SectionLink {
  name: string;
  slug: string;
}

export interface StoreSectionPage extends SectionLink {
  photo_url: string | null;
  trail: SectionLink[];
  children: SectionLink[];
}

export interface StoreLocation {
  name: string;
  address: string;
  area: string;
  opening_hours: string | null;
  is_default: boolean;
}

export interface StoreShop extends ShopCard {
  rating?: number | null;
  reviews_count?: number;
  description: string | null;
  in_business_since: string | null;
  sections: (SectionLink & { parent_slug: string | null; photo_url: string | null; products_count: number })[];
  locations: StoreLocation[];
  delivery: { allows_pickup: boolean };
}

export type StockState = "In stock" | "Few left" | "Sold out";

export interface StoreVariant {
  id: string;
  label: string;
  option_values: string[];
  price: number;
  was_price: number | null;
  unit: { name: string; plural: string; allows_decimals: boolean };
  price_breaks: { min_quantity: number; unit_price: number }[];
  stock: { state: StockState; left: number | null };
}

export interface StoreProduct {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  collect_only: boolean;
  rating?: number | null;
  reviews_count?: number;
  category: { name: string; slug: string; path: string };
  sections: SectionLink[];
  photos: (StoredImage & { id: string; variant_id: string | null })[];
  details: { name: string; value: string }[];
  options: { name: string; values: string[] }[];
  variants: StoreVariant[];
  shop: ShopCard;
}

export interface CategoryLink {
  name: string;
  slug: string;
  icon: string | null;
  products_count: number;
}

/** App\Http\Controllers\Api\V1\StorefrontController::SORTS, as the website words them. */
export const SORTS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "name", label: "Name" },
] as const;
export type Sort = (typeof SORTS)[number]["value"];

/** A filter a category offers, each choice with how many products have it. */
export interface Facet {
  id: string;
  name: string;
  choices: { id: string; value: string; count: number; chosen: boolean }[];
}

export interface CategoryPage extends CardPage {
  /** Absent in a copy kept before filters came. */
  facets?: Facet[];
  category: { name: string; slug: string; path: string; parent: SectionLink | null; children: SectionLink[] };
}

export interface MarketHome {
  categories: CategoryLink[];
  new_in: ProductCard[];
  shops: ShopCard[];
}

// ── Buying (D47: no account, no code) ─────────────────────────────────────────

export type Fulfilment = "Delivery" | "Collect";
export type PayMethod = "Pay on delivery" | "Mobile Money" | "Card";
export type Gateway = "MarzPay" | "OlyCash";

/** A line in the cart, with what the phone shows of it (the server prices it again at checkout). */
export interface CartLine {
  variant_id: string;
  quantity: string;
  product_name: string;
  product_slug: string;
  variant_label: string;
  shop_name: string;
  shop_slug: string;
  unit: { name: string; plural: string; allows_decimals: boolean };
  price: number;
  photo_url: string | null;
}

export interface ShopChoice {
  fulfilment?: Fulfilment | null;
  payment_method?: PayMethod | null;
}

export interface QuoteLine {
  variant_id: string;
  product_name: string;
  variant_label: string;
  photo_url: string | null;
  unit: { name: string; plural: string };
  quantity: string;
  unit_price: number;
  line_total: number;
  problem: string | null;
}

export interface QuoteShop {
  shop: { id: string; name: string; slug: string; phone: string; primary: string };
  location: { id: string; name: string; address: string; area: string; opening_hours: string | null } | null;
  items: QuoteLine[];
  delivery: { available: boolean; fee: number | null; usual_time: string | null; reason: string | null };
  collect: { available: boolean; reason: string | null };
  fulfilment: Fulfilment | null;
  payment_methods: { method: PayMethod; available: boolean; reason: string | null }[];
  payment_method: PayMethod;
  items_total: number;
  delivery_fee: number;
  total: number;
  problems: string[];
}

export interface Quote {
  area: { id: string; name: string } | null;
  shops: QuoteShop[];
  missing: string[];
  items_total: number;
  delivery_total: number;
  total: number;
  pay_online: { total: number; gateways: Gateway[]; sandbox: boolean };
  can_place: boolean;
}

export interface PlaceOption {
  id: string;
  name: string;
  level: string;
  label: string;
}

export type ShopOrderStatus = "Awaiting payment" | "Placed" | "Confirmed" | "Packed" | "Out for delivery" | "Ready for collection" | "Delivered" | "Collected" | "Cancelled" | "Returned";

export interface OrderPart {
  /** Only for whoever placed it: what a message about it names (D62). */
  id?: string;
  sequence: number;
  reference: string;
  shop: { name: string; slug: string; phone: string; primary: string };
  status: ShopOrderStatus;
  fulfilment: Fulfilment;
  payment_method: string;
  paid_at: string | null;
  refund_due: number;
  delivery_fee: number;
  usual_time: string | null;
  total: number;
  confirm_by: string | null;
  can_cancel: boolean;
  /** Handed over: its items, and the shop, can be rated (D57). */
  can_review?: boolean;
  review?: OwnReview | null;
  rider: { name: string; phone: string } | null;
  collect_from: { name: string; address: string; area: string; opening_hours: string | null; phone: string | null } | null;
  items: { id: string; product_name: string; variant_label: string | null; quantity: string; unit_name: string; unit_plural: string; unit_price: number; line_total: number; photo_url?: string | null; review?: OwnReview | null }[];
  steps: { status: ShopOrderStatus; reason: string | null; at: string }[];
}

export interface BuyerPayment {
  id: string;
  status: "Pending" | "Successful" | "Failed";
  gateway: Gateway;
  method: string;
  amount: number;
  failure_reason: string | null;
  is_sandbox: boolean;
  phone: string | null;
}

export interface BuyerOrder {
  number: string;
  status: "Awaiting payment" | "In progress" | "Completed" | "Cancelled" | "Closed";
  buyer_name: string;
  buyer_phone: string;
  delivery_area_name: string | null;
  street?: string | null;
  directions?: string | null;
  items_total: number;
  delivery_total: number;
  total: number;
  to_pay_online: number;
  payment?: BuyerPayment | null;
  pay_gateways: Gateway[];
  pay_by: string | null;
  created_at: string;
  media_limits?: MediaLimits;
  parts: OrderPart[];
}

// ── Reviews and comments (D57), as kheengz-nextjs services/types/feedback.ts ──

export interface Media {
  id: string;
  kind: "Photo" | "Video";
  status: "Processing" | "Ready" | "Failed";
  url: string | null;
  thumb_url: string | null;
  duration_seconds: number | null;
}

export interface MediaLimits {
  max_files: number;
  photo_mb: number;
  videos: boolean;
  video_mb: number;
  video_seconds: number;
}

/** The buyer's own review of an item, or of a shop, on their order. */
export interface OwnReview {
  id: string;
  rating: number;
  body: string | null;
  hidden_reason: string | null;
  media: Media[];
}

export const REVIEW_SORTS = [
  { value: "newest", label: "Newest" },
  { value: "helpful", label: "Most helpful" },
  { value: "highest", label: "Highest" },
  { value: "lowest", label: "Lowest" },
] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number]["value"];

export const REPORT_REASONS = ["Spam or advertising", "Rude or hateful", "Not true", "Shows private details", "Nudity or violence", "Something else"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

interface Said {
  id: string;
  author: string;
  body: string | null;
  created_at: string;
  mine: boolean;
  likes: number;
  liked: boolean;
  media: Media[];
}

export interface Review extends Said {
  rating: number;
  comments_count: number;
  answer: { id: string; author: string; body: string | null; created_at: string; media: Media[] } | null;
  /** None: it is about the shop itself. */
  product: { name: string; slug: string } | null;
}

export interface BuyerComment extends Said {
  parent_id: string | null;
  author_kind: "Buyer" | "Shop" | "Kheengz";
}

export interface CommentThread extends BuyerComment {
  replies_count: number;
  replies: BuyerComment[];
}

export interface ReviewsPage {
  summary: { average: number | null; count: number; stars: Record<string, number> };
  data: Review[];
  meta: PageMeta;
}

export interface CommentsPage {
  limits: MediaLimits;
  data: CommentThread[];
  meta: PageMeta;
}

export interface RepliesPage {
  /** What they answer: a comment, or a review with its stars. */
  about: Said & { rating: number | null };
  data: BuyerComment[];
  meta: PageMeta;
}

/** GET public/buyer: the details of a confirmed phone (D58). */
export interface BuyerProfile {
  phone: string;
  name: string | null;
  email: string | null;
  /** "1998-03-01", only if they gave it. */
  born_on: string | null;
  birthday_sms: boolean;
}
