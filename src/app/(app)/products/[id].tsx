import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { usePalette } from "@/constants/brand";
import { dateTime, ugx } from "@/lib/format";
import { mediaUrl } from "@/lib/api";
import { quantityWords } from "@/lib/sales";
import { ACTIONS, ADD_REASONS, freeAt, onHandAt, stateOf, words, type StockAction, type StockReason } from "@/lib/stock";
import type { SaleProduct, SaleVariant } from "@/lib/types";
import { getProduct, outboxFor } from "@/db/local";
import { dismissRefusal, queuePhoto, recordStock, retryRefused } from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { SyncLine } from "@/sync/SyncLine";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { FormTextField } from "@/components/ui/TextField";

/** At most this many photos a product (Product::MAX_PHOTOS on the API). */
const MAX_PHOTOS = 10;

/**
 * One product on the phone (plan step 3), offline too: its photos (and those waiting to send), "Add photo" from the
 * camera or the gallery, and each kind's stock per place with Add stock, Count, Damaged and Move. Every change is
 * saved on the phone at once and sent by the sync; a refusal shows with Kheengz's reason.
 */
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = usePalette();
  const dialog = useDialog();
  const product = useLocalRead(`product|${id}`, () => getProduct(id));
  const queued = useLocalRead(`product-steps|${id}`, () => outboxFor(id));
  const [acting, setActing] = useState<{ action: StockAction; variant: SaleVariant } | null>(null);
  const [adding, setAdding] = useState(false);

  if (!product) {
    return (
      <View style={styles.centre}>
        <Text style={{ color: p.muted, textAlign: "center" }}>This product is not on this phone. Pull down on Products to sync.</Text>
      </View>
    );
  }

  const photosWaiting = queued.filter((r) => r.kind === "photo_upload");
  const stockSteps = queued.filter((r) => r.kind === "stock_change");
  const roomForPhotos = MAX_PHOTOS - product.photos.length - photosWaiting.length;

  const pick = async (from: "camera" | "gallery") => {
    setAdding(false);
    const allowed = from === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!allowed.granted) {
      await dialog.notice({ title: from === "camera" ? "The camera is off for Kheengz" : "Photos are off for Kheengz", message: "Allow it in the phone's Settings > Apps > Expo Go (later: Kheengz) > Permissions, then try again." });
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, allowsEditing: true, aspect: [1, 1] };
    const result = from === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]) return;
    await queuePhoto(product, result.assets[0].uri);
  };

  return (
    <>
      <Stack.Screen options={{ title: product.name }} />
      <SyncLine />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={[styles.section, { color: p.muted }]}>PHOTOS</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
          {product.photos.map((ph) => (
            <Image key={ph.id} source={{ uri: mediaUrl(ph.thumb_url) }} style={styles.photo} contentFit="cover" cachePolicy="disk" accessibilityLabel={`Photo of ${product.name}`} />
          ))}
          {photosWaiting.map((r) => {
            const file = (JSON.parse(r.body) as { file: string }).file;
            return (
              <View key={r.id}>
                <Image source={{ uri: file }} style={[styles.photo, { opacity: r.state === "refused" ? 0.4 : 0.75 }]} contentFit="cover" />
                <View style={[styles.badge, { backgroundColor: r.state === "refused" ? p.danger : p.warningSoft }]}>
                  <Text style={{ color: r.state === "refused" ? "#fff" : p.warningText, fontSize: 11, fontWeight: "800" }}>{r.state === "refused" ? "Not accepted" : "Waiting to send"}</Text>
                </View>
              </View>
            );
          })}
          {roomForPhotos > 0 && (
            <Pressable onPress={() => setAdding(true)} accessibilityRole="button" accessibilityLabel="Add a photo" style={[styles.photo, styles.addPhoto, { borderColor: p.brand, backgroundColor: p.brandSoft }]}>
              <Icon name="camera" size={26} color={p.brandText} />
              <Text style={{ color: p.brandText, fontWeight: "700", fontSize: 13 }}>Add photo</Text>
            </Pressable>
          )}
        </ScrollView>
        {photosWaiting.filter((r) => r.state === "refused").map((r) => (
          <Notice key={r.id} tone="danger" action={<Button compact variant="secondary" label="Understood" onPress={() => dismissRefusal(r.id)} />}>{`A photo was not accepted: ${r.message ?? "no reason given"}`}</Notice>
        ))}

        <Text style={[styles.section, { color: p.muted }]}>STOCK</Text>
        {stockSteps.map((s) =>
          s.state === "refused" ? (
            <Notice
              key={s.id}
              tone="danger"
              action={
                <View style={styles.actions}>
                  <Button compact variant="secondary" label="Understood" onPress={() => dismissRefusal(s.id)} />
                  <Button compact label="Send again" onPress={() => retryRefused(s.id)} />
                </View>
              }
            >
              {`${s.label} was not accepted by Kheengz: ${s.message ?? "no reason given"}`}
            </Notice>
          ) : (
            <Notice key={s.id} tone="warning">{`${s.label}, done ${dateTime(s.created_at)}: waiting to send to Kheengz.`}</Notice>
          ),
        )}
        {product.variants.map((v) => (
          <KindCard key={v.id} product={product} variant={v} onAct={(action) => setActing({ action, variant: v })} />
        ))}
      </ScrollView>

      <Modal visible={adding} transparent animationType="fade" onRequestClose={() => setAdding(false)}>
        <Pressable style={styles.backdrop} onPress={() => setAdding(false)} accessibilityLabel="Close">
          <View style={[styles.sheet, { backgroundColor: p.card }]}>
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: p.text }]}>Add a photo</Text>
              <Pressable onPress={() => setAdding(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
                <Icon name="close" size={24} color={p.muted} />
              </Pressable>
            </View>
            <Text style={{ color: p.muted }}>{`Square, made smaller before it is sent so it uses little data. ${roomForPhotos} more allowed.`}</Text>
            <Button icon="camera" label="Take a photo" onPress={() => void pick("camera")} />
            <Button icon="gallery" variant="secondary" label="Choose from the gallery" onPress={() => void pick("gallery")} />
          </View>
        </Pressable>
      </Modal>

      {acting && <StockSheet product={product} variant={acting.variant} action={acting.action} onClose={() => setActing(null)} />}
    </>
  );
}

/** One kind: its price, stock in every place, how it stands, and the four changes. */
function KindCard({ product, variant, onAct }: { product: SaleProduct; variant: SaleVariant; onAct: (a: StockAction) => void }) {
  const p = usePalette();
  const state = stateOf(variant);
  const several = product.locations.length > 1;
  const tone = state === "out" ? p.danger : state === "low" ? p.warningText : p.brandText;
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: state === "out" ? p.danger : p.border }]}>
      <View style={styles.row}>
        <Text style={{ color: p.text, fontWeight: "800", fontSize: 16, flex: 1 }}>{variant.label || "Standard"}</Text>
        <Text style={{ color: p.text, fontWeight: "700" }}>{`${ugx(variant.price)} a ${variant.unit.name}`}</Text>
      </View>
      {variant.track_stock ? (
        <>
          <View style={styles.figures}>
            <Figure label="Free" value={quantityWords(variant.free ?? "0", variant.unit)} colour={tone} />
            <Figure label="On the shelf" value={words(Math.round(Number(variant.on_hand ?? 0) * 1000))} />
            <Figure label="Held for orders" value={words(variant.levels.reduce((sum, l) => sum + Math.round(Number(l.reserved) * 1000), 0))} />
          </View>
          {several &&
            product.locations.map((l) => (
              <View key={l.id} style={styles.row}>
                <Text style={{ color: p.muted }}>{l.name}</Text>
                <Text style={{ color: p.text }}>{`${words(onHandAt(variant, l.id))} on the shelf, ${words(freeAt(variant, l.id))} free`}</Text>
              </View>
            ))}
          {state === "low" && <Text style={{ color: p.warningText, fontWeight: "700" }}>{`Running low: your mark is ${quantityWords(variant.low_stock_at ?? "0", variant.unit)}.`}</Text>}
          <View style={styles.actions}>
            {ACTIONS.filter((a) => a.value !== "move" || several).map((a) => (
              <Button key={a.value} compact variant={a.value === "add" ? "primary" : "secondary"} label={a.label} onPress={() => onAct(a.value)} />
            ))}
          </View>
        </>
      ) : (
        <Text style={{ color: p.muted }}>Stock is not counted for this kind (switch it on in the product on the website).</Text>
      )}
    </View>
  );
}

function Figure({ label, value, colour }: { label: string; value: string; colour?: string }) {
  const p = usePalette();
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ color: p.muted, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: colour ?? p.text, fontWeight: "800", fontSize: 16 }}>{value}</Text>
    </View>
  );
}

const sheetSchema = (action: StockAction, variant: SaleVariant, freeHere: (locationId: string) => number) =>
  z
    .object({ reason: z.enum(["Received", "Returned"]), quantity: z.string(), locationId: z.string().min(1, "Choose the place."), toLocationId: z.string(), note: z.string().max(255, "Keep it under 255 characters.") })
    .superRefine((v, ctx) => {
      const n = Number(v.quantity);
      const milli = Math.round(n * 1000);
      if (v.quantity.trim() === "" || !Number.isFinite(n) || (action === "count" ? n < 0 : n <= 0)) ctx.addIssue({ code: "custom", path: ["quantity"], message: action === "count" ? "Enter how many are on the shelf (0 if none)." : "Enter how many." });
      else if (!variant.unit.allows_decimals && milli % 1000 !== 0) ctx.addIssue({ code: "custom", path: ["quantity"], message: `Whole ${variant.unit.plural} only.` });
      else if ((action === "damaged" || action === "move") && milli > freeHere(v.locationId)) ctx.addIssue({ code: "custom", path: ["quantity"], message: `Only ${words(Math.max(0, freeHere(v.locationId)))} free there.` });
      if (action === "move" && !v.toLocationId) ctx.addIssue({ code: "custom", path: ["toLocationId"], message: "Choose where it is going." });
      if (action === "move" && v.toLocationId && v.toLocationId === v.locationId) ctx.addIssue({ code: "custom", path: ["toLocationId"], message: "Choose another place." });
    });
type SheetValues = z.infer<ReturnType<typeof sheetSchema>>;

/** A stock change, as every form: zod and react-hook-form, each mistake under its box; a header with an X. */
function StockSheet({ product, variant, action, onClose }: { product: SaleProduct; variant: SaleVariant; action: StockAction; onClose: () => void }) {
  const p = usePalette();
  const meta = ACTIONS.find((a) => a.value === action) ?? ACTIONS[0];
  const home = product.locations.find((l) => l.is_default) ?? product.locations[0];
  const { control, handleSubmit } = useForm<SheetValues>({
    resolver: zodResolver(sheetSchema(action, variant, (locationId) => freeAt(variant, locationId))),
    defaultValues: { reason: "Received", quantity: "", locationId: home?.id ?? "", toLocationId: "", note: "" },
    mode: "onTouched",
  });
  const locationId = useWatch({ control, name: "locationId" });
  const several = product.locations.length > 1;

  const save = handleSubmit((v) => {
    const reason: StockReason = action === "add" ? v.reason : action === "count" ? "Counted" : action === "damaged" ? "Damaged" : "Moved";
    const label = { add: v.reason === "Returned" ? "Returned stock" : "Added stock", count: "Count", damaged: "Damaged stock", move: "Moved stock" }[action];
    recordStock(product, { variantId: variant.id, reason, quantity: String(Number(v.quantity)), locationId: v.locationId, toLocationId: action === "move" ? v.toLocationId : undefined, note: v.note }, `${label}: ${variant.label || product.name}`);
    onClose();
  });

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: p.card }]}>
          <View style={styles.sheetHead}>
            <Text style={[styles.sheetTitle, { color: p.text }]}>{meta.label}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={24} color={p.muted} />
            </Pressable>
          </View>
          <Text style={{ color: p.muted }}>{`${product.name}${variant.label ? ` (${variant.label})` : ""}. ${meta.detail}`}</Text>

          {action === "add" && (
            <Controller
              control={control}
              name="reason"
              render={({ field }) => (
                <View style={styles.chips}>
                  {ADD_REASONS.map((r) => (
                    <Chip key={r.value} label={r.label} on={field.value === r.value} onPress={() => field.onChange(r.value)} />
                  ))}
                </View>
              )}
            />
          )}
          {several && (
            <Controller
              control={control}
              name="locationId"
              render={({ field, fieldState }) => (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: p.text, fontWeight: "600" }}>{action === "move" ? "From" : "Where"}</Text>
                  <View style={styles.chips}>
                    {product.locations.map((l) => (
                      <Chip key={l.id} label={l.name} on={field.value === l.id} onPress={() => field.onChange(l.id)} />
                    ))}
                  </View>
                  {fieldState.error?.message ? <Text style={{ color: p.danger, fontSize: 13 }}>{fieldState.error.message}</Text> : null}
                </View>
              )}
            />
          )}
          {action === "move" && (
            <Controller
              control={control}
              name="toLocationId"
              render={({ field, fieldState }) => (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: p.text, fontWeight: "600" }}>To</Text>
                  <View style={styles.chips}>
                    {product.locations.filter((l) => l.id !== locationId).map((l) => (
                      <Chip key={l.id} label={l.name} on={field.value === l.id} wrong={!!fieldState.error} onPress={() => field.onChange(l.id)} />
                    ))}
                  </View>
                  {fieldState.error?.message ? <Text style={{ color: p.danger, fontSize: 13 }}>{fieldState.error.message}</Text> : null}
                </View>
              )}
            />
          )}
          <FormTextField
            control={control}
            name="quantity"
            label={action === "count" ? `How many ${variant.unit.plural} are on the shelf now` : `How many ${variant.unit.plural}`}
            keyboardType="decimal-pad"
            transform={(t) => t.replace(/[^0-9.]/g, "")}
            placeholder="0"
            autoFocus
            hint={action === "count" ? `The phone has ${words(onHandAt(variant, locationId))}; the difference is recorded.` : undefined}
          />
          <FormTextField control={control} name="note" label="Note (optional)" placeholder={action === "add" ? "From the depot" : "What happened"} />
          <View style={styles.actions}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="Not now" onPress={onClose} />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant={action === "damaged" ? "danger" : "primary"} label={meta.label} onPress={() => void save()} />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Chip({ label, on, onPress, wrong }: { label: string; on: boolean; onPress: () => void; wrong?: boolean }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.chip, { backgroundColor: on ? p.brand : p.card, borderColor: wrong ? p.danger : on ? p.brand : p.border }]}>
      <Text style={{ color: on ? p.onBrand : p.text, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { padding: 12, gap: 12, paddingBottom: 32 },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, marginTop: 4 },
  photos: { gap: 10 },
  photo: { width: 110, height: 110, borderRadius: 12 },
  addPhoto: { borderWidth: 1.5, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 4 },
  badge: { position: "absolute", left: 6, bottom: 6, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  figures: { flexDirection: "row", gap: 10 },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, justifyContent: "center" },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetTitle: { fontSize: 19, fontWeight: "800", flex: 1 },
});
