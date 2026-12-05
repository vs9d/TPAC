"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, ImageOff } from "lucide-react";
import { ZipDownloadButton, extOf, type ZipFile } from "@/components/admin/zip-download";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/format";

export interface GridDesign {
  id: string;
  title: string;
  slug: string;
  productId: string;
  type: string | null;
  status: string;
  statusLabel: string;
  statusTone: string;
  published: boolean;
  mockup: string | null;
  files: { url: string; path: string | null; area: string; area_code: string; width: number | null; height: number | null; cm_w: number | null; cm_h: number | null }[];
  pieces: number;
}

/**
 * The creator's designs for the print team: the original artwork next to the hoodie mockup, the design's
 * id, type and status; download one design's original files, or tick several and get one ZIP.
 */
export function CreatorDesignsGrid({ designs, username, highlight, locale }: { designs: GridDesign[]; username: string; highlight?: string | null; locale: "ar" | "en" }) {
  const ar = locale === "ar";
  const t = (a: string, e: string) => (ar ? a : e);
  const [picked, setPicked] = useState<Set<string>>(new Set(highlight && designs.some((d) => d.id === highlight) ? [highlight] : []));

  useEffect(() => {
    if (!highlight) return;
    document.getElementById(`d-${highlight}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlight]);

  const filesOf = (d: GridDesign): ZipFile[] => d.files.map((f) => ({ url: f.url, name: `${username}-${d.slug}-${f.area_code}.${extOf(f.path ?? f.url)}` }));
  const withFiles = designs.filter((d) => d.files.length);
  const selected = useMemo(() => designs.filter((d) => picked.has(d.id)), [designs, picked]);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOn = withFiles.length > 0 && withFiles.every((d) => picked.has(d.id));

  if (!designs.length) return <p className="text-sm text-mute">{t("ماكو تصاميم بعد.", "No designs yet.")}</p>;

  return (
    <div className="space-y-4" data-creator-designs>
      <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-paper/95 p-2 backdrop-blur">
        <button type="button" onClick={() => setPicked(allOn ? new Set() : new Set(withFiles.map((d) => d.id)))} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-bold hover:border-ink">
          <span className={cn("inline-flex size-4 items-center justify-center rounded border", allOn ? "border-ink bg-ink text-paper" : "border-mute")}>{allOn && <Check className="size-3" />}</span>
          {allOn ? t("شيل التحديد", "Clear") : t("حدّد الكل", "Select all")}
        </button>
        <span className="text-xs text-mute">{t(`محدد ${selected.length} من ${designs.length}`, `${selected.length} of ${designs.length} selected`)}</span>
        <div className="ms-auto">
          {selected.length > 0 ? (
            <ZipDownloadButton key={selected.map((d) => d.id).join()} variant="brand" ar={ar} testId="creator-zip" zip
              zipName={`${username}-designs-${selected.length}`}
              label={t(`تحميل المحدد ZIP (${selected.length})`, `Download selected ZIP (${selected.length})`)}
              files={selected.flatMap(filesOf)} />
          ) : <span className="text-xs text-mute">{t("حدّد تصاميم حتى تنزّلها سوا", "Tick designs to download them together")}</span>}
        </div>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {designs.map((d) => {
          const on = picked.has(d.id);
          const art = d.files[0];
          return (
            <li key={d.id} id={`d-${d.id}`} data-design={d.id} data-highlight={highlight === d.id ? "1" : undefined}
              className={cn("scroll-mt-24 overflow-hidden rounded-2xl border bg-paper transition-shadow", highlight === d.id ? "border-amber ring-4 ring-amber/30" : on ? "border-ink" : "border-line")}>
              <div className="relative grid grid-cols-2 gap-px bg-line">
                <figure className="relative aspect-square bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
                  {art
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={art.url} alt={t("التصميم الأصلي", "Original design")} loading="lazy" className="absolute inset-0 size-full object-contain p-2" />
                    : <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[11px] text-mute"><ImageOff className="size-5" />{t("ماكو ملف", "No file")}</span>}
                  <figcaption className="absolute bottom-1 start-1 rounded-full bg-ink/75 px-2 py-0.5 text-[10px] text-paper">{t("التصميم", "Design")}</figcaption>
                </figure>
                <figure className="relative aspect-square bg-bone">
                  {d.mockup
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={d.mockup} alt={t("الموك أب", "Mockup")} loading="lazy" className="absolute inset-0 size-full object-cover" />
                    : <span className="absolute inset-0 flex items-center justify-center text-[11px] text-mute"><ImageOff className="size-5" /></span>}
                  <figcaption className="absolute bottom-1 start-1 rounded-full bg-ink/75 px-2 py-0.5 text-[10px] text-paper">{t("على الهودي", "Mockup")}</figcaption>
                </figure>
                {d.files.length > 0 && (
                  <button type="button" onClick={() => toggle(d.id)} aria-pressed={on} aria-label={on ? t("شيل التحديد", "Unselect") : t("حدّد", "Select")}
                    className={cn("absolute end-2 top-2 inline-flex size-9 items-center justify-center rounded-full border-2 shadow", on ? "border-ink bg-ink text-paper" : "border-white bg-white/90 text-transparent")}>
                    <Check className="size-4" />
                  </button>
                )}
              </div>
              <div className="space-y-2 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate font-bold">{d.title}</p>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", d.statusTone)}>{d.statusLabel}</span>
                </div>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-mute">
                  {d.type && <span>{d.type}</span>}
                  <button type="button" className="inline-flex items-center gap-1 rounded bg-bone px-1.5 py-0.5 font-mono text-[10px] text-ink" dir="ltr" title={d.id}
                    onClick={() => { void navigator.clipboard?.writeText(d.id).then(() => toast.success(t("انتسخ المعرّف", "ID copied"))).catch(() => undefined); }}>
                    ID {d.id.slice(0, 8)} <Copy className="size-3" />
                  </button>
                  <span>{t(`${d.pieces} قطعة مبيوعة`, `${d.pieces} sold`)}</span>
                </p>
                {d.files.length > 0 && (
                  <p className="text-[11px] text-mute">{d.files.map((f) => `${f.area}${f.width && f.height ? ` ${f.width}×${f.height}px` : ""}${f.cm_w ? ` · ${f.cm_w}×${f.cm_h} ${t("سم", "cm")}` : ""}`).join(" — ")}</p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <ZipDownloadButton variant="chip" ar={ar} testId="design-download" zipName={`${username}-${d.slug}`}
                    label={t(d.files.length > 1 ? `تحميل الأصلي (${d.files.length})` : "تحميل الأصلي", d.files.length > 1 ? `Download originals (${d.files.length})` : "Download original")}
                    files={filesOf(d)} />
                  {d.published && <a href={`/${locale}/product/${d.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-bold hover:border-ink"><ExternalLink className="size-3.5" />{t("بالمتجر", "In store")}</a>}
                  <Link href={`/${locale}/admin/products/${d.productId}`} className="inline-flex min-h-9 items-center rounded-full border border-line px-3 text-xs font-bold hover:border-ink">{t("المنتج", "Product")}</Link>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
