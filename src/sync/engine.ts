import NetInfo from "@react-native-community/netinfo";
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { api, ApiError, uploadFile } from "@/lib/api";
import { applyChange, type StockChange } from "@/lib/stock";
import { ulid } from "@/lib/ulid";
import { nextSteps } from "@/lib/orders";
import type { CatalogueKit, OrderChannel, RecordedPayment, SaleProduct, ShopOrder, ShopOrderItem, ShopOrderStatus } from "@/lib/types";
import {
  cursorOf,
  deleteOrder,
  getOrder,
  getProduct,
  keepOnlyOrders,
  keepOnlyProducts,
  kitAt,
  metaGet,
  metaSet,
  outboxAdd,
  outboxAll,
  outboxCounts,
  outboxDone,
  outboxFor,
  outboxGet,
  outboxRefuse,
  outboxRemap,
  outboxRetry,
  outboxTried,
  outboxUpdate,
  outboxWaiting,
  removeProduct,
  saveCursor,
  saveKit,
  saveOrders,
  saveProducts,
  takeFree,
  type OutboxRow,
} from "@/db/local";
import { bumpVersion, getSyncState, setSyncState } from "@/sync/store";

/**
 * The phone's side of the sync (D45; kheengz-laravel docs/phone-app.md; coding notes
 * `architecture/offline-first-sync-at-scale.md`). One pass at a time: first the outbox (work done on the phone, sent
 * in the order it was done, each with its own id so a repeat is the same work), then what changed on Kheengz (one
 * probe on the server's clock, then pages by cursor, each page saved in one transaction and its cursor kept, so a
 * dropped network carries on from that page). A refusal is kept with Kheengz's reason and the record put back as
 * Kheengz has it; no network just waits for the next pass.
 */

/** The kinds this version of the app knows, and how each is kept; others the server lists wait for a later app. */
const KINDS = {
  shop_orders: { save: (rows: unknown[]) => saveOrders(rows as ShopOrder[]), keepOnly: keepOnlyOrders },
  products: { save: (rows: unknown[]) => saveProducts(rows as SaleProduct[]), keepOnly: keepOnlyProducts },
} as const;
type Kind = keyof typeof KINDS;
const KNOWN = Object.keys(KINDS) as Kind[];

/** Rows a request: small for 2G and 3G (Letshego's choice); the API allows 2,000. */
const PAGE = 200;

type Probe = { server_time: string; kinds: string[]; changed: string[]; counts?: Record<string, number> };
type PageOf<T> = { data: T[]; next: string | null; server_time: string };

let running: Promise<void> | null = null;
/** Work saved while a pass runs may come after its sending: one more pass follows (a photo waited for the timer). */
let again = false;

// ── A photo's upload, as a share of its bytes (0 to 1), for the photo to show while it goes ──
const progress = new Map<string, number>();
const progressListeners = new Set<() => void>();
function setProgress(id: string, share: number | null) {
  if (share === null) progress.delete(id);
  else progress.set(id, share);
  progressListeners.forEach((l) => l());
}
export function subscribeProgress(listener: () => void): () => void {
  progressListeners.add(listener);
  return () => progressListeners.delete(listener);
}
/** How far a photo's upload has gone, or null when it is not going now. */
export function progressOf(id: string): number | null {
  return progress.get(id) ?? null;
}

function refreshCounts() {
  const { waiting, refused } = outboxCounts();
  setSyncState({ waiting, refused });
}

function markOffline() {
  const s = getSyncState();
  setSyncState({ online: false, offlineSince: s.offlineSince ?? new Date().toISOString() });
}

/** Run a pass now, or join the one running (never two at once: the notes' "two sync passes" trap). */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = pass().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow().catch(() => undefined);
    }
  });
  return running;
}

/** Whether the first download on this phone has finished (each known kind done once). */
export function firstDownloadDone(): boolean {
  return KNOWN.every((k) => cursorOf(k)?.done === 1);
}

/**
 * The first download, before the app opens (coding notes: never half-empty screens): every known kind, with "rows of
 * rows" for the screen. Throws when there is no network; it resumes from the last page saved.
 */
export async function firstDownload(): Promise<void> {
  const probe = await api<Probe>("GET", "sync/changes");
  const kinds = KNOWN.filter((k) => probe.kinds.includes(k));
  const total = kinds.reduce((sum, k) => sum + (probe.counts?.[k] ?? 0), 0);
  let done = 0;
  setSyncState({ firstDownload: { done, total } });
  for (const kind of KNOWN) {
    if (cursorOf(kind)?.done === 1) continue;
    // A kind this person may not download (no shop yet) is done, empty.
    if (!kinds.includes(kind)) {
      saveCursor(kind, { server_time: probe.server_time, next: null, done: 1 });
      continue;
    }
    await pullKind(kind, null, probe.server_time, (n) => {
      done += n;
      setSyncState({ firstDownload: { done, total } });
    });
  }
  setSyncState({ firstDownload: null, online: true, offlineSince: null, lastSynced: new Date().toISOString() });
  bumpVersion();
}

async function pass(): Promise<void> {
  refreshCounts();
  const net = await NetInfo.fetch();
  if (net.isConnected === false) {
    markOffline();
    return;
  }
  setSyncState({ syncing: true });
  try {
    await pushOutbox();
    await pullChanges();
    setSyncState({ online: true, offlineSince: null, lastSynced: new Date().toISOString() });
  } catch (e) {
    if (e instanceof ApiError && (e.offline || e.status >= 500)) markOffline();
    else throw e;
  } finally {
    refreshCounts();
    setSyncState({ syncing: false });
    bumpVersion();
  }
}

/** Each waiting piece of work in the order it was done. A refusal is kept with its reason; no network stops the pass. */
async function pushOutbox(): Promise<void> {
  for (const listed of outboxWaiting()) {
    // Read again: a sale accepted just before may have moved this step onto Kheengz's order.
    const row = outboxGet(listed.id);
    if (!row || row.state !== "waiting") continue;
    // A step for a sale not yet accepted (refused, or still waiting) waits behind it, without stopping the rest.
    if (row.kind === "order_move" && row.record_id.startsWith("local-")) continue;
    // Work on a product Kheengz does not have yet (its save refused) waits until the product is fixed and sent.
    if (row.kind !== "product_save" && productNotOnKheengz(row.record_id)) continue;
    try {
      if (row.kind === "recorded_order") await sendRecorded(row);
      else if (row.kind === "stock_change") await sendStock(row);
      else if (row.kind === "photo_upload") await sendPhoto(row);
      else if (row.kind === "product_save") await sendProductSave(row);
      else if (row.kind === "product_call") await sendProductCall(row);
      else await sendMove(row);
    } catch (e) {
      // A failure on the phone itself (a file it cannot read): kept with its reason, not taken for "no network",
      // which would stop every later pass at this row and show the app offline while it is not.
      if (!(e instanceof ApiError)) {
        outboxRefuse(row.id, `The phone could not send this: ${e instanceof Error ? e.message : String(e)}`);
        refreshCounts();
        bumpVersion();
        continue;
      }
      if (e.offline || e.status >= 500 || e.status === 429) {
        outboxTried(row.id);
        throw e;
      }
      // Kheengz said no: keep why. A move puts the order back as Kheengz has it; a sale stays on the phone to be
      // sent again (after the stock is counted) or removed.
      outboxRefuse(row.id, e.message);
      if (row.kind === "order_move" && !row.record_id.startsWith("local-")) await refetchOrders([row.record_id]);
      // A refused stock change or product action (a photo removed, put on sale): the product goes back to Kheengz's
      // copy. A refused save keeps the phone's copy, for the person to fix in the form.
      if (row.kind === "stock_change" || row.kind === "product_call") await refetchProducts([row.record_id]);
    }
    refreshCounts();
    bumpVersion();
  }
}

async function sendMove(row: OutboxRow): Promise<void> {

  const result = await api<{ message: string; data: ShopOrder }>("POST", `shop-orders/${row.record_id}/status`, { body: JSON.parse(row.body) });
  saveOrders([result.data]);
  outboxDone(row.id);
}

async function sendRecorded(row: OutboxRow): Promise<void> {
  const body = JSON.parse(row.body) as { shop_id: string } & Record<string, unknown>;
  const { shop_id: shopId, ...sale } = body;
  const result = await api<{ message: string; data: ShopOrder }>("POST", `shops/${shopId}/recorded-orders`, { body: sale });
  // The phone's stand-in becomes Kheengz's order: steps already taken on it follow it, and so does a screen open on it.
  metaSet(`sent:${row.record_id}`, result.data.id);
  deleteOrder(row.record_id);
  saveOrders([result.data]);
  outboxRemap(row.record_id, result.data.id);
  outboxDone(row.id);
}

async function sendStock(row: OutboxRow): Promise<void> {
  await api("POST", `products/${row.record_id}/stock`, { body: JSON.parse(row.body) });
  outboxDone(row.id);
  await refetchProducts([row.record_id]);
}

async function sendPhoto(row: OutboxRow): Promise<void> {
  const { file } = JSON.parse(row.body) as { file: string };
  const kept = new File(file);
  if (!kept.exists) {
    outboxRefuse(row.id, "The photo is no longer on this phone. Take it again.");
    return;
  }
  setProgress(row.id, 0);
  try {
    await uploadFile("products/" + row.record_id + "/photos", kept.uri, "photos[]", { id: row.id }, (share) => setProgress(row.id, share));
  } finally {
    setProgress(row.id, null);
  }
  outboxDone(row.id);
  kept.delete();
  await refetchProducts([row.record_id]);
}

async function refetchProducts(ids: string[]): Promise<void> {
  const query: Record<string, string> = {};
  ids.forEach((id, i) => (query[`ids[${i}]`] = id));
  const page = await api<PageOf<SaleProduct>>("GET", "sync/products", { query });
  // A product with more work waiting stays as the phone shows it until that is sent too.
  const waiting = new Set(outboxWaitingRecords());
  saveProducts(page.data.filter((p) => !waiting.has(p.id)));
}

/** A product made or changed on the phone: a new one is sent with the phone's id (saved once), a change whole. */
async function sendProductSave(row: OutboxRow): Promise<void> {
  const { method, shop_id: shopId, data } = JSON.parse(row.body) as { method: "POST" | "PUT"; shop_id: string; data: ProductDraft & { id?: string } };
  // Kinds made on the phone have no id on Kheengz: they are matched by their option values.
  const variants = data.variants.map(({ id, ...v }) => (id && !id.startsWith("local-") ? { id, ...v } : v));
  if (method === "POST") await api("POST", `shops/${shopId}/products`, { body: { ...data, id: row.record_id, variants } });
  else await api("PUT", `products/${row.record_id}`, { body: { ...data, variants } });
  outboxDone(row.id);
  // Kheengz has it now: its photos and other work may go (the full copy comes with the refetch, or after that work).
  const kept = getProduct(row.record_id);
  if (kept?.local) saveProducts([{ ...kept, local: undefined }]);
  await refetchProducts([row.record_id]);
}

/** Put on sale, hide, a photo removed or made the first, or a draft deleted. */
async function sendProductCall(row: OutboxRow): Promise<void> {
  const call = JSON.parse(row.body) as ProductCall;
  try {
    if (call.firstPhoto) {
      // The order is worked out now, from the photos Kheengz has (some may have arrived since it was asked).
      const photos = getProduct(row.record_id)?.photos.map((p) => p.id) ?? [];
      if (photos.includes(call.firstPhoto)) {
        await api("PUT", `products/${row.record_id}/photos/order`, { body: { ids: [call.firstPhoto, ...photos.filter((id) => id !== call.firstPhoto)] } });
      }
    } else {
      await api(call.method, call.path, call.body === undefined ? {} : { body: call.body });
    }
  } catch (e) {
    // Already gone (sent twice, or removed on the website): what was asked is done.
    if (!(e instanceof ApiError && e.status === 404 && call.method === "DELETE")) throw e;
  }
  outboxDone(row.id);
  if (call.deletes) removeProduct(row.record_id);
  else await refetchProducts([row.record_id]);
}

async function refetchOrders(ids: string[]): Promise<void> {
  const query: Record<string, string> = {};
  ids.forEach((id, i) => (query[`ids[${i}]`] = id));
  const page = await api<PageOf<ShopOrder>>("GET", "sync/shop_orders", { query });
  saveOrders(page.data);
}

/** One probe; each changed kind pulled from its own cursor; then what left reach is forgotten. */
async function pullChanges(): Promise<void> {
  const since = KNOWN.map((k) => cursorOf(k)?.server_time).filter((t): t is string => !!t).sort()[0];
  const probe = await api<Probe>("GET", "sync/changes", { query: { since } });
  for (const kind of KNOWN) {
    if (!probe.kinds.includes(kind)) continue;
    if (probe.changed.includes(kind)) await pullKind(kind, cursorOf(kind)?.server_time ?? null, probe.server_time);
    const reach = await api<{ ids: string[] }>("GET", `sync/${kind}/ids`);
    // Sales and products made here and not yet accepted (waiting, or refused and to be fixed) are not Kheengz's yet:
    // keep them.
    KINDS[kind].keepOnly([...reach.ids, ...outboxAll().map((r) => r.record_id)]);
  }
  await refreshKit(false).catch(() => undefined);
}

/** The product form's lists are downloaded again at most this often (they change rarely). */
const KIT_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * The product form's lists (categories and their details, units, the shops' sections and places), kept on the phone
 * so a product can be made offline. `force`: now, when the form opens online.
 */
export async function refreshKit(force: boolean): Promise<void> {
  const at = kitAt();
  if (!force && at && Date.now() - new Date(at).getTime() < KIT_EVERY_MS) return;
  saveKit(await api<CatalogueKit>("GET", "app/catalogue"));
  bumpVersion();
}

function outboxWaitingRecords(): string[] {
  return outboxWaiting().map((r) => r.record_id);
}

/** Pages of one kind since `since`, from where the last pass stopped; the kind's time moves on only at the end. */
async function pullKind(kind: Kind, since: string | null, serverTime: string, onRows?: (n: number) => void): Promise<void> {
  let after = cursorOf(kind)?.next ?? null;
  do {
    const page = await api<PageOf<{ id: string }>>("GET", `sync/${kind}`, { query: { since, after, limit: PAGE } });
    // A record with work waiting on this phone stays as the phone shows it until the work is sent.
    const waiting = new Set(outboxWaitingRecords());
    KINDS[kind].save(page.data.filter((r) => !waiting.has(r.id)));
    after = page.next;
    saveCursor(kind, { next: after });
    onRows?.(page.data.length);
  } while (after);
  saveCursor(kind, { server_time: serverTime, next: null, done: 1 });
}

/**
 * Move an order on, from the phone, online or not: saved at once as a step with its own id and the time it was done,
 * the order shown moved, then sent by the next pass (now, when there is a network).
 */
export function moveOrder(order: ShopOrder, body: { status: ShopOrderStatus; reason?: string; rider_id?: string; rider_name?: string; rider_phone?: string }, label: string): void {
  const id = ulid();
  const at = new Date().toISOString();
  outboxAdd({ id, kind: "order_move", record_id: order.id, label, body: JSON.stringify({ ...body, id, moved_at: at }), created_at: at });
  const current = getOrder(order.id) ?? order;
  saveOrders([{ ...current, status: body.status, next: nextSteps(body.status, current.fulfilment), ...(body.rider_name ? { rider: { name: body.rider_name, phone: body.rider_phone ?? "" } } : {}) }]);
  refreshCounts();
  bumpVersion();
  void syncNow().catch(() => undefined);
}

export interface RecordedSale {
  shop: { id: string; name: string };
  channel: Exclude<OrderChannel, "Marketplace">;
  name: string;
  phone: string;
  fulfilment: "Delivery" | "Collect";
  payment_method: RecordedPayment;
  delivery_fee: number;
  street: string;
  directions: string;
  note: string;
  lines: { product_id: string; variant_id: string; quantity: string; unit_price: number; item: ShopOrderItem }[];
}

/**
 * Record a sale the shop made itself (D49), online or not: kept on the phone at once as an order without a number
 * ("Number when sent") and sent by the next pass; Kheengz gives the number when it arrives. Returns the phone's id for
 * it, to open it.
 */
export function recordSale(sale: RecordedSale): string {
  const id = ulid();
  const at = new Date().toISOString();
  const walkIn = sale.channel === "Walk-in";
  const fulfilment = walkIn ? "Collect" : sale.fulfilment;
  const itemsTotal = sale.lines.reduce((sum, l) => sum + l.item.line_total, 0);
  const deliveryFee = fulfilment === "Delivery" ? sale.delivery_fee : 0;
  const status: ShopOrderStatus = walkIn ? "Collected" : "Confirmed";
  const localId = `local-${id}`;

  outboxAdd({
    id,
    kind: "recorded_order",
    record_id: localId,
    label: walkIn ? "Walk-in sale" : `${sale.channel} order`,
    created_at: at,
    body: JSON.stringify({
      shop_id: sale.shop.id,
      id,
      channel: sale.channel,
      recorded_at: at,
      name: sale.name.trim() || null,
      phone: sale.phone.trim() || null,
      fulfilment: walkIn ? null : fulfilment,
      payment_method: sale.payment_method,
      delivery_fee: deliveryFee,
      street: sale.street.trim() || null,
      directions: sale.directions.trim() || null,
      note: sale.note.trim() || null,
      lines: sale.lines.map(({ variant_id, quantity, unit_price }) => ({ variant_id, quantity, unit_price })),
    }),
  });
  saveOrders([
    {
      id: localId,
      local: true,
      reference: "Number when sent",
      status,
      next: walkIn ? [] : nextSteps(status, fulfilment),
      fulfilment,
      payment_method: sale.payment_method,
      delivery_fee: deliveryFee,
      items_total: itemsTotal,
      total: itemsTotal + deliveryFee,
      items_count: sale.lines.length,
      confirm_by: null,
      created_at: at,
      channel: sale.channel,
      recorded_at: at,
      shop: { id: sale.shop.id, name: sale.shop.name, vendor_id: "" },
      buyer: { name: sale.name.trim() || "Walk-in buyer", phone: sale.phone.trim() || null },
      delivery: fulfilment === "Delivery" ? { area: null, street: sale.street.trim() || null, directions: sale.directions.trim() || null } : null,
      note: sale.note.trim() || null,
      items: sale.lines.map((l) => l.item),
    },
  ]);
  // What was sold is no longer free on this phone, for the next sale made before a sync.
  for (const line of sale.lines) takeFree(line.product_id, line.variant_id, Math.round(Number(line.quantity) * 1000));
  refreshCounts();
  bumpVersion();
  void syncNow().catch(() => undefined);
  return localId;
}

/**
 * Add, count, damage or move stock from the phone, online or not (plan step 3): kept as a change with its own id and
 * the time it was done, the product's figures moved at once, then sent by the next pass.
 */
export function recordStock(product: SaleProduct, change: StockChange & { note: string }, label: string): void {
  const id = ulid();
  const at = new Date().toISOString();
  outboxAdd({
    id,
    kind: "stock_change",
    record_id: product.id,
    label,
    created_at: at,
    body: JSON.stringify({
      id,
      recorded_at: at,
      variant_id: change.variantId,
      location_id: change.locationId,
      reason: change.reason,
      quantity: change.quantity,
      ...(change.toLocationId ? { to_location_id: change.toLocationId } : {}),
      ...(change.note.trim() ? { note: change.note.trim() } : {}),
    }),
  });
  saveProducts([applyChange(getProduct(product.id) ?? product, change)]);
  refreshCounts();
  bumpVersion();
  void syncNow().catch(() => undefined);
}

/**
 * A photo for a product, from the camera or the gallery: made smaller (1600 px wide at most, as Kheengz keeps it, so
 * no data is wasted), kept in the app's own files until it is sent, then sent by the next pass.
 */
export async function queuePhoto(product: SaleProduct, pickedUri: string): Promise<void> {
  const id = ulid();
  const resized = await ImageManipulator.manipulate(pickedUri).resize({ width: 1600 }).renderAsync();
  const saved = await resized.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  const folder = new Directory(Paths.document, "kheengz-photos");
  if (!folder.exists) folder.create();
  const kept = new File(folder, `${id}.jpg`);
  new File(saved.uri).copy(kept);
  outboxAdd({ id, kind: "photo_upload", record_id: product.id, label: "Photo", created_at: new Date().toISOString(), body: JSON.stringify({ file: kept.uri }) });
  refreshCounts();
  bumpVersion();
  void syncNow().catch(() => undefined);
}

/** A refused sale sent again (after counting the stock), or removed from the phone. */
export function retryRefused(id: string): void {
  outboxRetry(id);
  refreshCounts();
  bumpVersion();
  void syncNow().catch(() => undefined);
}

export function removeLocalSale(localId: string): void {
  for (const row of outboxFor(localId)) outboxDone(row.id);
  deleteOrder(localId);
  refreshCounts();
  bumpVersion();
}

/** The order a sale recorded here became on Kheengz, once it arrived (or the same id until then). */
export function currentId(id: string): string {
  return id.startsWith("local-") ? (metaGet(`sent:${id}`) ?? id) : id;
}

/** Forget a refusal the person has read. */
export function dismissRefusal(id: string): void {
  outboxDone(id);
  refreshCounts();
  bumpVersion();
}

// ── Products made and changed on the phone (plan step 3) ──────────────────

/** A product as the form sends it (kheengz-laravel ProductController::rules). */
export interface ProductDraft {
  name: string;
  category_id: string;
  description: string | null;
  collect_only: boolean;
  section_ids: string[];
  attributes: { attribute_id: string; option_id: string | null; number: string | null; text: string | null }[];
  options: { name: string; values: string[] }[];
  variants: {
    id?: string;
    option_values: string[];
    sku: string | null;
    barcode: string | null;
    unit_id: string;
    price: number;
    compare_at_price: number | null;
    weight_grams: number | null;
    is_active: boolean;
    track_stock: boolean;
    low_stock_at: string | null;
    price_breaks: { min_quantity: string; unit_price: number }[];
  }[];
}

/** One of the product's own calls, kept to send: put on sale, hide, delete, a photo removed or made first. */
interface ProductCall {
  method: "POST" | "PUT" | "DELETE";
  path: string;
  body?: unknown;
  /** Make this photo the first (the order is worked out when it is sent). */
  firstPhoto?: string;
  /** The product goes from the phone once Kheengz takes it. */
  deletes?: boolean;
}

/** A product made on this phone whose first save Kheengz has not accepted (the phone's own copy only). */
function productNotOnKheengz(id: string): boolean {
  return getProduct(id)?.local === true;
}

/**
 * Save a product made or changed in the form, online or not: the phone shows it at once (`preview`), and it is sent
 * by the next pass, a new one with the phone's id. A change not yet sent is replaced by the newer one; one Kheengz
 * refused is dropped, as the person has just fixed it.
 */
export function saveProduct(shopId: string, draft: ProductDraft, preview: SaleProduct, label: string): void {
  const id = preview.id;
  const earlier = outboxFor(id).filter((r) => r.kind === "product_save");
  for (const r of earlier.filter((x) => x.state === "refused")) outboxDone(r.id);
  const waiting = earlier.find((r) => r.state === "waiting");
  const body = JSON.stringify({ method: preview.local ? "POST" : "PUT", shop_id: shopId, data: draft });
  if (waiting) outboxUpdate(waiting.id, body, label);
  else outboxAdd({ id: ulid(), kind: "product_save", record_id: id, label, created_at: new Date().toISOString(), body });
  saveProducts([preview]);
  refreshCounts();
  bumpVersion();
  void syncNow().catch(() => undefined);
}

function productCall(product: SaleProduct, label: string, call: ProductCall, preview: SaleProduct | null): void {
  outboxAdd({ id: ulid(), kind: "product_call", record_id: product.id, label, created_at: new Date().toISOString(), body: JSON.stringify(call) });
  if (preview) saveProducts([preview]);
  else if (call.deletes) removeProduct(product.id);
  refreshCounts();
  bumpVersion();
  void syncNow().catch(() => undefined);
}

export function publishProduct(product: SaleProduct): void {
  productCall(product, `Put on sale: ${product.name}`, { method: "POST", path: `products/${product.id}/publish` }, { ...product, status: "Active" });
}

export function hideProduct(product: SaleProduct): void {
  productCall(product, `Hidden: ${product.name}`, { method: "POST", path: `products/${product.id}/hide` }, { ...product, status: "Hidden" });
}

/** A draft never on sale. One made on this phone and never accepted simply goes, with its waiting work. */
export function deleteProduct(product: SaleProduct): void {
  if (product.local) {
    for (const r of outboxFor(product.id)) {
      if (r.kind === "photo_upload") deleteKeptPhoto(r);
      outboxDone(r.id);
    }
    removeProduct(product.id);
    refreshCounts();
    bumpVersion();
    return;
  }
  productCall(product, `Deleted: ${product.name}`, { method: "DELETE", path: `products/${product.id}`, deletes: true }, null);
}

export function removePhoto(product: SaleProduct, photoId: string): void {
  const photos = product.photos.filter((p) => p.id !== photoId);
  productCall(product, "Photo removed", { method: "DELETE", path: `products/${product.id}/photos/${photoId}` }, { ...product, photos, photo_url: photos[0]?.thumb_url ?? null });
}

export function makeFirstPhoto(product: SaleProduct, photoId: string): void {
  const chosen = product.photos.find((p) => p.id === photoId);
  if (!chosen) return;
  const photos = [chosen, ...product.photos.filter((p) => p.id !== photoId)];
  productCall(product, "Photo made first", { method: "PUT", path: `products/${product.id}/photos/order`, firstPhoto: photoId }, { ...product, photos, photo_url: chosen.thumb_url });
}

/** A photo still on the phone, not yet sent: it goes, file and all. */
export function removeWaitingPhoto(rowId: string): void {
  const row = outboxGet(rowId);
  if (!row) return;
  deleteKeptPhoto(row);
  outboxDone(row.id);
  refreshCounts();
  bumpVersion();
}

function deleteKeptPhoto(row: OutboxRow): void {
  try {
    const kept = new File((JSON.parse(row.body) as { file: string }).file);
    if (kept.exists) kept.delete();
  } catch {
    // Already gone: nothing to free.
  }
}
