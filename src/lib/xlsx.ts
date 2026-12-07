import { strToU8, zipSync } from "fflate";

/**
 * A minimal .xlsx file with no spreadsheet library: one visible sheet, plus optional hidden list sheet,
 * named ranges and dropdowns (data validation).
 * Text cells are stored as text (phone numbers keep their leading 0) and are never read as formulas.
 */
export type Cell = string | number | null | undefined;

export interface XlsxOptions {
  rtl?: boolean;
  widths?: number[];
  /** Columns (0-based) whose numbers show with thousands separators (#,##0). */
  thousands?: number[];
  /** A hidden sheet of lists, one array per column (A, B, C…). */
  lists?: { name: string; columns: string[][] };
  /** Workbook names, e.g. { name: "Governorates", ref: "Lists!$A$1:$A$19" }. */
  names?: { name: string; ref: string }[];
  /** Dropdowns on a column, from row 2 down to `toRow`. The formula is written for row 2 (relative refs move with the row). */
  validations?: { col: number; formula: string; title?: string; prompt?: string; strict?: boolean; toRow?: number }[];
}

const esc = (s: string) =>
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const colName = (i: number) => {
  let n = i + 1, s = "";
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
};

const XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
const NS = `xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"`;

function cell(v: Cell, r: number, c: number, style = 0) {
  const ref = `${colName(c)}${r}`;
  const s = style ? ` s="${style}"` : "";
  if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
  if (v === null || v === undefined || v === "") return `<c r="${ref}"${s}/>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
}

export function buildXlsx(sheetName: string, header: string[], rows: Cell[][], opts: XlsxOptions = {}): Uint8Array {
  const thousands = new Set(opts.thousands ?? []);
  const sheetRows = [
    `<row r="1">${header.map((h, c) => cell(h, 1, c, 1)).join("")}</row>`,
    ...rows.map((row, i) => `<row r="${i + 2}">${row.map((v, c) => cell(v, i + 2, c, thousands.has(c) ? 2 : 0)).join("")}</row>`),
  ].join("");
  const cols = opts.widths?.length ? `<cols>${opts.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const dv = opts.validations?.length
    ? `<dataValidations count="${opts.validations.length}">${opts.validations.map((v) => {
        const col = colName(v.col);
        const last = Math.max(v.toRow ?? 0, rows.length + 200);
        const msg = v.prompt ? ` showInputMessage="1" promptTitle="${esc(v.title ?? "")}" prompt="${esc(v.prompt)}"` : "";
        return `<dataValidation type="list" allowBlank="1"${v.strict === false ? "" : ' showErrorMessage="1"'}${msg} sqref="${col}2:${col}${last}"><formula1>${esc(v.formula)}</formula1></dataValidation>`;
      }).join("")}</dataValidations>`
    : "";
  const sheet = `${XML}<worksheet ${NS}><sheetViews><sheetView tabSelected="1" workbookViewId="0"${opts.rtl ? ' rightToLeft="1"' : ""}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${sheetRows}</sheetData>${dv}</worksheet>`;

  const lists = opts.lists;
  const listSheet = lists
    ? (() => {
        const height = Math.max(0, ...lists.columns.map((c) => c.length));
        const rs: string[] = [];
        for (let r = 0; r < height; r++) rs.push(`<row r="${r + 1}">${lists.columns.map((col, c) => (col[r] ? cell(col[r], r + 1, c) : "")).join("")}</row>`);
        return `${XML}<worksheet ${NS}><sheetData>${rs.join("")}</sheetData></worksheet>`;
      })()
    : null;

  const sheetTitle = (s: string) => esc(s.slice(0, 31).replace(/[\\/?*[\]:]/g, " "));
  const names = opts.names?.length ? `<definedNames>${opts.names.map((n) => `<definedName name="${esc(n.name)}">${esc(n.ref)}</definedName>`).join("")}</definedNames>` : "";
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${listSheet ? '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' : ""}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    "_rels/.rels": strToU8(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`${XML}<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetTitle(sheetName)}" sheetId="1" r:id="rId1"/>${lists ? `<sheet name="${sheetTitle(lists.name)}" sheetId="2" state="hidden" r:id="rId3"/>` : ""}</sheets>${names}</workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${lists ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' : ""}</Relationships>`),
    "xl/styles.xml": strToU8(`${XML}<styleSheet ${NS}><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDE9B8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    "xl/worksheets/sheet1.xml": strToU8(sheet),
  };
  if (listSheet) files["xl/worksheets/sheet2.xml"] = strToU8(listSheet);
  return zipSync(files, { level: 6 });
}
