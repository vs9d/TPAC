import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BellRing, Check } from "lucide-react";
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
