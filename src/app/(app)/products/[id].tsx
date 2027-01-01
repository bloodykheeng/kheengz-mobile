import { useState, useSyncExternalStore } from "react";
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { usePalette } from "@/constants/brand";
import { dateTime, ugx } from "@/lib/format";
import { mediaUrl } from "@/lib/api";
import { quantityWords } from "@/lib/sales";
import { ACTIONS, ADD_REASONS, freeAt, onHandAt, stateOf, STATUS_LABEL, words, type StockAction, type StockReason } from "@/lib/stock";
import type { SaleProduct, SaleVariant } from "@/lib/types";
import { getKit, getProduct, outboxFor, type OutboxRow } from "@/db/local";
import {
  deleteProduct,
  dismissRefusal,
  hideProduct,
  makeFirstPhoto,
  progressOf,
  publishProduct,
  queuePhoto,
  recordStock,
  removePhoto,
  removeWaitingPhoto,
  retryRefused,
  subscribeProgress,
  syncNow,
} from "@/sync/engine";
import { useLocalRead } from "@/sync/store";
import { SyncLine } from "@/sync/SyncLine";
import { PhotoViewer, type ViewerPhoto } from "@/components/PhotoViewer";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { Pending } from "@/components/ui/Pending";
import { FormTextField } from "@/components/ui/TextField";
import { AboveKeyboard } from "@/components/ui/keyboard";
import { allowedToPick } from "@/lib/photos";

/** At most this many photos a product (Product::MAX_PHOTOS on the API). */
const MAX_PHOTOS = 10;

/**
 * One product on the phone (plan step 3), offline too: its status with Edit, Put on sale or Hide, and Delete for a
 * draft; its photos (tap one: full screen, zoom, make it first, remove), "Add photo" from the camera or the gallery;
 * and each option's stock per place with Add stock, Count, Damaged and Move. Every change shows at once and is sent
 * quietly; work not sent yet carries a small clock, and a refusal shows with Kheengz's reason.
 */
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = usePalette();
  const dialog = useDialog();
  const product = useLocalRead(`product|${id}`, () => getProduct(id));
  const queued = useLocalRead(`product-steps|${id}`, () => outboxFor(id));
  const kit = useLocalRead("catalogue-kit", getKit);
  const [acting, setActing] = useState<{ action: StockAction; variant: SaleVariant } | null>(null);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  if (!product) {
    return (
      <View style={styles.centre}>
        <Text style={{ color: p.muted, textAlign: "center" }}>This product is not on this phone. Pull down on Products to refresh.</Text>
      </View>
    );
  }

  const photosWaiting = queued.filter((r) => r.kind === "photo_upload");
  const stockSteps = queued.filter((r) => r.kind === "stock_change");
  // A new product's own save is said once, by the "Saved on this phone" line.
  const productSteps = queued.filter((r) => r.kind === "product_call" || (r.kind === "product_save" && !(product.local && r.state === "waiting")));
  const roomForPhotos = MAX_PHOTOS - product.photos.length - photosWaiting.length;
  const canDelete = product.status === "Draft" && !product.published_at;
  // Its details in words, from the lists kept on the phone ("Colour: Blue", "Capacity: 30 L").
  const details = (product.attributes ?? []).flatMap((a) => {
    const attr = kit?.attributes.find((x) => x.id === a.attribute_id);
    if (!attr) return [];
    const value = a.option_id ? attr.options.find((o) => o.id === a.option_id)?.value : a.number ? `${a.number}${attr.unit ? ` ${attr.unit}` : ""}` : a.text;
    return value ? [{ label: attr.name, value }] : [];
  });
  const sections = (product.section_ids ?? []).flatMap((sid) => kit?.shops.flatMap((s) => s.sections).find((s) => s.id === sid)?.path ?? kit?.shops.flatMap((s) => s.sections).find((s) => s.id === sid)?.name ?? []);

  const viewerPhotos: ViewerPhoto[] = [
    ...product.photos.map((ph, i) => ({ key: ph.id, uri: mediaUrl(ph.url) ?? ph.url, note: i === 0 ? "Cover photo: buyers see it first" : undefined })),
    ...photosWaiting.map((r) => ({ key: r.id, uri: fileOf(r), note: r.state === "refused" ? `Not accepted: ${r.message ?? "no reason given"}` : "Not sent yet" })),
  ];
  const isSent = (key: string) => product.photos.some((ph) => ph.id === key);

  const pick = async (from: "camera" | "gallery") => {
    setAdding(false);
    if (!(await allowedToPick(from))) {
      await dialog.notice({ title: from === "camera" ? "The camera is off for Kheengz" : "Photos are off for Kheengz", message: "Allow it in the phone's Settings > Apps > Kheengz > Permissions, then try again." });
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, allowsEditing: true, aspect: [1, 1] };
    const result = from === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]) return;
    await queuePhoto(product, result.assets[0].uri);
  };

  const askRemove = async (photo: ViewerPhoto) => {
    const yes = await dialog.confirm({ title: "Remove this photo?", message: isSent(photo.key) ? "Buyers will no longer see it." : "It has not been sent yet; it is removed from this phone.", confirmLabel: "Remove", cancelLabel: "Keep it", danger: true });
    if (!yes) return;
    setViewing(null);
    if (isSent(photo.key)) removePhoto(product, photo.key);
    else removeWaitingPhoto(photo.key);
  };

  const askDelete = async () => {
    const yes = await dialog.confirm({ title: `Delete ${product.name}?`, message: "It has never been on sale, so it goes for good, with its photos.", confirmLabel: "Delete", cancelLabel: "Keep it", danger: true });
    if (!yes) return;
    deleteProduct(product);
    router.back();
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: product.name,
          headerRight: () => (
            <Pressable onPress={() => router.push({ pathname: "/products/edit", params: { id: product.id } })} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit the product" style={styles.headerButton}>
              <Icon name="edit" size={20} color={p.brandText} />
              <Text style={{ color: p.brandText, fontWeight: "700" }}>Edit</Text>
            </Pressable>
          ),
        }}
      />
      <SyncLine />
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            colors={[p.brand]}
            onRefresh={() => {
              setRefreshing(true);
              void syncNow().catch(() => undefined).finally(() => setRefreshing(false));
            }}
          />
        }
      >
        <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
          <View style={styles.row}>
            <Text style={[styles.pill, product.status === "Active" ? { backgroundColor: p.brandSoft, color: p.brandText } : { backgroundColor: p.border, color: p.text }]}>{STATUS_LABEL[product.status] ?? product.status}</Text>
            <Text style={{ color: p.muted, flex: 1, textAlign: "right" }} numberOfLines={1}>
              {product.category?.name ?? ""}
            </Text>
          </View>
          {product.blocked_reason ? <Notice tone="danger">{`Kheengz took this product down: ${product.blocked_reason} Fix it, then ask support to allow it again.`}</Notice> : null}
          {product.local ? <Pending>Saved on this phone. Kheengz gets it when you are online.</Pending> : null}
          {productSteps.map((s) =>
            s.state === "refused" ? (
              <Notice
                key={s.id}
                tone="danger"
                action={
                  <View style={styles.actions}>
                    <Button compact variant="secondary" label="Let it go" onPress={() => dismissRefusal(s.id)} />
                    {s.kind === "product_save" ? (
                      <Button compact label="Fix it" onPress={() => router.push({ pathname: "/products/edit", params: { id: product.id } })} />
                    ) : (
                      <Button compact label="Send again" onPress={() => retryRefused(s.id)} />
                    )}
                  </View>
                }
              >
                {`${s.label}: not accepted by Kheengz. ${s.message ?? ""}`}
              </Notice>
            ) : (
              <Pending key={s.id}>{`${s.label}, ${dateTime(s.created_at)}`}</Pending>
            ),
          )}
          <View style={styles.actions}>
            {canDelete && <Button compact variant="secondary" icon="trash" label="Delete" onPress={() => void askDelete()} />}
            {product.status === "Active" ? (
              <Button compact variant="secondary" icon="hide" label="Hide" onPress={() => hideProduct(product)} />
            ) : (
              <Button compact icon="sale" label="Put on sale" disabled={!!product.blocked_reason} onPress={() => publishProduct(product)} />
            )}
          </View>
          {product.status !== "Active" && product.photos.length + photosWaiting.length === 0 && <Text style={{ color: p.muted, fontSize: 13 }}>Add at least one photo before putting it on sale.</Text>}
        </View>

        {(product.description || details.length > 0 || sections.length > 0 || product.collect_only) && (
          <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
            <Text style={[styles.section, { color: p.muted, marginTop: 0 }]}>ABOUT</Text>
            {product.description ? <Text style={{ color: p.text, lineHeight: 21 }}>{product.description}</Text> : null}
            {details.map((d) => (
              <View key={d.label} style={styles.row}>
                <Text style={{ color: p.muted }}>{d.label}</Text>
                <Text style={{ color: p.text, fontWeight: "600", flexShrink: 1, textAlign: "right" }}>{d.value}</Text>
              </View>
            ))}
            {sections.length > 0 && (
              <View style={styles.row}>
                <Text style={{ color: p.muted }}>Sections</Text>
                <Text style={{ color: p.text, fontWeight: "600", flexShrink: 1, textAlign: "right" }}>{sections.join(", ")}</Text>
              </View>
            )}
            {product.collect_only && <Text style={{ color: p.muted }}>Collect only: buyers pick it up at the shop.</Text>}
          </View>
        )}

        <Text style={[styles.section, { color: p.muted }]}>PHOTOS</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
          {product.photos.map((ph, i) => (
            <Pressable key={ph.id} onPress={() => setViewing(i)} accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1} of ${product.name}${i === 0 ? ", the cover" : ""}. Open full screen`}>
              <Image source={{ uri: mediaUrl(ph.thumb_url) }} style={styles.photo} contentFit="cover" cachePolicy="disk" />
              {i === 0 && (
                <View style={[styles.badge, { backgroundColor: p.brand }]}>
                  <Text style={{ color: p.onBrand, fontSize: 11, fontWeight: "800" }}>Cover</Text>
                </View>
              )}
            </Pressable>
          ))}
          {photosWaiting.map((r, i) => (
            <WaitingPhoto key={r.id} row={r} onPress={() => setViewing(product.photos.length + i)} />
          ))}
          {roomForPhotos > 0 && (
            <Pressable onPress={() => setAdding(true)} accessibilityRole="button" accessibilityLabel="Add a photo" style={[styles.photo, styles.addPhoto, { borderColor: p.brand, backgroundColor: p.brandSoft }]}>
              <Icon name="camera" size={26} color={p.brandText} />
              <Text style={{ color: p.brandText, fontWeight: "700", fontSize: 13 }}>Add photo</Text>
            </Pressable>
          )}
        </ScrollView>
        {product.photos.length > 0 && <Text style={{ color: p.muted, fontSize: 12 }}>Tap a photo to see it full screen, make it the cover, or remove it.</Text>}

        <Text style={[styles.section, { color: p.muted }]}>STOCK</Text>
        {stockSteps.map((s) =>
          s.state === "refused" ? (
            <Notice
              key={s.id}
              tone="danger"
              action={
                <View style={styles.actions}>
                  <Button compact variant="secondary" label="Let it go" onPress={() => dismissRefusal(s.id)} />
                  <Button compact label="Send again" onPress={() => retryRefused(s.id)} />
                </View>
              }
            >
              {`${s.label} was not accepted by Kheengz: ${s.message ?? "no reason given"}`}
            </Notice>
          ) : (
            <Pending key={s.id}>{`${s.label}, ${dateTime(s.created_at)}`}</Pending>
          ),
        )}
        {product.local ? (
          <Text style={{ color: p.muted }}>Stock can be added once Kheengz has this product.</Text>
        ) : (
          product.variants.map((v) => <KindCard key={v.id} product={product} variant={v} onAct={(action) => setActing({ action, variant: v })} />)
        )}
      </ScrollView>

      <Modal visible={adding} transparent animationType="fade" onRequestClose={() => setAdding(false)} statusBarTranslucent>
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

      {viewing !== null && viewerPhotos.length > 0 && (
        <PhotoViewer
          photos={viewerPhotos}
          start={viewing}
          onClose={() => setViewing(null)}
          actions={[
            {
              label: "Make cover",
              icon: "star",
              when: (ph, i) => isSent(ph.key) && i > 0,
              onPress: (ph) => {
                makeFirstPhoto(product, ph.key);
                setViewing(null);
              },
            },
            { label: "Remove", icon: "trash", danger: true, onPress: (ph) => void askRemove(ph) },
          ]}
        />
      )}

      {acting && <StockSheet product={product} variant={acting.variant} action={acting.action} onClose={() => setActing(null)} />}
    </>
  );
}

function fileOf(row: OutboxRow): string {
  return (JSON.parse(row.body) as { file: string }).file;
}

/** A photo not yet on Kheengz: a small clock while it waits, a bar while it goes, red when refused. */
function WaitingPhoto({ row, onPress }: { row: OutboxRow; onPress: () => void }) {
  const p = usePalette();
  const share = useSyncExternalStore(subscribeProgress, () => progressOf(row.id));
  const refused = row.state === "refused";
  return (
    <Pressable onPress={onPress} accessibilityRole="imagebutton" accessibilityLabel={refused ? "Photo not accepted. Open it" : share !== null ? `Photo sending, ${Math.round(share * 100)} percent` : "Photo not sent yet. Open it"}>
      <Image source={{ uri: fileOf(row) }} style={[styles.photo, { opacity: refused ? 0.45 : 1 }]} contentFit="cover" />
      {share !== null ? (
        <View style={styles.progressWrap}>
          <View style={[styles.progressTrack, { backgroundColor: "rgba(255,255,255,0.6)" }]}>
            <View style={[styles.progressFill, { backgroundColor: p.brand, width: `${Math.max(4, Math.round(share * 100))}%` }]} />
          </View>
          <Text style={styles.progressText}>{`${Math.round(share * 100)}%`}</Text>
        </View>
      ) : (
        <View style={[styles.corner, { backgroundColor: refused ? p.danger : "rgba(0,0,0,0.55)" }]}>
          <Icon name={refused ? "alert" : "clock"} size={14} color="#fff" />
        </View>
      )}
    </Pressable>
  );
}

/** One option: its price, stock in every place, how it stands, and the four changes. */
function KindCard({ product, variant, onAct }: { product: SaleProduct; variant: SaleVariant; onAct: (a: StockAction) => void }) {
  const p = usePalette();
  const state = stateOf(variant);
  const several = product.locations.length > 1;
  const tone = state === "out" ? p.danger : state === "low" ? p.warningText : p.brandText;
  const reserved = variant.levels.reduce((sum, l) => sum + Math.round(Number(l.reserved) * 1000), 0);
  const dialog = useDialog();
  const onHand = Math.round(Number(variant.on_hand ?? 0) * 1000);
  /** What each figure means, with this product's own numbers (bloodykheeng: "the help should explain better"). */
  const explain = (figure: "Available" | "On hand" | "Reserved") => {
    const sum = `${words(onHand)} on hand − ${words(reserved)} reserved = ${words(Math.max(0, onHand - reserved))} available.`;
    const meaning = {
      "On hand": "Every piece in your shop right now, counting the ones already promised to buyers. It goes up when you add stock, and down when an order is handed over or you record damage.",
      Reserved: "Pieces held for orders that are placed but not yet handed over. They are still in your shop, but no one else can buy them. If the order is cancelled, they become available again.",
      Available: "What you can still sell: on hand minus reserved. Buyers can order only these. At none, the product shows as out of stock.",
    }[figure];
    void dialog.notice({ title: figure, message: `${meaning}\n\nFor ${variant.label || product.name}: ${sum}` });
  };
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: state === "out" ? p.danger : p.border }]}>
      <View style={styles.row}>
        <Text style={{ color: p.text, fontWeight: "800", fontSize: 16, flex: 1 }}>{variant.label || "Standard"}</Text>
        <Text style={{ color: p.text, fontWeight: "700" }}>{`${ugx(variant.price)} / ${variant.unit.name}`}</Text>
      </View>
      {variant.track_stock ? (
        <>
          <View style={styles.figures}>
            <Figure label="Available" value={state === "out" ? "Out of stock" : quantityWords(variant.free ?? "0", variant.unit)} colour={tone} onExplain={() => explain("Available")} />
            <Figure label="On hand" value={words(Math.round(Number(variant.on_hand ?? 0) * 1000))} onExplain={() => explain("On hand")} />
            <Figure label="Reserved" value={words(reserved)} onExplain={() => explain("Reserved")} />
          </View>
          {several &&
            product.locations.map((l) => (
              <View key={l.id} style={styles.row}>
                <Text style={{ color: p.muted }}>{l.name}</Text>
                <Text style={{ color: p.text }}>{`${words(onHandAt(variant, l.id))} on hand · ${words(freeAt(variant, l.id))} available`}</Text>
              </View>
            ))}
          {state === "low" && <Text style={{ color: p.warningText, fontWeight: "700" }}>{`Low stock: at or below your reorder level of ${quantityWords(variant.low_stock_at ?? "0", variant.unit)}.`}</Text>}
          <View style={styles.actions}>
            {ACTIONS.filter((a) => a.value !== "move" || several).map((a) => (
              <Button key={a.value} compact variant={a.value === "add" ? "primary" : "secondary"} label={a.label} onPress={() => onAct(a.value)} />
            ))}
          </View>
        </>
      ) : (
        <Text style={{ color: p.muted }}>Stock is not tracked for this option. Turn it on in Edit.</Text>
      )}
    </View>
  );
}

/** A stock figure; tapping it says what it means, with this product's numbers. */
function Figure({ label, value, colour, onExplain }: { label: string; value: string; colour?: string; onExplain: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onExplain} accessibilityRole="button" accessibilityLabel={`${label}: ${value}. What does this mean?`} style={{ flex: 1, gap: 2 }} hitSlop={6}>
      <View style={[styles.row, { gap: 4 }]}>
        <Text style={{ color: p.muted, fontSize: 12 }}>{label}</Text>
        <Icon name="info" size={13} color={p.muted} />
      </View>
      <Text style={{ color: colour ?? p.text, fontWeight: "800", fontSize: 16 }}>{value}</Text>
    </Pressable>
  );
}

const sheetSchema = (action: StockAction, variant: SaleVariant, freeHere: (locationId: string) => number) =>
  z
    .object({ reason: z.enum(["Received", "Returned"]), quantity: z.string(), locationId: z.string().min(1, "Choose the place."), toLocationId: z.string(), note: z.string().max(255, "Keep it under 255 characters.") })
    .superRefine((v, ctx) => {
      const n = Number(v.quantity);
      const milli = Math.round(n * 1000);
      if (v.quantity.trim() === "" || !Number.isFinite(n) || (action === "count" ? n < 0 : n <= 0)) ctx.addIssue({ code: "custom", path: ["quantity"], message: action === "count" ? "Enter how many are on hand (0 if none)." : "Enter how many." });
      else if (!variant.unit.allows_decimals && milli % 1000 !== 0) ctx.addIssue({ code: "custom", path: ["quantity"], message: `Whole ${variant.unit.plural} only.` });
      else if ((action === "damaged" || action === "move") && milli > freeHere(v.locationId)) ctx.addIssue({ code: "custom", path: ["quantity"], message: `Only ${words(Math.max(0, freeHere(v.locationId)))} available there.` });
      if (action === "move" && !v.toLocationId) ctx.addIssue({ code: "custom", path: ["toLocationId"], message: "Choose where it is going." });
      if (action === "move" && v.toLocationId && v.toLocationId === v.locationId) ctx.addIssue({ code: "custom", path: ["toLocationId"], message: "Choose another place." });
    });
type SheetValues = z.infer<ReturnType<typeof sheetSchema>>;

/** A stock change, as every form: zod and react-hook-form, each mistake under its box; a header with an X. */
function StockSheet({ product, variant, action, onClose }: { product: SaleProduct; variant: SaleVariant; action: StockAction; onClose: () => void }) {
  const p = usePalette();
  const meta = ACTIONS.find((a) => a.value === action) ?? ACTIONS[0];
  const home = product.locations.find((l) => l.is_default) ?? product.locations[0];
  const { control, handleSubmit, setFocus } = useForm<SheetValues>({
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
    // Not `autoFocus` on the box: in a pop-up Android shows no keyboard for it until the pop-up is fully shown.
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent onShow={() => void setTimeout(() => setFocus("quantity"), 50)}>
      <AboveKeyboard foot style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: p.card }]}>
          <View style={styles.sheetHead}>
            <Text style={[styles.sheetTitle, { color: p.text }]}>{meta.label}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={24} color={p.muted} />
            </Pressable>
          </View>
          <Text style={{ color: p.muted }}>{`${product.name}${variant.label ? ` (${variant.label})` : ""}. ${meta.detail}`}</Text>

          <ScrollView style={styles.sheetBody} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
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
            label={action === "count" ? `How many ${variant.unit.plural} are on hand now` : `How many ${variant.unit.plural}`}
            keyboardType="decimal-pad"
            transform={(t) => t.replace(/[^0-9.]/g, "")}
            placeholder="Enter the quantity"
            hint={action === "count" ? `The phone has ${words(onHandAt(variant, locationId))} on hand; the difference is recorded.` : undefined}
          />
          <FormTextField control={control} name="note" label="Note (optional)" placeholder="Enter a note" />
          </ScrollView>
          <View style={styles.actions}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="Cancel" onPress={onClose} />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant={action === "damaged" ? "danger" : "primary"} label={meta.label} onPress={() => void save()} />
            </View>
          </View>
        </View>
      </AboveKeyboard>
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
  headerButton: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4 },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, marginTop: 4 },
  pill: { overflow: "hidden", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, fontSize: 12, fontWeight: "800" },
  photos: { gap: 10 },
  photo: { width: 110, height: 110, borderRadius: 12 },
  addPhoto: { borderWidth: 1.5, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 4 },
  badge: { position: "absolute", left: 6, bottom: 6, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  corner: { position: "absolute", right: 6, bottom: 6, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  progressWrap: { position: "absolute", left: 6, right: 6, bottom: 6, gap: 3, padding: 6, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.5)" },
  progressTrack: { height: 6, borderRadius: 3, overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 3 },
  progressText: { color: "#fff", fontSize: 11, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 3 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  figures: { flexDirection: "row", gap: 16 },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, justifyContent: "center" },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheetBody: { flexGrow: 0, flexShrink: 1 },
  sheet: { maxHeight: "94%", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetTitle: { fontSize: 19, fontWeight: "800", flex: 1 },
});
