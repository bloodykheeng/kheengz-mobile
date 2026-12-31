import { useCallback, useRef, useState, type ComponentRef } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePalette } from "@/constants/brand";
import { ApiError, mediaUrl } from "@/lib/api";
import { ugx } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { type Picked } from "@/market/feedback";
import { MediaPicker, MediaRow } from "@/market/MediaRow";
import type { Media } from "@/market/types";
import type { Card, ChatMessage, ChatSource, Unsent } from "@/chat/types";
import { useChat } from "@/chat/useChat";
import { Recorder, VoiceNote } from "@/chat/Voice";

const time = (iso: string) => {
  const d = new Date(iso);
  return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "am" : "pm"}`;
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = (iso: string) => {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

type Line = { key: string; day: string | null; message?: ChatMessage; unsent?: Unsent };

/**
 * One conversation on the phone, as in WhatsApp (D62): the newest at the bottom, a clock on what has not gone yet, one
 * tick sent and two seen. The same screen for a buyer and for a shop; each says where a product or an order opens.
 */
export function Chat({ source, id, title, card, onProduct, onOrder }: {
  source: ChatSource;
  id: string;
  /** Until the chat itself has been read. */
  title?: string;
  card?: Card | null;
  onProduct: (shop: string, product: string) => void;
  onOrder: (order: NonNullable<ChatMessage["order"]>) => void;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { chat, unsent, send, retry, drop, older, loadingOlder } = useChat(source, id);
  const [about, setAbout] = useState<Card | null>(card ?? null);
  const list = useRef<FlatList<Line>>(null);
  const root = useRef<ComponentRef<typeof View>>(null);
  // How far down the screen the chat begins (the header), for the keyboard to push it up by the right amount.
  const [top, setTop] = useState(0);

  const conversation = chat.data?.conversation;
  const other = conversation?.with;
  const messages = chat.data?.data ?? [];
  const lines: Line[] = [
    ...messages.map((m, i) => ({ key: m.id, message: m, day: i === 0 || day(messages[i - 1].created_at) !== day(m.created_at) ? day(m.created_at) : null })),
    ...unsent.filter((u) => !messages.some((m) => m.id === u.id)).map((u) => ({ key: u.id, unsent: u, day: null })),
  ].reverse();

  return (
    <View ref={root} style={{ flex: 1, backgroundColor: p.background }} onLayout={() => root.current?.measureInWindow((_x, y) => setTop(y))}>
      <Stack.Screen
        options={{
          title: other?.name ?? title ?? "Chat",
          headerRight: () =>
            other?.phone ? (
              <Pressable onPress={() => void Linking.openURL(`tel:${other.phone}`)} accessibilityRole="button" accessibilityLabel={`Call ${other.name}`} hitSlop={10}><Icon name="phone" size={22} color={p.brandText} /></Pressable>
            ) : null,
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={top}>
        {!chat.data && chat.isError && unsent.length === 0 ? (
          <View style={styles.empty}>
            <Text style={{ color: p.text, textAlign: "center" }}>{chat.error instanceof ApiError ? chat.error.message : "The messages did not load."}</Text>
            <Button variant="secondary" label="Try again" onPress={() => void chat.refetch()} />
          </View>
        ) : !chat.data ? (
          <View style={{ padding: 12, flex: 1 }}><CardSkeleton /></View>
        ) : lines.length === 0 ? (
          <View style={styles.empty}><Text style={{ color: p.muted, textAlign: "center" }}>{`Say hello. ${other?.type === "Buyer" ? "They" : (other?.name ?? "They")} will see it at once.`}</Text></View>
        ) : (
          <FlatList
            ref={list}
            inverted
            data={lines}
            keyExtractor={(l) => l.key}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 12, gap: 6 }}
            keyboardShouldPersistTaps="handled"
            onEndReachedThreshold={0.6}
            onEndReached={() => void older()}
            // What is being read stays still as a new message comes in below it.
            maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
            ListFooterComponent={loadingOlder ? <Text style={{ color: p.muted, textAlign: "center", padding: 8 }}>Loading older messages...</Text> : undefined}
            renderItem={({ item }) => (
              <View>
                {item.day && <Text style={[styles.day, { color: p.muted, backgroundColor: p.card }]}>{item.day}</Text>}
                {item.message ? <Bubble message={item.message} seen={item.message.sequence <= (conversation?.their_read_sequence ?? 0)} onProduct={onProduct} onOrder={onOrder} /> : item.unsent ? <Waiting message={item.unsent} onRetry={() => retry(item.key)} onDrop={() => drop(item.key)} /> : null}
              </View>
            )}
          />
        )}
        {chat.isError && chat.data && <Text style={{ color: p.muted, textAlign: "center", fontSize: 12, paddingBottom: 4 }}>{chat.error instanceof ApiError && chat.error.offline ? "Waiting for network" : "Trying again"}</Text>}
        {/* The box keeps clear of the phone's own bar at the bottom. */}
        <View style={{ paddingBottom: insets.bottom, backgroundColor: p.card, borderTopWidth: 1, borderTopColor: p.border }}>
          {chat.data && (
            <Composer
              limits={chat.data.limits}
              about={about}
              onDropAbout={() => setAbout(null)}
              onSend={(message) => {
                send({ ...message, card: about });
                setAbout(null);
                list.current?.scrollToOffset({ offset: 0, animated: true });
              }}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Bubble({ message: m, seen, onProduct, onOrder }: { message: ChatMessage; seen: boolean; onProduct: (shop: string, product: string) => void; onOrder: (order: NonNullable<ChatMessage["order"]>) => void }) {
  const p = usePalette();
  const fg = m.mine ? p.onBrand : p.text;
  const soft = m.mine ? "rgba(255,255,255,0.8)" : p.muted;
  const inset = { backgroundColor: m.mine ? "rgba(0,0,0,0.18)" : p.background };
  const pictures = m.media.filter((f) => f.kind !== "Voice") as Media[];
  return (
    <View style={[styles.bubble, m.mine ? [styles.mine, { backgroundColor: p.brand }] : [styles.theirs, { backgroundColor: p.card, borderColor: p.border, borderWidth: 1 }]]}>
      {m.product && (
        <Pressable onPress={() => onProduct(m.product!.shop_slug, m.product!.slug)} accessibilityRole="button" accessibilityLabel={`Open ${m.product.name}`} style={[styles.card, inset]}>
          {m.product.photo_url && <Image source={{ uri: mediaUrl(m.product.photo_url) }} style={styles.thumb} contentFit="cover" cachePolicy="disk" />}
          <View style={{ flexShrink: 1 }}>
            <Text style={{ color: fg, fontWeight: "700" }} numberOfLines={2}>{m.product.name}</Text>
            <Text style={{ color: soft }}>{ugx(m.product.price)}</Text>
          </View>
        </Pressable>
      )}
      {m.order && (
        <Pressable onPress={() => onOrder(m.order!)} accessibilityRole="button" accessibilityLabel={`Open order ${m.order.reference}`} style={[styles.card, inset]}>
          <Icon name="receipt" size={22} color={fg} />
          <View style={{ flexShrink: 1 }}>
            <Text style={{ color: fg, fontWeight: "700" }}>{m.order.reference}</Text>
            <Text style={{ color: soft }}>{`${m.order.status}, ${ugx(m.order.total)}`}</Text>
          </View>
        </Pressable>
      )}
      <MediaRow media={pictures} by={m.mine ? "you" : "them"} />
      {m.media.filter((f) => f.kind === "Voice").map((v) =>
        v.url ? <VoiceNote key={v.id} uri={mediaUrl(v.url) ?? v.url} seconds={v.duration_seconds} color={fg} /> : <Text key={v.id} style={{ color: soft }}>{v.status === "Failed" ? "This voice note could not be used" : "Voice note, getting ready"}</Text>,
      )}
      {m.body && <Text style={{ color: fg, fontSize: 16, lineHeight: 22 }} selectable>{m.body}</Text>}
      <View style={styles.foot}>
        {m.by && <Text style={{ color: soft, fontSize: 11, flexShrink: 1 }} numberOfLines={1}>{m.by}</Text>}
        <Text style={{ color: soft, fontSize: 11 }}>{time(m.created_at)}</Text>
        {m.mine && <View accessible accessibilityLabel={seen ? "Seen" : "Sent"}><Icon name={seen ? "ticks" : "tick"} size={14} color={soft} /></View>}
      </View>
    </View>
  );
}

function Waiting({ message: m, onRetry, onDrop }: { message: Unsent; onRetry: () => void; onDrop: () => void }) {
  const p = usePalette();
  return (
    <View style={{ gap: 4 }}>
      <View style={[styles.bubble, styles.mine, { backgroundColor: p.brand, opacity: m.refused ? 0.65 : 0.85 }]}>
        {m.card && <Text style={{ color: p.onBrand, fontWeight: "700" }}>{m.card.label}</Text>}
        {m.files.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{m.files.map((f) => <Image key={f.uri} source={{ uri: f.uri }} style={styles.waiting} contentFit="cover" />)}</View>
        )}
        {m.voice && <VoiceNote uri={m.voice} seconds={null} color={p.onBrand} />}
        {m.body !== "" && <Text style={{ color: p.onBrand, fontSize: 16, lineHeight: 22 }}>{m.body}</Text>}
        <View style={styles.foot}>
          <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 11 }}>{time(m.at)}</Text>
          {!m.refused && <View accessible accessibilityLabel="Not sent yet"><Icon name="clock" size={13} color="rgba(255,255,255,0.8)" /></View>}
        </View>
      </View>
      {m.refused && (
        <View style={styles.refused}>
          <Text style={{ color: p.danger, fontSize: 13, flexShrink: 1 }}>{`Not sent. ${m.refused}`}</Text>
          <Pressable onPress={onRetry} hitSlop={10} accessibilityRole="button"><Text style={{ color: p.brandText, fontWeight: "700" }}>Try again</Text></Pressable>
          <Pressable onPress={onDrop} hitSlop={10} accessibilityRole="button"><Text style={{ color: p.danger, fontWeight: "700" }}>Remove</Text></Pressable>
        </View>
      )}
    </View>
  );
}

function Composer({ limits, about, onDropAbout, onSend }: { limits: Parameters<typeof MediaPicker>[0]["limits"] & { voice_seconds: number }; about: Card | null; onDropAbout: () => void; onSend: (message: { body: string; files: Picked[]; voice: string | null }) => void }) {
  const p = usePalette();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<Picked[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [recording, setRecording] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const something = body.trim() !== "" || files.length > 0 || about !== null;
  const stopped = useCallback((why: string) => {
    setProblem(why);
    setRecording(false);
  }, []);

  const submit = () => {
    onSend({ body: body.trim(), files, voice: null });
    setBody("");
    setFiles([]);
    setAttaching(false);
    setProblem(null);
  };

  return (
    <View style={styles.composer}>
      {about && (
        <View style={[styles.about, { backgroundColor: p.background }]}>
          <Text style={{ color: p.text, flex: 1 }} numberOfLines={1}>{`About: ${about.label}`}</Text>
          <Pressable onPress={onDropAbout} hitSlop={12} accessibilityRole="button" accessibilityLabel="Leave it out"><Icon name="x" size={16} color={p.muted} /></Pressable>
        </View>
      )}
      {(attaching || files.length > 0) && !recording && <MediaPicker files={files} onChange={setFiles} limits={limits} />}
      {recording ? (
        <Recorder
          maxSeconds={limits.voice_seconds}
          onProblem={stopped}
          onDone={(uri) => {
            setRecording(false);
            if (uri) onSend({ body: "", files: [], voice: uri });
          }}
        />
      ) : (
        <View style={styles.box}>
          <Pressable onPress={() => setAttaching((a) => !a)} accessibilityRole="button" accessibilityLabel="Add photos or videos" accessibilityState={{ expanded: attaching }} style={styles.round}><Icon name="attach" size={24} color={p.muted} /></Pressable>
          <TextInput value={body} onChangeText={setBody} multiline maxLength={4000} placeholder="Write a message" placeholderTextColor={p.muted} accessibilityLabel="Message" style={[styles.input, { color: p.text, borderColor: p.border, backgroundColor: p.background }]} />
          {something || limits.voice_seconds === 0 ? (
            <Pressable onPress={submit} disabled={!something} accessibilityRole="button" accessibilityLabel="Send" style={[styles.round, { backgroundColor: p.brand, opacity: something ? 1 : 0.4 }]}><Icon name="send" size={20} color={p.onBrand} /></Pressable>
          ) : (
            <Pressable onPress={() => { setProblem(null); setRecording(true); }} accessibilityRole="button" accessibilityLabel="Record a voice note" style={[styles.round, { backgroundColor: p.brand }]}><Icon name="mic" size={22} color={p.onBrand} /></Pressable>
          )}
        </View>
      )}
      {problem && <Text style={{ color: p.danger, fontSize: 13 }}>{problem}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  day: { alignSelf: "center", fontSize: 12, fontWeight: "700", borderRadius: 999, overflow: "hidden", paddingHorizontal: 12, paddingVertical: 4, marginVertical: 10 },
  bubble: { maxWidth: "82%", borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8, gap: 4 },
  mine: { alignSelf: "flex-end", borderBottomRightRadius: 5 },
  theirs: { alignSelf: "flex-start", borderBottomLeftRadius: 5 },
  card: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 12, padding: 8 },
  thumb: { width: 48, height: 48, borderRadius: 8 },
  waiting: { width: 84, height: 84, borderRadius: 10 },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 5 },
  refused: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: 14, minHeight: 32 },
  composer: { padding: 8, gap: 8 },
  about: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  box: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  input: { flex: 1, minHeight: 46, maxHeight: 130, borderWidth: 1, borderRadius: 23, paddingHorizontal: 16, paddingVertical: 11, fontSize: 16 },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
});
