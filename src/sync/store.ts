import { useSyncExternalStore } from "react";

/**
 * Where the phone stands with Kheengz, for the sync line every screen shows ("All sent", "3 waiting to send",
 * "Offline since 2:10 PM") and for screens to read the phone's copy again after a change (`version`).
 */
export interface SyncState {
  online: boolean;
  /** When the network went (ISO), while offline. */
  offlineSince: string | null;
  /** A pass running now. */
  syncing: boolean;
  /** The last pass that reached Kheengz (ISO). */
  lastSynced: string | null;
  /** Work done on the phone not yet accepted, and work Kheengz refused. */
  waiting: number;
  refused: number;
  /** The first download on this phone: rows so far of rows in all, while it runs. */
  firstDownload: { done: number; total: number } | null;
  /** Why the first download stopped (no network, or Kheengz's words), shown with Try now. */
  firstDownloadProblem: string | null;
  /** Bumped after every write to the phone's copy, so screens read it again. */
  version: number;
}

let state: SyncState = { online: true, offlineSince: null, syncing: false, lastSynced: null, waiting: 0, refused: 0, firstDownload: null, firstDownloadProblem: null, version: 0 };
const listeners = new Set<() => void>();

export function getSyncState(): SyncState {
  return state;
}

export function setSyncState(patch: Partial<SyncState>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

/** The phone's copy changed: screens reading it read again. */
export function bumpVersion(): void {
  setSyncState({ version: state.version + 1 });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(subscribe, getSyncState, getSyncState);
}

const reads = new Map<string, { version: number; value: unknown }>();

/**
 * A read of the phone's copy that is read again whenever the copy changes (after a sync, a move, a refusal): the
 * screen subscribes to the sync store, and the value is kept until the next change. `key` names the read and its
 * inputs ("orders|waiting|0772|20"), so two screens never share one by mistake.
 */
export function useLocalRead<T>(key: string, read: () => T): T {
  const snapshot = () => {
    const kept = reads.get(key);
    if (kept && kept.version === state.version) return kept.value as T;
    const value = read();
    reads.set(key, { version: state.version, value });
    return value;
  };
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}