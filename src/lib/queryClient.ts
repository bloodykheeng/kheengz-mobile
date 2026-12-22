import { AppState, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/**
 * React Native tells React Query nothing by itself (TanStack Query's React Native guide): without these two, a screen
 * never refreshes when the network comes back or when the app is opened again from the background.
 */
onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((state) => setOnline(!!state.isConnected)));

AppState.addEventListener("change", (status) => {
  if (Platform.OS !== "web") focusManager.setFocused(status === "active");
});

/**
 * The app's one client. Screens open with what the phone kept (src/lib/kept.ts, market/api.ts) and ask Kheengz behind
 * it; `networkMode: "always"` lets that question run offline too, so it fails at once with "offline" and the screen says
 * so beside the kept copy, instead of waiting paused. An offline failure is not retried (the network coming back
 * refetches instead); another failure is tried once more.
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: "always",
        staleTime: 15_000,
        retry: (count, error) => !(error instanceof ApiError && error.offline) && count < 1,
      },
      mutations: { networkMode: "always" },
    },
  });
}
