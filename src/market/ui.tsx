import type { ReactElement, ReactNode } from "react";
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { usePalette } from "@/constants/brand";
import { ugx } from "@/lib/format";
import { mediaUrl } from "@/lib/api";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { StarsLine } from "@/market/Stars";
import { setGlimpse } from "@/market/store";
import type { PageMeta, ProductCard, ShopCard } from "@/market/types";

/**
 * The marketplace's shared pieces (D46), as the website draws them: product tiles two to a row, a shop's tile in its
 * own colour, prices with the old one struck through, and a quiet line when a page is the copy kept from last time.
 */

export const productHref = (shop: string, product: string) => ({ pathname: "/shop/[slug]/product/[product]" as const, params: { slug: shop, product } });
export const shopHref = (shop: string) => ({ pathname: "/shop/[slug]" as const, params: { slug: shop } });

export function Price({ price, was, size = 15 }: { price: number; was?: number | null; size?: number }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
      <Text style={{ color: p.text, fontWeight: "800", fontSize: size }}>{ugx(price)}</Text>
      {was && was > price ? <Text style={{ color: p.muted, fontSize: size - 3, textDecorationLine: "line-through" }}>{ugx(was)}</Text> : null}
    </View>
  );
}

export function ProductTile({ product, width, showShop = true }: { product: ProductCard; width: number; showShop?: boolean }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={() => {
        // The product page draws this at once while it reads the rest (its first frame is never empty).
        setGlimpse(`product:${product.shop.slug}/${product.slug}`, product);
        router.push(productHref(product.shop.slug, product.slug));
      }}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${ugx(product.price)}${product.in_stock ? "" : ", sold out"}${showShop ? `, from ${product.shop.name}` : ""}`}
      style={({ pressed }) => [styles.tile, { width, backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={[styles.photo, { backgroundColor: p.background }]}>
        {product.cover ? (
          <Image source={{ uri: mediaUrl(product.cover.thumb_url) }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" accessibilityIgnoresInvertColors />
        ) : (
          <Icon name="photo" size={28} color={p.muted} />
        )}
        {!product.in_stock && (
          <View style={styles.soldOut}>
            <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>SOLD OUT</Text>
          </View>
        )}
      </View>
      <View style={{ padding: 10, gap: 4 }}>
        <Text style={{ color: p.text, fontWeight: "600", fontSize: 14 }} numberOfLines={2}>{product.name}</Text>
        <StarsLine rating={product.rating} count={product.reviews_count} />
        <Price price={product.price} was={product.was_price} size={14} />
        {showShop && <Text style={{ color: p.muted, fontSize: 12 }} numberOfLines={1}>{product.shop.name}</Text>}
      </View>
    </Pressable>
  );
}

/** Two to a row (three on a wide screen), more as the list reaches its end, with how many of how many. */
export function ProductGrid({ products, meta, onMore, header, loading, empty, showShop = true, refreshing, onRefresh }: {
  products: ProductCard[];
  meta?: PageMeta;
  onMore?: () => void;
  header?: ReactElement | null;
  loading?: boolean;
  empty?: string;
  showShop?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const p = usePalette();
  const { width } = useWindowDimensions();
  const columns = width >= 700 ? 3 : 2;
  const gap = 10;
  const tile = (width - 24 - gap * (columns - 1)) / columns;
  return (
    <FlatList
      data={loading ? [] : products}
      key={columns}
      numColumns={columns}
      keyExtractor={(item) => item.id}
      columnWrapperStyle={{ gap }}
      contentContainerStyle={{ padding: 12, gap }}
      ListHeaderComponent={header ?? undefined}
      renderItem={({ item }) => <ProductTile product={item} width={tile} showShop={showShop} />}
      onEndReachedThreshold={0.5}
      onEndReached={() => meta && meta.current_page < meta.last_page && onMore?.()}
      // A search's keyboard goes when the list is scrolled or a tile tapped, not over the page it opens.
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshing={refreshing}
      onRefresh={onRefresh}
      ListEmptyComponent={
        loading ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} width={tile} height={tile + 70} radius={14} />
            ))}
          </View>
        ) : (
          <Text style={{ color: p.muted, textAlign: "center", marginTop: 24 }}>{empty ?? "Nothing here yet."}</Text>
        )
      }
      ListFooterComponent={meta && products.length > 0 ? <Text style={{ color: p.muted, textAlign: "center", fontSize: 13, paddingVertical: 8 }}>{`Showing ${products.length} of ${meta.total}`}</Text> : undefined}
    />
  );
}

export function ShopTile({ shop }: { shop: ShopCard }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={() => {
        setGlimpse(`shop:${shop.slug}`, shop);
        router.push(shopHref(shop.slug));
      }}
      accessibilityRole="button"
      accessibilityLabel={`${shop.name}, ${shop.address}`}
      style={({ pressed }) => [styles.shop, { backgroundColor: p.card, borderColor: p.border, borderTopColor: shop.look.primary, opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={[styles.logo, { backgroundColor: shop.look.primary }]}>
        {shop.look.logo_url ? (
          <Image source={{ uri: mediaUrl(shop.look.logo_url) }} style={StyleSheet.absoluteFill} contentFit="contain" />
        ) : (
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 18 }}>{shop.name.slice(0, 1).toUpperCase()}</Text>
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: p.text, fontWeight: "700", fontSize: 15 }} numberOfLines={1}>{shop.name}</Text>
        <Text style={{ color: p.muted, fontSize: 13 }} numberOfLines={1}>{shop.look.tagline || shop.shop_type}</Text>
      </View>
      <Icon name="chevronRight" size={20} color={p.muted} />
    </Pressable>
  );
}

/** A page shown from the copy kept last time: said once, quietly (D46). */
export function OfflineLine({ offline }: { offline: boolean }) {
  const p = usePalette();
  if (!offline) return null;
  return (
    <View style={[styles.offline, { backgroundColor: p.card, borderColor: p.border }]}>
      <Icon name="offline" size={16} color={p.muted} />
      <Text style={{ color: p.muted, fontSize: 13, flex: 1 }}>No network: this is what you saw last time. Buying needs the network.</Text>
    </View>
  );
}

/** A form's shape while its details are read. */
export function FormSkeletonLine() {
  return (
    <View style={{ gap: 18 }}>
      {[0, 1, 2].map((i) => <Skeleton key={i} height={50} radius={12} />)}
    </View>
  );
}

/** A row that opens a page: what buyers say, with the stars or how many. */
export function OpenRow({ title, detail, onPress, children }: { title: string; detail?: string; onPress: () => void; children?: ReactNode }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={detail ? `${title}, ${detail}` : title} style={({ pressed }) => [styles.shop, { borderTopWidth: 1, backgroundColor: p.card, borderColor: p.border, opacity: pressed ? 0.85 : 1 }]}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: p.text, fontWeight: "700", fontSize: 15 }}>{title}</Text>
        {children}
        {detail ? <Text style={{ color: p.muted, fontSize: 13 }} numberOfLines={2}>{detail}</Text> : null}
      </View>
      <Icon name="chevronRight" size={20} color={p.muted} />
    </Pressable>
  );
}

/** A section heading in capitals, as the rest of the app. */
export function Heading({ children, action }: { children: string; action?: { label: string; onPress: () => void } }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
      <Text style={{ color: p.muted, fontSize: 12, fontWeight: "800", letterSpacing: 1.2, flex: 1 }}>{children.toUpperCase()}</Text>
      {action && (
        <Pressable onPress={action.onPress} hitSlop={8} accessibilityRole="button">
          <Text style={{ color: p.brandText, fontWeight: "700" }}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { borderWidth: 1, borderRadius: 14, overflow: "hidden" },
  photo: { aspectRatio: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  soldOut: { position: "absolute", left: 8, top: 8, backgroundColor: "rgba(0,0,0,0.65)", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  shop: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderTopWidth: 4, borderRadius: 14, padding: 12 },
  logo: { width: 44, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  offline: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, padding: 10 },
});
