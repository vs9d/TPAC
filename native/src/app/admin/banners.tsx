import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { ImagePlus, Plus, Trash2, X } from "lucide-react-native";
import { pickImage } from "@/lib/creators";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Input } from "@/components/ui/input";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { AdminPage, Card, EmptyList, Filters, Pill, Row, Toggle, dayOf, sendDay, uploadSiteMedia, useAdminAct, useSection, validDay } from "@/components/admin/kit";

interface Banner {
  id: string; placement: "announcement" | "hero" | "promo"; title_ar: string | null; title_en: string | null; subtitle_ar: string | null; subtitle_en: string | null;
  cta_label_ar: string | null; cta_label_en: string | null; link: string | null; image_url: string | null; video_url?: string | null;
  starts_at: string | null; ends_at: string | null; is_active: boolean; sort_order: number;
}
interface Section {
  key: string; title_ar: string | null; title_en: string | null; subtitle_ar: string | null; subtitle_en: string | null; body_ar: string | null; body_en: string | null;
  image_url: string | null; cta_label_ar: string | null; cta_label_en: string | null; cta_href: string | null; data: Record<string, unknown>; sort_order: number; is_visible: boolean;
}
type BDraft = Omit<Banner, "id" | "sort_order" | "starts_at" | "ends_at"> & { orig?: { starts_at: string | null; ends_at: string | null }; id?: string; sort_order: string; starts_at: string; ends_at: string };

const PLACE: Record<Banner["placement"], [string, string]> = { announcement: ["شريط الإعلان", "Announcement bar"], hero: ["الواجهة الرئيسية", "Hero"], promo: ["بانر عرض", "Promo"] };
const blank = (v: string | null | undefined) => v ?? "";
const bFields = (b: BDraft) => ({
  id: b.id ?? "", placement: b.placement, title_ar: blank(b.title_ar), title_en: blank(b.title_en), subtitle_ar: blank(b.subtitle_ar), subtitle_en: blank(b.subtitle_en),
  cta_label_ar: blank(b.cta_label_ar), cta_label_en: blank(b.cta_label_en), link: blank(b.link).trim(), image_url: blank(b.image_url), video_url: blank(b.video_url),
  starts_at: sendDay(b.starts_at, b.orig?.starts_at), ends_at: sendDay(b.ends_at, b.orig?.ends_at, true), is_active: b.is_active ? "1" : "", sort_order: b.sort_order || "0",
});
const toB = (b: Banner): BDraft => ({ ...b, orig: { starts_at: b.starts_at, ends_at: b.ends_at }, sort_order: String(b.sort_order), starts_at: dayOf(b.starts_at), ends_at: dayOf(b.ends_at) });
const sFields = (s: Section) => ({
  key: s.key, title_ar: blank(s.title_ar), title_en: blank(s.title_en), subtitle_ar: blank(s.subtitle_ar), subtitle_en: blank(s.subtitle_en), body_ar: blank(s.body_ar), body_en: blank(s.body_en),
  image_url: blank(s.image_url), cta_label_ar: blank(s.cta_label_ar), cta_label_en: blank(s.cta_label_en), cta_href: blank(s.cta_href), data: JSON.stringify(s.data ?? {}), sort_order: String(s.sort_order), is_visible: s.is_visible ? "1" : "",
});

/** Banners and homepage sections (thetpac.com/admin/banners + /admin/homepage): on/off, texts, links, photos. */
export default function AdminBanners() {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const q = useSection<{ banners: Banner[]; sections: Section[] }>("banners");
  const { run, busy } = useAdminAct();
  const [tab, setTab] = useState<"banners" | "home">("banners");
  const [b, setB] = useState<BDraft | null>(null);
  const [s, setS] = useState<Section | null>(null);
  const [del, setDel] = useState<Banner | null>(null);
  const [uploading, setUploading] = useState(false);
  const setBF = <K extends keyof BDraft>(k: K, v: BDraft[K]) => setB((d) => (d ? { ...d, [k]: v } : d));
  const setSF = <K extends keyof Section>(k: K, v: Section[K]) => setS((d) => (d ? { ...d, [k]: v } : d));
  const linkOk = (v: string | null) => !v || v.trim().startsWith("/") || v.trim().startsWith("https://");

  const photo = async (to: (url: string) => void) => {
    const img = await pickImage();
    if (!img) return;
    setUploading(true);
    try { to(await uploadSiteMedia(img)); } catch (e) { toast.error((e as Error).message === "fileSize" ? tr("الصورة أكبر من ١٠ ميغا", "Image is over 10 MB") : tr("ما انرفعت الصورة", "Upload failed")); } finally { setUploading(false); }
  };
  const ImageField = ({ url, onChange }: { url: string | null; onChange: (u: string) => void }) => (
    <View style={{ gap: 8 }}>
      <T v="label">{tr("الصورة", "Image")}</T>
      {url ? (
        <View>
          <Img src={url} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: radius.md }} />
          <Pressy accessibilityLabel={tr("شيل الصورة", "Remove image")} onPress={() => onChange("")} style={{ position: "absolute", top: 8, end: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: c.ink, alignItems: "center", justifyContent: "center" }}><X size={18} color={c.bg} /></Pressy>
        </View>
      ) : null}
      <Button kind="outline" icon={uploading ? undefined : ImagePlus} title={uploading ? tr("دا يرفع…", "Uploading…") : url ? tr("بدّل الصورة", "Replace image") : tr("ارفع صورة", "Upload image")} disabled={uploading} onPress={() => void photo(onChange)} />
      {uploading ? <ActivityIndicator color={c.pine} /> : null}
    </View>
  );

  const banners = q.data?.banners ?? [];
  const sections = q.data?.sections ?? [];
  return (
    <AdminPage title={tr("البانرات والرئيسية", "Banners & home")} site={tab === "home" ? "homepage" : "marketing"} loading={q.isLoading} error={q.isError} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-banners">
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={tab} onChange={setTab} options={[{ key: "banners", label: tr("البانرات", "Banners"), count: banners.length }, { key: "home", label: tr("أقسام الرئيسية", "Home sections"), count: sections.length }]} />
      </View>

      {tab === "banners" ? (
        <>
          <Button icon={Plus} title={tr("بانر جديد", "New banner")} onPress={() => setB({ placement: "promo", title_ar: "", title_en: "", subtitle_ar: "", subtitle_en: "", cta_label_ar: "", cta_label_en: "", link: "/shop", image_url: "", video_url: "", starts_at: "", ends_at: "", is_active: true, sort_order: "0" })} />
          {!banners.length ? <EmptyList text={tr("ماكو بانرات", "No banners")} /> : banners.map((x) => (
            <Card key={x.id} testID="admin-banner">
              {x.image_url ? <Img src={x.image_url} style={{ width: "100%", aspectRatio: 16 / 7, borderRadius: radius.md }} /> : null}
              <Row><Pill label={PLACE[x.placement][isAr ? 0 : 1]} tone="dark" />{x.ends_at ? <T v="caption" color="mute">{tr("ينتهي", "Ends")} {formatDate(x.ends_at, locale)}</T> : null}</Row>
              <T v="label">{(isAr ? x.title_ar : x.title_en) || x.title_ar || tr("(بدون عنوان)", "(no title)")}</T>
              {(isAr ? x.subtitle_ar : x.subtitle_en) ? <T v="small" color="mute">{isAr ? x.subtitle_ar : x.subtitle_en}</T> : null}
              {x.link ? <T v="caption" color="mute" style={{ writingDirection: "ltr" }}>{x.link}</T> : null}
              <Toggle label={tr("ظاهر بالمتجر", "Showing in store")} value={x.is_active} disabled={busy === x.id}
                onChange={(v) => void run(x.id, "admin.marketing.saveBanner", bFields({ ...toB(x), is_active: v }), v ? tr("ظهر", "Shown") : tr("انخفى", "Hidden"))} />
              <Row wrap>
                <Button size="sm" kind="soft" title={tr("تعديل", "Edit")} onPress={() => setB(toB(x))} />
                <Button size="sm" kind="ghost" icon={Trash2} title={tr("حذف", "Delete")} onPress={() => setDel(x)} />
              </Row>
            </Card>
          ))}
        </>
      ) : !sections.length ? <EmptyList text={tr("ماكو أقسام", "No sections")} /> : sections.map((x) => (
        <Card key={x.key} testID="admin-home-section">
          <Row>
            <View style={{ flex: 1 }}>
              <T v="label">{(isAr ? x.title_ar : x.title_en) || x.title_ar || x.key}</T>
              <T v="caption" color="mute" style={{ writingDirection: "ltr" }}>{x.key}</T>
            </View>
            {x.image_url ? <Img src={x.image_url} style={{ width: 56, height: 56, borderRadius: radius.md }} /> : null}
          </Row>
          <Toggle label={tr("ظاهر بالرئيسية", "Visible on home")} value={x.is_visible} disabled={busy === x.key}
            onChange={(v) => void run(x.key, "admin.marketing.saveHomepageSection", sFields({ ...x, is_visible: v }), v ? tr("ظهر", "Shown") : tr("انخفى", "Hidden"))} />
          <Button size="sm" kind="soft" title={tr("تعديل النصوص والصورة", "Edit texts & image")} onPress={() => setS({ ...x })} />
        </Card>
      ))}

      <Sheet open={!!b} onClose={() => setB(null)} title={b?.id ? tr("تعديل البانر", "Edit banner") : tr("بانر جديد", "New banner")}
        footer={<Button title={tr("احفظ", "Save")} disabled={!b || uploading || !linkOk(b.link) || !validDay(b.starts_at) || !validDay(b.ends_at)} loading={busy === "b"}
          onPress={async () => { if (b && (await run("b", "admin.marketing.saveBanner", bFields(b), tr("انحفظ", "Saved")))) setB(null); }} />}>
        {b ? (
          <View style={{ gap: 12 }}>
            <Row wrap>{(Object.keys(PLACE) as Banner["placement"][]).map((k) => <Chip key={k} label={PLACE[k][isAr ? 0 : 1]} active={b.placement === k} onPress={() => setBF("placement", k)} />)}</Row>
            <Input label={tr("العنوان (عربي)", "Title (Arabic)")} value={blank(b.title_ar)} onChangeText={(t) => setBF("title_ar", t)} maxLength={300} />
            <Input label={tr("العنوان (إنكليزي)", "Title (English)")} value={blank(b.title_en)} onChangeText={(t) => setBF("title_en", t)} maxLength={300} ltr />
            {b.placement !== "announcement" ? (
              <>
                <Input label={tr("نص صغير (عربي)", "Subtitle (Arabic)")} value={blank(b.subtitle_ar)} onChangeText={(t) => setBF("subtitle_ar", t)} maxLength={500} multiline />
                <Input label={tr("نص صغير (إنكليزي)", "Subtitle (English)")} value={blank(b.subtitle_en)} onChangeText={(t) => setBF("subtitle_en", t)} maxLength={500} multiline ltr />
                <Row gap={10}>
                  <View style={{ flex: 1 }}><Input label={tr("الزر (عربي)", "Button (AR)")} value={blank(b.cta_label_ar)} onChangeText={(t) => setBF("cta_label_ar", t)} maxLength={60} /></View>
                  <View style={{ flex: 1 }}><Input label={tr("الزر (EN)", "Button (EN)")} value={blank(b.cta_label_en)} onChangeText={(t) => setBF("cta_label_en", t)} maxLength={60} ltr /></View>
                </Row>
              </>
            ) : null}
            <Input label={tr("الرابط", "Link")} value={blank(b.link)} onChangeText={(t) => setBF("link", t)} autoCapitalize="none" ltr placeholder="/shop" error={linkOk(b.link) ? undefined : tr("يبدي بـ / أو https://", "Start with / or https://")} />
            {b.placement !== "announcement" ? <ImageField url={b.image_url} onChange={(u) => setBF("image_url", u)} /> : null}
            <Row gap={10}>
              <View style={{ flex: 1 }}><Input label={tr("يبدي", "Starts")} placeholder="2026-12-31" value={b.starts_at} onChangeText={(t) => setBF("starts_at", t.slice(0, 10))} ltr /></View>
              <View style={{ flex: 1 }}><Input label={tr("ينتهي", "Ends")} placeholder="2026-12-31" value={b.ends_at} onChangeText={(t) => setBF("ends_at", t.slice(0, 10))} ltr /></View>
            </Row>
            <Input label={tr("الترتيب", "Order")} value={b.sort_order} onChangeText={(t) => setBF("sort_order", t.replace(/[^\d]/g, "").slice(0, 4))} keyboardType="number-pad" ltr />
            <Toggle label={tr("ظاهر", "Active")} value={b.is_active} onChange={(v) => setBF("is_active", v)} />
          </View>
        ) : null}
      </Sheet>

      <Sheet open={!!s} onClose={() => setS(null)} title={s ? (isAr ? s.title_ar : s.title_en) || s.key : undefined}
        footer={<Button title={tr("احفظ", "Save")} disabled={!s || uploading} loading={busy === "s"} onPress={async () => { if (s && (await run("s", "admin.marketing.saveHomepageSection", sFields(s), tr("انحفظ", "Saved")))) setS(null); }} />}>
        {s ? (
          <View style={{ gap: 12 }}>
            <Input label={tr("العنوان (عربي)", "Title (Arabic)")} value={blank(s.title_ar)} onChangeText={(t) => setSF("title_ar", t)} maxLength={300} />
            <Input label={tr("العنوان (إنكليزي)", "Title (English)")} value={blank(s.title_en)} onChangeText={(t) => setSF("title_en", t)} maxLength={300} ltr />
            <Input label={tr("نص صغير (عربي)", "Subtitle (Arabic)")} value={blank(s.subtitle_ar)} onChangeText={(t) => setSF("subtitle_ar", t)} maxLength={1000} multiline />
            <Input label={tr("نص صغير (إنكليزي)", "Subtitle (English)")} value={blank(s.subtitle_en)} onChangeText={(t) => setSF("subtitle_en", t)} maxLength={1000} multiline ltr />
            {s.body_ar != null || s.body_en != null ? (
              <>
                <Input label={tr("النص (عربي)", "Body (Arabic)")} value={blank(s.body_ar)} onChangeText={(t) => setSF("body_ar", t)} maxLength={4000} multiline />
                <Input label={tr("النص (إنكليزي)", "Body (English)")} value={blank(s.body_en)} onChangeText={(t) => setSF("body_en", t)} maxLength={4000} multiline ltr />
              </>
            ) : null}
            <Row gap={10}>
              <View style={{ flex: 1 }}><Input label={tr("الزر (عربي)", "Button (AR)")} value={blank(s.cta_label_ar)} onChangeText={(t) => setSF("cta_label_ar", t)} maxLength={60} /></View>
              <View style={{ flex: 1 }}><Input label={tr("الزر (EN)", "Button (EN)")} value={blank(s.cta_label_en)} onChangeText={(t) => setSF("cta_label_en", t)} maxLength={60} ltr /></View>
            </Row>
            <Input label={tr("رابط الزر", "Button link")} value={blank(s.cta_href)} onChangeText={(t) => setSF("cta_href", t)} autoCapitalize="none" ltr />
            <ImageField url={s.image_url} onChange={(u) => setSF("image_url", u)} />
            <T v="caption" color="mute">{tr("الإعدادات المتقدمة للقسم (قوائم، منتجات) تبقى بلوحة الموقع.", "Advanced section settings (lists, products) stay on the website dashboard.")}</T>
          </View>
        ) : null}
      </Sheet>

      <Sheet open={!!del} onClose={() => setDel(null)} title={tr("تحذف البانر؟", "Delete this banner?")}
        footer={<Button kind="danger" icon={Trash2} title={tr("إي، احذف", "Yes, delete")} loading={busy === "del"} onPress={async () => { if (del && (await run("del", "admin.marketing.deleteBanner", { id: del.id }, tr("انحذف", "Deleted")))) setDel(null); }} />}>
        <T color="mute">{tr("إذا تريد تخفيه بس، طفّيه بدل الحذف.", "To just hide it, switch it off instead.")}</T>
      </Sheet>
    </AdminPage>
  );
}
