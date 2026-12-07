import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import {
  ChevronLeft, HeartHandshake, ImagePlus, Layers, Lightbulb, Lock, QrCode, Redo2, Repeat2, Send, Shapes, Share2, ShoppingBag, Sparkles, Type, Undo2, type LucideProps,
} from "lucide-react-native";
import { resolveOptions, type OptionLite } from "@site/design-pricing";
import { rpc, rpcPublic } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useI18n } from "@/lib/i18n";
import { formatIQD } from "@/lib/format";
import { radius, useTheme } from "@/lib/theme";
import { useCart } from "@/lib/cart";
import { pickImage } from "@/lib/creators";
import { uploadFile, uploadError } from "@/lib/uploads";
import { useStudio, type StudioStore } from "@/lib/studio/store";
import { codeSvg, makeImage, makeShape, makeText, templateItems, TEMPLATES } from "@/lib/studio/build";
import {
  autoInk, focusOf, fromFabric, podArea, toFabric, toPayload, viewOf, type GarmentType, type Obj, type PrintLocation, type StudioData, type StudioView,
} from "@/lib/studio/model";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { IconButton } from "@/components/ui/icon-button";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";
import { CartButton } from "@/components/cart-button";
import { TAB_BAR_SPACE } from "@/components/tab-bar";
import { Artboard } from "@/components/studio/artboard";
import { ExportStage, type ExportHandle } from "@/components/studio/export-stage";
import { Inspector } from "@/components/studio/inspector";
import { OrderSheet, usePrice } from "@/components/studio/order-sheet";
import { Steps } from "@/components/ui/steps";
import { CodeSheet, IdeasSheet, LayersSheet, ShapesSheet, TextSheet } from "@/components/studio/tool-sheets";
import { emptyReference, PublishSheet, ReferenceCard, ShareBanner, ShareSheet, type PublishForm, type ReferenceState } from "@/components/studio/extras";
import type { PieceState } from "@/lib/studio/store";
import { GroupBar, GroupHeader, GroupJoinSheet, type GroupCtx, type GroupJoinValue } from "@/components/group/studio-parts";
import { NAME_PRESET } from "@site/group-template";

type Sheet = null | "text" | "shapes" | "ideas" | "code" | "layers" | "order";
type Saved = { ok: true; batch_id: string; lines: { design_id: string; size: string; quantity: number }[]; unit_price: number; options_price: number; print_locations: string[] } | { ok: false; error: string };
type SharedPiece = { objects: Record<string, unknown>[]; colorId: string; sizes: Record<string, number> };
type ShareView = { ok: true; garment_type: GarmentType; pieces: SharedPiece[]; partner_done_at: string | null; from_name: string | null } | { ok: false; error: string };
interface Community { id: string; title: string; designer_name: string; garment_type: GarmentType; color_id: string | null; objects: Record<string, unknown>[] }

function ToolButton({ icon: I, label, onPress, testID, busy }: { icon: ComponentType<LucideProps>; label: string; onPress: () => void; testID?: string; busy?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressy testID={testID} disabled={busy} onPress={() => { void Haptics.selectionAsync().catch(() => undefined); onPress(); }} accessibilityLabel={label} style={{ alignItems: "center", gap: 6, minWidth: 64, opacity: busy ? 0.5 : 1 }}>
      <View style={{ width: 52, height: 52, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
        <I size={22} color={c.ink} />
      </View>
      <T v="caption">{label}</T>
    </Pressy>
  );
}

/**
 * TPAC Studio (thetpac.com/design) as a native screen: pick the piece and colour, place images, words, shapes,
 * ideas and codes with your fingers on every placement, then order — the same design record, price and
 * previews the website makes, straight into the bag.
 */
export function StudioScreen({ store = useStudio, group = null }: { store?: StudioStore; group?: GroupCtx | null }) {
  const params = useLocalSearchParams<{ garment?: string; color?: string; community?: string; couple?: string; share?: string; as?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { t, isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const st = store();
  const addToCart = useCart((s) => s.add);
  const exporter = useRef<ExportHandle>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [view, setView] = useState<StudioView>("front");
  const [busy, setBusy] = useState<null | "upload" | "code" | "save">(null);
  const [editTick, setEditTick] = useState(0);
  const [reference, setReference] = useState<ReferenceState>(emptyReference);
  const [publish, setPublish] = useState<null | { front?: string; back?: string }>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinValue, setJoinValue] = useState<GroupJoinValue>({ name: "", size: "", qty: 1, note: "" });
  const [joined, setJoined] = useState<string | null>(null);

  const q = useQuery({ queryKey: ["designer"], staleTime: 10 * 60_000, queryFn: () => rpcPublic<StudioData>("app.designer") });
  const d = q.data;
  const cq = useQuery({ queryKey: ["designer-community", params.community], enabled: !!params.community, queryFn: () => rpcPublic<Community | null>("app.designer.community", params.community) });
  const community = params.community ? cq.data ?? null : null;
  const locked = !!community;

  const garment = d?.garments.find((g) => g.code === st.garment) ?? d?.garments[0];
  const tpl = garment ? d?.templates[garment.code] ?? null : null;
  const piece = st.pieces[st.piece];
  // colours with a photo for this garment (like the website: a colour without its photo would look wrong)
  const colors = useMemo(() => {
    if (!d || !garment) return [];
    const list = d.colors.filter((x) => garment.color_ids.includes(x.id));
    const front = tpl?.views.front;
    const shot = front ? Object.keys(front.color_mockups) : [];
    const withPhoto = shot.length ? list.filter((x) => shot.includes(x.id)) : list;
    return withPhoto.length ? withPhoto : list;
  }, [d, garment, tpl]);
  const color = colors.find((x) => x.id === piece.colorId) ?? colors[0];
  const hex = color?.hex ?? "#FFFFFF";
  const allowed = (garment?.print_locations ?? []) as PrintLocation[];
  const location = allowed.includes(st.location) ? st.location : allowed[0] ?? "front";
  const area = useCallback((l: PrintLocation) => podArea(tpl, (garment?.code ?? "tshirt") as GarmentType, l), [tpl, garment]);
  const optionLite = useMemo<OptionLite[]>(() => (d?.options ?? []).map((o) => ({ id: o.id, group_code: o.group_code, code: o.code, price: o.price, is_default: o.is_default })), [d]);
  const choice = useMemo(() => resolveOptions(optionLite, st.choice).choice, [optionLite, st.choice]);
  // placements picked for a "make it like this photo" request count like designed ones (same price per placement)
  const refOn = reference.items.length > 0;
  const refLocs = useMemo<PrintLocation[]>(() => {
    if (!refOn) return [];
    const ok = reference.locations.filter((l) => allowed.includes(l));
    return ok.length ? ok : allowed.includes("front") ? ["front"] : allowed.slice(0, 1);
  }, [refOn, reference.locations, allowed]);
  const used = useMemo(() => [...new Set([...piece.objs.filter((o) => !o.hidden).map((o) => o.location), ...refLocs])], [piece.objs, refLocs]);
  const qty = Object.values(piece.sizes).reduce((a, b) => a + b, 0);
  const price = usePrice(garment, d?.locations ?? [], used, d?.options ?? [], choice, d?.tiers ?? [], qty);
  const locName = (l: string) => { const x = d?.locations.find((y) => y.code === l); return x ? (isAr ? x.name_ar : x.name_en) : t.designer.locations[l] ?? l; };

  // ---- first open: garment / colour from the link, sizes default to L
  useEffect(() => {
    if (!d?.garments.length) return;
    const g = (group ? d.garments.find((x) => x.code === group.garment) : undefined) ?? d.garments.find((x) => x.code === params.garment) ?? (st.garment ? d.garments.find((x) => x.code === st.garment) : undefined) ?? d.garments[0]!;
    if (st.garment !== g.code) st.setGarment(g.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, params.garment]);
  useEffect(() => {
    if (!garment || !colors.length) return;
    const wanted = group ? colors.find((x) => x.id === group.colorId) : colors.find((x) => x.code === params.color);
    if (wanted && wanted.id !== piece.colorId) st.setColor(wanted.id);
    else if (!colors.some((x) => x.id === piece.colorId)) st.setColor(colors[0]!.id);
    if (!Object.keys(piece.sizes).length || Object.keys(piece.sizes).some((s) => !garment.sizes.includes(s))) st.setSizes({ [garment.sizes.includes("L") ? "L" : garment.sizes[0]!]: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [garment?.code, colors, params.color]);
  useEffect(() => { if (params.couple === "1" && !st.couple && !group) st.setCouple(true); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [params.couple]);
  // ---- a group order: the organiser asked for everyone's name on one placement — it is already there, the member types it
  const groupReady = useRef(false);
  useEffect(() => {
    if (!group || !d || !garment || garment.code !== group.garment || groupReady.current) return;
    groupReady.current = true;
    const m = group.template.member;
    void (async () => {
      if (m.kind === "name" && allowed.includes(m.placement)) {
        const o = await makeText({ preset: NAME_PRESET[m.font][isAr ? 0 : 1], text: tr("اسمك", "YOUR NAME"), loc: m.placement, area: area(m.placement), garmentHex: hex, isAr, fill: m.color, dy: m.placement === "back" ? -0.28 : 0 });
        st.add({ ...o, groupName: true, label: tr("اسمك", "Your name") } as Obj);
        st.select(null);
        st.setLocation(m.placement);
      } else if (m.kind === "design" && allowed.includes(m.placement)) st.setLocation(m.placement);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, d, garment?.code]);
  // ---- a community design: loaded as it is, nothing can be changed
  useEffect(() => {
    if (!community || !d) return;
    st.setCouple(false);
    st.setGarment(community.garment_type);
    st.replaceAll(fromFabric(community.objects, SITE_URL));
    if (community.color_id) st.setColor(community.color_id);
    setView("front");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [community?.id, d]);

  // ---- a couple design shared by link: the owner (?share=…) or the partner (?share=…&as=partner)
  const share = st.share;
  const fromShared = (p: SharedPiece | undefined, g: GarmentType): PieceState => {
    const gm = d?.garments.find((x) => x.code === g);
    const sizes = Object.fromEntries(Object.entries(p?.sizes ?? {}).filter(([k, n]) => (gm?.sizes ?? []).includes(k) && n > 0));
    return { objs: fromFabric(p?.objects ?? [], SITE_URL), colorId: p?.colorId ?? "", sizes };
  };
  const shareLoaded = useRef<string | null>(null);
  useEffect(() => {
    const token = params.share;
    if (!token || !d || shareLoaded.current === token) return;
    shareLoaded.current = token;
    void (async () => {
      const r = await rpcPublic<ShareView>("share.getDesignShare", token).catch((): ShareView => ({ ok: false, error: "network" }));
      if (!r.ok || r.pieces.length !== 2) {
        toast.error(r.ok || r.error === "not_found" ? tr("الرابط منتهي أو غير صحيح — تكدر تبدي تصميم جديد", "This link has expired or is wrong — you can start a new design") : t.common.somethingWrong);
        return;
      }
      const role = params.as === "partner" ? "partner" : "owner";
      st.setGarment(r.garment_type);
      st.setCouple(true);
      st.setPieceData(0, fromShared(r.pieces[0], r.garment_type));
      st.setPieceData(1, fromShared(r.pieces[1], r.garment_type));
      st.setPiece(role === "partner" ? 1 : 0);
      st.setShare({ token, role, from: r.from_name, partnerDone: r.partner_done_at });
      setSent(false);
      toast.info(role === "partner" ? tr("صمّم القطعة 2 — وبعدها اضغط «إرسال لشريكك»", "Design piece 2 — then press “Send to your partner”") : tr("هذا تصميمكم المشترك", "This is your shared design"));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.share, params.as, d]);
  // the owner waits for the partner's piece (checked every few seconds while the studio is open)
  useEffect(() => {
    if (!share || share.role !== "owner" || !d) return;
    const id = setInterval(() => {
      void rpcPublic<ShareView>("share.getDesignShare", share.token).then((r) => {
        const cur = store.getState().share;
        if (!r.ok || !r.partner_done_at || !cur || r.partner_done_at === cur.partnerDone) return;
        st.setPieceData(1, fromShared(r.pieces[1], r.garment_type));
        st.setShare({ ...cur, partnerDone: r.partner_done_at });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        toast.success(tr("وصل تصميم شريكك للقطعة 2 💞", "Your partner's piece 2 has arrived 💞"), { label: tr("شوفه", "See it"), onPress: () => st.setPiece(1) });
      }).catch(() => undefined);
    }, 6000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share?.token, share?.role, d]);

  // the view follows the placement being edited
  useEffect(() => { setView(viewOf(tpl, location)); }, [tpl, location]);
  const focus = view === viewOf(tpl, location) ? focusOf(tpl, (garment?.code ?? "tshirt") as GarmentType, location) : undefined;
  const views = useMemo<StudioView[]>(() => {
    const vs = new Set<StudioView>(["front", "back"]);
    for (const l of allowed) vs.add(viewOf(tpl, l));
    return [...vs];
  }, [allowed, tpl]);
  const selected = piece.objs.find((o) => o.id === st.selected) ?? null;

  // ---------------------------------------------------------------- adding things
  const place = (o: Obj) => { st.add(o); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined); };
  const onImage = async () => {
    const p = await pickImage();
    if (!p || !garment) return;
    setBusy("upload");
    try {
      const up = await uploadFile({ uri: p.uri, type: p.type }, "design");
      place(makeImage({ id: up.id, uri: p.uri, width: p.width || up.width || 600, height: p.height || up.height || 600, px: up.width ?? p.width, label: tr("صورتك", "Your image") }, location, area(location)));
    } catch (e) {
      toast.error(uploadError(e, isAr));
    }
    setBusy(null);
  };
  const onText = async (text: string, preset: string) => {
    setSheet(null);
    place(await makeText({ preset, text, loc: location, area: area(location), garmentHex: hex, isAr }));
  };
  const onShape = (id: string) => {
    setSheet(null);
    const o = makeShape(id, location, area(location), hex);
    if (o) place(o);
  };
  const onIdea = async (id: string) => {
    const tp = TEMPLATES.find((x) => x.id === id);
    if (!tp || !garment) return;
    setSheet(null);
    const ctx = { allowed, area, garmentHex: hex, isAr };
    if (tp.pair) {
      // a design for two: piece 1 gets `items`, piece 2 gets `pair`
      st.setCouple(true);
      st.addMany(await templateItems(tp.items, ctx), 0);
      st.addMany(await templateItems(tp.pair, ctx), 1);
      st.setPiece(0);
      toast.success(tr("انضاف التصميم على القطعتين — بدّل بينهن من فوق وعدّل الكلام", "Added to both pieces — switch between them above and edit the words"));
      return;
    }
    const items = await templateItems(tp.items, ctx);
    if (!items.length) return;
    st.addMany(items);
    st.setLocation(items[items.length - 1]!.location);
    toast.success(tr("تمت إضافة الفكرة — عدّل النصوص كما تريد", "Idea added — edit the words as you like"));
  };
  const onCode = async (kind: "qr" | "barcode", value: string) => {
    if (!value.trim()) return;
    setBusy("code");
    try {
      const ink = autoInk(hex);
      const svg = await codeSvg(kind, value.trim(), ink);
      const body = new TextEncoder().encode(svg.svg).buffer as ArrayBuffer;
      const up = await uploadFile({ uri: "", type: "image/svg+xml", name: `${kind}.svg`, body }, "design");
      setSheet(null);
      place(makeImage({ id: up.id, uri: "", svg: svg.svg, width: svg.width, height: svg.height, px: 100000, label: kind === "qr" ? tr("رمز QR", "QR code") : tr("باركود", "Barcode") }, location, area(location)));
    } catch (e) {
      toast.error((e as Error)?.message === "barcode" || kind === "barcode" ? tr("هذا النص ما ينفع كباركود — جرّب أحرف إنجليزية وأرقام", "This text can't be a barcode — try English letters and digits") : uploadError(e, isAr));
    }
    setBusy(null);
  };

  // ---------------------------------------------------------------- order
  const errorText: Record<string, string> = {
    rate_limited: tr("محاولات كثيرة — جرّب بعد شوي", "Too many tries — try again shortly"),
    option_unavailable: tr("أحد الخيارات لم يعد متاحاً — حدّث الصفحة", "One of the options is no longer available"),
    size_unavailable: tr("أحد المقاسات غير متاح", "One of the sizes is unavailable"),
    location_unavailable: tr("أحد أماكن الطباعة غير متاح لهذه القطعة", "A print placement is unavailable for this garment"),
    garment_unavailable: tr("هذه القطعة غير متاحة حالياً", "This garment is not available right now"),
    color_unavailable: tr("هذا اللون غير متاح لهذه القطعة", "This colour is not available for this garment"),
    artwork_missing: tr("لم تكتمل رفع إحدى الصور — احذفها وارفعها مرة ثانية", "One image didn't finish uploading — remove it and upload it again"),
    invalid_preview: tr("تعذّر تجهيز المعاينة — حاول مرة ثانية", "Couldn't prepare the preview — try again"),
    validation: tr("في عنصر بالتصميم غير صالح — جرّب حذف آخر عنصر أضفته", "Something in the design isn't valid — try removing the last element you added"),
    storage_failed: tr("تعذّر حفظ صور المعاينة — حاول بعد قليل", "Couldn't store the preview images — try again shortly"),
    uploads_disabled: tr("رفع التصاميم الخاصة متوقف حالياً", "Uploading your own designs is paused right now"),
    save_failed: tr("تعذّر حفظ التصميم — حاول بعد قليل", "Couldn't save the design — try again shortly"),
  };
  const openOrder = () => {
    if (!refOn && !piece.objs.some((o) => !o.hidden)) return toast.error(t.designer.emptyDesign);
    if (st.couple) {
      const other = st.pieces[st.piece === 0 ? 1 : 0];
      if (!refOn && !other.objs.some((o) => !o.hidden)) { toast.error(tr(`صمّم القطعة ${st.piece === 0 ? 2 : 1} كمان`, `Design piece ${st.piece === 0 ? 2 : 1} too`)); return st.setPiece(st.piece === 0 ? 1 : 0); }
    }
    st.select(null);
    setSheet("order");
  };
  const addAll = async () => {
    if (!garment || !d || !exporter.current) return;
    const order = st.couple ? ([0, 1] as const) : ([st.piece] as const);
    if (order.some((i) => !Object.values(st.pieces[i].sizes).some((n) => n > 0))) return toast.error(tr("اختار مقاس لكل قطعة", "Pick a size for each piece"));
    setBusy("save");
    try {
      for (const i of order) {
        const pc = store.getState().pieces[i];
        const col = d.colors.find((x) => x.id === pc.colorId) ?? color;
        const sideViews = (["right", "left", "hood"] as const).filter((side) => {
          const loc = side === "right" ? "sleeve" : side === "hood" ? "hood" : "sleeve_left";
          return viewOf(tpl, loc) === side && pc.objs.some((o) => !o.hidden && o.location === loc);
        });
        const shots = await exporter.current.capture({ garment: garment.code, colorHex: col?.hex ?? hex, colorId: col?.id ?? "", template: tpl, objs: pc.objs.filter((o) => !o.hidden) }, ["front", "back", ...sideViews], true);
        const label = order.length > 1 ? tr(` (${i + 1}/2)`, ` (${i + 1}/2)`) : "";
        const designName = st.name.trim() || (order.length > 1 ? tr("تصميم للمرتبطين", "Couple design") : "");
        const res = await rpc<Saved>("design.saveDesign", {
          garment_type: garment.code, color_id: pc.colorId, sizes: pc.sizes,
          name: designName ? `${designName}${label}`.slice(0, 80) : undefined,
          options: choice, notes: st.notes.trim() || undefined,
          box_text: st.boxText.trim() && choice.package && d.options.some((o) => o.group_code === "package" && o.code === choice.package && o.price > 0) ? st.boxText.trim() : undefined,
          community_design_id: community?.id,
          reference: refOn ? { artwork_ids: reference.items.map((x) => x.id), note: reference.note.trim() || undefined, locations: refLocs } : undefined,
          preview_front: shots.shots.front, preview_back: shots.shots.back,
          preview_sides: sideViews.length ? Object.fromEntries(sideViews.map((v) => [v, shots.shots[v]])) : undefined,
          objects: toPayload(pc.objs),
        }).catch((): Saved => ({ ok: false, error: "network" }));
        if (!res.ok) {
          setBusy(null);
          return toast.error((order.length > 1 ? tr(`القطعة ${i + 1}: `, `Piece ${i + 1}: `) : "") + (errorText[res.error] ?? tr("تعذّر رفع التصميم — تأكد من الإنترنت وحاول مرة ثانية", "Couldn't upload the design — check your connection and try again")));
        }
        const extras = price.picked.filter((o) => o.group_code !== "package" || o.price > 0).map((o) => (isAr ? o.name_ar : o.name_en)).join(" · ");
        for (const l of res.lines) {
          addToCart({
            custom_design_id: l.design_id, quantity: l.quantity,
            snapshot: {
              name_ar: `${garment.name_ar} — ${st.name.trim() || (order.length > 1 ? "للمرتبطين" : "تصميم خاص")}${order.length > 1 ? ` (${i + 1}/2)` : ""}`,
              name_en: `Custom ${garment.name_en}${st.name.trim() ? ` — ${st.name.trim()}` : order.length > 1 ? " — couple" : ""}${order.length > 1 ? ` (${i + 1}/2)` : ""}`,
              image: shots.thumb ?? null, size: l.size, color_hex: col?.hex, color_name_ar: col?.name_ar, color_name_en: col?.name_en,
              unit_price: price.unitAfter, print_locations: res.print_locations, extras,
            },
          });
        }
      }
      setBusy(null);
      setSheet(null);
      setReference(emptyReference());
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      toast.success(t.designer.added, { label: tr("السلة", "Bag"), onPress: () => router.push("/cart") });
    } catch (e) {
      console.warn("design save", e);
      setBusy(null);
      toast.error(tr("تعذّر تجهيز المعاينة — حاول مرة ثانية", "Couldn't prepare the preview — try again"));
    }
  };

  // ---------------------------------------------------------------- couples link + community
  const piecesNow = (): SharedPiece[] => ([0, 1] as const).map((i) => {
    const p = store.getState().pieces[i];
    return { objects: toFabric(p.objs), colorId: p.colorId || color?.id || "", sizes: Object.keys(p.sizes).length ? p.sizes : { L: 1 } };
  });
  const shareHref = share ? `${SITE_URL}/${locale}/design?share=${share.token}&as=partner` : "";
  const invitePartner = async () => {
    if (share?.role === "owner") return setShareOpen(true);
    if (!garment) return;
    setBusy("save");
    const r = await rpc<{ ok: true; token: string } | { ok: false; error: string }>("share.createDesignShare", { garment_type: garment.code, pieces: piecesNow() })
      .catch(() => ({ ok: false as const, error: "network" }));
    setBusy(null);
    if (!r.ok) return toast.error(r.error === "too_large" ? tr("التصميم كبير — احذف صورة وحاول مرة ثانية", "The design is too large — remove an image and try again") : errorText[r.error] ?? t.common.somethingWrong);
    st.setShare({ token: r.token, role: "owner", from: null, partnerDone: null });
    setShareOpen(true);
  };
  const sendToOwner = async () => {
    if (!share) return;
    const p1 = piecesNow()[1]!;
    if (!store.getState().pieces[1].objs.some((o) => !o.hidden)) {
      if (st.piece !== 1) st.setPiece(1);
      return toast.error(tr("صمّم القطعة 2 قبل الإرسال", "Design piece 2 before sending"));
    }
    setBusy("save");
    const r = await rpc<{ ok: true } | { ok: false; error: string }>("share.savePartnerPiece", share.token, p1).catch(() => ({ ok: false as const, error: "network" }));
    setBusy(null);
    if (!r.ok) return toast.error(r.error === "not_found" ? tr("الرابط منتهي", "This link has expired") : r.error === "too_large" ? tr("التصميم كبير — احذف صورة وحاول مرة ثانية", "The design is too large — remove an image and try again") : t.common.somethingWrong);
    setSent(true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    toast.success(tr("وصل تصميمك لشريكك 💞", "Your design is on its way to your partner 💞"));
  };
  const leaveShare = () => { st.setShare(null); st.setCouple(false); st.setPiece(0); setSent(false); };
  const openPublish = async () => {
    if (!garment || !exporter.current) return;
    if (!piece.objs.some((o) => !o.hidden)) return toast.error(t.designer.emptyDesign);
    st.select(null);
    setPublish({});
    try {
      const shots = await exporter.current.capture({ garment: garment.code, colorHex: hex, colorId: color?.id ?? "", template: tpl, objs: piece.objs.filter((o) => !o.hidden) }, ["front", "back"]);
      setPublish({ front: shots.shots.front, back: shots.shots.back });
    } catch {
      setPublish(null);
      toast.error(errorText.invalid_preview!);
    }
  };
  const sendPublish = async (f: PublishForm): Promise<boolean> => {
    if (!publish?.front || !publish.back || !garment) return false;
    const r = await rpc<{ ok: true } | { ok: false; error: string }>("community.publishCommunityDesign", {
      garment_type: garment.code, color_id: color?.id, fabric: toFabric(piece.objs.filter((o) => !o.hidden)),
      preview_front: publish.front, preview_back: publish.back,
      title: f.title.trim(), designer_name: f.name.trim(), designer_phone: f.phone.trim() || undefined,
    }).catch(() => null);
    if (r?.ok) return true;
    toast.error(r?.error === "rate_limited" ? errorText.rate_limited! : r?.error === "artwork" ? tr("وحدة من الصور ما تنفع للنشر — ارفعها مرة ثانية", "One of the images can't be published — upload it again") : r?.error === "validation" && f.phone.trim() ? tr("تأكد من رقم الهاتف", "Check the phone number") : t.common.somethingWrong);
    return false;
  };
  const partner = share?.role === "partner";
  const joinGroup = async () => {
    if (!group || !garment || !exporter.current) return;
    const v = joinValue;
    if (v.name.trim().length < 2 || !v.size) return;
    const objs = piece.objs.filter((o) => !o.hidden);
    const printed = (objs.find((o) => o.groupName)?.text ?? "").trim();
    const kind = group.template.member.kind;
    if (kind === "name" && (!printed || printed === tr("اسمك", "YOUR NAME"))) {
      setJoinOpen(false);
      const o = objs.find((x) => x.groupName);
      if (o) { st.setLocation(o.location); st.select(o.id); setEditTick((n) => n + 1); }
      return toast.error(tr("اكتب اسمك على القطعة — اضغط مرتين على «اسمك» وغيّره", "Write your name on the piece — double-tap “YOUR NAME” and change it"));
    }
    if (kind === "design" && !objs.some((o) => o.location === group.template.member.placement)) {
      setJoinOpen(false);
      st.setLocation(group.template.member.placement);
      return toast.error(tr("أضف تصميمك على المكان المحدد", "Add your design on the marked placement"));
    }
    setBusy("save");
    try {
      const shots = await exporter.current.capture({ garment: garment.code, colorHex: hex, colorId: color?.id ?? "", template: tpl, objs, fixed: group.fixedUrls }, ["front", "back"]);
      const r = await rpc<{ ok: true; id: string } | { ok: false; error: string }>("group.joinGroupOrder", group.code, {
        name: v.name.trim(), size_code: v.size, quantity: v.qty, note: v.note.trim() || undefined,
        print_name: printed && kind === "name" ? printed.slice(0, 30) : undefined,
        design: objs.length ? { fabric: toFabric(objs), preview_front: shots.shots.front, preview_back: shots.shots.back } : undefined,
      }).catch(() => ({ ok: false as const, error: "network" }));
      if (!r.ok) {
        toast.error(r.error === "closed" ? tr("التسجيل انغلق", "This list is closed") : r.error === "full" ? tr("القائمة امتلت", "The list is full") : r.error === "artwork" ? tr("ارفع صورتك مرة ثانية", "Upload your image again") : errorText[r.error] ?? t.common.somethingWrong);
      } else {
        setJoined(v.name.trim());
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
    } catch {
      toast.error(errorText.invalid_preview!);
    }
    setBusy(null);
  };

  // ---------------------------------------------------------------- render
  const boardW = Math.min(width - 32, 520);
  if (q.isLoading || (params.community && cq.isLoading)) {
    return <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 16, paddingHorizontal: 16, gap: 14 }}><Skeleton h={34} w="55%" /><Skeleton h={40} r={radius.pill} /><Skeleton h={boardW * 7 / 6} r={radius.xl} /></View>;
  }
  if (q.isError || !d) return <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}><ErrorState onRetry={() => void q.refetch()} /></View>;
  if (!d.open || !d.garments.length || !garment) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
        <Empty icon={Sparkles} title={tr("الطباعة بتصميمك متوقفة حالياً", "Printing your own design is paused for now")} body={tr("تصفّح تصاميمنا الجاهزة، أو تواصل معنا لطلب خاص.", "Browse our ready designs, or contact us for a special request.")} action={tr("تسوّق التصاميم", "Shop the designs")} onAction={() => router.push("/shop")} />
      </View>
    );
  }
  const names = Object.fromEntries(allowed.map((l) => [l, locName(l)]));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView testID="studio" contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: (group ? insets.bottom : TAB_BAR_SPACE) + 96 }} keyboardShouldPersistTaps="handled" scrollEnabled={!selected}>
        {/* header */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16 }}>
          {group ? <IconButton testID="back" icon={ChevronLeft} flip={isAr} label={t.common.back} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} /> : null}
          <View style={{ flex: 1 }}>
            <T v="caption" color="mute" style={{ writingDirection: "ltr", textAlign: isAr ? "right" : "left" }}>TPAC STUDIO</T>
            <T v="title">{locked ? community!.title : t.designer.title}</T>
          </View>
          {!locked ? (
            <>
              <View style={{ opacity: st.past.length ? 1 : 0.35 }}><IconButton testID="undo" icon={Undo2} label={tr("تراجع", "Undo")} onPress={st.past.length ? st.undo : undefined} /></View>
              <View style={{ opacity: st.future.length ? 1 : 0.35 }}><IconButton testID="redo" icon={Redo2} label={tr("إعادة", "Redo")} onPress={st.future.length ? st.redo : undefined} /></View>
              <IconButton testID="layers" icon={Layers} label={tr("العناصر", "Elements")} onPress={() => setSheet("layers")} />
            </>
          ) : null}
          {group ? null : <CartButton />}
        </View>
        {group ? <GroupHeader group={group} /> : null}
        {!locked && !group ? (
          // where they are: garment & colour → design → size & order (the order sheet)
          <Steps
            testID="studio-steps"
            current={sheet === "order" ? 2 : piece.objs.some((o) => !o.hidden) || refOn ? 1 : 0}
            labels={[tr("القطعة واللون", "Garment"), tr("التصميم", "Design"), tr("المقاس والطلب", "Size & order")]}
          />
        ) : null}

        {locked ? (
          <Animated.View entering={FadeInDown} style={{ margin: 16, marginBottom: 0, padding: 14, borderRadius: radius.lg, backgroundColor: c.pineSoft, flexDirection: "row", gap: 10, alignItems: "center" }}>
            <Lock size={18} color={c.pine} />
            <T v="small" style={{ flex: 1 }}>{tr(`تصميم ${community!.designer_name} — يوصلك مثل ما صمّمه بالضبط، وهو ياخذ مكافأة على هالبيعة 💚`, `By ${community!.designer_name} — arrives exactly as designed, and they're rewarded for this sale 💚`)}</T>
          </Animated.View>
        ) : null}

        {share && st.couple && !locked ? <ShareBanner role={share.role} from={share.from} partnerDone={!!share.partnerDone} sent={sent} onOpen={() => setShareOpen(true)} /> : null}

        {/* couples: two pieces designed together */}
        {st.couple && !locked ? (
          <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, marginTop: 12 }}>
            {([0, 1] as const).map((i) => (
              <Pressy key={i} testID={`piece-${i}`} onPress={() => st.setPiece(i)} style={{ flex: 1, height: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: st.piece === i ? c.ink : c.bone, flexDirection: "row", gap: 6 }}>
                <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: d.colors.find((x) => x.id === st.pieces[i].colorId)?.hex ?? hex, borderWidth: 1, borderColor: c.stone }} />
                <T v="label" style={{ color: st.piece === i ? c.bg : c.ink }}>{tr(`القطعة ${i + 1}`, `Piece ${i + 1}`)}</T>
              </Pressy>
            ))}
            {!partner ? (
              <Pressy testID="share-partner" accessibilityLabel={tr("خلّي شريكك يصمّم القطعة 2", "Let your partner design piece 2")} onPress={() => void invitePartner()} disabled={busy === "save"}
                style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.pineSoft }}><Share2 size={19} color={c.pine} /></Pressy>
            ) : null}
            <Pressy accessibilityLabel={tr("قطعة وحدة", "Single piece")} onPress={share ? leaveShare : () => { st.setCouple(false); st.setPiece(0); }} style={{ paddingHorizontal: 12, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line, justifyContent: "center" }}><T v="caption">{share ? tr("إنهاء", "Leave") : tr("وحدة", "Single")}</T></Pressy>
          </View>
        ) : null}

        {/* garment + colour */}
        {!locked && !group ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 14 }}>
              {d.garments.map((g) => {
                const on = g.code === garment.code;
                return (
                  <Pressy key={g.code} testID={`garment-${g.code}`} onPress={() => { st.setGarment(g.code); void Haptics.selectionAsync().catch(() => undefined); }}
                    style={{ paddingHorizontal: 16, height: 44, borderRadius: radius.pill, justifyContent: "center", backgroundColor: on ? c.ink : c.surface, borderWidth: 1, borderColor: on ? c.ink : c.line }}>
                    <T v="label" style={{ color: on ? c.bg : c.ink }}>{isAr ? g.name_ar : g.name_en} <T v="caption" style={{ color: on ? c.bg : c.mute }}>{formatIQD(g.base_price, locale)}</T></T>
                  </Pressy>
                );
              })}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingTop: 12, alignItems: "center" }}>
              {colors.map((x) => {
                const on = x.id === color?.id;
                return (
                  <Pressy key={x.id} testID={`color-${x.code}`} accessibilityLabel={isAr ? x.name_ar : x.name_en} accessibilityState={{ selected: on }} onPress={() => { st.setColor(x.id); void Haptics.selectionAsync().catch(() => undefined); }}
                    style={{ width: 38, height: 38, borderRadius: 19, padding: 3, borderWidth: 2, borderColor: on ? c.amber : "transparent" }}>
                    <View style={{ flex: 1, borderRadius: 16, backgroundColor: x.hex, borderWidth: 1, borderColor: c.stone }} />
                  </Pressy>
                );
              })}
              {color ? <T v="small" color="mute">{isAr ? color.name_ar : color.name_en}</T> : null}
            </ScrollView>
          </>
        ) : null}

        {/* placements */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 14 }}>
          {allowed.map((l) => {
            const on = l === location;
            const n = piece.objs.filter((o) => o.location === l && !o.hidden).length;
            const ch = price.charges.get(l);
            return (
              <Pressy key={l} testID={`loc-${l}`} onPress={() => { st.setLocation(l); void Haptics.selectionAsync().catch(() => undefined); }}
                style={{ paddingHorizontal: 14, height: 40, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: on ? c.amberSoft : c.surface, borderWidth: on ? 2 : 1, borderColor: on ? c.amber : c.line }}>
                <T v="label">{locName(l)}</T>
                {n ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.ink, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 }}><T v="caption" style={{ color: c.bg }}>{n}</T></View> : null}
                {ch ? <T v="caption" color="mute">+{formatIQD(ch, locale)}</T> : null}
              </Pressy>
            );
          })}
        </ScrollView>

        {/* the piece */}
        <View style={{ alignItems: "center", marginTop: 14 }}>
          <View style={{ width: boardW, borderRadius: radius.xl, overflow: "hidden", backgroundColor: "#EFECE6" }}>
            <Artboard garment={garment.code} colorHex={hex} colorId={color?.id ?? ""} template={tpl} view={view} location={location} objs={piece.objs} fixed={group?.fixedUrls}
              width={boardW} focus={focus} selected={st.selected} interactive={!locked}
              onSelect={(id) => { st.select(id); const o = piece.objs.find((x) => x.id === id); if (o && o.location !== location) st.setLocation(o.location); }}
              onChange={(o, done) => st.update(o, done)}
              onLocation={(l) => st.setLocation(l)}
              onMeasure={(id, w, h) => { const o = store.getState().pieces[store.getState().piece].objs.find((x) => x.id === id); if (o && (Math.abs(o.width - w) > 0.5 || Math.abs(o.height - h) > 0.5)) st.update({ ...o, width: w, height: h }); }}
              onEdit={(id) => { st.select(id); setEditTick((n) => n + 1); }} />
            {views.length > 1 ? (
              <Pressy testID="flip-view" onPress={() => { const i = views.indexOf(view); const next = views[(i + 1) % views.length]!; setView(next); const l = allowed.find((x) => viewOf(tpl, x) === next); if (l) st.setLocation(l); void Haptics.selectionAsync().catch(() => undefined); }}
                style={{ position: "absolute", bottom: 12, end: 12, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(12,18,16,0.78)", borderRadius: 99, paddingHorizontal: 12, height: 36 }}>
                <Repeat2 size={16} color="#FFF" />
                <T v="caption" style={{ color: "#FFF" }}>{view === "front" ? tr("شوف الظهر", "See the back") : tr("شوف الأمام", "See the front")}</T>
              </Pressy>
            ) : null}
          </View>
          {!locked ? <T v="caption" color="mute" style={{ marginTop: 8 }}>{tr("اسحب بإصبع · كبّر ولفّ بإصبعين · اضغط مرتين على النص حتى تعدّله", "Drag with one finger · pinch and twist with two · double-tap text to edit")}</T> : null}
        </View>

        {/* tools, or the selected element's tools */}
        <View style={{ marginTop: 14 }}>
          {locked ? null : selected ? (
            <Inspector key={selected.id} editSignal={editTick} o={selected} area={area(selected.location)} garmentHex={hex} minDpi={d.settings.min_dpi}
              onPatch={(p) => st.patch(selected.id, p)} onDuplicate={() => st.duplicate(selected.id)}
              onDelete={() => { if (selected.groupName) return toast.info(tr("اسمك يبقى — تكدر تغيّره أو تحركه", "Your name stays — you can change or move it")); st.remove(selected.id); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined); }}
              onOrder={(dir) => st.reorder(selected.id, dir)} onDone={() => st.select(null)} />
          ) : (
            <Animated.View entering={FadeIn.duration(180)}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
                <ToolButton testID="tool-image" icon={ImagePlus} label={busy === "upload" ? t.designer.uploading : tr("صورة", "Image")} busy={busy === "upload"} onPress={() => void onImage()} />
                <ToolButton testID="tool-text" icon={Type} label={tr("نص", "Text")} onPress={() => setSheet("text")} />
                <ToolButton testID="tool-shapes" icon={Shapes} label={tr("أشكال", "Shapes")} onPress={() => setSheet("shapes")} />
                <ToolButton testID="tool-ideas" icon={Lightbulb} label={tr("أفكار", "Ideas")} onPress={() => setSheet("ideas")} />
                <ToolButton testID="tool-code" icon={QrCode} label={tr("باركود/QR", "Code/QR")} onPress={() => setSheet("code")} />
                {!st.couple && !group ? <ToolButton testID="tool-couple" icon={HeartHandshake} label={tr("للمرتبطين", "Couples")} onPress={() => { st.setCouple(true); toast.info(tr("صار عندك قطعتين — صمّم كل وحدة وبدّل بينهن من فوق", "Two pieces now — design each and switch above")); }} /> : null}
              </ScrollView>
              {busy === "upload" ? null : <T v="caption" color="mute" style={{ paddingHorizontal: 16, marginTop: 10 }}>{t.designer.uploadHint}</T>}
            </Animated.View>
          )}
        </View>

        {!locked && !selected && !partner && !group ? (
          <View style={{ marginTop: 18, gap: 10 }}>
            <ReferenceCard value={reference} onChange={setReference} locations={allowed} names={names} />
            {/* the community page: its own action, separate from ordering */}
            {!st.couple && piece.objs.some((o) => !o.hidden) ? (
              <Pressy testID="publish-open" onPress={() => void openPublish()} style={{ marginHorizontal: 16, height: 48, borderRadius: radius.lg, borderWidth: 1, borderColor: c.amber, backgroundColor: c.amberSoft, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <Sparkles size={17} color={c.amberDeep} />
                <T v="label">{tr("انشر تصميمك بصفحة «تصاميم الزبائن»", "Publish on “Customer designs”")}</T>
              </Pressy>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* sticky order bar, above the tab bar */}
      <View style={[s.bar, { bottom: group ? Math.max(insets.bottom, 12) : TAB_BAR_SPACE - 8, backgroundColor: c.surface, borderColor: c.line }]}>
        {group ? <GroupBar group={group} joined={!!joined} busy={busy === "save"} onJoin={() => setJoinOpen(true)} /> : <>
        <View style={{ flex: 1 }}>
          <T v="caption" color="mute">{tr("سعر القطعة مع الطباعة", "Per piece with printing")}</T>
          <T v="title" testID="studio-price">{formatIQD(price.unitAfter, locale)}</T>
        </View>
        {partner ? (
          <Button testID="partner-send" icon={sent ? undefined : Send} title={sent ? tr("انرسل ✓ — أرسل التعديل", "Sent ✓ — send changes") : tr("إرسال لشريكك", "Send to your partner")} loading={busy === "save"} onPress={() => void sendToOwner()} />
        ) : (
          <Button testID="studio-order" icon={ShoppingBag} title={st.couple ? tr("اطلب القطعتين", "Order both") : tr("اطلب", "Order")} onPress={openOrder} />
        )}
        </>}
      </View>

      <TextSheet open={sheet === "text"} onClose={() => setSheet(null)} onAdd={(txt, p) => void onText(txt, p)} />
      <ShapesSheet open={sheet === "shapes"} onClose={() => setSheet(null)} onPick={onShape} />
      <IdeasSheet open={sheet === "ideas"} onClose={() => setSheet(null)} onPick={(id) => void onIdea(id)} />
      <CodeSheet open={sheet === "code"} onClose={() => setSheet(null)} busy={busy === "code"} onAdd={(k, v) => void onCode(k, v)} />
      <LayersSheet open={sheet === "layers"} onClose={() => setSheet(null)} objs={piece.objs} names={names}
        onSelect={(o) => { setSheet(null); st.setLocation(o.location); if (o.hidden) st.patch(o.id, { hidden: false }); st.select(o.id); }}
        onToggle={(o, k) => st.patch(o.id, { [k]: !o[k] })} onOrder={(o, dir) => st.reorder(o.id, dir)} onDelete={(o) => st.remove(o.id)} onClear={() => { st.clear(); setSheet(null); }} />
      <OrderSheet open={sheet === "order"} onClose={() => setSheet(null)} garment={garment} sizes={piece.sizes} setSizes={st.setSizes}
        options={d.options} choice={choice} setChoice={st.setChoice} locations={d.locations} used={used} tiers={d.tiers} settings={d.settings}
        name={st.name} setName={(v) => st.setText("name", v)} notes={st.notes} setNotes={(v) => st.setText("notes", v)} boxText={st.boxText} setBoxText={(v) => st.setText("boxText", v)}
        busy={busy === "save"} onAdd={() => void addAll()} pieceLabel={st.couple ? tr(`القطعة ${st.piece + 1} من ٢`, `Piece ${st.piece + 1} of 2`) : undefined} />
      <PublishSheet open={!!publish} onClose={() => setPublish(null)} front={publish?.front} back={publish?.back} onSubmit={sendPublish} />
      <ShareSheet open={shareOpen && !!shareHref} onClose={() => setShareOpen(false)} href={shareHref} />
      {group ? <GroupJoinSheet open={joinOpen} onClose={() => setJoinOpen(false)} group={group} value={joinValue} onChange={setJoinValue} busy={busy === "save"} joined={joined}
        onSubmit={() => void joinGroup()} onAgain={() => { setJoined(null); setJoinValue({ name: "", size: "", qty: 1, note: "" }); }} /> : null}
      <ExportStage ref={exporter} />
    </View>
  );
}

const s = StyleSheet.create({
  bar: { position: "absolute", start: 12, end: 12, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, paddingHorizontal: 16, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
});
