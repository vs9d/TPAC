import { Printer } from "lucide-react";
import { date, L, money, pick } from "./i18n";
import { Badge, Button } from "./ui";

const PAID_METHOD: Record<string, [string, string]> = {
  cash: ["نقداً", "Cash"], transfer: ["تحويل بنكي", "Bank transfer"], zaincash: ["زين كاش", "ZainCash"], cheque: ["صك", "Cheque"], other: ["أخرى", "Other"],
};

export const invoiceStatus = (s: string) =>
  s === "paid" ? <Badge tone="success">{L("مسددة", "Paid")}</Badge>
    : s === "void" ? <Badge tone="danger">{L("ملغاة", "Void")}</Badge>
    : <Badge tone="warning">{L("بانتظار التسديد", "Awaiting payment")}</Badge>;

/** A company's monthly invoice, laid out to read on a phone and to print on A4 from a browser. */
export function InvoiceDoc({ inv, printable = true }: { inv: any; printable?: boolean }) {
  const co = inv.company_snapshot ?? {};
  const overdue = inv.status === "issued" && new Date(inv.due_at).getTime() < Date.now();
  const canPrint = printable && typeof window !== "undefined" && !(window as any).Capacitor?.isNativePlatform?.();
  return (
    <div className="invoice-doc">
      <div className="inv-head">
        <div>
          <img src="/img/wordmark.png" alt="mrcar" className="inv-logo" />
          <div className="xs muted">{L("غسيل سيارات متنقل — بغداد", "Mobile car wash — Baghdad")}</div>
        </div>
        <div className="inv-title">
          <h2>{L("فاتورة", "Invoice")}</h2>
          <div className="num bold">{inv.invoice_no}</div>
          {invoiceStatus(inv.status)}
        </div>
      </div>

      <div className="inv-meta">
        <div>
          <div className="xs muted">{L("إلى", "Bill to")}</div>
          <div className="bold">{co.name ?? inv.company_name}</div>
          {co.contact_name && <div className="small">{co.contact_name}</div>}
          {co.phone && <div className="small ltr" style={{ textAlign: "start" }}>{co.phone}</div>}
          {co.address && <div className="small muted">{co.address}</div>}
          {co.tax_no && <div className="xs muted">{L("الرقم الضريبي", "Tax no.")}: {co.tax_no}</div>}
        </div>
        <div className="inv-dates">
          <div><span className="xs muted">{L("تاريخ الإصدار", "Issued")}</span><b>{date(inv.issued_at)}</b></div>
          <div><span className="xs muted">{L("الفترة", "Period")}</span><b>{date(inv.period_start)} – {date(inv.period_end)}</b></div>
          <div><span className="xs muted">{L("تاريخ الاستحقاق", "Due")}</span><b style={overdue ? { color: "var(--danger)" } : undefined}>{date(inv.due_at)}</b></div>
        </div>
      </div>

      <div className="inv-table-wrap">
        <table className="inv-table">
          <thead><tr><th>{L("التاريخ", "Date")}</th><th>{L("السيارة", "Car")}</th><th>{L("الخدمة", "Service")}</th><th className="end">{L("المبلغ", "Amount")}</th></tr></thead>
          <tbody>
            {(inv.lines ?? []).map((l: any) => (
              <tr key={l.id}>
                <td className="num">{date(l.closed_at)}<div className="xs faint">{l.order_no}</div></td>
                <td>{l.vehicle_snapshot?.make} {l.vehicle_snapshot?.model}{l.vehicle_snapshot?.plate ? <div className="xs faint">{l.vehicle_snapshot.plate}</div> : null}</td>
                <td>{pick(l, "service_name")}{l.booked_by ? <div className="xs faint">{L("حجزها", "Booked by")} {l.booked_by}</div> : null}</td>
                <td className="end num">{money(l.subtotal)}</td>
              </tr>))}
          </tbody>
        </table>
      </div>

      <div className="inv-totals">
        <div className="price-row"><span>{L(`المجموع (${inv.orders_count} غسلة)`, `Subtotal (${inv.orders_count} washes)`)}</span><span className="num">{money(inv.subtotal)}</span></div>
        {inv.discount > 0 && <div className="price-row discount"><span>{L(`خصم الشركة ${co.discount_percent ?? ""}%`, `Company discount ${co.discount_percent ?? ""}%`)}</span><span className="num">−{money(inv.discount)}</span></div>}
        {inv.refunds > 0 && <div className="price-row discount"><span>{L("تعويضات", "Credits")}</span><span className="num">−{money(inv.refunds)}</span></div>}
        <div className="price-row total"><span>{L("المطلوب", "Amount due")}</span><span className="num">{money(inv.total)}</span></div>
        {inv.status === "paid" && <div className="small muted">{L("سُددت بتاريخ", "Paid on")} {date(inv.paid_at)}{inv.paid_method ? ` — ${L(...(PAID_METHOD[inv.paid_method] ?? [inv.paid_method, inv.paid_method]))}` : ""}{inv.paid_ref ? ` (${inv.paid_ref})` : ""}</div>}
        {inv.status === "void" && inv.void_reason && <div className="small muted">{L("سبب الإلغاء", "Void reason")}: {inv.void_reason}</div>}
      </div>
      <p className="xs muted inv-foot">{L("شكراً لثقتكم بمركار. للاستفسار عن الفاتورة تواصلوا وية فريق مركار.", "Thank you for choosing mrcar. Questions about this invoice? Contact the mrcar team.")}</p>
      {canPrint && <div className="no-print" style={{ marginTop: 12 }}><Button variant="secondary" icon={<Printer size={16} />} onClick={() => window.print()}>{L("طباعة / حفظ PDF", "Print / save PDF")}</Button></div>}
    </div>
  );
}
