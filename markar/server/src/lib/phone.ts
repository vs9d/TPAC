const AR_DIGITS: Record<string, string> = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

/** Normalises an Iraqi mobile number to E.164 (+9647XXXXXXXXX); returns null when invalid. */
export function normalizeIraqiPhone(input: string): string | null {
  if (!input) return null;
  let s = input.replace(/[٠-٩۰-۹]/g, (d) => AR_DIGITS[d] ?? d).replace(/[\s\-().]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("00")) s = s.slice(2);
  if (s.startsWith("964")) s = s.slice(3);
  if (s.startsWith("0")) s = s.slice(1);
  if (!/^7[3-9]\d{8}$/.test(s)) return null;
  return `+964${s}`;
}

export function maskPhone(p: string) {
  return p.length > 7 ? `${p.slice(0, 7)}•••${p.slice(-3)}` : p;
}
