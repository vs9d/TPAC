"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, UserPlus, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { toast } from "@/components/ui/toast";
import { inviteCollaborator, removeCollaborator, respondCollaboration } from "@/lib/actions/creators";

export interface CollabRow { id: string; username: string; display_name: string; share_percent: number; status: string }

/** On a design: invite partners by @username with a share of its earnings; see and end partnerships. */
export function CollabManager({ listingId, rows }: { listingId: string; rows: CollabRow[] }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const router = useRouter();
  const [pending, start] = useTransition();
  const used = rows.filter((r) => r.status !== "declined").reduce((a, r) => a + r.share_percent, 0);
  const ERR: Record<string, [string, string]> = {
    no_creator: ["ماكو مبدع مفعّل بهالاسم", "No active creator with that username"],
    self: ["ما تكدر تدعو نفسك", "You can't invite yourself"],
    too_much: ["مجموع حصص الشركاء ما يتعدى ٩٠٪ — حصتك لازم تبقى ١٠٪ على الأقل", "Partners can share at most 90% — you keep at least 10%"],
  };
  return (
    <section className="space-y-3 rounded-[1.5rem] border border-line bg-paper p-5" aria-label={ar ? "شركاء التصميم" : "Design partners"}>
      <h3 className="font-bold">🤝 {ar ? "شركاء التصميم" : "Design partners"}</h3>
      <p className="text-xs text-mute">{ar ? `تصميم مشترك؟ ادعو مبدع ثاني بحصة من أرباح هالتصميم. الحصة تبدي من أول بيعة بعد ما يقبل. حصتك هسه ${100 - used}٪.` : `A joint design? Invite another creator with a share of its earnings, from the first sale after they accept. Your share now: ${100 - used}%.`}</p>
      {rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-bone p-3 text-sm">
              <span><b>{r.display_name}</b> <span className="text-mute" dir="ltr">@{r.username}</span> · {r.share_percent}٪ · <span className={r.status === "accepted" ? "text-pine" : "text-mute"}>{r.status === "accepted" ? (ar ? "شريك ✓" : "Partner ✓") : r.status === "pending" ? (ar ? "ينتظر الموافقة" : "Invited") : (ar ? "رفض" : "Declined")}</span></span>
              <button type="button" disabled={pending} onClick={() => { if (!confirm(ar ? "تنهي هالشراكة؟ (للمبيعات الجاية بس)" : "End this partnership? (future sales only)")) return; start(async () => { await removeCollaborator(r.id); router.refresh(); }); }} className="grid size-11 place-items-center rounded-full text-mute hover:text-danger" aria-label={ar ? "إنهاء الشراكة" : "End partnership"}><X className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <form className="grid gap-2 sm:grid-cols-[1fr_7rem_auto]" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const form = e.currentTarget;
        start(async () => {
          const r = await inviteCollaborator({ creator_product_id: listingId, username: String(fd.get("username") ?? ""), share_percent: Math.round(Number(fd.get("share")) || 0) });
          if (!r.ok) { toast.error((ERR[r.error] ?? ["تأكد من الاسم والحصة (١–٩٠٪)", "Check the username and share (1–90%)"])[ar ? 0 : 1]); return; }
          form.reset();
          toast.success(ar ? "انرسلت الدعوة ✓" : "Invitation sent ✓");
          router.refresh();
        });
      }}>
        <input name="username" required dir="ltr" autoCapitalize="off" className="field" placeholder="@username" aria-label={ar ? "اسم مستخدم المبدع" : "Creator's username"} />
        <input name="share" type="number" required min={1} max={90} className="field" placeholder="%" aria-label={ar ? "حصته ٪" : "Their share %"} />
        <button type="submit" disabled={pending} className="btn btn-outline h-12 gap-2">{pending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />} {ar ? "ادعو" : "Invite"}</button>
      </form>
    </section>
  );
}

/** An invitation to someone else's design: accept or decline. */
export function CollabInvite({ id }: { id: string }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const router = useRouter();
  const [pending, start] = useTransition();
  const answer = (accept: boolean) => start(async () => {
    const r = await respondCollaboration({ id, accept });
    if (!r.ok) { toast.error(ar ? "ما صار — يمكن انلغت الدعوة" : "Couldn't — the invitation may be gone"); return; }
    toast.success(accept ? (ar ? "صرت شريك ✓" : "You're a partner ✓") : (ar ? "انرفضت الدعوة" : "Declined"));
    router.refresh();
  });
  return (
    <div className="flex gap-2">
      <button type="button" disabled={pending} onClick={() => answer(true)} className="btn btn-brand h-11 gap-1 px-4"><Check className="size-4" /> {ar ? "اقبل" : "Accept"}</button>
      <button type="button" disabled={pending} onClick={() => answer(false)} className="btn btn-outline h-11 px-4">{ar ? "ارفض" : "Decline"}</button>
    </div>
  );
}
