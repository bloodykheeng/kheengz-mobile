import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";

/**
 * May we open the camera or the gallery? Android's own photo picker gives the app only what is chosen, so nothing is
 * asked there (Google Play refuses the wider permission to apps that do not need it). An iPhone asks about the library by
 * itself after a video is chosen, which is the wrong moment, so there it is asked first.
 */
export async function allowedToPick(from: "camera" | "gallery"): Promise<boolean> {
  if (from === "camera") return (await ImagePicker.requestCameraPermissionsAsync()).granted;
  return Platform.OS !== "ios" || (await ImagePicker.requestMediaLibraryPermissionsAsync()).granted;
}