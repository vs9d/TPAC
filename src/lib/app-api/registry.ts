import "server-only";
import * as account from "@/lib/actions/account";
import * as cart from "@/lib/actions/cart";
import * as checkout from "@/lib/actions/checkout";
import * as club from "@/lib/actions/club";
import * as community from "@/lib/actions/community";
import * as creators from "@/lib/actions/creators";
import * as design from "@/lib/actions/design";
import * as forms from "@/lib/actions/forms";
import * as group from "@/lib/actions/group";
import * as push from "@/lib/actions/push";
import * as reviews from "@/lib/actions/reviews";
import * as share from "@/lib/actions/share";
import * as bulk from "@/lib/actions/bulk";
import * as aBulk from "@/lib/actions/admin/bulk";
import * as aCatalog from "@/lib/actions/admin/catalog";
import * as aClub from "@/lib/actions/admin/club";
import * as aCommunity from "@/lib/actions/admin/community";
import * as aCreators from "@/lib/actions/admin/creators";
import * as aCustomers from "@/lib/actions/admin/customers";
import * as aMarketing from "@/lib/actions/admin/marketing";
import * as aOrders from "@/lib/actions/admin/orders";
import * as aPortfolio from "@/lib/actions/admin/portfolio";
import * as aProducts from "@/lib/actions/admin/products";
import * as aSettings from "@/lib/actions/admin/settings";
import * as aWhatsapp from "@/lib/actions/admin/whatsapp";
import * as aPush from "@/lib/actions/admin/push-broadcast";
import { getCategories, getCollections, getProductBySlug, getReviews, searchProducts, type CatalogQuery } from "@/lib/data/catalog";
import { getStoreReviews } from "@/lib/data/reviews";
import { creatorShowcase, topCreators } from "@/lib/data/creators";
import { getPortfolio, getProject } from "@/lib/data/portfolio";
import { listCommunityDesigns } from "@/lib/data/community";
import { getGroupByCode } from "@/lib/data/group";
import { NextRequest } from "next/server";
import { POST as signUpload } from "@/app/api/uploads/sign/route";
import { POST as completeUpload } from "@/app/api/uploads/complete/route";
import { appResetPassword, appSignIn, appSignUp } from "./auth";
import { creatorPage, creatorsHub, studioCollabs, studioDesign, studioDesigns, studioLinks, studioNotifications, studioOrders, studioOverview, studioProfile, studioSaveDesign, studioTypes, studioWallet } from "./creators";
import { appConfig, catalogMeta, clubInfo, clubScreen, contactInfo, designerCommunity, designerData, groupManage, infoPage, home, me, orderDetail, orderPlaced, payOrder, productScreen } from "./screens";
import { adminHome, adminOrder, adminOrders } from "./admin-screens";
import { adminSection } from "./admin-sections";
import { adminBarqExport } from "./admin-barq";
import { reportContent } from "./report";

/**
 * Everything the phone app may call, by name.
 *
 * - Server actions ("use server"): already public endpoints of the website, each one checks who is calling
 *   (getSession / assertStaff / assertAdmin) and validates its input; here they run with the app's token.
 * - Read functions: only ones that return public data. Anything personal is derived from the session
 *   inside the function, never from an id the app sends.
 * Cookie/redirect based website flows (signIn, signUp, signOut, updatePassword, web push) are left out:
 * the app has its own (app.auth.*, Supabase session on the phone).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...args: any[]) => Promise<unknown>;

const pick = (mod: Record<string, unknown>, prefix: string, names: string[]): Record<string, Fn> =>
  Object.fromEntries(names.map((n) => {
    const f = mod[n];
    if (typeof f !== "function") throw new Error(`app api: ${prefix}.${n} is missing`);
    return [`${prefix}.${n}`, f as Fn];
  }));

const clampQuery = (q: unknown): CatalogQuery => {
  const o = (q && typeof q === "object" ? q : {}) as CatalogQuery;
  return { ...o, limit: Math.min(Math.max(Number(o.limit) || 24, 1), 60), offset: Math.max(Number(o.offset) || 0, 0) };
};

export const APP_API: Record<string, Fn> = {
  // ---- the app's own
  "app.auth.signIn": appSignIn,
  "app.auth.signUp": appSignUp,
  "app.auth.resetPassword": appResetPassword,
  "app.home": home,
  "app.meta": catalogMeta,
  "app.config": appConfig,
  "app.me": me,
  "app.product": productScreen,
  "app.orderPlaced": orderPlaced,
  "app.payOrder": payOrder,
  "app.order": orderDetail,
  "app.club": clubScreen,
  "app.clubInfo": clubInfo,
  "app.designer": designerData,
  "app.designer.community": designerCommunity,
  "app.group.manage": groupManage,
  "app.admin.home": adminHome,
  "app.admin.orders": adminOrders,
  "app.admin.order": adminOrder,
  "app.admin.section": adminSection,
  "app.admin.barqExport": adminBarqExport,
  "app.contact": contactInfo,
  "app.report": reportContent,
  "app.page": infoPage,
  // customer files (designs, review photos, quote attachments): the website's own signed-upload steps
  "uploads.sign": (input: unknown) => viaRoute(signUpload, input),
  "uploads.complete": (input: unknown) => viaRoute(completeUpload, input),
  "app.creators.hub": creatorsHub,
  "app.creators.page": creatorPage,
  "app.studio.overview": studioOverview,
  "app.studio.designs": studioDesigns,
  "app.studio.orders": studioOrders,
  "app.studio.wallet": studioWallet,
  "app.studio.notifications": studioNotifications,
  "app.studio.links": studioLinks,
  "app.studio.collabs": studioCollabs,
  "app.studio.profile": studioProfile,
  "app.studio.types": studioTypes,
  "app.studio.design": studioDesign,
  "app.studio.save": studioSaveDesign,
  // ---- public reads
  "catalog.search": async (q: unknown) => searchProducts(clampQuery(q)),
  "catalog.product": async (slug: unknown) => (typeof slug === "string" && slug.length < 200 ? getProductBySlug(slug) : null),
  "catalog.reviews": async (productId: unknown) => (typeof productId === "string" && /^[0-9a-f-]{36}$/.test(productId) ? getReviews(productId) : []),
  "catalog.categories": async () => getCategories(),
  "catalog.collections": async () => getCollections(),
  "reviews.store": async (o: unknown) => getStoreReviews({ filter: (o as { filter?: "photos" | "5" | "4" })?.filter, limit: Math.min(Number((o as { limit?: number })?.limit) || 20, 60) }),
  "creators.top": async (range: unknown) => topCreators(range === "all" ? "all" : "month", 30),
  "creators.showcase": async (o: unknown) => creatorShowcase({ limit: Math.min(Number((o as { limit?: number })?.limit) || 20, 60), offset: Number((o as { offset?: number })?.offset) || 0 }),
  "portfolio.list": async () => getPortfolio(),
  "portfolio.project": async (id: unknown) => (typeof id === "string" && /^[0-9a-f-]{36}$/.test(id) ? getProject(id) : null),
  "community.list": async (garment: unknown) => listCommunityDesigns(typeof garment === "string" ? garment : undefined),
  "group.byCode": async (code: unknown) => (typeof code === "string" && code.length <= 32 ? getGroupByCode(code) : null),
  // ---- server actions (each checks the caller itself)
  ...pick(account, "account", ["resendConfirmation", "updateProfile", "saveAddress", "deleteAddress", "markNotificationsRead", "deleteAccount"]),
  ...pick(cart, "cart", ["quoteCart", "syncCart", "saveCart"]),
  ...pick(checkout, "checkout", ["placeOrder"]),
  ...pick(club, "club", ["redeemClubPoints", "claimClubFreeDelivery"]),
  ...pick(community, "community", ["publishCommunityDesign"]),
  ...pick(creators, "creators", ["joinCreators", "updateCreatorProfile", "signCreatorUpload", "createCreatorDraft", "saveCreatorDesign", "requestWithdrawal", "markCreatorNotificationsRead", "toggleFollow", "trackCreatorView", "createCreatorLink", "deleteCreatorLink", "noteCreatorCartAdd", "inviteCollaborator", "respondCollaboration", "removeCollaborator"]),
  ...pick(design, "design", ["saveDesign"]),
  ...pick(forms, "forms", ["subscribeNewsletter", "submitContact", "trackOrder", "submitReview", "toggleFavorite"]),
  ...pick(group, "group", ["createGroupOrder", "joinGroupOrder", "removeGroupMember", "setGroupOpen", "submitGroupOrder"]),
  ...pick(push, "push", ["saveAppPushToken", "deleteAppPushToken", "sendTestPush"]),
  ...pick(reviews, "reviews", ["submitStoreReview"]),
  ...pick(share, "share", ["createDesignShare", "getDesignShare", "savePartnerPiece"]),
  ...pick(bulk, "bulk", ["submitBulkRequest"]),
  // ---- admin (assertStaff / assertAdmin inside each)
  ...pick(aOrders, "admin.orders", ["updateOrderStatus", "addOrderNote", "updateOrderDetails", "checkOnlinePayment"]),
  ...pick(aWhatsapp, "admin.whatsapp", ["sendOrderWhatsApp", "setOrderWhatsAppOptIn", "resendWhatsApp"]),
  ...pick(aProducts, "admin.products", ["saveProduct", "deleteProduct", "duplicateProductAction", "bulkProducts", "saveStockGrid", "setMainImage", "saveVariant", "generateVariants", "deleteVariant", "addProductImage", "updateProductImage", "deleteProductImage", "discardUploadedImage"]),
  ...pick(aCatalog, "admin.catalog", ["adjustInventory", "saveCategory", "deleteCategory", "saveCollection", "deleteCollection", "moderateReview"]),
  ...pick(aCreators, "admin.creators", ["setCreatorStatus", "setCreatorCommission", "setCreatorAutoApprove", "voidCreatorEarning", "reviewCreatorDesign", "processWithdrawal", "broadcastToCreators"]),
  ...pick(aCustomers, "admin.customers", ["updateCustomer", "setRole"]),
  ...pick(aMarketing, "admin.marketing", ["saveDiscount", "deleteDiscount", "saveBanner", "deleteBanner", "saveHomepageSection"]),
  ...pick(aBulk, "admin.bulk", ["updateBulkRequest", "saveQuotation", "convertQuotation", "convertRequestToOrder"]),
  ...pick(aCommunity, "admin.community", ["moderateCommunityDesign", "updateCommunityReward"]),
  ...pick(aClub, "admin.club", ["adjustClubPoints"]),
  ...pick(aPush, "admin.push", ["sendAdminPush"]),
  ...pick(aPortfolio, "admin.portfolio", ["savePortfolioClient", "deletePortfolioClient", "savePortfolioProject", "deletePortfolioProject"]),
  ...pick(aSettings, "admin.settings", ["markAdminNotificationsRead", "resolveInquiry", "saveDeliveryZone"]),
};

/** Turns {"$form": {...}} arguments into FormData (for actions written for HTML forms). */
export function reviveArgs(args: unknown[]): unknown[] {
  return args.map((a) => {
    if (a && typeof a === "object" && "$form" in a) {
      const fd = new FormData();
      for (const [k, v] of Object.entries((a as { $form: Record<string, unknown> }).$form ?? {})) {
        for (const x of Array.isArray(v) ? v : [v]) if (x !== undefined && x !== null) fd.append(k, typeof x === "string" ? x : typeof x === "object" ? JSON.stringify(x) : String(x));
      }
      return fd;
    }
    return a;
  });
}

/** Runs one of the website's JSON upload routes for the app (same checks, same limits). */
async function viaRoute(handler: (req: NextRequest) => Promise<Response>, input: unknown) {
  const res = await handler(new NextRequest("http://app.internal/api/uploads", { method: "POST", body: JSON.stringify(input ?? {}), headers: { "content-type": "application/json" } }));
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return res.ok ? { ok: true, ...body } : { ok: false, error: String(body.error ?? "upload_failed") };
}
