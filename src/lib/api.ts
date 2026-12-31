/**
 * The Kheengz API from the phone: `EXPO_PUBLIC_API_URL` (".env", never committed: see .env.example) plus `/v1/...`,
 * the signed-in person's token as a Bearer header (Sanctum, as the API's `POST v1/auth/login` hands out), and every
 * failure as an ApiError carrying the API's own words (`{ message, code, errors: { field: [...] } }`).
 */

import { fetch as expoFetch } from "expo/fetch";
import { File } from "expo-file-system";
import { createUploadTask, FileSystemUploadType } from "expo-file-system/legacy";

const BASE = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");

/**
 * A photo's address as the phone can open it. The API builds file addresses from its own APP_URL; on a developer's
 * computer that is "localhost", which on the phone means the phone itself, so the API's own address is used instead.
 * On a live server the address is already right and is left alone.
 */
export function mediaUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const media = new URL(url);
    if (media.hostname !== "localhost" && media.hostname !== "127.0.0.1") return url;
    const api = new URL(BASE);
    media.protocol = api.protocol;
    media.host = api.host;
    return media.toString();
  } catch {
    return url;
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    /** The HTTP status; 0 when there was no answer at all (offline, the server down or unreachable). */
    public readonly status: number,
    public readonly errors: Record<string, string[]> = {},
    /** The API's own reason where a screen must act on it (`email_unverified`, `role_not_on_app`). */
    public readonly code?: string,
    /** What came with that reason (the email a code went to). */
    public readonly data?: Record<string, unknown>,
  ) {
    super(message);
  }

  /** The first message for a field, when the API named one. */
  field(name: string): string | undefined {
    return this.errors[name]?.[0];
  }

  /** No answer at all: the phone is offline or the server cannot be reached. */
  get offline(): boolean {
    return this.status === 0;
  }
}

let token: string | null = null;
let onUnauthorised: (() => void) | null = null;

/** Set by the session (src/ctx.tsx): the token to send, and what to do when the API no longer accepts it. */
export function setApiSession(value: string | null, signOut: () => void) {
  token = value;
  onUnauthorised = signOut;
}

type Query = Record<string, string | number | undefined | null>;

/**
 * A file on the phone sent as a form (a product photo), the other fields as text, the same token and the same errors
 * as `api`, reporting how much has gone (0 to 1) so the photo can show it. expo-file-system's upload task reads the
 * file natively: React Native's own `{ uri, name, type }` form file fails at once inside Expo Go, whose app folder
 * has "%2540" in its path (14 Dec 2026).
 */
export async function uploadFile<T>(path: string, fileUri: string, field: string, fields: Record<string, string>, onProgress: (share: number) => void): Promise<T> {
  if (!BASE) throw new ApiError("The app has no server address. Set EXPO_PUBLIC_API_URL in .env and restart Expo.", 0);
  const task = createUploadTask(
    `${BASE}/v1/${path.replace(/^\//, "")}`,
    fileUri,
    {
      httpMethod: "POST",
      uploadType: FileSystemUploadType.MULTIPART,
      fieldName: field,
      mimeType: "image/jpeg",
      parameters: fields,
      headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    },
    ({ totalBytesSent, totalBytesExpectedToSend }) => onProgress(totalBytesExpectedToSend > 0 ? totalBytesSent / totalBytesExpectedToSend : 0),
  );
  let result: Awaited<ReturnType<typeof task.uploadAsync>>;
  try {
    result = await task.uploadAsync();
  } catch {
    throw new ApiError("No connection to Kheengz. Check the phone's internet and try again.", 0);
  }
  if (!result) throw new ApiError("The upload was stopped.", 0);
  return answer<T>(result.status, result.body);
}

export async function api<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, options: { query?: Query; body?: unknown } = {}): Promise<T> {
  if (!BASE) throw new ApiError("The app has no server address. Set EXPO_PUBLIC_API_URL in .env and restart Expo.", 0);
  const params = new URLSearchParams();
  Object.entries(options.query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  });
  const url = `${BASE}/v1/${path.replace(/^\//, "")}${params.size ? `?${params}` : ""}`;

  return send<T>(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

/** Fields and files as one form. expo/fetch reads expo-file-system's File natively (see uploadFile for why). */
export function formOf(fields: Record<string, string | undefined>, files: { field: string; uri: string }[]): FormData {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => v && form.append(k, v));
  files.forEach((f) => form.append(f.field, new File(f.uri) as unknown as Blob));
  return form;
}

/** A post with several files, as the signed-in person. */
export async function postForm<T>(path: string, form: FormData): Promise<T> {
  if (!BASE) throw new ApiError("The app has no server address. Set EXPO_PUBLIC_API_URL in .env and restart Expo.", 0);
  let response: Awaited<ReturnType<typeof expoFetch>>;
  try {
    response = await expoFetch(`${BASE}/v1/${path}`, { method: "POST", headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: form });
  } catch {
    throw new ApiError("No connection to Kheengz. Check the phone's internet and try again.", 0);
  }
  return answer<T>(response.status, await response.text().catch(() => ""));
}

/** One request and the API's answer: the JSON, or an ApiError in the API's own words (offline: status 0). */
async function send<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError("No connection to Kheengz. Check the phone's internet and try again.", 0);
  }
  return answer<T>(response.status, await response.text().catch(() => ""));
}

/** The API's answer read: the JSON, or an ApiError in the API's own words (a 401 signs the person out). */
function answer<T>(status: number, body: string): T {
  let json: { message?: string; code?: string; data?: Record<string, unknown>; errors?: Record<string, string[]> } = {};
  try {
    json = body ? (JSON.parse(body) as typeof json) : {};
  } catch {
    // Not JSON (a proxy's error page): the status says enough.
  }
  if (status < 200 || status >= 300) {
    if (status === 401 && token) onUnauthorised?.();
    const first = json.errors ? Object.values(json.errors)[0]?.[0] : undefined;
    const message = status === 429 ? "Too many tries. Wait a minute, then try again." : (first ?? json.message ?? "Something went wrong. Try again.");
    throw new ApiError(message, status, json.errors ?? {}, json.code, json.data);
  }
  return json as T;
}
