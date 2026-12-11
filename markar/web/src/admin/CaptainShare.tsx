import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { L, money, pick } from "../shared/i18n";
import { Badge, Button, ErrorBox, SkeletonCards, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { PageHead, Table } from "./kit";

type Rule = { vehicle_type_id: number | null; service_id: number | null; share_type: "percent" | "fixed"; share_value: number };

/** Same choice the server makes when a wash is finished: car type + service, then service, then car type. */
function ruleFor(rules: Rule[], typeId: number, serviceId: number) {
  return rules.find((r) => r.vehicle_type_id === typeId && r.service_id === serviceId)
    ?? rules.find((r) => r.vehicle_type_id == null && r.service_id === serviceId)
    ?? rules.find((r) => r.vehicle_type_id === typeId && r.service_id == null) ?? null;
}
function split(price: number, rule: Rule | null, commission: { type: string; value: number }) {
  let company: number;
  if (rule) {
    const share = rule.share_type === "percent" ? Math.round((price * rule.share_value) / 100) : Math.round(rule.share_value);
    company = price - Math.min(price, share);
  } else company = commission.type === "percent" ? Math.round((price * commission.value) / 100) : Math.round(commission.value);
  company = Math.max(0, Math.min(price, company));
  return { captain: price - company, company };
}

/** How much the captain gets from each wash, by car type (SUV, sedan…) and/or service (VIP…), with live examples. */
export function CaptainShare() {
  const { can } = useAdmin();
  const data = useLoad<{ rules: Rule[]; commission: { type: string; value: number } }>(api, "/admin/captain-share");
  const services = useLoad<any[]>(api, "/admin/services");
  const types = useLoad<any[]>(api, "/admin/vehicle-types");
  const prices = useLoad<any[]>(api, "/admin/prices");
  const [rules, setRules] = useState<Rule[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (data.data) setRules(data.data.rules.map((r) => ({ ...r, share_value: Number(r.share_value) }))); }, [data.data]);
  const main = useMemo(() => (services.data ?? []).filter((s) => s.kind === "main" && s.is_active), [services.data]);
  const err = data.error ?? services.error ?? types.error ?? prices.error;
  if (err) return <ErrorBox message={err} />;
  if (!data.data || !services.data || !types.data || !prices.data) return <SkeletonCards n={3} h={60} />;
  const commission = data.data.commission;
  const changed = JSON.stringify(rules) !== JSON.stringify(data.data.rules.map((r) => ({ ...r, share_value: Number(r.share_value) })));
  const priceOf = (sid: number, tid: number) => prices.data!.find((p) => p.service_id === sid && p.vehicle_type_id === tid)?.price as number | undefined;
  const set = (i: number, patch: Partial<Rule>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const editable = can("settings.manage");
  const defaultText = commission.type === "percent"
    ? L(`الكابتن ياخذ ${100 - commission.value}% والشركة ${commission.value}%`, `Captain ${100 - commission.value}%, company ${commission.value}%`)
    : L(`الشركة تاخذ ${money(commission.value)} من كل غسلة`, `Company takes ${money(commission.value)} per wash`);

  return (
    <>
      <PageHead title={L("حصة الكابتن", "Captain share")}
        sub={L("حدد شكد ياخذ الكابتن من كل غسلة حسب نوع السيارة أو الخدمة، مثل السيارة العالية والصالون وغسيل VIP.", "Set how much the captain gets per wash by car type or service, e.g. SUV, sedan or a VIP wash.")}
        actions={editable && <Button variant="primary" loading={busy} disabled={!changed} onClick={async () => {
          setBusy(true);
          try { await api.put("/admin/captain-share", { rules }); toast.success(L("انحفظت حصة الكابتن", "Captain share saved")); void data.reload(); }
          catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("حفظ", "Save")}</Button>} />

      <div className="card stack-sm" style={{ marginBottom: 16 }}>
        <div className="row between wrap"><b>{L("القاعدة العامة", "Default")}</b><Badge tone="aqua">{defaultText}</Badge></div>
        <div className="xs muted">{L("تنطبق على أي غسلة ما إلها قاعدة تحت. تتغير من الإعدادات ← العمولة. والكابتن اللي إله عمولة خاصة بصفحته تبقى عمولته الخاصة.",
          "Applies to any wash without a rule below. Change it in Settings → Commission. A captain with their own commission on their profile keeps it.")}</div>
      </div>

      <div className="card stack-sm" style={{ marginBottom: 16 }}>
        <b>{L("القواعد", "Rules")}</b>
        {rules.length === 0 && <div className="small muted">{L("ماكو قواعد بعد. كل الغسلات على القاعدة العامة.", "No rules yet: every wash uses the default.")}</div>}
        {rules.map((r, i) => (
          <div key={i} className="row wrap" style={{ gap: 8, alignItems: "end", borderBottom: "1px solid var(--line, #eee)", paddingBottom: 10 }}>
            <label className="stack-xs" style={{ minWidth: 150 }}><span className="xs muted">{L("السيارة", "Car type")}</span>
              <select className="input" disabled={!editable} value={r.vehicle_type_id ?? ""} onChange={(e) => set(i, { vehicle_type_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">{L("كل السيارات", "Any car")}</option>
                {types.data!.map((t) => <option key={t.id} value={t.id}>{pick(t, "name")}</option>)}
              </select></label>
            <label className="stack-xs" style={{ minWidth: 170 }}><span className="xs muted">{L("الخدمة", "Service")}</span>
              <select className="input" disabled={!editable} value={r.service_id ?? ""} onChange={(e) => set(i, { service_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">{L("كل الخدمات", "Any service")}</option>
                {main.map((s) => <option key={s.id} value={s.id}>{pick(s, "name")}</option>)}
              </select></label>
            <label className="stack-xs"><span className="xs muted">{L("الكابتن ياخذ", "Captain gets")}</span>
              <div className="row" style={{ gap: 6 }}>
                <input className="input ltr num" style={{ width: 110 }} inputMode="decimal" disabled={!editable} value={String(r.share_value)}
                  onChange={(e) => set(i, { share_value: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 })} />
                <select className="input" style={{ width: 120 }} disabled={!editable} value={r.share_type} onChange={(e) => set(i, { share_type: e.target.value as Rule["share_type"] })}>
                  <option value="percent">{L("% من السعر", "% of price")}</option>
                  <option value="fixed">{L("دينار ثابت", "fixed IQD")}</option>
                </select>
              </div></label>
            {editable && <button className="btn ghost sm" aria-label={L("حذف", "Remove")} onClick={() => setRules(rules.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
          </div>
        ))}
        {editable && <div><Button size="sm" variant="secondary" onClick={() => setRules([...rules, { vehicle_type_id: types.data![0]?.id ?? null, service_id: null, share_type: "percent", share_value: 80 }])}>
          <Plus size={15} /> {L("قاعدة جديدة", "Add a rule")}</Button></div>}
        <div className="xs muted">{L("إذا اكو أكثر من قاعدة تنطبق، تنطبق الأدق: السيارة + الخدمة، بعدها الخدمة، بعدها السيارة. الإضافات (مثل تلميع الإطارات) تنحسب ويا سعر الغسلة.",
          "When several rules match, the most specific wins: car + service, then service, then car. Add-ons count with the wash price.")}</div>
      </div>

      <b style={{ display: "block", marginBottom: 8 }}>{L("أمثلة: شكد ياخذ الكابتن من كل غسلة", "Examples: what the captain gets per wash")}</b>
      <Table head={[L("الخدمة", "Service"), L("السيارة", "Car"), L("السعر", "Price"), L("الكابتن ياخذ", "Captain gets"), L("الشركة تاخذ", "Company gets"), L("حسب", "From")]}>
        {main.flatMap((s) => types.data!.map((t) => {
          const price = priceOf(s.id, t.id);
          if (price == null) return null;
          const rule = ruleFor(rules, t.id, s.id);
          const x = split(price, rule, commission);
          return <tr key={`${s.id}:${t.id}`}>
            <td><b>{pick(s, "name")}</b></td><td>{pick(t, "name")}</td><td className="num">{money(price)}</td>
            <td className="num"><b style={{ color: "var(--aqua-700)" }}>{money(x.captain)}</b></td><td className="num">{money(x.company)}</td>
            <td>{rule ? <Badge tone="aqua">{L("قاعدة", "Rule")}</Badge> : <Badge>{L("القاعدة العامة", "Default")}</Badge>}</td>
          </tr>;
        }))}
      </Table>
    </>
  );
}
