"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CircleAlert, ImagePlus, Loader2, RotateCcw, Rocket, Trash2, Wand2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { toast } from "@/components/ui/toast";
import { saveProduct } from "@/lib/actions/admin/products";
import { discardPrintFile } from "@/lib/actions/admin/printing";
import { DESCRIPTION_PRESETS } from "@/lib/product-tools";
import { composeProductImage } from "@/lib/compose";
import { removeBackground } from "@/lib/artwork-tools";
import { uploadProductImage, imageSize, extOf, MAX_MOCKUP_BYTES } from "@/lib/admin-upload";
import { absolute, designCm, fitArtwork, mockupFor, viewAspect, type PrintAreaRow, type ProductTypeRow, type TypeViewRow } from "@/lib/print-config";
import { bulkName, isTransparentEdge, MAX_BULK_FILES, trimTransparent } from "@/lib/bulk-designs";
import { cn } from "@/lib/format";
import type { Category, Collection, Color, Size } from "@/lib/types";

type State = "preparing" | "ready" | "working" | "done" | "error";
interface Art { blob: Blob; url: string; width: number; height: number; type: string }
interface Item {
  key: string;
  /** the product's id (upload paths use it before the product exists) */
  id: string;
  file: File;
  original: string;
  name_ar: string;
  name_en: string;
  /** remove the background of this one */
  bg: boolean;
  /** what goes on the hoodie (the cleaned PNG, or the file as it is) */
  art?: Art;
  /** "the file already had a transparent background" / "nothing to remove" */
  note?: "transparent" | "plain" | "cleaned";
  preview?: string;
  state: State;
  message?: string;
}

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/**
 * Many designs at once: choose up to 60 files, each becomes its own product of this type. The background is
 * removed automatically (when the file isn't already transparent), the design is placed on the chosen print
 * area, the photos are made for every chosen colour, and the products are saved — published or as drafts —
 * by the same server action as the single product form.
 */
export function BulkDesigns({ type, categories, collections, sizes, colors }: { type: ProductTypeRow; categories: Category[]; collections: Collection[]; sizes: Size[]; colors: Color[] }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const L = (a: string, e: string) => (ar ? a : e);
  const typeName = ar ? type.name_ar : type.name_en;

  // where the design goes: every real print area of the type, the big front one first
  const areas = useMemo(() => {
    const list: { view: TypeViewRow; area: PrintAreaRow }[] = [];
    for (const v of type.product_type_views ?? []) {
      if (!v.is_active) continue;
      for (const a of v.product_print_areas ?? []) if (a.is_active && a.code !== "free") list.push({ view: v, area: a });
    }
    return list.sort((x, y) => Number(y.view.code === "front") - Number(x.view.code === "front") || y.area.width * y.area.height - x.area.width * x.area.height);
  }, [type]);

  const [items, setItems] = useState<Item[]>([]);
  const [areaId, setAreaId] = useState(areas[0]?.area.id ?? "");
  const [fill, setFill] = useState(80);
  const [bgAll, setBgAll] = useState(true);
  const [price, setPrice] = useState(String(type.default_price || ""));
  const [category, setCategory] = useState(type.category_id ?? "");
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [sizeCodes, setSizeCodes] = useState<string[]>(type.default_sizes.length ? type.default_sizes : ["S", "M", "L", "XL", "XXL"]);
  const [colorIds, setColorIds] = useState<string[]>(type.default_color_ids.length ? type.default_color_ids : colors.slice(0, 2).map((c) => c.id));
  const [stock, setStock] = useState("100");
  const preset = useMemo(() => DESCRIPTION_PRESETS.find((p) => (p.types as readonly string[]).includes(type.code)), [type.code]);
  const [descAr, setDescAr] = useState<string>(preset?.ar ?? "");
  const [descEn, setDescEn] = useState<string>(preset?.en ?? "");
  const [publish, setPublish] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  const place = areas.find((x) => x.area.id === areaId) ?? areas[0];
  const cover = colors.find((c) => c.id === colorIds[0]) ?? null;
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const patch = (key: string, p: Partial<Item>) => setItems((list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const blobUrl = (b: Blob) => { const u = URL.createObjectURL(b); urls.current.push(u); return u; };
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const rectFor = useCallback((art: Pick<Art, "width" | "height">) => {
    if (!place) return null;
    return fitArtwork(place.area, place.view, art.width, art.height, fill / 100);
  }, [place, fill]);

  /** cleans the background (unless the file is already transparent) and draws a small preview on the cover colour */
  const prepare = useCallback(async (it: Item) => {
    try {
      const size = await imageSize(it.file);
      let art: Art = { blob: it.file, url: it.original, width: size.width, height: size.height, type: it.file.type };
      let note: Item["note"] = undefined;
      if (it.bg) {
        if (await isTransparentEdge(it.original)) note = "transparent";
        else {
          const r = await removeBackground(it.original);
          // a few stray pixels isn't a background
          if (r.changed > r.width * r.height * 0.02) { art = { blob: r.blob, url: blobUrl(r.blob), width: r.width, height: r.height, type: "image/png" }; note = "cleaned"; }
          else note = "plain";
        }
        // the empty margins around a cut-out design would make it print smaller than chosen
        if (note !== "plain") {
          const t = await trimTransparent(art.url);
          if (t) art = { blob: t.blob, url: blobUrl(t.blob), width: t.width, height: t.height, type: "image/png" };
        }
      }
      let preview: string | undefined;
      const rect = rectFor(art);
      const mock = place ? mockupFor(place.view, type.garment_shape, cover ? { id: cover.id, hex: cover.hex } : null) : null;
      if (rect && mock && place) preview = blobUrl(await composeProductImage(mock, viewAspect(place.view), [{ url: art.url, ...absolute(place.area, rect) }], { width: 480, height: 600 }));
      patch(it.key, { art, note, preview, state: "ready", message: undefined });
    } catch (e) {
      console.error(e);
      patch(it.key, { state: "error", message: L("ما قدرنا نقرا الصورة", "Couldn't read the image") });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rectFor, place, cover?.id, type.garment_shape]);

  // previews one at a time (a phone can't decode 40 big images at once)
  const busy = useRef(false);
  useEffect(() => {
    if (busy.current || running) return;
    const next = items.find((x) => x.state === "preparing");
    if (!next) return;
    busy.current = true;
    void prepare(next).finally(() => { busy.current = false; setItems((l) => [...l]); });
  }, [items, prepare, running]);

  // placement, size or cover colour changed: redraw the previews
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setItems((l) => l.map((x) => (x.state === "ready" ? { ...x, state: "preparing" } : x)));
  }, [areaId, fill, colorIds[0]]); // eslint-disable-line react-hooks/exhaustive-deps

  const addFiles = (files: FileList | File[]) => {
    const list = [...files];
    const room = MAX_BULK_FILES - items.filter((x) => x.state !== "done").length;
    const ok = list.filter((f) => IMAGE_TYPES.includes(f.type)).slice(0, Math.max(0, room));
    const skipped = list.length - ok.length;
    if (skipped) toast.error(L(`${skipped} ملف ما انضاف (PNG أو JPG أو WEBP بس، وأكثر شي ${MAX_BULK_FILES} بالدفعة)`, `${skipped} file(s) skipped (PNG, JPG or WEBP only, up to ${MAX_BULK_FILES} per batch)`));
    const start = items.length;
    setItems((l) => [...l, ...ok.map((file, i) => {
      const n = bulkName(file.name, typeName, start + i + 1);
      return { key: crypto.randomUUID(), id: crypto.randomUUID(), file, original: blobUrl(file), name_ar: n.ar, name_en: n.en, bg: bgAll, state: "preparing" as State };
    })]);
  };

  const pending = items.filter((x) => x.state !== "done");

  const publishAll = async () => {
    const problems: string[] = [];
    if (!place) problems.push(L("هذا النوع ما بيه منطقة طباعة", "This type has no print area"));
    if (price === "" || !(Number(price) >= 0)) problems.push(L("اكتب السعر", "Enter the price"));
    if (!colorIds.length) problems.push(L("اختار لون واحد على الأقل", "Choose at least one colour"));
    if (!sizeCodes.length) problems.push(L("اختار مقاس واحد على الأقل", "Choose at least one size"));
    if (pending.some((x) => x.state === "preparing")) problems.push(L("استنى لحد ما تخلص المعاينات", "Wait for the previews to finish"));
    if (pending.some((x) => !x.name_ar.trim())) problems.push(L("بعض التصاميم بدون اسم", "Some designs have no name"));
    if (problems.length) { toast.error(problems.slice(0, 3).join(" · ")); return; }
    setRunning(true);
    // keep the phone awake while it works
    const lock = await (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").catch(() => null);
    const todo = items.filter((x) => x.state === "ready" || x.state === "error");
    const gens = [...colorIds].slice(0, 8);
    let ok = 0;
    for (const [n, x] of todo.entries()) {
      const label = `${n + 1}/${todo.length}`;
      patch(x.key, { state: "working", message: undefined });
      const uploaded: string[] = [];
      try {
        const art = x.art;
        if (!art || !place) throw new Error(L("الصورة مو جاهزة", "Image not ready"));
        if (art.blob.size > MAX_MOCKUP_BYTES) throw new Error(L("الملف أكبر من 8MB — صغّره وجرّب", "File over 8 MB — make it smaller"));
        setProgress(L(`التصميم ${label}: رفع الملف…`, `Design ${label}: uploading…`));
        const up = await uploadProductImage(art.blob, `products/${x.id}/art/${crypto.randomUUID()}.${extOf(art.type)}`, art.type);
        uploaded.push(up.path);
        const rect = rectFor(art)!;
        const images: { url: string; storage_path: string; color_id: string | null; view_id: string }[] = [];
        for (const [i, cid] of gens.entries()) {
          setProgress(L(`التصميم ${label}: الصور ${i + 1}/${gens.length}…`, `Design ${label}: photos ${i + 1}/${gens.length}…`));
          const c = colors.find((y) => y.id === cid);
          const mock = mockupFor(place.view, type.garment_shape, c ? { id: c.id, hex: c.hex } : null);
          if (!mock) continue;
          const jpg = await composeProductImage(mock, viewAspect(place.view), [{ url: art.url, ...absolute(place.area, rect) }]);
          const g = await uploadProductImage(jpg, `products/${x.id}/gen/${crypto.randomUUID()}.jpg`, "image/jpeg");
          uploaded.push(g.path);
          images.push({ url: g.url, storage_path: g.path, color_id: cid, view_id: place.view.id });
        }
        setProgress(L(`التصميم ${label}: الحفظ…`, `Design ${label}: saving…`));
        const fd = new FormData();
        fd.set("new_id", x.id);
        fd.set("name_ar", x.name_ar.trim());
        if (x.name_en.trim()) fd.set("name_en", x.name_en.trim());
        fd.set("base_price", price);
        fd.set("category_id", category);
        fd.set("description_ar", descAr);
        fd.set("description_en", descEn);
        if (publish) fd.set("is_published", "1");
        fd.set("is_new_arrival", "1");
        for (const c of collectionIds) fd.append("collection_ids", c);
        fd.set("product_type_id", type.id);
        fd.set("designs_json", JSON.stringify([{ area_id: place.area.id, artwork_url: up.url, artwork_path: up.path, artwork_width: Math.round(art.width), artwork_height: Math.round(art.height), ...rect }]));
        fd.set("generated_json", JSON.stringify(images));
        fd.set("print_enabled", "1");
        for (const z of sizeCodes) fd.append("qs_sizes", z);
        for (const c of colorIds) fd.append("qs_colors", c);
        fd.set("qs_stock", stock || "0");
        const r = await saveProduct(null, fd);
        if (!r?.ok) throw new Error(r && !r.ok ? (r.fields ? Object.keys(r.fields).join(", ") : r.error) : "save");
        patch(x.key, { state: "done" });
        ok++;
      } catch (e) {
        console.error(e);
        for (const p of uploaded) void discardPrintFile(p).catch(() => undefined);
        patch(x.key, { state: "error", message: (e instanceof Error && e.message) || L("ما انحفظ", "Not saved") });
      }
    }
    await lock?.release().catch(() => undefined);
    setRunning(false);
    setProgress("");
    if (ok === todo.length) toast.success(L(`انضاف ${ok} منتج ${publish ? "ونُشرت" : "كمسودة"} ✅`, `${ok} products added${publish ? " and published" : " as drafts"} ✅`));
    else toast.error(L(`انضاف ${ok} من ${todo.length} — الباقي عليه ملاحظة، دوس «نشر» مرة ثانية`, `${ok} of ${todo.length} added — the rest are marked, press again to retry`));
  };

  const card = "card-admin space-y-4 p-5";
  const done = items.filter((x) => x.state === "done").length;
  const cm = place && items.find((x) => x.art)?.art ? designCm(place.area, rectFor(items.find((x) => x.art)!.art!)!) : null;

  return (
    <div className="space-y-5 pb-28" data-bulk-designs>
      <section className={card} aria-labelledby="bulk-place">
        <h2 id="bulk-place" className="text-sm font-bold">{L("مكان التصميم على القطعة", "Where the design goes")}</h2>
        <div className="flex flex-wrap gap-2">
          {areas.map(({ view, area }) => (
            <button key={area.id} type="button" aria-pressed={areaId === area.id} disabled={running} onClick={() => setAreaId(area.id)}
              className={cn("h-10 rounded-full border px-4 text-sm", areaId === area.id ? "border-ink bg-ink font-bold text-paper" : "border-line")}>
              {ar ? area.name_ar : area.name_en} <span className="text-xs opacity-70">· {ar ? view.name_ar : view.name_en}</span>
            </button>
          ))}
        </div>
        <label className="block max-w-md">
          <span className="label">{L(`حجم التصميم داخل المنطقة: ${fill}%`, `Design size inside the area: ${fill}%`)}{cm && <span className="text-xs font-normal text-mute"> — {L(`تقريباً ${cm.w}×${cm.h} سم`, `about ${cm.w}×${cm.h} cm`)}</span>}</span>
          <input type="range" min={40} max={100} step={5} value={fill} disabled={running} onChange={(e) => setFill(Number(e.target.value))} className="w-full accent-[var(--color-pine)]" aria-label={L("حجم التصميم", "Design size")} />
        </label>
        <label className="flex items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-[var(--color-pine)]" checked={bgAll} disabled={running} onChange={(e) => { setBgAll(e.target.checked); setItems((l) => l.map((x) => (x.state === "ready" || x.state === "error" || x.state === "preparing" ? { ...x, bg: e.target.checked, state: "preparing" } : x))); }} />
          <Wand2 className="size-4 text-pine" /> {L("فرّغ الخلفية تلقائياً (إذا الملف مو شفاف)", "Remove the background automatically (when the file isn't transparent)")}
        </label>
      </section>

      <section className={card} aria-labelledby="bulk-shared">
        <h2 id="bulk-shared" className="text-sm font-bold">{L("نفس الإعدادات لكل المنتجات", "Shared by every product")}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block"><span className="label">{L("السعر (د.ع)", "Price (IQD)")}</span><input type="number" min={0} step={250} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className="field" disabled={running} aria-label={L("السعر", "Price")} /></label>
          <label className="block"><span className="label">{L("الكمية لكل مقاس ولون", "Stock per size & colour")}</span><input type="number" min={0} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} className="field" disabled={running} /></label>
          <label className="block"><span className="label">{L("الفئة", "Category")}</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="field" disabled={running}><option value="">—</option>{categories.map((c) => <option key={c.id} value={c.id}>{ar ? c.name_ar : c.name_en}</option>)}</select>
          </label>
        </div>
        <div>
          <p className="label">{L("المقاسات", "Sizes")}</p>
          <div className="flex flex-wrap gap-2">
            {sizes.map((z) => <button key={z.code} type="button" disabled={running} aria-pressed={sizeCodes.includes(z.code)} onClick={() => setSizeCodes((l) => toggle(l, z.code))} className={cn("grid size-11 place-items-center rounded-full border text-xs font-bold", sizeCodes.includes(z.code) ? "border-pine bg-pine text-white" : "border-line")}>{z.code}</button>)}
          </div>
        </div>
        <div>
          <p className="label">{L("الألوان — أول لون تختاره يصير صورة الغلاف", "Colours — the first one you pick is the cover photo")}</p>
          <div className="flex flex-wrap gap-2">
            {colors.map((c) => {
              const i = colorIds.indexOf(c.id);
              return (
                <button key={c.id} type="button" disabled={running} aria-pressed={i >= 0} onClick={() => setColorIds((l) => toggle(l, c.id))} className={cn("flex h-10 items-center gap-2 rounded-full border px-3 text-sm", i >= 0 ? "border-ink bg-bone font-bold" : "border-line")}>
                  <span className="size-4 rounded-full border border-ink/20" style={{ background: c.hex }} /> {ar ? c.name_ar : c.name_en}
                  {i === 0 && <span className="rounded-full bg-ink px-1.5 text-[10px] text-paper">{L("غلاف", "cover")}</span>}
                </button>
              );
            })}
          </div>
          {colorIds.length > 8 && <p className="mt-1 text-xs text-mute">{L("الصور تنعمل لأول 8 ألوان؛ كل الألوان تنباع.", "Photos are made for the first 8 colours; every colour is sold.")}</p>}
        </div>
        {collections.length > 0 && (
          <div>
            <p className="label">{L("المجموعة (اختياري)", "Collection (optional)")}</p>
            <div className="flex flex-wrap gap-2">
              {collections.map((c) => <button key={c.id} type="button" disabled={running} aria-pressed={collectionIds.includes(c.id)} onClick={() => setCollectionIds((l) => toggle(l, c.id))} className={cn("h-9 rounded-full border px-4 text-sm", collectionIds.includes(c.id) ? "border-ink bg-ink font-bold text-paper" : "border-line")}>{ar ? c.name_ar : c.name_en}</button>)}
            </div>
          </div>
        )}
        <details className="rounded-2xl border border-line p-3">
          <summary className="cursor-pointer text-sm font-semibold">{L("الوصف", "Description")} {preset && <span className="text-xs font-normal text-mute">— {L("الوصف المقترح جاهز", "the suggested one is filled in")}</span>}</summary>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <textarea aria-label={L("الوصف", "Description")} rows={7} value={descAr} onChange={(e) => setDescAr(e.target.value)} className="field" dir="rtl" />
            <textarea aria-label={L("الوصف بالإنجليزي", "English description")} rows={7} value={descEn} onChange={(e) => setDescEn(e.target.value)} className="field" dir="ltr" />
          </div>
        </details>
        <label className="flex items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-[var(--color-pine)]" checked={publish} disabled={running} onChange={(e) => setPublish(e.target.checked)} /> {L("انشرها بالمتجر مباشرة (بدون الصح تنحفظ مسودة تراجعها بعدين)", "Publish in the store right away (untick to save as drafts to review)")}
        </label>
      </section>

      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (!running) addFiles(e.dataTransfer.files); }}
        className={cn("card-admin flex flex-col items-center gap-3 border-2 border-dashed p-6 text-center", drag ? "border-pine bg-pine-soft" : "border-line")}>
        <ImagePlus className="size-8 text-pine" />
        <p className="font-bold">{L(`اختار التصاميم — لحد ${MAX_BULK_FILES} ملف بالمرة`, `Choose the designs — up to ${MAX_BULK_FILES} files at once`)}</p>
        <p className="text-xs text-mute">{L("PNG شفاف أفضل شي. كل ملف يصير منتج لحاله باسمه.", "Transparent PNG works best. Each file becomes its own product.")}</p>
        <input ref={input} type="file" accept={IMAGE_TYPES.join(",")} multiple hidden aria-label={L("ملفات التصاميم", "Design files")} onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
        <button type="button" disabled={running} onClick={() => input.current?.click()} className="btn btn-brand">{L("اختار من الجهاز", "Choose files")}</button>
      </div>

      {items.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((x, i) => (
            <li key={x.key} data-bulk-item={x.state} className={cn("card-admin overflow-hidden", x.state === "error" && "border-danger", x.state === "done" && "border-pine")}>
              <div className="relative grid grid-cols-[38%_1fr] gap-px bg-line">
                <div className="relative aspect-square bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:14px_14px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={x.art?.url ?? x.original} alt="" className="absolute inset-0 size-full object-contain p-2" />
                  {x.note && <span className="absolute bottom-1 start-1 rounded-full bg-ink/75 px-2 py-0.5 text-[10px] text-paper">{x.note === "cleaned" ? L("انفرغت ✓", "Cleaned ✓") : x.note === "transparent" ? L("شفاف أصلاً", "Already transparent") : L("ماكو خلفية", "No background")}</span>}
                </div>
                <div className="relative aspect-[4/5] bg-bone">
                  {x.preview
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={x.preview} alt={L("على القطعة", "On the garment")} className="absolute inset-0 size-full object-cover" />
                    : <span className="absolute inset-0 grid place-items-center"><Loader2 className="size-5 animate-spin text-mute" /></span>}
                </div>
                <span className="absolute start-2 top-2 grid size-7 place-items-center rounded-full bg-ink text-xs font-bold text-paper">{i + 1}</span>
              </div>
              <div className="space-y-2 p-3">
                <input aria-label={`${L("اسم المنتج", "Product name")} ${i + 1}`} value={x.name_ar} disabled={running || x.state === "done"} onChange={(e) => patch(x.key, { name_ar: e.target.value })} className="field h-10 text-sm" />
                <input aria-label={`${L("الاسم بالإنجليزي", "English name")} ${i + 1}`} value={x.name_en} disabled={running || x.state === "done"} onChange={(e) => patch(x.key, { name_en: e.target.value })} placeholder={L("الاسم بالإنجليزي (اختياري)", "English name (optional)")} className="field h-10 text-sm" dir="ltr" />
                <div className="flex flex-wrap items-center gap-2">
                  {x.state === "done" ? (
                    <span className="flex items-center gap-1 text-sm font-semibold text-pine"><CheckCircle2 className="size-4" /> {publish ? L("انتشر", "Published") : L("انحفظ", "Saved")} · <Link href={`/${locale}/admin/products/${x.id}`} className="underline">{L("فتح", "Open")}</Link></span>
                  ) : (
                    <>
                      <label className="flex items-center gap-1.5 text-xs">
                        <input type="checkbox" className="size-4 accent-[var(--color-pine)]" checked={x.bg} disabled={running} onChange={(e) => patch(x.key, { bg: e.target.checked, state: "preparing", art: undefined, preview: undefined, note: undefined })} />
                        {L("فرّغ الخلفية", "Remove background")}
                      </label>
                      {x.state === "working" && <Loader2 className="size-4 animate-spin text-pine" />}
                      {!running && <button type="button" onClick={() => setItems((l) => l.filter((y) => y.key !== x.key))} className="ms-auto grid size-9 place-items-center rounded-full border border-line text-danger" aria-label={`${L("شيل", "Remove")} ${i + 1}`}><Trash2 className="size-4" /></button>}
                    </>
                  )}
                </div>
                {x.state === "error" && <p className="flex items-center gap-1 text-xs font-semibold text-danger"><CircleAlert className="size-4 shrink-0" /> {x.message}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {done > 0 && !running && (
        <div className="flex flex-wrap gap-2">
          <Link href={`/${locale}/admin/products`} className="btn btn-outline">{L("كل المنتجات", "All products")}</Link>
          <button type="button" onClick={() => setItems((l) => l.filter((x) => x.state !== "done"))} className="btn btn-outline"><RotateCcw className="size-4" /> {L("دفعة جديدة", "New batch")}</button>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:start-[var(--admin-side,276px)]">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-sm text-mute" aria-live="polite">
            {running ? `${progress} ${L("— خلي الصفحة مفتوحة", "— keep this page open")}` : items.some((x) => x.state === "preparing") ? L("يجهّز المعاينات…", "Preparing previews…") : L(`${pending.length} تصميم جاهز`, `${pending.length} design(s) ready`)}
          </p>
          <button type="button" onClick={() => void publishAll()} disabled={running || !pending.length} className="btn btn-brand" data-testid="bulk-publish">
            {running ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} {publish ? L(`نشر الكل (${pending.length})`, `Publish all (${pending.length})`) : L(`حفظ الكل (${pending.length})`, `Save all (${pending.length})`)}
          </button>
        </div>
      </div>
    </div>
  );
}
