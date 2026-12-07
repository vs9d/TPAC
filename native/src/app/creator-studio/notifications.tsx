import { useEffect } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { openLink } from "@/lib/links";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";

interface N { id: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string }

/** Creator notifications (thetpac.com/creator-studio/notifications): opening the list marks them read. */
export default function StudioNotifications() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["studio-notifications", me?.id], enabled: !!me, refetchOnMount: "always", queryFn: () => rpc<N[] | null>("app.studio.notifications") });
  useEffect(() => {
    if (q.data?.some((n) => !n.read_at)) void rpc("creators.markCreatorNotificationsRead").then(() => qc.invalidateQueries({ queryKey: ["studio"] })).catch(() => undefined);
  }, [q.data, qc]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={isAr ? "الإشعارات" : "Notifications"} cart={false} />
      {q.isLoading || !me ? (
        <View style={{ padding: 16, gap: 12 }}><Skeleton h={70} r={radius.lg} /><Skeleton h={70} r={radius.lg} /></View>
      ) : q.isError || !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(x) => x.id}
          onRefresh={() => void q.refetch()}
          refreshing={q.isRefetching}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 32 }}
          ListEmptyComponent={<Empty icon={Bell} title={isAr ? "ماكو إشعارات" : "No notifications"} body={isAr ? "هنا توصلك المبيعات والمراجعات والسحوبات." : "Sales, reviews and payouts show up here."} />}
          renderItem={({ item: n }) => (
            <Pressy disabled={!n.link} onPress={() => openLink(n.link, "/creator-studio")} style={{ backgroundColor: n.read_at ? c.surface : c.pineSoft, borderColor: c.line, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 4 }}>
              <T v="label">{n.title}</T>
              {n.body ? <T v="small" color="mute">{n.body}</T> : null}
              <T v="caption" color="mute">{formatDate(n.created_at, locale, true)}</T>
            </Pressy>
          )}
        />
      )}
    </View>
  );
}
