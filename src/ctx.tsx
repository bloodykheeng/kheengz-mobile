import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import * as SecureStore from "expo-secure-store";
import * as Device from "expo-device";
import { api, ApiError, setApiSession } from "@/lib/api";
import { wipe } from "@/db/local";
import { setBusinessTimezone } from "@/lib/period";
import type { User } from "@/lib/types";

const TOKEN_KEY = "kheengz.session";
/** The person as the API last described them, so the app opens with no network (D45: offline first). */
const USER_KEY = "kheengz.user";
/** The business's zone as the API last sent it, so "today" on Home is the business's day offline too (lib/period). */
const ZONE_KEY = "kheengz.business_zone";

/** What the sign-in and the confirmed email answer with. */
export interface SignInAnswer {
  token: string;
  user: User;
  business_timezone?: string;
}

/** The `app` the sign-in names, so the API lets only vendors' people in (kheengz-laravel docs/phone-app.md). */
export const SHOP_APP = "shops";

interface Session {
  /** The API token, kept in the phone's secure storage (Keychain / Keystore), never in plain storage. */
  token: string | null;
  user: User | null;
  /** True while the stored session is read at start: the splash screen stays up. */
  isLoading: boolean;
  /** Email, phone or username and the password. Throws the API's ApiError (`email_unverified`, `role_not_on_app`). */
  signIn: (login: string, password: string) => Promise<void>;
  /** A sign-in finished elsewhere (an emailed code confirmed): keep the token, the person and the business's zone. */
  finishSignIn: (answer: SignInAnswer) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

/** The signed-in person (Expo Router's authentication pattern, SDK 58). */
export function useSession(): Session {
  const value = use(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}

/** The token's name on the API's list of devices: "Kheengz app on Farouk's Galaxy A15". */
/**
 * The business's zone the API sent, used at once and kept for the next start. An answer without one (an older
 * server) changes nothing kept.
 */
async function keepZone(zone: string | undefined) {
  if (!zone) return;
  setBusinessTimezone(zone);
  await SecureStore.setItemAsync(ZONE_KEY, zone);
}

export const deviceName = () => `Kheengz app on ${Device.deviceName ?? Device.modelName ?? "a phone"}`;

/**
 * Who is signed in on this phone. At start the stored token and person are used at once, so the app opens offline;
 * the profile is then refreshed in the background. Only the API refusing the token (401) signs the person out,
 * never a missing network.
 */
export function SessionProvider({ children }: PropsWithChildren) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setLoading] = useState(true);

  /**
   * Signed out. `chosen`: the person tapped Sign out (after being told about work not sent), so the shop's data leaves
   * the phone with them. Otherwise Kheengz stopped taking the token (a 401: the device removed, the password changed):
   * the phone's copy stays, with work not yet sent, and the same person signing in again carries on; anyone else
   * starts from an empty copy (`claimFor`). Wiping here lost an offline photo on 14 Dec 2026.
   */
  const forget = useCallback(async (chosen: boolean) => {
    setToken(null);
    setUser(null);
    setApiSession(null, () => undefined);
    if (chosen) wipe();
    await Promise.all([SecureStore.deleteItemAsync(TOKEN_KEY), SecureStore.deleteItemAsync(USER_KEY)]);
  }, []);

  const keep = useCallback(
    async ({ token: newToken, user: person, business_timezone }: SignInAnswer) => {
      await Promise.all([SecureStore.setItemAsync(TOKEN_KEY, newToken), SecureStore.setItemAsync(USER_KEY, JSON.stringify(person)), keepZone(business_timezone)]);
      setApiSession(newToken, () => void forget(false));
      setToken(newToken);
      setUser(person);
    },
    [forget],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [stored, storedUser, storedZone] = await Promise.all([
        SecureStore.getItemAsync(TOKEN_KEY),
        SecureStore.getItemAsync(USER_KEY),
        SecureStore.getItemAsync(ZONE_KEY),
      ]);
      // Before the splash goes, so Home's first "today" is already the business's.
      setBusinessTimezone(storedZone);
      if (stored && !cancelled) {
        setApiSession(stored, () => void forget(false));
        setToken(stored);
        const kept = storedUser ? (JSON.parse(storedUser) as Partial<User>) : null;
        if (kept?.id && kept.name) setUser(kept as User);
      }
      if (!cancelled) setLoading(false);
      if (!stored) return;
      try {
        // `GET auth/profile` answers `{ message, user, permissions, business_timezone }`.
        const { user: fresh, business_timezone } = await api<{ user: User; business_timezone?: string }>("GET", "auth/profile");
        if (!cancelled) {
          await Promise.all([SecureStore.setItemAsync(USER_KEY, JSON.stringify(fresh)), keepZone(business_timezone)]);
          setUser(fresh);
        }
      } catch (e) {
        // Offline or the server down: carry on with what the phone knows. A 401 has already signed out (lib/api).
        if (!(e instanceof ApiError)) throw e;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [forget]);

  const signIn = useCallback(
    async (login: string, password: string) => {
      const result = await api<SignInAnswer>("POST", "auth/login", {
        body: { email: login.trim(), password, device_name: deviceName(), app: SHOP_APP },
      });
      await keep(result);
    },
    [keep],
  );

  const signOut = useCallback(async () => {
    try {
      await api("POST", "auth/logout");
    } catch {
      // Already gone on the API, or offline: forgetting it here is what matters.
    }
    await forget(true);
  }, [forget]);

  const value = useMemo(() => ({ token, user, isLoading, signIn, finishSignIn: keep, signOut }), [token, user, isLoading, signIn, keep, signOut]);
  return <SessionContext value={value}>{children}</SessionContext>;
}
