import { useMemo } from "react";
import { TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Check, Gift, Minus, Plus, ShoppingBag } from "lucide-react-native";
import { discountedUnit, nextTier, placementCharges, tierPercent } from "@site/design-pricing";
import { useI18n } from "@/lib/i18n";
import { formatIQD } from "@/lib/format";
import { radius, useTheme } from "@/lib/theme";
import type { Garment, Location, Option, Settings } from "@/lib/studio/model";
import { Sheet } from "@/components/ui/sheet";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Button } from "@/components/ui/button";

const GROUP_TITLE: Record<string, [string, string]> = { method: ["طريقة الطباعة", "Print method"], finish: ["اللمسة النهائية", "Finish"], fabric: ["الخامة", "Fabric"], package: ["التغليف", "Packaging"], addon: ["إضافات", "Extras"] };
type Choice = { method?: string; finish?: string; fabric?: string; package?: string; addons: string[] };

/** The price of one piece, from the same rules as the website (the server recomputes it anyway). */
export function usePrice(garment: Garment | undefined, locations: Location[], used: string[], options: Option[], choice: Choice, tiers: { min_qty: number; discount_percent: number }[], qty: number) {
  return useMemo(() => {
    const locPrice = (code: string) => locations.find((l) => l.code === code)?.price ?? 0;
    const charges = placementCharges(used, locPrice);
    const placements = [...charges.values()].reduce((a, b) => a + b, 0);
    const picked = options.filter((o) => (o.group_code === "addon" ? choice.addons.includes(o.code) : choice[o.group_code as "method"] === o.code));
    const opts = picked.reduce((n, o) => n + o.price, 0);
    const unit = (garment?.base_price ?? 0) + placements + opts;
    const pct = tierPercent(tiers, qty);
    return { unit, unitAfter: discountedUnit(unit, pct), pct, charges, placements, opts, picked, next: nextTier(tiers, qty) };
  }, [garment, locations, used, options, choice, tiers, qty]);
}

export function OrderSheet({ open, onClose, garment, sizes, setSizes, options, choice, setChoice, locations, used, tiers, settings, name, setName, notes, setNotes, boxText, setBoxText, busy, onAdd, pieceLabel }: {
  open: boolean; onClose: () => void; garment: Garment; sizes: Record<string, number>; setSizes: (s: Record<string, number>) => void;
  options: Option[]; choice: Choice; setChoice: (c: Choice) => void; locations: Location[]; used: string[]; tiers: { min_qty: number; discount_percent: number }[]; settings: Settings;
  name: string; setName: (v: string) => void; notes: string; setNotes: (v: string) => void; boxText: string; setBoxText: (v: string) => void;
  busy: boolean; onAdd: () => void; pieceLabel?: string;
}) {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const qty = Object.values(sizes).reduce((a, b) => a + b, 0);
  const p = usePrice(garment, locations, used, options, choice, tiers, qty);
  const gift = useMemo(() => { const paid = options.filter((o) => o.group_code === "package" && o.price > 0); return paid.find((o) => o.code === "gift") ?? paid[0] ?? null; }, [options]);
  const giftOn = !!gift && choice.package === gift.code;
  const listed = options.filter((o) => o.id !== gift?.id);
  const groups = (["method", "finish", "fabric", "package", "addon"] as const).filter((g) => listed.some((o) => o.group_code === g));
  const nm = (o: { name_ar: string; name_en: string }) => (isAr ? o.name_ar : o.name_en);
  const bump = (size: string, d: number) => {
    const n = Math.max(0, Math.min(99, (sizes[size] ?? 0) + d));
    const next = { ...sizes, [size]: n };
    if (!n) delete next[size];
    setSizes(next);
    void Haptics.selectionAsync().catch(() => undefined);
  };
  const input = { borderWidth: 1, borderColor: c.line, borderRadius: radius.md, padding: 12, fontSize: 16, color: c.ink, backgroundColor: c.surface, outlineWidth: 0, textAlign: isAr ? "right" : "left" } as const;
  return (
    <Sheet open={open} onClose={onClose} title={pieceLabel ?? tr("قطعتك، بطريقتك", "Your piece, your way")}
      footer={
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
            <View>
              <T v="caption" color="mute">{tr("السعر مع الطباعة", "Price with printing")}{qty > 1 ? ` · ${qty} ${tr("قطع", "pcs")}` : ""}</T>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                <T v="title" testID="order-total">{formatIQD(p.unitAfter * Math.max(1, qty), locale)}</T>
                {p.pct ? <T v="small" color="mute" style={{ textDecorationLine: "line-through" }}>{formatIQD(p.unit * Math.max(1, qty), locale)}</T> : null}
              </View>
            </View>
            {p.pct ? <View style={{ backgroundColor: c.pineSoft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}><T v="caption" color="pine">-{p.pct}%</T></View> : null}
          </View>
          <Button testID="order-add" size="lg" icon={ShoppingBag} loading={busy} disabled={qty < 1} title={tr("أضف التصميم إلى السلة", "Add the design to the bag")} onPress={onAdd} />
        </View>
      }>
      <T v="label">{tr("القياس والكمية", "Sizes & quantity")}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {garment.sizes.map((sz) => {
          const n = sizes[sz] ?? 0;
          return (
            <View key={sz} style={{ width: "31.5%", borderRadius: radius.md, borderWidth: n ? 2 : 1, borderColor: n ? c.ink : c.line, backgroundColor: c.surface, padding: 8, gap: 6, alignItems: "center" }}>
              <T v="label" style={{ writingDirection: "ltr" }}>{sz}</T>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Pressy testID={`size-minus-${sz}`} accessibilityLabel={`${sz} −`} disabled={!n} onPress={() => bump(sz, -1)} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.bone, alignItems: "center", justifyContent: "center", opacity: n ? 1 : 0.4 }}><Minus size={15} color={c.ink} /></Pressy>
                <T v="label" style={{ minWidth: 18, textAlign: "center" }}>{n}</T>
                <Pressy testID={`size-plus-${sz}`} accessibilityLabel={`${sz} +`} onPress={() => bump(sz, 1)} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.ink, alignItems: "center", justifyContent: "center" }}><Plus size={15} color={c.bg} /></Pressy>
              </View>
            </View>
          );
        })}
      </View>
      {p.next ? <T v="caption" color="pine">{tr(`أضف ${p.next.min_qty - qty} قطع بعد وتاخذ خصم ${p.next.discount_percent}%`, `Add ${p.next.min_qty - qty} more to save ${p.next.discount_percent}%`)}</T> : null}

      <T v="label">{tr("أماكن الطباعة", "Print placements")}</T>
      {used.length ? used.map((l) => {
        const loc = locations.find((x) => x.code === l);
        const ch = p.charges.get(l) ?? 0;
        return (
          <View key={l} style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <T v="small">{loc ? nm(loc) : l}</T>
            <T v="small" color={ch ? "ink" : "pine"}>{ch ? `+${formatIQD(ch, locale)}` : tr("مشمول بالسعر", "Included")}</T>
          </View>
        );
      }) : <T v="small" color="mute">{tr("بعد ما تضيف تصميم. ارفع صورة أو اكتب كلمة حتى تبدأ.", "Once you add a design. Upload an image or write a word to start.")}</T>}

      {groups.map((g) => (
        <View key={g} style={{ gap: 8 }}>
          <T v="label">{isAr ? GROUP_TITLE[g]![0] : GROUP_TITLE[g]![1]}</T>
          {listed.filter((o) => o.group_code === g).map((o) => {
            const on = g === "addon" ? choice.addons.includes(o.code) : choice[g] === o.code;
            return (
              <Pressy key={o.id} testID={`opt-${o.code}`} accessibilityRole={g === "addon" ? "checkbox" : "radio"} accessibilityState={{ checked: on }}
                onPress={() => { void Haptics.selectionAsync().catch(() => undefined); setChoice(g === "addon" ? { ...choice, addons: on ? choice.addons.filter((x) => x !== o.code) : [...choice.addons, o.code] } : g === "package" && on ? { ...choice, package: undefined } : { ...choice, [g]: o.code }); }}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.md, borderWidth: on ? 2 : 1, borderColor: on ? c.ink : c.line, backgroundColor: c.surface }}>
                <View style={{ width: 22, height: 22, borderRadius: g === "addon" ? 6 : 11, borderWidth: 2, borderColor: on ? c.ink : c.stone, backgroundColor: on ? c.ink : "transparent", alignItems: "center", justifyContent: "center" }}>{on ? <Check size={13} color={c.bg} strokeWidth={3} /> : null}</View>
                <View style={{ flex: 1 }}>
                  <T v="label">{nm(o)}</T>
                  {(isAr ? o.description_ar : o.description_en) ? <T v="caption" color="mute">{isAr ? o.description_ar : o.description_en}</T> : null}
                </View>
                <T v="small" color={o.price ? "ink" : "mute"}>{o.price ? `+${formatIQD(o.price, locale)}` : tr("مجاني", "Free")}</T>
              </Pressy>
            );
          })}
        </View>
      ))}

      {gift ? (
        <View style={{ borderRadius: radius.lg, borderWidth: giftOn ? 2 : 1, borderColor: giftOn ? c.pine : c.line, backgroundColor: giftOn ? c.pineSoft : c.surface, overflow: "hidden" }}>
          <Pressy testID="gift-toggle" accessibilityRole="switch" accessibilityState={{ checked: giftOn }} onPress={() => setChoice({ ...choice, package: giftOn ? undefined : gift.code })} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: giftOn ? c.pine : c.amberSoft, alignItems: "center", justifyContent: "center" }}><Gift size={20} color={giftOn ? c.onPine : c.amberDeep} /></View>
            <View style={{ flex: 1 }}>
              <T v="label">{nm(gift)} <T v="small" color="mute">+{formatIQD(gift.price, locale)}</T></T>
              <T v="caption" color="mute">{tr("علبة كرافت أنيقة، ونكتب على غطاها الكلمة اللي تريدها.", "An elegant kraft box with your words on the lid.")}</T>
            </View>
          </Pressy>
          {giftOn ? (
            <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 6 }}>
              <T v="caption">{tr("الكلام على الغطاء (اختياري)", "Words on the lid (optional)")}</T>
              <TextInput testID="gift-text" value={boxText} onChangeText={(v) => setBoxText(v.slice(0, 40))} placeholder={tr("مثلاً: لأحلى أخت", "e.g. For the best sister")} placeholderTextColor={c.mute} style={input as object} />
            </View>
          ) : null}
        </View>
      ) : null}

      <T v="label">{tr("اسم التصميم (اختياري)", "Design name (optional)")}</T>
      <TextInput value={name} onChangeText={(v) => setName(v.slice(0, 60))} placeholder={tr("اسم التصميم", "Design name")} placeholderTextColor={c.mute} style={input as object} />
      <T v="label">{tr("ملاحظة للمطبعة (اختياري)", "Note for the print shop (optional)")}</T>
      <TextInput value={notes} onChangeText={(v) => setNotes(v.slice(0, 1000))} multiline placeholder={tr("أي تفصيل تريدنا ننتبهله", "Anything we should pay attention to")} placeholderTextColor={c.mute} style={[input, { minHeight: 80, textAlignVertical: "top" }] as object} />

      <View style={{ backgroundColor: c.bone, borderRadius: radius.md, padding: 12, gap: 4 }}>
        <T v="small">{tr(`التجهيز ${settings.lead_days_min}–${settings.lead_days_max} أيام عمل، ثم الشحن. التوصيل يُحسب حسب المحافظة عند الطلب.`, `Ready in ${settings.lead_days_min}–${settings.lead_days_max} working days, then shipping. Delivery is priced by province at checkout.`)}</T>
        <T v="caption" color="mute">{isAr ? settings.notice_ar : settings.notice_en}</T>
      </View>
    </Sheet>
  );
}
