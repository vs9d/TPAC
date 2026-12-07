import { View } from "react-native";
import { Gift, Check } from "lucide-react-native";
import { optionInputs, PIECES, type CoupleOptions, type OptionValues } from "@site/couple-options";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { formatIQD } from "@/lib/format";
import { T } from "../ui/text";
import { Chip } from "../ui/chip";
import { Input } from "../ui/input";
import { Pressy } from "../ui/pressy";

/** Couple sets: the second hoodie's size and the names / letters / dates the admin asked for (same as the website). */
export function CoupleFields({ cfg, sizes, values, onChange, showErrors }: { cfg: CoupleOptions; sizes: string[]; values: OptionValues; onChange: (v: OptionValues) => void; showErrors: boolean }) {
  const { isAr, locale } = useI18n();
  const { c } = useTheme();
  const set = (k: string, v: string) => onChange({ ...values, [k]: v });
  const ph = (type: string) => (type === "letter" ? (isAr ? "مثلاً: M" : "e.g. M") : type === "date" ? (isAr ? "مثلاً: 14/2/2025" : "e.g. 14/2/2025") : isAr ? "مثلاً: Mona" : "e.g. Mona");
  return (
    <View testID="couple-fields" style={{ gap: 14, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, padding: 16 }}>
      {cfg.second_size ? (
        <View style={{ gap: 8 }}>
          <T v="label">{isAr ? `قياس ${PIECES[1][0]}` : `${PIECES[1][1]} size`} <T v="label" color="danger">*</T></T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {sizes.map((s) => <Chip key={s} label={s} active={values.size_2 === s} onPress={() => set("size_2", s)} />)}
          </View>
          {showErrors && !values.size_2 ? <T v="small" color="danger">{isAr ? "اختار قياس الهودي الثاني" : "Choose the second hoodie's size"}</T> : null}
        </View>
      ) : null}
      {optionInputs(cfg).map((i) => (
        <Input
          key={i.name}
          label={`${locale === "ar" ? i.label_ar : i.label_en}${i.field.required ? " *" : isAr ? " (اختياري)" : " (optional)"}`}
          value={values[i.name] ?? ""}
          onChangeText={(v) => set(i.name, v)}
          maxLength={i.max}
          placeholder={ph(i.field.type)}
          error={showErrors && i.field.required && !(values[i.name] ?? "").trim() ? (isAr ? "مطلوب" : "Required") : null}
        />
      ))}
      <T v="small" color="mute">{isAr ? "القياس اللي فوق للهودي الأول. نطبع اللي تكتبه بالضبط — تأكد من الإملاء." : "The size above is the first hoodie's. We print exactly what you type — check the spelling."}</T>
    </View>
  );
}

export const BOX_TEXT_MAX = 40;
const IDEAS = ["ليت العناق يُرسل", "إلى أجمل قلب", "كل عام وأنت بخير", "لك وحدك"];

/** Optional gift box with the customer's words printed on the lid (priced by the server). */
export function GiftBox({ option, on, onToggle, text, setText }: { option: { name_ar: string; name_en: string; price: number }; on: boolean; onToggle: () => void; text: string; setText: (v: string) => void }) {
  const { isAr, locale } = useI18n();
  const { c } = useTheme();
  return (
    <View testID="gift-box" style={{ borderWidth: 1.5, borderColor: on ? c.amber : c.line, borderRadius: radius.lg, overflow: "hidden" }}>
      <Pressy scale={0.99} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.amberSoft, alignItems: "center", justifyContent: "center" }}><Gift size={22} color={c.amberDeep} /></View>
        <View style={{ flex: 1 }}>
          <T v="label">{locale === "ar" ? option.name_ar : option.name_en}</T>
          <T v="small" color="mute">+ {formatIQD(option.price, locale)}</T>
        </View>
        <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: on ? c.amber : c.stone, backgroundColor: on ? c.amber : "transparent", alignItems: "center", justifyContent: "center" }}>
          {on ? <Check size={16} color="#1A1206" strokeWidth={3} /> : null}
        </View>
      </Pressy>
      {on ? (
        <View style={{ padding: 14, paddingTop: 0, gap: 10 }}>
          <View style={{ backgroundColor: "#D6B98F", borderRadius: 14, minHeight: 110, alignItems: "center", justifyContent: "center", padding: 16 }}>
            <T v="title" center style={{ color: "#1C140A" }}>{text.trim() || IDEAS[0]}</T>
          </View>
          <Input value={text} onChangeText={setText} maxLength={BOX_TEXT_MAX} placeholder={isAr ? "اكتب كلمتك على الغطاء" : "Your words on the lid"} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {IDEAS.map((x) => <Chip key={x} label={x} active={text === x} onPress={() => setText(x)} />)}
          </View>
          <T v="small" color="mute">{isAr ? `لغاية ${BOX_TEXT_MAX} حرف، تنطبع بالأسود على غطاء العلبة. إذا تركتها فارغة نرسل العلبة بدون كتابة.` : `Up to ${BOX_TEXT_MAX} characters, printed in black on the lid. Leave it empty for a plain box.`}</T>
        </View>
      ) : null}
    </View>
  );
}
