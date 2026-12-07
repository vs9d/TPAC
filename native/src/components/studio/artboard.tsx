import { forwardRef, memo, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View, type HostInstance } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, Easing } from "react-native-reanimated";
import Svg, { Path, SvgXml, Text as SvgText } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { Img } from "@/components/ui/img";
import { fontByLabel, familyOf, isFontLoaded, loadFont } from "@/lib/studio/fonts";
import {
  ARTBOARD, constrain, fitInArtboard, garmentSvg, isArabic, luminance, pathBox, podAreas, podPhoto, shapeDef, viewOf,
  type GarmentType, type Obj, type PodTemplate, type PrintArea, type PrintLocation, type StudioView,
} from "@/lib/studio/model";

const BIG = 4000; // the box every element is centred in, so rotation and scale pivot on the element's centre

/** The family for a text element, loaded on first use. */
function useFamily(label: string, weight: 400 | 700) {
  const [, force] = useState(0);
  const fam = familyOf(label, weight);
  useEffect(() => {
    if (!isFontLoaded(label, weight)) void loadFont(label, weight).then(() => force((n) => n + 1));
  }, [label, weight]);
  return isFontLoaded(label, weight) ? fam : undefined;
}

function TextBody({ o, onMeasure }: { o: Obj; onMeasure?: (w: number, h: number) => void }) {
  const f = fontByLabel(o.font);
  const w = (f.weights === 2 ? o.weight ?? 400 : 400) as 400 | 700;
  const family = useFamily(f.label, w);
  const size = o.size ?? 40;
  const lh = size * (o.lineHeight ?? 1.16) * 1.13;
  const rtl = isArabic(o.text ?? "");
  const style = {
    fontFamily: family, fontSize: size, lineHeight: lh, textAlign: o.align ?? "center", fontStyle: o.italic ? "italic" : "normal",
    textDecorationLine: o.underline ? "underline" : "none", letterSpacing: rtl ? 0 : ((o.charSpacing ?? 0) / 1000) * size,
    writingDirection: rtl ? "rtl" : "ltr", includeFontPadding: false,
  } as const;
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const sw = o.stroke && (o.strokeWidth ?? 0) > 0 ? o.strokeWidth! : 0;
  const outlineOnly = !o.fill && sw > 0;
  // a stroke around the letters: copies of the text nudged around it, the fill drawn on top
  const ring = sw > 0 && !outlineOnly ? Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * Math.PI * 2) * sw * 0.7, Math.sin((i / 12) * Math.PI * 2) * sw * 0.7]) : [];
  return (
    <View>
      {ring.map(([dx, dy], i) => (
        <Text key={i} style={[style, { color: o.stroke!, position: "absolute", left: dx, top: dy, width: box?.w, opacity: o.opacity ?? 1 }]}>{o.text}</Text>
      ))}
      <Text
        onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setBox({ w: width, h: height }); onMeasure?.(width, height); }}
        style={[style, { color: outlineOnly ? "transparent" : o.fill ?? "transparent" }]}
      >
        {o.text}
      </Text>
      {outlineOnly && box ? (
        <Svg width={box.w} height={box.h} style={StyleSheet.absoluteFill} pointerEvents="none">
          {(o.text ?? "").split("\n").map((line, i) => (
            <SvgText key={i} x={o.align === "left" ? 0 : o.align === "right" ? box.w : box.w / 2} y={lh * i + lh / 2 + size * 0.35} textAnchor={o.align === "left" ? "start" : o.align === "right" ? "end" : "middle"}
              fontFamily={family} fontSize={size} fill="none" stroke={o.stroke!} strokeWidth={sw} letterSpacing={rtl ? 0 : ((o.charSpacing ?? 0) / 1000) * size}>{line}</SvgText>
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

function ShapeBody({ o }: { o: Obj }) {
  const def = shapeDef(o.shape_id ?? "");
  if (!def) return null;
  const b = pathBox(def.path);
  return (
    <Svg width={o.width} height={o.height} viewBox={`${b.x} ${b.y} ${b.width} ${b.height}`}>
      <Path d={def.path} fill={o.fill ?? "none"} fillRule={def.evenodd ? "evenodd" : "nonzero"} stroke={o.stroke ?? undefined} strokeWidth={o.strokeWidth ?? 0} />
    </Svg>
  );
}

function ImageBody({ o, onLoad }: { o: Obj; onLoad?: () => void }) {
  useEffect(() => { if (o.svg) onLoad?.(); }, [o.svg, onLoad]);
  const filter = [o.filters?.grayscale ? "grayscale(1)" : "", o.filters?.invert ? "invert(1)" : ""].filter(Boolean).join(" ");
  if (o.svg) return <SvgXml xml={o.svg} width={o.width} height={o.height} />;
  return (
    <Img src={o.uri ?? null} contentFit="fill" onLoad={onLoad}
      style={{ width: o.width, height: o.height, backgroundColor: "transparent", ...(filter ? ({ filter } as object) : null) }} />
  );
}

export interface ArtboardProps {
  garment: GarmentType; colorHex: string; colorId: string; template: PodTemplate | null;
  view: StudioView; location: PrintLocation; objs: Obj[];
  /** on-screen width; the artboard keeps the website's 600 × 700 units inside */
  width: number;
  focus?: { x: number; y: number; w: number };
  selected?: string | null;
  interactive?: boolean;
  guides?: boolean;
  /** a group order: the organiser's fixed artwork per placement, drawn as part of the garment */
  fixed?: Partial<Record<PrintLocation, string>>;
  onSelect?: (id: string | null) => void;
  onChange?: (o: Obj, done: boolean) => void;
  onLocation?: (l: PrintLocation) => void;
  onMeasure?: (id: string, w: number, h: number) => void;
  onEdit?: (id: string) => void;
  onImageLoad?: () => void;
}

function Piece({ o, area, k, selected, interactive, onSelect, onChange, onMeasure, onEdit, onImageLoad }: {
  o: Obj; area: PrintArea; k: number; selected: boolean; interactive: boolean;
  onSelect?: (id: string | null) => void; onChange?: (o: Obj, done: boolean) => void; onMeasure?: (id: string, w: number, h: number) => void; onEdit?: (id: string) => void; onImageLoad?: () => void;
}) {
  const start = useRef(o);
  const latest = useRef(o);
  latest.current = o;
  const pinch0 = useRef({ scale: 1, rot: 0 });
  const snapped = useRef({ x: false, y: false });
  const live = useRef(o);
  const moveTo = (next: Obj, done = false) => {
    live.current = next;
    onChange?.(next, done);
  };
  const editable = interactive && !o.locked;
  const begin = () => { start.current = latest.current; live.current = latest.current; pinch0.current = { scale: 1, rot: 0 }; };
  const pan = Gesture.Pan().runOnJS(true).minDistance(2).enabled(editable).maxPointers(1)
    .onBegin(() => { begin(); onSelect?.(o.id); })
    .onUpdate((e) => {
      let left = start.current.left + e.translationX / k;
      let top = start.current.top + e.translationY / k;
      // snap to the middle of the print area (with a tick, like a native editor)
      const cx = area.x + area.width / 2;
      const cy = area.y + area.height / 2;
      const nearX = Math.abs(left - cx) < 5 / Math.max(0.5, k);
      const nearY = Math.abs(top - cy) < 5 / Math.max(0.5, k);
      if (nearX) left = cx;
      if (nearY) top = cy;
      if ((nearX && !snapped.current.x) || (nearY && !snapped.current.y)) void Haptics.selectionAsync().catch(() => undefined);
      snapped.current = { x: nearX, y: nearY };
      moveTo(constrain({ ...live.current, left, top }, area));
    })
    .onEnd(() => moveTo(live.current, true));
  const pinch = Gesture.Pinch().runOnJS(true).enabled(editable)
    .onBegin(() => { begin(); onSelect?.(o.id); })
    .onUpdate((e) => moveTo(constrain({ ...live.current, scale: Math.max(0.02, start.current.scale * e.scale) }, area)))
    .onEnd(() => moveTo(live.current, true));
  const rotate = Gesture.Rotation().runOnJS(true).enabled(editable)
    .onBegin(() => { begin(); })
    .onUpdate((e) => {
      let angle = start.current.angle + (e.rotation * 180) / Math.PI;
      // gentle snap to straight angles
      const r = Math.round(angle / 45) * 45;
      if (Math.abs(angle - r) < 3) angle = r;
      moveTo(constrain({ ...live.current, angle }, area));
    })
    .onEnd(() => moveTo(live.current, true));
  const tap = Gesture.Tap().runOnJS(true).enabled(interactive).onEnd(() => { onSelect?.(o.id); void Haptics.selectionAsync().catch(() => undefined); });
  const dbl = Gesture.Tap().runOnJS(true).numberOfTaps(2).enabled(interactive && o.kind === "text").onEnd(() => onEdit?.(o.id));
  const gesture = Gesture.Simultaneous(pan, pinch, rotate, Gesture.Exclusive(dbl, tap));
  const body = o.kind === "text" ? <TextBody o={o} onMeasure={(w, h) => onMeasure?.(o.id, w, h)} /> : o.kind === "shape" ? <ShapeBody o={o} /> : <ImageBody o={o} onLoad={onImageLoad} />;
  const sel = selected && interactive;
  return (
    <View pointerEvents="box-none" style={{
      position: "absolute", left: o.left - area.x - BIG / 2, top: o.top - area.y - BIG / 2, width: BIG, height: BIG, alignItems: "center", justifyContent: "center",
      transform: [{ rotate: `${o.angle}deg` }, { scaleX: o.scale * (o.flipX ? -1 : 1) }, { scaleY: o.scale }],
      opacity: o.kind === "text" ? 1 : o.opacity ?? 1,
    }}>
      <GestureDetector gesture={gesture}>
        <View collapsable={false} testID={`obj-${o.kind}`} style={sel ? { outlineColor: "#E3963C", outlineWidth: 2 / Math.max(0.05, o.scale * k), outlineStyle: "dashed", borderColor: "#E3963C", borderWidth: Platform.OS === "web" ? 0 : 1.5 / Math.max(0.05, o.scale * k), borderStyle: "dashed" } as object : undefined}>
          {body}
        </View>
      </GestureDetector>
    </View>
  );
}
const PieceM = memo(Piece);

/**
 * The garment with the design on it: the admin's photo (or the built-in drawing), the print areas,
 * and every element clipped to its own area — the website's studio, with fingers instead of a mouse.
 */
export const Artboard = forwardRef<HostInstance, ArtboardProps>(function Artboard(p, ref) {
  const { garment, colorHex, colorId, template, view, location, objs, width, interactive = false, guides = true } = p;
  const focus = p.focus ?? { x: 0, y: 0, w: ARTBOARD.width };
  const height = (width * ARTBOARD.height) / ARTBOARD.width;
  const k = width / focus.w;
  const areas = useMemo(() => podAreas(template, garment), [template, garment]);
  const photo = podPhoto(template, view, colorId);
  const tv = template?.views[view];
  const photoBox = photo && tv ? fitInArtboard(tv.width || 600, tv.height || 700) : null;
  const svg = useMemo(() => (photo ? null : garmentSvg(garment, view === "back" ? "back" : "front", colorHex)), [photo, garment, view, colorHex]);
  const dark = luminance(colorHex) < 0.35;
  const onView = (l: PrintLocation) => viewOf(template, l) === view;

  // the camera: whole garment, or a close-up of the chest / sleeve, animated like the website
  // origin top-left: a point p of the artboard lands at -k·focus + k·p on screen
  const S = useSharedValue(k);
  const X = useSharedValue(-k * focus.x);
  const Y = useSharedValue(-k * focus.y);
  useEffect(() => {
    const cfg = { duration: interactive ? 420 : 0, easing: Easing.out(Easing.cubic) };
    S.value = withTiming(k, cfg);
    X.value = withTiming(-k * focus.x, cfg);
    Y.value = withTiming(-k * focus.y, cfg);
  }, [k, focus.x, focus.y, interactive, S, X, Y]);
  const cam = useAnimatedStyle(() => ({ transform: [{ translateX: X.value }, { translateY: Y.value }, { scale: S.value }] }));

  const bg = Gesture.Tap().runOnJS(true).enabled(interactive).onEnd(() => p.onSelect?.(null));
  const locs = (Object.keys(areas) as PrintLocation[]).filter(onView);
  return (
    // left/top are fractions of the garment: never mirrored in Arabic
    <View ref={ref} collapsable={false} style={{ width, height, overflow: "hidden", direction: "ltr", backgroundColor: interactive ? "transparent" : "#F3F1EC" }}>
      <GestureDetector gesture={bg}>
        <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: ARTBOARD.width, height: ARTBOARD.height, transformOrigin: "0 0" } as object, interactive ? cam : { transform: [{ scale: k }] }]}>
          {photoBox ? (
            <Img src={photo} contentFit="fill" onLoad={p.onImageLoad} style={{ position: "absolute", left: photoBox.x, top: photoBox.y, width: photoBox.width, height: photoBox.height, backgroundColor: "transparent" }} />
          ) : svg ? <SvgXml xml={svg} width={ARTBOARD.width} height={ARTBOARD.height} style={StyleSheet.absoluteFill} /> : null}
          {Object.entries(p.fixed ?? {}).filter(([l, u]) => u && onView(l as PrintLocation)).map(([l, u]) => {
            const a = areas[l as PrintLocation];
            return <Img key={l} src={u!} contentFit="contain" onLoad={p.onImageLoad} style={{ position: "absolute", left: a.x, top: a.y, width: a.width, height: a.height, backgroundColor: "transparent" }} />;
          })}
          {guides ? locs.map((l) => {
            const a = areas[l];
            const active = l === location;
            return (
              <View key={`g-${l}`} pointerEvents="none" style={{
                position: "absolute", left: a.x, top: a.y, width: a.width, height: a.height, borderStyle: "dashed", borderWidth: (active ? 1.5 : 1) / k,
                borderColor: active ? "#E3963C" : dark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.25)", backgroundColor: active ? (dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.03)") : "transparent",
              }} />
            );
          }) : null}
          {locs.map((l) => {
            const a = areas[l];
            const mine = objs.filter((o) => o.location === l && !o.hidden);
            const tapArea = interactive && l !== location ? Gesture.Tap().runOnJS(true).onEnd(() => { p.onLocation?.(l); void Haptics.selectionAsync().catch(() => undefined); }) : null;
            const clip = (
              <View key={`c-${l}`} collapsable={false} pointerEvents={tapArea ? "auto" : "box-none"} style={{ position: "absolute", left: a.x, top: a.y, width: a.width, height: a.height, overflow: "hidden" }}>
                {mine.map((o) => (
                  <PieceM key={o.id} o={o} area={a} k={k} selected={p.selected === o.id} interactive={interactive && l === location}
                    onSelect={p.onSelect} onChange={p.onChange} onMeasure={p.onMeasure} onEdit={p.onEdit} onImageLoad={p.onImageLoad} />
                ))}
              </View>
            );
            // another placement on this view: one tap moves the editing there
            return tapArea ? <GestureDetector key={`t-${l}`} gesture={tapArea}>{clip}</GestureDetector> : clip;
          })}
        </Animated.View>
      </GestureDetector>
    </View>
  );
});
