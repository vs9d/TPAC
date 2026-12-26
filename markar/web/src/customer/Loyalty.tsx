import { useState } from "react";
import { Copy, Crown, Gift, Share2, Sparkles, Users } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { dateTime, L, money, num, pick } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { Badge, Button, Empty, ErrorBox, Progress, Skeleton, Tabs, useConfirm, useToast } from "../shared/ui";
import { api, sock, useData } from "./ctx";
import { Page } from "./Shell";

const REASON: Record<string, [string, string]> = {
  order: ["غسلة مكتملة", "Completed wash"], subscription: ["مكافأة اشتراك", "Subscription bonus"], referral: ["دعوة صديق", "Referral"],
  redeem_order: ["خصم على طلب", "Used on an order"], redeem_order_reversal: ["إرجاع نقاط طلب ملغى", "Returned from cancelled order"],
  reward: ["استبدال مكافأة", "Reward redeemed"], wheel: ["جائزة عجلة الحظ", "Wheel of fortune prize"], admin: ["تعديل من فريق مركار", "Adjusted by support"], expiry: ["انتهاء صلاحية", "Expired"],
};

export function Loyalty() {
  const { data, loading, error, reload } = useLoad<any>(api, "/customer/loyalty");
  const { catalog } = useData();
  const [tab, setTab] = useState<"rewards" | "tiers" | "history">("rewards");
  const toast = useToast();
  const confirm = useConfirm();
  useSocketEvent(sock, "points:update", () => void reload());
  const me = data?.me;
  const tiers = catalog?.tiers ?? [];
  const myTier = tiers.find((t) => t.key === me?.tier_key);
  const next = me?.next_tier;
  const progress = next && myTier ? ((me.lifetime_points - myTier.min_points) / (next.min_points - myTier.min_points)) * 100 : 100;
  const link = me ? `${location.origin}/?ref=${me.referral_code}` : "";

  if (error) return <Page title={L("نقاط الولاء", "Loyalty")}><ErrorBox message={error} onRetry={reload} /></Page>;
  return (
    <Page title={L("نقاط الولاء", "Loyalty")}>
      <div className="card ink pad-lg">
        <div className="row between">
          <span className="muted small">{L("رصيد النقاط", "Points balance")}</span>
          {myTier && <span className="badge" style={{ background: `${myTier.color}33`, color: myTier.color }}><Crown size={12} /> {pick(myTier, "name")}</span>}
        </div>
        {loading && !data ? <Skeleton h={40} w={140} style={{ opacity: .2, marginTop: 8 }} /> : <>
          <div className="num" style={{ fontSize: 38, fontWeight: 700, marginTop: 6 }}>{num(me.points_balance)}</div>
          <div className="small muted">{L("تساوي", "Worth")} <span className="num">{money(me.points_balance * data.rules.point_value_iqd)}</span> {L("كخصم على طلباتك", "off your orders")}</div>
          <div style={{ marginTop: 16 }}><Progress value={progress} /></div>
          <div className="xs muted" style={{ marginTop: 6 }}>{next ? L(`${num(next.min_points - me.lifetime_points)} نقطة للوصول إلى ${next.name_ar}`, `${num(next.min_points - me.lifetime_points)} points to ${next.name_en}`) : L("وصلت إلى أعلى مستوى 👑", "You're at the top tier 👑")}</div>
        </>}
      </div>

      {data && <div className="grid-3" style={{ marginTop: 14 }}>
        <div className="card center" style={{ padding: 12 }}><Sparkles size={18} color="var(--aqua-500)" /><div className="bold num">{data.rules.points_per_1000}</div><div className="xs muted">{L("نقطة لكل 1000 د.ع", "pts per 1,000 IQD")}</div></div>
        <div className="card center" style={{ padding: 12 }}><Gift size={18} color="var(--aqua-500)" /><div className="bold num">{data.rules.subscription_bonus}</div><div className="xs muted">{L("نقطة لكل اشتراك", "pts per plan")}</div></div>
        <div className="card center" style={{ padding: 12 }}><Users size={18} color="var(--aqua-500)" /><div className="bold num">{data.rules.referral_referrer}</div><div className="xs muted">{L("نقطة لكل دعوة", "pts per referral")}</div></div>
      </div>}

      {me && <div className="card" style={{ marginTop: 14 }}>
        <div className="card-title"><h3>{L("ادعُ أصدقاءك", "Invite friends")}</h3><Badge tone="aqua">{L(`${data.referrals.rewarded} من ${data.referrals.invited}`, `${data.referrals.rewarded}/${data.referrals.invited}`)}</Badge></div>
        <p className="small muted">{L(`صديقك يحصل على ${data.rules.referral_referee} نقطة وأنت على ${data.rules.referral_referrer} نقطة بعد أول غسلة مكتملة له.`,
          `Your friend gets ${data.rules.referral_referee} pts and you get ${data.rules.referral_referrer} pts after their first completed wash.`)}</p>
        <div className="row" style={{ marginTop: 10 }}>
          <div className="input ltr grow" style={{ display: "flex", alignItems: "center", fontWeight: 700, letterSpacing: 2 }}>{me.referral_code}</div>
          <Button variant="secondary" icon={<Copy size={16} />} onClick={async () => { await navigator.clipboard?.writeText(me.referral_code); toast.success(L("تم النسخ", "Copied")); }} aria-label={L("نسخ", "Copy")} />
          <Button variant="primary" icon={<Share2 size={16} />} onClick={async () => {
            const text = L(`جرّب مركار لغسيل السيارات المتنقل واستخدم رمزي ${me.referral_code}`, `Try Markar mobile car wash with my code ${me.referral_code}`);
            if (navigator.share) await navigator.share({ text, url: link }).catch(() => {}); else { await navigator.clipboard?.writeText(`${text} ${link}`); toast.success(L("تم نسخ رابط الدعوة", "Invite link copied")); }
          }}>{L("مشاركة", "Share")}</Button>
        </div>
      </div>}

      <div style={{ height: 14 }} />
      <Tabs value={tab} onChange={setTab} options={[{ value: "rewards", label: L("استبدل نقاطك", "Rewards") }, { value: "tiers", label: L("المستويات", "Tiers") }, { value: "history", label: L("السجل", "History") }]} />
      <div style={{ height: 12 }} />

      {tab === "rewards" && (!catalog?.rewards.length ? <Empty icon={<Gift size={26} />} title={L("لا توجد مكافآت حالياً", "No rewards right now")} /> : (
        <div className="stack-sm">{catalog.rewards.map((r) => {
          const lockedTier = r.min_tier_id ? tiers.find((t) => t.id === r.min_tier_id) : null;
          const tierOk = !lockedTier || (myTier?.min_points ?? 0) >= lockedTier.min_points;
          const enough = (me?.points_balance ?? 0) >= r.points_cost;
          return (
            <div key={r.id} className="card row">
              <div className="icon-tile gold">{r.kind === "wash" ? <Sparkles size={18} /> : <Gift size={18} />}</div>
              <div className="grow">
                <div className="bold small">{pick(r, "name")}</div>
                <div className="xs muted"><span className="num">{num(r.points_cost)}</span> {L("نقطة", "pts")}{lockedTier ? ` • ${L("لمستوى", "for")} ${pick(lockedTier, "name")}+` : ""}</div>
              </div>
              <Button size="sm" variant={enough && tierOk ? "primary" : "secondary"} disabled={!enough || !tierOk} onClick={async () => {
                const ok = await confirm.ask({ title: pick(r, "name"), text: L(`سيتم خصم ${num(r.points_cost)} نقطة من رصيدك.`, `${num(r.points_cost)} points will be deducted.`), confirm: L("استبدال", "Redeem") });
                if (!ok) return;
                try { await api.post(`/customer/loyalty/rewards/${r.id}/redeem`); toast.success(r.kind === "wash" ? L("أضيفت غسلة مجانية لحسابك", "A free wash was added") : L("أضيف الرصيد لمحفظتك", "Added to your wallet")); void reload(); }
                catch (e: any) { toast.error(e.message); }
              }}>{!tierOk ? L("مقفلة", "Locked") : enough ? L("استبدال", "Redeem") : L("نقاط غير كافية", "Not enough")}</Button>
            </div>);
        })}</div>
      ))}

      {tab === "tiers" && <div className="stack-sm">{tiers.map((t) => (
        <div key={t.id} className={`card ${t.key === me?.tier_key ? "selected" : ""}`}>
          <div className="row between"><div className="row"><Crown size={18} color={t.color} /><b>{pick(t, "name")}</b></div><span className="xs muted num">{num(t.min_points)}+ {L("نقطة", "pts")}</span></div>
          <div className="small muted" style={{ marginTop: 6 }}>
            {t.discount_percent > 0 ? L(`خصم ${t.discount_percent}% على كل غسلة`, `${t.discount_percent}% off every wash`) : L("المستوى الأساسي", "Starter tier")}
            {Number(t.points_multiplier) > 1 ? ` • ${L(`نقاط ×${t.points_multiplier}`, `×${t.points_multiplier} points`)}` : ""}
          </div>
          {t.perks_ar && <div className="small" style={{ marginTop: 4 }}>{pick(t, "perks")}</div>}
        </div>))}</div>}

      {tab === "history" && (!data?.history.length ? <Empty icon={<Sparkles size={26} />} title={L("لا توجد حركات بعد", "No activity yet")} /> : (
        <div className="card" style={{ padding: "4px 16px" }}><div className="list">{data.history.map((h: any, i: number) => (
          <div key={i} className="list-row">
            <div className="grow"><div className="small bold">{L(REASON[h.reason]?.[0] ?? h.reason, REASON[h.reason]?.[1] ?? h.reason)}</div>
              <div className="xs muted">{h.note ? `${h.note} • ` : ""}{dateTime(h.created_at)}</div></div>
            <b className="num" style={{ color: h.points > 0 ? "var(--success)" : "var(--danger)" }}>{h.points > 0 ? "+" : "−"}{num(Math.abs(h.points))}</b>
          </div>))}</div></div>
      ))}
      {confirm.node}
    </Page>
  );
}
