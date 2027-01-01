import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { getRecordingPermissionsAsync, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { usePalette } from "@/constants/brand";
import { Icon } from "@/components/ui/Icon";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;

/** A voice note in a bubble: nothing is downloaded, and no player made, until it is tapped. */
export function VoiceNote({ uri, seconds, color }: { uri: string; seconds: number | null; color: string }) {
  const [on, setOn] = useState(false);
  return on ? <Playing uri={uri} seconds={seconds} color={color} /> : <Bar icon="play" label={`Play the voice note${seconds ? `, ${seconds} seconds` : ""}`} share={0} text={seconds ? clock(seconds) : ""} color={color} onPress={() => setOn(true)} />;
}

function Playing({ uri, seconds, color }: { uri: string; seconds: number | null; color: string }) {
  const player = useAudioPlayer({ uri }, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    player.play();
  }, [player]);
  const length = status.duration || seconds || 0;
  const over = !status.playing && length > 0 && status.currentTime >= length - 0.1;
  const toggle = async () => {
    if (status.playing) return player.pause();
    if (over) await player.seekTo(0);
    player.play();
  };
  return <Bar icon={status.playing ? "pause" : "play"} label={status.playing ? "Pause the voice note" : "Play the voice note"} share={length && !over ? Math.min(1, status.currentTime / length) : 0} text={clock(!over && (status.playing || status.currentTime > 0) ? status.currentTime : length)} color={color} onPress={() => void toggle()} />;
}

function Bar({ icon, label, share, text, color, onPress }: { icon: "play" | "pause"; label: string; share: number; text: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.voice}>
      <Icon name={icon} size={26} color={color} />
      <View style={styles.track}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.3 }]} />
        <View style={{ width: `${share * 100}%`, height: "100%", backgroundColor: color }} />
      </View>
      <Text style={{ color, fontSize: 12, fontVariant: ["tabular-nums"] }}>{text}</Text>
    </Pressable>
  );
}

const NOT_ALLOWED = "Kheengz may not use the microphone. Allow it in the phone's settings.";

/** Recording a voice note, in place of the message box: throw it away, or send it. Starts as it is drawn. */
export function Recorder({ maxSeconds, onDone, onProblem }: { maxSeconds: number; onDone: (uri: string | null) => void; onProblem: (problem: string) => void }) {
  const p = usePalette();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let left = false;
    // Android's question closed with Back is never answered, and is not asked again until the app restarts. While the
    // question is up the app is not in front; in front for two looks and still waiting means no answer is coming.
    let quiet = 0;
    const look = setInterval(() => {
      quiet = AppState.currentState === "active" ? quiet + 1 : 0;
      if (quiet === 2) void getRecordingPermissionsAsync().then((may) => !may.granted && !left && onProblem(NOT_ALLOWED));
    }, 1000);
    void (async () => {
      try {
        const allowed = await requestRecordingPermissionsAsync();
        if (left) return;
        if (!allowed.granted) return onProblem(NOT_ALLOWED);
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        if (left) return;
        recorder.record({ forDuration: maxSeconds });
        setReady(true);
      } catch {
        if (!left) onProblem("The microphone did not start. Try again.");
      }
    })();
    return () => {
      left = true;
      clearInterval(look);
      // Back to the loudspeaker for what is played next.
      void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    };
  }, [maxSeconds, onProblem, recorder]);

  const finish = async (keep: boolean) => {
    if (!ready) return onDone(null);
    try {
      await recorder.stop();
    } catch {
      // It stopped by itself at its longest.
    }
    onDone(keep ? recorder.uri : null);
  };
  const full = ready && !state.isRecording && state.durationMillis > 1000;
  return (
    <View style={styles.recorder}>
      <Pressable onPress={() => void finish(false)} accessibilityRole="button" accessibilityLabel="Throw the voice note away" style={styles.round}><Icon name="trash" size={22} color={p.danger} /></Pressable>
      <View style={[styles.dot, { opacity: ready ? 1 : 0.3 }]} />
      <Text style={{ color: p.text, flex: 1, fontSize: 16 }} accessibilityLiveRegion="polite">{ready ? `${full ? "As long as it can be" : "Recording"} ${clock(state.durationMillis / 1000)}` : "Waiting for the microphone"}</Text>
      <Pressable onPress={() => void finish(true)} disabled={!ready} accessibilityRole="button" accessibilityLabel="Send the voice note" style={[styles.round, { backgroundColor: p.brand, opacity: ready ? 1 : 0.5 }]}><Icon name="send" size={20} color={p.onBrand} /></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  voice: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, width: 210 },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: "hidden" },
  recorder: { flexDirection: "row", alignItems: "center", gap: 10 },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#DC2626" },
});
