import { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import * as Haptics from "expo-haptics";
import { Banknote, CreditCard, MapPin, ShoppingBag } from "lucide-react-native";
import { GOVERNORATES } from "@site/iraq";
import { normalizeIraqiPhone, formatIraqiPhone } from "@site/phone";
import { rpc } from "@/lib/api";
import { useI18n, fmt } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { useCart, lineItem, lineKey } from "@/lib/cart";
import { useQuote } from "@/lib/use-quote";
import { useMeta } from "@/lib/queries";
import { useSession } from "@/lib/session";
import { getSupabase } from "@/lib/supabase";
import { formatIQD } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Pressy } from "@/components/ui/pressy";
import { CheckRow, RadioCard, Select } from "@/components/ui/choice";
import { CartLineRow } from "@/components/cart/line";
import { OrderSummary } from "@/components/cart/summary";
import { DiscountInput } from "@/components/cart/discount";
import { Steps } from "@/components/ui/steps";
import Animated, { FadeIn } from "react-native-reanimated";
import type { LucideIcon } from "lucide-react-native";

interface Address { id: string; label: string | null; full_name: string; phone: string; governorate: string; city: string; address_line: string; notes: string | null; is_default: boolean }
type Method = "standard" | "express" | "pickup";

/** Checkout: same fields, rules and server order function (place_order) as thetpac.com/checkout. */
export default function Checkout() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale, isAr } = useI18n();
  const me = useSession((s) => s.me);
  const signedIn = !!me;
  const clear = useCart((s) => s.clear);
  const discountCode = useCart((s) => s.discountCode);
  const meta = useMeta();
  const qc = useQueryClient();
  const addresses = useQuery({
    queryKey: ["addresses", me?.id],
    enabled: signedIn,
    queryFn: async () => {
      const sb = await getSupabase();
      const { data } = (await sb?.from("addresses").select("*").eq("user_id", me!.id).order("is_default", { ascending: false })) ?? { data: [] };
      return (data ?? []) as Address[];
    },
  });
  const [f, setF] = useState({
    customer_name: me?.profile?.full_name ?? "",
    phone: formatIraqiPhone(me?.profile?.phone ?? "") || "",
    email: me?.profile?.email ?? me?.email ?? "",
    governorate: "",
    city: "",
    address_line: "",
    delivery_notes: "",
    delivery_method: "standard" as Method,
    payment_method: "cod" as "cod" | "online",
    save_address: true,
    whatsapp_opt_in: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 0 details & address · 1 delivery & payment · 2 review (same order, same rules — just one thing at a time)
  const [step, setStep] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((s) => ({ ...s, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };
  const use = (a: Address) => setF((s) => ({ ...s, customer_name: a.full_name, phone: formatIraqiPhone(a.phone), governorate: a.governorate, city: a.city, address_line: a.address_line, delivery_notes: a.notes ?? "", save_address: false }));
  // the default address fills the form once
  const filled = useRef(false);
  useEffect(() => {
    const def = addresses.data?.find((a) => a.is_default) ?? addresses.data?.[0];
    if (def && !filled.current) {
      filled.current = true;
      use(def);
    }
  }, [addresses.data]);

  const { quote, loading, lines, hydrated } = useQuote({ governorate: f.governorate, delivery_method: f.delivery_method, phone: f.phone });
  const zones = meta.data?.zones ?? [];
  const zone = zones.find((z) => z.governorate === f.governorate);
  useEffect(() => {
    if (!zone) return;
    if (f.delivery_method === "express" && zone.express_fee === null) set("delivery_method", "standard");
    if (f.delivery_method === "pickup" && !zone.pickup_available) set("delivery_method", "standard");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zone?.governorate]);
  const govs = useMemo(() => GOVERNORATES.filter((g) => !zones.length || zones.some((z) => z.governorate === g.code)).map((g) => ({ value: g.code as string, label: g[locale] })), [zones, locale]);
  const online = !!meta.data?.checkout.online_payment_enabled;
  const qmap = new Map((quote?.lines ?? []).map((l) => [lineKey(l), l]));
  const blocking = quote?.lines.some((l) => l.error) || quote?.errors.some((e) => e.code === "min_order_total");

  if (hydrated && !lines.length) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header title={t.checkout.title} cart={false} /><Empty icon={ShoppingBag} title={t.cart.empty} action={t.common.shopNow} onAction={() => router.replace("/shop")} /></View>;

  const methods: { id: Method; label: string; fee: number | null; note: string; available: boolean }[] = [
    { id: "standard", label: t.checkout.standard, fee: zone?.standard_fee ?? null, note: zone ? fmt(t.checkout.days, { min: zone.estimated_days_min, max: zone.estimated_days_max }) : "", available: true },
    { id: "express", label: t.checkout.express, fee: zone?.express_fee ?? null, note: t.checkout.sameDay, available: !!zone && zone.express_fee !== null },
    { id: "pickup", label: t.checkout.pickup, fee: 0, note: isAr ? "بغداد" : "Baghdad", available: !!zone?.pickup_available },
  ];
  const msg = (k: string) => (errors[k] ? (t.validation as Record<string, string>)[errors[k]] ?? t.validation.required : null);

  const STEP_FIELDS = ["customer_name", "phone", "email", "governorate", "city", "address_line", "delivery_notes"];
  const checkDetails = () => {
    const errs: Record<string, string> = {};
    if (!f.customer_name.trim()) errs.customer_name = "required";
    if (!normalizeIraqiPhone(f.phone)) errs.phone = "phone";
    if (!f.governorate) errs.governorate = "required";
    if (!f.city.trim()) errs.city = "required";
    if (!f.address_line.trim()) errs.address_line = "required";
    setErrors(errs);
    if (Object.keys(errs).length) {
      setStep(0);
      scroll.current?.scrollTo({ y: 0, animated: true });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      return false;
    }
    return true;
  };
  const goTo = (n: number) => {
    setStep(n);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const next = () => {
    if (step === 0 && !checkDetails()) return;
    void Haptics.selectionAsync().catch(() => undefined);
    goTo(Math.min(step + 1, 2));
  };

  const submit = async () => {
    if (!checkDetails()) return;
    setFormError(null);
    setBusy(true);
    try {
      const res = await rpc<{ ok: boolean; order_number?: string; redirect_url?: string; error?: string; fields?: Record<string, string> }>("checkout.placeOrder", {
        items: lines.map(lineItem),
        customer_name: f.customer_name,
        phone: f.phone,
        email: f.email || undefined,
        governorate: f.governorate,
        city: f.city,
        address_line: f.address_line,
        delivery_notes: f.delivery_notes || undefined,
        delivery_method: f.delivery_method,
        payment_method: f.payment_method,
        discount_code: discountCode || undefined,
        save_address: signedIn && f.save_address,
        whatsapp_opt_in: f.whatsapp_opt_in,
        locale,
      });
      if (res.ok && res.order_number) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        // the new order, a newly saved address and the club's pending points show at once
        for (const k of ["addresses", "my-orders", "club"]) void qc.invalidateQueries({ queryKey: [k] });
        if (res.redirect_url) {
          // online payment in the secure in-app browser; the bag is kept until the payment is confirmed
          await WebBrowser.openBrowserAsync(res.redirect_url, { dismissButtonStyle: "done", presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }).catch(() => undefined);
        } else clear();
        router.replace({ pathname: "/checkout/success", params: { order: res.order_number } });
      } else {
        if (res.fields) {
          setErrors(res.fields);
          if (Object.keys(res.fields).some((k) => STEP_FIELDS.includes(k))) setStep(0);
        }
        setFormError(t.checkout.errors[res.error ?? "generic"] ?? t.checkout.errors.generic);
        scroll.current?.scrollTo({ y: 0, animated: true });
      }
    } catch {
      setFormError(t.app.errorBody);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.checkout.title} cart={false} />
      <Steps testID="checkout-steps" labels={[isAr ? "معلوماتك" : "Details", isAr ? "التوصيل والدفع" : "Delivery & pay", isAr ? "المراجعة" : "Review"]} current={step} onPick={goTo} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView ref={scroll} testID="checkout" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: 140 + insets.bottom }}>
          {formError ? <View style={[s.alert, { backgroundColor: c.dangerSoft }]}><T v="label" color="danger">{formError}</T></View> : null}
          {!signedIn ? (
            <Pressy onPress={() => router.push("/account/login")} style={[s.alert, { backgroundColor: c.pineSoft }]}>
              <T v="small">{t.checkout.guestNote} <T v="small" color="pine" style={{ fontFamily: "ReadexPro_600SemiBold" }}>{t.checkout.loginForFaster}</T></T>
            </Pressy>
          ) : null}

          {step === 0 ? (
            <Animated.View entering={FadeIn.duration(220)} style={{ gap: 22 }}>
            <View style={{ gap: 12 }}>
              <T v="title">{t.checkout.contact}</T>
              <Input testID="customer_name" label={t.checkout.fullName} value={f.customer_name} onChangeText={(v) => set("customer_name", v)} autoComplete="name" textContentType="name" error={msg("customer_name")} maxLength={120} />
              <Input testID="phone" label={t.checkout.phone} value={f.phone} onChangeText={(v) => set("phone", v)} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="07xx xxx xxxx" ltr error={msg("phone")} />
              <Input label={`${t.checkout.email} (${t.common.optional})`} value={f.email} onChangeText={(v) => set("email", v)} keyboardType="email-address" autoCapitalize="none" autoComplete="email" ltr error={msg("email")} />
            </View>

            <View style={{ gap: 12 }}>
              <T v="title">{t.checkout.delivery}</T>
              {addresses.data?.length ? (
                <View style={{ gap: 8 }}>
                  <T v="label" color="mute">{t.checkout.savedAddresses}</T>
                  {addresses.data.map((a) => (
                    <Pressy key={a.id} onPress={() => use(a)} style={[s.addr, { borderColor: f.address_line === a.address_line && f.city === a.city ? c.ink : c.line, backgroundColor: c.surface }]}>
                      <MapPin size={18} color={c.pine} />
                      <View style={{ flex: 1 }}>
                        <T v="label">{a.label || a.full_name}</T>
                        <T v="small" color="mute" numberOfLines={2}>{[GOVERNORATES.find((g) => g.code === a.governorate)?.[locale], a.city, a.address_line].filter(Boolean).join("، ")}</T>
                      </View>
                    </Pressy>
                  ))}
                </View>
              ) : null}
              <Select testID="governorate" label={t.checkout.governorate} placeholder={t.checkout.selectGovernorate} value={f.governorate} options={govs} onChange={(v) => set("governorate", v)} error={msg("governorate")} />
              <Input testID="city" label={t.checkout.city} value={f.city} onChangeText={(v) => set("city", v)} error={msg("city")} maxLength={120} />
              <Input testID="address_line" label={t.checkout.address} value={f.address_line} onChangeText={(v) => set("address_line", v)} placeholder={t.checkout.addressHint} multiline error={msg("address_line")} maxLength={500} />
              <Input label={`${t.checkout.instructions} (${t.common.optional})`} value={f.delivery_notes} onChangeText={(v) => set("delivery_notes", v)} placeholder={t.checkout.instructionsHint} maxLength={500} />
              <CheckRow testID="whatsapp-opt-in" on={f.whatsapp_opt_in} onToggle={() => set("whatsapp_opt_in", !f.whatsapp_opt_in)} title={isAr ? "أرسلولي تحديثات الطلب على الواتساب" : "Send me order updates on WhatsApp"} body={isAr ? "تأكيد الطلب، التجهيز، الشحن والتسليم — على نفس رقم الهاتف. تگدر توقفها بأي وقت بمراسلتنا." : "Confirmation, preparation, shipping and delivery — to this phone number. Message us any time to stop them."} />
              {signedIn ? <CheckRow on={f.save_address} onToggle={() => set("save_address", !f.save_address)} title={t.checkout.saveAddress} /> : null}
            </View>
            </Animated.View>
          ) : step === 1 ? (
            <Animated.View entering={FadeIn.duration(220)} style={{ gap: 22 }}>
            <View style={{ gap: 10 }}>
              <T v="title">{t.checkout.deliveryMethod}</T>
              {methods.map((m) => (
                <RadioCard key={m.id} testID={`method-${m.id}`} active={f.delivery_method === m.id} disabled={!m.available} onPress={() => set("delivery_method", m.id)} title={m.label} note={m.available ? m.note : t.checkout.notAvailable} right={m.available && m.fee != null ? (m.fee === 0 ? t.common.free : formatIQD(m.fee, locale)) : undefined} />
              ))}
            </View>

            <View style={{ gap: 10 }}>
              <T v="title">{t.checkout.payment}</T>
              <RadioCard testID="pay-cod" icon={<Banknote size={20} color={c.pine} />} active={f.payment_method === "cod"} onPress={() => set("payment_method", "cod")} title={t.checkout.cod} note={t.checkout.codBody} />
              <RadioCard testID="pay-online" icon={<CreditCard size={20} color={c.pine} />} active={f.payment_method === "online"} disabled={!online} onPress={() => set("payment_method", "online")} title={t.checkout.online} note={online ? (isAr ? "زين كاش، آسيا حوالة، أو بطاقة — صفحة دفع آمنة" : "ZainCash, AsiaHawala or card — secure payment page") : t.checkout.onlineUnavailable} />
            </View>
            </Animated.View>
          ) : (
            <Animated.View entering={FadeIn.duration(220)} style={{ gap: 14 }}>
              <Recap icon={MapPin} title={t.checkout.delivery} onEdit={() => goTo(0)} lines={[f.customer_name, f.phone, [GOVERNORATES.find((g) => g.code === f.governorate)?.[locale], f.city, f.address_line].filter(Boolean).join("، ")]} />
              <Recap icon={f.payment_method === "online" ? CreditCard : Banknote} title={isAr ? "التوصيل والدفع" : "Delivery & payment"} onEdit={() => goTo(1)} lines={[methods.find((m) => m.id === f.delivery_method)?.label ?? "", f.payment_method === "online" ? t.checkout.online : t.checkout.cod]} />
            <View style={[s.box, { backgroundColor: c.bone }]}>
              <T v="title">{t.checkout.review}</T>
              {lines.map((l) => <CartLineRow key={lineKey(l)} line={l} quoted={qmap.get(lineKey(l))} compact />)}
              <DiscountInput quote={quote} />
              <OrderSummary quote={quote} showDelivery={!!f.governorate} loading={loading} />
              {quote?.delivery && !quote.delivery.available && f.governorate ? <T v="small" color="danger">{t.checkout.notAvailable}</T> : null}
              <T v="caption" color="mute">{t.checkout.terms}</T>
            </View>
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 12), backgroundColor: c.bg, borderColor: c.line }]}>
        <View style={{ flex: 1 }}>
          <T v="caption" color="mute">{t.cart.total}</T>
          <T v="title" testID="checkout-total">{quote ? formatIQD(f.governorate ? quote.total : quote.subtotal - quote.discount_total, locale) : "—"}</T>
        </View>
        {step < 2 ? (
          <Button testID="checkout-next" title={t.app.continue} onPress={next} size="lg" style={{ flex: 1.4 }} />
        ) : (
          <Button testID="place-order" title={busy ? t.checkout.placing : f.payment_method === "online" ? t.app.payOnline : t.checkout.placeOrder} loading={busy} disabled={!!blocking || !quote} onPress={submit} size="lg" style={{ flex: 1.4 }} />
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  alert: { borderRadius: radius.md, padding: 14 },
  addr: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1.5 },
  box: { borderRadius: radius.xl, padding: 16, gap: 14 },
  bar: { position: "absolute", start: 0, end: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});

/** One block of the review step: what was chosen, with a way back to change it. */
function Recap({ icon: Icon, title, lines, onEdit }: { icon: LucideIcon; title: string; lines: string[]; onEdit: () => void }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  return (
    <View style={[s.addr, { borderColor: c.line, backgroundColor: c.surface, alignItems: "flex-start" }]}>
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: c.pineSoft }}>
        <Icon size={18} color={c.pineDeep} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="label">{title}</T>
        {lines.filter(Boolean).map((l, k) => <T key={k} v="small" color="mute" numberOfLines={2}>{l}</T>)}
      </View>
      <Pressy onPress={onEdit} hitSlop={8} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: c.bone }}>
        <T v="small" style={{ fontFamily: "ReadexPro_600SemiBold" }}>{isAr ? "تعديل" : "Edit"}</T>
      </Pressy>
    </View>
  );
}
