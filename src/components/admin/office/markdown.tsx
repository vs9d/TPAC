/** Just enough Markdown for the office texts (headings, lists, tables, quotes, code blocks, **bold**), rendered as React elements. */
import { Fragment } from "react";

function inline(s: string) {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong>
      : p.startsWith("`") && p.endsWith("`") ? <code key={i}>{p.slice(1, -1)}</code>
        : <Fragment key={i}>{p}</Fragment>);
}

export function Markdown({ src }: { src: string }) {
  const L = src.split("\n");
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < L.length) {
    const l = L[i]!;
    const k = out.length;
    if (l.startsWith("```")) {
      const b: string[] = []; i++;
      while (i < L.length && !L[i]!.startsWith("```")) b.push(L[i++]!);
      i++;
      out.push(<pre key={k} className="my-2 whitespace-pre-wrap rounded-lg bg-bone p-2.5 font-[inherit] text-sm">{b.join("\n")}</pre>);
      continue;
    }
    if (l.startsWith("|")) {
      const rows: string[] = [];
      while (i < L.length && L[i]!.startsWith("|")) rows.push(L[i++]!);
      const cells = rows.filter((r) => !/^\|[\s|:-]+\|$/.test(r)).map((r) => r.slice(1, -1).split("|").map((c) => c.trim()));
      out.push(
        <div key={k} className="my-2 overflow-x-auto">
          <table className="border-collapse text-sm">
            <tbody>{cells.map((r, ri) => <tr key={ri}>{r.map((c, ci) => ri ? <td key={ci} className="border border-line px-2 py-1 align-top">{inline(c)}</td> : <th key={ci} className="border border-line bg-bone px-2 py-1 text-start">{inline(c)}</th>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*([-*]|\d+\.) /.test(l)) {
      const items: string[] = [];
      while (i < L.length && /^\s*([-*]|\d+\.) /.test(L[i]!)) items.push(L[i++]!.replace(/^\s*([-*]|\d+\.) /, ""));
      out.push(<ul key={k} className="my-1 list-disc space-y-0.5 ps-5 text-sm">{items.map((x, xi) => <li key={xi}>{inline(x)}</li>)}</ul>);
      continue;
    }
    i++;
    if (l.startsWith("> ")) out.push(<blockquote key={k} className="my-2 border-s-[3px] border-amber ps-3 text-sm text-mute">{inline(l.slice(2))}</blockquote>);
    else if (l.startsWith("# ")) continue;
    else if (l.startsWith("## ")) out.push(<h4 key={k} className="mb-1 mt-4 font-[family-name:var(--font-display)] text-base font-bold">{inline(l.slice(3))}</h4>);
    else if (l.startsWith("### ")) out.push(<h5 key={k} className="mb-1 mt-3 text-sm font-bold">{inline(l.slice(4))}</h5>);
    else if (l.trim() && l.trim() !== "---") out.push(<p key={k} className="my-1.5 text-sm">{inline(l)}</p>);
  }
  return <div>{out}</div>;
}
