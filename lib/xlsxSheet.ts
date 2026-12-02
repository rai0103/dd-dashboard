// xlsxのワークシートXMLを、行・セル単位で読み書きする小さな道具（書式・数式・配列数式・共有数式をそのまま保つため、XMLを直接扱う）。
// 列のコピー（Excelで列をコピーして右に貼るのと同じ：相対参照だけずらす）と、セルの値・数式の書き換えに使う。
// importは外部依存なしのため、`node --test` から直接実行できる。

export const colToNum = (s: string): number => { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n; };
export const numToCol = (n: number): string => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
export const splitRef = (ref: string): { col: number; row: number } => { const m = /^([A-Z]+)(\d+)$/.exec(ref)!; return { col: colToNum(m[1]), row: Number(m[2]) }; };

/**
 * 数式の相対参照をずらす（$の付いた行・列はそのまま）。シート名つき（TOTAL指標!BZ19）・範囲（B5:BZ5）にも対応。
 * 文字列リテラル（"..."）の中と、関数名（LOG10( 等）は対象外。数式はXMLのまま（&lt; などを含んだまま）でよい。
 */
export function shiftFormula(f: string, dCol: number, dRow = 0): string {
  return f.split(/("[^"]*")/).map((part, i) => (i % 2 === 1 ? part : part.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/g, (m, cAbs, col, rAbs, row, off, all) => {
    const prev = off > 0 ? all[off - 1] : "";
    if (/[A-Za-z0-9_.]/.test(prev)) return m;
    const c = cAbs ? col : numToCol(colToNum(col) + dCol);
    const r = rAbs ? row : String(Number(row) + dRow);
    return `${cAbs}${c}${rAbs}${r}`;
  }))).join("");
}

export interface CellF { attrs: Record<string, string>; text: string | null }
export interface Cell { attrs: Record<string, string>; f: CellF | null; v: string | null; inner: string | null /* <is> など f/v 以外の中身 */ }
export interface Row { attrs: Record<string, string>; cells: Map<number, Cell> }
export interface Sheet { head: string; tail: string; rows: Map<number, Row> }

const parseAttrs = (s: string | undefined): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!s) return out;
  for (const m of s.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = m[2];
  return out;
};
const attrsStr = (a: Record<string, string>) => Object.entries(a).map(([k, v]) => ` ${k}="${v}"`).join("");

export function parseSheet(xml: string): Sheet {
  const a = xml.indexOf("<sheetData");
  const bOpenEnd = xml.indexOf(">", a);
  const selfClosing = xml[bOpenEnd - 1] === "/";
  const b = selfClosing ? bOpenEnd + 1 : xml.indexOf("</sheetData>") + "</sheetData>".length;
  const head = xml.slice(0, a), tail = xml.slice(b);
  const body = selfClosing ? "" : xml.slice(bOpenEnd + 1, b - "</sheetData>".length);
  const rows = new Map<number, Row>();
  for (const rm of body.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const attrs = parseAttrs(rm[1]);
    const r = Number(attrs.r);
    const cells = new Map<number, Cell>();
    for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ca = parseAttrs(cm[1]);
      const inner = cm[2] ?? "";
      const fm = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(inner);
      const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
      const rest = inner.replace(/<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/, "").replace(/<v>[\s\S]*?<\/v>/, "");
      cells.set(splitRef(ca.r).col, { attrs: ca, f: fm ? { attrs: parseAttrs(fm[1]), text: fm[2] ?? null } : null, v: vm ? vm[1] : null, inner: rest || null });
    }
    rows.set(r, { attrs, cells });
  }
  return { head, tail, rows };
}

export function serializeSheet(s: Sheet): string {
  const rows = [...s.rows.entries()].sort((x, y) => x[0] - y[0]).map(([r, row]) => {
    const cells = [...row.cells.entries()].sort((x, y) => x[0] - y[0]).map(([col, c]) => {
      const attrs = { ...c.attrs, r: `${numToCol(col)}${r}` };
      const f = c.f ? (c.f.text == null ? `<f${attrsStr(c.f.attrs)}/>` : `<f${attrsStr(c.f.attrs)}>${c.f.text}</f>`) : "";
      const v = c.v != null ? `<v>${c.v}</v>` : "";
      const body = f + v + (c.inner ?? "");
      // r を先頭にする（Excelの書き方に合わせる）
      const { r: rr, ...others } = attrs;
      return body ? `<c r="${rr}"${attrsStr(others)}>${body}</c>` : `<c r="${rr}"${attrsStr(others)}/>`;
    }).join("");
    const { r: _r, spans: _spans, ...ra } = row.attrs; // spans は書き換え後に合わなくなるので外す（無くても開ける）
    return `<row r="${r}"${attrsStr(ra)}>${cells}</row>`;
  }).join("");
  return `${s.head}<sheetData>${rows}</sheetData>${s.tail}`;
}

/** 共有数式の親（si → 親セルの位置と式） */
export function sharedMasters(s: Sheet): Map<string, { col: number; row: number; text: string }> {
  const out = new Map<string, { col: number; row: number; text: string }>();
  for (const [r, row] of s.rows) for (const [c, cell] of row.cells) {
    if (cell.f?.attrs.t === "shared" && cell.f.text != null && cell.f.attrs.si != null) out.set(cell.f.attrs.si, { col: c, row: r, text: cell.f.text });
  }
  return out;
}
/** セルの数式の中身（共有数式の子は親の式をずらして求める）。数式が無ければ null */
export function formulaOf(s: Sheet, masters: Map<string, { col: number; row: number; text: string }>, col: number, row: number): string | null {
  const cell = s.rows.get(row)?.cells.get(col);
  if (!cell?.f) return null;
  if (cell.f.text != null) return cell.f.text;
  const m = cell.f.attrs.si != null ? masters.get(cell.f.attrs.si) : null;
  return m ? shiftFormula(m.text, col - m.col, row - m.row) : null;
}

export const getCell = (s: Sheet, col: number, row: number): Cell | null => s.rows.get(row)?.cells.get(col) ?? null;
export function setCell(s: Sheet, col: number, row: number, cell: Cell): void {
  let r = s.rows.get(row);
  if (!r) { r = { attrs: { r: String(row) }, cells: new Map() }; s.rows.set(row, r); }
  r.cells.set(col, cell);
}
export function deleteCell(s: Sheet, col: number, row: number): void { s.rows.get(row)?.cells.delete(col); }

/** 数値を書く（数式があれば消して値だけにする）。style は元のセルの書式を使う */
export function numberCell(value: number, style?: string): Cell {
  return { attrs: style ? { s: style } : {}, f: null, v: String(value), inner: null };
}
/** 数式を書く（配列数式は array:true。cached はExcelが開くまでの表示用の値） */
export function formulaCell(text: string, cached: number | null, style?: string, opts: { array?: boolean; ref?: string; cm?: string } = {}): Cell {
  const attrs: Record<string, string> = {};
  if (style) attrs.s = style;
  if (opts.cm) attrs.cm = opts.cm;
  const fAttrs: Record<string, string> = opts.array ? { t: "array", ref: opts.ref ?? "" } : {};
  return { attrs, f: { attrs: fAttrs, text }, v: cached != null && Number.isFinite(cached) ? String(cached) : null, inner: null };
}

/** xlsx（Excel）の日付シリアル値 */
export const excelSerial = (iso: string): number => Math.round((Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) - Date.UTC(1899, 11, 30)) / 86400000);
export const isoFromSerial = (n: number): string => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10);
