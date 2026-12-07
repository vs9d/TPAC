import { Bell, CheckCheck } from "lucide-react";
import type { Api } from "./api";
import { useLoad } from "./hooks";
import { ago, L } from "./i18n";
import { Button, Empty, Sheet, SkeletonCards } from "./ui";

export function NotificationsSheet({ api, base, open, onClose, onOpenItem }: { api: Api; base: string; open: boolean; onClose: () => void; onOpenItem?: (n: any) => void }) {
  const { data, loading, reload } = useLoad<{ items: any[]; unread: number }>(api, open ? `${base}/notifications` : null, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={L("الإشعارات", "Notifications")}>
      {loading && !data ? <SkeletonCards n={4} h={60} /> : !data?.items.length ? <Empty icon={<Bell size={26} />} title={L("لا توجد إشعارات بعد", "No notifications yet")} /> : (
        <div className="stack">
          {data.unread > 0 && <Button size="sm" variant="secondary" icon={<CheckCheck size={16} />} onClick={async () => { await api.post(`${base}/notifications/read`); void reload(); }}>{L("تحديد الكل كمقروء", "Mark all read")}</Button>}
          <div className="list">
            {data.items.map((n) => (
              <div key={n.id} className="list-row tap" onClick={() => { onOpenItem?.(n); }}>
                <div className={`icon-tile ${n.read_at ? "" : "aqua"}`}><Bell size={18} /></div>
                <div className="grow"><div className="bold small">{n.title}</div><div className="muted small">{n.body}</div></div>
                <span className="xs faint">{ago(n.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}
