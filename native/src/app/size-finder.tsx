import { useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";
import { ArrowLeft, Baby, Minus, Plus, Ruler, Shirt, Sparkles } from "lucide-react-native";
import { findSize, LIMITS, SIZE_CHARTS, type Fit, type FinderProduct } from "@site/size-chart";
import { useI18n } from "@/lib/i18n";
import { fonts, radius, useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";

const PRODUCTS: { key: FinderProduct; ar: string; en: string; shop: string }[] = [
  { key: "hoodie", ar: "هودي", en: "Hoodie", shop: "hoodies" },
  { key: "sweatshirt", ar: "سويتر", en: "Sweatshirt", shop: "hoodies" },
  { key: "tshirt", ar: "تيشيرت", en: "T-shirt", shop: "t-shirts" },
  { key: "kids", ar: "أطفال", en: "Kids", shop: "" },
];
const FITS: { key: Fit; ar: string; en: string; hint_ar: string; hint_en: string }[] = [
  { key: "slim", ar: "ضيق", en: "Slim", hint_ar: "لابس على الجسم", hint_en: "Close to the body" },
  { key: "regular", ar: "طبيعي", en: "Regular", hint_ar: "مريح ومظبوط", hint_en: "True to size" },
  { key: "wide", ar: "واسع", en: "Loose", hint_ar: "أوفرسايز ومرتاح", hint_en: "Oversized" },
];

/** A big number with − / + (hold to repeat) — easier than typing on a phone. */
function Stepper({ label, value, onChange, min, max, start, unit, testID }: { label: string; value: string; onChange: (v: string) => void; min: number; max: number; start: number; unit: string; testID: string }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const cur = useRef(value);
  cur.current = value;
  const step = (d: number) => {
    const n = cur.current === "" ? start : Number(cur.current) + d;
    const v = String(Math.min(max, Math.max(min, n)));
    cur.current = v;
    onChange(v);
    void Haptics.selectionAsync().catch(() => undefined);
  };
  const hold = (d: number) => { timer.current = setInterval(() => step(d), 90); };
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  const bad = value !== "" && (Number(value) < min || Number(value) > max);
  return (
    <View style={[s.stepper, { backgroundColor: c.surface, borderColor: bad ? c.danger : c.line }]}>
      <T v="label" color="mute" center>{label}</T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, direction: "ltr" }}>
        <Pressy accessibilityLabel={isAr ? "أقل" : "Less"} onPress={() => step(-1)} onLongPress={() => hold(-1)} onPressOut={stop} style={[s.round, { borderColor: c.line }]}><Minus size={20} color={c.ink} /></Pressy>
        <TextInput testID={testID} value={value} onChangeText={(v) => onChange(v.replace(/[^\d]/g, "").slice(0, 3))} placeholder={String(start)} placeholderTextColor={c.stone} keyboardType="number-pad"
          style={{ flex: 1, textAlign: "center", fontFamily: fonts.displayBold, fontSize: 34, color: c.ink, paddingVertical: 4, outlineWidth: 0 } as never} accessibilityLabel={label} />
        <Pressy accessibilityLabel={isAr ? "أكثر" : "More"} onPress={() => step(1)} onLongPress={() => hold(1)} onPressOut={stop} style={[s.round, { borderColor: c.line }]}><Plus size={20} color={c.ink} /></Pressy>
      </View>
      <T v="caption" color={bad ? "danger" : "mute"} center>{bad ? (isAr ? `بين ${min} و ${max}` : `Between ${min} and ${max}`) : unit}</T>
    </View>
  );
}

/** Size finder (thetpac.com/size-finder): height + weight + garment + fit → TPAC's own size chart. */
export default function SizeFinder() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr } = useI18n();
  const params = useLocalSearchParams<{ product?: string }>();
  const L = (a: string, e: string) => (isAr ? a : e);
  const [product, setProduct] = useState<FinderProduct>(PRODUCTS.some((p) => p.key === params.product) ? (params.product as FinderProduct) : "hoodie");
  const kids = product === "kids";
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [fit, setFit] = useState<Fit>("regular");
  const lim = kids ? LIMITS.kids : LIMITS.adult;
  const h = Number(height);
  const w = Number(weight);
  const valid = height !== "" && weight !== "" && h >= lim.h[0] && h <= lim.h[1] && w >= lim.w[0] && w <= lim.w[1];
  const advice = useMemo(() => (valid ? findSize(product, h, w, fit) : null), [valid, product, h, w, fit]);
  const chart = SIZE_CHARTS[product];
  const label = (sz: string) => (kids ? L(`${sz} سنوات`, `${sz} yrs`) : sz);
  const p = PRODUCTS.find((x) => x.key === product)!;
  const f = FITS.find((x) => x.key === fit)!;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={L("اعرف قياسك", "Find your size")} />
      <ScrollView testID="size-finder" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 40 }}>
        <T color="mute">{L("اكتب طولك ووزنك، واختار القطعة وشلون تحبها — ضيقة، طبيعية، أو واسعة — ونگلك قياسك حسب جدول قياسات TPAC.", "Enter your height and weight, choose the garment and how you like it to fit — and we'll match you to TPAC's size chart.")}</T>
        <T v="label">{L("شنو تريد تلبس؟", "What are you sizing?")}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }} accessibilityRole="radiogroup">
          {PRODUCTS.map((x) => {
            const on = product === x.key;
            const I = x.key === "kids" ? Baby : Shirt;
            return (
              <Pressy key={x.key} testID={`sf-${x.key}`} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => { setProduct(x.key); setHeight(""); setWeight(""); }} style={[s.opt, { backgroundColor: on ? c.ink : c.surface, borderColor: on ? c.ink : c.line }]}>
                <I size={18} color={on ? c.bg : c.ink} />
                <T v="label" style={{ color: on ? c.bg : c.ink }}>{isAr ? x.ar : x.en}</T>
              </Pressy>
            );
          })}
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Stepper testID="sf-height" label={L("الطول", "Height")} unit={L("سم", "cm")} value={height} onChange={setHeight} min={lim.h[0]} max={lim.h[1]} start={kids ? 120 : 170} />
          <Stepper testID="sf-weight" label={L("الوزن", "Weight")} unit={L("كغ", "kg")} value={weight} onChange={setWeight} min={lim.w[0]} max={lim.w[1]} start={kids ? 25 : 70} />
        </View>
        <T v="label">{L("شلون تحبه يكون؟", "How do you like it to fit?")}</T>
        <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
          {FITS.map((x) => {
            const on = fit === x.key;
            return (
              <Pressy key={x.key} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => { setFit(x.key); void Haptics.selectionAsync().catch(() => undefined); }} style={[s.fit, { backgroundColor: on ? c.pine : c.surface, borderColor: on ? c.pine : c.line }]}>
                <T v="label" center style={{ color: on ? c.onPine : c.ink }}>{isAr ? x.ar : x.en}</T>
                <T v="caption" center style={{ color: on ? c.onPine : c.mute, opacity: on ? 0.85 : 1 }}>{isAr ? x.hint_ar : x.hint_en}</T>
              </Pressy>
            );
          })}
        </View>

        {advice ? (
          <Animated.View key={`${advice.size}-${product}-${fit}`} entering={ZoomIn.springify().damping(16)} style={[s.result, { backgroundColor: c.bone }]} accessibilityLiveRegion="polite">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><Sparkles size={16} color={c.pine} /><T v="label" color="pine">{L("قياسك المقترح من TPAC", "Your TPAC size")}</T></View>
            <T testID="size-result" style={{ fontFamily: fonts.displayBold, fontSize: 64, lineHeight: 80, color: c.ink }}>{label(advice.size)}</T>
            <T v="small" color="mute">{isAr ? `${p.ar} · ${f.ar}` : `${p.en} · ${f.en}`}</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {([[L("الطول", "Length"), advice.row.length], [L("العرض", "Width"), advice.row.width], [L("الردن", "Sleeve"), kids && advice.row.sleeveLong ? `${advice.row.sleeve}/${advice.row.sleeveLong}` : advice.row.sleeve]] as const).map(([k, v]) => (
                <View key={k} style={[s.dim, { backgroundColor: c.surface }]}><T v="caption" color="mute" center>{k}</T><T v="h3" center style={{ writingDirection: "ltr" }}>{v} <T v="caption">cm</T></T></View>
              ))}
            </View>
            {advice.tooBig ? <T v="small" color="danger">{L("حسب جدولنا هذا أكبر قياس عدنا — راسلنا بالواتساب حتى نتأكد وياك.", "This is our largest size — message us on WhatsApp so we can check together.")}</T> : null}
            {advice.forLength ? <T v="small" color="mute">• {L("اخترنالك قياس أكبر بواحد حتى يجيك الطول مضبوط.", "We went one size up so the length suits your height.")}</T> : null}
            {advice.bigger && fit !== "wide" ? <T v="small" color="mute">• {L(`تحبه أوسع؟ خذ ${label(advice.bigger)}.`, `Want it looser? Take ${label(advice.bigger)}.`)}</T> : null}
            {advice.smaller && fit !== "slim" ? <T v="small" color="mute">• {L(`تحبه أضيق؟ خذ ${label(advice.smaller)}.`, `Want it closer? Take ${label(advice.smaller)}.`)}</T> : null}
            {kids ? <T v="small" color="mute">• {L("الردن: قصير للتيشيرت / طويل للهودي.", "Sleeve: short for the t-shirt / long for the hoodie.")}</T> : null}
            {p.shop ? <Button kind="outline" title={L("تسوّق بهذا القياس", "Shop in this size")} icon={ArrowLeft} onPress={() => router.push({ pathname: "/shop", params: { category: p.shop } })} /> : null}
          </Animated.View>
        ) : (
          <Animated.View entering={FadeIn} style={[s.hint, { borderColor: c.line }]}>
            <Ruler size={30} color={c.pine} />
            <T v="small" color="mute" center>{L("اكتب طولك ووزنك واختار شلون تحبه، ونگلك قياسك.", "Enter your height and weight, pick your fit, and we'll tell you your size.")}</T>
          </Animated.View>
        )}

        <T v="h3">{L("جدول القياسات", "Size chart")} — {isAr ? p.ar : p.en}</T>
        <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, overflow: "hidden" }}>
          <View style={[s.row, { backgroundColor: c.bone }]}>
            {[kids ? L("العمر", "Age") : L("القياس", "Size"), L("الطول", "Length"), L("العرض", "Width"), L("الردن", "Sleeve")].map((x) => <T key={x} v="label" style={s.cell}>{x}</T>)}
          </View>
          {chart.map((r) => {
            const on = advice?.size === r.size;
            return (
              <View key={r.size} style={[s.row, { borderTopWidth: 1, borderTopColor: c.line, backgroundColor: on ? c.amberSoft : "transparent" }]}>
                <T v="label" style={s.cell}>{label(r.size)}</T>
                <T v={on ? "label" : "small"} style={s.cell}>{r.length}</T>
                <T v={on ? "label" : "small"} style={s.cell}>{r.width}</T>
                <T v={on ? "label" : "small"} style={[s.cell, { writingDirection: "ltr" }]}>{r.sleeveLong ? `${r.sleeve}/${r.sleeveLong}` : r.sleeve}</T>
              </View>
            );
          })}
        </View>
        <T v="caption" color="mute">{L("القياسات بالسنتيمتر وبشكل مسطّح (العرض = من إبط لإبط). الاقتراح تقريبي حسب جسم الإنسان المتوسط.", "Measurements in cm, laid flat (width = armpit to armpit). The suggestion is an estimate for an average build.")}</T>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  opt: { flexGrow: 1, flexBasis: "45%", height: 54, borderRadius: radius.lg, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  stepper: { flex: 1, borderWidth: 1, borderRadius: radius.lg, padding: 10, gap: 4 },
  round: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  fit: { flex: 1, borderWidth: 1, borderRadius: radius.lg, paddingVertical: 12, paddingHorizontal: 6, gap: 2 },
  result: { borderRadius: radius.xl, padding: 20, gap: 10 },
  dim: { flex: 1, borderRadius: radius.md, padding: 10, gap: 2 },
  hint: { borderWidth: 1, borderStyle: "dashed", borderRadius: radius.xl, padding: 28, alignItems: "center", gap: 10 },
  row: { flexDirection: "row", paddingHorizontal: 8 },
  cell: { flex: 1, paddingVertical: 10, paddingHorizontal: 4 },
});
