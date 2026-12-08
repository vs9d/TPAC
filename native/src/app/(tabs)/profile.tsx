import type { ComponentType } from "react";
import { Alert as NativeAlert, Linking, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import Constants from "expo-constants";
import Animated, { FadeInDown } from "react-native-reanimated";
import {
  Ban, Bell, Building2, ChevronLeft, ChevronRight, Gift, Globe, Heart, HelpCircle, Images, Info, LayoutDashboard, LogOut, MapPin, MessageCircle, Moon,
  MessageSquareText, Package, Palette, RotateCcw, ScrollText, Search, Shield, Sparkles, Star, Truck, User, Users,
} from "lucide-react-native";
import { useSession } from "@/lib/session";
import { useSettings, type ThemePref } from "@/lib/settings";
import { useMeta } from "@/lib/queries";
import { useI18n, fmt } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { SITE_URL } from "@/lib/config";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { CartButton } from "@/components/cart-button";
import { TAB_BAR_SPACE } from "@/components/tab-bar";
import { toast } from "@/components/ui/toast";
import { useModeration } from "@/lib/moderation";

type Icon = ComponentType<{ size?: number; color?: string }>;

/** "حسابي": the account (same as thetpac.com/account), settings, and links to everything else. */
export default function Profile() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale, isAr } = useI18n();
  const me = useSession((s) => s.me);
  const status = useSession((s) => s.status);
  const signOut = useSession((s) => s.signOut);
  const theme = useSettings((s) => s.theme);
  const setTheme = useSettings((s) => s.setTheme);
  const setLocale = useSettings((s) => s.setLocale);
  const meta = useMeta();
  const blockedCount = useModeration((s) => s.blocked.length + s.hidden.length);
  const unblockAll = useModeration((s) => s.unblockAll);
  const first = me?.profile?.full_name?.split(" ")[0] ?? "";
  const Chevron = isAr ? ChevronLeft : ChevronRight;

  const Row = ({ icon: I, label, value, onPress, danger, badge, testID }: { icon: Icon; label: string; value?: string; onPress: () => void; danger?: boolean; badge?: number; testID?: string }) => (
    <Pressy testID={testID} onPress={onPress} scale={0.985} style={s.row}>
      <View style={[s.rowIcon, { backgroundColor: danger ? c.dangerSoft : c.bone }]}><I size={19} color={danger ? c.danger : c.ink} /></View>
      <T v="medium" color={danger ? "danger" : "ink"} style={{ flex: 1 }}>{label}</T>
      {badge ? <View style={[s.badge, { backgroundColor: c.amber }]}><T v="caption" style={{ color: "#1A1206" }}>{String(badge)}</T></View> : null}
      {value ? <T v="small" color="mute">{value}</T> : null}
      <Chevron size={18} color={c.mute} />
    </Pressy>
  );
  const Group = ({ title, children }: { title?: string; children: React.ReactNode }) => (
    <View style={{ gap: 8 }}>
      {title ? <T v="caption" color="mute" style={{ paddingHorizontal: 4 }}>{title}</T> : null}
      <View style={[s.group, { backgroundColor: c.surface, borderColor: c.line }]}>{children}</View>
    </View>
  );

  const themes: { id: ThemePref; label: string }[] = [
    { id: "system", label: t.app.themeSystem },
    { id: "light", label: t.app.themeLight },
    { id: "dark", label: t.app.themeDark },
  ];
  const whatsapp = meta.data?.contact.whatsapp?.replace(/\D/g, "");

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: TAB_BAR_SPACE + insets.bottom + 12, gap: 22 }} testID="profile">
      <View style={s.top}>
        <T v="display" style={{ flex: 1 }}>{t.app.myAccount}</T>
        <CartButton />
      </View>

      {me ? (
        <Animated.View entering={FadeInDown} style={[s.hero, { backgroundColor: c.ink }]}>
          <View style={[s.avatar, { backgroundColor: c.amber }]}><T v="title" style={{ color: "#1A1206" }}>{(first || me.email || "T").slice(0, 1).toUpperCase()}</T></View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="title" style={{ color: c.bg }} testID="welcome">{fmt(t.account.welcome, { name: first })}</T>
            <T v="small" style={{ color: c.bg, opacity: 0.7, writingDirection: "ltr" }} numberOfLines={1}>{me.email}</T>
          </View>
          <Pressy onPress={() => router.push("/account/profile")} hitSlop={8} accessibilityLabel={t.account.profile}><User size={22} color={c.bg} /></Pressy>
        </Animated.View>
      ) : status !== "loading" ? (
        <Animated.View entering={FadeInDown} style={[s.guest, { backgroundColor: c.pineSoft }]}>
          <T v="title">{t.app.guestTitle}</T>
          <T v="small" color="mute">{t.app.guestBody}</T>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
            <Button testID="go-login" title={t.auth.login} onPress={() => router.push("/account/login")} style={{ flex: 1 }} />
            <Button title={t.auth.registerTitle} kind="outline" onPress={() => router.push("/account/register")} style={{ flex: 1 }} />
          </View>
        </Animated.View>
      ) : null}

      {me ? (
        <View style={s.tiles}>
          {([
            [Package, t.account.orders, "/account/orders"],
            [Star, isAr ? "نادي TPAC" : "TPAC Club", "/account/club"],
            [MapPin, t.account.addresses, "/account/addresses"],
            [Heart, t.account.favorites, "/wishlist"],
          ] as [Icon, string, string][]).map(([I, label, href]) => (
            <Pressy key={href} onPress={() => router.push(href as never)} style={[s.tile, { backgroundColor: c.surface, borderColor: c.line }]}>
              <I size={22} color={c.pine} />
              <T v="label" numberOfLines={1}>{label}</T>
            </Pressy>
          ))}
        </View>
      ) : null}

      {me ? (
        <Group>
          <Row icon={Bell} label={t.account.notifications} badge={me.unread || undefined} onPress={() => router.push("/account/notifications")} />
          <Row icon={User} label={t.account.profile} onPress={() => router.push("/account/profile")} />
          {me.creator ? <Row icon={Palette} label={t.app.creatorStudio} onPress={() => router.push("/creator-studio" as never)} /> : null}
          {me.isStaff ? <Row testID="go-admin" icon={LayoutDashboard} label={t.app.admin} onPress={() => router.push("/admin" as never)} /> : null}
        </Group>
      ) : null}

      <Group title={t.app.more}>
        <Row icon={Truck} label={t.nav.track} onPress={() => router.push("/track")} />
        <Row icon={Search} label={isAr ? "لگّي قياسي" : "Size finder"} onPress={() => router.push("/size-finder")} />
        <Row icon={Sparkles} label={t.app.creators} onPress={() => router.push("/creators")} />
        <Row icon={Building2} label={t.app.universities} onPress={() => router.push("/bulk")} />
        <Row icon={Images} label={isAr ? "أعمالنا" : "Our work"} onPress={() => router.push("/portfolio")} />
        <Row icon={Users} label={isAr ? "طلب جماعي" : "Group order"} onPress={() => router.push("/group")} />
        <Row icon={Heart} label={isAr ? "تصاميم الزبائن" : "Customer designs"} onPress={() => router.push("/community")} />
        <Row icon={Gift} label="TPAC Club" onPress={() => router.push("/club")} />
        <Row icon={Star} label={t.app.reviewsShort} onPress={() => router.push("/reviews")} />
      </Group>

      <Group title={t.app.settings}>
        <View style={s.setting}>
          <View style={s.settingHead}><View style={[s.rowIcon, { backgroundColor: c.bone }]}><Globe size={19} color={c.ink} /></View><T v="medium" style={{ flex: 1 }}>{t.app.language}</T></View>
          <View style={[s.segment, { backgroundColor: c.bone }]}>
            {(["ar", "en"] as const).map((l) => (
              <Pressy key={l} testID={`lang-${l}`} onPress={() => { if (l !== locale) { setLocale(l); toast.info(l === "ar" ? "بعض الأجزاء تتعدّل بالكامل من تفتح التطبيق مرة ثانية." : "Some parts switch fully the next time you open the app."); } }} style={[s.seg, locale === l && { backgroundColor: c.surface }]}>
                <T v="label" color={locale === l ? "ink" : "mute"}>{l === "ar" ? "العربية" : "English"}</T>
              </Pressy>
            ))}
          </View>
        </View>
        <View style={[s.setting, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>
          <View style={s.settingHead}><View style={[s.rowIcon, { backgroundColor: c.bone }]}><Moon size={19} color={c.ink} /></View><T v="medium" style={{ flex: 1 }}>{t.app.appearance}</T></View>
          <View style={[s.segment, { backgroundColor: c.bone }]}>
            {themes.map((x) => (
              <Pressy key={x.id} testID={`theme-${x.id}`} onPress={() => setTheme(x.id)} style={[s.seg, theme === x.id && { backgroundColor: c.surface }]}>
                <T v="label" color={theme === x.id ? "ink" : "mute"}>{x.label}</T>
              </Pressy>
            ))}
          </View>
        </View>
      </Group>

      <Group title={t.app.help}>
        {whatsapp ? <Row icon={MessageCircle} label={t.app.whatsapp} onPress={() => void Linking.openURL(`https://wa.me/${whatsapp}`)} /> : null}
        <Row icon={HelpCircle} label={t.nav.contact} onPress={() => router.push("/contact")} />
        <Row icon={MessageSquareText} label={isAr ? "الأسئلة الشائعة" : "FAQ"} onPress={() => router.push("/pages/faq")} />
        <Row icon={Package} label={isAr ? "الشحن والتوصيل" : "Shipping"} onPress={() => router.push("/pages/shipping")} />
        <Row icon={RotateCcw} label={isAr ? "الاستبدال والإرجاع" : "Returns"} onPress={() => router.push("/pages/returns")} />
        <Row icon={Info} label={isAr ? "قصة TPAC" : "About TPAC"} onPress={() => router.push("/pages/about")} />
        <Row icon={Shield} label={isAr ? "سياسة الخصوصية" : "Privacy policy"} onPress={() => router.push("/pages/privacy")} />
        <Row icon={ScrollText} label={isAr ? "الشروط والأحكام" : "Terms"} onPress={() => router.push("/pages/terms")} />
        {blockedCount ? (
          <Row testID="blocked-content" icon={Ban} label={isAr ? "المحتوى المحظور" : "Blocked content"} badge={blockedCount} onPress={() => NativeAlert.alert(
            isAr ? "المحتوى المحظور" : "Blocked content",
            isAr ? "ترجّع كل الأشخاص والمحتوى اللي حظرته أو بلّغت عليه؟" : "Show everyone and everything you blocked or reported again?",
            [{ text: isAr ? "إلغاء" : "Cancel", style: "cancel" }, { text: isAr ? "إلغاء الحظر" : "Unblock all", onPress: () => { unblockAll(); toast.info(isAr ? "رجعنا المحتوى" : "Unblocked"); } }],
          )} />
        ) : null}
      </Group>

      {me ? (
        <Group>
          <Row testID="sign-out" icon={LogOut} label={t.nav.logout} danger onPress={() => { void signOut(); toast.info(isAr ? "سجّلت خروج" : "Signed out"); }} />
        </Group>
      ) : null}

      <T v="caption" color="mute" center>
        TPAC · {t.app.version} {Constants.expoConfig?.version ?? "1.0.0"} · {SITE_URL.replace(/^https?:\/\//, "")}
      </T>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center" },
  hero: { flexDirection: "row", alignItems: "center", gap: 14, padding: 18, borderRadius: radius.xl },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  guest: { padding: 18, borderRadius: radius.xl, gap: 6 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexBasis: "47%", flexGrow: 1, padding: 16, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, gap: 10 },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 56 },
  rowIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  badge: { minWidth: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  setting: { padding: 14, gap: 12 },
  settingHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  segment: { flexDirection: "row", borderRadius: 14, padding: 4, gap: 4 },
  seg: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 11 },
});
