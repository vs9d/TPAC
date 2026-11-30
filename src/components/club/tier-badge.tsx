import { Crown, Medal, Star } from "lucide-react";
import { cn } from "@/lib/format";

const STYLE: Record<string, string> = {
  bronze: "bg-gradient-to-br from-[#b87333] to-[#7a4a1f] text-white",
  silver: "bg-gradient-to-br from-[#d9dde3] to-[#8e96a3] text-ink",
  gold: "bg-gradient-to-br from-[#f5d77a] to-[#c9932b] text-ink",
};

export function TierBadge({ tier, locale, small }: { tier: { key: string; name_ar: string; name_en: string }; locale: "ar" | "en"; small?: boolean }) {
  const Icon = tier.key === "gold" ? Crown : tier.key === "silver" ? Medal : Star;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full font-bold shadow-sm", small ? "px-3 py-1 text-sm" : "px-4 py-2 text-base", STYLE[tier.key] ?? "bg-bone text-ink")}>
      <Icon className={small ? "size-4" : "size-5"} aria-hidden="true" /> {locale === "ar" ? tier.name_ar : tier.name_en}
    </span>
  );
}
