import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Printer, MessageCircle, Download, Zap, ExternalLink, AlertTriangle, Palette, Store, Brush, Lock, Pencil } from "lucide-react";
import { OPEN_STATUSES, ageText } from "@/lib/urgent";
import { currentItemImages } from "@/lib/data/ordered-images";
import { FallbackImage } from "@/components/ui/fallback-image";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { adminT } from "@/lib/admin-i18n";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/storage";
import { PageHeader, Card, Pill, STATUS_TONE } from "@/components/admin/ui";
import { AdminForm, Select, Textarea, Input, Submit } from "@/components/admin/form";
import { updateOrderStatus, addOrderNote, updateOrderDetails, checkOnlinePayment } from "@/lib/actions/admin/orders";
import { setOrderWhatsAppOptIn, sendOrderWhatsApp } from "@/lib/actions/admin/whatsapp";
import { nextStatuses } from "@/lib/order-status";
import { groupDesigns, optionNames, optionList, previewPaths, type DesignRow, type DesignReferenceCfg } from "@/lib/design-admin";
import { DesignReferenceBlock } from "@/components/admin/design-reference";
import { formatIQD, formatDate } from "@/lib/format";
import { formatIraqiPhone } from "@/lib/phone";
import { governorateName } from "@/lib/iraq";
import type { Order, OrderItem, StatusHistory } from "@/lib/types";
import { LineOptions } from "@/components/product/line-options";
import { DesignPrintDetails, GiftBoxPanel, placementFiles } from "@/components/admin/design-print-details";
import { orderLineLinks, orderLinksReady, type LinkedItem } from "@/lib/data/order-links";
import { ZipDownloadButton, type ZipFile } from "@/components/admin/zip-download";
import { ProductionSteps } from "@/components/admin/order-production";
import { Amiri } from "next/font/google";
import { WhatsAppCompose } from "@/components/admin/whatsapp-compose";
import { publicEnv } from "@/lib/env";
import { BarqCard } from "@/components/admin/barq-card";
import { barqInfo } from "@/lib/barq";

// the gift box lid lettering, the same font the customer saw
const amiri = Amiri({ subsets: ["arabic", "latin"], weight: ["700"], display: "swap", preload: false });

interface Design { id: string; batch_id: string | null; name: string | null; options: { method?: string; finish?: string; fabric?: string; package?: string; addons?: string[] } | null; garment_type: string; size_code: string; print_locations: string[]; preview_front_path: string | null; preview_back_path: string | null; notes: string | null; config: { objects?: { type: string; location: string; text?: string; fontFamily?: string; fill?: string; artwork_id?: string }[]; reference?: DesignReferenceCfg } }
interface Artwork { id: string; storage_path: string; mime_type: string; original_name: string | null; width: number | null; height: number | null; custom_design_id: string | null }

export default async function AdminOrderDetail({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!isLocale(locale) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = adminT(locale);
  const dict = getDictionary(locale);
  const supabase = await createClient();
  const { data: order } = await supabase.from("orders").select("*").eq("id", id).maybeSingle<Order>();
  if (!order) notFound();
  const [{ data: items }, { data: history }, { data: notes }, { data: waLog }] = await Promise.all([
    supabase.from("order_items").select("*").eq("order_id", id).returns<OrderItem[]>(),
    supabase.from("order_status_history").select("*").eq("order_id", id).order("created_at").returns<StatusHistory[]>(),
    supabase.from("order_notes").select("id, body, created_at, author_id").eq("order_id", id).order("created_at", { ascending: false }),
    supabase.from("notifications").select("id, event, status, provider_status, error, created_at").eq("order_id", id).eq("channel", "whatsapp").order("created_at", { ascending: false }).limit(20),
  ]);
  const optIn = (order as Order & { whatsapp_opt_in?: boolean }).whatsapp_opt_in ?? false;
  const authorIds = [...new Set((notes ?? []).map((n) => n.author_id).filter(Boolean))];
  const { data: authors } = authorIds.length ? await supabase.from("customer_profiles").select("id, full_name").in("id", authorIds) : { data: [] };
  const authorName = new Map((authors ?? []).map((a) => [a.id, a.full_name as string | null]));
  const designIds = (items ?? []).map((i) => i.custom_design_id).filter(Boolean) as string[];
  let designs: Design[] = [];
  let artwork: Artwork[] = [];
  if (designIds.length) {
    const [d, a] = await Promise.all([
      supabase.from("custom_designs").select("*").in("id", designIds),
      Promise.resolve(null),
    ]);
    void a;
    designs = (d.data as Design[]) ?? [];
    // original files are referenced from the saved layout (one batch = one set of files for every size)
    const artIds = [...new Set(designs.flatMap((x) => [...((x.config.objects ?? []).map((o) => o.artwork_id).filter(Boolean) as string[]), ...(x.config.reference?.artwork_ids ?? [])]))];
    if (artIds.length) artwork = ((await supabase.from("uploaded_artwork").select("*").in("id", artIds)).data as Artwork[]) ?? [];
  }
  const [optNames, { data: colorRows }] = await Promise.all([optionNames(supabase), supabase.from("colors").select("id, name_ar, name_en, hex")]);
  const colorById = new Map(((colorRows ?? []) as { id: string; name_ar: string; name_en: string; hex: string }[]).map((c) => [c.id, c]));
  const artMap = new Map(artwork.map((a) => [a.id, a]));
  // one card per saved design (its sizes are separate rows sharing a batch)
  const designGroups = groupDesigns(designs as unknown as DesignRow[]);
  const current = await currentItemImages(supabase as never, (items ?? []) as OrderItem[]);
  const urls = await signedUrls([
    ...designs.flatMap((d) => previewPaths(d as unknown as DesignRow).map((p) => p.path)),
    ...artwork.map((a) => a.storage_path),
  ]);
  const { data: zone } = await supabase.from("delivery_zones").select("estimated_days_min, estimated_days_max").eq("governorate", order.governorate).maybeSingle<{ estimated_days_min: number; estimated_days_max: number }>();
  const [links, linksReady] = await Promise.all([orderLineLinks((items ?? []) as unknown as LinkedItem[]), orderLinksReady()]);
  // "packaging" exists once add-order-links.sql has been run
  const allowed = nextStatuses(order.status).filter((s) => linksReady || s !== "packaging");
  const sources = new Set(Object.values(links).map((l) => l.source));
  const ext = (u: string) => (/\.([a-z0-9]{2,5})(?:\?|$)/i.exec(u)?.[1] ?? "png").toLowerCase();
  // every print file of this order: the products' original artwork, the customers' uploaded originals, the custom placements
  const productFiles: ZipFile[] = [];
  const seenUrl = new Set<string>();
  for (const it of items ?? []) {
    const l = links[it.id];
    for (const f of l?.files ?? []) {
      if (seenUrl.has(f.url)) continue;
      seenUrl.add(f.url);
      productFiles.push({ url: f.url, name: `${order.order_number}-${l?.snap?.slug ?? it.sku ?? "product"}-${f.area_code}.${ext(f.path ?? f.url)}` });
    }
  }
  const uploadFiles: ZipFile[] = artwork.filter((a) => urls[a.storage_path]).map((a) => ({ url: urls[a.storage_path]!, name: `${order.order_number}-customer-${a.original_name ?? a.id}` }));
  const placements = designGroups.map((grp, i) => ({
    baseName: `${order.order_number}${designGroups.length > 1 ? `-${i + 1}` : ""}`,
    files: placementFiles(grp.primary as unknown as DesignRow, urls, artMap as never, (l) => dict.designer.locations[l] ?? l),
  }));
  const placementCount = placements.reduce((n, p) => n + p.files.filter((f) => f.objects.length).length, 0);
  const printTotal = productFiles.length + uploadFiles.length + placementCount;
  const wa = `https://wa.me/${order.phone}?text=${encodeURIComponent(`${locale === "ar" ? "مرحباً" : "Hello"} ${order.customer_name} — TPAC ${order.order_number}`)}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${t("الطلب", "Order")} ${order.order_number}`}
        subtitle={formatDate(order.created_at, locale, true)}
        actions={<>
          <Pill tone={STATUS_TONE[order.status]}>{dict.status[order.status]}</Pill>
          {sources.has("creator") && <Pill tone="dark"><Palette className="-mt-0.5 me-1 inline size-3.5" /> {t("سوق المبدعين", "Creator Marketplace")}</Pill>}
          {sources.has("custom") && <Pill tone="warn"><Brush className="-mt-0.5 me-1 inline size-3.5" /> {t("تصميم خاص", "Custom Design")}</Pill>}
          {sources.has("store") && <Pill><Store className="-mt-0.5 me-1 inline size-3.5" /> {t("متجر TPAC", "TPAC Store")}</Pill>}
          <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm"><MessageCircle className="size-4" /> WhatsApp</a>
          <a href="#wa-ready" className="btn btn-outline btn-sm"><MessageCircle className="size-4" /> {t("رسالة جاهزة", "Ready message")}</a>
          <Link href={`/${locale}/admin/orders/${id}/invoice`} target="_blank" className="btn btn-outline btn-sm"><Printer className="size-4" /> {t("الفاتورة", "Invoice")}</Link>
          <Link href={`/${locale}/admin/orders/${id}/production`} target="_blank" className="btn btn-brand btn-sm" data-job-sheet><Printer className="size-4" /> {t("ورقة الشغل", "Job sheet")}</Link>
        </>}
      />
      {order.delivery_method === "express" && (
        <div className="flex items-center gap-3 rounded-[20px] bg-danger px-4 py-3 text-white" data-urgent-order>
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/20"><Zap className="size-5 fill-current" /></span>
          <div className="text-sm">
            <p className="font-bold">{t("طلب مستعجل — توصيل سريع", "Express order — fast delivery")}</p>
            <p className="text-white/85">{(OPEN_STATUSES as readonly string[]).includes(order.status)
              ? t(`انطلب ${ageText(order.created_at, "ar")} — جهّزه قبل الطلبات العادية. التذكير يوكف لمن تحوّله «تم الشحن».`, `Placed ${ageText(order.created_at, "en")} — do it before regular orders. Reminders stop once it's shipped.`)
              : t("طلع للتوصيل ✓", "Shipped ✓")}</p>
          </div>
        </div>
      )}
      <Card title={t("مراحل الإنتاج", "Production status")}>
        <ProductionSteps orderId={order.id} status={order.status} locale={locale} hasPackaging={linksReady} />
      </Card>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title={t("المنتجات", "Items")}>
            <table className="table-admin">
              <tbody>
                {(items ?? []).map((it) => {
                  const design = designs.find((d) => d.id === it.custom_design_id);
                  const link = links[it.id];
                  const img = it.image_url ? (it.image_url.startsWith("/") || it.image_url.startsWith("http") ? it.image_url : urls[it.image_url]) : null;
                  return (
                    <tr key={it.id}>
                      <td className="w-16"><div className="relative h-16 w-14 overflow-hidden rounded-lg bg-bone"><FallbackImage srcs={[img, current[it.id]]} sizes="56px" className="object-cover" /></div></td>
                      <td>
                        <p className="font-semibold">{locale === "ar" ? it.name_ar : it.name_en}</p>
                        <p className="text-xs text-mute">{[
                          (locale === "ar" ? link?.snap?.type_ar : link?.snap?.type_en),
                          it.size_code && `${t("القياس", "Size")} ${it.size_code}`,
                          (locale === "ar" ? it.color_name_ar : it.color_name_en) && `${t("اللون", "Colour")} ${locale === "ar" ? it.color_name_ar : it.color_name_en}`,
                          it.sku,
                        ].filter(Boolean).join(" · ")}</p>
                        {link?.creator && (
                          <div className="mt-2 flex flex-wrap items-center gap-2" data-creator-line>
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-soft py-0.5 pe-2.5 ps-0.5 text-xs font-bold text-pine-deep">
                              {link.creator.avatar_url
                                // eslint-disable-next-line @next/next/no-img-element
                                ? <img src={link.creator.avatar_url} alt="" className="size-6 rounded-full object-cover" />
                                : <span className="inline-flex size-6 items-center justify-center rounded-full bg-pine/20">{link.creator.display_name.slice(0, 1)}</span>}
                              {t("منتج مبدع", "Creator Product")} · {link.creator.display_name}
                            </span>
                            <Link href={`/${locale}/admin/creators/${link.creator.id}?design=${link.creator.design_id}#d-${link.creator.design_id}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-paper px-3 text-xs font-bold hover:border-ink">
                              <Palette className="size-3.5" />{t("فتح تصميم المبدع", "Open Creator Design")}
                            </Link>
                          </div>
                        )}
                        {link?.productId !== undefined && link.productId && (
                          <div className="mt-2 flex flex-wrap items-center gap-2" data-product-link>
                            {link.current?.published && (
                              <a href={`/${locale}/product/${link.current.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-paper px-3 text-xs font-bold hover:border-ink">
                                <ExternalLink className="size-3.5" />{t("فتح صفحة المنتج", "Open product page")}
                              </a>
                            )}
                            {link.current && (
                              <Link href={`/${locale}/admin/products/${link.current.id}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-paper px-3 text-xs font-bold hover:border-ink">
                                <Pencil className="size-3.5" />{t("المنتج بالأدمن", "Product in admin")}
                              </Link>
                            )}
                            {link.files.length > 0 && (
                              <ZipDownloadButton variant="chip" ar={locale === "ar"} zipName={`${order.order_number}-${link.snap?.slug ?? it.sku ?? "design"}`}
                                label={t("تحميل التصميم", "Download design")} testId="line-design-download"
                                files={link.files.map((f) => ({ url: f.url, name: `${order.order_number}-${link.snap?.slug ?? it.sku ?? "design"}-${f.area_code}.${ext(f.path ?? f.url)}` }))} />
                            )}
                            {!link.current && <span className="inline-flex items-center gap-1 rounded-full bg-amber/15 px-2.5 py-1 text-xs font-semibold text-ink" data-product-gone><AlertTriangle className="size-3.5 text-amber" />{t("المنتج ما عاد متوفر — البيانات محفوظة من وقت الطلب", "This product is no longer available — details kept from the order")}</span>}
                            {link.current && !link.current.published && <span className="inline-flex items-center gap-1 rounded-full bg-amber/15 px-2.5 py-1 text-xs font-semibold text-ink" data-product-hidden><AlertTriangle className="size-3.5 text-amber" />{t("المنتج مخفي من المتجر هسه", "This product is hidden from the store now")}</span>}
                            {link.current && link.current.slug !== link.snap?.slug && link.snap?.slug && <span className="text-[11px] text-mute">{t("انغيّر رابطه بعد الطلب — الربط بالمعرّف فيفتح الصح", "Renamed since the order — linked by id, so it opens the right one")}</span>}
                          </div>
                        )}
                        <LineOptions options={it.options} locale={locale} className="rounded-lg bg-amber/10 p-2 text-sm" />
                        {(() => {
                          const box = Array.isArray(it.options) ? (it.options as { key?: string; value?: string; label_ar?: string; label_en?: string }[]).find((o) => o.key === "gift_box") : undefined;
                          return box ? <div className="mt-2"><GiftBoxPanel text={box.value && box.value !== "بدون كتابة" ? box.value : ""} label={(locale === "ar" ? box.label_ar : box.label_en) ?? null} locale={locale} font={amiri.style.fontFamily} /></div> : null;
                        })()}
                        {design && <Pill tone="warn">{t("تصميم خاص", "Custom design")}</Pill>}
                      </td>
                      <td className="tabular-nums">{formatIQD(it.unit_price, locale)} × {it.quantity}</td>
                      <td className="text-end font-semibold tabular-nums">{formatIQD(it.line_total, locale)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <dl className="ms-auto mt-4 max-w-xs space-y-1.5 text-sm">
              <div className="flex justify-between"><dt>{dict.cart.subtotal}</dt><dd className="tabular-nums">{formatIQD(order.subtotal, locale)}</dd></div>
              {order.discount_total > 0 && <div className="flex justify-between text-pine"><dt>{dict.cart.discount} {order.discount_code}</dt><dd>− {formatIQD(order.discount_total, locale)}</dd></div>}
              <div className="flex justify-between"><dt>{dict.cart.delivery} ({dict.checkout[order.delivery_method]})</dt><dd className="tabular-nums">{formatIQD(order.delivery_fee, locale)}</dd></div>
              <div className="flex justify-between border-t border-line pt-1.5 font-bold"><dt>{dict.cart.total}</dt><dd className="tabular-nums">{formatIQD(order.total, locale)}</dd></div>
            </dl>
          </Card>

          {designGroups.map((grp) => { const d = grp.primary as unknown as Design; return (
            <Card key={grp.key} title={`${t("التصميم الخاص", "Custom design")}${d.name ? ` «${d.name}»` : ""} — ${d.garment_type} · ${grp.rows.map((r) => `${r.size_code}×${items?.find((i) => i.custom_design_id === r.id)?.quantity ?? 0}`).join("  ")}`}>
              <div className="grid gap-4 sm:grid-cols-2">
                {previewPaths(d as unknown as DesignRow).map(({ key, path: p }) => urls[p] && (
                  <a key={p} href={urls[p]} target="_blank" rel="noopener noreferrer" className="relative block aspect-[6/7] bg-bone">
                    <Image src={urls[p]!} alt={key} fill sizes="300px" className="object-contain" unoptimized />
                  </a>
                ))}
              </div>
              <p className="mt-4 text-sm"><span className="font-semibold">{t("أماكن الطباعة", "Placements")}:</span> {d.print_locations.map((l) => dict.designer.locations[l] ?? l).join("، ")}</p>
              {optionList(d, optNames, locale).length > 0 && <p className="mt-1 text-sm"><span className="font-semibold">{t("خيارات الطباعة", "Print options")}:</span> {optionList(d, optNames, locale).join(" · ")}</p>}
              {d.notes && <p className="mt-1 rounded-lg border border-amber/50 bg-amber/10 p-2 text-sm"><span className="font-semibold">{t("ملاحظات العميل", "Customer notes")}:</span> {d.notes}</p>}
              <DesignReferenceBlock reference={d.config.reference} paths={new Map(artwork.map((a) => [a.id, a.storage_path]))} urls={urls} locationName={(l) => dict.designer.locations[l] ?? l} locale={locale} />
              <h3 className="mt-5 mb-2 font-bold">{t("تفاصيل الطباعة لكل مكان", "Print details, placement by placement")}</h3>
              {(() => {
                const row = d as unknown as DesignRow;
                const col = colorById.get((row as { color_id: string }).color_id);
                const pkg = row.options?.package;
                const boxLabel = pkg && (row.options?.box_text || /gift|box|هدية|علبة/i.test(pkg + (optNames.get(`package:${pkg}`)?.ar ?? ""))) ? (optNames.get(`package:${pkg}`)?.[locale] ?? null) : null;
                return <DesignPrintDetails d={row} urls={urls} art={artMap as never} locale={locale} locationName={(l) => dict.designer.locations[l] ?? l} garmentColor={col ? { name: locale === "ar" ? col.name_ar : col.name_en, hex: col.hex } : null} boxLabel={boxLabel} boxFont={amiri.style.fontFamily} fileName={order.order_number} />;
              })()}
              <details className="mt-4 text-xs">
                <summary className="cursor-pointer text-mute">{t("بيانات التموضع (JSON)", "Placement data (JSON)")}</summary>
                <pre className="mt-2 max-h-64 overflow-auto bg-bone p-3" dir="ltr">{JSON.stringify(d.config, null, 2)}</pre>
              </details>
            </Card>
          ); })}

          {printTotal > 0 && (
            <Card title={t("لوحة الإنتاج السريعة", "Quick production panel")}>
              <div className="space-y-4" data-production-panel>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {(items ?? []).map((it) => (
                    <li key={it.id} className="flex items-center gap-3 rounded-2xl border border-line p-2">
                      <div className="relative h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-bone"><FallbackImage srcs={[it.image_url && (it.image_url.startsWith("/") || it.image_url.startsWith("http") ? it.image_url : urls[it.image_url]), current[it.id]]} sizes="48px" className="object-cover" /></div>
                      <div className="min-w-0 text-sm">
                        <p className="truncate font-semibold">{locale === "ar" ? it.name_ar : it.name_en}</p>
                        <p className="text-xs text-mute">{[it.size_code, locale === "ar" ? it.color_name_ar : it.color_name_en].filter(Boolean).join(" · ")} · ×{it.quantity}</p>
                        <p className="text-[11px] text-mute">{links[it.id]?.files.length ? t(`${links[it.id]!.files.length} ملف أصلي`, `${links[it.id]!.files.length} original file(s)`) : it.custom_design_id ? t("تصميم الزبون", "Customer design") : t("بدون ملف طباعة", "No print file")}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2 text-xs text-mute">
                  {productFiles.length > 0 && <span className="rounded-full bg-bone px-2.5 py-1">{t(`تصاميم المنتجات الأصلية: ${productFiles.length}`, `Product originals: ${productFiles.length}`)}</span>}
                  {uploadFiles.length > 0 && <span className="rounded-full bg-bone px-2.5 py-1">{t(`ملفات رفعها الزبون: ${uploadFiles.length}`, `Customer uploads: ${uploadFiles.length}`)}</span>}
                  {placementCount > 0 && <span className="rounded-full bg-bone px-2.5 py-1">{t(`أماكن طباعة جاهزة 300 DPI: ${placementCount}`, `Print-ready placements (300 DPI): ${placementCount}`)}</span>}
                </div>
                <ZipDownloadButton variant="brand" className="w-full" ar={locale === "ar"} zipName={`${order.order_number}-print-files`} testId="order-print-zip"
                  label={t(`تحميل كل ملفات الطباعة (${printTotal})${printTotal > 1 ? " — ZIP" : ""}`, `Download all print files (${printTotal})${printTotal > 1 ? " — ZIP" : ""}`)}
                  files={[...productFiles, ...uploadFiles]} placements={placements} />
                <p className="text-xs text-mute">{t("الملفات الأصلية بأعلى دقة مثل ما انرفعت — مو الصور المصغرة ولا الموك أب.", "Original files at full resolution, as uploaded — not previews or mockups.")}</p>
              </div>
            </Card>
          )}

          <Card title={t("سجل الحالات", "Status history")}>
            <ol className="space-y-3 text-sm">
              {(history ?? []).map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-mute tabular-nums">{formatDate(h.created_at, locale, true)}</span>
                  {h.from_status && <><Pill>{dict.status[h.from_status]}</Pill>→</>}
                  <Pill tone={STATUS_TONE[h.to_status]}>{dict.status[h.to_status]}</Pill>
                  {h.note && <span className="text-mute">— {h.note}</span>}
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-6">
          <div id="wa-ready" className="scroll-mt-24">
            <Card title={t("رسالة واتساب جاهزة", "Ready WhatsApp message")}>
              <WhatsAppCompose ui={locale} order={{
                phone: order.phone, name: order.customer_name, number: order.order_number, status: order.status, method: order.delivery_method,
                total: formatIQD(order.total, order.locale ?? "ar"), paid: order.payment_status === "paid", cod: order.payment_method === "cod",
                address: [governorateName(order.governorate, order.locale ?? "ar"), order.city, order.address_line].filter(Boolean).join(" — "),
                trackUrl: `${publicEnv.siteUrl}/${order.locale ?? "ar"}/track?order=${order.order_number}`,
                daysMin: zone?.estimated_days_min ?? 2, daysMax: zone?.estimated_days_max ?? 3, lang: order.locale === "en" ? "en" : "ar",
              }} />
            </Card>
          </div>
          <Card title={t("تحديث الحالة", "Update status")}>
            {allowed.length ? (
              <AdminForm action={updateOrderStatus} className="space-y-3" resetOnSuccess>
                <input type="hidden" name="order_id" value={order.id} />
                <Select name="status" label={t("الحالة الجديدة", "New status")} options={allowed.map((s) => ({ value: s, label: dict.status[s]! }))} />
                <Textarea name="note" label={t("ملاحظة (اختياري)", "Note (optional)")} rows={2} />
                <p className="text-xs text-mute">{t("الإلغاء قبل الشحن يعيد الكميات للمخزون تلقائياً.", "Cancelling before shipping restores stock automatically.")}</p>
                <Submit>{t("تحديث", "Update")}</Submit>
              </AdminForm>
            ) : <p className="text-sm text-mute">{t("الطلب في حالة نهائية.", "This order is in a final state.")}</p>}
          </Card>

          {order.payment_method === "online" && (
            <Card title={t("الدفع الإلكتروني (Wayl)", "Online payment (Wayl)")}>
              <div className="mb-3 space-y-1 text-sm">
                <p className="flex items-center justify-between gap-2"><span>{t("الحالة", "Status")}</span><Pill tone={order.payment_status === "paid" ? "good" : "neutral"}>{order.payment_status}</Pill></p>
                {order.payment_reference && <p className="flex items-center justify-between gap-2"><span>{t("المرجع", "Reference")}</span><span dir="ltr" className="font-mono text-xs">{order.payment_reference}</span></p>}
                {order.paid_at && <p className="flex items-center justify-between gap-2"><span>{t("وقت الدفع", "Paid at")}</span><span>{formatDate(order.paid_at, locale, true)}</span></p>}
              </div>
              {order.payment_reference && (
                <AdminForm action={checkOnlinePayment}>
                  <input type="hidden" name="order_id" value={order.id} />
                  <Submit variant="outline">{t("تحقق من الدفع عند Wayl", "Check payment with Wayl")}</Submit>
                </AdminForm>
              )}
              <p className="mt-3 text-xs text-mute">{t("الاسترجاع يتم من لوحة تاجر Wayl، وبعدها غيّر حالة الدفع إلى refunded.", "Refunds are made from the Wayl merchant dashboard; then set the payment status to refunded.")}</p>
            </Card>
          )}

          <Card title={t("وصل البرق", "Al-Barq receipt")} actions={<a href={`/api/admin/barq?ids=${order.id}`} className="text-xs font-semibold underline">Excel</a>}>
            <BarqCard {...barqInfo(order, (items ?? []) as OrderItem[])} locale={locale} />
          </Card>

          <Card title={t("العميل والتوصيل", "Customer & delivery")}>
            <div className="mb-4 space-y-1 text-sm">
              <p className="font-semibold">{order.customer_name}</p>
              <p dir="ltr" className="text-start">{formatIraqiPhone(order.phone)}</p>
              {order.email && <p>{order.email}</p>}
              <p>{governorateName(order.governorate, locale)}</p>
              {order.user_id ? <Link href={`/${locale}/admin/customers/${order.user_id}`} className="text-xs underline">{t("ملف العميل", "Customer profile")}</Link> : <Pill>{t("زائر", "Guest")}</Pill>}
            </div>
            <AdminForm action={updateOrderDetails} className="space-y-3">
              <input type="hidden" name="order_id" value={order.id} />
              <Input name="city" label={t("المدينة", "City")} defaultValue={order.city} />
              <Textarea name="address_line" label={t("العنوان", "Address")} defaultValue={order.address_line} rows={2} />
              <Input name="delivery_notes" label={t("ملاحظات التوصيل", "Delivery notes")} defaultValue={order.delivery_notes ?? ""} />
              <Select name="payment_status" label={t("حالة الدفع", "Payment status")} defaultValue={order.payment_status} options={["unpaid", "pending", "paid", "refunded", "failed"].map((v) => ({ value: v, label: v }))} />
              <Submit variant="outline">{t("حفظ", "Save")}</Submit>
            </AdminForm>
          </Card>

          <Card title={t("إشعارات الواتساب", "WhatsApp updates")}>
            <AdminForm action={setOrderWhatsAppOptIn} className="flex flex-wrap items-center justify-between gap-2">
              <input type="hidden" name="order_id" value={order.id} />
              <input type="hidden" name="whatsapp_opt_in" value={optIn ? "" : "1"} />
              <span className="text-sm">{optIn ? t("الزبون موافق على رسائل الواتساب ✅", "Customer opted in ✅") : t("الزبون ما وافق على رسائل الواتساب", "Customer has not opted in")}</span>
              <button className="btn btn-outline btn-sm">{optIn ? t("إلغاء الموافقة", "Remove opt-in") : t("وافق بالتلفون", "Agreed by phone")}</button>
            </AdminForm>
            {optIn && (
              <AdminForm action={sendOrderWhatsApp} className="mt-3">
                <input type="hidden" name="order_id" value={order.id} />
                <Submit variant="outline"><MessageCircle className="size-4" /> {t("أرسل رسالة الحالة الحالية", "Send the current status message")}</Submit>
              </AdminForm>
            )}
            {!!waLog?.length && (
              <ul className="mt-4 space-y-2 text-xs">
                {waLog.map((n) => (
                  <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 border-s-2 border-pine ps-3">
                    <span>{n.event.replace("order.", "")} · {formatDate(n.created_at, locale, true)}{n.error && <span className="block text-danger" dir="ltr">{n.error}</span>}</span>
                    <Pill tone={n.status === "failed" ? "bad" : n.status === "pending" ? "warn" : n.status === "skipped" ? "neutral" : "good"}>{n.status === "sent" ? (n.provider_status === "read" ? t("مقروءة", "Read") : n.provider_status === "delivered" ? t("وصلت", "Delivered") : t("انرسلت", "Sent")) : n.status === "pending" ? t("بالانتظار", "Pending") : n.status === "failed" ? t("فشل", "Failed") : t("ما انرسلت", "Not sent")}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t("ملاحظات داخلية", "Internal notes")}>
            <p className="-mt-1 mb-3 flex items-center gap-1.5 text-xs text-mute"><Lock className="size-3.5" />{t("للفريق فقط — ما تظهر للزبون أبداً", "Team only — never shown to the customer")}</p>
            <AdminForm action={addOrderNote} className="space-y-2" resetOnSuccess>
              <input type="hidden" name="order_id" value={order.id} />
              <Textarea name="body" label={t("ملاحظة جديدة", "New note")} rows={2} required />
              <Submit variant="outline">{t("إضافة", "Add")}</Submit>
            </AdminForm>
            <ul className="mt-4 space-y-3 text-sm">
              {(notes ?? []).map((n) => (
                <li key={n.id} className="border-s-2 border-amber ps-3">
                  <p className="whitespace-pre-line">{n.body}</p>
                  <p className="text-xs text-mute">{authorName.get(n.author_id) ?? "—"} · {formatDate(n.created_at, locale, true)}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
