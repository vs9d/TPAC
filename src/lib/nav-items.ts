/**
 * Every link in the store's menus, and where it appears. The admin can hide any of them per place
 * (Admin → Menus); hiding only removes the link from that menu — the page itself still works.
 */
export type NavPlace = "header" | "mobile" | "footer";
export interface NavItem { key: string; ar: string; en: string; places: NavPlace[] }

export const NAV_ITEMS: NavItem[] = [
  { key: "new_arrivals", ar: "وصل حديثاً", en: "New arrivals", places: ["header"] },
  { key: "shop", ar: "المتجر", en: "Shop", places: ["header", "mobile"] },
  { key: "collections", ar: "المجموعات", en: "Collections", places: ["header"] },
  { key: "design", ar: "صمّم قطعتك", en: "Design your own", places: ["header", "mobile", "footer"] },
  { key: "couples", ar: "للمرتبطين", en: "For couples", places: ["header", "mobile", "footer"] },
  { key: "bulk", ar: "الجامعات والشركات", en: "Universities & teams", places: ["header", "mobile", "footer"] },
  { key: "reviews", ar: "آراء الزبائن", en: "Reviews", places: ["header", "mobile", "footer"] },
  { key: "size_finder", ar: "اعرف قياسك", en: "Find your size", places: ["header", "mobile", "footer"] },
  { key: "creators", ar: "TPAC Creators", en: "TPAC Creators", places: ["mobile", "footer"] },
  { key: "creator_designs", ar: "تصاميم المبدعين", en: "Creator designs", places: ["footer"] },
  { key: "club", ar: "نادي TPAC", en: "TPAC Club", places: ["mobile", "footer"] },
  { key: "portfolio", ar: "أعمالنا", en: "Our work", places: ["mobile", "footer"] },
  { key: "track", ar: "تتبّع الطلب", en: "Track order", places: ["mobile", "footer"] },
  { key: "group", ar: "طلب جماعي برابط", en: "Group order by link", places: ["footer"] },
  { key: "community", ar: "تصاميم الزبائن", en: "Customer designs", places: ["footer"] },
  { key: "categories", ar: "أقسام المتجر", en: "Shop categories", places: ["mobile", "footer"] },
  { key: "about", ar: "قصتنا", en: "Our story", places: ["footer"] },
  { key: "shipping", ar: "الشحن والتوصيل", en: "Shipping & delivery", places: ["footer"] },
  { key: "returns", ar: "الاستبدال والإرجاع", en: "Exchanges & returns", places: ["footer"] },
  { key: "size_guide", ar: "دليل المقاسات", en: "Size guide", places: ["footer"] },
  { key: "faq", ar: "الأسئلة الشائعة", en: "FAQ", places: ["footer"] },
  { key: "contact", ar: "تواصل معنا", en: "Contact", places: ["footer"] },
  { key: "privacy", ar: "سياسة الخصوصية", en: "Privacy policy", places: ["footer"] },
  { key: "terms", ar: "الشروط والأحكام", en: "Terms", places: ["footer"] },
];

export const NAV_PLACES: { key: NavPlace; ar: string; en: string }[] = [
  { key: "header", ar: "القائمة العلوية (كمبيوتر)", en: "Top menu (desktop)" },
  { key: "mobile", ar: "قائمة الموبايل", en: "Mobile menu" },
  { key: "footer", ar: "الفوتر (أسفل الصفحة)", en: "Footer" },
];

/** hidden: { itemKey: [places where it's hidden] } (from website_settings "nav") */
export type NavHidden = Record<string, NavPlace[]>;
export const navShown = (hidden: NavHidden | undefined, key: string, place: NavPlace) => !(hidden?.[key] ?? []).includes(place);
