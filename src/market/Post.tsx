import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePalette } from "@/constants/brand";
import { ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/Dialog";
import { ConfirmPhone } from "@/market/ConfirmPhone";
import { feedback, type PostType } from "@/market/feedback";
import { MediaRow } from "@/market/MediaRow";
import { Stars } from "@/market/Stars";
import { buyerConfirmed, useMarketRead } from "@/market/store";
import { REPORT_REASONS, type BuyerComment, type ReportReason, type Review } from "@/market/types";

const WHY = "We send a code to check it, once. Your number is never shown.";

/** One review: its stars, who and when, what they said, and the shop's answer. */
export function ReviewCard({ review: r, showProduct, onReply }: { review: Review; showProduct?: boolean; onReply?: () => void }) {
  const p = usePalette();
  const others = r.comments_count - (r.answer ? 1 : 0);
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
      <View style={styles.row}>
        <Stars value={r.rating} size={16} />
        <Text style={{ color: p.text, fontWeight: "700" }}>{r.author}</Text>
        <Text style={{ color: p.muted, fontSize: 12 }}>{timeAgo(r.created_at)}</Text>
      </View>
      {showProduct && <Text style={{ color: p.muted, fontSize: 13 }}>{r.product ? r.product.name : "About the shop"}</Text>}
      {r.body ? <Text style={{ color: p.text, lineHeight: 21 }}>{r.body}</Text> : null}
      <MediaRow media={r.media} by={r.author} />
      {r.answer && (
        <View style={[styles.answer, { backgroundColor: p.brandSoft, borderLeftColor: p.brand }]}>
          <Text style={{ color: p.text, fontWeight: "700", fontSize: 13 }}>{`${r.answer.author} answered ${timeAgo(r.answer.created_at)}`}</Text>
          {r.answer.body ? <Text style={{ color: p.text }}>{r.answer.body}</Text> : null}
          <MediaRow media={r.answer.media} by={r.answer.author} />
        </View>
      )}
      <PostActions type="review" post={r} likeLabel="Helpful" onReply={onReply} replyLabel={others > 0 ? `${others} ${others === 1 ? "reply" : "replies"}` : "Reply"} />
    </View>
  );
}

/** One comment, the shop's own marked as the shop's. */
export function CommentLine({ comment: c, onReply, onRemoved, replyLabel }: { comment: BuyerComment; onReply?: () => void; onRemoved?: () => void; replyLabel?: string }) {
  const p = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.row}>
        <Text style={{ color: p.text, fontWeight: "700" }}>{c.author}</Text>
        {c.author_kind !== "Buyer" && <Text style={[styles.badge, { backgroundColor: p.brand, color: p.onBrand }]}>{c.author_kind === "Shop" ? "Shop" : "Kheengz"}</Text>}
        <Text style={{ color: p.muted, fontSize: 12 }}>{timeAgo(c.created_at)}</Text>
      </View>
      {c.body ? <Text style={{ color: p.text, lineHeight: 21 }}>{c.body}</Text> : null}
      <MediaRow media={c.media} by={c.author} />
      <PostActions type="comment" post={c} likeLabel="Like" onReply={onReply} replyLabel={replyLabel ?? "Reply"} onRemoved={onRemoved} />
    </View>
  );
}

/**
 * Like, reply, report, or take back one's own. A like counts at once and is put back if Kheengz did not take it. A phone
 * not confirmed yet is confirmed here once, and what was tapped then goes through.
 */
function PostActions({ type, post, likeLabel, onReply, replyLabel, onRemoved }: { type: PostType; post: Review | BuyerComment; likeLabel: string; onReply?: () => void; replyLabel: string; onRemoved?: () => void }) {
  const p = usePalette();
  const dialog = useDialog();
  const confirmed = useMarketRead("buyer-confirmed", buyerConfirmed);
  const [like, setLike] = useState<{ liked: boolean; likes: number } | null>(null);
  const [asking, setAsking] = useState<"like" | "report" | null>(null);
  const [reporting, setReporting] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const now = like ?? { liked: post.liked, likes: post.likes };
  const say = (e: unknown) => setNote({ text: e instanceof ApiError ? e.message : "That did not work. Try again.", bad: true });

  const toggle = async () => {
    const before = now;
    setNote(null);
    setLike({ liked: !now.liked, likes: Math.max(0, now.likes + (now.liked ? -1 : 1)) });
    try {
      setLike(await feedback.like(type, post.id, !before.liked));
    } catch (e) {
      setLike(before);
      say(e);
    }
  };
  const remove = async () => {
    if (!(await dialog.confirm({ title: "Remove this?", message: "Its replies go too.", confirmLabel: "Remove it", cancelLabel: "Keep it", danger: true }))) return;
    try {
      await feedback.removeComment(post.id);
      onRemoved?.();
    } catch (e) {
      say(e);
    }
  };
  const link = (label: string, onPress: () => void, on = false) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={8} style={styles.link}>
      <Text style={{ color: on ? p.brandText : p.muted, fontWeight: "700", fontSize: 13 }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 8 }}>
      <View style={styles.actions}>
        {!post.mine && link(`${now.liked ? "✓ " : ""}${likeLabel}${now.likes > 0 ? ` (${now.likes})` : ""}`, () => (confirmed ? void toggle() : setAsking("like")), now.liked)}
        {onReply && link(replyLabel, onReply)}
        {!post.mine && link("Report", () => (confirmed ? setReporting((r) => !r) : setAsking("report")))}
        {post.mine && onRemoved && link("Remove", () => void remove())}
      </View>
      {asking && !confirmed && (
        <ConfirmPhone why={WHY} onConfirmed={() => {
          if (asking === "like") void toggle();
          else setReporting(true);
          setAsking(null);
        }} />
      )}
      {reporting && confirmed && (
        <Report onCancel={() => setReporting(false)} onSend={async (reason) => {
          try {
            setNote({ text: await feedback.report(type, post.id, reason), bad: false });
            setReporting(false);
          } catch (e) {
            say(e);
          }
        }} />
      )}
      {note && <Text style={{ color: note.bad ? p.danger : p.brandText, fontSize: 13 }}>{note.text}</Text>}
    </View>
  );
}

function Report({ onSend, onCancel }: { onSend: (reason: ReportReason) => Promise<void>; onCancel: () => void }) {
  const p = usePalette();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <View style={[styles.card, { backgroundColor: p.background, borderColor: p.border }]} accessibilityRole="radiogroup">
      <Text style={{ color: p.text, fontWeight: "700" }}>What is wrong with it?</Text>
      {REPORT_REASONS.map((r) => (
        <Pressable key={r} onPress={() => setReason(r)} accessibilityRole="radio" accessibilityState={{ checked: reason === r }} style={styles.reason}>
          <View style={[styles.dot, { borderColor: reason === r ? p.brand : p.border }]}>{reason === r && <View style={[styles.dotOn, { backgroundColor: p.brand }]} />}</View>
          <Text style={{ color: p.text }}>{r}</Text>
        </Pressable>
      ))}
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
        <Button compact variant="ghost" label="Cancel" onPress={onCancel} />
        <Button compact label="Report it" busy={busy} disabled={!reason} onPress={() => { setBusy(true); void onSend(reason!).finally(() => setBusy(false)); }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  answer: { borderLeftWidth: 4, borderRadius: 8, padding: 10, gap: 4 },
  badge: { fontSize: 11, fontWeight: "800", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 18 },
  link: { minHeight: 32, justifyContent: "center" },
  reason: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dotOn: { width: 10, height: 10, borderRadius: 5 },
});
