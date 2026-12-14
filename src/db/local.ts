import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";
import type { SaleProduct, ShopOrder, ShopOrderStatus } from "@/lib/types";
import { productState } from "@/lib/stock";

/**
 * The phone's own copy of the shop's data (D45, plan-mobile-app.md §3): the orders as Kheengz last sent them, the
 * outbox of work done on the phone and not yet accepted, and where each download stopped. One person's data at a time:
 * a different person signing in starts from an empty copy. Encrypted with SQLCipher in the development and store
 * builds; Expo Go cannot, so it is for test data only.
 */

let opened: SQLiteDatabase | null = null;

/** 2: the shops' products, to record a sale offline (D49). 3: each product's stock state, for the Products tab. */
const SCHEMA_VERSION = 3;

export function db(): SQLiteDatabase {
  if (opened) return opened;
  opened = openDatabaseSync("kheengz.db");
  const { user_version: version } = opened.getFirstSync<{ user_version: number }>("PRAGMA user_version") ?? { user_version: 0 };
  if (version < SCHEMA_VERSION) {
    opened.execSync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS shop_orders (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT,
        status TEXT NOT NULL,
        reference TEXT,
        buyer_name TEXT,
        buyer_phone TEXT,
        created_at TEXT,
        updated_at TEXT,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS shop_orders_status_created ON shop_orders (status, created_at);
      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL,
        record_id TEXT NOT NULL,
        label TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'waiting',
        message TEXT,
        tries INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS outbox_state_created ON outbox (state, created_at);
      CREATE TABLE IF NOT EXISTS sync_state (
        kind TEXT PRIMARY KEY NOT NULL,
        server_time TEXT,
        next TEXT,
        done INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY NOT NULL,
        shop_id TEXT NOT NULL,
        name TEXT NOT NULL,
        updated_at TEXT,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS products_shop_name ON products (shop_id, name);
    `);
    if (version < 3) {
      opened.execSync("ALTER TABLE products ADD COLUMN stock_state TEXT; CREATE INDEX IF NOT EXISTS products_shop_state ON products (shop_id, stock_state, name);");
      // Products saved before the column get their state on the next sync.
      opened.execSync("DELETE FROM sync_state WHERE kind = 'products'; DELETE FROM products;");
    }
    opened.execSync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  }
  return opened;
}

/** Forget everything on this phone (sign-out, or another person signing in). */
export function wipe(): void {
  db().execSync("DELETE FROM shop_orders; DELETE FROM products; DELETE FROM outbox; DELETE FROM sync_state; DELETE FROM meta;");
}

export function metaGet(key: string): string | null {
  return db().getFirstSync<{ value: string | null }>("SELECT value FROM meta WHERE key = ?", key)?.value ?? null;
}

export function metaSet(key: string, value: string | null): void {
  db().runSync("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
}

/** The copy belongs to this person: another person's data is wiped first. */
export function claimFor(userId: string): void {
  if (metaGet("owner") !== userId) {
    wipe();
    metaSet("owner", userId);
  }
}

// ── Orders ──────────────────────────────────────────────────────────────

/** Saved as Kheengz sent them, by id (a row sent twice overwrites itself), a whole page in one transaction. */
export function saveOrders(rows: ShopOrder[]): void {
  if (rows.length === 0) return;
  const database = db();
  database.withTransactionSync(() => {
    for (const o of rows) {
      database.runSync(
        `INSERT INTO shop_orders (id, shop_id, status, reference, buyer_name, buyer_phone, created_at, updated_at, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET shop_id = excluded.shop_id, status = excluded.status, reference = excluded.reference,
           buyer_name = excluded.buyer_name, buyer_phone = excluded.buyer_phone, created_at = excluded.created_at,
           updated_at = excluded.updated_at, data = excluded.data`,
        o.id, o.shop?.id ?? null, o.status, o.reference, o.buyer.name, o.buyer.phone, o.created_at, o.updated_at ?? null, JSON.stringify(o),
      );
    }
  });
}

/** Orders that left this person's reach (a shop they no longer run) are forgotten. */
export function keepOnlyOrders(ids: string[]): void {
  const keep = new Set(ids);
  const database = db();
  const local = database.getAllSync<{ id: string }>("SELECT id FROM shop_orders");
  database.withTransactionSync(() => {
    for (const { id } of local) if (!keep.has(id)) database.runSync("DELETE FROM shop_orders WHERE id = ?", id);
  });
}

/** Typed text as text, never a pattern: % and _ are matched as themselves. */
const like = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function listOrders({ statuses, search, limit }: { statuses: readonly ShopOrderStatus[]; search?: string; limit: number }): { rows: ShopOrder[]; total: number } {
  const where: string[] = ["status != 'Awaiting payment'"];
  const params: (string | number)[] = [];
  if (statuses.length) {
    where.push(`status IN (${statuses.map(() => "?").join(", ")})`);
    params.push(...statuses);
  }
  const q = search?.trim();
  if (q) {
    const digits = q.replace(/\D/g, "");
    where.push(`(reference LIKE ? ESCAPE '\\' OR buyer_name LIKE ? ESCAPE '\\'${digits ? " OR buyer_phone LIKE ? ESCAPE '\\'" : ""})`);
    params.push(like(q), like(q), ...(digits ? [like(digits.replace(/^0/, ""))] : []));
  }
  const clause = where.join(" AND ");
  const total = db().getFirstSync<{ n: number }>(`SELECT COUNT(*) AS n FROM shop_orders WHERE ${clause}`, ...params)?.n ?? 0;
  const order = statuses.length === 1 && statuses[0] === "Placed" ? "created_at ASC, id ASC" : "created_at DESC, id DESC";
  const rows = db()
    .getAllSync<{ data: string }>(`SELECT data FROM shop_orders WHERE ${clause} ORDER BY ${order} LIMIT ?`, ...params, limit)
    .map((r) => JSON.parse(r.data) as ShopOrder);
  return { rows, total };
}

/** The names of the shops this phone holds orders for (the Orders bar says whose they are). */
export function shopNames(): string[] {
  return db()
    .getAllSync<{ name: string | null }>("SELECT DISTINCT json_extract(data, '$.shop.name') AS name FROM shop_orders ORDER BY name")
    .map((r) => r.name)
    .filter((n): n is string => !!n);
}

export function orderCounts(): Partial<Record<ShopOrderStatus, number>> {
  const rows = db().getAllSync<{ status: ShopOrderStatus; n: number }>("SELECT status, COUNT(*) AS n FROM shop_orders GROUP BY status");
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

export function getOrder(id: string): ShopOrder | null {
  const row = db().getFirstSync<{ data: string }>("SELECT data FROM shop_orders WHERE id = ?", id);
  return row ? (JSON.parse(row.data) as ShopOrder) : null;
}

// ── Outbox ──────────────────────────────────────────────────────────────

/** A sale recorded on this phone is gone from it (sent, or the person removed it). */
export function deleteOrder(id: string): void {
  db().runSync("DELETE FROM shop_orders WHERE id = ?", id);
}

// ── Products (to record a sale offline) ──────────────────────────────────

export function saveProducts(rows: SaleProduct[]): void {
  if (rows.length === 0) return;
  const database = db();
  database.withTransactionSync(() => {
    for (const p of rows) {
      database.runSync(
        `INSERT INTO products (id, shop_id, name, updated_at, stock_state, data) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET shop_id = excluded.shop_id, name = excluded.name, updated_at = excluded.updated_at, stock_state = excluded.stock_state, data = excluded.data`,
        p.id, p.shop_id, p.name, p.updated_at, productState(p), JSON.stringify(p),
      );
    }
  });
}

export function keepOnlyProducts(ids: string[]): void {
  const keep = new Set(ids);
  const database = db();
  const local = database.getAllSync<{ id: string }>("SELECT id FROM products");
  database.withTransactionSync(() => {
    for (const { id } of local) if (!keep.has(id)) database.runSync("DELETE FROM products WHERE id = ?", id);
  });
}

/** A shop's products by name, typed text as text; a page at a time with how many in all. */
export function searchProducts({ shopId, search, limit }: { shopId: string; search: string; limit: number }): { rows: SaleProduct[]; total: number } {
  const q = search.trim();
  const where = `shop_id = ?${q ? " AND name LIKE ? ESCAPE '\\'" : ""}`;
  const params: (string | number)[] = [shopId, ...(q ? [like(q)] : [])];
  const total = db().getFirstSync<{ n: number }>(`SELECT COUNT(*) AS n FROM products WHERE ${where}`, ...params)?.n ?? 0;
  const rows = db()
    .getAllSync<{ data: string }>(`SELECT data FROM products WHERE ${where} ORDER BY name, id LIMIT ?`, ...params, limit)
    .map((r) => JSON.parse(r.data) as SaleProduct);
  return { rows, total };
}

/**
 * A sale recorded on this phone takes its quantity off the phone's free count at once, so the next sale offline sees
 * what is left; the next sync brings Kheengz's own count (every stock movement resends its product).
 */
export function takeFree(productId: string, variantId: string, milli: number): void {
  const row = db().getFirstSync<{ data: string }>("SELECT data FROM products WHERE id = ?", productId);
  if (!row) return;
  const product = JSON.parse(row.data) as SaleProduct;
  const variant = product.variants.find((v) => v.id === variantId);
  if (!variant || variant.free === null) return;
  variant.free = String(Math.max(0, Math.round(Number(variant.free) * 1000) - milli) / 1000);
  db().runSync("UPDATE products SET data = ? WHERE id = ?", JSON.stringify(product), productId);
}

export function getProduct(id: string): SaleProduct | null {
  const row = db().getFirstSync<{ data: string }>("SELECT data FROM products WHERE id = ?", id);
  return row ? (JSON.parse(row.data) as SaleProduct) : null;
}

/** The Products tab: every shop's products, searched, by stock state, 20 at a time with how many in all. */
export function listProducts({ state, search, limit }: { state: "all" | "low" | "out"; search: string; limit: number }): { rows: SaleProduct[]; total: number } {
  const where: string[] = ["1 = 1"];
  const params: (string | number)[] = [];
  if (state !== "all") {
    where.push("stock_state = ?");
    params.push(state);
  }
  if (search.trim()) {
    where.push("name LIKE ? ESCAPE '\\'");
    params.push(like(search.trim()));
  }
  const clause = where.join(" AND ");
  const total = db().getFirstSync<{ n: number }>(`SELECT COUNT(*) AS n FROM products WHERE ${clause}`, ...params)?.n ?? 0;
  const rows = db()
    .getAllSync<{ data: string }>(`SELECT data FROM products WHERE ${clause} ORDER BY name, id LIMIT ?`, ...params, limit)
    .map((r) => JSON.parse(r.data) as SaleProduct);
  return { rows, total };
}

export function productStateCounts(): Record<"all" | "low" | "out", number> {
  const rows = db().getAllSync<{ state: string | null; n: number }>("SELECT stock_state AS state, COUNT(*) AS n FROM products GROUP BY stock_state");
  const n = (s: string) => rows.find((r) => r.state === s)?.n ?? 0;
  return { all: rows.reduce((sum, r) => sum + r.n, 0), low: n("low"), out: n("out") };
}

/** The shops this phone can record sales for (from their products). */
export function saleShops(): { id: string; name: string }[] {
  return db().getAllSync<{ id: string; name: string }>("SELECT DISTINCT shop_id AS id, json_extract(data, '$.shop_name') AS name FROM products ORDER BY name");
}

export type OutboxState = "waiting" | "refused";

export interface OutboxRow {
  id: string;
  kind: "order_move" | "recorded_order" | "stock_change" | "photo_upload";
  record_id: string;
  label: string;
  body: string;
  created_at: string;
  state: OutboxState;
  message: string | null;
  tries: number;
}

export function outboxAdd(row: Pick<OutboxRow, "id" | "kind" | "record_id" | "label" | "body" | "created_at">): void {
  db().runSync("INSERT INTO outbox (id, kind, record_id, label, body, created_at) VALUES (?, ?, ?, ?, ?, ?)", row.id, row.kind, row.record_id, row.label, row.body, row.created_at);
}

export function outboxWaiting(): OutboxRow[] {
  return db().getAllSync<OutboxRow>("SELECT * FROM outbox WHERE state = 'waiting' ORDER BY created_at, id");
}

export function outboxGet(id: string): OutboxRow | null {
  return db().getFirstSync<OutboxRow>("SELECT * FROM outbox WHERE id = ?", id);
}

export function outboxFor(recordId: string): OutboxRow[] {
  return db().getAllSync<OutboxRow>("SELECT * FROM outbox WHERE record_id = ? ORDER BY created_at, id", recordId);
}

export function outboxCounts(): { waiting: number; refused: number } {
  const rows = db().getAllSync<{ state: OutboxState; n: number }>("SELECT state, COUNT(*) AS n FROM outbox GROUP BY state");
  const n = (s: OutboxState) => rows.find((r) => r.state === s)?.n ?? 0;
  return { waiting: n("waiting"), refused: n("refused") };
}

export function outboxDone(id: string): void {
  db().runSync("DELETE FROM outbox WHERE id = ?", id);
}

export function outboxRefuse(id: string, message: string): void {
  db().runSync("UPDATE outbox SET state = 'refused', message = ?, tries = tries + 1 WHERE id = ?", message, id);
}

/** A refused step sent again (after the stock was counted). */
export function outboxRetry(id: string): void {
  db().runSync("UPDATE outbox SET state = 'waiting', message = NULL WHERE id = ?", id);
}

/** Steps queued for a sale recorded here now belong to the order Kheengz made of it. */
export function outboxRemap(fromRecordId: string, toRecordId: string): void {
  db().runSync("UPDATE outbox SET record_id = ? WHERE record_id = ?", toRecordId, fromRecordId);
}

export function outboxTried(id: string): void {
  db().runSync("UPDATE outbox SET tries = tries + 1 WHERE id = ?", id);
}

// ── Where each download stopped ─────────────────────────────────────────

export interface SyncCursor {
  kind: string;
  server_time: string | null;
  next: string | null;
  done: number;
}

export function cursorOf(kind: string): SyncCursor | null {
  return db().getFirstSync<SyncCursor>("SELECT * FROM sync_state WHERE kind = ?", kind);
}

export function saveCursor(kind: string, values: Partial<Omit<SyncCursor, "kind">>): void {
  const current = cursorOf(kind) ?? { kind, server_time: null, next: null, done: 0 };
  const merged = { ...current, ...values };
  db().runSync(
    "INSERT INTO sync_state (kind, server_time, next, done) VALUES (?, ?, ?, ?) ON CONFLICT(kind) DO UPDATE SET server_time = excluded.server_time, next = excluded.next, done = excluded.done",
    kind, merged.server_time, merged.next, merged.done,
  );
}
