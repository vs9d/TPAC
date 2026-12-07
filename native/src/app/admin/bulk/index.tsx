import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useI18n } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { AdminPage, Card, EmptyList, Filters, Pill, Row, useSection } from "@/components/admin/kit";

export interface BulkRow { id: string; request_number: string; organization_name: string; contact_name: string; phone: string; product_type: string; estimated_quantity: number; status: string; created_at: string; group_order_id: string | null }

export const BULK_STATUS: Record<string, [string, string, "warn" | "good" | "neutral" | "bad" | "dark"]> = {
  new: ["جديد", "New", "warn"], contacted: ["تواصلنا", "Contacted", "neutral"], quoted: ["انرسل السعر", "Quoted", "neutral"],
  approved: ["موافق", "Approved", "good"], rejected: ["مرفوض", "Rejected", "bad"], converted: ["صار طلب", "Ordered", "dark"],
};
export const PRODUCT: Record<string, [string, string]> = {
  tshirt: ["تيشيرت", "T-shirt"], oversized: ["تيشيرت أوفرسايز", "Oversized tee"], hoodie: ["هودي", "Hoodie"], sweatshirt: ["سويتر", "Sweatshirt"],
  longsleeve: ["أكمام طويلة", "Long sleeve"], polo: ["بولو", "Polo"], other: ["منتج آخر", "Other"],
};

/** Quotation requests from universities and companies (thetpac.com/admin/bulk). */
export default function AdminBulk() {
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [status, setStatus] = useState("new");
  const q = useSection<BulkRow[]>("bulkList", { status: status === "all" ? undefined : status });
  return (
    <AdminPage title={tr("طلبات الجملة", "Bulk requests")} site="bulk" loading={q.isLoading} error={q.isError} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-bulk">
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={status} onChange={setStatus} options={[...Object.entries(BULK_STATUS).map(([k, l]) => ({ key: k, label: l[isAr ? 0 : 1] })), { key: "all", label: tr("الكل", "All") }]} />
      </View>
      {!(q.data ?? []).length ? <EmptyList text={tr("ماكو طلبات هنا", "No requests here")} /> : q.data!.map((r) => {
        const st = BULK_STATUS[r.status];
        return (
          <Pressy key={r.id} testID="admin-bulk-row" onPress={() => router.push(`/admin/bulk/${r.id}`)}>
            <Card>
              <Row>
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="label">{r.organization_name}</T>
                  <T v="caption" color="mute">{r.request_number} · {formatDate(r.created_at, locale)}</T>
                </View>
                {st ? <Pill label={st[isAr ? 0 : 1]} tone={st[2]} /> : null}
              </Row>
              <T v="small">{`${PRODUCT[r.product_type]?.[isAr ? 0 : 1] ?? r.product_type} × ${r.estimated_quantity}`}{r.group_order_id ? tr(" · طلب جماعي", " · group order") : ""}</T>
              <T v="caption" color="mute">{r.contact_name}</T>
            </Card>
          </Pressy>
        );
      })}
    </AdminPage>
  );
}
