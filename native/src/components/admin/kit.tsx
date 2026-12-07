import { useState, type ReactNode } from "react";
import { RefreshControl, ScrollView, Switch, View, type ScrollViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Lock } from "lucide-react-native";
import { act, form, rpc, ApiError } from "@/lib/api";
import { getSupabase } from "@/lib/supabase";
import type { Picked } from "@/lib/creators";
import { useStaff, openSiteAdmin } from "@/lib/admin";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Chip } from "@/components/ui/chip";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { toast } from "@/components/ui/toast";
import { ErrorState } from "@/components/state";

/** One admin section's data (app.admin.section), refreshed when opened. */
export function useSection<T>(name: string, params: Record<string, unknown> = {}, enabled = true) {
  const { ready, isStaff } = useStaff();
  return useQuery({
    queryKey: ["admin-section", name, params],
    enabled: ready && isStaff && enabled,
    refetchOnMount: "always",
    queryFn: () => rpc<T | null>("app.admin.section", name, params),
  });
}

const ERRORS: Record<string, [string, string]> = {
  validation: ["تأكد من القيم", "Check the values"],
  not_authorized: ["هذا للمدير فقط", "Admins only"],
  insufficient_stock: ["المخزون ما يكفي", "Not enough stock"],
  duplicate: ["موجود من قبل", "Already exists"],
  rate_limited: ["هواية طلبات، انتظر شوية", "Too many, wait a little"],
  not_found: ["ما لكيناه", "Not found"],
  quotation_not_approved: ["لازم العرض يكون موافق عليه", "The quote must be approved first"],
};

/** Runs a website admin action (HTML-form style) and refreshes every admin screen. */
export function useAdminAct() {
  const qc = useQueryClient();
  const { isAr } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  /** fields → an HTML-form action; fields null → the action is called with no arguments. */
  const run = async (key: string, fn: string, fields: Record<string, unknown> | null, done?: string): Promise<boolean> => {
    setBusy(key);
    try {
      const r = await act<{ ok: boolean; message?: string }>(fn, ...(fields ? [null, form(fields)] : []));
      toast.success(done ?? (r?.message && r.message.length > 2 ? r.message : isAr ? "تم ✓" : "Done ✓"));
      await Promise.all([qc.invalidateQueries({ queryKey: ["admin-section"] }), qc.invalidateQueries({ queryKey: ["admin-home"] })]);
      return true;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      const known = ERRORS[code] ?? (code.startsWith("23505") ? ERRORS.duplicate : undefined);
      toast.error(known ? known[isAr ? 0 : 1] : code && code.length > 14 ? code : isAr ? "ما صار، جرّب مرة ثانية" : "Didn't work, try again");
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { run, busy };
}

/** Admin page frame: header, staff/admin gate, pull to refresh, loading and error states. */
export function AdminPage({ title, adminOnly, site, loading, error, onRefresh, refreshing, children, right, scroll = true, testID, contentStyle }: {
  title: string; adminOnly?: boolean; site?: string; loading?: boolean; error?: boolean; onRefresh?: () => void; refreshing?: boolean;
  children: ReactNode; right?: ReactNode; scroll?: boolean; testID?: string; contentStyle?: ScrollViewProps["contentContainerStyle"];
}) {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const { ready, isStaff, isAdmin } = useStaff();
  const blocked = ready && (!isStaff || (adminOnly && !isAdmin));
  const siteBtn = site ? (
    <Pressy accessibilityLabel={isAr ? "افتح بلوحة الموقع" : "Open in website dashboard"} onPress={() => openSiteAdmin(site, locale)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
      <ExternalLink size={19} color={c.ink} />
    </Pressy>
  ) : null;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={title} cart={false} right={right ?? siteBtn} />
      {blocked ? (
        <Empty icon={Lock} title={adminOnly ? (isAr ? "للمدير فقط" : "Admins only") : isAr ? "هذي الصفحة لفريق TPAC" : "For the TPAC team"} />
      ) : error ? (
        <ErrorState onRetry={onRefresh} />
      ) : loading || !ready ? (
        <View style={{ padding: 16, gap: 12 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={92} r={radius.lg} />)}</View>
      ) : scroll ? (
        <ScrollView testID={testID} keyboardShouldPersistTaps="handled" contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: insets.bottom + 40 }, contentStyle]}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.pine} colors={[c.pine]} /> : undefined}>
          {children}
        </ScrollView>
      ) : children}
    </View>
  );
}

export function Card({ title, children, right, testID, tone }: { title?: string; children: ReactNode; right?: ReactNode; testID?: string; tone?: "warn" | "danger" }) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ padding: 14, borderRadius: radius.lg, backgroundColor: tone === "warn" ? c.amberSoft : tone === "danger" ? c.dangerSoft : c.surface, borderWidth: tone ? 0 : 1, borderColor: c.line, gap: 10 }}>
      {title || right ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {title ? <T v="title" style={{ flex: 1 }}>{title}</T> : <View style={{ flex: 1 }} />}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Line({ k, v, bold, ltr }: { k: string; v: ReactNode; bold?: boolean; ltr?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
      <T v="small" color="mute" style={{ width: 110 }}>{k}</T>
      {typeof v === "string" || typeof v === "number"
        ? <T v={bold ? "label" : "small"} style={{ flex: 1, ...(ltr ? { writingDirection: "ltr" as const } : {}) }} selectable>{v}</T>
        : <View style={{ flex: 1 }}>{v}</View>}
    </View>
  );
}

export function Pill({ label, tone = "neutral" }: { label: string; tone?: "neutral" | "good" | "warn" | "bad" | "dark" }) {
  const { c } = useTheme();
  const [bg, fg] = tone === "good" ? [c.pineSoft, c.pine] : tone === "warn" ? [c.amberSoft, c.amberDeep] : tone === "bad" ? [c.dangerSoft, c.danger] : tone === "dark" ? [c.ink, c.bg] : [c.bone, c.mute];
  return (
    <View style={{ paddingHorizontal: 9, height: 24, borderRadius: 12, backgroundColor: bg, alignItems: "center", justifyContent: "center", alignSelf: "flex-start" }}>
      <T v="caption" style={{ color: fg }}>{label}</T>
    </View>
  );
}

/** A row of filter chips (scrolls sideways). */
export function Filters<K extends string>({ value, options, onChange, testPrefix }: { value: K; options: { key: K; label: string; count?: number }[]; onChange: (k: K) => void; testPrefix?: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>
      {options.map((o) => <Chip key={o.key} testID={testPrefix ? `${testPrefix}-${o.key}` : undefined} label={o.count ? `${o.label} (${o.count})` : o.label} active={value === o.key} onPress={() => onChange(o.key)} />)}
    </ScrollView>
  );
}

export function Row({ children, gap = 8, wrap }: { children: ReactNode; gap?: number; wrap?: boolean }) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap, flexWrap: wrap ? "wrap" : "nowrap" }}>{children}</View>;
}

export const EmptyList = ({ text }: { text: string }) => {
  const { c } = useTheme();
  return <View style={{ padding: 28, alignItems: "center" }}><T color="mute" style={{ textAlign: "center", color: c.mute }}>{text}</T></View>;
};

/** A labelled on/off switch row. */
export function Toggle({ label, hint, value, onChange, disabled, testID }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; testID?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}>
      <View style={{ flex: 1 }}>
        <T>{label}</T>
        {hint ? <T v="caption" color="mute">{hint}</T> : null}
      </View>
      <Switch testID={testID} value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: c.pine, false: c.stone }} accessibilityLabel={label} />
    </View>
  );
}

/** Uploads a picked image to the public site-media bucket (same place and rules as the website dashboard) and returns its URL. */
export async function uploadSiteMedia(img: Picked): Promise<string> {
  const body = await (await fetch(img.uri)).arrayBuffer();
  if (body.byteLength > 10 * 1024 * 1024) throw new Error("fileSize");
  const sb = await getSupabase();
  if (!sb) throw new Error("offline");
  const ext = img.type === "image/png" ? "png" : img.type === "image/webp" ? "webp" : "jpg";
  const d = new Date();
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  const path = `media/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}/${id}.${ext}`;
  const { error } = await sb.storage.from("site-media").upload(path, body, { contentType: img.type, cacheControl: "31536000" });
  if (error) throw new Error("upload_failed");
  return sb.storage.from("site-media").getPublicUrl(path).data.publicUrl;
}

/** Dates in the dashboard are Baghdad time (UTC+3), like the website's date pickers. */
const baghdad = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString();
/** A stored timestamp → its Baghdad day "YYYY-MM-DD" for a date field. */
export const dayOf = (iso: string | null | undefined) => (iso ? baghdad(iso).slice(0, 10) : "");
export const validDay = (v: string) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);
/**
 * What the website's datetime field would send: the original time when the day wasn't changed,
 * otherwise the start (00:00) or the end (23:59) of the chosen day.
 */
export const sendDay = (day: string, orig: string | null | undefined, end = false) =>
  !day ? "" : orig && dayOf(orig) === day ? baghdad(orig).slice(0, 16) : `${day}T${end ? "23:59" : "00:00"}`;
