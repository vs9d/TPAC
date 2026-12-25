import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BellRing, Check } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { L } from "../shared/i18n";
import { Button, useToast } from "../shared/ui";
import { api, joinBranchWaitlist } from "./ctx";

const asked = (id: number) => localStorage.getItem(`markar.waitlist.${id}`) === "1";

/** mrcar isn't open in this city yet: say so warmly and offer «سجّلني» for the launch notification. */
export function BranchSoon({ coverage }: { coverage: any }) {
  const nav = useNavigate();
  const toast = useToast();
  const id: number | undefined = coverage?.branch?.id;
  const [done, setDone] = useState(() => (id ? asked(id) : false));
  const [busy, setBusy] = useState(false);
  if (!coverage || coverage.ok || coverage.code !== "branch_soon" || !id) return null;
  const name = coverage.branch.name_ar;
  return (
    <div className="card stack" style={{ gap: 10, background: "var(--sky-bg)", borderColor: "transparent" }}>
      <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
        <span className="ic" style={{ background: "#fff", borderRadius: 12, width: 38, height: 38, display: "grid", placeItems: "center", flex: "none" }}><BellRing size={19} color="var(--aqua-700)" /></span>
        <div className="grow">
          <b>{L(`مركار قريباً بـ${name}!`, `mrcar is coming to ${coverage.branch.name_en || name}!`)}</b>
          <div className="small muted">{done ? L("سجّلناك ✓ أول ما نفتح يوصلك إشعار.", "You're on the list ✓ We'll notify you the moment we open.")
            : L("سجّل حتى يوصلك إشعار أول ما نفتح بمدينتك.", "Join the list and we'll notify you when we open.")}</div>
        </div>
      </div>
      {!done && <Button variant="primary" block loading={busy} icon={<Check size={17} />} onClick={async () => {
        if (!api.loggedIn) { nav(`/signin?next=${encodeURIComponent(location.pathname + location.search)}`); return; }
        setBusy(true);
        try { await joinBranchWaitlist(id); localStorage.setItem(`markar.waitlist.${id}`, "1"); setDone(true); toast.success(L("تم! راح نخبرك أول ما نفتح", "Done! We'll let you know")); }
        catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
      }}>{L("سجّلني", "Notify me")}</Button>}
    </div>
  );
}

/** We can't serve this place for now (outside the area, or its zone is paused); closed for the night doesn't count. */
export const canWait = (c: any) => !!c && !c.ok && (c.code === "out_of_coverage" || c.reason === "not_accepting" || c.reason === "branch_paused");

/** The place is outside the service area or paused: say so, and offer «بلّغني» for a notification once it is covered. */
export function AreaWait({ coverage, at }: { coverage: any; at: { lat: number; lng: number } }) {
  const nav = useNavigate();
  const toast = useToast();
  const mine = useLoad<{ lat: number; lng: number }[]>(api, api.loggedIn ? "/customer/areas/waitlist" : null);
  const [busy, setBusy] = useState(false);
  if (!canWait(coverage)) return null;
  const paused = coverage.code !== "out_of_coverage";
  const done = !!mine.data?.some((a) => Math.abs(a.lat - at.lat) < 0.01 && Math.abs(a.lng - at.lng) < 0.01);
  return (
    <div className="card stack" style={{ gap: 10, background: "var(--sky-bg)", borderColor: "transparent" }} role="status">
      <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
        <span className="ic" style={{ background: "#fff", borderRadius: 12, width: 38, height: 38, display: "grid", placeItems: "center", flex: "none" }}>{done ? <Check size={19} color="var(--aqua-700)" /> : <BellRing size={19} color="var(--aqua-700)" />}</span>
        <div className="grow">
          <b>{done ? L("سجّلناك ✓", "You're on the list ✓") : paused ? coverage.message : L("بعدنا ما واصلين لمنطقتك", "We don't cover your area yet")}</b>
          <div className="small muted">{done ? L("أول ما نستقبل الطلبات بمنطقتك يجيك إشعار.", "We'll notify you as soon as we take orders in your area.")
            : L("دوس الزر، وأول ما نستقبل الطلبات بمنطقتك يجيك إشعار.", "Tap below and we'll notify you as soon as we take orders there.")}</div>
        </div>
      </div>
      {!done && <Button variant="primary" block loading={busy} icon={<BellRing size={17} />} onClick={async () => {
        if (!api.loggedIn) { nav(`/signin?next=${encodeURIComponent(location.pathname + location.search)}`); return; }
        setBusy(true);
        try {
          const r = await api.post("/customer/areas/waitlist", { lat: at.lat, lng: at.lng });
          mine.setData(r.areas);
          toast.success(r.covered ? L("وصلنا لمنطقتك! تكدر تحجز هسه", "We cover your area now, you can book") : L("تم! نبلّغك أول ما نوصل لمنطقتك", "Done! We'll let you know"));
        } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
      }}>{L("بلّغني إذا وصلتوا لمنطقتي", "Notify me when you reach my area")}</Button>}
    </div>
  );
}
