import { FlatList, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { timeAgo } from "@/lib/format";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { CommentBox } from "@/market/CommentBox";
import { feedback, LIMITS } from "@/market/feedback";
import { CommentLine } from "@/market/Post";
import { MediaRow } from "@/market/MediaRow";
import { Stars } from "@/market/Stars";
import { glimpse, setGlimpse } from "@/market/store";
import type { BuyerComment, CommentThread, RepliesPage } from "@/market/types";
import { OfflineLine } from "@/market/ui";
import { AboveKeyboard } from "@/components/ui/keyboard";

/**
 * Questions and comments (D57): on a product, on the shop itself, or, with `thread` or `review`, one thread or what was
 * said under one review, in the order it was said. Anyone reads; writing asks for the phone once.
 */
export default function Comments() {
  const { slug, product, thread, review } = useLocalSearchParams<{ slug: string; product?: string; thread?: string; review?: string }>();
  return review ? <Replies slug={slug} product={product} type="review" id={review} /> : thread ? <Replies slug={slug} product={product} type="comment" id={thread} /> : <Threads slug={slug} product={product} />;
}

function Threads({ slug, product }: { slug: string; product?: string }) {
  const p = usePalette();
  const query = useInfiniteQuery(feedback.comments(slug, product));
  const pages = query.data?.pages ?? [];
  const threads = pages.flatMap((pg) => pg.data.data);
  const open = (t: CommentThread) => {
    setGlimpse(`said:${t.id}`, { ...t, rating: null });
    router.push({ pathname: "/shop/[slug]/comments", params: { slug, ...(product ? { product } : {}), thread: t.id } });
  };
  return (
    <Page title={pages[0] ? `Comments (${pages[0].data.meta.total})` : "Comments"}>
      <FlatList
        data={threads}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ padding: 12, gap: 10 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            <OfflineLine offline={!!pages[0]?.offline} />
            <CommentBox shop={slug} product={product} label={product ? "Ask the shop about it, or say what you think" : "Say something to the shop"} limits={pages[0]?.data.limits ?? LIMITS} onPosted={() => void query.refetch()} />
          </View>
        }
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
            <CommentLine comment={item} onReply={() => open(item)} onRemoved={() => void query.refetch()} replyLabel={item.replies_count > item.replies.length ? `See all ${item.replies_count} replies` : "Reply"} />
            {item.replies.map((r) => (
              <View key={r.id} style={[styles.reply, { borderLeftColor: p.border }]}><CommentLine comment={r} onRemoved={() => void query.refetch()} /></View>
            ))}
          </View>
        )}
        ListEmptyComponent={query.isPending ? <CardSkeleton /> : <Text style={{ color: query.isError ? p.danger : p.muted, textAlign: "center", marginTop: 16 }}>{query.isError ? (query.error instanceof Error ? query.error.message : "The comments did not load.") : "Nobody has asked anything yet. Be the first."}</Text>}
        onEndReachedThreshold={0.5}
        onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={() => void query.refetch()}
      />
    </Page>
  );
}

function Replies({ slug, product, type, id }: { slug: string; product?: string; type: "review" | "comment"; id: string }) {
  const p = usePalette();
  const query = useInfiniteQuery(feedback.replies(type, id));
  // What the last page already showed of it, until the API says it again.
  const about = query.data?.pages[0]?.data.about ?? glimpse<RepliesPage["about"]>(`said:${id}`);
  const replies: BuyerComment[] = query.data?.pages.flatMap((pg) => pg.data.data) ?? [];
  return (
    <Page title="Replies">
      <FlatList
        data={replies}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: 12, gap: 10 }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}><CommentLine comment={item} onRemoved={() => void query.refetch()} /></View>}
        ListHeaderComponent={about ? <Answered about={about} /> : undefined}
        ListEmptyComponent={query.isPending ? <CardSkeleton /> : <Text style={{ color: query.isError ? p.danger : p.muted, textAlign: "center", marginVertical: 16 }}>{query.isError ? (query.error instanceof Error ? query.error.message : "The replies did not load.") : "No replies yet."}</Text>}
        ListFooterComponent={<CommentBox shop={slug} product={product} about={type === "review" ? { review_id: id } : { parent_id: id }} label="Reply. The shop is told." limits={LIMITS} onPosted={() => void query.refetch()} />}
        onEndReachedThreshold={0.5}
        onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={() => void query.refetch()}
      />
    </Page>
  );
}

/** The comment or review the replies answer, above them. */
function Answered({ about }: { about: RepliesPage["about"] }) {
  const p = usePalette();
  return (
    <View style={[styles.card, { backgroundColor: p.brandSoft, borderColor: p.border }]}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {about.rating !== null && <Stars value={about.rating} size={16} />}
        <Text style={{ color: p.text, fontWeight: "700" }}>{about.author}</Text>
        <Text style={{ color: p.muted, fontSize: 12 }}>{timeAgo(about.created_at)}</Text>
      </View>
      {about.body ? <Text style={{ color: p.text, lineHeight: 21 }}>{about.body}</Text> : null}
      <MediaRow media={about.media} by={about.author} />
    </View>
  );
}

function Page({ title, children }: { title: string; children: React.ReactNode }) {
  const p = usePalette();
  return (
    <AboveKeyboard style={{ backgroundColor: p.background }}>
      <Stack.Screen options={{ title }} />
      {children}
    </AboveKeyboard>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  reply: { borderLeftWidth: 2, paddingLeft: 12, marginLeft: 4 },
});
