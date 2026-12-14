/**
 * The Kheengz API from the phone: `EXPO_PUBLIC_API_URL` (".env", never committed: see .env.example) plus `/v1/...`,
 * the signed-in person's token as a Bearer header (Sanctum, as the API's `POST v1/auth/login` hands out), and every
 * failure as an ApiError carrying the API's own words (`{ message, code, errors: { field: [...] } }`).
 */

const BASE = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");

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

export async function api<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, options: { query?: Query; body?: unknown } = {}): Promise<T> {
  if (!BASE) throw new ApiError("The app has no server address. Set EXPO_PUBLIC_API_URL in .env and restart Expo.", 0);
  const params = new URLSearchParams();
  Object.entries(options.query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  });
  const url = `${BASE}/v1/${path.replace(/^\//, "")}${params.size ? `?${params}` : ""}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError("No connection to Kheengz. Check the phone's internet and try again.", 0);
  }

  const json = (await response.json().catch(() => ({}))) as {
    message?: string;
    code?: string;
    data?: Record<string, unknown>;
    errors?: Record<string, string[]>;
  };
  if (!response.ok) {
    if (response.status === 401 && token) onUnauthorised?.();
    const first = json.errors ? Object.values(json.errors)[0]?.[0] : undefined;
    const message = response.status === 429 ? "Too many tries. Wait a minute, then try again." : first ?? json.message ?? "Something went wrong. Try again.";
    throw new ApiError(message, response.status, json.errors ?? {}, json.code, json.data);
  }
  return json as T;
}
