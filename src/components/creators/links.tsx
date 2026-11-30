"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { toast } from "@/components/ui/toast";
import { createCreatorLink, deleteCreatorLink } from "@/lib/actions/creators";

export function LinkMaker({ designs }: { designs: { id: string; title: string }[] }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-2 rounded-[1.5rem] border border-line bg-paper p-4 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const form = e.currentTarget;
      start(async () => {
        const r = await createCreatorLink({ creator_product_id: String(fd.get("design") || "") || null, label: String(fd.get("label") ?? "") });
        if (!r.ok) { toast.error(ar ? "اكتب اسم للرابط" : "Give the link a name"); return; }
        form.reset();
        toast.success(ar ? "انسوّى الرابط ✓" : "Link created ✓");
        router.refresh();
      });
    }}>
      <input name="label" required maxLength={60} className="field" placeholder={ar ? "اسم الرابط (مثلاً: ستوري إنستغرام)" : "Link name (e.g. Instagram story)"} aria-label={ar ? "اسم الرابط" : "Link name"} />
      <select name="design" className="field" aria-label={ar ? "يفتح على" : "Opens"} defaultValue="">
        <option value="">{ar ? "صفحتي" : "My page"}</option>
        {designs.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
      </select>
      <button type="submit" disabled={pending} className="btn btn-brand h-12 gap-2">{pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} {ar ? "رابط جديد" : "New link"}</button>
    </form>
  );
}

export function LinkRow({ id, url, label, design, clicks, orders, pieces }: { id: string; url: string; label: string; design: string | null; clicks: number; orders: number; pieces: number }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  return (
    <li className="space-y-2 rounded-2xl border border-line bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold">{label}</p>
          <p className="text-xs text-mute">{design ? (ar ? `يفتح: ${design}` : `Opens: ${design}`) : (ar ? "يفتح صفحتك" : "Opens your page")}</p>
        </div>
        <button type="button" disabled={pending} onClick={() => { if (!confirm(ar ? "تمسح هالرابط؟ أرقامه تنمسح وياه." : "Delete this link and its numbers?")) return; start(async () => { await deleteCreatorLink(id); router.refresh(); }); }} className="grid size-11 place-items-center rounded-full text-mute hover:text-danger" aria-label={ar ? "مسح الرابط" : "Delete link"}><Trash2 className="size-4" /></button>
      </div>
      <button type="button" onClick={() => { void navigator.clipboard?.writeText(`https://${url}`); setCopied(true); setTimeout(() => setCopied(false), 1600); }} className="flex h-11 w-full items-center justify-between gap-2 rounded-xl bg-bone px-3 font-mono text-sm" dir="ltr" aria-label={ar ? `انسخ ${url}` : `Copy ${url}`}>
        <span className="truncate">{url}</span>{copied ? <Check className="size-4 text-pine" /> : <Copy className="size-4" />}
      </button>
      <dl className="grid grid-cols-3 gap-2 text-center text-sm">
        {[[ar ? "زيارات" : "Visits", clicks], [ar ? "طلبات" : "Orders", orders], [ar ? "قطع" : "Pieces", pieces]].map(([k, v]) => (
          <div key={String(k)} className="rounded-xl bg-bone py-2"><dt className="text-xs text-mute">{k}</dt><dd className="font-bold tabular-nums">{v}</dd></div>
        ))}
      </dl>
    </li>
  );
}
