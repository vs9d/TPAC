import { useEffect, useRef, useState, type ComponentType } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import {
  AlignCenter, AlignHorizontalJustifyCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, ArrowDownToLine, ArrowUpToLine, Bold, Contrast, Copy,
  FlipHorizontal2, Italic, Lock, LockOpen, Minus, Palette, PenLine, Plus, RotateCw, SunDim, Trash2, Type, Underline, type LucideProps,
} from "lucide-react-native";
import { PRINT_COLORS } from "@site/design-assets";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { STUDIO_FONTS, familyOf, loadFont, isFontLoaded, fontByLabel, weightOf } from "@/lib/studio/fonts";
import { TEXT_PRESETS_UI } from "@/lib/studio/build";
import { autoInk, constrain, dpiOf, isArabic, sizeCm, type Obj, type PrintArea } from "@/lib/studio/model";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

type Icon = ComponentType<LucideProps>;
type Panel = null | "text" | "font" | "color" | "stroke" | "size" | "more";

function Tool({ icon: I, label, onPress, danger, active, testID }: { icon: Icon; label: string; onPress: () => void; danger?: boolean; active?: boolean; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressy testID={testID} accessibilityLabel={label} onPress={() => { void Haptics.selectionAsync().catch(() => undefined); onPress(); }} style={{ alignItems: "center", gap: 4, minWidth: 58, paddingVertical: 4 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: active ? c.ink : danger ? c.dangerSoft : c.bone }}>
        <I size={20} color={active ? c.bg : danger ? c.danger : c.ink} />
      </View>
      <T v="caption" numberOfLines={1} style={{ color: danger ? c.danger : c.ink }}>{label}</T>
    </Pressy>
  );
}

export function Swatches({ value, onPick, allowNone, noneLabel }: { value: string | null | undefined; onPick: (hex: string | null) => void; allowNone?: boolean; noneLabel?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {allowNone ? (
        <Pressy accessibilityLabel={noneLabel} onPress={() => onPick(null)} style={[s.sw, { borderColor: !value ? c.ink : c.line, backgroundColor: c.surface }]}>
          <View style={{ width: 26, height: 2, backgroundColor: c.danger, transform: [{ rotate: "45deg" }] }} />
        </Pressy>
      ) : null}
      {PRINT_COLORS.map((hex) => (
        <Pressy key={hex} accessibilityLabel={hex} onPress={() => { onPick(hex); void Haptics.selectionAsync().catch(() => undefined); }}
          style={[s.sw, { backgroundColor: hex, borderColor: value?.toUpperCase() === hex.toUpperCase() ? c.amber : c.line, borderWidth: value?.toUpperCase() === hex.toUpperCase() ? 3 : 1 }]} />
      ))}
    </View>
  );
}

function Stepper({ label, value, onChange, step, min, max, unit }: { label: string; value: number; onChange: (v: number) => void; step: number; min: number; max: number; unit?: string }) {
  const { c } = useTheme();
  const set = (v: number) => { onChange(Math.max(min, Math.min(max, Math.round(v * 100) / 100))); void Haptics.selectionAsync().catch(() => undefined); };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <T v="label" style={{ flex: 1 }}>{label}</T>
      <Pressy accessibilityLabel="−" onPress={() => set(value - step)} style={[s.step, { borderColor: c.line }]}><Minus size={18} color={c.ink} /></Pressy>
      <T v="label" style={{ minWidth: 64, textAlign: "center", writingDirection: "ltr" }}>{`${Number.isInteger(value) ? value : value.toFixed(1)}${unit ?? ""}`}</T>
      <Pressy accessibilityLabel="+" onPress={() => set(value + step)} style={[s.step, { borderColor: c.line }]}><Plus size={18} color={c.ink} /></Pressy>
    </View>
  );
}

/**
 * The contextual tool strip for the selected element (the website's Inspector): edit, font, colour, outline,
 * size in cm, alignment, rotate, flip, centre, duplicate, order, lock, delete — each opening a native sheet.
 */
export function Inspector({ o, area, garmentHex, minDpi, onPatch, onDuplicate, onDelete, onOrder, onDone, editSignal = 0 }: {
  o: Obj; area: PrintArea; garmentHex: string; minDpi: number; editSignal?: number;
  onPatch: (p: Partial<Obj>) => void; onDuplicate: () => void; onDelete: () => void; onOrder: (d: "up" | "down") => void; onDone: () => void;
}) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [panel, setPanel] = useState<Panel>(null);
  const [draft, setDraft] = useState(o.text ?? "");
  // a double-tap on the text opens its editor straight away
  const lastSignal = useRef(editSignal);
  useEffect(() => {
    if (editSignal !== lastSignal.current && o.kind === "text") { setDraft(o.text ?? ""); setPanel("text"); }
    lastSignal.current = editSignal;
  }, [editSignal, o.kind, o.text]);
  const cm = sizeCm(o, area);
  const dpi = dpiOf(o, area);
  /** applies a change and keeps the element inside its print area */
  const apply = (p: Partial<Obj>) => {
    const next = constrain({ ...o, ...p }, area);
    onPatch({ ...p, left: next.left, top: next.top, scale: next.scale });
  };
  const setWidthCm = (w: number) => apply({ scale: o.scale * (w / Math.max(0.1, cm.w)) });
  const font = fontByLabel(o.font);
  const kind = o.kind === "text" ? tr("نص", "Text") : o.kind === "shape" ? tr("شكل", "Shape") : tr("صورة", "Image");

  return (
    <Animated.View entering={FadeInDown.duration(200)} exiting={FadeOutDown.duration(150)} style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16 }}>
        <T v="label" style={{ flex: 1 }}>{tr(`تعديل ال${kind}`, `Edit ${kind.toLowerCase()}`)} · <T v="small" color="mute" style={{ writingDirection: "ltr" }}>{`${cm.w.toFixed(1)}×${cm.h.toFixed(1)} ${tr("سم", "cm")}`}</T></T>
        <Pressy testID="insp-done" onPress={onDone} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: c.ink, justifyContent: "center" }}><T v="label" style={{ color: c.bg }}>{tr("تم", "Done")}</T></Pressy>
      </View>
      {dpi !== null && !o.svg ? (
        <View style={{ marginHorizontal: 16, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.md, backgroundColor: dpi >= minDpi ? c.pineSoft : c.amberSoft }}>
          <T v="caption">{dpi >= minDpi ? tr(`دقة ممتازة للطباعة (${dpi} DPI)`, `Great print resolution (${dpi} DPI)`) : tr(`دقتها ${dpi} DPI فقط وقد تطلع مموّهة — صغّرها أو ارفع صورة أوضح (${minDpi}+)`, `Only ${dpi} DPI — may print soft; make it smaller or upload a sharper image (${minDpi}+)`)}</T>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4, paddingHorizontal: 12 }}>
        {o.kind === "text" ? (
          <>
            <Tool testID="insp-text" icon={PenLine} label={tr("الكتابة", "Text")} onPress={() => { setDraft(o.text ?? ""); setPanel("text"); }} />
            <Tool icon={Type} label={tr("الخط", "Font")} onPress={() => setPanel("font")} />
          </>
        ) : null}
        {o.kind !== "image" ? <Tool testID="insp-color" icon={Palette} label={tr("اللون", "Colour")} onPress={() => setPanel("color")} /> : null}
        {o.kind === "text" ? <Tool icon={Contrast} label={tr("الحد", "Outline")} onPress={() => setPanel("stroke")} /> : null}
        <Tool icon={SunDim} label={tr("الحجم", "Size")} onPress={() => setPanel("size")} />
        <Tool icon={RotateCw} label={tr("تدوير ٩٠°", "Rotate 90°")} onPress={() => apply({ angle: ((Math.round(o.angle / 90) * 90 + 90) % 360) })} />
        <Tool icon={FlipHorizontal2} label={tr("قلب", "Flip")} onPress={() => onPatch({ flipX: !o.flipX })} />
        <Tool icon={AlignHorizontalJustifyCenter} label={tr("توسيط", "Centre")} onPress={() => apply({ left: area.x + area.width / 2 })} />
        <Tool icon={AlignVerticalJustifyCenter} label={tr("وسط عمودي", "Middle")} onPress={() => apply({ top: area.y + area.height / 2 })} />
        <Tool icon={Copy} label={tr("تكرار", "Duplicate")} onPress={onDuplicate} />
        <Tool icon={ArrowUpToLine} label={tr("للأمام", "Forward")} onPress={() => onOrder("up")} />
        <Tool icon={ArrowDownToLine} label={tr("للخلف", "Backward")} onPress={() => onOrder("down")} />
        <Tool icon={o.locked ? LockOpen : Lock} label={o.locked ? tr("فك القفل", "Unlock") : tr("قفل", "Lock")} active={o.locked} onPress={() => onPatch({ locked: !o.locked })} />
        {!o.groupName ? <Tool testID="insp-delete" icon={Trash2} label={tr("حذف", "Delete")} danger onPress={onDelete} /> : null}
      </ScrollView>

      <Sheet open={panel === "text"} onClose={() => setPanel(null)} title={tr("تعديل النص", "Edit text")}
        footer={<Button testID="text-save" title={tr("تم", "Done")} onPress={() => { const t = draft.trim().slice(0, 200); if (t) apply({ text: t, charSpacing: isArabic(t) ? 0 : o.charSpacing }); setPanel(null); }} />}>
        <TextInput testID="text-input" value={draft} onChangeText={setDraft} multiline autoFocus maxLength={200} placeholder={tr("اكتب هنا", "Type here")} placeholderTextColor={c.mute}
          style={{ minHeight: 90, borderWidth: 1, borderColor: c.line, borderRadius: radius.md, padding: 14, fontSize: 20, color: c.ink, backgroundColor: c.surface, textAlign: isArabic(draft) ? "right" : "left", textAlignVertical: "top", outlineWidth: 0 } as object} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          {([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]] as const).map(([a, I]) => (
            <Pressy key={a} accessibilityLabel={a} onPress={() => onPatch({ align: a })} style={[s.seg, { backgroundColor: (o.align ?? "center") === a ? c.ink : c.bone }]}><I size={18} color={(o.align ?? "center") === a ? c.bg : c.ink} /></Pressy>
          ))}
          <Pressy accessibilityLabel="bold" disabled={font.weights === 1} onPress={() => { const w = o.weight === 700 ? 400 : 700; void loadFont(font.label, w).then(() => onPatch({ weight: w })); }} style={[s.seg, { backgroundColor: o.weight === 700 ? c.ink : c.bone, opacity: font.weights === 1 ? 0.4 : 1 }]}><Bold size={18} color={o.weight === 700 ? c.bg : c.ink} /></Pressy>
          <Pressy accessibilityLabel="italic" onPress={() => onPatch({ italic: !o.italic })} style={[s.seg, { backgroundColor: o.italic ? c.ink : c.bone }]}><Italic size={18} color={o.italic ? c.bg : c.ink} /></Pressy>
          <Pressy accessibilityLabel="underline" onPress={() => onPatch({ underline: !o.underline })} style={[s.seg, { backgroundColor: o.underline ? c.ink : c.bone }]}><Underline size={18} color={o.underline ? c.bg : c.ink} /></Pressy>
        </View>
        <T v="label">{tr("نمط جاهز", "Quick style")}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {TEXT_PRESETS_UI.map((p) => {
            const f = fontByLabel(p.font);
            const w = weightOf(f, p.weight);
            const fam = isFontLoaded(f.label, w) ? familyOf(f.label, w) : undefined;
            return (
              <Pressy key={p.id} onPress={async () => {
                await loadFont(f.label, w);
                const ink = autoInk(garmentHex);
                const fill = p.fill === "auto" ? ink : p.fill;
                apply({ font: f.label, weight: w, fill: fill ?? null, stroke: p.stroke ? (p.stroke === "auto" ? ink : p.stroke) : null, strokeWidth: p.strokeWidth ?? 0, charSpacing: isArabic(o.text ?? "") ? 0 : p.charSpacing ?? 0 });
              }} style={{ paddingHorizontal: 12, height: 40, borderRadius: radius.pill, borderWidth: 1, borderColor: o.font === f.label ? c.ink : c.line, justifyContent: "center", backgroundColor: c.surface }}>
                <T style={{ fontFamily: fam, fontSize: 15 }}>{isAr ? p.ar : p.en}</T>
              </Pressy>
            );
          })}
        </View>
      </Sheet>

      <Sheet open={panel === "font"} onClose={() => setPanel(null)} title={tr("الخط", "Font")}>
        {(["arabic", "latin"] as const).map((g) => (
          <View key={g} style={{ gap: 8 }}>
            <T v="caption" color="mute">{g === "arabic" ? tr("خطوط عربية", "Arabic fonts") : tr("خطوط إنجليزية", "Latin fonts")}</T>
            {STUDIO_FONTS.filter((f) => f.group === g).map((f) => <FontRow key={f.label} label={f.label} labelAr={f.labelAr} sample={o.text ?? ""} active={o.font === f.label} isAr={isAr}
              onPick={async () => { const w = weightOf(f, o.weight); await loadFont(f.label, w); apply({ font: f.label, weight: w }); }} />)}
          </View>
        ))}
      </Sheet>

      <Sheet open={panel === "color"} onClose={() => setPanel(null)} title={tr("اللون", "Colour")}>
        <Swatches value={o.fill} onPick={(hex) => onPatch({ fill: hex ?? autoInk(garmentHex) })} />
        {o.kind === "shape" ? (
          <>
            <T v="label">{tr("الحد الخارجي", "Outline")}</T>
            <Swatches value={o.stroke} allowNone noneLabel={tr("بدون", "None")} onPick={(hex) => onPatch({ stroke: hex, strokeWidth: hex ? Math.max(2, o.strokeWidth ?? 0) : 0 })} />
          </>
        ) : null}
      </Sheet>

      <Sheet open={panel === "stroke"} onClose={() => setPanel(null)} title={tr("الحد الخارجي", "Outline")}>
        <Swatches value={o.stroke} allowNone noneLabel={tr("بدون", "None")} onPick={(hex) => onPatch({ stroke: hex, strokeWidth: hex ? Math.max(2, o.strokeWidth ?? 0) : 0, ...(hex ? {} : { fill: o.fill ?? autoInk(garmentHex) }) })} />
        {o.stroke ? <Stepper label={tr("سماكة الحد", "Thickness")} value={o.strokeWidth ?? 0} step={1} min={1} max={12} onChange={(v) => onPatch({ strokeWidth: v })} /> : null}
        {o.stroke ? (
          <Pressy onPress={() => onPatch({ fill: o.fill ? null : autoInk(garmentHex) })} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: !o.fill ? c.ink : c.line }}>
            <T v="label" style={{ flex: 1 }}>{tr("تفريغ النص (خطوط فقط)", "Outline only (hollow letters)")}</T>
            <T v="caption" color="mute">{!o.fill ? tr("مفعّل", "On") : tr("لا", "Off")}</T>
          </Pressy>
        ) : null}
      </Sheet>

      <Sheet open={panel === "size"} onClose={() => setPanel(null)} title={tr("الحجم والتنسيق", "Size & layout")}>
        <Stepper label={tr("العرض", "Width")} unit={tr(" سم", " cm")} value={Math.round(cm.w * 10) / 10} step={0.5} min={1} max={Math.floor(area.cm.width)} onChange={setWidthCm} />
        {o.kind === "text" ? <Stepper label={tr("تباعد الأسطر", "Line spacing")} value={o.lineHeight ?? 1.16} step={0.1} min={0.6} max={3} onChange={(v) => apply({ lineHeight: v })} /> : null}
        {o.kind === "text" && !isArabic(o.text ?? "") ? <Stepper label={tr("تباعد الحروف", "Letter spacing")} value={o.charSpacing ?? 0} step={50} min={-100} max={1000} onChange={(v) => apply({ charSpacing: v })} /> : null}
        <Stepper label={tr("الشفافية", "Opacity")} unit="%" value={Math.round((o.opacity ?? 1) * 100)} step={10} min={10} max={100} onChange={(v) => onPatch({ opacity: v / 100 })} />
        <Stepper label={tr("التدوير", "Rotation")} unit="°" value={Math.round(o.angle)} step={5} min={-180} max={180} onChange={(v) => apply({ angle: v })} />
        {o.kind === "image" && !o.svg ? (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressy onPress={() => onPatch({ filters: { ...o.filters, grayscale: !o.filters?.grayscale } })} style={[s.pill, { borderColor: o.filters?.grayscale ? c.ink : c.line, backgroundColor: o.filters?.grayscale ? c.ink : c.surface }]}>
              <T v="label" style={{ color: o.filters?.grayscale ? c.bg : c.ink }}>{tr("أبيض وأسود", "Black & white")}</T>
            </Pressy>
            <Pressy onPress={() => onPatch({ filters: { ...o.filters, invert: !o.filters?.invert } })} style={[s.pill, { borderColor: o.filters?.invert ? c.ink : c.line, backgroundColor: o.filters?.invert ? c.ink : c.surface }]}>
              <T v="label" style={{ color: o.filters?.invert ? c.bg : c.ink }}>{tr("عكس الألوان", "Invert")}</T>
            </Pressy>
          </View>
        ) : null}
        <T v="caption" color="mute">{tr(`أقصى حجم لهذا المكان ${area.cm.width}×${area.cm.height} سم`, `This placement prints up to ${area.cm.width}×${area.cm.height} cm`)}</T>
      </Sheet>
    </Animated.View>
  );
}

function FontRow({ label, labelAr, sample, active, isAr, onPick }: { label: string; labelAr?: string; sample: string; active: boolean; isAr: boolean; onPick: () => void }) {
  const { c } = useTheme();
  const [ready, setReady] = useState(isFontLoaded(label, 400));
  if (!ready) void loadFont(label, 400).then(() => setReady(true));
  return (
    <Pressy onPress={onPick} accessibilityState={{ selected: active }} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, height: 56, borderRadius: radius.md, borderWidth: active ? 2 : 1, borderColor: active ? c.ink : c.line, backgroundColor: c.surface }}>
      <T numberOfLines={1} style={{ flex: 1, fontFamily: ready ? familyOf(label, 400) : undefined, fontSize: 20 }}>{sample.slice(0, 24) || (isAr && labelAr ? labelAr : label)}</T>
      <T v="caption" color="mute">{isAr && labelAr ? labelAr : label}</T>
    </Pressy>
  );
}

const s = StyleSheet.create({
  sw: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  step: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  seg: { flex: 1, height: 42, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  pill: { flex: 1, height: 44, borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
