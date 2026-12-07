import { LinearGradient } from "expo-linear-gradient";
import { Crown, Medal, Star } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { T } from "@/components/ui/text";

export interface Tier { key: string; name_ar: string; name_en: string; min_spend: number; multiplier: number; free_delivery_monthly: boolean }
const TIER_COLORS: Record<string, [string, string, string]> = { bronze: ["#b87333", "#7a4a1f", "#fff"], silver: ["#d9dde3", "#8e96a3", "#0F1513"], gold: ["#f5d77a", "#c9932b", "#0F1513"] };

/** Bronze / Silver / Gold pill, the same colours as the website's club. */
export function TierBadge({ tier, small }: { tier: Tier; small?: boolean }) {
  const { locale } = useI18n();
  const [a, b, fg] = TIER_COLORS[tier.key] ?? ["#EEE", "#DDD", "#0F1513"];
  const I = tier.key === "gold" ? Crown : tier.key === "silver" ? Medal : Star;
  return (
    <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: small ? 10 : 14, paddingVertical: small ? 4 : 7, alignSelf: "flex-start" }}>
      <I size={small ? 14 : 17} color={fg} />
      <T v={small ? "caption" : "label"} style={{ color: fg }}>{locale === "ar" ? tier.name_ar : tier.name_en}</T>
    </LinearGradient>
  );
}
