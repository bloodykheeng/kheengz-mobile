import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePalette } from "@/constants/brand";
import { PhotoViewer } from "@/components/PhotoViewer";
import { Icon } from "@/components/ui/Icon";
import { mediaUrl } from "@/lib/api";
import { pickMedia, type Picked } from "@/market/feedback";
import type { Media, MediaLimits } from "@/market/types";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** The photos and videos on a review or a comment: small in a row; a tap opens the photo, or plays the video, full screen. */
export function MediaRow({ media, by }: { media: Media[]; by: string }) {
  const p = usePalette();
  const [photo, setPhoto] = useState<number | null>(null);
  const [video, setVideo] = useState<Media | null>(null);
  // "Grace A.'s photo"; in a chat, "your photo" and "their photo".
  const whose = by === "you" ? "your" : by === "them" ? "their" : `${by}'s`;
  if (media.length === 0) return null;
  const photos = media.filter((m) => m.kind === "Photo" && m.url);
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        {media.map((m) =>
          m.status !== "Ready" || !m.url ? (
            <View key={m.id} style={[styles.tile, styles.wait, { backgroundColor: p.background, borderColor: p.border }]}>
              <Text style={{ color: p.muted, fontSize: 11, textAlign: "center" }}>{m.status === "Failed" ? "This video could not be used" : by === "them" ? "Their video is getting ready" : "Your video is getting ready"}</Text>
            </View>
          ) : (
            <Pressable key={m.id} onPress={() => (m.kind === "Video" ? setVideo(m) : setPhoto(photos.indexOf(m)))} accessibilityRole="imagebutton" accessibilityLabel={m.kind === "Video" ? `Play ${whose} video` : `See ${whose} photo full screen`}
              style={[styles.tile, { backgroundColor: p.background }]}>
              {/* Kept under its own name: a chat's link changes, the photo does not, and is downloaded once. */}
              <Image source={{ uri: mediaUrl(m.thumb_url ?? m.url), cacheKey: `media-${m.id}` }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" />
              {m.kind === "Video" && <Play />}
              {m.duration_seconds ? <Text style={styles.clock}>{clock(m.duration_seconds)}</Text> : null}
            </Pressable>
          ),
        )}
      </ScrollView>
      {photo !== null && <PhotoViewer photos={photos.map((m) => ({ key: m.id, uri: mediaUrl(m.url) ?? "" }))} start={photo} actions={[]} onClose={() => setPhoto(null)} />}
      {video?.url && <VideoPage uri={mediaUrl(video.url) ?? video.url} onClose={() => setVideo(null)} />}
    </>
  );
}

const Play = () => (
  <View style={styles.play} pointerEvents="none">
    <View style={styles.triangle} />
  </View>
);

/** One video full screen, playing at once, with the phone's own controls. */
function VideoPage({ uri, onClose }: { uri: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const player = useVideoPlayer(uri, (v) => v.play());
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the video" hitSlop={10} style={[styles.close, { top: insets.top + 8 }]}>
          <Icon name="x" size={22} color="#fff" />
        </Pressable>
      </View>
    </Modal>
  );
}

/** Choosing photos and videos: each shown at once with an X, then Camera and Gallery while there is room. */
export function MediaPicker({ files, onChange, limits, kept = [], onRemoveKept, disabled }: { files: Picked[]; onChange: (files: Picked[]) => void; limits: MediaLimits; kept?: Media[]; onRemoveKept?: (id: string) => void; disabled?: boolean }) {
  const p = usePalette();
  const [problem, setProblem] = useState<string | null>(null);
  const room = limits.max_files - files.length - kept.length;
  const add = async (from: "camera" | "gallery") => {
    const { picked, problem: bad } = await pickMedia(from, room, limits);
    setProblem(bad);
    if (picked.length) onChange([...files, ...picked]);
  };
  const cross = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={styles.cross}><Icon name="x" size={14} color="#fff" /></Pressable>
  );
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.wrap}>
        {kept.map((m) => (
          <View key={m.id} style={[styles.tile, { backgroundColor: p.background }]}>
            {m.thumb_url ? <Image source={{ uri: mediaUrl(m.thumb_url) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text style={{ color: p.muted, fontSize: 11, padding: 6 }}>Video getting ready</Text>}
            {cross("Take it off", () => onRemoveKept?.(m.id))}
          </View>
        ))}
        {files.map((f, i) => (
          <View key={f.uri} style={[styles.tile, { backgroundColor: p.background }]}>
            <Image source={{ uri: f.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
            {f.kind === "Video" && <Play />}
            {cross(`Take off this ${f.kind.toLowerCase()}`, () => onChange(files.filter((_, at) => at !== i)))}
          </View>
        ))}
        {room > 0 && (["camera", "gallery"] as const).map((from) => (
          <Pressable key={from} onPress={() => void add(from)} disabled={disabled} accessibilityRole="button" accessibilityLabel={from === "camera" ? "Take a photo or video" : "Choose from the gallery"}
            style={({ pressed }) => [styles.tile, styles.add, { borderColor: p.border, opacity: pressed || disabled ? 0.6 : 1 }]}>
            <Icon name={from} size={22} color={p.brandText} />
            <Text style={{ color: p.brandText, fontSize: 12, fontWeight: "700" }}>{from === "camera" ? "Camera" : "Gallery"}</Text>
          </Pressable>
        ))}
      </View>
      {files.some((f) => f.kind === "Video") && <Text style={{ color: p.muted, fontSize: 12 }}>{`A video keeps its first ${limits.video_seconds} seconds.`}</Text>}
      {problem && <Text style={{ color: p.danger, fontSize: 13 }}>{problem}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: 84, height: 84, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  wait: { borderWidth: 1, padding: 6 },
  add: { borderWidth: 1.5, borderStyle: "dashed", gap: 4 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cross: { position: "absolute", right: 4, top: 4, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center" },
  play: { width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  triangle: { marginLeft: 3, borderLeftWidth: 12, borderTopWidth: 8, borderBottomWidth: 8, borderLeftColor: "#fff", borderTopColor: "transparent", borderBottomColor: "transparent" },
  clock: { position: "absolute", right: 4, bottom: 4, color: "#fff", fontSize: 10, fontWeight: "700", backgroundColor: "rgba(0,0,0,0.65)", borderRadius: 4, paddingHorizontal: 4, overflow: "hidden" },
  close: { position: "absolute", right: 14, width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
});
