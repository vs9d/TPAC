import { FlatList, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Brush, Eye, Plus, Share2 } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatIQD, formatNumber } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Pressy } from "@/components/ui/pressy";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { StatusPill } from "@/components/creators/bits";

interface Item { id: string; title: string; status: string; price: number; image: string | null; view_count: number; review_note: string | null; is_published: boolean; slug: string }

/** My designs (thetpac.com/creator-studio/designs). */
export default function Designs() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const q = useQuery({ queryKey: ["studio-designs", me?.id], enabled: !!me, refetchOnMount: "always", queryFn: () => rpc<{ items: Item[] } | null>("app.studio.designs") });
  const tr = (a: string, e: string) => (isAr ? a : e);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("تصاميمي", "My designs")} cart={false} right={<IconButton icon={Plus} label={tr("تصميم جديد", "New design")} onPress={() => router.push("/creator-studio/designs/new")} />} />
      {q.isLoading || !me ? (
        <View style={{ padding: 16, gap: 12 }}><Skeleton h={110} r={radius.lg} /><Skeleton h={110} r={radius.lg} /></View>
      ) : q.isError || !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          testID="studio-designs"
          data={q.data.items}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 32 }}
          onRefresh={() => void q.refetch()}
          refreshing={q.isRefetching}
          ListEmptyComponent={<Empty icon={Brush} title={tr("ما عندك تصاميم بعد", "No designs yet")} body={tr("اختار قطعة، ارفع تصميمك، وحدد سعرك.", "Pick a garment, upload your design and set your price.")} action={tr("تصميم جديد", "New design")} onAction={() => router.push("/creator-studio/designs/new")} />}
          renderItem={({ item }) => (
            <Pressy testID={`studio-design-${item.id}`} onPress={() => router.push(`/creator-studio/designs/${item.id}`)} style={{ flexDirection: "row", gap: 12, backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.lg, padding: 10 }}>
              <Img src={item.image} style={{ width: 84, height: 105, borderRadius: radius.sm }} />
              <View style={{ flex: 1, gap: 4 }}>
                <T v="label" numberOfLines={2}>{item.title}</T>
                <StatusPill status={item.status} />
                <T v="small" color="mute">{formatIQD(item.price, locale)}</T>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Eye size={13} color={c.mute} /><T v="caption" color="mute">{formatNumber(item.view_count, locale)}</T></View>
                {item.review_note && item.status !== "approved" ? <T v="caption" style={{ color: c.amberDeep }}>{tr("ملاحظة الإدارة: ", "Staff note: ")}{item.review_note}</T> : null}
              </View>
              {item.status === "approved" && item.is_published ? (
                <IconButton icon={Share2} label={tr("شارك", "Share")} size={38} onPress={() => void Share.share({ message: `${item.title} — ${SITE_URL}/${locale}/product/${item.slug}`, url: `${SITE_URL}/${locale}/product/${item.slug}` }).catch(() => undefined)} />
              ) : null}
            </Pressy>
          )}
          ListFooterComponent={q.data.items.length ? <Button kind="outline" icon={Plus} title={tr("تصميم جديد", "New design")} onPress={() => router.push("/creator-studio/designs/new")} style={{ marginTop: 8 }} /> : undefined}
        />
      )}
    </View>
  );
}
