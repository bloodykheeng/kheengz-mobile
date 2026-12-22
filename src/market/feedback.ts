import { fetch as expoFetch } from "expo/fetch";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { ApiError } from "@/lib/api";
import { answerOf, apiBase, buyerHeaders, pagesQuery, request } from "@/market/api";
import type { BuyerComment, BuyerOrder, BuyerProfile, CommentsPage, CommentThread, Media, MediaLimits, RepliesPage, ReportReason, ReviewsPage, ReviewSort } from "@/market/types";

/**
 * Reviews and comments on the phone (workspace D57), the same API as the website (kheengz-laravel
 * docs/reviews-and-comments.md). What was read opens at once next time and is asked again behind it (market/api.ts).
 */

const enc = encodeURIComponent;
const about = (shop: string, product: string | null | undefined, what: string) => `shops/${enc(shop)}${product ? `/products/${enc(product)}` : ""}/${what}`;
const many = (type: PostType) => (type === "review" ? "reviews" : "comments");

export type PostType = "review" | "comment";
/** What is rated on an order: one of its items, or the shop of one of its parts. */
export type Rated = { item: string } | { part: number };

/** A photo or video chosen on the phone, not sent yet. */
export interface Picked {
  uri: string;
  kind: "Photo" | "Video";
  size: number | null;
}

/** Until the API has said its own (App\Services\MediaUploads::limits). */
export const LIMITS: MediaLimits = { max_files: 6, photo_mb: 15, videos: true, video_mb: 100, video_seconds: 60 };

/**
 * Photos and videos from the gallery or the camera, checked against the limits before anything is sent. `problem` says
 * what was left out and why.
 */
export async function pickMedia(from: "camera" | "gallery", room: number, limits: MediaLimits): Promise<{ picked: Picked[]; problem: string | null }> {
  const allowed = from === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!allowed.granted) return { picked: [], problem: from === "camera" ? "Kheengz may not use the camera. Allow it in the phone's settings." : "Kheengz may not see your photos. Allow it in the phone's settings." };
  const mediaTypes: ImagePicker.MediaType[] = limits.videos ? ["images", "videos"] : ["images"];
  const result =
    from === "camera"
      ? await ImagePicker.launchCameraAsync({ mediaTypes, quality: 0.85, videoMaxDuration: limits.video_seconds })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes, quality: 0.85, allowsMultipleSelection: room > 1, selectionLimit: room, orderedSelection: true });
  if (result.canceled) return { picked: [], problem: null };

  const picked: Picked[] = [];
  let problem: string | null = null;
  for (const asset of result.assets) {
    const kind = asset.type === "video" ? "Video" : "Photo";
    const max = kind === "Video" ? limits.video_mb : limits.photo_mb;
    if (asset.fileSize && asset.fileSize > max * 1024 * 1024) problem = `A ${kind.toLowerCase()} is over ${max} MB.`;
    else if (picked.length >= room) problem = `Up to ${limits.max_files} photos and videos.`;
    else picked.push({ uri: asset.uri, kind, size: asset.fileSize ?? null });
  }
  return { picked, problem };
}

/**
 * A form with files. expo/fetch reads expo-file-system's File natively: React Native's own `{ uri, name, type }` fails
 * inside Expo Go, whose folder has "%2540" in its path (docs/lessons.md, 14 Dec 2026).
 */
async function upload<T>(path: string, fields: Record<string, string>, lists: Record<string, string[]>, files: Picked[], number?: string): Promise<T> {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => v !== "" && form.append(k, v));
  Object.entries(lists).forEach(([k, values]) => values.forEach((v) => form.append(`${k}[]`, v)));
  files.forEach((f) => form.append("media[]", new File(f.uri) as unknown as Blob));
  let response: Awaited<ReturnType<typeof expoFetch>>;
  try {
    response = await expoFetch(`${apiBase()}/v1/public/${path}`, { method: "POST", headers: await buyerHeaders(number), body: form });
  } catch {
    throw new ApiError("No connection. Check the phone's internet and try again.", 0);
  }
  return answerOf<T>(response.status, await response.text().catch(() => ""));
}

export const feedback = {
  reviews: (shop: string, product: string | null | undefined, query: { sort?: ReviewSort; rating?: number | null; with_media?: boolean } = {}) =>
    pagesQuery<ReviewsPage>(about(shop, product, "reviews"), { sort: query.sort, rating: query.rating ?? undefined, with_media: query.with_media ? 1 : undefined }),
  comments: (shop: string, product: string | null | undefined) => pagesQuery<CommentsPage>(about(shop, product, "comments")),
  replies: (type: PostType, id: string) => pagesQuery<RepliesPage>(`${many(type)}/${id}/replies`),

  comment: async (shop: string, product: string | null | undefined, input: { id: string; body: string; name: string; files: Picked[]; parent_id?: string; review_id?: string }) =>
    (await upload<{ data: CommentThread }>(about(shop, product, "comments"), { id: input.id, body: input.body, name: input.name, parent_id: input.parent_id ?? "", review_id: input.review_id ?? "" }, {}, input.files)).data,
  removeComment: async (id: string) => request<{ message: string }>("DELETE", `comments/${id}`),
  like: async (type: PostType, id: string, liked: boolean) => (await request<{ data: { liked: boolean; likes: number } }>("POST", `${many(type)}/${id}/like`, { body: { liked } })).data,
  report: async (type: PostType, id: string, reason: ReportReason) => (await request<{ message: string }>("POST", `${many(type)}/${id}/report`, { body: { reason } })).message,

  rate: async (number: string, what: Rated, input: { rating: number; body: string; files: Picked[]; remove: string[] }) =>
    (await upload<{ data: BuyerOrder }>(ratedPath(number, what), { rating: String(input.rating), body: input.body }, { remove_media: input.remove }, input.files, number)).data,
  removeRating: async (number: string, what: Rated) => (await request<{ data: BuyerOrder }>("DELETE", ratedPath(number, what), { number })).data,

  me: async () => (await request<{ data: BuyerProfile }>("GET", "buyer")).data,
  saveMe: async (input: { name: string; email: string | null; born_on: string | null; birthday_sms: boolean }) => (await request<{ data: BuyerProfile }>("POST", "buyer", { body: input })).data,
};

const ratedPath = (number: string, what: Rated) => `orders/${enc(number)}/${"item" in what ? `items/${what.item}` : `parts/${what.part}`}/review`;

export type { BuyerComment, Media };
