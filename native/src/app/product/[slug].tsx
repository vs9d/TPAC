import { useEffect, useMemo, useState } from "react";
import { FlatList, ScrollView, Share, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Heart, Share2, Ruler, Minus, Plus, Paintbrush, Users, Star, ChevronDown, PackageX } from "lucide-react-native";
import { useNetInfo } from "@react-native-community/netinfo";
import { cleanValues, missingInputs, parseCoupleOptions, resolveLocally, type OptionValues, type ResolvedOption } from "@site/couple-options";
import { rpc, rpcPublic } from "@/lib/api";
import { useI18n, loc, fmt } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { SITE_URL } from "@/lib/config";
import { formatDate } from "@/lib/format";
import type { Color, ProductCard as Card, ProductDetail, Review } from "@/types/api";
import { ReportMenu } from "@/components/report-menu";
import { authorKey, useVisible } from "@/lib/moderation";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Price } from "@/components/ui/price";
import { Img } from "@/components/ui/img";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { toast } from "@/components/ui/toast";
import { ErrorState } from "@/components/state";
import { ProductCard } from "@/components/product-card";
import { Gallery } from "@/components/product/gallery";
import { CoupleFields, GiftBox } from "@/components/product/options";
import { SizeGuide } from "@/components/product/size-guide";

interface Screen {
  product: ProductDetail & { disabled_print_area_ids?: string[] };
  sizeOrder: string[];
  garment: string;
  reviews: Review[];
  related: Card[];
  giftBox: { name_ar: string; name_en: string; price: number } | null;
  favorite: boolean;
  creator: { user_id: string; username: string; display_name: string; avatar_url: string | null } | null;
  partners: { username: string; display_name: string }[];
}

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const q = useQuery({ queryKey: ["product-screen", slug], queryFn: () => rpc<Screen | null>("app.product", slug), enabled: !!slug });
  const net = useNetInfo();
  const { t } = useI18n();
  if (q.data === null) return <View style={{ flex: 1 }}><Header /><Empty icon={PackageX} title={t.common.notFound} body={t.common.notFoundBody} action={t.common.backHome} onAction={() => router.replace("/")} /></View>;
  if (!q.data) {
    return (
      <View style={{ flex: 1 }}>
        <Header transparent />
        {q.isError ? <ErrorState offline={net.isConnected === false} onRetry={() => void q.refetch()} /> : (
          <View style={{ gap: 14 }}>
            <Skeleton h={420} r={0} />
            <View style={{ paddingHorizontal: 16, gap: 10 }}><Skeleton w="70%" h={26} /><Skeleton w="30%" h={20} /><Skeleton h={48} r={24} /></View>
          </View>
        )}
      </View>
    );
  }
  return <ProductView data={q.data} />;
}

function ProductView({ data }: { data: Screen }) {
  const { product, sizeOrder, garment, reviews, related, giftBox, creator, partners } = data;
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale, isAr } = useI18n();
  const add = useCart((s) => s.add);
  const visible = useVisible();
  const fav = useWishlist((s) => s.ids.includes(product.id));
  const toggleFav = useWishlist((s) => s.toggle);
  const name = loc(product as never, "name", locale);

  const colors = useMemo(() => {
    const m = new Map<string, Color>();
    for (const v of product.product_variants) if (v.color) m.set(v.color.id, v.color);
    return [...m.values()].sort((a, b) => a.sort_order - b.sort_order);
  }, [product]);
  const [colorId, setColorId] = useState<string | null>(() => product.product_images.find((im) => im.color_id && colors.some((x) => x.id === im.color_id))?.color_id ?? colors[0]?.id ?? null);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [guide, setGuide] = useState(false);
  const [open, setOpen] = useState<string | null>("description");
  const couple = useMemo(() => parseCoupleOptions(product.couple_options), [product.couple_options]);
  const [answers, setAnswers] = useState<OptionValues>({});
  const [showErrors, setShowErrors] = useState(false);
  const [gift, setGift] = useState(false);
  const [boxText, setBoxText] = useState("");

  // the account's favourite flag from the server wins once
  useEffect(() => {
    if (data.favorite && !useWishlist.getState().ids.includes(product.id)) useWishlist.setState((s) => ({ ids: [product.id, ...s.ids] }));
  }, [data.favorite, product.id]);
  // creators see how many people open their designs (same counter as the website)
  useEffect(() => {
    if (creator) void rpcPublic("creators.trackCreatorView", creator.user_id, product.id).catch(() => undefined);
  }, [creator, product.id]);

  const variantsForColor = product.product_variants.filter((v) => v.color_id === colorId);
  const sizes = sizeOrder.filter((s) => product.product_variants.some((v) => v.size_code === s));
  const variant = variantsForColor.find((v) => v.size_code === size) ?? null;
  const stock = variant?.inventory?.quantity ?? 0;
  const threshold = variant?.inventory?.low_stock_threshold ?? 3;
  const price = variant?.price_override ?? product.base_price;
  const color = colors.find((x) => x.id === colorId);
  const images = useMemo(() => {
    const forColor = product.product_images.filter((i) => i.color_id === colorId);
    const generic = product.product_images.filter((i) => !i.color_id);
    const list = [...forColor, ...generic];
    return list.length ? list : product.product_images;
  }, [product, colorId]);
  const designOnly = product.is_customizable && product.product_variants.every((v) => (v.inventory?.quantity ?? 0) <= 0);
  const avg = reviews.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : null;

  const addToBag = (buyNow: boolean) => {
    if (!variant) {
      toast.error(t.product.chooseOptions);
      return;
    }
    if (stock <= 0) {
      toast.error(t.product.outOfStock);
      return;
    }
    if (couple && missingInputs(couple, answers).length) {
      setShowErrors(true);
      toast.error(isAr ? "كمّل قياس الهودي الثاني والخانات المطلوبة" : "Fill in the second size and the required boxes");
      return;
    }
    const giftOn = !!giftBox && gift;
    const options = couple || giftOn ? cleanValues({ ...(couple ? answers : {}), ...(giftOn ? { gift_box: "1", box_text: boxText } : {}) }) : undefined;
    const giftLine: ResolvedOption[] = giftOn ? [{ key: "gift_box", label_ar: giftBox!.name_ar, label_en: giftBox!.name_en, value: boxText.trim() || "بدون كتابة" }] : [];
    const shown = [...(couple ? resolveLocally(couple, variant.size_code, answers) : []), ...giftLine];
    add({
      variant_id: variant.id,
      quantity: qty,
      ...(options && Object.keys(options).length ? { options } : {}),
      snapshot: {
        name_ar: product.name_ar,
        name_en: product.name_en,
        image: images[0]?.url ?? null,
        size: variant.size_code,
        color_hex: color?.hex,
        color_name_ar: color?.name_ar,
        color_name_en: color?.name_en,
        unit_price: price + (giftOn ? giftBox!.price : 0),
        slug: product.slug,
        ...(shown.length ? { options: shown } : {}),
      },
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    if (creator) void rpcPublic("creators.noteCreatorCartAdd", product.id).catch(() => undefined);
    if (buyNow) router.push("/checkout");
    else toast.success(t.product.added, { label: t.app.viewCart, onPress: () => router.push("/cart") });
  };

  const share = () => void Share.share({ message: `${name} — ${SITE_URL}/${locale}/product/${product.slug}`, url: `${SITE_URL}/${locale}/product/${product.slug}` }).catch(() => undefined);

  const acc: [string, string, string | null][] = [
    ["description", t.product.description, loc(product as never, "description", locale) || null],
    ["material", t.product.material, loc(product as never, "material", locale) || null],
    ["printing", t.product.printing, loc(product as never, "printing", locale) || null],
    ["delivery", t.product.delivery, t.product.deliveryBody],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView testID="product" contentContainerStyle={{ paddingBottom: 130 + insets.bottom }}>
        <Gallery images={images} name={name} />
        <View style={{ padding: 16, gap: 18 }}>
          {creator ? (
            <Pressy onPress={() => router.push(`/creator/${creator.username}`)} style={[s.creator, { borderColor: c.line, backgroundColor: c.surface }]}>
              <Img src={creator.avatar_url} style={{ width: 36, height: 36, borderRadius: 18 }} />
              <View style={{ flex: 1 }}>
                <T v="caption" color="mute">{isAr ? "تصميم" : "Designed by"}</T>
                <T v="label" numberOfLines={1}>{[creator.display_name, ...partners.map((p) => p.display_name)].join(" × ")}</T>
              </View>
              <T v="caption" color="pine">{isAr ? "💚 تدعمه بكل قطعة" : "💚 every piece supports them"}</T>
            </Pressy>
          ) : null}
          <View style={{ gap: 6 }}>
            {product.category ? <T v="caption" color="mute">{loc(product.category as never, "name", locale)}</T> : null}
            <T v="display" testID="product-name">{name}</T>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Price value={price} compare={product.compare_at_price} big />
              {avg ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Star size={15} color={c.amber} fill={c.amber} />
                  <T v="small">{avg.toFixed(1)} ({reviews.length})</T>
                </View>
              ) : null}
            </View>
          </View>

          {!!product.garment_options?.length && (
            <View style={{ gap: 8 }}>
              <T v="label">{isAr ? "نفس التصميم على" : "Same design on"}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {product.garment_options.map((g) => <Chip key={g.slug} label={loc(g.type as never, "name", locale)} active={g.slug === product.slug} onPress={() => g.slug !== product.slug && router.replace(`/product/${g.slug}`)} />)}
              </View>
            </View>
          )}

          {colors.length ? (
            <View style={{ gap: 10 }}>
              <T v="label">{t.common.color}: <T v="label" color="mute">{color ? loc(color as never, "name", locale) : ""}</T></T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                {colors.map((col) => (
                  <Pressy key={col.id} testID={`color-${col.code}`} accessibilityLabel={loc(col as never, "name", locale)} accessibilityState={{ selected: col.id === colorId }} onPress={() => { setColorId(col.id); void Haptics.selectionAsync().catch(() => undefined); }} style={[s.swatchRing, { borderColor: col.id === colorId ? c.ink : "transparent" }]}>
                    <View style={[s.swatch, { backgroundColor: col.hex, borderColor: c.stone }]} />
                  </Pressy>
                ))}
              </View>
            </View>
          ) : null}

          {!designOnly ? (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <T v="label">{couple?.second_size ? (isAr ? "قياس الهودي الأول" : "First hoodie size") : t.product.selectSize}</T>
                <Pressy onPress={() => setGuide(true)} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 }}>
                  <Ruler size={16} color={c.pine} />
                  <T v="small" color="pine" style={{ fontFamily: "ReadexPro_600SemiBold" }}>{t.product.sizeGuide}</T>
                </Pressy>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {sizes.map((sz) => {
                  const v = variantsForColor.find((x) => x.size_code === sz);
                  const out = !v || (v.inventory?.quantity ?? 0) <= 0;
                  return <Chip key={sz} testID={`size-${sz}`} label={sz} active={size === sz} disabled={out} onPress={() => { setSize(sz); void Haptics.selectionAsync().catch(() => undefined); }} />;
                })}
              </View>
              {variant ? (
                <T v="small" color={stock <= 0 ? "danger" : stock <= threshold ? "amberDeep" : "success"}>
                  {stock <= 0 ? t.product.outOfStock : stock <= threshold ? fmt(t.product.lowStock, { n: stock }) : t.product.inStock}
                </T>
              ) : null}
            </View>
          ) : (
            <View style={[s.note, { backgroundColor: c.pineSoft }]}>
              <T v="small">{t.product.designOnlyNote}</T>
            </View>
          )}

          {couple && !designOnly ? <CoupleFields cfg={couple} sizes={sizes} values={answers} onChange={setAnswers} showErrors={showErrors} /> : null}
          {giftBox && !designOnly ? <GiftBox option={giftBox} on={gift} onToggle={() => setGift((g) => !g)} text={boxText} setText={setBoxText} /> : null}

          {!designOnly ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <T v="label">{t.common.quantity}</T>
              <View style={[s.stepper, { borderColor: c.line, backgroundColor: c.surface }]}>
                <IconButton icon={Minus} label="-" tone="clear" size={40} onPress={() => setQty((n) => Math.max(1, n - 1))} />
                <T v="h3" style={{ minWidth: 28 }} center testID="qty">{String(qty)}</T>
                <IconButton icon={Plus} label="+" tone="clear" size={40} onPress={() => setQty((n) => Math.min(Math.max(1, stock || 99), 99, n + 1))} />
              </View>
            </View>
          ) : null}

          <View style={{ gap: 10 }}>
            {(product.is_customizable || designOnly) ? (
              <Button kind={designOnly ? "primary" : "soft"} icon={Paintbrush} title={t.product.customizeThis} onPress={() => router.push({ pathname: "/design", params: { garment, ...(color ? { color: color.code } : {}) } })} />
            ) : null}
            <Pressy onPress={() => router.push({ pathname: "/group", params: { product: product.slug } })} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 8 }}>
              <Users size={16} color={c.pine} />
              <T v="small" color="pine" style={{ fontFamily: "ReadexPro_600SemiBold" }}>{isAr ? "اطلبها لمجموعة (طلب جماعي بالرابط)" : "Order for a group (shared link)"}</T>
            </Pressy>
          </View>

          <View style={{ borderTopWidth: 1, borderColor: c.line }}>
            {acc.filter(([, , body]) => body).map(([key, title, body]) => (
              <View key={key} style={{ borderBottomWidth: 1, borderColor: c.line }}>
                <Pressy scale={1} onPress={() => setOpen((o) => (o === key ? null : key))} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 16 }} accessibilityState={{ expanded: open === key }}>
                  <T v="h3" style={{ flex: 1 }}>{title}</T>
                  <View style={{ transform: [{ rotate: open === key ? "180deg" : "0deg" }] }}><ChevronDown size={20} color={c.ink} /></View>
                </Pressy>
                {open === key ? <T v="body" color="mute" style={{ paddingBottom: 16 }}>{body}</T> : null}
              </View>
            ))}
          </View>

          <View style={{ gap: 12 }} testID="product-reviews">
            <T v="title">{t.product.reviews}{avg ? ` (${avg.toFixed(1)} / 5)` : ""}</T>
            {reviews.length === 0 ? <T v="small" color="mute">{t.product.noReviews}</T> : reviews.filter((r) => visible("review", r.id, authorKey("review", r.author_name ?? r.name))).slice(0, 6).map((r) => (
              <View key={r.id} style={[s.review, { borderColor: c.line }]}>
                <View style={{ flexDirection: "row", gap: 2 }}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={13} color={c.amber} fill={n <= r.rating ? c.amber : "transparent"} />)}</View>
                {r.title ? <T v="label">{r.title}</T> : null}
                {r.body ? <T v="small">{r.body}</T> : null}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <T v="caption" color="mute" style={{ flex: 1 }}>{(r.author_name ?? r.name ?? "") + " · " + formatDate(r.created_at, locale)}</T>
                  <ReportMenu kind="review" id={r.id} author={authorKey("review", r.author_name ?? r.name)} authorName={r.author_name ?? r.name} />
                </View>
              </View>
            ))}
            <Button kind="outline" size="sm" title={t.product.writeReview} onPress={() => router.push({ pathname: "/reviews/new", params: { product: product.slug } })} style={{ alignSelf: "flex-start" }} />
          </View>
        </View>

        {related.length ? (
          <View style={{ gap: 14 }}>
            <T v="title" style={{ paddingHorizontal: 16 }}>{t.product.related}</T>
            <FlatList horizontal data={related} keyExtractor={(p) => p.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }} renderItem={({ item }) => <ProductCard p={item} width={160} />} />
          </View>
        ) : null}
      </ScrollView>

      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Header transparent right={<>
          <IconButton icon={Share2} label={t.app.share} tone="glass" onPress={share} />
          <IconButton testID="fav" icon={Heart} label={fav ? t.product.unfavorite : t.product.favorite} tone="glass" color={fav ? "#E0533D" : undefined} onPress={async () => { const on = await toggleFav(product.id); toast.success(on ? t.common.favAdded : t.common.favRemoved); }} />
        </>} />
      </View>

      {!designOnly ? (
        <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 12), backgroundColor: c.bg, borderColor: c.line }]}>
          <Button testID="buy-now" kind="outline" title={t.product.buyNow} onPress={() => addToBag(true)} style={{ flex: 1 }} />
          <Button testID="add-to-cart" kind="dark" title={t.product.addToCart} onPress={() => addToBag(false)} style={{ flex: 1.4 }} haptic />
        </View>
      ) : null}
      <SizeGuide open={guide} onClose={() => setGuide(false)} garment={garment} />
    </View>
  );
}

const s = StyleSheet.create({
  creator: { flexDirection: "row", alignItems: "center", gap: 10, padding: 8, paddingEnd: 14, borderRadius: 999, borderWidth: 1 },
  swatchRing: { padding: 3, borderRadius: 24, borderWidth: 2 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 1 },
  note: { borderRadius: radius.md, padding: 14 },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 999, paddingHorizontal: 4 },
  review: { borderWidth: 1, borderRadius: radius.md, padding: 14, gap: 6 },
  bar: { position: "absolute", start: 0, end: 0, bottom: 0, flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
