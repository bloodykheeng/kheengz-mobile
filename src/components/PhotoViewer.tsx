import { useState } from "react";
import { FlatList, Modal, Pressable, StatusBar, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/ui/Icon";

export interface ViewerPhoto {
  key: string;
  uri: string;
  /** Under the photo: "Not sent yet", "Sending 40%". */
  note?: string;
}

export interface ViewerAction {
  label: string;
  icon: IconName;
  danger?: boolean;
  /** Hidden for a photo it does not apply to. */
  when?: (photo: ViewerPhoto, index: number) => boolean;
  onPress: (photo: ViewerPhoto, index: number) => void;
}

const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;

/**
 * A product's photos full screen (bloodykheeng, 15 Dec 2026: "images lack maximisable or minimisable"): swipe between
 * them, pinch or double-tap to zoom, drag a zoomed photo, and the photo's actions below (make first, remove). Black,
 * as every phone's gallery, whatever the app's theme.
 */
export function PhotoViewer({ photos, start, actions, onClose }: { photos: ViewerPhoto[]; start: number; actions: ViewerAction[]; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(Math.min(start, photos.length - 1));
  const [zoomed, setZoomed] = useState(false);
  const photo = photos[index];
  const shown = photo ? actions.filter((a) => !a.when || a.when(photo, index)) : [];

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.root}>
        <StatusBar barStyle="light-content" />
        <FlatList
          data={photos}
          keyExtractor={(p) => p.key}
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => <ZoomImage uri={item.uri} width={width} height={height} onZoom={setZoomed} />}
        />
        <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <Text style={styles.count}>{photos.length > 1 ? `${index + 1} of ${photos.length}` : ""}</Text>
          <Pressable onPress={onClose} hitSlop={14} accessibilityRole="button" accessibilityLabel="Close the photos" style={styles.round}>
            <Icon name="x" size={22} color="#fff" />
          </Pressable>
        </View>
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]} pointerEvents="box-none">
          {photo?.note ? <Text style={styles.note}>{photo.note}</Text> : null}
          {shown.length > 0 && photo && (
            <View style={styles.actions}>
              {shown.map((a) => (
                <Pressable key={a.label} onPress={() => a.onPress(photo, index)} accessibilityRole="button" accessibilityLabel={a.label} style={styles.action}>
                  <Icon name={a.icon} size={22} color={a.danger ? "#FF8A80" : "#fff"} />
                  <Text style={[styles.actionText, a.danger && { color: "#FF8A80" }]}>{a.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {!zoomed && <Text style={styles.hint}>Pinch or double-tap to zoom</Text>}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** One photo that zooms (pinch, double-tap) and, zoomed, moves with a finger; back to whole when zoomed out. */
function ZoomImage({ uri, width, height, onZoom }: { uri: string; width: number; height: number; onZoom: (zoomed: boolean) => void }) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);
  const [zoomed, setZoomed] = useState(false);

  const report = (z: boolean) => {
    setZoomed(z);
    onZoom(z);
  };
  const reset = () => {
    scale.value = withTiming(1);
    savedScale.value = 1;
    x.value = withTiming(0);
    y.value = withTiming(0);
    savedX.value = 0;
    savedY.value = 0;
    report(false);
  };
  // Never dragged past the photo's edge.
  const bound = (value: number, size: number, s: number) => Math.max(-((size * (s - 1)) / 2), Math.min((size * (s - 1)) / 2, value));

  const pinch = usePinchGesture({
    runOnJS: true,
    onUpdate: (e) => {
      scale.value = Math.max(0.8, Math.min(MAX_ZOOM, savedScale.value * e.scale));
    },
    onDeactivate: () => {
      if (scale.value <= 1.05) reset();
      else {
        savedScale.value = scale.value;
        report(true);
      }
    },
  });
  const pan = usePanGesture({
    runOnJS: true,
    enabled: zoomed,
    onUpdate: (e) => {
      x.value = bound(savedX.value + e.translationX, width, scale.value);
      y.value = bound(savedY.value + e.translationY, height, scale.value);
    },
    onDeactivate: () => {
      savedX.value = x.value;
      savedY.value = y.value;
    },
  });
  const doubleTap = useTapGesture({
    runOnJS: true,
    numberOfTaps: 2,
    onActivate: () => {
      if (scale.value > 1.05) reset();
      else {
        scale.value = withTiming(DOUBLE_TAP_ZOOM);
        savedScale.value = DOUBLE_TAP_ZOOM;
        report(true);
      }
    },
  });
  const gestures = useSimultaneousGestures(pinch, pan, doubleTap);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }] }));

  return (
    <GestureDetector gesture={gestures}>
      <Animated.View style={[{ width, height }, style]}>
        <Image source={{ uri }} style={{ width, height }} contentFit="contain" transition={150} accessibilityIgnoresInvertColors />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  top: { position: "absolute", left: 0, right: 0, top: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
  count: { color: "#fff", fontWeight: "700", fontSize: 15, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 4 },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", gap: 10, paddingHorizontal: 16 },
  note: { color: "#fff", fontSize: 13, backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  actions: { flexDirection: "row", gap: 28, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 16, paddingHorizontal: 22, paddingVertical: 10 },
  action: { alignItems: "center", gap: 4, minWidth: 64 },
  actionText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  hint: { color: "rgba(255,255,255,0.75)", fontSize: 12, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 4 },
});
