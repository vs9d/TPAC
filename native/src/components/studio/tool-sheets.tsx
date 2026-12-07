import { useState } from "react";
import { TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { ArrowDownToLine, ArrowUpToLine, Barcode, Eye, EyeOff, Image as ImageIcon, Lock, LockOpen, QrCode, Shapes, Trash2, Type } from "lucide-react-native";
import { SHAPES } from "@site/design-assets";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { familyOf, fontByLabel, isFontLoaded, loadFont, weightOf } from "@/lib/studio/fonts";
import { TEMPLATES, TEXT_PRESETS_UI } from "@/lib/studio/build";
import { pathBox, type Obj } from "@/lib/studio/model";
import { Sheet } from "@/components/ui/sheet";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Button } from "@/components/ui/button";

function useInput() {
  const { c } = useTheme();
  const { isAr } = useI18n();
  return { borderWidth: 1, borderColor: c.line, borderRadius: radius.md, padding: 14, fontSize: 18, color: c.ink, backgroundColor: c.surface, outlineWidth: 0, textAlign: isAr ? "right" : "left" } as object;
}

/** "Write your word": what to write + a look for it. */
export function TextSheet({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (text: string, preset: string) => void }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [text, setText] = useState("");
  const [preset, setPreset] = useState(isAr ? "kufi" : "impact");
  const input = useInput();
  const p = TEXT_PRESETS_UI.find((x) => x.id === preset)!;
  const f = fontByLabel(p.font);
  const w = weightOf(f, p.weight);
  const [, force] = useState(0);
  if (!isFontLoaded(f.label, w)) void loadFont(f.label, w).then(() => force((n) => n + 1));
  return (
    <Sheet open={open} onClose={onClose} title={tr("اكتب كلمتك", "Write your word")}
      footer={<Button testID="text-add" title={tr("أضف على القطعة", "Add to the piece")} disabled={!text.trim()} onPress={() => { onAdd(text.trim().slice(0, 200), preset); setText(""); }} />}>
      <T v="small" color="mute">{tr("اسم، عبارة، تاريخ أو رقم — بالعربي أو الإنجليزي.", "A name, phrase, date or number — Arabic or English.")}</T>
      <TextInput testID="text-new" value={text} onChangeText={setText} autoFocus multiline maxLength={200} placeholder={tr("مثال: بغداد ٢٠٢٦", "e.g. Baghdad 2026")} placeholderTextColor={c.mute} style={[input, { minHeight: 70 }] as object} />
      <View style={{ backgroundColor: c.bar, borderRadius: radius.lg, minHeight: 90, alignItems: "center", justifyContent: "center", padding: 12 }}>
        <T style={{ fontFamily: isFontLoaded(f.label, w) ? familyOf(f.label, w) : undefined, fontSize: 30, color: p.fill === null ? "transparent" : "#FFFFFF", textShadowColor: p.stroke ? (p.stroke === "auto" ? "#FFFFFF" : p.stroke) : undefined, textShadowRadius: p.stroke ? 2 : 0 }}>
          {(p.upper ? (text || tr("اكتب هنا", "Type here")).toUpperCase() : text || tr("اكتب هنا", "Type here"))}
        </T>
      </View>
      <T v="label">{tr("اختر شكل الخط", "Pick a style")}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {TEXT_PRESETS_UI.map((x) => {
          const ff = fontByLabel(x.font);
          const ww = weightOf(ff, x.weight);
          return (
            <Pressy key={x.id} testID={`preset-${x.id}`} onPress={() => { setPreset(x.id); void loadFont(ff.label, ww).then(() => force((n) => n + 1)); }}
              style={{ paddingHorizontal: 14, height: 42, borderRadius: radius.pill, borderWidth: preset === x.id ? 2 : 1, borderColor: preset === x.id ? c.ink : c.line, justifyContent: "center", backgroundColor: c.surface }}>
              <T style={{ fontFamily: isFontLoaded(ff.label, ww) ? familyOf(ff.label, ww) : undefined, fontSize: 15 }}>{isAr ? x.ar : x.en}</T>
            </Pressy>
          );
        })}
      </View>
    </Sheet>
  );
}

const SHAPE_GROUPS: [string, string, string][] = [["love", "حب", "Love"], ["cute", "لطيفة", "Cute"], ["stars", "نجوم", "Stars"], ["symbols", "رموز", "Symbols"], ["basic", "أساسية", "Basic"], ["lines", "خطوط", "Lines"]];

export function ShapesSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (id: string) => void }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  return (
    <Sheet open={open} onClose={onClose} title={isAr ? "أشكال ورموز" : "Shapes & symbols"}>
      <T v="small" color="mute">{isAr ? "اضغط على أي شكل وغيّر لونه وحجمه بعدها." : "Tap a shape, then change its colour and size."}</T>
      {SHAPE_GROUPS.filter(([g]) => SHAPES.some((s) => s.group === g)).map(([g, ar, en]) => (
        <View key={g} style={{ gap: 8 }}>
          <T v="caption" color="mute">{isAr ? ar : en}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {SHAPES.filter((s) => s.group === g).map((s) => {
              const b = pathBox(s.path);
              return (
                <Pressy key={s.id} testID={`shape-${s.id}`} accessibilityLabel={isAr ? s.ar : s.en} onPress={() => onPick(s.id)} style={{ width: 62, height: 62, borderRadius: radius.md, backgroundColor: c.bone, alignItems: "center", justifyContent: "center" }}>
                  <Svg width={38} height={38} viewBox={`${b.x} ${b.y} ${b.width} ${b.height}`}><Path d={s.path} fill={c.ink} fillRule={s.evenodd ? "evenodd" : "nonzero"} /></Svg>
                </Pressy>
              );
            })}
          </View>
        </View>
      ))}
    </Sheet>
  );
}

export function IdeasSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (id: string) => void }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const groups: [string | undefined, string, string][] = [["couple", "للمرتبطين 💞 — قطعتين سوة", "For couples 💞 — two pieces"], ["gift", "هدايا وكلمات وتواريخ", "Gifts, words & dates"], [undefined, "أفكار عامة", "General ideas"]];
  return (
    <Sheet open={open} onClose={onClose} title={isAr ? "أفكار جاهزة" : "Ready ideas"}>
      <T v="small" color="mute">{isAr ? "اختر فكرة وبعدها عدّل الكلام مثل ما تحب." : "Pick an idea, then change the words as you like."}</T>
      {groups.map(([g, ar, en]) => {
        const list = TEMPLATES.filter((t) => t.group === g);
        if (!list.length) return null;
        return (
          <View key={g ?? "general"} style={{ gap: 8 }}>
            <T v="caption" color="mute">{isAr ? ar : en}</T>
            {list.map((t) => (
              <Pressy key={t.id} testID={`idea-${t.id}`} onPress={() => onPick(t.id)} style={{ padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, gap: 2 }}>
                <T v="label">{isAr ? t.ar : t.en}</T>
                <T v="caption" color="mute">{isAr ? t.hint_ar : t.hint_en}</T>
              </Pressy>
            ))}
          </View>
        );
      })}
    </Sheet>
  );
}

export function CodeSheet({ open, onClose, onAdd, busy }: { open: boolean; onClose: () => void; onAdd: (kind: "qr" | "barcode", text: string) => void; busy: boolean }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const [text, setText] = useState("");
  const input = useInput();
  return (
    <Sheet open={open} onClose={onClose} title={isAr ? "باركود أو رمز QR" : "Barcode or QR code"}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><Button testID="code-barcode" kind="outline" icon={Barcode} title={isAr ? "باركود" : "Barcode"} disabled={!text.trim() || busy} onPress={() => onAdd("barcode", text)} /></View>
          <View style={{ flex: 1 }}><Button testID="code-qr" icon={QrCode} loading={busy} title={isAr ? "رمز QR" : "QR code"} disabled={!text.trim()} onPress={() => onAdd("qr", text)} /></View>
        </View>
      }>
      <T v="small" color="mute">{isAr ? "اكتب تاريخ، اسم، رقم، أو رابط (مثلاً حساب إنستغرام أو أغنيتكم)." : "Type a date, name, number, or a link (your Instagram, your song…)."}</T>
      <TextInput testID="code-text" value={text} onChangeText={setText} autoCapitalize="none" placeholder={isAr ? "مثلاً: 20.09.2020 أو instagram.com/…" : "e.g. 20.09.2020 or instagram.com/…"} placeholderTextColor={c.mute} style={[input, { writingDirection: "ltr", textAlign: "left" }] as object} />
      <T v="caption" color="mute">{isAr ? "الباركود يقبل الأحرف الإنجليزية والأرقام. الـ QR يقبل أي نص أو رابط." : "Barcodes take English letters and digits. QR codes take any text or link."}</T>
    </Sheet>
  );
}

export function LayersSheet({ open, onClose, objs, names, onSelect, onToggle, onOrder, onDelete, onClear }: {
  open: boolean; onClose: () => void; objs: Obj[]; names: Record<string, string>;
  onSelect: (o: Obj) => void; onToggle: (o: Obj, k: "hidden" | "locked") => void; onOrder: (o: Obj, d: "up" | "down") => void; onDelete: (o: Obj) => void; onClear: () => void;
}) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const label = (o: Obj) => (o.kind === "text" ? (o.text ?? "").replace(/\s+/g, " ").slice(0, 28) || tr("نص", "Text") : o.kind === "shape" ? (isAr ? SHAPES.find((s) => s.id === o.shape_id)?.ar : SHAPES.find((s) => s.id === o.shape_id)?.en) ?? tr("شكل", "Shape") : o.label ?? tr("صورة", "Image"));
  const Icon = (o: Obj) => (o.kind === "text" ? Type : o.kind === "shape" ? Shapes : ImageIcon);
  const btn = { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: c.bone } as const;
  return (
    <Sheet open={open} onClose={onClose} title={tr("عناصر التصميم", "Design elements")}
      footer={objs.some((o) => !o.groupName) ? <Button kind="outline" icon={Trash2} title={tr("مسح كل التصميم", "Clear the whole design")} onPress={onClear} /> : undefined}>
      {!objs.length ? <T color="mute">{tr("ما في عناصر بعد.", "Nothing here yet.")}</T> : null}
      {[...objs].reverse().map((o) => {
        const I = Icon(o);
        return (
          <View key={o.id} style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 8, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, opacity: o.hidden ? 0.55 : 1 }}>
            <Pressy onPress={() => onSelect(o)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={btn}><I size={17} color={c.ink} /></View>
              <View style={{ flex: 1 }}>
                <T v="label" numberOfLines={1}>{label(o)}</T>
                <T v="caption" color="mute">{names[o.location] ?? o.location}</T>
              </View>
            </Pressy>
            <Pressy accessibilityLabel={tr("للأمام", "Forward")} onPress={() => onOrder(o, "up")} style={btn}><ArrowUpToLine size={16} color={c.ink} /></Pressy>
            <Pressy accessibilityLabel={tr("للخلف", "Backward")} onPress={() => onOrder(o, "down")} style={btn}><ArrowDownToLine size={16} color={c.ink} /></Pressy>
            <Pressy accessibilityLabel={o.hidden ? tr("إظهار", "Show") : tr("إخفاء", "Hide")} onPress={() => onToggle(o, "hidden")} style={btn}>{o.hidden ? <EyeOff size={16} color={c.ink} /> : <Eye size={16} color={c.ink} />}</Pressy>
            <Pressy accessibilityLabel={o.locked ? tr("فك القفل", "Unlock") : tr("قفل", "Lock")} onPress={() => onToggle(o, "locked")} style={btn}>{o.locked ? <Lock size={16} color={c.ink} /> : <LockOpen size={16} color={c.ink} />}</Pressy>
            {!o.groupName ? <Pressy accessibilityLabel={tr("حذف", "Delete")} onPress={() => onDelete(o)} style={[btn, { backgroundColor: c.dangerSoft }]}><Trash2 size={16} color={c.danger} /></Pressy> : null}
          </View>
        );
      })}
    </Sheet>
  );
}
