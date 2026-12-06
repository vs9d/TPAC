"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Share2, Smartphone, X } from "lucide-react";
import QRCode from "qrcode";
import { useI18n } from "@/components/i18n-provider";
import { toast } from "@/components/ui/toast";
import { createCreatorLink } from "@/lib/actions/creators";
import { formatIQD } from "@/lib/format";
import { isNativeApp, shareFileInApp } from "@/lib/native-app";

const W = 1080;
const H = 1920;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // product photos come from storage; the canvas must stay exportable
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * A ready-to-post Instagram/TikTok story for one design: the mockup, name, price, the creator's name,
 * and a QR + short tracked link (thetpac.com/c/…), so the creator sees which story brought sales.
 * Drawn in the browser (Arabic text shaped correctly by the page's own fonts); shared or saved in one tap.
 */
export function StoryMaker({ listingId, image, title, price, creatorName }: { listingId: string; image: string | null; title: string; price: number; creatorName: string }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const build = async () => {
    setOpen(true);
    if (file) return;
    setBusy(true);
    try {
      const link = await createCreatorLink({ creator_product_id: listingId, label: ar ? "ستوري" : "Story" });
      if (!link.ok) throw new Error(link.error);
      const short = `thetpac.com/c/${link.code}`;
      const canvas = canvasRef.current!;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d")!;
      const font = getComputedStyle(document.body).fontFamily || "sans-serif";
      await document.fonts?.ready;
      // background
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#376352");
      g.addColorStop(1, "#0f1513");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // logo
      const logo = await loadImage("/brand/tpac-logo-white.png").catch(() => null);
      if (logo) { const lw = 260; ctx.drawImage(logo, (W - lw) / 2, 90, lw, (lw * logo.height) / logo.width); }
      // the design on the garment
      roundRect(ctx, 80, 300, W - 160, 1080, 56);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "#f3efe7";
      ctx.fillRect(80, 300, W - 160, 1080);
      if (image) {
        const photo = await loadImage(image).catch(() => null);
        if (photo) {
          const s = Math.max((W - 160) / photo.width, 1080 / photo.height);
          const pw = photo.width * s, ph = photo.height * s;
          ctx.drawImage(photo, 80 + (W - 160 - pw) / 2, 300 + (1080 - ph) / 2, pw, ph);
        }
      }
      ctx.restore();
      // texts
      ctx.direction = ar ? "rtl" : "ltr";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 76px ${font}`;
      ctx.fillText(title.length > 26 ? `${title.slice(0, 25)}…` : title, W / 2, 1490, W - 120);
      ctx.fillStyle = "#e3963c";
      ctx.font = `800 64px ${font}`;
      ctx.fillText(formatIQD(price, locale), W / 2, 1580);
      ctx.fillStyle = "rgba(255,255,255,.8)";
      ctx.font = `600 40px ${font}`;
      ctx.fillText(ar ? `تصميم ${creatorName} · اطبعه من TPAC` : `Designed by ${creatorName} · printed by TPAC`, W / 2, 1650, W - 120);
      // QR + link
      const qr = await loadImage(await QRCode.toDataURL(`https://${short}`, { margin: 1, width: 220, color: { dark: "#0f1513", light: "#ffffff" } }));
      roundRect(ctx, W / 2 - 360, 1700, 720, 170, 36);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.drawImage(qr, ar ? W / 2 + 180 : W / 2 - 340, 1715, 140, 140);
      ctx.fillStyle = "#0f1513";
      ctx.textAlign = ar ? "right" : "left";
      ctx.font = `800 38px ${font}`;
      ctx.fillText(ar ? "اطلبه هسه" : "Order now", ar ? W / 2 + 150 : W / 2 - 170, 1775);
      ctx.direction = "ltr";
      ctx.font = `700 34px ${font}`;
      ctx.fillText(short, ar ? W / 2 + 150 : W / 2 - 170, 1830);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      if (!blob) throw new Error("export");
      const f = new File([blob], `tpac-story-${link.code}.png`, { type: "image/png" });
      setFile(f);
      setPreview(URL.createObjectURL(blob));
    } catch {
      toast.error(ar ? "ما قدرنا نجهّز الصورة — جرّب مرة ثانية" : "Couldn't make the image — try again");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    if (!file) return;
    const data = { files: [file], title, text: ar ? `«${title}» من تصميمي على TPAC 🔥` : `“${title}” — my design on TPAC 🔥` };
    if (await shareFileInApp(file, file.name, title).catch(() => false)) return;
    if (navigator.canShare?.(data)) {
      await navigator.share(data).catch(() => undefined);
    } else {
      download();
    }
  };
  const download = () => {
    if (!file || !preview) return;
    if (isNativeApp()) return void shareFileInApp(file, file.name, title).catch(() => undefined);
    const a = document.createElement("a");
    a.href = preview;
    a.download = file.name;
    a.click();
  };

  return (
    <>
      <button type="button" onClick={() => void build()} className="btn btn-outline h-11 w-full gap-2 text-sm">
        <Smartphone className="size-4" aria-hidden="true" /> {ar ? "صورة ستوري" : "Story image"}
      </button>
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/60 p-3 sm:items-center" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label={ar ? "صورة ستوري" : "Story image"} className="w-full max-w-sm rounded-[1.5rem] bg-paper p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <p className="font-bold">{ar ? "ستوري جاهز للنشر" : "Ready-to-post story"}</p>
              <button type="button" onClick={() => setOpen(false)} className="grid size-11 place-items-center rounded-full" aria-label={ar ? "إغلاق" : "Close"}><X className="size-5" /></button>
            </div>
            <div className="mx-auto aspect-[9/16] w-full max-w-[16rem] overflow-hidden rounded-2xl bg-bone">
              {busy || !preview ? <div className="grid size-full place-items-center"><Loader2 className="size-8 animate-spin text-mute" aria-label={ar ? "جاري التجهيز" : "Preparing"} /></div> : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt={ar ? "معاينة الستوري" : "Story preview"} className="size-full object-cover" />
              )}
            </div>
            <p className="mt-3 text-center text-xs text-mute">{ar ? "الرابط والـ QR خاصين بهالستوري — تشوف زياراته ومبيعاته بـ «روابطي»." : "The link and QR are this story's own — see its visits and sales in “My links”."}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" disabled={!file} onClick={() => void share()} className="btn btn-brand h-12 gap-2"><Share2 className="size-4" /> {ar ? "شارك" : "Share"}</button>
              <button type="button" disabled={!file} onClick={download} className="btn btn-outline h-12 gap-2"><Download className="size-4" /> {ar ? "نزّل" : "Save"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
