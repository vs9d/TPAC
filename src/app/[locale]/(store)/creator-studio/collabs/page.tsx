import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getMyCreator } from "@/lib/creators";
import { createAdminClient } from "@/lib/supabase/admin";
import { CollabInvite } from "@/components/creators/collabs";

export const dynamic = "force-dynamic";

/** Designs other creators share with me: invitations to answer, and partnerships I'm in. */
export default async function CreatorCollabs({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ar = locale === "ar";
  const me = (await getMyCreator())!;
  const { data } = await createAdminClient().from("creator_collaborators")
    .select("id, share_percent, status, created_at, owner:creators!creator_collaborators_owner_id_fkey(username, display_name), creator_products(title, status, products(slug))")
    .eq("creator_id", me.user_id).neq("status", "declined").order("created_at", { ascending: false }).limit(100);
  type Row = { id: string; share_percent: number; status: string; owner: { username: string; display_name: string } | null; creator_products: { title: string; status: string; products: { slug: string } | null } | null };
  const rows = (data ?? []) as unknown as Row[];
  const invites = rows.filter((r) => r.status === "pending");
  const active = rows.filter((r) => r.status === "accepted");
  return (
    <div className="space-y-6">
      <div>
        <h2 className="display text-2xl">{ar ? "تعاوناتي" : "Collaborations"}</h2>
        <p className="mt-1 text-sm text-mute">{ar ? "تصاميم مشتركة ويا مبدعين ثانيين: الربح يتقسم حسب الحصص تلقائياً بكل بيعة. حتى تدعو شريك على تصميمك، افتح التصميم من «تصاميمي»." : "Joint designs with other creators: each sale's earning is split by share automatically. To invite a partner, open your design in “My designs”."}</p>
      </div>
      {invites.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-bold">{ar ? "دعوات تنتظرك" : "Invitations"}</h3>
          {invites.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-pine/40 bg-pine-soft/30 p-4">
              <p className="text-sm"><b>{r.owner?.display_name}</b> <span className="text-mute" dir="ltr">@{r.owner?.username}</span> {ar ? "يدعوك على" : "invites you to"} «<b>{r.creator_products?.title}</b>» — {ar ? `حصتك ${r.share_percent}٪` : `your share ${r.share_percent}%`}</p>
              <CollabInvite id={r.id} />
            </div>
          ))}
        </section>
      )}
      <section className="space-y-2">
        <h3 className="font-bold">{ar ? "شراكاتي" : "My partnerships"}</h3>
        {active.length === 0 ? <p className="rounded-2xl bg-bone p-5 text-sm text-mute">{ar ? "ماكو شراكات بعد." : "No partnerships yet."}</p> : active.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-paper p-4 text-sm">
            <span>«<b>{r.creator_products?.title}</b>» {ar ? "ويا" : "with"} {r.owner?.display_name} · {ar ? `حصتك ${r.share_percent}٪` : `your share ${r.share_percent}%`}</span>
            {r.creator_products?.products?.slug && r.creator_products.status === "approved" && <Link href={`/${locale}/product/${r.creator_products.products.slug}`} className="font-semibold text-pine underline">{ar ? "شوفه بالمتجر" : "See it"}</Link>}
          </div>
        ))}
      </section>
    </div>
  );
}
