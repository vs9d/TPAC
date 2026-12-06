"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, RefreshCw, X, ChevronLeft, ChevronRight, ExternalLink, BookOpen, Gavel } from "lucide-react";
import type { OfficeRole } from "@/lib/office/content";
import type { OfficeLive } from "@/lib/office/live";
import { IMPACTS, impactLabel } from "@/lib/office/decisions";
import { addOfficeDecision, pasteOfficeDecisions, setOfficeDecision, deleteOfficeDecision } from "@/lib/actions/admin/office";
import { AdminForm } from "@/components/admin/form";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/format";
import { Markdown } from "./markdown";
import type { OfficeScene, Pick } from "./scene";

const teamName = (t: string) => (t === "marketing" ? "فريق التسويق" : "فريق التشغيل");
const clock = (iso: string) => new Intl.DateTimeFormat("ar-IQ", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Baghdad" }).format(new Date(iso));
const day = (iso: string) => new Intl.DateTimeFormat("ar-IQ", { day: "numeric", month: "short", timeZone: "Asia/Baghdad" }).format(new Date(iso));

export function Office({ roles, brain, live, locale }: { roles: OfficeRole[]; brain: string; live: OfficeLive; locale: string }) {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<(HTMLElement | null)[]>([]);
  const zoneRefs = useRef<(HTMLElement | null)[]>([]);
  const sceneRef = useRef<OfficeScene | null>(null);
  const [mode, setMode] = useState<"loading" | "3d" | "plan">("loading");
  const [compact, setCompact] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [sheet, setSheet] = useState<"role" | "brain" | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);
  const [tab, setTab] = useState<"pending" | "done">("pending");
  const [refreshing, setRefreshing] = useState(false);

  const decisions = live.decisions ?? [];
  const pending = decisions.filter((d) => d.status === "pending");
  const done = decisions.filter((d) => d.status !== "pending");
  const boardCount = pending.length + live.waiting.length;
  const role = current >= 0 ? roles[current] : null;
  const href = useCallback((u: string) => (u.startsWith("/ar/admin") ? `/${locale}${u.slice(3)}` : u), [locale]);
  const teams = useMemo(() => roles.map((r) => r.team), [roles]);

  const openDecisions = useCallback(() => {
    setSheet(null); setCurrent(-1);
    document.getElementById("decisions")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  const pick = useCallback((p: Pick) => {
    if (p === "board") return openDecisions();
    if (p === "brain") { setCurrent(-1); setSheet("brain"); return; }
    setCurrent(p); setSheet("role");
    stageRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [openDecisions]);

  useEffect(() => {
    let gone = false;
    const host = stageRef.current;
    if (!host) return;
    import("./scene").then(({ mountOfficeScene }) => mountOfficeScene(host, {
      teams,
      labels: () => labelRefs.current,
      zoneLabels: () => zoneRefs.current,
      onPick: pick,
      onCompact: setCompact,
    })).then((s) => {
      if (gone) { s?.dispose(); return; }
      sceneRef.current = s;
      setMode(s ? "3d" : "plan");
    }).catch(() => { if (!gone) setMode("plan"); });
    return () => { gone = true; sceneRef.current?.dispose(); sceneRef.current = null; };
  }, [teams, pick]);

  useEffect(() => { sceneRef.current?.setNotes(boardCount); }, [boardCount, mode]);
  useEffect(() => {
    const s = sceneRef.current; if (!s) return;
    const narrow = (stageRef.current?.clientWidth ?? 1000) <= 640;
    s.setPanel(sheet ? (narrow ? "bottom" : "side") : null);
    s.focus(sheet === "role" ? current : -1, sheet === "role");
  }, [sheet, current, mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setSheet(null); setCurrent(-1); setCopyText(null); }
      if ((e.target as HTMLElement).closest("input,textarea,select") || !sheet) return;
      if (e.key === "ArrowLeft") step(1);
      if (e.key === "ArrowRight") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const step = (d: number) => { const n = roles.length; const i = current < 0 ? (d > 0 ? 0 : n - 1) : (current + d + n) % n; setCurrent(i); setSheet("role"); };

  async function copy(text: string, label: string) {
    try { await navigator.clipboard.writeText(text); toast.success(`انسخ: ${label}`); } catch { setCopyText(text); }
  }
  const roleText = (r: OfficeRole) => `${r.md}\n\n---\nملاحظة: ارفع ملف «عقل الشركة» بنفس هالـProject، وارجعله قبل أي شغل.`;

  const list = (tab === "pending" ? pending : done);

  return (
    <div dir="rtl" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold md:text-3xl">مكتبي</h1>
          <p className="mt-1 text-sm text-mute">عشر أدوار بتحضّر، وإنت بتراجع وبتقرر. الأرقام مباشرة من الموقع، آخر تحديث {clock(live.updatedAt)}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-accent btn-sm" onClick={openDecisions}><Gavel className="size-4" />قراراتي <span className="rounded-full bg-night/10 px-2 tabular-nums">{boardCount}</span></button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setCurrent(-1); setSheet("brain"); }}><BookOpen className="size-4" />عقل الشركة</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={refreshing} onClick={() => { setRefreshing(true); router.refresh(); setTimeout(() => setRefreshing(false), 1200); }}><RefreshCw className={cn("size-4", refreshing && "animate-spin")} />حدّث الأرقام</button>
        </div>
      </div>

      <div ref={stageRef} className="relative h-[min(72svh,720px)] min-h-[420px] overflow-hidden rounded-[1.25rem] border border-line bg-paper">
        {mode === "loading" && <p className="absolute inset-0 grid place-items-center text-sm text-mute">عم يتحضّر المكتب…</p>}

        {mode === "plan" && (
          <div className="absolute inset-0 grid content-start gap-4 overflow-auto p-4">
            {(["marketing", "ops"] as const).map((t) => (
              <section key={t} className={cn("rounded-2xl p-4", t === "marketing" ? "bg-amber/15" : "bg-pine-soft")}>
                <h2 className="font-[family-name:var(--font-display)] font-bold">{teamName(t)}</h2>
                <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
                  {roles.map((r, i) => r.team === t && (
                    <button key={r.id} type="button" onClick={() => pick(i)} className="flex min-h-16 items-center justify-between gap-2 rounded-xl border border-line bg-paper p-3 text-start text-sm font-semibold">
                      <span>{i + 1}. {r.name}</span>
                      {live.desks[r.id]?.badge ? <span className="rounded-full bg-amber px-2 text-xs text-night">{live.desks[r.id]!.badge}</span> : null}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        <div className={cn("pointer-events-none absolute inset-0", mode !== "3d" && "hidden")} aria-hidden={mode !== "3d"}>
          {roles.map((r, i) => {
            const badge = live.desks[r.id]?.badge ?? 0;
            return (
              <button key={r.id} ref={(el) => { labelRefs.current[i] = el; }} type="button" onClick={() => pick(i)}
                className={cn("pointer-events-auto absolute left-0 top-0 flex max-w-[180px] items-center gap-1.5 whitespace-nowrap rounded-full bg-paper py-1 pe-2.5 ps-1 text-[13px] font-semibold shadow-[0_0_0_1px_var(--color-line),0_2px_0_rgba(0,0,0,.06)] will-change-transform",
                  current === i && sheet === "role" && "shadow-[0_0_0_3px_var(--color-amber)]")}>
                <span className={cn("grid size-[22px] flex-none place-items-center rounded-full text-xs", r.team === "marketing" ? "bg-amber text-night" : "bg-pine text-white")}>{i + 1}</span>
                <span className={cn("truncate", compact && !(current === i && sheet === "role") && "hidden")}>{r.name}</span>
                {badge > 0 && <span className="rounded-full bg-danger px-1.5 text-[11px] leading-5 text-white tabular-nums" aria-label={`${badge} بانتظارك`}>{badge}</span>}
              </button>
            );
          })}
          <button ref={(el) => { labelRefs.current[roles.length] = el; }} type="button" onClick={openDecisions}
            className="pointer-events-auto absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-ink py-1 pe-3 ps-1 text-[13px] font-semibold text-paper">
            <span className="grid size-[22px] place-items-center rounded-full bg-amber text-xs text-night tabular-nums">{boardCount}</span>قراراتي
          </button>
          <button ref={(el) => { labelRefs.current[roles.length + 1] = el; }} type="button" onClick={() => pick("brain")}
            className="pointer-events-auto absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-ink py-1 pe-3 ps-1 text-[13px] font-semibold text-paper">
            <span className="grid size-[22px] place-items-center rounded-full bg-amber text-night"><BookOpen className="size-3.5" /></span>عقل الشركة
          </button>
          {(["marketing", "ops"] as const).map((t, k) => (
            <span key={t} ref={(el) => { zoneRefs.current[k] = el; }} className={cn("absolute left-0 top-0 whitespace-nowrap rounded-lg px-3 py-1.5 font-[family-name:var(--font-display)] text-[15px] font-bold", t === "marketing" ? "bg-amber/20 text-amber-deep" : "bg-pine-soft text-pine-deep")}>{teamName(t)}</span>
          ))}
        </div>

        {mode === "3d" && !sheet && <p className="pointer-events-none absolute bottom-3 start-4 hidden rounded-full bg-paper/90 px-3 py-1.5 text-xs text-mute sm:block">اسحب لتدوّر، وقرّب بإصبعين أو بعجلة الماوس، واكبس على أي طاولة.</p>}
        {mode === "3d" && <>
          <button type="button" onClick={() => step(-1)} aria-label="الدور السابق" className="absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-line bg-paper max-sm:top-auto max-sm:bottom-3 max-sm:translate-y-0"><ChevronRight className="size-5" /></button>
          <button type="button" onClick={() => step(1)} aria-label="الدور التالي" className="absolute left-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-line bg-paper max-sm:top-auto max-sm:bottom-3 max-sm:translate-y-0"><ChevronLeft className="size-5" /></button>
        </>}

        {sheet && (
          <aside role="dialog" aria-label={sheet === "brain" ? "عقل الشركة" : role?.name}
            className="absolute z-10 flex flex-col overflow-hidden border border-line bg-paper shadow-[0_18px_40px_rgba(0,0,0,.18)] max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[64%] max-sm:rounded-t-3xl sm:bottom-3 sm:left-3 sm:top-3 sm:w-[min(420px,calc(100%-24px))] sm:rounded-3xl">
            <header className="flex items-start gap-3 border-b border-line p-4">
              <div className="min-w-0">
                {sheet === "role" && role ? <>
                  <span className={cn("mb-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", role.team === "marketing" ? "bg-amber/20 text-amber-deep" : "bg-pine-soft text-pine-deep")}>{teamName(role.team)} · {current + 1}</span>
                  <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold">{role.name}</h2>
                </> : <>
                  <span className="mb-1 inline-block rounded-full bg-pine-soft px-2.5 py-0.5 text-xs font-semibold text-pine-deep">كل الأدوار بترجعله</span>
                  <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold">عقل الشركة</h2>
                </>}
              </div>
              <button type="button" onClick={() => { setSheet(null); setCurrent(-1); }} aria-label="سكّر" className="ms-auto grid size-11 flex-none place-items-center rounded-full border border-line"><X className="size-5" /></button>
            </header>
            <div className="overflow-y-auto overscroll-contain p-4">
              {sheet === "role" && role ? <RoleCard role={role} desk={live.desks[role.id]} href={href} onCopy={() => copy(roleText(role), role.name)} onCopyBrain={() => copy(brain, "عقل الشركة")} /> : <>
                <button type="button" className="btn btn-accent btn-sm mb-3" onClick={() => copy(brain, "عقل الشركة")}><Copy className="size-4" />انسخ عقل الشركة</button>
                <p className="mb-3 text-xs text-mute">عبّي الأشياء اللي بين [ ] قبل ما ترفعه لأي Project. لتعديله: office/00-company-brain.md.</p>
                <Markdown src={brain} />
              </>}
            </div>
          </aside>
        )}
      </div>

      <nav aria-label="الأدوار" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {roles.map((r, i) => (
          <button key={r.id} type="button" onClick={() => pick(i)} className={cn("flex min-h-11 flex-none items-center gap-2 rounded-full border px-3.5 text-sm font-semibold", current === i && sheet === "role" ? "border-ink bg-ink text-paper" : "border-line bg-paper")}>
            <i className={cn("size-2.5 rounded-full", r.team === "marketing" ? "bg-amber" : "bg-pine")} />{r.name}
            {(live.desks[r.id]?.badge ?? 0) > 0 && <span className="rounded-full bg-danger px-1.5 text-[11px] leading-5 text-white tabular-nums">{live.desks[r.id]!.badge}</span>}
          </button>
        ))}
      </nav>

      <section id="decisions" className="scroll-mt-20 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold md:text-2xl">قراراتي</h2>
            <p className="mt-1 text-sm text-mute">كل إشي فيه فلوس أو زبون أو نشر بيستنى قرارك هون. ولا دور بيكمّل قبل ما توافق.</p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="card-admin p-5">
            <h3 className="font-semibold">من الموقع هلأ</h3>
            {live.waiting.length ? (
              <ul className="mt-3 divide-y divide-line">
                {live.waiting.map((w) => (
                  <li key={w.key}>
                    <Link href={w.href} className="flex min-h-12 items-center gap-3 py-2 hover:text-pine">
                      <span className="grid min-w-9 place-items-center rounded-full bg-amber/20 px-2 py-0.5 text-sm font-bold text-amber-deep tabular-nums">{w.count >= 10 && w.key === "stock" ? <bdi dir="ltr">10+</bdi> : w.count}</span>
                      <span className="flex-1 text-sm">{w.label}<span className="block text-xs text-mute">{roles.find((r) => r.id === w.role)?.name}</span></span>
                      <ExternalLink className="size-4 text-mute" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm text-mute">ما في إشي بالموقع بيستناك هلأ.</p>}
          </div>

          <div className="card-admin p-5">
            {live.decisions === null ? (
              <div className="text-sm">
                <h3 className="font-semibold">قرارات الأدوار</h3>
                <p className="mt-2 text-mute">لحفظ قراراتك هون، شغّل الملف <code dir="ltr">supabase/add-office.sql</code> مرة وحدة من Supabase ← SQL Editor، وبعدها حدّث الصفحة.</p>
              </div>
            ) : <>
              <div className="flex gap-2" role="tablist">
                {(["pending", "done"] as const).map((k) => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("min-h-10 flex-1 rounded-full border text-sm font-semibold", tab === k ? "border-ink bg-ink text-paper" : "border-line")}>
                    {k === "pending" ? `بانتظاري ${pending.length}` : `خلصت ${done.length}`}
                  </button>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                {list.length ? list.map((d) => (
                  <div key={d.id} className={cn("rounded-2xl border border-line p-3", d.impact === "money" && "border-s-4 border-s-amber")}>
                    <p className="text-sm">{d.body}</p>
                    {d.suggestion && <p className="mt-1.5 rounded-lg bg-bone px-2.5 py-1.5 text-sm">الاقتراح: {d.suggestion}</p>}
                    <p className="mt-1.5 text-xs text-mute">
                      {roles.find((r) => r.id === d.role)?.name ?? "بدون دور"} · {impactLabel(d.impact)} · {day(d.created_at)}
                      {d.status === "approved" && <b className="ms-2 text-success">وافقت</b>}
                      {d.status === "rejected" && <b className="ms-2 text-danger">رفضت</b>}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {d.status === "pending" ? <>
                        <DecisionButton id={d.id} status="approved" className="btn-brand">وافقت</DecisionButton>
                        <DecisionButton id={d.id} status="rejected" className="btn-outline">رفضت</DecisionButton>
                      </> : <DecisionButton id={d.id} status="pending" className="btn-outline">رجّعها</DecisionButton>}
                      <AdminForm action={deleteOfficeDecision}><input type="hidden" name="id" value={d.id} /><button className="btn btn-ghost btn-sm">احذف</button></AdminForm>
                    </div>
                  </div>
                )) : <p className="py-6 text-center text-sm text-mute">{tab === "pending" ? "ما في قرارات بانتظارك. لما دور يحطلك إشي تحت «قراراتي»، ضيفه من تحت." : "لسا ما قررت إشي."}</p>}
              </div>

              <details className="mt-4 rounded-2xl border border-line" open={!pending.length}>
                <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-sm font-semibold">أضف قرار جديد</summary>
                <AdminForm action={addOfficeDecision} resetOnSuccess className="grid gap-3 p-4 pt-1">
                  <div><label className="label" htmlFor="office-body">شو القرار؟</label><textarea id="office-body" name="body" required maxLength={1000} rows={2} className="field text-base" placeholder="مثلاً: نعتمد كود خصم 10% لرجعة الجامعات؟" /></div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><label className="label" htmlFor="office-role">من أي دور</label><RoleSelect id="office-role" roles={roles} defaultValue={role?.id} /></div>
                    <div><label className="label" htmlFor="office-impact">التأثير</label><select id="office-impact" name="impact" className="field h-11 text-base">{IMPACTS.map(([k, ar]) => <option key={k} value={k}>{ar}</option>)}</select></div>
                  </div>
                  <div><label className="label" htmlFor="office-sug">اقتراح الدور (اختياري)</label><input id="office-sug" name="suggestion" maxLength={1000} className="field h-11 text-base" autoComplete="off" /></div>
                  <button className="btn btn-brand btn-sm justify-self-start">أضف لقراراتي</button>
                </AdminForm>
              </details>
              <details className="mt-2 rounded-2xl border border-line">
                <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-sm font-semibold">ألصق قسم «قراراتي» من رد أي دور</summary>
                <AdminForm action={pasteOfficeDecisions} resetOnSuccess className="grid gap-3 p-4 pt-1">
                  <p className="text-xs text-mute">انسخ الأسطر اللي تحت «قراراتي:» من رد الدور. كل سطر بيبلّش بـ «-» بيصير قرار.</p>
                  <textarea name="text" required rows={4} className="field text-base" aria-label="النص الملصوق" />
                  <div><label className="label" htmlFor="office-paste-role">من أي دور</label><RoleSelect id="office-paste-role" roles={roles} defaultValue={role?.id} /></div>
                  <button className="btn btn-brand btn-sm justify-self-start">حوّلها لقرارات</button>
                </AdminForm>
              </details>
            </>}
          </div>
        </div>
      </section>

      {copyText != null && (
        <div role="dialog" aria-modal="true" aria-label="انسخ النص" className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" onClick={(e) => { if (e.target === e.currentTarget) setCopyText(null); }}>
          <div className="grid w-full max-w-xl gap-3 rounded-3xl bg-paper p-4">
            <strong>ما زبط النسخ التلقائي. النص محدد، انسخه من هون.</strong>
            <textarea readOnly value={copyText} className="field min-h-[40vh] text-sm" ref={(el) => { el?.focus(); el?.select(); }} />
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCopyText(null)}>تم</button>
          </div>
        </div>
      )}
    </div>
  );
}

function RoleSelect({ id, roles, defaultValue }: { id: string; roles: OfficeRole[]; defaultValue?: string }) {
  return (
    <select id={id} name="role" key={defaultValue ?? ""} defaultValue={defaultValue ?? ""} className="field h-11 text-base">
      <option value="">بدون دور</option>
      {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
    </select>
  );
}

function DecisionButton({ id, status, className, children }: { id: string; status: string; className: string; children: React.ReactNode }) {
  return (
    <AdminForm action={setOfficeDecision}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} />
      <button className={cn("btn btn-sm", className)}>{children}</button>
    </AdminForm>
  );
}

function RoleCard({ role, desk, href, onCopy, onCopyBrain }: { role: OfficeRole; desk?: OfficeLive["desks"][string]; href: (u: string) => string; onCopy: () => void; onCopyBrain: () => void }) {
  return (
    <div className="space-y-4">
      <p className="text-base">{role.job}</p>
      {!!desk?.metrics.length && (
        <div className="grid grid-cols-2 gap-2">
          {desk.metrics.map((m) => {
            const body = <>
              <span className={cn("block font-[family-name:var(--font-display)] text-lg font-bold tabular-nums", m.tone === "warn" && m.value !== "0" && m.value !== "٠" ? "text-amber-deep" : m.tone === "good" ? "text-pine" : "")}>{m.value}</span>
              <span className="block text-xs text-mute">{m.label}</span>
            </>;
            return m.href
              ? <Link key={m.label} href={m.href} className="rounded-xl border border-line bg-bone/50 p-2.5 hover:border-pine">{body}</Link>
              : <div key={m.label} className="rounded-xl border border-line bg-bone/50 p-2.5">{body}</div>;
          })}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-accent btn-sm" onClick={onCopy}><Copy className="size-4" />انسخ التعليمات</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={onCopyBrain}>انسخ عقل الشركة</button>
      </div>
      <p className="text-xs text-mute">الصق التعليمات بـProject جديد لهالدور، وارفع معها ملف «عقل الشركة».</p>
      <div>
        <h3 className="mb-1.5 text-sm font-bold">بيحتاج منك</h3>
        <ul className="space-y-1 text-sm">{role.needs.map((x) => <li key={x} className="flex gap-2"><span className="mt-2 size-2 flex-none rounded-full bg-pine" />{x}</li>)}</ul>
      </div>
      <div>
        <h3 className="mb-1.5 text-sm font-bold">ممنوع يعمله لحاله</h3>
        <ul className="space-y-1 text-sm">{role.never.map((x) => <li key={x} className="flex gap-2"><X className="mt-0.5 size-4 flex-none text-danger" />{x}</li>)}</ul>
      </div>
      <p className="rounded-xl bg-pine-soft px-3 py-2 text-sm text-pine-deep">الدور بيحضّر، وإنت بتراجع وبتقرر. كل مهمة إنت بتبلّشها.</p>
      <div>
        <h3 className="mb-1.5 text-sm font-bold">افتح</h3>
        <div className="flex flex-wrap gap-2">
          {role.links.map(([t, u]) => u.startsWith("http")
            ? <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm"><bdi>{t}</bdi></a>
            : <Link key={u} href={href(u)} className="btn btn-outline btn-sm"><bdi>{t}</bdi></Link>)}
        </div>
      </div>
      <details className="rounded-2xl border border-line">
        <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-sm font-semibold">التعليمات كاملة</summary>
        <div className="px-4 pb-4"><Markdown src={role.md} /></div>
      </details>
    </div>
  );
}
