import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Check, EyeOff, Star, Trash2 } from "lucide-react-native";
import { useI18n, loc } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { AdminPage, Card, EmptyList, Filters, Pill, Row, useAdminAct, useSection } from "@/components/admin/kit";

interface Review {
  id: string; avatar_url: string | null; label: string | null; rating: number; body: string; author_name: string; author_city: string | null; photos: string[] | null;
  source: string | null; is_verified: boolean; is_featured: boolean; is_approved: boolean; created_at: string; product: { id: string; name_ar: string; name_en: string } | null;
}

/** Reviews (thetpac.com/admin/reviews): publish, hide, feature on home, delete. */
export default function AdminReviews() {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [status, setStatus] = useState<"pending" | "published" | "all">("pending");
  const q = useSection<Review[]>("reviews", { status });
  const { run, busy } = useAdminAct();
  const [del, setDel] = useState<Review | null>(null);
  const op = (r: Review, o: string, done: string) => run(`${r.id}-${o}`, "admin.catalog.moderateReview", { id: r.id, op: o }, done);
  return (
    <AdminPage title={tr("التقييمات", "Reviews")} site="reviews" loading={q.isLoading} error={q.isError} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-reviews">
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={status} onChange={setStatus} options={[{ key: "pending", label: tr("بانتظار النشر", "Pending") }, { key: "published", label: tr("منشورة", "Published") }, { key: "all", label: tr("الكل", "All") }]} />
      </View>
      {!(q.data ?? []).length ? <EmptyList text={tr("ماكو تقييمات هنا", "No reviews here")} /> : q.data!.map((r) => (
        <Card key={r.id} testID="admin-review">
          <Row gap={10}>
            <Img src={r.avatar_url} style={{ width: 40, height: 40, borderRadius: 20 }} />
            <View style={{ flex: 1 }}>
              <T v="label">{r.author_name}{r.author_city ? ` · ${r.author_city}` : ""}</T>
              <Row gap={2}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={14} color={c.amber} fill={i <= r.rating ? c.amber : "transparent"} />)}</Row>
            </View>
            <View style={{ gap: 4, alignItems: "flex-end" }}>
              <Pill label={r.is_approved ? tr("منشور", "Live") : tr("مخفي", "Hidden")} tone={r.is_approved ? "good" : "warn"} />
              {r.is_featured ? <Pill label={tr("مميز", "Featured")} tone="dark" /> : null}
            </View>
          </Row>
          <T>{r.body}</T>
          {r.photos?.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {r.photos.map((u) => <Img key={u} src={u} style={{ width: 84, height: 84, borderRadius: radius.md }} />)}
            </ScrollView>
          ) : null}
          <T v="caption" color="mute">{[r.product ? loc(r.product as never, "name", locale) : null, r.source, r.is_verified ? tr("شراء مؤكد ✓", "Verified ✓") : null, formatDate(r.created_at, locale)].filter(Boolean).join(" · ")}</T>
          <Row wrap>
            {r.is_approved
              ? <Button size="sm" kind="outline" icon={EyeOff} title={tr("إخفاء", "Hide")} loading={busy === `${r.id}-unapprove`} onPress={() => void op(r, "unapprove", tr("انخفى", "Hidden"))} />
              : <Button testID="admin-review-approve" size="sm" icon={Check} title={tr("انشر", "Publish")} loading={busy === `${r.id}-approve`} onPress={() => void op(r, "approve", tr("انشر", "Published"))} />}
            <Button size="sm" kind="soft" icon={Star} title={r.is_featured ? tr("شيل التمييز", "Unfeature") : tr("مميز بالرئيسية", "Feature")} loading={busy === `${r.id}-${r.is_featured ? "unfeature" : "feature"}`}
              onPress={() => void op(r, r.is_featured ? "unfeature" : "feature", tr("تم", "Done"))} />
            <Button size="sm" kind="ghost" icon={Trash2} title={tr("حذف", "Delete")} onPress={() => setDel(r)} />
          </Row>
        </Card>
      ))}
      <Sheet open={!!del} onClose={() => setDel(null)} title={tr("تحذف التقييم نهائياً؟", "Delete this review permanently?")}
        footer={<Button kind="danger" icon={Trash2} title={tr("إي، احذف", "Yes, delete")} loading={!!del && busy === `${del.id}-delete`} onPress={async () => { if (del && (await op(del, "delete", tr("انحذف", "Deleted")))) setDel(null); }} />}>
        <T color="mute">{del?.body}</T>
      </Sheet>
    </AdminPage>
  );
}
