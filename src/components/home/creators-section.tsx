import Link from "next/link";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import type { ShowcaseCreator, ShowcaseItem } from "@/lib/data/creators";
import { CreatorFaces, CreatorProductCard } from "@/components/creators/showcase";

/** Homepage: the creators' photos and their newest designs, with a link to all creator designs. */
export function CreatorsSection({ locale, items, creators, title }: { locale: "ar" | "en"; items: ShowcaseItem[]; creators: ShowcaseCreator[]; title?: string | null }) {
  if (!items.length) return null;
  const ar = locale === "ar";
  const Arrow = ar ? ArrowLeft : ArrowRight;
  return (
    <section className="container-x pt-14 md:pt-24" aria-labelledby="home-creators">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-2 text-pine"><Sparkles className="size-4" aria-hidden="true" /> TPAC Creators</p>
          <h2 id="home-creators" className="display text-3xl md:text-4xl">{title || (ar ? "من تصميم مبدعينا" : "Designed by our creators")}</h2>
          <p className="mt-1 text-sm text-mute">{ar ? "💚 كل قطعة تطلبها تدعم المصمم مباشرة" : "💚 Every piece supports its designer"}</p>
        </div>
        <Link href={`/${locale}/creators/designs`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold underline-offset-4 hover:underline">{ar ? "كل تصاميم المبدعين" : "All creator designs"} <Arrow className="size-4" aria-hidden="true" /></Link>
      </div>
      <CreatorFaces creators={creators} locale={locale} />
      <div className="-mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-3 md:mx-0 md:grid md:grid-cols-4 md:gap-5 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
        {items.slice(0, 8).map((it) => <div key={it.id} className="w-[62vw] shrink-0 snap-start sm:w-[38vw] md:w-auto"><CreatorProductCard item={it} locale={locale} /></div>)}
      </div>
      <p className="mt-4 text-sm text-mute">{ar ? "تصمم؟ " : "You design? "}<Link href={`/${locale}/creators`} className="font-bold text-pine underline">{ar ? "افتح متجرك داخل TPAC" : "Open your store inside TPAC"}</Link></p>
    </section>
  );
}
