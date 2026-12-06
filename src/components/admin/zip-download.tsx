"use client";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { zipSync, strToU8 } from "fflate";
import { toast } from "@/components/ui/toast";
import { renderPlacement, type PlacementFile } from "@/components/admin/print-file";
import { cn } from "@/lib/format";
import { isNativeApp, shareFileInApp } from "@/lib/native-app";

/** A file to put in the download, fetched as-is (original bytes, no re-encoding). */
export interface ZipFile { url: string; name: string }
/** A customer's design placement, drawn at print size in the browser. */
export interface ZipPlacements { baseName: string; files: PlacementFile[] }

function save(blob: Blob, name: string) {
  // inside the phone app there are no browser downloads: the share sheet saves it (Files / Photos)
  if (isNativeApp()) { void shareFileInApp(blob, name, name).catch((e) => console.error(e)); return; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** file names that are safe on every system, unique inside the ZIP */
export function safeName(n: string) {
  return n.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 120) || "file";
}
export function extOf(url: string) {
  const m = /\.([a-z0-9]{2,5})(?:\?|#|$)/i.exec(url.split("?")[0] ?? "");
  return m ? m[1]!.toLowerCase() : "png";
}

/**
 * Downloads the original files (one file → that file; several → one ZIP), plus any placements drawn at
 * print size. A file that can't be fetched is skipped and named in "missing.txt" inside the ZIP.
 */
export function ZipDownloadButton({ files, placements = [], zipName, label, ar, className, variant = "outline", testId, zip: forceZip = false }: {
  files: ZipFile[]; placements?: ZipPlacements[]; zipName: string; label: string; ar: boolean;
  className?: string; variant?: "outline" | "brand" | "chip"; testId?: string;
  /** always a ZIP, even for one file */
  zip?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const draws = placements.flatMap((p) => p.files.filter((f) => f.objects.length).map((f) => ({ ...f, baseName: p.baseName })));
  const total = files.length + draws.length;
  if (!total) return null;

  const run = async () => {
    const out: Record<string, Uint8Array> = {};
    const missing: string[] = [];
    const used = new Set<string>();
    const put = (name: string, data: Uint8Array) => {
      let n = safeName(name);
      for (let i = 2; used.has(n.toLowerCase()); i++) n = safeName(name).replace(/(\.[a-z0-9]+)?$/i, (e) => `-${i}${e}`);
      used.add(n.toLowerCase());
      out[n] = data;
    };
    let done = 0;
    setBusy(`0/${total}`);
    try {
      for (const f of files) {
        try {
          const r = await fetch(f.url, { cache: "no-store" });
          if (!r.ok) throw new Error(String(r.status));
          put(f.name, new Uint8Array(await r.arrayBuffer()));
        } catch {
          missing.push(f.name);
        }
        setBusy(`${++done}/${total}`);
      }
      for (const d of draws) {
        try {
          const r = await renderPlacement(d.area, d.objects);
          put(`${d.baseName}-${d.key}-${d.area.cm.width}x${d.area.cm.height}cm-${r.dpi}dpi.png`, new Uint8Array(await r.blob.arrayBuffer()));
        } catch {
          missing.push(`${d.baseName}-${d.key}`);
        }
        setBusy(`${++done}/${total}`);
      }
      const names = Object.keys(out);
      if (!names.length) {
        toast.error(ar ? "الملفات مو موجودة بالتخزين — يمكن انمسحت" : "The files aren't in storage — they may have been deleted");
        return;
      }
      if (names.length === 1 && !missing.length && !draws.length && !forceZip) {
        save(new Blob([out[names[0]!]! as BlobPart]), names[0]!);
      } else {
        if (missing.length) out["missing.txt"] = strToU8(`${ar ? "ملفات ما لكيناها:" : "Files not found:"}\n${missing.join("\n")}\n`);
        // images are already compressed: store them as they are (fast, and the bytes stay the originals)
        const zip = zipSync(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [v, { level: 0 }]])) as never);
        save(new Blob([zip as BlobPart], { type: "application/zip" }), `${safeName(zipName)}.zip`);
      }
      if (missing.length) toast.error(ar ? `نزل ${names.length} ملف — ${missing.length} ما لكيناه` : `Downloaded ${names.length} — ${missing.length} missing`);
      else toast.success(ar ? "نزل التصميم ✓" : "Downloaded ✓");
    } finally {
      setBusy(null);
    }
  };

  return (
    <button type="button" onClick={() => void run()} disabled={!!busy} data-testid={testId}
      className={cn(
        variant === "brand" ? "btn btn-brand h-11 gap-2" : variant === "chip" ? "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-paper px-3 text-xs font-bold hover:border-ink" : "btn btn-outline btn-sm gap-1.5",
        className,
      )}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
      {busy ? (ar ? `يجهّز ${busy}` : `Preparing ${busy}`) : label}
    </button>
  );
}
