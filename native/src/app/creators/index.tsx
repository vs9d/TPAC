import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Brush, Coins, Plus, Rocket, Sparkles, Trophy, Truck, X } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatIQD } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { CreatorCard, type CreatorCardData } from "@/components/creators/bits";

interface Hub {
  top: CreatorCardData[];
  state: "guest" | "none" | "pending" | "approved" | "rejected" | "suspended";
  settings: { commission_mode: "percent" | "fixed"; commission_value: number; hold_days: number; min_withdrawal: number; payout_methods: string[]; review_required: boolean; goals: { pieces: number; bonus: number }[] };
  example: { base: number; name_ar: string; name_en: string };
}

function Faq({ q, a }: { q: string; a: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Pressy scale={0.99} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} style={{ paddingVertical: 14, gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <T v="label" style={{ flex: 1 }}>{q}</T>
        {open ? <X size={18} color={c.mute} /> : <Plus size={18} color={c.mute} />}
      </View>
      {open ? <T v="small" style={{ opacity: 0.85 }}>{a}</T> : null}
    </Pressy>
  );
}

/** TPAC Creators (thetpac.com/creators): what it is, the real numbers, top creators, questions. */
export default function CreatorsHub() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const q = useQuery({ queryKey: ["creators-hub"], queryFn: () => rpc<Hub>("app.creators.hub") });
  const d = q.data;
  const money = (n: number) => formatIQD(n, locale);
  const tr = (a: string, e: string) => (isAr ? a : e);
  const col = (width - 16 * 2 - 12) / 2;

  const faq = (s: Hub["settings"]): [string, string][] => {
    const earn = s.commission_mode === "percent" ? tr(`${s.commission_value}٪ من اللي تضيفه على سعر القطعة`, `${s.commission_value}% of what you add on top of the garment price`) : tr(`${money(s.commission_value)} عن كل قطعة`, `${money(s.commission_value)} per piece`);
    const goals = s.goals.length ? tr(` وإذا وصلت لأهداف الشهر (${s.goals.map((g) => `${g.pieces} قطعة`).join("، ")}) تاخذ مكافأة فوق نسبتك على المبيعات اللي بعدها.`, ` Reach the monthly goals (${s.goals.map((g) => `${g.pieces} pieces`).join(", ")}) and later sales earn a bonus on top.`) : "";
    return isAr ? [
      ["التسجيل يكلّف شي؟", "لا، التسجيل مجاني وما تدفع أي شي. إحنا نطبع ونجهّز ونوصّل ونخدم الزبون، وإنت تربح من كل قطعة تنباع."],
      ["شكد أربح؟", `تحدد إنت شكد تضيف على سعر القطعة الأساسي، وربحك ${earn}. تشوف صافي ربحك قبل لا تنشر.${goals}`],
      ["شلون أسحب أرباحي؟", `الربح يصير قابل للسحب بعد ما يتسلم الزبون طلبه بـ ${s.hold_days} أيام. من «المحفظة» تطلب سحب لمن يوصل رصيدك ${money(s.min_withdrawal)} أو أكثر، على ${s.payout_methods.join(" أو ")}. الإدارة تراجع الطلب وتحوّلك، ويوصلك إشعار.`],
      ["منو يملك التصميم؟", "التصميم يبقى ملكك. لمن تنشره بـ TPAC تسمحلنا نطبعه ونبيعه ونعرضه بالموقع طول ما هو منشور. إذا تريد توقف بيعه تواصل ويانا ونخفيه. ارفع بس تصاميم من شغلك، بدون شعارات ماركات أو صور أشخاص بدون إذنهم."],
      ["شكد تاخذ المراجعة؟", s.review_required ? "نراجع كل تصميم قبل النشر بأقرب وقت، ويوصلك إشعار بالقبول أو بالملاحظات إذا يحتاج تعديل. المبدعين الموثوقين تصاميمهم تنشر مباشرة بدون انتظار." : "التصاميم تنشر مباشرة بعد ما تدوس «نشر»، والإدارة تتابعها."],
      ["أكدر أسوي تصميم ويا مبدع ثاني؟", "إي. من صفحة التصميم تدعو شريك باسم مستخدمه وتحدد حصته من الأرباح، والربح يتقسم بينكم تلقائياً بكل بيعة."],
      ["شلون أعرف أي منشور جابلي مبيعات؟", "من «روابطي» تسوّي رابط خاص لكل منشور أو ستوري، وتشوف شكد زيارة وطلب جاب. و«صورة ستوري» تجهّزلك ستوري للتصميم ويا رابطه وQR بضغطة."],
    ] : [
      ["Does joining cost anything?", "No — it's free. We print, pack, deliver and look after the customer; you earn from every piece sold."],
      ["How much do I earn?", `You set how much to add on top of the base price, and you earn ${earn}. You see your net per piece before publishing.${goals}`],
      ["How do I get paid?", `Earnings become withdrawable ${s.hold_days} days after the customer receives the order. From “Wallet”, request a payout once you have ${money(s.min_withdrawal)} or more, to ${s.payout_methods.join(" or ")}. Staff review and send it, and you're notified.`],
      ["Who owns the design?", "You do. By publishing on TPAC you let us print, sell and show it while it's listed. To stop selling it, contact us and we'll hide it. Upload only your own work — no brand logos or people's photos without consent."],
      ["How long does review take?", s.review_required ? "We review every design as soon as we can and notify you — approved, or what to change. Trusted creators' designs go live right away." : "Designs go live as soon as you publish; staff keep an eye on them."],
      ["Can I make a design with another creator?", "Yes. From the design page, invite a partner by username with a share of its earnings; each sale is split automatically."],
      ["How do I know which post brought sales?", "In “My links”, make a link for each post or story and see its visits and orders. “Story image” makes a ready story with its own link and QR in one tap."],
    ];
  };
  const steps: [typeof Brush, string, string][] = isAr
    ? [[Brush, "ارفع تصميمك", "PNG بخلفية شفافة، على الهودي أو التيشيرت أو السويتشيرت."], [Coins, "حدّد سعرك", "سعر القطعة من TPAC + اللي تضيفه أنت. تشوف ربحك قبل النشر."], [Truck, "إحنا نكمّل", "نطبع ونجهّز ونوصّل ونخدم الزبون."], [Rocket, "اربح", "ربحك من كل قطعة تكتمل، وتسحبه لزين كاش أو حساب بنكي."]]
    : [[Brush, "Upload your design", "Transparent PNG, on hoodies, tees or sweatshirts."], [Coins, "Set your price", "TPAC's garment price + your markup. See your earning before you publish."], [Truck, "We do the rest", "Printing, packing, delivery and customer care."], [Rocket, "Earn", "From every completed piece — withdraw to ZainCash or a bank account."]];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title="TPAC Creators" />
      {q.isLoading ? (
        <View style={{ padding: 16, gap: 14 }}><Skeleton h={320} r={radius.xl} /><Skeleton h={160} r={radius.xl} /></View>
      ) : q.isError || !d ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <ScrollView testID="creators-hub" contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}>
          <Animated.View entering={FadeInDown} style={[s.hero, { backgroundColor: c.bar }]}>
            <T v="caption" style={{ color: c.amber }}>TPAC Creators</T>
            <T v="display" style={{ color: "#FBFAF7" }}>{tr("متجرك الخاص، داخل TPAC.", "Your own store, inside TPAC.")}</T>
            <T v="small" style={{ color: "#FBFAF7", opacity: 0.72 }}>{tr("إذا تصمّم، مكانك هنا. ارفع تصاميمك، خلّي الناس تلبسها بكل العراق، واربح من كل قطعة — بدون مخزون، بدون طباعة، بدون توصيل. إنت أبدع، وإحنا نتكفل بالباقي.", "If you design, this is your place. Publish your work, let people across Iraq wear it, and earn from every piece — no stock, no printing, no delivery. You create; we handle the rest.")}</T>
            <View style={{ gap: 10, marginTop: 8 }}>
              {d.state === "guest" || d.state === "none" ? (
                <Button testID="join" kind="amber" icon={Sparkles} title={tr("انضم كمبدع", "Join as a creator")} onPress={() => router.push("/creators/join")} />
              ) : (
                <Button testID="open-studio" kind="amber" icon={Sparkles} title={tr("لوحة المبدع", "Creator dashboard")} onPress={() => router.push("/creator-studio")} />
              )}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Pressy onPress={() => router.push("/creators/top")} style={[s.ghost, { borderColor: "rgba(251,250,247,0.35)" }]}><Trophy size={16} color="#FBFAF7" /><T v="small" style={{ color: "#FBFAF7" }}>{tr("أفضل المبدعين", "Top creators")}</T></Pressy>
                <Pressy onPress={() => router.push("/creators/designs")} style={[s.ghost, { borderColor: "rgba(251,250,247,0.35)" }]}><Sparkles size={16} color="#FBFAF7" /><T v="small" style={{ color: "#FBFAF7" }}>{tr("تصاميم المبدعين", "Creator designs")}</T></Pressy>
              </View>
            </View>
            <View style={{ gap: 16, marginTop: 18 }}>
              {steps.map(([I, h, b], i) => (
                <View key={h} style={{ flexDirection: "row", gap: 12, borderTopWidth: 1, borderTopColor: "rgba(251,250,247,0.15)", paddingTop: 14 }}>
                  <I size={24} color={c.amber} />
                  <View style={{ flex: 1 }}>
                    <T v="label" style={{ color: "#FBFAF7" }}>0{i + 1} — {h}</T>
                    <T v="small" style={{ color: "#FBFAF7", opacity: 0.7 }}>{b}</T>
                  </View>
                </View>
              ))}
            </View>
            <T v="caption" style={{ color: "#FBFAF7", opacity: 0.6, marginTop: 12 }}>
              {(() => {
                const s2 = d.settings;
                const name = isAr ? d.example.name_ar : d.example.name_en;
                const cut = s2.commission_mode === "percent" ? tr(`${s2.commission_value}% من الإضافة (${money(Math.round((5000 * s2.commission_value) / 100))})`, `${s2.commission_value}% of your markup (${money(Math.round((5000 * s2.commission_value) / 100))})`) : tr(`${money(s2.commission_value)} لكل قطعة`, `${money(s2.commission_value)} per piece`);
                return tr(`مثال: سعر ${name} من TPAC ${money(d.example.base)} وأنت تضيف ${money(5000)} ← الزبون يدفع ${money(d.example.base + 5000)}، وربحك ${cut}.`, `Example: TPAC's ${name} ${money(d.example.base)} + your ${money(5000)} → the customer pays ${money(d.example.base + 5000)}; you earn ${cut}.`);
              })()}
            </T>
          </Animated.View>

          <View style={{ padding: 16, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
              <View style={{ flex: 1 }}>
                <T v="title">{tr("مبدعين TPAC", "TPAC creators")}</T>
                <T v="small" color="mute">{tr("كل قطعة تشتريها منهم تدعم مبدع عراقي يكمل ويصمّم أكثر 💚", "Every piece you buy from them backs a local creator 💚")}</T>
              </View>
              <Pressy onPress={() => router.push("/creators/top")}><T v="label" color="pine">{tr("الكل", "All")}</T></Pressy>
            </View>
            {d.top.length === 0 ? (
              <View style={{ backgroundColor: c.bone, borderRadius: radius.lg, padding: 24 }}><T color="mute" center>{tr("أول المبدعين بالطريق — كون منهم.", "The first creators are on their way — be one of them.")}</T></View>
            ) : (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                {d.top.map((cr) => <CreatorCard key={cr.user_id} c={cr} width={col} />)}
              </View>
            )}
          </View>

          <View style={{ paddingHorizontal: 16, gap: 8 }}>
            <T v="title">{tr("أسئلة شائعة", "Questions")}</T>
            <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: 16 }}>
              {faq(d.settings).map(([qq, a], i) => (
                <View key={qq} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}><Faq q={qq} a={a} /></View>
              ))}
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { margin: 16, borderRadius: radius.xl, padding: 22, gap: 8 },
  ghost: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, borderRadius: 999, height: 44, paddingHorizontal: 10 },
});
