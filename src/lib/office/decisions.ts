/** The office decisions board: impact labels and the parser for a pasted «قراراتي» section. Pure, shared by client and server. */
export const IMPACTS = [
  ["money", "فلوس"],
  ["customer", "زبون"],
  ["reputation", "سمعة"],
  ["deadline", "موعد"],
  ["other", "غيره"],
] as const;
export type Impact = (typeof IMPACTS)[number][0];
export const impactLabel = (k: string) => IMPACTS.find(([key]) => key === k)?.[1] ?? "غيره";
const impactFromText = (t: string): Impact => {
  const s = t.trim();
  for (const [key, ar] of IMPACTS) if (s.includes(ar) || s.toLowerCase() === key) return key;
  if (/دفع|ميزانية|خصم|سعر/.test(s)) return "money";
  return "other";
};

export interface ParsedDecision { body: string; impact: Impact; suggestion: string | null }

/**
 * Turns the lines a role writes under «قراراتي» into decisions. Each line that starts with "-", "*", "•" or "1." is one decision:
 *   - [ ] نعتمد كود خصم 10%؟ | التأثير: فلوس | الاقتراح: نبدأ بـ 7%
 * Lines without a list marker (headings, prose) are skipped. At most 30 per paste.
 */
export function parseDecisions(text: string): ParsedDecision[] {
  const out: ParsedDecision[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!/^([-*•]|\d+[.)])\s+/.test(line)) continue;
    const parts = line.replace(/^([-*•]|\d+[.)])\s+(\[[ xX]?\]\s*)?/, "").split("|").map((p) => p.trim());
    const body = parts[0]!.slice(0, 1000);
    if (!body) continue;
    const imp = parts.find((p) => /^التأثير/.test(p));
    const sug = parts.find((p) => /^الاقتراح/.test(p));
    out.push({
      body,
      impact: imp ? impactFromText(imp.replace(/^التأثير\s*:?\s*/, "")) : "other",
      suggestion: sug ? sug.replace(/^الاقتراح\s*:?\s*/, "").slice(0, 1000) || null : null,
    });
    if (out.length === 30) break;
  }
  return out;
}
