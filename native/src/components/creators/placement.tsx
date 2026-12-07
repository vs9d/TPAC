import { useRef } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import { ImagePlus } from "lucide-react-native";
import { absolute, clampRect, resizeDesign, type Rect } from "@site/print-config";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Pressy } from "@/components/ui/pressy";

export interface Area { id: string; code: string; name_ar: string; name_en: string; x: number; y: number; width: number; height: number; max_width_cm: number; max_height_cm: number }
export interface View0 { id: string; code: string; name_ar: string; name_en: string; mockup_width: number; mockup_height: number; mockup_url: string | null; color_mockups: Record<string, { url: string }>; areas: Area[] }
export interface Draft { id?: string; key: string; area_id: string; artwork_url: string; artwork_path: string | null; artwork_width: number; artwork_height: number; x: number; y: number; width: number; height: number }

/** One artwork, moved with a finger and resized with two — always kept inside its print area (same rules as the website). */
function Piece({ d, area, view, box, selected, onSelect, onChange }: { d: Draft; area: Area; view: View0; box: { w: number; h: number }; selected: boolean; onSelect: () => void; onChange: (r: Rect) => void }) {
  const { c } = useTheme();
  const start = useRef<Rect>(d);
  const areaW = area.width * box.w;
  const areaH = area.height * box.h;
  const pan = Gesture.Pan().runOnJS(true).minDistance(2)
    .onBegin(() => { start.current = { x: d.x, y: d.y, width: d.width, height: d.height }; onSelect(); })
    .onUpdate((e) => onChange(clampRect({ ...start.current, x: start.current.x + e.translationX / areaW, y: start.current.y + e.translationY / areaH })));
  const pinch = Gesture.Pinch().runOnJS(true)
    .onBegin(() => { start.current = { x: d.x, y: d.y, width: d.width, height: d.height }; onSelect(); })
    .onUpdate((e) => onChange(resizeDesign(start.current, area, view, d.artwork_width, d.artwork_height, Math.max(0.05, start.current.width * e.scale))));
  const tap = Gesture.Tap().runOnJS(true).onEnd(() => { onSelect(); void Haptics.selectionAsync().catch(() => undefined); });
  const r = absolute(area, d);
  return (
    <GestureDetector gesture={Gesture.Simultaneous(pan, pinch, tap)}>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel="artwork"
        style={{ position: "absolute", left: r.x * box.w, top: r.y * box.h, width: r.width * box.w, height: r.height * box.h, borderWidth: selected ? 1.5 : 0, borderColor: c.amber, borderStyle: "dashed" }}
      >
        <Img src={d.artwork_url} contentFit="contain" style={{ width: "100%", height: "100%", backgroundColor: "transparent" }} />
      </View>
    </GestureDetector>
  );
}

/**
 * The garment as customers will see it: TPAC's mockup, its print areas, and the creator's artwork.
 * Positions are fractions (area of the mockup, artwork of the area), exactly what the website stores.
 */
export function Placement({ view, mockup, width, designs, selected, onSelect, onChange, onAdd }: {
  view: View0; mockup: string | null; width: number; designs: Draft[]; selected: string | null;
  onSelect: (key: string | null) => void; onChange: (key: string, r: Rect) => void; onAdd: (area: Area) => void;
}) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const box = { w: width, h: width * (view.mockup_height / view.mockup_width) };
  return (
    // positions are left/top fractions of the picture: never mirrored in Arabic
    <View style={{ width: box.w, height: box.h, direction: "ltr", backgroundColor: "#EFECE6", borderRadius: 18, overflow: "hidden" }}>
      <Pressy scale={1} onPress={() => onSelect(null)} style={StyleSheet.absoluteFill} accessibilityLabel={isAr ? "المعاينة" : "Preview"}>
        <Img src={mockup} contentFit="contain" style={{ width: "100%", height: "100%", backgroundColor: "transparent" }} />
      </Pressy>
      {view.areas.map((a) => {
        const has = designs.some((d) => d.area_id === a.id);
        return (
          <View key={a.id} pointerEvents={has ? "none" : "box-none"} style={{ position: "absolute", left: a.x * box.w, top: a.y * box.h, width: a.width * box.w, height: a.height * box.h, borderWidth: 1, borderStyle: "dashed", borderColor: has ? "rgba(227,150,60,0.55)" : "rgba(255,255,255,0.75)" }}>
            {!has ? (
              <Pressy testID={`add-${a.code}`} accessibilityLabel={isAr ? `ارفع تصميم على ${a.name_ar}` : `Upload artwork on ${a.name_en}`} onPress={() => onAdd(a)} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: "rgba(55,99,82,0.18)" }}>
                <ImagePlus size={a.width * box.w > 70 ? 22 : 14} color="#FFFFFF" />
                {a.width * box.w > 70 ? <T v="caption" center style={{ color: "#FFFFFF" }}>{isAr ? a.name_ar : a.name_en}</T> : null}
              </Pressy>
            ) : null}
          </View>
        );
      })}
      {designs.map((d) => {
        const a = view.areas.find((x) => x.id === d.area_id);
        return a ? <Piece key={d.key} d={d} area={a} view={view} box={box} selected={selected === d.key} onSelect={() => onSelect(d.key)} onChange={(r) => onChange(d.key, r)} /> : null;
      })}
      <View pointerEvents="none" style={{ position: "absolute", bottom: 8, start: 8, backgroundColor: c.overlay, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 }}>
        <T v="caption" style={{ color: "#FFF" }}>{isAr ? view.name_ar : view.name_en}</T>
      </View>
    </View>
  );
}
