import { useEffect, useState } from "react";
import { View } from "react-native";
import { NAME_PRESET, type GroupTemplate } from "@site/group-template";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { makeImage, makeText } from "@/lib/studio/build";
import { podArea, type GarmentType, type Obj, type PrintLocation, type StudioData } from "@/lib/studio/model";
import { Artboard } from "@/components/studio/artboard";
import { T } from "@/components/ui/text";

/** One side of a group's piece: the garment, the organiser's design(s), and a member's name or design. */
export function GroupPiece({ data, garment, colorId, template, fixed, view, name, image, label, width }: {
  data: StudioData; garment: string; colorId: string | null; template: GroupTemplate; fixed: Partial<Record<PrintLocation, string>>;
  view: "front" | "back"; name?: string; image?: { uri: string; width: number; height: number } | null; label: string; width: number;
}) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tpl = data.templates[garment] ?? null;
  const g = data.garments.find((x) => x.code === garment);
  const color = data.colors.find((x) => x.id === colorId) ?? data.colors.find((x) => g?.color_ids.includes(x.id));
  const m = template.member;
  const [objs, setObjs] = useState<Obj[]>([]);
  const text = (name ?? "").trim();
  useEffect(() => {
    let live = true;
    const a = podArea(tpl, garment as GarmentType, m.placement);
    void (async () => {
      if (m.kind === "name" && text) {
        const o = await makeText({ preset: NAME_PRESET[m.font][isAr ? 0 : 1], text: m.font === "block" ? text.toUpperCase() : text, loc: m.placement, area: a, garmentHex: color?.hex ?? "#111111", isAr, fill: m.color, dy: m.placement === "back" ? -0.28 : 0 });
        if (live) setObjs([o]);
      } else if (m.kind === "design" && image) {
        if (live) setObjs([makeImage({ id: "preview", uri: image.uri, width: image.width, height: image.height }, m.placement, a)]);
      } else if (live) setObjs([]);
    })();
    return () => { live = false; };
  }, [text, image?.uri, m.kind, m.placement, m.font, m.color, garment, color?.hex, isAr, tpl]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, borderRadius: radius.lg, overflow: "hidden", backgroundColor: "#EFECE6" }}>
      <Artboard garment={garment as GarmentType} colorHex={color?.hex ?? "#111111"} colorId={color?.id ?? ""} template={tpl} view={view}
        location={m.kind !== "none" ? m.placement : "front"} objs={objs} width={width} interactive={false} guides={m.kind !== "none" && !objs.length} fixed={fixed} />
      <T v="caption" style={{ textAlign: "center", paddingVertical: 5, backgroundColor: c.bone }}>{label}</T>
    </View>
  );
}
