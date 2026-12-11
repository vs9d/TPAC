import { useCaptain } from "./state";

export type DocDef = { key: string; ar: string; en: string; required: boolean; selfie?: boolean };

const LEGACY: DocDef[] = [
  { key: "national_id", ar: "الهوية الوطنية", en: "National ID", required: false },
  { key: "driving_license", ar: "إجازة السوق", en: "Driving licence", required: false },
  { key: "vehicle_registration", ar: "سنوية السيارة", en: "Vehicle registration", required: false },
  { key: "photo", ar: "صورة شخصية", en: "Personal photo", required: false },
  { key: "other", ar: "مستند آخر", en: "Other", required: false },
];

/** The documents mrcar's team asks captains for (set in the control panel). */
export function useDocs() {
  const { config } = useCaptain();
  const list: DocDef[] = config?.captain_documents?.length ? config.captain_documents : LEGACY.slice(0, 3).map((d) => ({ ...d, required: true }));
  const required = list.filter((d) => d.required);
  /** A label for any document on file, including kinds the operator no longer asks for. */
  const label = (key: string) => list.find((d) => d.key === key) ?? LEGACY.find((d) => d.key === key) ?? { key, ar: key, en: key, required: false };
  return { list, required, label, loaded: !!config };
}

/** Required documents that have no upload yet (a rejected one counts as missing). */
export const missingDocs = (required: DocDef[], documents: any[]) =>
  required.filter((d) => !documents.some((x) => x.kind === d.key && x.status !== "rejected"));
