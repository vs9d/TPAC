import { router } from "expo-router";
import { CheckCheck } from "lucide-react-native";
import { appPath } from "@/lib/links";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { AdminPage, EmptyList, useAdminAct, useSection } from "@/components/admin/kit";

interface Note { id: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null }

/** The team's notifications (new orders, quotes, reviews…): tap to open, mark all as read. */
export default function AdminNotifications() {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const q = useSection<Note[]>("notifications");
  const { run, busy } = useAdminAct();
  const unread = (q.data ?? []).filter((n) => !n.read_at).length;
  return (
    <AdminPage title={tr("إشعارات الفريق", "Team notifications")} site="notifications" loading={q.isLoading} error={q.isError} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-notifications">
      {unread ? <Button kind="soft" icon={CheckCheck} title={tr(`علّم الكل مقروء (${unread})`, `Mark all read (${unread})`)} loading={busy === "read"} onPress={() => void run("read", "admin.settings.markAdminNotificationsRead", null, tr("تم ✓", "Done ✓"))} /> : null}
      {!(q.data ?? []).length ? <EmptyList text={tr("ماكو إشعارات", "No notifications")} /> : q.data!.map((n) => {
        const to = n.link ? appPath(n.link) : null;
        return (
          <Pressy key={n.id} testID="admin-notification" disabled={!to} onPress={() => to && router.push(to as never)}
            style={{ padding: 14, gap: 4, borderRadius: radius.lg, backgroundColor: n.read_at ? c.surface : c.amberSoft, borderWidth: n.read_at ? 1 : 0, borderColor: c.line }}>
            <T v="label">{n.title}</T>
            {n.body ? <T v="small" color="mute">{n.body}</T> : null}
            <T v="caption" color="mute">{formatDate(n.created_at, locale, true)}</T>
          </Pressy>
        );
      })}
    </AdminPage>
  );
}
