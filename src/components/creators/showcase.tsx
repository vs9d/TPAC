import Link from "next/link";
import { UserRound } from "lucide-react";
import { formatIQD } from "@/lib/format";
import type { ShowcaseCreator, ShowcaseItem } from "@/lib/data/creators";
import { cdn } from "@/lib/cdn";

/** A creator's design in a list: the product photo, name, price — and the creator's photo and name. */
export function CreatorProductCard({ item, locale }: { item: ShowcaseItem; locale: "ar" | "en" }) {
  return (
    <div className="group relative overflow-hidden rounded-[1.25rem] border border-line bg-paper transition hover:border-pine">
      <Link href={`/${locale}/product/${item.slug}`} className="block">
        <div className="relative aspect-[4/5] bg-bone">
          {item.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cdn(item.image)} alt={item.title} className="absolute inset-0 size-full object-cover transition group-hover:scale-[1.03]" loading="lazy" />
          )}
        </div>
        <div className="space-y-0.5 px-3 pb-2 pt-3">
          <p className="truncate font-bold">{item.title}</p>
          <p className="text-sm tabular-nums">{formatIQD(item.price, locale)}</p>
        </div>
      </Link>
      <Link href={`/${locale}/creator/${item.creator.username}`} className="flex min-h-11 items-center gap-2 border-t border-line px-3 py-2 text-xs hover:bg-bone">
        <CreatorAvatar c={item.creator} className="size-7" />
        <span className="min-w-0 truncate"><span className="text-mute">{locale === "ar" ? "تصميم " : "by "}</span><b>{item.creator.display_name}</b></span>
      </Link>
    </div>
  );
}

export function CreatorAvatar({ c, className }: { c: ShowcaseCreator; className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-bone ${className ?? "size-8"}`}>
      {c.avatar_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cdn(c.avatar_url)} alt="" className="size-full object-cover" loading="lazy" />
      ) : <UserRound className="size-1/2 text-mute" aria-hidden="true" />}
    </span>
  );
}

/** The creators' photos in a row: tap one to open their page. */
export function CreatorFaces({ creators, locale }: { creators: ShowcaseCreator[]; locale: "ar" | "en" }) {
  if (!creators.length) return null;
  return (
    <ul className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 [&::-webkit-scrollbar]:hidden" aria-label={locale === "ar" ? "المبدعين" : "Creators"}>
      {creators.map((c) => (
        <li key={c.username} className="shrink-0">
          <Link href={`/${locale}/creator/${c.username}`} className="flex w-20 flex-col items-center gap-1.5 text-center">
            <span className="rounded-full bg-gradient-to-tr from-amber to-pine p-[3px]">
              <span className="block rounded-full border-2 border-paper"><CreatorAvatar c={c} className="size-16" /></span>
            </span>
            <span className="w-full truncate text-xs font-semibold">{c.display_name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
