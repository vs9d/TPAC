import { useEffect } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react-native";
import { getSupabase } from "@/lib/supabase";
import { rpc } from "@/lib/api";
import { openLink } from "@/lib/links";
import { useSession } from "@/lib/session";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";

interface Note { id: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }

/** The account's notifications (same list as thetpac.com/account); opening the screen marks them read. */
export default function Notifications() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale } = useI18n();
  const me = useRequireUser();
  const refresh = useSession((s) => s.refresh);
  const q = useQuery({
    queryKey: ["notes", me?.id],
    enabled: !!me,
    refetchOnMount: "always",
    queryFn: async () => {
      const sb = await getSupabase();
      if (!sb) throw new Error("offline");
      const { data, error } = await sb.from("notifications").select("id, title, body, link, read_at, created_at").eq("user_id", me!.id).eq("audience", "customer").order("created_at", { ascending: false }).limit(60);
      if (error) throw error;
      return (data ?? []) as Note[];
    },
  });
  const unread = q.data?.some((n) => !n.read_at);
  useEffect(() => {
    if (unread) void rpc("account.markNotificationsRead").then(() => refresh()).catch(() => undefined);
  }, [unread, refresh]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.account.notifications} />
      {q.isLoading ? (
        <View style={{ padding: 16, gap: 10 }}>{[0, 1, 2].map((i) => <Skeleton key={i} h={70} r={radius.lg} />)}</View>
      ) : !q.data?.length ? (
        <Empty icon={Bell} title={t.account.noNotifications} />
      ) : (
        <FlatList
          testID="notifications"
          data={q.data}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}
          renderItem={({ item: n }) => (
            <Pressy disabled={!n.link} onPress={() => n.link && openLink(n.link)} scale={0.98} style={[s.card, { backgroundColor: n.read_at ? c.surface : c.pineSoft, borderColor: c.line }]}>
              <View style={[s.dot, { backgroundColor: n.read_at ? "transparent" : c.amber }]} />
              <View style={{ flex: 1, gap: 3 }}>
                <T v="label">{n.title}</T>
                {n.body ? <T v="small" color="mute">{t.status[n.body] ?? n.body}</T> : null}
                <T v="caption" color="mute">{formatDate(n.created_at, locale, true)}</T>
              </View>
            </Pressy>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: "row", gap: 10, padding: 14, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
});
