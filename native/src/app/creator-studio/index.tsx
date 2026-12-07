import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Bell, BadgeCheck, Brush, ChevronLeft, Handshake, Hourglass, Link2, Package, Plus, ShieldOff, User, Wallet, XCircle, type LucideIcon } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatIQD, formatNumber } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Chip } from "@/components/ui/chip";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { Avatar, Stat, card } from "@/components/creators/bits";

type Point = { key: string; label: string; value: number };
interface Overview {
  gate: { state: "none" | "pending" | "rejected" | "suspended" | "approved"; note?: string | null };
  me?: { username: string; display_name: string; avatar_url: string | null; email: string | null; auto_approve: boolean };
  unread?: number;
  stats?: { totalEarned: number; available: number; pending: number; pieces: number; orders: number; completed: number; published: number; designs: number; pageViews: number; productViews: number; conv: number };
  goal?: { soldThisMonth: number; next: { pieces: number; bonus: number } | null; reached: { pieces: number; bonus: number } | null; rule: { mode: "percent" | "fixed"; value: number } } | null;
  charts?: { days: Point[]; weeks: Point[]; months: Point[]; thisMonth: number; change: number | null };
  bestSelling?: { title: string; n: number }[];
  mostViewed?: { title: string; n: number }[];
}

function Bars({ data, money }: { data: Point[]; money: (n: number) => string }) {
  const { c } = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  const [sel, setSel] = useState<number | null>(null);
  const p = sel !== null ? data[sel] : null;
  return (
    <View style={{ gap: 6 }}>
      <T v="caption" color="mute" style={{ minHeight: 16 }}>{p ? `${p.label} · ${money(p.value)}` : " "}</T>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 120, gap: 2, direction: "ltr" }} accessibilityRole="image" accessibilityLabel={data.map((d) => `${d.label}: ${money(d.value)}`).join(", ")}>
        {data.map((d, i) => (
          <Pressy key={d.key} scale={1} onPress={() => setSel(i === sel ? null : i)} style={{ flex: 1, height: "100%", justifyContent: "flex-end" }}>
            <View style={{ height: `${Math.max(2, (d.value / max) * 100)}%`, borderRadius: 3, backgroundColor: i === sel ? c.amber : d.value > 0 ? c.pine : c.stone }} />
          </Pressy>
        ))}
      </View>
    </View>
  );
}

function Nav({ icon: I, label, note, onPress, badge, testID }: { icon: LucideIcon; label: string; note?: string; onPress: () => void; badge?: number; testID?: string }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  return (
    <Pressy testID={testID} onPress={onPress} style={[s.nav, { borderColor: c.line, backgroundColor: c.surface }]}>
      <View style={[s.navIcon, { backgroundColor: c.pineSoft }]}><I size={20} color={c.pine} /></View>
      <View style={{ flex: 1 }}>
        <T v="label">{label}</T>
        {note ? <T v="caption" color="mute">{note}</T> : null}
      </View>
      {badge ? <View style={[s.badge, { backgroundColor: c.amber }]}><T v="caption" style={{ color: "#1A1206" }}>{badge}</T></View> : null}
      <ChevronLeft size={18} color={c.mute} style={{ transform: [{ scaleX: isAr ? 1 : -1 }] }} />
    </Pressy>
  );
}

/** Creator studio (thetpac.com/creator-studio): review gate, earnings, goal, charts, best sellers, and every section. */
export default function Studio() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const q = useQuery({ queryKey: ["studio", me?.id], enabled: !!me, refetchOnMount: "always", queryFn: () => rpc<Overview | null>("app.studio.overview") });
  const [range, setRange] = useState<"days" | "weeks" | "months">("days");
  const tr = (a: string, e: string) => (isAr ? a : e);
  const money = (n: number) => formatIQD(n, locale);
  const num = (n: number) => formatNumber(n, locale);
  const d = q.data;

  const wrap = (body: React.ReactNode) => (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("لوحة المبدع", "Creator studio")} cart={false} />
      {body}
    </View>
  );
  if (!me || q.isLoading) return wrap(<View style={{ padding: 16, gap: 14 }}><Skeleton h={120} r={radius.xl} /><Skeleton h={200} r={radius.xl} /><Skeleton h={160} r={radius.xl} /></View>);
  if (q.isError || !d) return wrap(<ErrorState onRetry={() => void q.refetch()} />);
  const g = d.gate;
  if (g.state === "none") return wrap(<Empty icon={Brush} title={tr("ما عندك حساب مبدع بعد", "You're not a creator yet")} body={tr("انضم لـ TPAC Creators وافتح متجرك الخاص.", "Join TPAC Creators and open your own store.")} action={tr("انضم كمبدع", "Join as a creator")} onAction={() => router.replace("/creators/join")} />);
  if (g.state === "pending") return wrap(<Empty icon={Hourglass} tone="amber" title={tr("طلبك قيد المراجعة ⏳", "Under review ⏳")} body={tr("نراجع حسابك ونفعّله بأقرب وقت، ويوصلك إشعار. جهّز تصاميمك (PNG بخلفية شفافة) حتى تبدي أول ما ينفتح.", "We're reviewing your account and will notify you soon. Get your designs ready (transparent PNG).")} action={tr("عدّل ملفك", "Edit your profile")} onAction={() => router.push("/creator-studio/profile")} />);
  if (g.state === "suspended") return wrap(<Empty icon={ShieldOff} tone="danger" title={tr("حسابك موقوف", "Your account is suspended")} body={tr("تواصل ويا الإدارة.", "Please contact us.")} action={tr("تواصل ويانا", "Contact us")} onAction={() => router.push("/contact")} />);
  if (g.state === "rejected") return wrap(<Empty icon={XCircle} tone="danger" title={tr("ما انقبل طلبك", "Application not accepted")} body={g.note || tr("تكدر تتواصل ويانا للتفاصيل.", "Contact us for details.")} action={tr("رجوع", "Back")} onAction={() => router.back()} />);

  const st = d.stats!;
  const ch = d.charts!;
  const rule = d.goal?.rule;
  const ruleText = (bonus: number) => (rule?.mode === "fixed" ? tr(`+${money(bonus)} لكل قطعة`, `+${money(bonus)} per piece`) : tr(`+${bonus}٪ (تصير ${Math.min(100, (rule?.value ?? 0) + bonus)}٪ من إضافتك)`, `+${bonus} points (${Math.min(100, (rule?.value ?? 0) + bonus)}% of your markup)`));
  return wrap(
    <ScrollView testID="studio" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}>
      <Animated.View entering={FadeInDown} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar src={d.me!.avatar_url} name={d.me!.display_name} size={56} />
        <View style={{ flex: 1 }}>
          <T v="h3">{tr(`هلا ${d.me!.display_name} 👋`, `Hi ${d.me!.display_name} 👋`)}</T>
          <Pressy onPress={() => router.push(`/creator/${d.me!.username}`)}><T v="small" color="pine" style={{ writingDirection: "ltr" }}>@{d.me!.username}</T></Pressy>
        </View>
        <Button size="sm" icon={Plus} title={tr("تصميم جديد", "New design")} onPress={() => router.push("/creator-studio/designs/new")} testID="studio-new" />
      </Animated.View>
      {d.me!.auto_approve ? (
        <View style={[s.note, { backgroundColor: c.pineSoft }]}><BadgeCheck size={16} color={c.pine} /><T v="small" color="pine">{tr("مبدع موثوق — تصاميمك تنشر مباشرة", "Trusted creator — your designs go live right away")}</T></View>
      ) : null}
      {!d.me!.email ? (
        <Pressy onPress={() => router.push("/creator-studio/profile")} style={[s.note, { backgroundColor: c.amberSoft }]}>
          <T v="small" style={{ color: c.amberDeep, flex: 1 }}>{tr("الإيميل مطلوب — ضيف إيميلك حتى توصلك إشعارات المبيعات والأرباح. ضيفه هسه", "Email required — add it to get sales and earnings notices. Add it now")}</T>
        </Pressy>
      ) : null}

      <View style={s.grid}>
        <Stat tone="pine" label={tr("مجموع أرباحك", "Total earned")} value={money(st.totalEarned)} />
        <Stat tone="amber" label={tr("قابل للسحب", "Available")} value={money(st.available)} note={st.pending ? tr(`${money(st.pending)} بالطريق`, `${money(st.pending)} on the way`) : undefined} />
        <Stat label={tr("القطع المباعة", "Pieces sold")} value={num(st.pieces)} note={tr(`${num(st.orders)} طلب · ${num(st.completed)} مكتمل`, `${num(st.orders)} orders · ${num(st.completed)} done`)} />
        <Stat label={tr("التصاميم المنشورة", "Published")} value={`${num(st.published)}/${num(st.designs)}`} />
        <Stat label={tr("زيارات", "Visits")} value={num(st.pageViews + st.productViews)} note={tr(`الصفحة ${num(st.pageViews)} · المنتجات ${num(st.productViews)}`, `Page ${num(st.pageViews)} · Products ${num(st.productViews)}`)} />
        <Stat label={tr("نسبة التحويل", "Conversion")} value={`${st.conv.toFixed(1)}%`} />
      </View>

      {d.goal ? (
        <View style={card(c)}>
          <T v="h3">{tr("هدف الشهر", "Monthly goal")}</T>
          <T v="small" color="mute">{d.goal.next ? tr(`بعت ${num(d.goal.soldThisMonth)} قطعة هالشهر — باقيلك ${num(d.goal.next.pieces - d.goal.soldThisMonth)} وتاخذ ${ruleText(d.goal.next.bonus)}`, `${num(d.goal.soldThisMonth)} pieces this month — ${num(d.goal.next.pieces - d.goal.soldThisMonth)} more for ${ruleText(d.goal.next.bonus)}`) : tr(`وصلت كل أهداف الشهر 🎉 (${num(d.goal.soldThisMonth)} قطعة)`, `All monthly goals reached 🎉 (${num(d.goal.soldThisMonth)} pieces)`)}</T>
          <View style={[s.track, { backgroundColor: c.bone }]}><View style={{ height: "100%", borderRadius: 99, backgroundColor: c.amber, width: `${d.goal.next ? Math.min(100, (d.goal.soldThisMonth / d.goal.next.pieces) * 100) : 100}%` }} /></View>
          {d.goal.reached ? <T v="caption" color="pine">{tr(`مكافأتك الحالية: ${ruleText(d.goal.reached.bonus)}`, `Current bonus: ${ruleText(d.goal.reached.bonus)}`)}</T> : null}
        </View>
      ) : null}

      <View style={card(c)}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <T v="h3">{tr("أرباحك", "Earnings")}</T>
          <T v="small" color={ch.change === null ? "mute" : ch.change >= 0 ? "pine" : "danger"}>{tr("هالشهر ", "This month ")}{money(ch.thisMonth)}{ch.change !== null ? ` (${ch.change >= 0 ? "+" : ""}${ch.change}%)` : ""}</T>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip label={tr("٣٠ يوم", "30 days")} active={range === "days"} onPress={() => setRange("days")} />
          <Chip label={tr("١٢ أسبوع", "12 weeks")} active={range === "weeks"} onPress={() => setRange("weeks")} />
          <Chip label={tr("١٢ شهر", "12 months")} active={range === "months"} onPress={() => setRange("months")} />
        </View>
        <Bars data={ch[range]} money={money} />
      </View>

      {d.bestSelling?.length || d.mostViewed?.length ? (
        <View style={card(c)}>
          {d.bestSelling?.length ? <T v="h3">{tr("الأكثر مبيعاً", "Best sellers")}</T> : null}
          {d.bestSelling?.map((b) => <View key={b.title} style={s.row}><T v="small" style={{ flex: 1 }} numberOfLines={1}>{b.title}</T><T v="label">{num(b.n)}</T></View>)}
          {d.mostViewed?.length ? <T v="h3" style={{ marginTop: 6 }}>{tr("الأكثر مشاهدة", "Most viewed")}</T> : null}
          {d.mostViewed?.map((b) => <View key={b.title} style={s.row}><T v="small" style={{ flex: 1 }} numberOfLines={1}>{b.title}</T><T v="label">{num(b.n)}</T></View>)}
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <Nav testID="nav-designs" icon={Brush} label={tr("تصاميمي", "My designs")} note={tr(`${num(st.designs)} تصميم`, `${num(st.designs)} designs`)} onPress={() => router.push("/creator-studio/designs")} />
        <Nav testID="nav-orders" icon={Package} label={tr("الطلبات", "Orders")} note={tr("حالة الطلبات وأرباح كل قطعة", "Order status and earnings per piece")} onPress={() => router.push("/creator-studio/orders")} />
        <Nav testID="nav-wallet" icon={Wallet} label={tr("المحفظة", "Wallet")} note={money(st.available)} onPress={() => router.push("/creator-studio/wallet")} />
        <Nav icon={Link2} label={tr("روابطي", "My links")} note={tr("روابط تتبع لكل منشور", "Tracking links for each post")} onPress={() => router.push("/creator-studio/links")} />
        <Nav icon={Handshake} label={tr("الشراكات", "Collaborations")} onPress={() => router.push("/creator-studio/collabs")} />
        <Nav icon={Bell} label={tr("الإشعارات", "Notifications")} badge={d.unread} onPress={() => router.push("/creator-studio/notifications")} />
        <Nav icon={User} label={tr("ملفي", "My profile")} onPress={() => router.push("/creator-studio/profile")} />
      </View>
    </ScrollView>,
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  note: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: radius.md, padding: 12 },
  track: { height: 10, borderRadius: 99, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  nav: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: radius.lg, padding: 14, minHeight: 64 },
  navIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  badge: { minWidth: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
});
