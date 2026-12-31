import { useCallback, useEffect, useMemo, useState } from "react";
import { useIsFocused } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ulid } from "@/lib/ulid";
import type { ChatMessage, ChatPage, ChatSource, Unsent } from "@/chat/types";
import { addUnsent, dropUnsent, retryUnsent, sendWaiting, useUnsent } from "@/chat/unsent";

const merge = (have: ChatMessage[], add: ChatMessage[]) => [...new Map([...have, ...add].map((m) => [m.id, m])).values()].sort((a, b) => a.sequence - b.sequence);
/** What the phone keeps of a chat to open it with: a page, as the API gives it. */
const KEPT = 30;
/**
 * A chat's files are private: each link runs out some hours after it was given (App\Models\Attachment::address, 6). Before
 * that the newest page is read whole again, not only what came after it, or yesterday's photos would not open.
 */
const LINKS_LAST = 4 * 3_600_000;
const readWhole = new Map<string, number>();

/**
 * One conversation, open at once with what the phone kept (Letshego's lesson: nothing on screen waits for the network),
 * then only what came after it, every few seconds while it is on screen.
 */
export function useChat(source: ChatSource, id: string) {
  const client = useQueryClient();
  const focused = useIsFocused();
  const queryKey = useMemo(() => ["chat", source.as, id], [id, source]);
  const unsent = useUnsent(source, id);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const put = useCallback(
    (change: (now: ChatPage) => ChatPage) => {
      const now = client.getQueryData<ChatPage>(queryKey);
      if (!now) return;
      const next = change(now);
      client.setQueryData(queryKey, next);
      source.keep(`chat:${id}`, { ...next, data: next.data.slice(-KEPT), more: next.more || next.data.length > KEPT });
    },
    [client, id, queryKey, source],
  );

  const chat = useQuery({
    queryKey,
    queryFn: async () => {
      const have = client.getQueryData<ChatPage>(queryKey);
      let next: ChatPage;
      const name = queryKey.join();
      if (!have || have.data.length === 0 || Date.now() - (readWhole.get(name) ?? 0) > LINKS_LAST) {
        next = await source.messages(id, {});
        readWhole.set(name, Date.now());
      } else {
        // From the first file still being made ready, or from the last message.
        const unfinished = have.data.find((m) => m.media.some((f) => f.status === "Processing"));
        const page = await source.messages(id, { after: unfinished ? unfinished.sequence - 1 : have.data[have.data.length - 1].sequence });
        const now = client.getQueryData<ChatPage>(queryKey) ?? have;
        next = { ...page, data: merge(now.data, page.data), more: now.more };
      }
      source.keep(`chat:${id}`, { ...next, data: next.data.slice(-KEPT), more: next.more || next.data.length > KEPT });
      return next;
    },
    initialData: () => source.kept<ChatPage>(`chat:${id}`)?.data,
    initialDataUpdatedAt: 0,
    refetchInterval: focused ? 4_000 : false,
  });

  const go = useCallback(
    () => void sendWaiting(source, id, (sent) => put((now) => ({ ...now, data: merge(now.data, [sent]), conversation: { ...now.conversation, last_sequence: Math.max(now.conversation.last_sequence, sent.sequence), read_sequence: Math.max(now.conversation.read_sequence, sent.sequence) } }))),
    [id, put, source],
  );
  // Kheengz answered, so the network is there: what waits goes.
  const answeredAt = chat.isError ? 0 : chat.dataUpdatedAt;
  useEffect(() => {
    if (answeredAt > 0) go();
  }, [answeredAt, go]);

  const older = async () => {
    const have = client.getQueryData<ChatPage>(queryKey);
    if (!have?.more || loadingOlder || have.data.length === 0) return;
    setLoadingOlder(true);
    try {
      const page = await source.messages(id, { before: have.data[0].sequence });
      client.setQueryData<ChatPage>(queryKey, (now) => now && { ...now, data: merge(page.data, now.data), more: page.more });
    } catch {
      // No network: scrolling up again asks again.
    } finally {
      setLoadingOlder(false);
    }
  };

  // Seen, once it is on a screen someone is looking at.
  const last = chat.data?.conversation.last_sequence ?? 0;
  const seen = chat.data?.conversation.read_sequence ?? 0;
  useEffect(() => {
    if (!focused || last <= seen) return;
    void source
      .read(id, last)
      .then(() => {
        put((now) => ({ ...now, conversation: { ...now.conversation, read_sequence: Math.max(now.conversation.read_sequence, last), unread: 0 } }));
        void client.invalidateQueries({ predicate: (q) => /chats|chat-unread/.test(JSON.stringify(q.queryKey)) });
      })
      .catch(() => undefined); // The next answer marks it.
  }, [client, focused, id, last, put, seen, source]);

  return {
    chat,
    unsent,
    loadingOlder,
    older,
    send: (message: Omit<Unsent, "id" | "at">) => {
      addUnsent(source, id, { ...message, id: ulid(), at: new Date().toISOString() });
      go();
    },
    retry: (messageId: string) => {
      retryUnsent(source, id, messageId);
      go();
    },
    drop: (messageId: string) => dropUnsent(source, id, messageId),
  };
}
