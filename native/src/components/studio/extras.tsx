import { useRef, useState } from "react";
import { ActivityIndicator, Linking, Share, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { Check, Copy, HeartHandshake, ImagePlus, Loader2, MessageCircle, Plus, Share2, Sparkles, X } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { pickImage } from "@/lib/creators";
import { uploadFile, uploadError } from "@/lib/uploads";
import type { PrintLocation } from "@/lib/studio/model";
import { Sheet } from "@/components/ui/sheet";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Img } from "@/components/ui/img";
import { toast } from "@/components/ui/toast";

// ------------------------------------------------------------------ "I don't have a design"
export const MAX_REFERENCE_PHOTOS = 4;
/** Photos of a piece the customer saw somewhere + what they want; TPAC recreates it (same as the website). */
export interface ReferenceState { items: { id: string; uri: string }[]; note: string; locations: PrintLocation[] }
export const emptyReference = (): ReferenceState => ({ items: [], note: "", locations: ["front"] });

export function ReferenceCard({ value, onChange, locations, names }: {
  value: ReferenceState; onChange: (v: ReferenceState) => void; locations: PrintLocation[]; names: Record<string, string>;
}) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const live = useRef(value);
  live.current = value;
  const set = (p: Partial<ReferenceState>) => onChange({ ...live.current, ...p });
  const has = value.items.length > 0;
  const picked = value.locations.filter((l) => locations.includes(l));

  const add = async () => {
    if (live.current.items.length >= MAX_REFERENCE_PHOTOS) return;
    const p = await pickImage();
    if (!p) return;
    setBusy(true);
    try {
      const up = await uploadFile({ uri: p.uri, type: p.type }, "design");
      set({ items: [...live.current.items, { id: up.id, uri: p.uri }] });
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (e) {
      toast.error(uploadError(e, isAr));
    }
    setBusy(false);
  };
  const toggle = (l: PrintLocation) => {
    const on = picked.includes(l);
    if (on && picked.length === 1) return; // at least one placement
    set({ locations: on ? picked.filter((x) => x !== l) : [...picked, l] });
  };

  if (!open && !has) {
    return (
      <Pressy testID="ref-open" onPress={() => setOpen(true)} style={{ marginHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.stone, backgroundColor: c.surface }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c.amberSoft, alignItems: "center", justifyContent: "center" }}><ImagePlus size={22} color={c.amberDeep} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="label">{tr("ما عندك تصميم؟", "Don't have a design?")}</T>
          <T v="caption" color="mute">{tr("شفت هودي عجبك بأي مكان؟ ارفع صورته واكتب «أريد مثله» — ونصمّمه إلك.", "Saw a piece you liked? Upload a photo, say “I want one like this” — we'll design it for you.")}</T>
        </View>
      </Pressy>
    );
  }
  return (
    <Animated.View entering={FadeInDown.duration(220)} style={{ marginHorizontal: 16, gap: 14, padding: 14, borderRadius: radius.lg, borderWidth: 2, borderColor: c.amber, backgroundColor: c.amberSoft }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="label">{tr("أريد مثل هذه الصورة", "I want one like this photo")}</T>
          <T v="caption" color="mute">{tr("ارفع صورة أو أكثر للقطعة اللي عجبتك (لغاية ٤ صور).", "Upload one or more photos of the piece you liked (up to 4).")}</T>
        </View>
        <Pressy accessibilityLabel={tr("إلغاء الطلب حسب الصورة", "Cancel the photo request")} onPress={() => { onChange(emptyReference()); setOpen(false); }} style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" }}><X size={20} color={c.ink} /></Pressy>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {value.items.map((it) => (
          <View key={it.id} style={{ width: 70, height: 70, borderRadius: 14, overflow: "hidden", backgroundColor: c.bone }}>
            <Img src={it.uri} style={{ width: "100%", height: "100%" }} contentFit="cover" />
            <Pressy accessibilityLabel={tr("حذف الصورة", "Remove photo")} onPress={() => set({ items: live.current.items.filter((x) => x.id !== it.id) })} style={{ position: "absolute", top: 4, end: 4, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(12,18,16,0.7)", alignItems: "center", justifyContent: "center" }}><X size={14} color="#FFF" /></Pressy>
          </View>
        ))}
        {value.items.length < MAX_REFERENCE_PHOTOS ? (
          <Pressy testID="ref-add" onPress={() => void add()} disabled={busy} style={{ width: has ? 70 : 148, height: 70, borderRadius: 14, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.stone, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", gap: 2 }}>
            {busy ? <ActivityIndicator color={c.ink} /> : <><Plus size={20} color={c.mute} /><T v="caption" color="mute">{has ? tr("صورة ثانية", "Another") : tr("ارفع الصورة", "Upload photo")}</T></>}
          </Pressy>
        ) : null}
      </View>
      <View style={{ gap: 6 }}>
        <T v="label">{tr("شنو تريد بالضبط؟", "What exactly do you want?")}</T>
        <TextInput testID="ref-note" value={value.note} onChangeText={(note) => set({ note })} multiline maxLength={1000} placeholderTextColor={c.mute}
          placeholder={tr("مثلاً: أريد نفس الرسمة على الظهر بالضبط، بس الكتابة تصير اسمي", "e.g. Same artwork on the back, but with my name instead")}
          style={{ minHeight: 80, borderWidth: 1, borderColor: c.line, borderRadius: radius.md, padding: 12, fontSize: 16, color: c.ink, backgroundColor: c.surface, textAlign: isAr ? "right" : "left", textAlignVertical: "top", outlineWidth: 0 } as object} />
      </View>
      <View style={{ gap: 6 }}>
        <T v="label">{tr("وين ينطبع؟", "Where should it be printed?")}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {locations.map((l) => {
            const on = picked.includes(l);
            return (
              <Pressy key={l} accessibilityState={{ selected: on }} onPress={() => toggle(l)} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14, height: 40, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? c.pine : c.line, backgroundColor: on ? c.pineSoft : c.surface }}>
                {on ? <Check size={15} color={c.pine} /> : null}
                <T v="label" style={{ color: on ? c.pine : c.ink }}>{names[l] ?? l}</T>
              </Pressy>
            );
          })}
        </View>
      </View>
      <T v="caption" color="mute" style={{ backgroundColor: c.surface, padding: 10, borderRadius: radius.md }}>
        {tr("فريق TPAC يصمّم القطعة حسب صورتك، ويتواصل وياك قبل الطباعة. السعر حسب أماكن الطباعة اللي اخترتها. تكدر كمان تضيف كتابة أو صورة فوق.", "The TPAC team recreates the design from your photo and gets in touch before printing. The price follows the placements you picked. You can still add words or images above.")}
      </T>
    </Animated.View>
  );
}

// ------------------------------------------------------------------ community publishing
export interface PublishForm { title: string; name: string; phone: string }
/** Sends the design to the community page — nothing is added to the bag. */
export function PublishSheet({ open, onClose, front, back, onSubmit }: { open: boolean; onClose: () => void; front?: string; back?: string; onSubmit: (f: PublishForm) => Promise<boolean> }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [f, setF] = useState<PublishForm>({ title: "", name: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const ok = f.title.trim().length >= 2 && f.name.trim().length >= 2;
  const close = () => { if (busy) return; onClose(); setTimeout(() => setDone(false), 300); };
  const submit = async () => {
    if (!ok) return;
    setBusy(true);
    try { if (await onSubmit(f)) { setDone(true); setF({ title: "", name: f.name, phone: f.phone }); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined); } } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={close} title={tr("انشر تصميمك", "Publish your design")}
      footer={done ? <Button title={tr("تمام", "Done")} onPress={close} /> : <Button testID="publish-send" icon={Sparkles} title={tr("إرسال للنشر", "Send for publishing")} loading={busy || !front || !back} disabled={!ok || busy || !front || !back} onPress={() => void submit()} />}>
      <T v="small" color="mute">{tr("يروح لصفحة «تصاميم الزبائن» بعد موافقتنا. الناس تكدر تطلبه، وأنت تاخذ مكافأة على كل قطعة تنباع منه. هذا منفصل عن طلبك — ما ينضاف شي للسلة.", "It goes to “Customer designs” once we approve it. Others can order it and you get a reward for every piece sold. Nothing goes in your bag.")}</T>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {([[front, tr("الأمام", "Front")], [back, tr("الخلف", "Back")]] as const).map(([src, label]) => (
          <View key={label} style={{ flex: 1, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.bone }}>
            {src ? <Img src={src} style={{ width: "100%", aspectRatio: 6 / 7 }} contentFit="contain" /> : <View style={{ aspectRatio: 6 / 7, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={c.mute} /></View>}
            <T v="caption" style={{ textAlign: "center", paddingVertical: 4 }}>{label}</T>
          </View>
        ))}
      </View>
      {done ? (
        <Animated.View entering={FadeIn} style={{ backgroundColor: c.pineSoft, padding: 14, borderRadius: radius.lg, flexDirection: "row", gap: 10, alignItems: "center" }}>
          <Check size={20} color={c.pine} />
          <T v="small" testID="publish-done" style={{ flex: 1, color: c.pine }}>{tr("وصل تصميمك ✓ يظهر بالصفحة بعد ما نوافق عليه. تكدر تكمل تصميمك أو تطلبه عادي.", "Sent ✓ It appears on the page once we approve it. You can keep designing or order it as usual.")}</T>
        </Animated.View>
      ) : (
        <>
          <Input testID="publish-title" label={tr("اسم التصميم", "Design title")} value={f.title} maxLength={60} onChangeText={(title) => setF({ ...f, title })} />
          <Input testID="publish-name" label={tr("اسمك (يظهر للناس)", "Your name (shown)")} value={f.name} maxLength={60} autoComplete="name" onChangeText={(name) => setF({ ...f, name })} />
          <Input testID="publish-phone" label={tr("رقمك للمكافأة (مخفي)", "Phone for rewards (private)")} value={f.phone} ltr keyboardType="phone-pad" autoComplete="tel" placeholder="07XX XXX XXXX" onChangeText={(phone) => setF({ ...f, phone })} />
          <T v="caption" color="mute">{tr("انشر بس تصاميمك أنت: بدون شعارات ماركات أو صور أشخاص بدون إذنهم.", "Only publish your own work: no brand logos or photos of people without their consent.")}</T>
        </>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------------ couples: the partner designs piece 2 from a link
export function ShareSheet({ open, onClose, href }: { open: boolean; onClose: () => void; href: string }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [copied, setCopied] = useState(false);
  const msg = tr(`صمّم القطعة الثانية من هوديات المرتبطين وياي 💞\n${href}`, `Design the second piece of our couple hoodies with me 💞\n${href}`);
  return (
    <Sheet open={open} onClose={onClose} title={tr("صمّموا سوا", "Design it together")}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c.pineSoft, alignItems: "center", justifyContent: "center" }}><HeartHandshake size={22} color={c.pine} /></View>
        <T v="small" color="mute" style={{ flex: 1 }}>{tr("دز الرابط لشريكك: يفتح القطعة 2 ويصمّمها من جهازه ويرسلها. أول ما يرسلها تطلع عندك هنا وتكمل الطلب.", "Send the link to your partner: they open piece 2, design it on their phone and send it back. It shows up here and you finish the order.")}</T>
      </View>
      <Pressy testID="share-link" onPress={() => { void Clipboard.setStringAsync(href); setCopied(true); void Haptics.selectionAsync().catch(() => undefined); }} style={{ padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface }}>
        <T v="small" numberOfLines={2} style={{ writingDirection: "ltr", textAlign: "left" }}>{href}</T>
      </Pressy>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Button kind="outline" icon={copied ? Check : Copy} title={copied ? tr("انّسخ", "Copied") : tr("نسخ الرابط", "Copy link")} onPress={() => { void Clipboard.setStringAsync(href); setCopied(true); }} /></View>
        <View style={{ flex: 1 }}><Button icon={MessageCircle} title={tr("واتساب", "WhatsApp")} onPress={() => void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`).catch(() => undefined)} /></View>
      </View>
      <Button kind="ghost" icon={Share2} title={tr("مشاركة بطريقة ثانية", "Share another way")} onPress={() => void Share.share({ message: msg }).catch(() => undefined)} />
      <T v="caption" color="mute">{tr("الرابط يبقى ٣٠ يوم. تصميمك محفوظ هنا، ارجع له بأي وقت.", "The link lasts 30 days. Your design is kept here — come back to it any time.")}</T>
    </Sheet>
  );
}

/** Where a shared couple design stands, for each side. */
export function ShareBanner({ role, from, partnerDone, sent, onOpen }: { role: "owner" | "partner"; from: string | null; partnerDone: boolean; sent: boolean; onOpen: () => void }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const good = role === "partner" ? sent : partnerDone;
  const text = role === "partner"
    ? sent ? tr("وصل تصميمك! شريكك يشوفه هسه ويكمل الطلب. تكدر تعدّل وترسل مرة ثانية.", "Sent! Your partner sees it now and finishes the order. You can still change it and send again.")
      : tr(`${from ? `${from} يريدك` : "شريكك يريدك"} تصمّم القطعة 2. صمّمها واضغط «إرسال لشريكك».`, `${from ?? "Your partner"} wants you to design piece 2. Design it, then press “Send to your partner”.`)
    : partnerDone ? tr("وصل تصميم شريكك للقطعة 2 — شوفه وكمل الطلب.", "Your partner's piece 2 is here — have a look and finish the order.")
      : tr("بانتظار شريكك يصمّم القطعة 2…", "Waiting for your partner to design piece 2…");
  return (
    <Animated.View testID="share-banner" entering={FadeInDown} style={{ marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: good ? c.pineSoft : role === "partner" ? c.amberSoft : c.bone }}>
      {good ? <Check size={18} color={c.pine} /> : role === "partner" ? <HeartHandshake size={18} color={c.ink} /> : <Loader2 size={18} color={c.mute} />}
      <T v="small" style={{ flex: 1, color: good ? c.pine : c.ink }}>{text}</T>
      {role === "owner" ? <Pressy onPress={onOpen} style={{ paddingHorizontal: 8, height: 36, justifyContent: "center" }}><T v="label" style={{ textDecorationLine: "underline" }}>{tr("الرابط", "Link")}</T></Pressy> : null}
    </Animated.View>
  );
}
