import { SymbolView } from "expo-symbols";
import { Platform, useWindowDimensions, type ColorValue, type StyleProp, type ViewStyle } from "react-native";

/**
 * The app's icons: SF Symbols on iPhone, Material Symbols on Android (expo-symbols, bundled in Expo Go). One name
 * per meaning here, so a screen asks for "orders", never a platform's own name.
 */
const ICONS = {
  home: { ios: "house", android: "home" },
  orders: { ios: "shippingbox", android: "package_2" },
  more: { ios: "line.3.horizontal", android: "menu" },
  eye: { ios: "eye", android: "visibility" },
  eyeOff: { ios: "eye.slash", android: "visibility_off" },
  mail: { ios: "envelope", android: "mail" },
  lock: { ios: "lock", android: "lock" },
  person: { ios: "person", android: "person" },
  phone: { ios: "phone", android: "call" },
  store: { ios: "storefront", android: "storefront" },
  id: { ios: "person.text.rectangle", android: "badge" },
  location: { ios: "mappin.and.ellipse", android: "location_on" },
  chevronRight: { ios: "chevron.right", android: "chevron_right" },
  back: { ios: "chevron.left", android: "arrow_back" },
  alert: { ios: "exclamationmark.circle", android: "error" },
  info: { ios: "info.circle", android: "info" },
  check: { ios: "checkmark.circle", android: "check_circle" },
  clock: { ios: "clock", android: "schedule" },
  wallet: { ios: "wallet.pass", android: "account_balance_wallet" },
  offline: { ios: "wifi.slash", android: "wifi_off" },
  logout: { ios: "rectangle.portrait.and.arrow.right", android: "logout" },
  search: { ios: "magnifyingglass", android: "search" },
  close: { ios: "xmark.circle.fill", android: "cancel" },
  up: { ios: "arrow.up.right", android: "trending_up" },
  down: { ios: "arrow.down.right", android: "trending_down" },
  server: { ios: "server.rack", android: "dns" },
  bell: { ios: "bell", android: "notifications" },
  crown: { ios: "crown.fill", android: "crown" },
  products: { ios: "cube.box", android: "inventory_2" },
  camera: { ios: "camera", android: "photo_camera" },
  gallery: { ios: "photo.on.rectangle", android: "photo_library" },
  photo: { ios: "photo", android: "image" },
  filter: { ios: "line.3.horizontal.decrease.circle", android: "filter_list" },
  plus: { ios: "plus", android: "add" },
  edit: { ios: "pencil", android: "edit" },
  trash: { ios: "trash", android: "delete" },
  star: { ios: "star.fill", android: "star" },
  hide: { ios: "eye.slash", android: "visibility_off" },
  sale: { ios: "tag", android: "sell" },
  x: { ios: "xmark", android: "close" },
  cart: { ios: "cart", android: "shopping_cart" },
  categories: { ios: "square.grid.2x2", android: "category" },
  receipt: { ios: "doc.text", android: "receipt_long" },
  minus: { ios: "minus", android: "remove" },
  chat: { ios: "bubble.left.and.bubble.right", android: "forum" },
  send: { ios: "paperplane.fill", android: "send" },
  mic: { ios: "mic.fill", android: "mic" },
  attach: { ios: "paperclip", android: "attach_file" },
  play: { ios: "play.fill", android: "play_arrow" },
  pause: { ios: "pause.fill", android: "pause" },
  help: { ios: "questionmark.circle", android: "support_agent" },
  tick: { ios: "checkmark", android: "check" },
  ticks: { ios: "checkmark.circle.fill", android: "done_all" },
} as const;

export type IconName = keyof typeof ICONS;

/** Drawn at its own size whatever the phone's letters are: on Android an icon is a letter of a font, and big letters cut it in half. */
export function Icon({ name, size = 20, color, style }: { name: IconName; size?: number; color: ColorValue; style?: StyleProp<ViewStyle> }) {
  const { fontScale } = useWindowDimensions();
  return <SymbolView name={ICONS[name]} size={Platform.OS === "android" ? size / fontScale : size} tintColor={color} style={[{ width: size, height: size }, style]} />;
}
