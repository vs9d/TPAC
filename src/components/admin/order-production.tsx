import { Check, ChevronLeft, ChevronRight, Ban } from "lucide-react";
import { AdminForm, Submit } from "@/components/admin/form";
import { updateOrderStatus } from "@/lib/actions/admin/orders";
import type { OrderStatus } from "@/lib/order-status";
import { PRODUCTION_STEPS, reachedStep, nextStep } from "@/lib/production-steps";
import { cn } from "@/lib/format";

/** Production status at a glance, with one tap to move the order to its next step. */
export function ProductionSteps({ orderId, status, locale, hasPackaging }: { orderId: string; status: OrderStatus; locale: "ar" | "en"; hasPackaging: boolean }) {
  const ar = locale === "ar";
  const steps = PRODUCTION_STEPS.filter((s) => hasPackaging || s.status !== "packaging");
  if (status === "cancelled") {
    return <p className="flex items-center gap-2 rounded-2xl bg-danger/10 px-4 py-3 text-sm font-semibold text-danger" data-production-steps><Ban className="size-4" />{ar ? "الطلب ملغي" : "Order cancelled"}</p>;
  }
  const reached = steps.findIndex((s) => s.status === PRODUCTION_STEPS[reachedStep(status)]!.status);
  const next = nextStep(status, hasPackaging);
  const Arrow = ar ? ChevronLeft : ChevronRight;
  return (
    <div className="space-y-4" data-production-steps>
      <ol className="grid grid-cols-7 gap-1" aria-label={ar ? "مراحل الإنتاج" : "Production steps"}>
        {steps.map((s, i) => {
          const done = i < reached || (i === reached && status === "delivered");
          const now = i === reached && status !== "delivered";
          return (
            <li key={s.status} className="flex min-w-0 flex-col items-center gap-1.5 text-center" aria-current={now ? "step" : undefined} data-step={s.status} data-state={done ? "done" : now ? "now" : "todo"}>
              <span className="relative flex w-full items-center justify-center">
                {i > 0 && <span className={cn("absolute end-1/2 top-1/2 h-0.5 w-full -translate-y-1/2", i <= reached ? "bg-pine" : "bg-line")} aria-hidden />}
                <span className={cn("relative z-[1] inline-flex size-8 items-center justify-center rounded-full border-2 text-xs font-bold",
                  done ? "border-pine bg-pine text-white" : now ? "border-ink bg-ink text-white ring-4 ring-ink/10" : "border-line bg-paper text-mute")}>
                  {done ? <Check className="size-4" /> : i + 1}
                </span>
              </span>
              <span className={cn("text-[10px] leading-tight sm:text-xs", now ? "font-bold text-ink" : done ? "text-ink/80" : "text-mute")}>{ar ? s.ar : s.en}</span>
            </li>
          );
        })}
      </ol>
      {next && (
        <AdminForm action={updateOrderStatus} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-bone/70 px-3 py-2">
          <input type="hidden" name="order_id" value={orderId} />
          <input type="hidden" name="status" value={next.status} />
          <span className="text-sm text-mute">{ar ? "المرحلة الجاية:" : "Next step:"} <b className="text-ink">{ar ? next.ar : next.en}</b></span>
          <Submit variant="primary" className="gap-1">{ar ? `انقل لـ«${next.ar}»` : `Move to “${next.en}”`}<Arrow className="size-4" /></Submit>
        </AdminForm>
      )}
    </div>
  );
}
