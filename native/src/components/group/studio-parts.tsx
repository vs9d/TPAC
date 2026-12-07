import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { CalendarClock, Check, Minus, Plus, Users } from "lucide-react-native";
import { PLACEMENT_LABEL, type GroupTemplate } from "@site/group-template";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import type { PrintLocation } from "@/lib/studio/model";
import { Sheet } from "@/components/ui/sheet";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** A group order opened in the studio: each member designs their own piece on the organiser's template. */
export interface GroupCtx {
  code: string; title: string; organizer: string; garment: string; colorId: string | null;
  template: GroupTemplate; fixedUrls: Partial<Record<PrintLocation, string>>; sizes: string[];
  count: number; deadline: string | null; idea: string | null;
}
export interface GroupJoinValue { name: string; size: string; qty: number; note: string }

/** What this group is and what the member adds (above the piece). */
export function GroupHeader({ group }: { group: GroupCtx }) {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const m = group.template.member;
  const where = PLACEMENT_LABEL[m.placement][isAr ? 0 : 1];
  return (
    <Animated.View entering={FadeInDown} style={{ marginHorizontal: 16, marginTop: 12, padding: 16, borderRadius: radius.xl, backgroundColor: c.ink, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Users size={15} color={c.amber} />
        <T v="caption" style={{ color: c.amber }}>{tr(`طلب جماعي · ينظمه ${group.organizer}`, `Group order · organised by ${group.organizer}`)}</T>
      </View>
      <T v="title" style={{ color: c.bg }}>{group.title}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <View style={{ paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.12)", flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Users size={13} color={c.bg} /><T v="caption" style={{ color: c.bg }}>{tr(`${group.count} قطعة لحد هسه`, `${group.count} pieces so far`)}</T>
        </View>
        {group.deadline ? (
          <View style={{ paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.12)", flexDirection: "row", alignItems: "center", gap: 5 }}>
            <CalendarClock size={13} color={c.bg} /><T v="caption" style={{ color: c.bg }}>{tr("آخر موعد:", "Until")} {formatDate(group.deadline, locale)}</T>
          </View>
        ) : null}
      </View>
      {group.idea ? <T v="small" style={{ color: "rgba(255,255,255,0.7)" }}>{group.idea}</T> : null}
      <T v="small" style={{ color: "rgba(255,255,255,0.85)" }}>
        {m.kind === "name"
          ? tr(`اسمك ينطبع على ${where}: اضغط مرتين على «اسمك» بالقطعة واكتب اسمك، وتكدر تحركه وتكبّره. تكدر هم تضيف كتابة أو صورة.`, `Your name goes on the ${where.toLowerCase()}: double-tap “YOUR NAME” on the piece and type yours; move and resize it, and add text or images too.`)
          : m.kind === "design"
            ? tr(`ضيف تصميمك على ${where} — ارفع صورة أو اكتب، وحرّكه وكبّره براحتك.`, `Add your design on the ${where.toLowerCase()} — upload an image or write, then move and resize it.`)
            : tr("التصميم جاهز من المنظّم. تكدر تضيف كتابة أو صورة إذا تحب، واختار قياسك.", "The organiser's design is ready. Add text or an image if you like, then pick your size.")}
      </T>
    </Animated.View>
  );
}

/** The bottom bar in a group order. */
export function GroupBar({ group, joined, busy, onJoin }: { group: GroupCtx; joined: boolean; busy: boolean; onJoin: () => void }) {
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  return (
    <>
      <View style={{ flex: 1 }}>
        <T v="caption" color="mute">{tr("طلب جماعي", "Group order")}</T>
        <T v="label" numberOfLines={1}>{group.title}</T>
      </View>
      <Button testID="group-join" icon={Check} title={joined ? tr("تم تسجيلك ✓", "You're on the list ✓") : tr("سجّلني بالطلب", "Add me to the order")} loading={busy} onPress={onJoin} />
    </>
  );
}

/** Who you are and your size — the design is on the piece. */
export function GroupJoinSheet({ open, onClose, group, value, onChange, busy, joined, onSubmit, onAgain }: {
  open: boolean; onClose: () => void; group: GroupCtx; value: GroupJoinValue; onChange: (v: GroupJoinValue) => void;
  busy: boolean; joined: string | null; onSubmit: () => void; onAgain: () => void;
}) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const set = (p: Partial<GroupJoinValue>) => onChange({ ...value, ...p });
  const [tried, setTried] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title={joined ? undefined : tr("سجّل بالطلب", "Join the order")}
      footer={joined ? <Button kind="outline" title={tr("سجّل شخص ثاني", "Add someone else")} onPress={onAgain} />
        : <Button testID="group-submit" icon={Check} title={tr("سجّلني", "Add me")} loading={busy} onPress={() => { setTried(true); onSubmit(); }} />}>
      {joined ? (
        <Animated.View entering={FadeIn} style={{ alignItems: "center", gap: 10, paddingVertical: 18 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.pineSoft, alignItems: "center", justifyContent: "center" }}><Check size={30} color={c.pine} /></View>
          <T v="title" testID="group-joined">{tr(`تم تسجيلك يا ${joined} 🎉`, `You're on the list, ${joined} 🎉`)}</T>
          <T v="small" color="mute" style={{ textAlign: "center" }}>{tr("المنظّم يشوف قطعتك ويكمل الطلب.", "The organiser sees your piece and completes the order.")}</T>
        </Animated.View>
      ) : (
        <>
          <Input testID="group-name" label={tr("اسمك", "Your name")} value={value.name} maxLength={80} autoComplete="name" onChangeText={(name) => set({ name })}
            error={tried && value.name.trim().length < 2 ? tr("اكتب اسمك", "Write your name") : null} />
          <View style={{ gap: 8 }}>
            <T v="label">{tr("قياسك", "Your size")}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {group.sizes.map((s) => {
                const on = value.size === s;
                return (
                  <Pressy key={s} testID={`group-size-${s}`} accessibilityState={{ selected: on }} onPress={() => set({ size: s })}
                    style={{ minWidth: 58, height: 46, paddingHorizontal: 10, borderRadius: radius.md, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : c.surface }}>
                    <T v="label" style={{ color: on ? c.bg : c.ink }}>{s}</T>
                  </Pressy>
                );
              })}
            </View>
            {tried && !value.size ? <T v="caption" style={{ color: c.danger }}>{tr("اختار قياسك", "Pick your size")}</T> : null}
            <Pressy onPress={() => { onClose(); router.push("/size-finder"); }}><T v="caption" style={{ textDecorationLine: "underline" }}>{tr("ما تعرف قياسك؟", "Not sure of your size?")}</T></Pressy>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <T v="label">{tr("العدد", "Pieces")}</T>
            <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.line, borderRadius: 99 }}>
              <Pressy accessibilityLabel="-" onPress={() => set({ qty: Math.max(1, value.qty - 1) })} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Minus size={16} color={c.ink} /></Pressy>
              <T v="label" style={{ width: 28, textAlign: "center" }}>{value.qty}</T>
              <Pressy accessibilityLabel="+" onPress={() => set({ qty: Math.min(20, value.qty + 1) })} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Plus size={16} color={c.ink} /></Pressy>
            </View>
          </View>
          <Input label={tr("ملاحظة (اختياري)", "Note (optional)")} value={value.note} maxLength={200} onChangeText={(note) => set({ note })} />
        </>
      )}
    </Sheet>
  );
}
