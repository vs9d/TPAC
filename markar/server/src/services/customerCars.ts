import { q } from "../db/pool.js";

// Customers type the car themselves, so «Toyota Camry», «تويوتا كامري» and «تويوتا كامرى» have to count as one car.
const MAKES: Record<string, string[]> = {
  "تويوتا": ["toyota", "تيوتا", "تويوتة"], "كيا": ["kia", "كية"], "هيونداي": ["hyundai", "هونداي", "هيوندا", "هونداى", "هيوندي"], "نيسان": ["nissan"], "هوندا": ["honda"],
  "شيفروليه": ["chevrolet", "chevy", "شفروليت", "شوفرليت", "شيفروليت", "شفرليت", "شيفرليت"], "فورد": ["ford"], "دودج": ["dodge"], "جيب": ["jeep"], "جي ام سي": ["gmc", "جمس"],
  "مرسيدس": ["mercedes", "mercedes benz", "mercedes-benz", "benz", "مارسيدس", "مرسيدس بنز"], "بي ام دبليو": ["bmw", "بي ام", "بي ام دبليو"], "اودي": ["audi"], "لكزس": ["lexus", "لكسز", "لكسس"],
  "ميتسوبيشي": ["mitsubishi", "متسوبيشي"], "جيلي": ["geely"], "شيري": ["chery"], "ام جي": ["mg"], "جيتور": ["jetour"], "هافال": ["haval"], "شانجان": ["changan"], "بيجو": ["peugeot"],
  "رينو": ["renault"], "فولكس واجن": ["volkswagen", "vw", "فولكس", "فولكسواجن", "فولكس واكن"], "مازدا": ["mazda"], "سوزوكي": ["suzuki"], "لاند روفر": ["land rover", "landrover"],
  "بورش": ["porsche", "بورشه"], "جينيسيس": ["genesis", "جنسس"], "انفينيتي": ["infiniti", "انفنتي"], "كاديلاك": ["cadillac"], "كرايسلر": ["chrysler"], "تسلا": ["tesla"], "بي واي دي": ["byd"],
};
const MODELS: Record<string, string[]> = {
  "كامري": ["camry", "كامرى"], "كورولا": ["corolla", "كرولا", "كورلا"], "لاند كروزر": ["land cruiser", "landcruiser", "لاندكروزر", "لاند كروز"], "برادو": ["prado"], "هايلكس": ["hilux", "هايلوكس"], "راف فور": ["rav4", "rav 4", "راف 4", "راف4"],
  "يارس": ["yaris"], "افالون": ["avalon"], "سوناتا": ["sonata"], "النترا": ["elantra", "الينترا"], "توسان": ["tucson", "توسون"], "سنتافي": ["santa fe", "santafe", "سانتافي", "سنتا في"], "اكسنت": ["accent"], "كريتا": ["creta"],
  "سبورتج": ["sportage", "سبورتاج"], "سورينتو": ["sorento", "سورنتو"], "سيراتو": ["cerato", "سيراتوا"], "اوبتيما": ["optima"], "ريو": ["rio"], "K5": ["كي 5", "كي5", "k 5", "كيه 5"], "تاهو": ["tahoe"], "يوكن": ["yukon", "يوكون"], "ماليبو": ["malibu"],
  "كامارو": ["camaro"], "تشارجر": ["charger", "جارجر", "شارجر"], "تشالنجر": ["challenger", "جالنجر"], "دورانجو": ["durango", "دورنكو", "دورانكو"], "موستنج": ["mustang", "موستنك", "موستانج"], "اكسبلورر": ["explorer"], "صني": ["sunny", "صنى"],
  "التيما": ["altima"], "باترول": ["patrol"], "اكورد": ["accord"], "سيفيك": ["civic"], "سي ار في": ["cr-v", "crv"],
};
/** One spelling for the same word: no diacritics, one form for each of the letters people swap. */
const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .replace(/[گ]/g, "ك").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[-_.\s]+/g, " ").trim();
const index = (m: Record<string, string[]>) => new Map(Object.entries(m).flatMap(([name, alt]) => [name, ...alt].map((a) => [norm(a), name] as const)));
const makeOf = index(MAKES), modelOf = index(MODELS);

/** The cars customers have saved: how many of each size and each make and model. A branch counts its own customers' cars. */
export async function customerCars(branchId: number | null) {
  const MINE = `($1::int IS NULL OR u.branch_id = $1 OR EXISTS (SELECT 1 FROM orders bo WHERE bo.user_id=u.id AND bo.branch_id=$1))`;
  const [rows, people, company] = await Promise.all([
    q<{ type_id: number; type_ar: string; type_en: string; make: string; model: string; n: number }>(
      `SELECT t.id AS type_id, t.name_ar AS type_ar, t.name_en AS type_en, v.make, v.model, count(*)::int AS n
         FROM customer_vehicles v JOIN users u ON u.id=v.user_id JOIN vehicle_types t ON t.id=v.vehicle_type_id
        WHERE v.deleted_at IS NULL AND v.company_id IS NULL AND u.status<>'deleted' AND ${MINE} GROUP BY 1,2,3,4,5`, [branchId]),
    q<{ customers: number; owners: number }>(
      `SELECT count(*)::int AS customers, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM customer_vehicles v WHERE v.user_id=u.id AND v.deleted_at IS NULL AND v.company_id IS NULL))::int AS owners
         FROM users u WHERE u.status<>'deleted' AND ${MINE}`, [branchId]),
    branchId == null ? q<{ n: number }>("SELECT count(*)::int AS n FROM customer_vehicles WHERE company_id IS NOT NULL AND deleted_at IS NULL") : [{ n: 0 }],
  ]);
  const types = new Map<number, { id: number; name_ar: string; name_en: string; count: number }>();
  const models = new Map<string, { make: string; model: string; count: number; best: number }>();
  const makes = new Map<string, { make: string; count: number; best: number }>();
  let total = 0;
  for (const r of rows) {
    total += r.n;
    const t = types.get(r.type_id) ?? { id: r.type_id, name_ar: r.type_ar, name_en: r.type_en, count: 0 };
    t.count += r.n; types.set(r.type_id, t);
    const mk = norm(r.make ?? ""), md = norm(r.model ?? "");
    const makeName = makeOf.get(mk) ?? r.make.trim(), modelName = modelOf.get(md) ?? r.model.trim();
    const mkKey = norm(makeName), key = `${mkKey}|${norm(modelName)}`;
    // An unknown name shows as most people write it.
    const a = makes.get(mkKey) ?? { make: makeName, count: 0, best: 0 };
    a.count += r.n; if (r.n > a.best) { a.best = r.n; a.make = makeName; } makes.set(mkKey, a);
    const m = models.get(key) ?? { make: makeName, model: modelName, count: 0, best: 0 };
    m.count += r.n; if (r.n > m.best) { m.best = r.n; m.make = makeName; m.model = modelName; } models.set(key, m);
  }
  const top = <T extends { count: number; best?: number }>(xs: Iterable<T>) => [...xs].sort((a, b) => b.count - a.count).map(({ best: _, ...x }) => x);
  return { total, customers: people[0].customers, owners: people[0].owners, company_cars: company[0].n, types: top(types.values()), makes: top(makes.values()), models: top(models.values()) };
}
