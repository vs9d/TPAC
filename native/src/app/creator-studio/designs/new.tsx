import { useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Shirt } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatIQD } from "@/lib/format";
import { cErr } from "@/lib/creators";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Pressy } from "@/components/ui/pressy";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";

interface Type { id: string; name_ar: string; name_en: string; base: number; cap: number | null; image: string | null }

/** New design, step 1 (thetpac.com/creator-studio/designs/new): pick a garment open to creators. */
export default function NewDesign() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["studio-types", me?.id], enabled: !!me, queryFn: () => rpc<Type[] | null>("app.studio.types") });
  const [busy, setBusy] = useState<string | null>(null);
  const tr = (a: string, e: string) => (isAr ? a : e);
  const col = (width - 16 * 2 - 12) / 2;
  const start = async (t: Type) => {
    setBusy(t.id);
    type R = { ok: boolean; id?: string; error?: string };
    const r = await rpc<R>("creators.createCreatorDraft", t.id).catch((): R => ({ ok: false, error: "generic" }));
    setBusy(null);
    if (!r.ok || !r.id) return toast.error(cErr(r.error, isAr));
    void qc.invalidateQueries({ queryKey: ["studio-designs"] });
    router.replace(`/creator-studio/designs/${r.id}`);
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("تصميم جديد", "New design")} cart={false} />
      {q.isLoading || !me ? (
        <View style={{ padding: 16, flexDirection: "row", gap: 12 }}><Skeleton w={col} h={col * 1.4} r={radius.lg} /><Skeleton w={col} h={col * 1.4} r={radius.lg} /></View>
      ) : q.isError || !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <Empty icon={Shirt} title={tr("ماكو قطع مفتوحة للمبدعين هسه", "No garments open to creators right now")} body={tr("جرّب بعد شوي.", "Check back soon.")} />
      ) : (
        <ScrollView testID="studio-new" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 32 }}>
          <T color="mute">{tr("اختار القطعة اللي تريد تطبع عليها تصميمك. السعر = سعر القطعة من TPAC + اللي تضيفه أنت.", "Choose the garment for your design. Price = TPAC's garment price + your markup.")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {q.data.map((t) => (
              <Pressy key={t.id} testID={`type-${t.id}`} disabled={!!busy} onPress={() => void start(t)} style={{ width: col, backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.lg, padding: 10, gap: 6, opacity: busy && busy !== t.id ? 0.5 : 1 }}>
                <Img src={t.image} contentFit="contain" style={{ width: "100%", height: col * 1.1, borderRadius: radius.md }} />
                <T v="label">{isAr ? t.name_ar : t.name_en}</T>
                <T v="small" color="mute">{tr("يبدي من ", "From ")}{formatIQD(t.base, locale)}</T>
                {t.cap !== null ? <T v="caption" color="mute">{tr(`تضيف لغاية ${formatIQD(t.cap, locale)}`, `Add up to ${formatIQD(t.cap, locale)}`)}</T> : null}
                <T v="caption" color="pine">{busy === t.id ? "…" : tr("ابدأ التصميم ←", "Start designing →")}</T>
              </Pressy>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
