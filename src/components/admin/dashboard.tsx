"use client";
import Link from "next/link";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import { ArrowUpRight, ArrowDownRight, Minus, ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { cn } from "@/lib/format";

const ease = [0.16, 1, 0.3, 1] as const;
const container: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } } };
const child: Variants = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease } } };

/** Children marked <Rise> fade up one after another. */
export function Stagger({ children, className }: { children: React.ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} variants={container} initial={reduce ? false : "hidden"} animate="show">
      {children}
    </motion.div>
  );
}

export function Rise({ children, className, lift = false }: { children: React.ReactNode; className?: string; lift?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} variants={child} whileHover={lift && !reduce ? { y: -3, transition: { duration: 0.2 } } : undefined}>
      {children}
    </motion.div>
  );
}

/** A white rounded card with a title row and an optional "see all" link. */
export function Panel({ title, subtitle, href, hrefLabel, actions, children, className, bodyClassName }: {
  title: string; subtitle?: string; href?: string; hrefLabel?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string;
}) {
  const { locale } = useI18n();
  const Chevron = locale === "ar" ? ChevronLeft : ChevronRight;
  return (
    <section className={cn("h-full rounded-[24px] border border-line/70 bg-paper shadow-[0_1px_2px_rgba(12,18,16,.04)]", className)}>
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <h2 className="text-base font-bold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-mute">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {actions}
          {href && (
            <Link href={href} className="inline-flex h-9 items-center gap-1 rounded-full border border-line/80 ps-3 pe-2 text-xs font-semibold text-mute transition-colors hover:border-ink/30 hover:text-ink">
              {hrefLabel}<Chevron className="size-3.5" />
            </Link>
          )}
        </div>
      </div>
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

/** "+12%" against the period before — arrow + sign, never colour alone. */
export function Trend({ now, before, label, onDark = false }: { now: number; before: number; label: string; onDark?: boolean }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  let pct: number | null = null;
  if (before > 0) pct = Math.round(((now - before) / before) * 100);
  const up = pct === null ? now > 0 : pct > 0;
  const flat = pct === 0 || (pct === null && now === 0);
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  const text = flat ? "0%" : pct === null ? (ar ? "جديد" : "new") : `${pct > 0 ? "+" : ""}${new Intl.NumberFormat(ar ? "ar-IQ" : "en-US").format(pct)}%`;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
      <span dir="ltr" className={cn("inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-bold", onDark ? (flat ? "bg-paper/10 text-paper/70" : up ? "bg-paper/10 text-[#8fd3b2]" : "bg-paper/10 text-[#ff9a8c]") : flat ? "bg-bone text-mute" : up ? "bg-pine/15 text-pine" : "bg-danger/10 text-danger")}>
        <Icon className="size-3" strokeWidth={2.5} aria-hidden />{text}
      </span>
      <span className={onDark ? "text-paper/55" : "text-mute"}>{label}</span>
    </div>
  );
}

/** One KPI: icon, label, big number, trend. `dark` is the featured card. */
export function KpiCard({ icon, label, value, children, dark = false, href }: { icon: React.ReactNode; label: string; value: string; children?: React.ReactNode; dark?: boolean; href?: string }) {
  const body = (
    <div className={cn(
      "flex h-full flex-col justify-between gap-4 rounded-[24px] border p-5 transition-shadow",
      dark ? "border-transparent bg-ink text-paper shadow-[0_18px_40px_-22px_rgba(12,18,16,.8)]" : "border-line/70 bg-paper shadow-[0_1px_2px_rgba(12,18,16,.04)] hover:shadow-[0_14px_30px_-20px_rgba(12,18,16,.35)]",
    )}>
      <div className="flex items-center gap-2.5">
        <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-full", dark ? "bg-paper/10 text-amber" : "bg-bone text-ink")}>{icon}</span>
        <p className={cn("text-sm font-semibold leading-tight", dark ? "text-paper/80" : "text-ink/80")}>{label}</p>
      </div>
      <div className="space-y-2">
        <p className={cn("font-[family-name:var(--font-display)] text-[1.65rem] font-bold leading-none tabular-nums md:text-3xl", dark && "text-paper")}>{value}</p>
        {children}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block h-full rounded-[24px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">{body}</Link> : body;
}

/** A small tile with a number and a link. */
export function MiniTile({ icon, label, value, note, href, warn = false }: { icon: React.ReactNode; label: string; value: string; note?: string; href?: string; warn?: boolean }) {
  const inner = (
    <div className="flex h-full items-center gap-3 rounded-[20px] border border-line/70 bg-paper p-4 shadow-[0_1px_2px_rgba(12,18,16,.04)] transition-colors hover:border-ink/20">
      <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-2xl", warn ? "bg-amber/20 text-amber-deep" : "bg-bone text-ink")}>{icon}</span>
      <div className="min-w-0">
        <p className="truncate text-xs text-mute">{label}</p>
        <p className="mt-0.5 font-[family-name:var(--font-display)] text-lg font-bold leading-tight tabular-nums">{value}</p>
        {note && <p className="truncate text-[11px] text-mute">{note}</p>}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block h-full">{inner}</Link> : inner;
}

/** Single-value ring (one hue on a neutral track) with the number in the middle. */
export function RateRing({ value, label, sub }: { value: number; label: string; sub: string }) {
  const reduce = useReducedMotion();
  const { locale } = useI18n();
  const r = 52;
  const c = Math.PI * r; // half circle
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative mx-auto w-full max-w-[240px]">
      <svg viewBox="0 0 132 74" className="w-full" role="img" aria-label={`${label}: ${Math.round(v * 100)}%`}>
        <path d="M 14 66 A 52 52 0 0 1 118 66" fill="none" stroke="var(--color-bone)" strokeWidth="12" strokeLinecap="round" />
        <motion.path d="M 14 66 A 52 52 0 0 1 118 66" fill="none" stroke="var(--color-pine)" strokeWidth="12" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: reduce ? c * (1 - v) : c }} animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ duration: reduce ? 0 : 1.1, ease, delay: 0.2 }} style={v === 0 ? { opacity: 0 } : undefined} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="font-[family-name:var(--font-display)] text-3xl font-bold leading-none tabular-nums">{new Intl.NumberFormat(locale === "ar" ? "ar-IQ" : "en-US").format(Math.round(v * 100))}%</p>
        <p className="mt-1 text-xs text-mute">{sub}</p>
      </div>
    </div>
  );
}

/** Label · count · share bar — one hue, so the length carries the meaning. */
export function ShareRows({ rows, total }: { rows: { key: string; label: string; count: number; href?: string }[]; total: number }) {
  const reduce = useReducedMotion();
  const { locale } = useI18n();
  const nf = new Intl.NumberFormat(locale === "ar" ? "ar-IQ" : "en-US");
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => {
        const pct = total > 0 ? r.count / total : 0;
        const row = (
          <>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
              <span className="font-medium">{r.label}</span>
              <span className="tabular-nums text-mute"><span className="font-bold text-ink">{nf.format(r.count)}</span> · {nf.format(Math.round(pct * 100))}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-bone">
              <motion.div className="h-full rounded-full bg-pine" style={{ transformOrigin: locale === "ar" ? "right" : "left" }}
                initial={{ scaleX: reduce ? pct : 0 }} animate={{ scaleX: pct }} transition={{ duration: reduce ? 0 : 0.9, ease, delay: 0.15 + i * 0.06 }} />
            </div>
          </>
        );
        return <li key={r.key}>{r.href ? <Link href={r.href} className="block rounded-lg hover:opacity-80">{row}</Link> : row}</li>;
      })}
    </ul>
  );
}
