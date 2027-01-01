import { useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { usePalette } from "@/constants/brand";
import { mediaUrl } from "@/lib/api";
import { ugx } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { PhotoViewer } from "@/components/PhotoViewer";
import { Skeleton } from "@/components/ui/Skeleton";
import { market } from "@/market/api";
import { addToCart, glimpse } from "@/market/store";
import type { ProductCard, StoreProduct, StoreVariant } from "@/market/types";
import { StarsLine } from "@/market/Stars";
import { OfflineLine, OpenRow, Price, ShopTile } from "@/market/ui";

/** The values of the first kind still in stock (else the first), to start from. */
function firstChoice(product: StoreProduct): string[] {
  const v = product.variants.find((x) => x.stock.state !== "Sold out") ?? product.variants[0];
  return v ? [...v.option_values] : [];
}

/**
 * A product as buyers see it (D46), as the website's: its photos (full screen with zoom on a tap), the options that
 * pick the kind, its price with bulk prices, whether it is in stock, how many, Add to cart and Buy now; then what it is
 * and the shop selling it.
 */
export default function Product() {
  const p = usePalette();
  const dark = useColorScheme() === "dark";
  const { width } = useWindowDimensions();
  const { slug, product: productSlug } = useLocalSearchParams<{ slug: string; product: string }>();
  // A product seen before opens with its kept copy (market/api.ts); one never opened here draws the tile that was
  // tapped (photo, name, price) at once while the rest is read.
  const query = useQuery(market.product(slug, productSlug));
  const product = query.data?.data.data;
  const card = glimpse<ProductCard>(`product:${slug}/${productSlug}`);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [viewing, setViewing] = useState<number | null>(null);
  const [added, setAdded] = useState(false);

  if (!product && card && !query.isError) return <ProductGlimpse card={card} width={width} />;
  if (!product) {
    return (
      <View style={[styles.centre, { backgroundColor: p.background }]}>
        <Stack.Screen options={{ title: "Product" }} />
        <Text style={{ color: p.muted, textAlign: "center" }}>{query.isError ? (query.error instanceof Error ? query.error.message : "This product did not load.") : "Getting the product..."}</Text>
        {query.isError && <Button variant="secondary" label="Try again" onPress={() => void query.refetch()} />}
      </View>
    );
  }

  const values = chosen ?? firstChoice(product);
  const variant: StoreVariant | undefined = product.variants.find((v) => v.option_values.every((x, i) => x === values[i])) ?? (product.options.length === 0 ? product.variants[0] : undefined);
  const soldOut = !variant || variant.stock.state === "Sold out";
  const max = variant?.stock.left ?? 999;
  const photos = product.photos.filter((ph) => !ph.variant_id || ph.variant_id === variant?.id);
  const shown = photos.length ? photos : product.photos;
  // Which values of an option exist with the others as chosen (a red that only comes in 10 L).
  const possible = (option: number, value: string) => product.variants.some((v) => v.option_values[option] === value && v.option_values.every((o, i) => i === option || o === values[i]));
  const pick = (option: number, value: string) => {
    const next = [...values];
    next[option] = value;
    setChosen(next);
    setAdded(false);
  };

  const add = () => {
    if (!variant) return;
    addToCart({
      variant_id: variant.id,
      quantity: String(quantity),
      product_name: product.name,
      product_slug: product.slug,
      variant_label: variant.label,
      shop_name: product.shop.name,
      shop_slug: product.shop.slug,
      unit: variant.unit,
      price: variant.price,
      photo_url: shown[0]?.thumb_url ?? null,
    });
    setAdded(true);
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.background }}>
      <Stack.Screen options={{ title: product.shop.name, headerTintColor: dark ? p.brandText : product.shop.look.primary }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <OfflineLine offline={!!query.data?.offline} />
        <FlatList
          data={shown}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(ph) => ph.id}
          ListEmptyComponent={<View style={[styles.photo, { width, backgroundColor: p.card }]}><Icon name="photo" size={40} color={p.muted} /></View>}
          renderItem={({ item, index }) => (
            <Pressable onPress={() => setViewing(index)} accessibilityRole="imagebutton" accessibilityLabel={`Photo ${index + 1} of ${shown.length}, open full screen`} style={[styles.photo, { width, backgroundColor: "#fff" }]}>
              <Image source={{ uri: mediaUrl(item.url) }} style={StyleSheet.absoluteFill} contentFit="contain" cachePolicy="disk" />
            </Pressable>
          )}
        />
        {shown.length > 1 && <Text style={{ color: p.muted, textAlign: "center", fontSize: 12, marginTop: 6 }}>{`${shown.length} photos · swipe, or tap to zoom`}</Text>}

        <View style={styles.body}>
          <Text style={{ color: p.text, fontSize: 21, fontWeight: "800" }}>{product.name}</Text>
          <StarsLine rating={product.rating} count={product.reviews_count} size={15} />
          {variant ? <Price price={variant.price} was={variant.was_price} size={20} /> : <Text style={{ color: p.muted }}>This combination is not sold.</Text>}
          {variant && (
            <Text style={{ color: soldOut ? p.danger : variant.stock.state === "Few left" ? p.warningText : p.brandText, fontWeight: "700" }}>
              {soldOut ? "Sold out" : variant.stock.state === "Few left" && variant.stock.left !== null ? `Only ${variant.stock.left} left` : "In stock"}
              {variant ? `  ·  per ${variant.unit.name}` : ""}
            </Text>
          )}
          {variant && variant.price_breaks.length > 0 && (
            <View style={[styles.note, { backgroundColor: p.brandSoft }]}>
              {variant.price_breaks.map((b) => (
                <Text key={b.min_quantity} style={{ color: p.brandText, fontWeight: "600" }}>{`${b.min_quantity} or more: ${ugx(b.unit_price)} each`}</Text>
              ))}
            </View>
          )}

          {product.options.map((o, i) => (
            <View key={o.name} style={{ gap: 8 }}>
              <Text style={{ color: p.text, fontWeight: "700" }}>{`${o.name}: ${values[i] ?? ""}`}</Text>
              <View style={styles.chips}>
                {o.values.map((v) => {
                  const on = values[i] === v;
                  const can = possible(i, v);
                  return (
                    <Pressable key={v} onPress={() => pick(i, v)} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !can }} accessibilityLabel={can ? v : `${v}, not with the others chosen`}
                      style={[styles.chip, { backgroundColor: on ? p.brand : p.card, borderColor: on ? p.brand : p.border, opacity: can ? 1 : 0.45 }]}>
                      <Text style={{ color: on ? p.onBrand : p.text, fontWeight: "700" }}>{v}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}

          {!soldOut && (
            <View style={styles.row}>
              <Text style={{ color: p.text, fontWeight: "700", flex: 1 }}>How many</Text>
              <Pressable onPress={() => setQuantity((q) => Math.max(1, q - 1))} accessibilityRole="button" accessibilityLabel="One fewer" style={[styles.round, { borderColor: p.border }]}><Icon name="minus" size={18} color={p.text} /></Pressable>
              <Text style={{ color: p.text, fontWeight: "800", fontSize: 17, minWidth: 32, textAlign: "center" }}>{quantity}</Text>
              <Pressable onPress={() => setQuantity((q) => Math.min(max, q + 1))} accessibilityRole="button" accessibilityLabel="One more" style={[styles.round, { borderColor: p.border }]}><Icon name="plus" size={18} color={p.text} /></Pressable>
            </View>
          )}
          {product.collect_only && <Text style={{ color: p.muted }}>Collected from the shop only: not delivered.</Text>}

          {product.description ? <Text style={{ color: p.text, lineHeight: 21 }}>{product.description}</Text> : null}
          {product.details.length > 0 && (
            <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }]}>
              {product.details.map((d) => (
                <View key={d.name} style={styles.row}>
                  <Text style={{ color: p.muted, flex: 1 }}>{d.name}</Text>
                  <Text style={{ color: p.text, fontWeight: "600" }}>{d.value}</Text>
                </View>
              ))}
            </View>
          )}
          <OpenRow title={`Chat with ${product.shop.name}`} detail="Only you and the shop see it." onPress={() => router.push({ pathname: "/chat", params: { shop: slug, name: product.shop.name, kind: "product", about: product.id, label: product.name } })} />
          <OpenRow title="Reviews" detail={product.reviews_count ? undefined : "None yet. Buyers rate what they bought once it is in their hands."} onPress={() => router.push({ pathname: "/shop/[slug]/reviews", params: { slug, product: productSlug } })}>
            <StarsLine rating={product.rating} count={product.reviews_count} size={15} />
          </OpenRow>
          <OpenRow title="Questions and comments" detail={`Ask ${product.shop.name}, or read what others asked.`} onPress={() => router.push({ pathname: "/shop/[slug]/comments", params: { slug, product: productSlug } })} />
          <ShopTile shop={product.shop} />
        </View>
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: p.card, borderColor: p.border }]}>
        {added ? (
          <>
            <View style={styles.half}><Button variant="secondary" label="Keep shopping" onPress={() => router.back()} /></View>
            <View style={styles.half}><Button label="View cart" icon="cart" onPress={() => router.navigate("/(market)/(tabs)/cart")} /></View>
          </>
        ) : (
          <>
            <View style={styles.half}><Button variant="secondary" icon="cart" label="Add to cart" disabled={soldOut} onPress={add} /></View>
            <View style={styles.half}><Button label="Buy now" disabled={soldOut} onPress={() => variant && router.push({ pathname: "/checkout", params: { buy: `${variant.id}:${quantity}` } })} /></View>
          </>
        )}
      </View>

      {viewing !== null && (
        <PhotoViewer photos={shown.map((ph) => ({ key: ph.id, uri: mediaUrl(ph.url) ?? ph.url }))} start={viewing} actions={[]} onClose={() => setViewing(null)} />
      )}
    </View>
  );
}

/**
 * The product as its tile showed it, while the page is read: the photo (the tile's, already on the phone), name, price,
 * in stock or not, with the shapes of what is coming (after 200 ms, Skeleton) and the buttons waiting.
 */
function ProductGlimpse({ card, width }: { card: ProductCard; width: number }) {
  const p = usePalette();
  return (
    <View style={{ flex: 1, backgroundColor: p.background }}>
      <Stack.Screen options={{ title: card.shop.name }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={[styles.photo, { width, backgroundColor: card.cover ? "#fff" : p.card }]}>
          {card.cover ? (
            <Image source={{ uri: mediaUrl(card.cover.url) }} placeholder={{ uri: mediaUrl(card.cover.thumb_url) }} style={StyleSheet.absoluteFill} contentFit="contain" cachePolicy="disk" />
          ) : (
            <Icon name="photo" size={40} color={p.muted} />
          )}
        </View>
        <View style={styles.body}>
          <Text style={{ color: p.text, fontSize: 21, fontWeight: "800" }}>{card.name}</Text>
          <StarsLine rating={card.rating} count={card.reviews_count} size={15} />
          <Price price={card.price} was={card.was_price} size={20} />
          <Text style={{ color: card.in_stock ? p.brandText : p.danger, fontWeight: "700" }}>{card.in_stock ? "In stock" : "Sold out"}</Text>
          <Skeleton width="45%" height={16} />
          <View style={styles.chips}>
            <Skeleton width={72} height={40} radius={999} />
            <Skeleton width={72} height={40} radius={999} />
            <Skeleton width={72} height={40} radius={999} />
          </View>
          <Skeleton width="90%" />
          <Skeleton width="70%" />
        </View>
      </ScrollView>
      <View style={[styles.footer, { backgroundColor: p.card, borderColor: p.border }]}>
        <View style={styles.half}><Button variant="secondary" icon="cart" label="Add to cart" disabled onPress={() => undefined} /></View>
        <View style={styles.half}><Button label="Buy now" disabled onPress={() => undefined} /></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centre: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  photo: { aspectRatio: 1, alignItems: "center", justifyContent: "center" },
  body: { padding: 16, gap: 14 },
  note: { borderRadius: 12, padding: 10, gap: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  round: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  footer: { flexDirection: "row", gap: 10, padding: 12, borderTopWidth: 1 },
  half: { flex: 1 },
});
