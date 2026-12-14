import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import * as SecureStore from "expo-secure-store";
import * as Device from "expo-device";
import { api, setApiSession } from "@/lib/api";
import type { User } from "@/lib/types";

const TOKEN_KEY = "kheengz.session";

interface Session {
  /** The API token, kept in the phone's secure storage (Keychain / Keystore), never in plain storage. */
  token: string | null;
  user: User | null;
  /** True while the stored token is read at start: the splash screen stays up. */
  isLoading: boolean;
  signIn: (login: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

/** The signed-in person (Expo Router's authentication pattern, SDK 58). */
export function useSession(): Session {
  const value = use(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}

/**
 * Who is signed in on this phone: the token read from secure storage at start, the person's profile from the API,
 * sign-in (`POST v1/auth/login` with the phone's name as the token's device) and sign-out (the token revoked on the
 * API, then forgotten here). A token the API refuses (401) signs the person out.
 */
export function SessionProvider({ children }: PropsWithChildren) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setLoading] = useState(true);

  const forget = useCallback(async () => {
    setToken(null);
    setUser(null);
    setApiSession(null, () => undefined);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await SecureStore.getItemAsync(TOKEN_KEY);
      if (stored) {
        setApiSession(stored, () => void forget());
        try {
          const profile = await api<{ data?: User } & Partial<User>>("GET", "auth/profile");
          if (!cancelled) {
            setToken(stored);
            setUser((profile.data ?? profile) as User);
          }
        } catch {
          // Refused or unreachable: start at sign-in rather than on screens that cannot load.
          if (!cancelled) await forget();
        }
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [forget]);

  const signIn = useCallback(
    async (login: string, password: string) => {
      const result = await api<{ token: string; user: User }>("POST", "auth/login", {
        body: { email: login.trim(), password, device_name: `Kheengz app on ${Device.deviceName ?? Device.modelName ?? "a phone"}` },
      });
      await SecureStore.setItemAsync(TOKEN_KEY, result.token);
      setApiSession(result.token, () => void forget());
      setToken(result.token);
      setUser(result.user);
    },
    [forget],
  );

  const signOut = useCallback(async () => {
    try {
      await api("POST", "auth/logout");
    } catch {
      // Already gone on the API, or offline: forgetting it here is what matters.
    }
    await forget();
  }, [forget]);

  const value = useMemo(() => ({ token, user, isLoading, signIn, signOut }), [token, user, isLoading, signIn, signOut]);
  return <SessionContext value={value}>{children}</SessionContext>;
}
