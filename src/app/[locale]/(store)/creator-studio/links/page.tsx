import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getMyCreator } from "@/lib/creators";
import { createAdminClient } from "@/lib/supabase/admin";
import { creatorListings } from "@/lib/data/creators";
import { LinkMaker, LinkRow } from "@/components/creators/links";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/** The creator's tracked links: visits, orders and pieces each one brought (no customer data). */
export default async function CreatorLinks({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ar = locale === "ar";
  const me = (await getMyCreator())!;
  const db = createAdminClient();
  const [{ data: links }, listings] = await Promise.all([
    db.from("creator_links").select("id, code, label, clicks, created_at, creator_product_id").eq("creator_id", me.user_id).order("created_at", { ascending: false }).limit(200),
    creatorListings(me.user_id),
  ]);
  const rows = (links ?? []) as { id: string; code: string; label: string; clicks: number; created_at: string; creator_product_id: string | null }[];
  const ids = rows.map((l) => l.id);
  const { data: attr } = ids.length ? await db.from("order_attributions").select("order_id, link_id").in("link_id", ids) : { data: [] };
  const attributions = (attr ?? []) as { order_id: string; link_id: string }[];
  const orderIds = [...new Set(attributions.map((a) => a.order_id))];
  const { data: earn } = orderIds.length ? await db.from("creator_earnings").select("order_id, quantity").eq("creator_id", me.user_id).neq("status", "void").in("order_id", orderIds) : { data: [] };
  const piecesByOrder = new Map<string, number>();
  for (const e of (earn ?? []) as { order_id: string; quantity: number }[]) piecesByOrder.set(e.order_id, (piecesByOrder.get(e.order_id) ?? 0) + e.quantity);
  const titles = new Map(listings.map((l) => [l.id, l.title]));
  const site = publicEnv.siteUrl.replace(/^https?:\/\//, "");
  return (
    <div className="space-y-5">
      <div>
        <h2 className="display text-2xl">{ar ? "روابطي" : "My links"}</h2>
        <p className="mt-1 text-sm text-mute">{ar ? "سوّي رابط لكل منشور أو ستوري، وتعرف شكد زيارة وطلب جابلك كل واحد." : "Make a link for each post or story and see the visits and orders each one brings."}</p>
      </div>
      <LinkMaker designs={listings.filter((l) => l.status === "approved").map((l) => ({ id: l.id, title: l.title }))} />
      {rows.length === 0 ? <p className="rounded-[1.5rem] bg-bone p-8 text-center text-mute">{ar ? "ماكو روابط بعد. «صورة ستوري» بتصاميمي تسوّي رابط لحالها." : "No links yet. “Story image” in My designs makes one too."}</p> : (
        <ul className="space-y-2">
          {rows.map((l) => {
            const orders = attributions.filter((a) => a.link_id === l.id && piecesByOrder.has(a.order_id));
            const pieces = orders.reduce((n, a) => n + (piecesByOrder.get(a.order_id) ?? 0), 0);
            return <LinkRow key={l.id} id={l.id} url={`${site}/c/${l.code}`} label={l.label} design={l.creator_product_id ? titles.get(l.creator_product_id) ?? null : null} clicks={l.clicks} orders={orders.length} pieces={pieces} />;
          })}
        </ul>
      )}
    </div>
  );
}
