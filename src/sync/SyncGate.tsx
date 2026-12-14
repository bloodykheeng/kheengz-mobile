import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, StyleSheet, Text, View } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "@/ctx";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { claimFor } from "@/db/local";
import { firstDownload, firstDownloadDone, syncNow } from "@/sync/engine";
import { getSyncState, setSyncState, useSyncState } from "@/sync/store";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";

/** A slow safety pass while the app is open, besides the ones when the network returns and when the app comes back. */
const EVERY = 60_000;

/**
 * Before the app opens on a phone for the first time, the shop's data comes down here, with how much of how much
 * (coding notes: never half-empty screens). With no network it says so and carries on by itself when the network
 * returns; Sign out is always there (never a dead end). After that the app syncs when the network returns, when it
 * comes back to the front, and once a minute.
 */
export function SyncGate({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const p = usePalette();
  // Nothing is read or downloaded before the phone knows whose copy it is.
  if (!user) return <ActivityIndicator style={{ flex: 1, backgroundColor: p.background }} color={p.brand} />;
  return (
    <GateFor key={user.id} userId={user.id}>
      {children}
    </GateFor>
  );
}

function GateFor({ userId, children }: { userId: string; children: ReactNode }) {
  const { signOut } = useSession();
  const p = usePalette();
  const sync = useSyncState();
  // The phone's copy is claimed for this person first (another person's data is wiped), then: downloaded before?
  const [ready, setReady] = useState(() => {
    claimFor(userId);
    return firstDownloadDone();
  });

  const download = useCallback(async () => {
    setSyncState({ firstDownloadProblem: null });
    try {
      await firstDownload();
      setReady(true);
    } catch (e) {
      setSyncState({ firstDownloadProblem: e instanceof ApiError && !e.offline ? e.message : "Waiting for the internet. The download carries on by itself when the network is back." });
    }
  }, []);


  // NetInfo answers at once with the network as it is, then on every change. The first answer opens the app (the
  // first download, or a pass to send what waits and fetch what changed); the network coming back does the same.
  useEffect(() => {
    let wasOnline: boolean | null = null;
    const stop = NetInfo.addEventListener((net) => {
      const online = net.isConnected !== false;
      if (!online) setSyncState({ online: false, offlineSince: getSyncState().offlineSince ?? new Date().toISOString() });
      if (wasOnline === null || (online && wasOnline === false)) {
        if (firstDownloadDone()) void syncNow().catch(() => undefined);
        else void download();
      }
      wasOnline = online;
    });
    return stop;
  }, [download]);

  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => void syncNow().catch(() => undefined), EVERY);
    const app = AppState.addEventListener("change", (s) => {
      if (s === "active") void syncNow().catch(() => undefined);
    });
    return () => {
      clearInterval(timer);
      app.remove();
    };
  }, [ready]);

  if (ready) return children;

  const progress = sync.firstDownload;
  const percent = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: p.background }]}>
      <View style={styles.body}>
        <Text style={[styles.title, { color: p.text }]}>Getting your shop ready</Text>
        <Text style={{ color: p.muted, fontSize: 15, lineHeight: 21 }}>
          This happens once on this phone. Your orders come down now, so the app works even when the network is off.
        </Text>
        <View style={[styles.bar, { backgroundColor: p.border }]}>
          <View style={[styles.fill, { backgroundColor: p.brand, width: `${percent ?? 0}%` }]} />
        </View>
        <Text style={{ color: p.text, fontWeight: "700" }}>
          {progress ? `${percent ?? 0}% · ${progress.done.toLocaleString("en-UG")} of ${progress.total.toLocaleString("en-UG")} orders` : "Starting…"}
        </Text>
        {sync.firstDownloadProblem ? (
          <Notice tone="warning" action={<Button compact variant="secondary" label="Try now" onPress={() => void download()} />}>
            {sync.firstDownloadProblem}
          </Notice>
        ) : (
          <ActivityIndicator color={p.brand} />
        )}
        <Button variant="ghost" icon="logout" label="Sign out" onPress={() => void signOut()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, justifyContent: "center", padding: 24, gap: 14 },
  title: { fontSize: 26, fontWeight: "800" },
  bar: { height: 10, borderRadius: 5, overflow: "hidden" },
  fill: { height: 10, borderRadius: 5 },
});
