import Image from "next/image";
import { Download, Gift } from "lucide-react";
import { FONTS, FONT_CLASSES } from "@/components/designer/studio-data";
import { GiftBoxArt } from "@/components/designer/gift-box";
import { GARMENTS, type GarmentType } from "@/lib/garments";
import { cmPerUnit, objectCm, previewLabel, previewPaths, type ArtworkRow, type DesignObjectCfg, type DesignRow } from "@/lib/design-admin";
import { shapeById } from "@/lib/design-assets";
import { PrintFileButton, type PlacementFile } from "@/components/admin/print-file";

type L = "ar" | "en";
type Area = { x: number; y: number; width: number; height: number; cm: { width: number; height: number } };
const tr = (l: L, ar: string, en: string) => (l === "ar" ? ar : en);
/** which preview photo shows a placement */
const previewFor = (loc: string) => (loc === "back" ? "back" : loc === "sleeve" ? "right" : loc === "sleeve_left" ? "left" : loc === "hood" ? "hood" : "front");

/** Where an element sits on its print area, in cm: distance from the area's top edge, and left/right of its centre. */
function placement(o: DesignObjectCfg & { left?: number; top?: number }, area: Area | undefined, l: L) {
  if (!area || o.left == null || o.top == null) return null;
  const k = cmPerUnit(area);
  const rad = ((o.angle ?? 0) * Math.PI) / 180;
  const w = Math.abs(o.width * o.scaleX), h = Math.abs(o.height * o.scaleY);
  const bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
  // measured from the top of the print area as drawn in the print file (centred when the box is taller than its cm)
  const fromTop = Math.max(0, area.cm.height / 2 + (o.top - bh / 2 - (area.y + area.height / 2)) * k);
  const dx = (o.left - (area.x + area.width / 2)) * k; // + = to the viewer's right
  const side = Math.abs(dx) < 0.5 ? tr(l, "بالوسط", "centred") : dx > 0 ? tr(l, `${dx.toFixed(1)} سم يمين الوسط`, `${dx.toFixed(1)} cm right of centre`) : tr(l, `${(-dx).toFixed(1)} سم يسار الوسط`, `${(-dx).toFixed(1)} cm left of centre`);
  return `${tr(l, `${fromTop.toFixed(1)} سم من أعلى منطقة الطباعة`, `${fromTop.toFixed(1)} cm below the top of the print area`)} · ${side}`;
}

/** The font a text element uses, matched by name so it renders even after a redeploy renamed the font file. */
const fontOf = (o: DesignObjectCfg) => FONTS.find((f) => f.label === o.fontLabel || f.labelAr === o.fontLabel)?.family ?? o.fontFamily ?? "inherit";

/** The saved layout of each placement, ready to be drawn at print size in the admin's browser. */
export function placementFiles(d: DesignRow, urls: Record<string, string>, art: Map<string, ArtworkRow>, locationName: (l: string) => string): PlacementFile[] {
  const objs = (d.config.objects ?? []) as (DesignObjectCfg & { left?: number; top?: number; flipX?: boolean; flipY?: boolean; textAlign?: string; lineHeight?: number })[];
  const areas = { ...GARMENTS[d.garment_type as GarmentType]?.printAreas, ...(d.config.areas ?? {}) } as Record<string, Area>;
  const places = [...new Set([...d.print_locations, ...objs.map((o) => o.location)])];
  return places.filter((loc) => areas[loc]).map((loc) => ({
    key: loc, label: locationName(loc), area: areas[loc]!,
    objects: objs.filter((o) => o.location === loc && o.left != null && o.top != null).map((o) => {
      const a = o.artwork_id ? art.get(o.artwork_id) : undefined;
      const shape = o.type === "shape" ? shapeById(o.shape_id ?? "") : undefined;
      return {
        type: o.type, left: o.left!, top: o.top!, width: o.width, height: o.height, scaleX: o.scaleX, scaleY: o.scaleY,
        angle: o.angle, flipX: o.flipX, flipY: o.flipY, opacity: o.opacity,
        url: a ? urls[a.storage_path] ?? null : null, filters: o.filters,
        text: o.text, family: o.type === "text" ? fontOf(o) : undefined, fontSize: o.fontSize, fontWeight: o.fontWeight, fontStyle: o.fontStyle,
        underline: o.underline, textAlign: o.textAlign, charSpacing: o.charSpacing, fill: o.fill, stroke: o.stroke, strokeWidth: o.strokeWidth,
        path: shape?.path, evenodd: shape?.evenodd,
      };
    }).filter((o) => (o.type === "image" ? !!o.url : o.type === "shape" ? !!o.path : !!o.text)),
  }));
}

/**
 * Everything the print shop needs for one design, placement by placement: the photo of that side, each
 * text in its real font with its colour, size and exact position in cm, each image with its file,
 * size and resolution, the shapes, and the gift box with the customer's words.
 */
export function DesignPrintDetails({ d, urls, art, locale, locationName, garmentColor, boxLabel, boxFont, fileName = "TPAC" }: {
  d: DesignRow; urls: Record<string, string>; art: Map<string, ArtworkRow>; locale: L;
  locationName: (l: string) => string; garmentColor?: { name: string; hex: string } | null; boxLabel?: string | null; boxFont?: string; fileName?: string;
}) {
  const objs = (d.config.objects ?? []) as (DesignObjectCfg & { left?: number; top?: number; flipX?: boolean; flipY?: boolean; textAlign?: string; lineHeight?: number })[];
  const areas = { ...GARMENTS[d.garment_type as GarmentType]?.printAreas, ...(d.config.areas ?? {}) } as Record<string, Area>;
  const previews = new Map(previewPaths(d).map((p) => [p.key, p.path]));
  const places = [...new Set([...d.print_locations, ...objs.map((o) => o.location)])];
  const boxText = d.options?.box_text?.trim();
  const files = placementFiles(d, urls, art, locationName);
  const ar = locale === "ar";
  return (
    <div className={`space-y-4 ${FONT_CLASSES}`}>
      {files.some((f) => f.objects.length) && (
        <div className="rounded-2xl border border-line bg-bone/60 p-3">
          <PrintFileButton files={files} baseName={fileName} ar={ar} all />
          <p className="mt-2 text-xs text-mute">{tr(locale, "كل مكان بملف لحاله بقياس الطباعة الحقيقي، خلفية شفافة، بنفس الخطوط والصور الأصلية — جاهز للطباعة بدون إعادة تصميم.", "One file per placement at real print size, transparent background, same fonts and original images — ready to print, no redesign.")}</p>
        </div>
      )}
      {garmentColor && (
        <p className="flex items-center gap-2 text-sm"><span className="font-semibold">{tr(locale, "لون القطعة", "Garment colour")}:</span><span className="size-4 rounded-full border border-line" style={{ background: garmentColor.hex }} />{garmentColor.name} <span className="text-xs text-mute" dir="ltr">{garmentColor.hex}</span></p>
      )}
      {places.map((loc) => {
        const area = areas[loc];
        const here = objs.filter((o) => o.location === loc);
        const photo = previews.get(previewFor(loc) as "front");
        return (
          <section key={loc} className="overflow-hidden rounded-2xl border border-line">
            <header className="flex flex-wrap items-center justify-between gap-2 bg-bone px-4 py-2.5">
              <h4 className="font-bold">{locationName(loc)}</h4>
              {area && <span className="text-xs text-mute">{tr(locale, "منطقة الطباعة", "Print area")} <b>{tr(locale, `عرض ${area.cm.width} × ارتفاع ${area.cm.height} سم`, `${area.cm.width} × ${area.cm.height} cm`)}</b></span>}
              {(() => { const f = files.find((x) => x.key === loc); return f && f.objects.length ? <div className="w-full sm:w-auto"><PrintFileButton files={[f]} baseName={fileName} ar={ar} /></div> : null; })()}
            </header>
            <div className={`grid gap-4 p-4 ${photo && urls[photo] ? "sm:grid-cols-[10rem_1fr]" : ""}`}>
              {photo && urls[photo] && (
                <a href={urls[photo]} target="_blank" rel="noopener noreferrer" className="relative mx-auto block aspect-[6/7] w-36 self-start overflow-hidden rounded-xl bg-bone sm:mx-0 sm:w-auto">
                  <Image src={urls[photo]!} alt={previewLabel(previewFor(loc), locale)} fill sizes="160px" className="object-contain" unoptimized />
                </a>
              )}
              <ol className="space-y-3">
                {here.length === 0 && <li className="text-sm text-mute">{tr(locale, "ماكو عناصر محفوظة بهالمكان (شوف «اصنعها مثل الصورة» أو ملاحظات الزبون).", "No saved elements here (see the reference photo or the customer's notes).")}</li>}
                {here.map((o, i) => {
                  const cm = objectCm(d.garment_type, o, d.config.areas);
                  const where = placement(o, area, locale);
                  const size = tr(locale, `عرض ${cm.w.toFixed(1)} × ارتفاع ${cm.h.toFixed(1)} سم`, `${cm.w.toFixed(1)} wide × ${cm.h.toFixed(1)} high (cm)`);
                  const extras = [o.angle ? `${tr(locale, "مايل", "rotated")} ${Math.round(o.angle)}°` : "", o.flipX ? tr(locale, "مقلوب أفقياً", "flipped") : "", (o.opacity ?? 1) < 1 ? `${tr(locale, "شفافية", "opacity")} ${Math.round((o.opacity ?? 1) * 100)}%` : ""].filter(Boolean);
                  if (o.type === "text") {
                    const outline = !o.fill && o.stroke;
                    return (
                      <li key={i} className="rounded-xl border border-line p-3">
                        <p className="mb-2 text-xs font-bold text-mute">{i + 1}. {tr(locale, "نص", "Text")}</p>
                        <p className="break-words rounded-lg border border-line px-3 py-3 text-center text-2xl leading-snug sm:text-3xl" dir="auto"
                          title={tr(locale, "على لون القطعة", "On the garment colour")}
                          style={{ background: garmentColor?.hex ?? "#f3efe7", fontFamily: fontOf(o), color: o.fill ?? "transparent", WebkitTextStroke: o.stroke && (o.strokeWidth ?? 0) > 0 ? `${Math.max(1, (o.strokeWidth ?? 1) / 2)}px ${o.stroke}` : undefined, fontWeight: o.fontWeight as number | undefined, fontStyle: o.fontStyle, textDecoration: o.underline ? "underline" : undefined, letterSpacing: o.charSpacing ? `${o.charSpacing / 1000}em` : undefined }}>
                          {o.text}
                        </p>
                        <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
                          <div><dt className="inline text-mute">{tr(locale, "الخط", "Font")}: </dt><dd className="inline font-semibold" dir="ltr">{o.fontLabel ?? o.fontFamily?.split(",")[0]?.replace(/['"]/g, "") ?? "—"}</dd>{Number(o.fontWeight) >= 600 && <span className="text-mute"> · {tr(locale, "عريض", "bold")}</span>}{o.fontStyle === "italic" && <span className="text-mute"> · {tr(locale, "مائل", "italic")}</span>}{o.underline && <span className="text-mute"> · {tr(locale, "تحته خط", "underlined")}</span>}</div>
                          <div className="flex items-center gap-1.5"><dt className="text-mute">{tr(locale, "اللون", "Colour")}:</dt><dd className="flex items-center gap-1.5 font-semibold">{o.fill ? <><span className="size-4 rounded-full border border-line" style={{ background: o.fill }} /><span dir="ltr">{o.fill}</span></> : tr(locale, "مفرّغ (حد فقط)", "outline only")}</dd></div>
                          {o.stroke && (o.strokeWidth ?? 0) > 0 && <div className="flex items-center gap-1.5"><dt className="text-mute">{tr(locale, "الحد", "Outline")}:</dt><dd className="flex items-center gap-1.5 font-semibold"><span className="size-4 rounded-full border border-line" style={{ background: o.stroke }} /><span dir="ltr">{o.stroke}</span></dd></div>}
                          <div><dt className="inline text-mute">{tr(locale, "القياس", "Size")}: </dt><dd className="inline font-semibold" dir="ltr">{size}</dd></div>
                          {where && <div className="sm:col-span-2"><dt className="inline text-mute">{tr(locale, "المكان", "Position")}: </dt><dd className="inline font-semibold">{where}</dd></div>}
                          {extras.length > 0 && <div className="sm:col-span-2 text-mute">{extras.join(" · ")}</div>}
                          {outline ? <div className="sm:col-span-2 text-xs text-mute">{tr(locale, "النص مطبوع كحد بدون تعبئة.", "Printed as an outline, no fill.")}</div> : null}
                        </dl>
                      </li>
                    );
                  }
                  if (o.type === "image") {
                    const a = o.artwork_id ? art.get(o.artwork_id) : undefined;
                    const url = a ? urls[a.storage_path] : undefined;
                    const dpi = a?.width && cm.w > 0 ? Math.round(a.width / (cm.w / 2.54)) : null;
                    return (
                      <li key={i} className="flex gap-3 rounded-xl border border-line p-3">
                        <div className="relative size-16 shrink-0 overflow-hidden rounded-lg sm:size-20 bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:12px_12px]">
                          {url && <Image src={url} alt="" fill sizes="80px" className="object-contain" unoptimized />}
                        </div>
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="text-xs font-bold text-mute">{i + 1}. {tr(locale, "صورة / تصميم", "Image / artwork")}</p>
                          <p className="truncate font-semibold" dir="ltr">{a?.original_name ?? a?.storage_path.split("/").pop() ?? "—"}</p>
                          <p><span className="text-mute">{tr(locale, "القياس", "Size")}:</span> <b>{size}</b></p>
                          {a?.width ? <p><span className="text-mute">{tr(locale, "الملف", "File")}:</span> <span dir="ltr">{a.width}×{a.height}px</span>{dpi != null && <> · <span className={dpi < 150 ? "font-semibold text-danger" : ""}><span dir="ltr">{dpi} DPI</span>{dpi < 150 ? tr(locale, " — دقة واطية للطباعة", " — low for print") : ""}</span></>}</p> : null}
                          {where && <p><span className="text-mute">{tr(locale, "المكان", "Position")}:</span> <b>{where}</b></p>}
                          {(o.filters?.grayscale || o.filters?.invert || extras.length > 0) && <p className="text-mute">{[o.filters?.grayscale ? tr(locale, "أبيض وأسود", "black & white") : "", o.filters?.invert ? tr(locale, "ألوان معكوسة", "inverted") : "", ...extras].filter(Boolean).join(" · ")}</p>}
                          {url && <a href={url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold underline"><Download className="size-4" /> {tr(locale, "تنزيل الملف الأصلي", "Download original")}</a>}
                        </div>
                      </li>
                    );
                  }
                  const s = shapeById(o.shape_id ?? "");
                  return (
                    <li key={i} className="rounded-xl border border-line p-3 text-sm">
                      <p className="text-xs font-bold text-mute">{i + 1}. {tr(locale, "شكل", "Shape")}</p>
                      <p className="font-semibold">{s ? (locale === "ar" ? s.ar : s.en) : o.shape_id}</p>
                      <p className="flex flex-wrap items-center gap-1.5"><span className="text-mute">{tr(locale, "اللون", "Colour")}:</span>{o.fill ? <><span className="size-4 rounded-full border border-line" style={{ background: o.fill }} /><span dir="ltr">{o.fill}</span></> : "—"} · <span className="text-mute">{tr(locale, "القياس", "Size")}:</span> <b dir="ltr">{size}</b></p>
                      {where && <p><span className="text-mute">{tr(locale, "المكان", "Position")}:</span> <b>{where}</b></p>}
                      {extras.length > 0 && <p className="text-mute">{extras.join(" · ")}</p>}
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        );
      })}
      {(boxText || boxLabel) && <GiftBoxPanel text={boxText ?? ""} label={boxLabel ?? null} locale={locale} font={boxFont} />}
    </div>
  );
}

/** The gift box the customer chose, drawn with their words on the lid (top and angle), as it should be made. */
export function GiftBoxPanel({ text, label, locale, font }: { text: string; label: string | null; locale: L; font?: string }) {
  return (
    <section className="overflow-hidden rounded-2xl border-2 border-amber/50">
      <header className="flex items-center gap-2 bg-amber/10 px-4 py-2.5 font-bold"><Gift className="size-4" aria-hidden="true" /> {label ?? tr(locale, "علبة هدية", "Gift box")}</header>
      <div className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_1.2fr]">
        <figure><GiftBoxArt text={text} view="top" font={font} decorative /><figcaption className="mt-1 text-center text-xs text-mute">{tr(locale, "الغطاء من فوق", "Lid, from above")}</figcaption></figure>
        <figure><GiftBoxArt text={text} view="angle" font={font} decorative /><figcaption className="mt-1 text-center text-xs text-mute">{tr(locale, "من الجنب", "Angle view")}</figcaption></figure>
        <div className="text-sm">
          <p className="text-mute">{tr(locale, "الكتابة على الغطاء", "Words on the lid")}:</p>
          <p className="mt-1 rounded-lg bg-bone px-3 py-2 text-lg font-bold" dir="auto">{text ? `«${text}»` : tr(locale, "بدون كتابة", "No words")}</p>
          <p className="mt-2 text-xs text-mute">{tr(locale, "تنكتب على وسط الغطاء بنفس الشكل اللي شافه الزبون.", "Written in the middle of the lid, as the customer saw it.")}</p>
        </div>
      </div>
    </section>
  );
}
