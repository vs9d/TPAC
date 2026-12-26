import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLoad } from "../shared/hooks";
import { ago, L, num } from "../shared/i18n";
import { useConnected, useSocketEvent } from "../shared/socket";
import { Bubbles, Sticker } from "../shared/thanks";
import { Button } from "../shared/ui";
import { api, sock } from "./ctx";
import { useCaptain } from "./state";

type Thank = { order_id: string; sticker: string; name: string; created_at: string; seen: boolean };

/** Full-screen thanks for stickers not seen yet. It waits while there is a job or a new order to answer. */
export function ThanksPop() {
  const { order, offer, pool } = useCaptain();
  const connected = useConnected(sock);
  const [fresh, setFresh] = useState<Thank[]>([]);
  const load = useCallback(() => { api.get("/captain/thanks").then((r) => setFresh(r.recent.filter((x: Thank) => !x.seen))).catch(() => {}); }, []);
  useEffect(load, [connected, load]);
  useSocketEvent(sock, "notification", (n: any) => { if (n.kind === "thanks") load(); });
  if (!fresh.length || order || offer || pool.length) return null;
  const t = fresh[0], more = fresh.length - 1;
  return createPortal(
    <div className="thank got" role="dialog" aria-modal="true">
      <Bubbles />
      <div className="got-in">
        <Sticker key={t.order_id} name={t.sticker} size={230} />
        <h1>{L(`${t.name} يشكرك`, `${t.name} thanks you`)}</h1>
        <p>{ago(t.created_at)}{more > 0 && <> • {L(`وعندك ${num(more)} شكر غيره`, `and ${num(more)} more`)}</>}</p>
      </div>
      <Button className="dark" size="lg" block onClick={() => { setFresh([]); void api.post("/captain/thanks/seen", {}).catch(() => {}); }}>{L("شكراً، شفتها", "Thanks, got it")}</Button>
    </div>, document.body);
}

export function ThanksCard() {
  const { data, reload } = useLoad<any>(api, "/captain/thanks");
  useSocketEvent(sock, "notification", (n: any) => { if (n.kind === "thanks") void reload(); });
  if (!data?.total) return null;
  return (
    <div className="card">
      <div className="card-title"><h3>{L("شكر الزبائن", "Customer thanks")}</h3><span className="thanks-n">{L(`${num(data.total)} ملصق`, `${num(data.total)} stickers`)}</span></div>
      <div className="thanks-row">{data.counts.map((c: any) => <div key={c.sticker}><Sticker name={c.sticker} size={74} /><b className="num ltr">×{num(c.count)}</b></div>)}</div>
      {data.recent[0] && <div className="xs muted center" style={{ marginTop: 10 }}>{L(`آخر شكر: ${data.recent[0].name}، ${ago(data.recent[0].created_at)}`, `Latest: ${data.recent[0].name}, ${ago(data.recent[0].created_at)}`)}</div>}
    </div>
  );
}
