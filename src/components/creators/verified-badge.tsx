import { BadgeCheck } from "lucide-react";
import { cn } from "@/lib/format";

/** The blue ✓ next to a verified creator's name. */
export function VerifiedBadge({ locale, className }: { locale: "ar" | "en"; className?: string }) {
  const label = locale === "ar" ? "مبدع موثّق" : "Verified creator";
  return (
    <BadgeCheck role="img" aria-label={label} className={cn("inline-block size-5 shrink-0 fill-[#1d9bf0] text-white", className)}>
      <title>{label}</title>
    </BadgeCheck>
  );
}
