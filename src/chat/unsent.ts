import { useCallback, useSyncExternalStore } from "react";
import { ApiError } from "@/lib/api";
import type { ChatMessage, ChatSource, Unsent } from "@/chat/types";

/**
 * Messages written on this phone and not with Kheengz yet (D62), as in WhatsApp: shown at once with a clock, kept on
 * the phone, and sent in the order they were written when the network is there. One Kheengz refuses says why and waits
 * for the person; the ones after it still go.
 */

const keyOf = (id: string) => `chat-unsent:${id}`;
const read = (source: ChatSource, id: string) => source.kept<Unsent[]>(keyOf(id))?.data ?? [];

// What the screens hold, so a list is a new one only when it changed.
const shown = new Map<string, Unsent[]>();
const listeners = new Set<() => void>();
const sending = new Set<string>();

function write(source: ChatSource, id: string, list: Unsent[]) {
  source.keep(keyOf(id), list);
  shown.set(source.as + id, list);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    // Nobody is looking: the phone's own file is the truth again (a sign-out empties it).
    if (listeners.size === 0) shown.clear();
  };
}

export function useUnsent(source: ChatSource, id: string): Unsent[] {
  return useSyncExternalStore(
    subscribe,
    useCallback(() => {
      const key = source.as + id;
      let list = shown.get(key);
      if (!list) shown.set(key, (list = read(source, id)));
      return list;
    }, [id, source]),
  );
}

export const addUnsent = (source: ChatSource, id: string, message: Unsent) => write(source, id, [...read(source, id), message]);
export const dropUnsent = (source: ChatSource, id: string, messageId: string) => write(source, id, read(source, id).filter((m) => m.id !== messageId));
export const retryUnsent = (source: ChatSource, id: string, messageId: string) => write(source, id, read(source, id).map((m) => (m.id === messageId ? { ...m, refused: undefined } : m)));

/** Sends what waits, oldest first; stops at the first that finds no network or a server in trouble. */
export async function sendWaiting(source: ChatSource, id: string, onSent: (message: ChatMessage) => void): Promise<void> {
  const key = source.as + id;
  if (sending.has(key)) return;
  sending.add(key);
  try {
    for (let next = read(source, id).find((m) => !m.refused); next; next = read(source, id).find((m) => !m.refused)) {
      const message = next;
      try {
        const sent = await source.send(id, message);
        onSent(sent);
        dropUnsent(source, id, message.id);
      } catch (e) {
        // Too many tries and a server's own fault pass; a refusal does not.
        const passes = e instanceof ApiError && (e.offline || e.status === 401 || e.status === 429 || e.status >= 500);
        if (passes) return;
        write(source, id, read(source, id).map((m) => (m.id === message.id ? { ...m, refused: e instanceof ApiError ? e.message : "It could not be sent." } : m)));
      }
    }
  } finally {
    sending.delete(key);
  }
}
