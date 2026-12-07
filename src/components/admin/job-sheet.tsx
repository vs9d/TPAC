import Image from "next/image";
import QRCode from "qrcode";
import { Amiri } from "next/font/google";
import { Zap } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import { adminT } from "@/lib/admin-i18n";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/storage";
import { publicEnv } from "@/lib/env";
import { DesignReferenceBlock } from "@/components/admin/design-reference";
import { GiftBoxPanel } from "@/components/admin/design-print-details";
import { describeObject, groupDesigns, loadArtwork, objectCm, optionList, optionNames, previewLabel, previewPaths, type DesignRow } from "@/lib/design-admin";
import { orderLineLinks, type LinkedItem } from "@/lib/data/order-links";
import { currentItemImages } from "@/lib/data/ordered-images";
import { GARMENTS, type GarmentType } from "@/lib/garments";
import { formatDate, formatIQD } from "@/lib/format";
import { formatIraqiPhone } from "@/lib/phone";
import { governorateName } from "@/lib/iraq";
import { barqAmount } from "@/lib/barq";
import type { Order, OrderItem } from "@/lib/types";

const amiri = Amiri({ subsets: ["arabic", "latin"], weight: ["700"], display: "swap", preload: false });

const Box = () => <span className="inline-block size-5 shrink-0 rounded border-2 border-ink align-middle" aria-hidden />;

/**
 * One order's printable job sheet ("ورقة الشغل"): it travels with the pieces from printing to the courier.
 * QR to the order, every line as a checklist (store, creator and custom pieces), print files with sizes,
 * the custom designs' exact placements, then the delivery box with the amount to collect.
 */
export async function JobSheet({ id, locale }: { id: string; locale: "ar" | "en" }) {
  const t = adminT(locale);
  const dict = getDictionary(locale);
  const supabase = await createClient();
  const { data: order } = await supabase.from("orders").select("*").eq("id", id).maybeSingle<Order>();
  if (!order) return null;
  const { data: allItems } = await supabase.from("order_items").select("*").eq("order_id", id).returns<OrderItem[]>();
  const items = allItems ?? [];
  const customItems = items.filter((i) => i.custom_design_id);
  const qtyByDesign = new Map(customItems.map((i) => [i.custom_design_id as string, i]));
  const { data: designs } = qtyByDesign.size ? await supabase.from("custom_designs").select("*").in("id", [...qtyByDesign.keys()]).returns<DesignRow[]>() : { data: [] as DesignRow[] };
  const groups = groupDesigns(designs ?? []);
  const [{ art, urls }, names, { data: colors }, links, current] = await Promise.all([
    loadArtwork(supabase, designs ?? []),
    optionNames(supabase),
    supabase.from("colors").select("id, name_ar, name_en, hex"),
    orderLineLinks(items as unknown as LinkedItem[]),
    currentItemImages(supabase as never, items),
  ]);
  const privateImages = await signedUrls(items.map((i) => i.image_url).filter((u): u is string => !!u && !u.startsWith("/") && !u.startsWith("http")));
  const colorById = new Map((colors ?? []).map((c) => [c.id as string, c]));
  const orderUrl = `${publicEnv.siteUrl}/${locale}/admin/orders/${order.id}`;
  const qr = await QRCode.toDataURL(orderUrl, { margin: 0, width: 220, errorCorrectionLevel: "M" });
  const pieces = items.reduce((n, i) => n + i.quantity, 0);
  const collect = barqAmount(order);
  const src = (it: OrderItem) => (it.image_url ? (it.image_url.startsWith("/") || it.image_url.startsWith("http") ? it.image_url : privateImages[it.image_url]) : null) ?? current[it.id] ?? null;
  const sourceLabel = { creator: t("مبدع", "Creator"), custom: t("تصميم خاص", "Custom"), store: t("متجر", "Store") } as const;

  return (
    <article className="job-sheet bg-paper" data-job-sheet={order.order_number}>
      <header className="flex items-start justify-between gap-4 border-b-2 border-ink pb-4">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-bold uppercase tracking-wide text-mute">{t("ورقة الشغل", "JOB SHEET")}</p>
          <p className="text-4xl font-black leading-none" dir="ltr">{order.order_number}</p>
          <p className="text-sm">{formatDate(order.created_at, locale, true)} · <b>{pieces}</b> {t("قطعة", "pcs")} · {dict.status[order.status]}</p>
          {order.delivery_method === "express" && (
            <p className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-sm font-black text-paper print:border-2 print:border-ink print:bg-white print:text-ink"><Zap className="size-4" />{t("مستعجل — قبل الطلبات العادية", "EXPRESS — before regular orders")}</p>
          )}
        </div>
        <div className="shrink-0 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={t("رمز الطلب", "Order QR")} className="size-28" />
          <p className="mt-1 text-[10px] text-mute">{t("امسح لفتح الطلب", "Scan to open the order")}</p>
        </div>
      </header>

      {/* every piece of the order, ticked off as it's made and packed */}
      <section className="py-4 [page-break-inside:avoid]">
        <h2 className="mb-2 text-lg font-extrabold">{t("القطع", "Pieces")}</h2>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y-2 border-ink text-start">
              <th className="w-10 py-1.5 text-center">{t("طُبع", "Made")}</th>
              <th className="w-14" />
              <th className="text-start">{t("القطعة", "Item")}</th>
              <th className="w-16 text-center">{t("المقاس", "Size")}</th>
              <th className="w-14 text-center">{t("العدد", "Qty")}</th>
              <th className="w-10 text-center">{t("تغلّف", "Packed")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => {
              const link = links[it.id];
              const img = src(it);
              const colour = locale === "ar" ? it.color_name_ar : it.color_name_en;
              return (
                <tr key={it.id} className="border-b border-line align-top [page-break-inside:avoid]">
                  <td className="py-2 text-center"><Box /></td>
                  <td className="py-2">{img && <span className="relative block h-14 w-12 overflow-hidden rounded bg-bone"><Image src={img} alt="" fill sizes="48px" className="object-cover" unoptimized /></span>}</td>
                  <td className="py-2">
                    <p className="font-bold">{locale === "ar" ? it.name_ar : it.name_en}</p>
                    <p className="text-xs text-mute">
                      {[link?.source ? sourceLabel[link.source] : null, locale === "ar" ? link?.snap?.type_ar : link?.snap?.type_en, link?.creator?.display_name, it.sku].filter(Boolean).join(" · ")}
                    </p>
                    {colour && <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold">{it.color_hex && <span className="size-3.5 rounded-full border border-ink/30" style={{ background: it.color_hex }} />}{colour}</p>}
                    {!!it.options?.length && (
                      <ul className="mt-1 rounded bg-bone/70 px-2 py-1 text-xs">
                        {it.options.map((o) => <li key={o.key}>{locale === "ar" ? o.label_ar : o.label_en}: <b dir="auto">{o.value}</b></li>)}
                      </ul>
                    )}
                    {/* the original print files of store and creator products, with their print size */}
                    {!!link?.files.length && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {link.files.map((f) => (
                          <figure key={`${f.design_id}-${f.area_code}`} className="w-20 text-center">
                            <span className="relative block size-20 overflow-hidden rounded border border-line bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:12px_12px]"><Image src={f.url} alt="" fill sizes="80px" className="object-contain" unoptimized /></span>
                            <figcaption className="text-[10px] leading-tight"><b>{locale === "ar" ? f.area_ar : f.area_en}</b>{f.cm_w && f.cm_h ? <span dir="ltr"> {f.cm_w}×{f.cm_h}cm</span> : null}</figcaption>
                          </figure>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="py-2 text-center text-lg font-black">{it.size_code ?? "—"}</td>
                  <td className="py-2 text-center text-lg font-black tabular-nums">{it.quantity}</td>
                  <td className="py-2 text-center"><Box /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* custom designs: exact placements, sizes in cm, fonts and colours */}
      {groups.map((g, gi) => {
        const d = g.primary;
        const c = colorById.get(d.color_id);
        const total = g.rows.reduce((n, r) => n + (qtyByDesign.get(r.id)?.quantity ?? 0), 0);
        const objs = d.config.objects ?? [];
        const areas = { ...GARMENTS[d.garment_type as GarmentType]?.printAreas, ...(d.config.areas ?? {}) } as Record<string, { cm: { width: number; height: number } }>;
        const fileIds = [...new Set(objs.map((o) => o.artwork_id).filter(Boolean) as string[])];
        return (
          <section key={g.key} className="break-inside-avoid-page border-t border-line py-6 [page-break-inside:avoid]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold">{t("تصميم خاص", "Custom design")} #{gi + 1} {d.name ? `— ${d.name}` : ""}</h2>
              <p className="rounded-full bg-ink px-3 py-1 text-sm font-bold text-paper">{total} {t("قطعة", "pcs")}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-5">
              <div className="grid grid-cols-2 gap-2 sm:col-span-3">
                {previewPaths(d).map(({ key, path }) => (
                  <figure key={key} className="overflow-hidden rounded-lg border border-line bg-bone">
                    <div className="relative aspect-[6/7]">{urls[path] && <Image src={urls[path]!} alt={key} fill sizes="320px" className="object-contain" unoptimized />}</div>
                    <figcaption className="py-1 text-center text-xs font-bold">{previewLabel(key, locale)}</figcaption>
                  </figure>
                ))}
              </div>
              <div className="space-y-3 text-sm sm:col-span-2">
                <dl className="space-y-1">
                  <div className="flex justify-between"><dt className="text-mute">{t("القطعة", "Garment")}</dt><dd className="font-semibold">{d.garment_type}</dd></div>
                  <div className="flex items-center justify-between"><dt className="text-mute">{t("اللون", "Colour")}</dt><dd className="flex items-center gap-2 font-semibold"><span className="size-4 rounded-full border" style={{ background: c?.hex as string }} />{c ? (locale === "ar" ? c.name_ar : c.name_en) : ""}</dd></div>
                  {optionList(d, names, locale).map((o) => <div key={o} className="flex justify-between"><dt className="text-mute">·</dt><dd className="font-semibold">{o}</dd></div>)}
                </dl>
                <table className="w-full border-collapse text-center text-sm">
                  <thead><tr className="border-y border-ink"><th className="py-1 text-start">{t("المقاس", "Size")}</th><th>{t("الكمية", "Qty")}</th></tr></thead>
                  <tbody>{g.rows.map((r) => <tr key={r.id} className="border-b border-line"><td className="py-1 text-start font-bold">{r.size_code}</td><td className="tabular-nums">{qtyByDesign.get(r.id)?.quantity ?? 0}</td></tr>)}</tbody>
                </table>
                {d.notes && <p className="rounded-lg border border-amber p-2 text-xs"><b>{t("ملاحظات الزبون", "Customer notes")}:</b> {d.notes}</p>}
              </div>
            </div>

            <table className="mt-4 w-full border-collapse text-xs">
              <thead><tr className="border-y border-ink text-start"><th className="py-1 text-start">{t("المكان", "Placement")}</th><th className="text-start">{t("العنصر", "Element")}</th><th className="text-start">{t("التفاصيل", "Details")}</th><th className="text-end">{t("القياس (سم)", "Size (cm)")}</th></tr></thead>
              <tbody>
                {objs.map((o, i) => {
                  const cm = objectCm(d.garment_type, o, d.config.areas);
                  const detail = o.type === "text"
                    ? [o.fontLabel ?? o.fontFamily, o.fill ? o.fill : t("مفرّغ", "outline"), o.fontWeight && Number(o.fontWeight) >= 600 ? t("عريض", "bold") : "", o.fontStyle === "italic" ? t("مائل", "italic") : "", o.stroke && (o.strokeWidth ?? 0) > 0 ? `${t("حد", "stroke")} ${o.stroke}` : ""].filter(Boolean).join(" · ")
                    : o.type === "shape" ? [o.fill, o.stroke && (o.strokeWidth ?? 0) > 0 ? `${t("حد", "stroke")} ${o.stroke}` : ""].filter(Boolean).join(" · ")
                    : [o.filters?.grayscale ? t("أبيض وأسود", "B&W") : "", o.filters?.invert ? t("معكوس", "inverted") : ""].filter(Boolean).join(" · ");
                  const swatch = o.fill && /^#/.test(o.fill) ? o.fill : null;
                  return (
                    <tr key={i} className="border-b border-line align-top">
                      <td className="py-1.5 font-semibold">{dict.designer.locations[o.location]} <span className="text-mute">({areas?.[o.location]?.cm.width}×{areas?.[o.location]?.cm.height})</span></td>
                      <td className="py-1.5" dir="auto">{describeObject(o, locale, art)}</td>
                      <td className="py-1.5"><span className="inline-flex items-center gap-1.5">{swatch && <span className="size-3 rounded-full border" style={{ background: swatch }} />}{detail}{(o.opacity ?? 1) < 1 ? ` · ${Math.round((o.opacity ?? 1) * 100)}%` : ""}{o.angle ? ` · ${Math.round(o.angle)}°` : ""}</span></td>
                      <td className="py-1.5 text-end tabular-nums" dir="ltr">{cm.w.toFixed(1)} × {cm.h.toFixed(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <DesignReferenceBlock compact reference={d.config.reference} paths={new Map([...art.values()].map((a) => [a.id, a.storage_path]))} urls={urls} locationName={(l) => dict.designer.locations[l] ?? l} locale={locale} />
            {d.options?.box_text != null && d.options?.package && <div className="mt-3 break-inside-avoid"><GiftBoxPanel text={d.options.box_text ?? ""} label={names.get(`package:${d.options.package}`)?.[locale] ?? null} locale={locale} font={amiri.style.fontFamily} /></div>}
            {fileIds.length > 0 && (
              <p className="mt-3 text-xs"><b>{t("الملفات الأصلية", "Original files")}:</b> {fileIds.map((fid) => art.get(fid)?.original_name ?? art.get(fid)?.storage_path.split("/").pop()).filter(Boolean).join(" ، ")} <span className="no-print text-mute">— {t("تنزيل من صفحة الطلب", "download from the order page")}</span></p>
            )}
          </section>
        );
      })}

      {/* the end of the line: checks, then the courier */}
      <section className="mt-2 grid gap-4 border-t-2 border-ink pt-4 sm:grid-cols-2 [page-break-inside:avoid]">
        <div className="space-y-2 text-sm">
          <h2 className="text-lg font-extrabold">{t("قبل التسليم", "Before handover")}</h2>
          {[t("فحص الجودة (الطباعة، المقاس، اللون)", "Quality check (print, size, colour)"), t("التغليف + كارت الشكر", "Packed + thank-you card"), t("وصل البرق ملصوق", "Al-Barq label on"), t("تسليم للمندوب", "Handed to courier")].map((x) => (
            <p key={x} className="flex items-center gap-2"><Box /> {x}</p>
          ))}
          <p className="pt-2 text-xs text-mute">{t("الاسم والتاريخ: ______________________", "Name & date: ______________________")}</p>
        </div>
        <div className="rounded-xl border-2 border-ink p-3 text-sm">
          <h2 className="mb-1 text-lg font-extrabold">{t("التوصيل", "Delivery")}</h2>
          <p className="font-bold">{order.customer_name} — <span dir="ltr">{formatIraqiPhone(order.phone)}</span></p>
          <p>{governorateName(order.governorate, locale)} — {order.city}</p>
          <p>{order.address_line}</p>
          {order.delivery_notes && <p className="text-xs"><b>{t("ملاحظات", "Notes")}:</b> {order.delivery_notes}</p>}
          <p className="mt-1 text-xs">{dict.checkout[order.delivery_method]}</p>
          <p className="mt-2 border-t border-line pt-2 text-base font-black">
            {collect > 0 ? <>{t("يستلم المندوب", "Courier collects")}: <span className="tabular-nums">{formatIQD(collect, locale)}</span></> : t("مدفوع مسبقاً — لا يستلم شي", "Prepaid — collect nothing")}
          </p>
        </div>
      </section>
    </article>
  );
}
