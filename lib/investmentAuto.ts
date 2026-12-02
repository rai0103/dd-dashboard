// 投資収支Excelの自動更新：楽天証券の残高CSV・各証券会社のスクショ取り込みの値を「その月の月末の列」の入力値として覚えておき、
// 最後にアップロードされた投資収支Excel（ひな形）に、月の列を数式・書式ごと書き足した新しいExcelを作る。
// ダッシュボードの実績パフォーマンスは、この新しいExcelを通常のアップロードと同じ解析（parseInvestmentExcel）にかけて更新し、
// データ出力からは同じExcelをダウンロードできる（Excelで開くと自動で再計算される）。
//
// 列の足し方はExcelで「前月の列をコピーして右に貼る」のと同じ：相対参照だけずらし、定数（楽天銀行の現金・Coincheckの投資額・取り崩し等）は
// 前月の値を引き継ぎ、CSV・スクショで取れた項目だけ書き換える。数式の値はこのファイル内の計算機（xlsxFormula.ts）で計算して書き込む。
// importは外部依存なしのため、`node --test` から直接実行できる。
import { unzip, zip, textOf, bytesOf, type ZipEntries } from "./zipLite.ts";
import { parseSheet, serializeSheet, sharedMasters, formulaOf, getCell, setCell, deleteCell, shiftFormula, colToNum, numToCol, excelSerial, isoFromSerial, type Sheet, type Cell } from "./xlsxSheet.ts";
import { evaluateFormula, XlError } from "./xlsxFormula.ts";

// ---------------- 月の判定 ----------------
const monthEndOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // m: 1〜12
/** 取得日（YYYY-MM-DD）→ 入れる列の月末日。月初5日までは前月末（例：12/1〜12/5 → 11/30）、6日以降はその月の月末 */
export function monthColumnFor(asOf: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(asOf || "");
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  return d <= 5 ? monthEndOf(mo === 1 ? y - 1 : y, mo === 1 ? 12 : mo - 1) : monthEndOf(y, mo);
}

// ---------------- 入力項目 ----------------
// key → Sheet1のどのセクションの、どの行に入れるか（A列のラベルで探す。行番号には依存しない）
export const INPUT_FIELDS = [
  { key: "shin.total", section: "楽天証券(私）", label: "資産合計", name: "楽天（私）資産合計" },
  { key: "shin.pl", section: "楽天証券(私）", label: "評価損益", name: "楽天（私）評価損益" },
  { key: "shin.plChange", section: "楽天証券(私）", label: "評価損益（前月比）", name: "楽天（私）前月比" },
  { key: "shin.realized", section: "楽天証券(私）", label: "現実損益（売却益）", name: "楽天（私）実現損益" },
  { key: "shin.divJpy", section: "楽天証券(私）", label: "日本株配当/分配金（円）", name: "楽天（私）配当（円）" },
  { key: "shin.divUsd", section: "楽天証券(私）", label: "（外貨/＄）", name: "楽天（私）配当（外貨）" },
  { key: "shin.usdJpy", section: "楽天証券(私）", label: "為替（ドル円）", name: "ドル円" },
  { key: "shin.cash", section: "楽天証券(私）", label: "預り金（資産合計に含む）", name: "楽天（私）預り金" },
  { key: "saki.total", section: "楽天証券(妻）", label: "資産合計", name: "楽天（妻）資産合計" },
  { key: "saki.pl", section: "楽天証券(妻）", label: "評価損益", name: "楽天（妻）評価損益" },
  { key: "saki.plChange", section: "楽天証券(妻）", label: "評価損益（前月比）", name: "楽天（妻）前月比" },
  { key: "saki.realized", section: "楽天証券(妻）", label: "現実損益（売却益）", name: "楽天（妻）実現損益" },
  { key: "saki.divJpy", section: "楽天証券(妻）", label: "日本株配当/分配金（円）", name: "楽天（妻）配当（円）" },
  { key: "saki.divUsd", section: "楽天証券(妻）", label: "（外貨/＄）", name: "楽天（妻）配当（外貨）" },
  { key: "saki.cash", section: "楽天証券(妻）", label: "預り金（資産合計に含む）", name: "楽天（妻）預り金" },
  { key: "bank.shin", section: "現金", label: "現金（楽天銀行）私", name: "楽天銀行（私）" },
  { key: "bank.saki", section: "現金", label: "現金（楽天銀行）妻", name: "楽天銀行（妻）" },
  { key: "coin.cost", section: "仮想通貨", label: "投資額", name: "Coincheck 投資額" },
  { key: "coin.value", section: "仮想通貨", label: "評価額", name: "Coincheck 評価額" },
  { key: "ideco.value", section: "ideco", label: "資産評価額", name: "iDeCo 資産評価額" },
  { key: "ideco.pl", section: "ideco", label: "評価損益", name: "iDeCo 評価損益" },
  { key: "moomoo.value", section: "moomoo証券", label: "資産評価額", name: "moomoo 資産評価額" },
  { key: "moomoo.pl", section: "moomoo証券", label: "評価損益", name: "moomoo 評価損益" },
  { key: "daiwa.value", section: "大和コネクト証券", label: "資産評価額", name: "大和 資産評価額" },
  { key: "daiwa.pl", section: "大和コネクト証券", label: "評価損益", name: "大和 評価損益" },
  { key: "fire.withdrawal", section: "FREトライアル", label: "取り崩し", name: "FIRE 取り崩し" },
] as const;
export type InputKey = (typeof INPUT_FIELDS)[number]["key"];
export type SourceKey = "rakuten:shin" | "rakuten:saki" | "coincheck" | "ideco" | "moomoo" | "daiwa" | "manual";
/** 1か月分の入力（CSV・スクショ・手入力で取れた項目だけ。無い項目は前月の値を引き継ぐ） */
export interface MonthInput { date: string; values: Partial<Record<InputKey, number>>; sources: Partial<Record<SourceKey, { asOf: string | null; at: string }>> }
export type MonthInputs = Record<string, MonthInput>; // 月末日 → 入力

/** 取り込んだ値を、その月の入力に足す（同じ項目は新しい値で上書き） */
export function mergeMonthInput(all: MonthInputs | null | undefined, monthEnd: string, values: Partial<Record<InputKey, number>>, source: SourceKey, asOf: string | null, now = new Date()): MonthInputs {
  const cur = all?.[monthEnd] ?? { date: monthEnd, values: {}, sources: {} };
  const clean: Partial<Record<InputKey, number>> = {};
  for (const [k, v] of Object.entries(values)) if (typeof v === "number" && Number.isFinite(v)) clean[k as InputKey] = v;
  return { ...(all ?? {}), [monthEnd]: { date: monthEnd, values: { ...cur.values, ...clean }, sources: { ...cur.sources, [source]: { asOf, at: now.toISOString() } } } };
}

// ---------------- 楽天証券の残高CSV（■資産合計欄） ----------------
export interface RakutenSummary { total: number | null; pl: number | null; monthChange: number | null; realized: number | null; divJpy: number | null; divUsd: number | null; cash: number | null; bank: number | null; usdJpy: number | null }
const splitCsv = (line: string): string[] => { const out: string[] = []; let cur = "", q = false; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; } else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map((s) => s.trim()); };
const yenNum = (s: string | undefined): number | null => { if (s == null) return null; const t = s.replace(/[,+円\s]|USD/g, ""); if (t === "" || t === "-" || t === "—" || !/\d/.test(t)) return null; const n = Number(t); return Number.isFinite(n) ? n : null; };
/** 楽天証券の残高CSV（assetbalance）の「■資産合計欄」と、米国株の行から求めたドル円 */
export function parseRakutenSummary(text: string): RakutenSummary | null {
  const lines = text.split(/\r?\n/);
  let hdr: string[] | null = null;
  const out: RakutenSummary = { total: null, pl: null, monthChange: null, realized: null, divJpy: null, divUsd: null, cash: null, bank: null, usdJpy: null };
  let detailHdr: string[] | null = null, yen = 0, usd = 0;
  for (const line of lines) {
    const c = splitCsv(line);
    if (!hdr && c.includes("時価評価額[円]") && c.includes("実現損益[円]")) { hdr = c; continue; }
    if (hdr && c[0] === "資産合計") {
      const at = (label: string) => yenNum(c[hdr!.indexOf(label)]);
      out.total = at("時価評価額[円]"); out.monthChange = at("前月比[円]"); out.pl = at("評価損益[円]"); out.realized = at("実現損益[円]");
      out.divJpy = at("配当・分配金[円貨]"); out.divUsd = at("配当・分配金[外貨]");
    }
    if (c[0] === "預り金合計") out.cash = yenNum(c[1]);
    if (c[0] === "楽天銀行普通預金残高") out.bank = yenNum(c[1]);
    if (c.includes("時価評価額[外貨]") && c.includes("銘柄")) { detailHdr = c; continue; }
    if (detailHdr) {
      const fx = c[detailHdr.indexOf("時価評価額[外貨]")] ?? "";
      if (/USD/.test(fx)) { const y = yenNum(c[detailHdr.indexOf("時価評価額[円]")]), u = yenNum(fx); if (y && u) { yen += y; usd += u; } }
    }
  }
  if (out.total == null) return null;
  if (usd > 0) out.usdJpy = Math.round((yen / usd) * 100) / 100;
  return out;
}
export function rakutenInputs(owner: "shin" | "saki", s: RakutenSummary): Partial<Record<InputKey, number>> {
  const v: Record<string, number | null> = {
    [`${owner}.total`]: s.total, [`${owner}.pl`]: s.pl, [`${owner}.plChange`]: s.monthChange, [`${owner}.realized`]: s.realized,
    [`${owner}.divJpy`]: s.divJpy, [`${owner}.divUsd`]: s.divUsd, [`${owner}.cash`]: s.cash, [`bank.${owner}`]: s.bank,
  };
  if (owner === "shin") v["shin.usdJpy"] = s.usdJpy;
  const out: Partial<Record<InputKey, number>> = {};
  for (const [k, x] of Object.entries(v)) if (x != null) out[k as InputKey] = x;
  return out;
}
/** スクショ取り込み（broker_summaries の1件）→ 入力値 */
export function brokerInputs(brokerKey: string, s: { screenTotal: number | null; totalValue: number; unrealizedPl: number | null }): Partial<Record<InputKey, number>> {
  const value = s.screenTotal ?? s.totalValue;
  const out: Partial<Record<InputKey, number>> = {};
  const pre = brokerKey === "coincheck" ? "coin" : brokerKey;
  if (!["coin", "ideco", "moomoo", "daiwa"].includes(pre)) return out;
  if (value != null && Number.isFinite(value)) out[`${pre}.value` as InputKey] = Math.round(value);
  if (pre !== "coin" && s.unrealizedPl != null && Number.isFinite(s.unrealizedPl)) out[`${pre}.pl` as InputKey] = Math.round(s.unrealizedPl);
  return out;
}

// ---------------- ひな形（Excel）の読み込み ----------------
const norm = (s: string) => s.normalize("NFKC").replace(/\s+/g, "").replace(/[()（）]/g, (ch) => (ch === "（" || ch === "(" ? "(" : ")")).toLowerCase();
function decodeXml(s: string) { return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&"); }
function sharedStrings(entries: ZipEntries): string[] {
  const x = entries.get("xl/sharedStrings.xml");
  if (!x) return [];
  return [...textOf(x).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => decodeXml(m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").replace(/<[^>]+>/g, "")));
}
function sheetPaths(entries: ZipEntries): Record<string, string> {
  const wb = textOf(entries.get("xl/workbook.xml")!);
  const rels = textOf(entries.get("xl/_rels/workbook.xml.rels")!);
  const relMap = new Map([...rels.matchAll(/<Relationship\b[^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  for (const m of rels.matchAll(/<Relationship\b[^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"/g)) relMap.set(m[2], m[1]);
  const out: Record<string, string> = {};
  for (const m of wb.matchAll(/<sheet\b[^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"/g)) {
    const t = relMap.get(m[2]);
    if (t) out[decodeXml(m[1])] = t.startsWith("/") ? t.slice(1) : `xl/${t.replace(/^\.\//, "")}`;
  }
  return out;
}

const MAIN = "Sheet1", TOTAL = "TOTAL指標", XIRR = "XIRR計算";

interface Book { entries: ZipEntries; strings: string[]; paths: Record<string, string>; sheets: Record<string, Sheet> }
async function openBook(bytes: ArrayBuffer | Uint8Array): Promise<Book> {
  const entries = await unzip(bytes);
  const paths = sheetPaths(entries);
  const sheets: Record<string, Sheet> = {};
  for (const name of [MAIN, TOTAL, XIRR]) if (paths[name] && entries.get(paths[name])) sheets[name] = parseSheet(textOf(entries.get(paths[name])!));
  if (!sheets[MAIN]) throw new Error("ひな形のExcelに「Sheet1」が見つかりません。");
  return { entries, strings: sharedStrings(entries), paths, sheets };
}

function cellText(book: Book, c: Cell | null): string {
  if (!c) return "";
  if (c.attrs.t === "s" && c.v != null) return book.strings[Number(c.v)] ?? "";
  if (c.attrs.t === "inlineStr" && c.inner) return decodeXml(c.inner.replace(/<[^>]+>/g, ""));
  return c.v ?? "";
}
/** 値・数式のあるセルか（書式だけの空セルは false） */
const hasContent = (c: Cell | null | undefined): boolean => !!c && (c.v != null || !!c.f || !!c.inner);
function cellNumber(c: Cell | null): number | null {
  if (!c || c.v == null || c.attrs.t === "s" || c.attrs.t === "str" || c.attrs.t === "e" || c.attrs.t === "inlineStr") return null;
  const n = Number(c.v);
  return Number.isFinite(n) ? n : null;
}

/** Sheet1の1行目の日付が並ぶ列（2列目から、日付が途切れるまで） */
function dateColumns(sheet: Sheet): { col: number; date: string }[] {
  const out: { col: number; date: string }[] = [];
  for (let c = 2; ; c++) {
    const n = cellNumber(getCell(sheet, c, 1));
    if (n == null || n < 20000 || n > 80000) break;
    out.push({ col: c, date: isoFromSerial(n) });
  }
  return out;
}

const SECTION_NAMES = ["楽天証券(私）", "楽天証券(妻）", "仮想通貨", "金", "現金", "ideco", "moomoo証券", "大和コネクト証券", "TOTAL", "FREトライアル"];
/** A列のラベルから行を探す（セクションの見出し行の下〜次の見出しの手前） */
function rowLocator(book: Book, sheet: Sheet) {
  const labels: { row: number; key: string }[] = [];
  for (const [r, row] of sheet.rows) { const t = cellText(book, row.cells.get(1) ?? null); if (t) labels.push({ row: r, key: norm(t) }); }
  labels.sort((a, b) => a.row - b.row);
  const isSection = (key: string, s: string) => (s === "FREトライアル" ? key.startsWith(norm(s)) || key.startsWith(norm("FIREトライアル")) : key === norm(s));
  const sectionRows = labels.filter((l) => SECTION_NAMES.some((s) => isSection(l.key, s)));
  return (section: string, label: string): number | null => {
    const s = sectionRows.find((x) => isSection(x.key, section));
    if (!s) return null;
    const next = sectionRows.find((x) => x.row > s.row)?.row ?? Infinity;
    const want = norm(label);
    if (section === "FREトライアル") { const hit = labels.find((l) => l.row > s.row && l.row < s.row + 10 && l.key.startsWith(want)); return hit?.row ?? null; }
    const hit = labels.find((l) => l.row > s.row && l.row < next && (l.key === want || l.key.startsWith(want)));
    return hit?.row ?? null;
  };
}
const findLabelRow = (book: Book, sheet: Sheet, prefix: string, after = 0): number | null => {
  const want = norm(prefix);
  const rows = [...sheet.rows.keys()].filter((r) => r > after).sort((a, b) => a - b);
  for (const r of rows) if (norm(cellText(book, getCell(sheet, 1, r))).startsWith(want)) return r;
  return null;
};

// ---------------- 列の追加・値の計算 ----------------
type Dirty = Set<string>; // "シート名|列|行"
const dk = (sheet: string, col: number, row: number) => `${sheet}|${col}|${row}`;

/** 列 from のセルを列 to にコピーする（相対参照をずらす。共有数式は展開して通常の数式に。定数はそのまま＝前月の値を引き継ぐ） */
function copyColumnCells(book: Book, name: string, from: number, to: number, rows: number[], dirty: Dirty, keepExisting = true, skipRows: Set<number> = new Set()) {
  const sheet = book.sheets[name];
  const masters = sharedMasters(sheet);
  for (const r of rows) {
    if (skipRows.has(r)) continue;
    const src = getCell(sheet, from, r);
    if (!src) continue;
    if (keepExisting && hasContent(getCell(sheet, to, r))) continue;
    const f = formulaOf(sheet, masters, from, r);
    const attrs = { ...src.attrs };
    delete attrs.r;
    if (f != null) {
      const shifted = shiftFormula(f, to - from);
      const isArray = src.f?.attrs.t === "array";
      setCell(sheet, to, r, { attrs: { ...attrs, ...(attrs.t === "str" || attrs.t === "e" ? {} : {}) }, f: { attrs: isArray ? { t: "array", ref: `${numToCol(to)}${r}` } : {}, text: shifted }, v: src.v, inner: null });
      dirty.add(dk(name, to, r));
    } else {
      setCell(sheet, to, r, { attrs, f: null, v: src.v, inner: src.inner });
    }
  }
}
/** 列 col の、他シートへの参照（TOTAL指標!XX19 等）の列を col にそろえる（ひな形の参照ずれを直す） */
function alignCrossSheetRefs(book: Book, name: string, col: number, rows: number[], targets: string[]) {
  const sheet = book.sheets[name];
  const L = numToCol(col);
  for (const r of rows) {
    const c = getCell(sheet, col, r);
    if (!c?.f?.text) continue;
    let t = c.f.text;
    // 新しい列より右（未来の列）を指している参照だけを、この列にそろえる（前の列を参照する式＝前月比などはそのまま）
    for (const tg of targets) t = t.replace(new RegExp(`(${tg}!)([A-Z]{1,3})(\\d+)`, "g"), (m, p, cl, row) => (colToNum(cl) > col ? `${p}${L}${row}` : m));
    c.f.text = t;
  }
}

function setNumber(book: Book, name: string, col: number, row: number, value: number, styleFrom?: Cell | null) {
  const sheet = book.sheets[name];
  const cur = getCell(sheet, col, row);
  // 書式だけの空セルなら、前の列（styleFrom）の書式を使う（日付などの表示形式を合わせる）
  const s = (hasContent(cur) ? cur?.attrs.s : undefined) ?? styleFrom?.attrs.s ?? cur?.attrs.s;
  setCell(sheet, col, row, { attrs: s ? { s } : {}, f: null, v: String(value), inner: null });
}

/** 数式の値を計算して書き込む（dirty のセル。参照先も dirty なら先に計算する） */
function recalc(book: Book, dirty: Dirty) {
  const memo = new Map<string, number | string | boolean | null>();
  const inProgress = new Set<string>();
  const sheetNames = Object.keys(book.sheets);
  const mastersOf = new Map<string, ReturnType<typeof sharedMasters>>();
  const masters = (name: string) => { if (!mastersOf.has(name)) mastersOf.set(name, sharedMasters(book.sheets[name])); return mastersOf.get(name)!; };
  const get = (sheet: string, col: number, row: number): number | string | boolean | null => {
    const name = sheetNames.find((n) => n === sheet) ?? sheet;
    const s = book.sheets[name];
    if (!s) throw new XlError("#REF!");
    const key = dk(name, col, row);
    if (memo.has(key)) return memo.get(key)!;
    const c = getCell(s, col, row);
    if (dirty.has(key) && c?.f) {
      if (inProgress.has(key)) throw new XlError("#CIRC!");
      inProgress.add(key);
      let v: number | string | boolean | null = null;
      try {
        const f = formulaOf(s, masters(name), col, row) ?? "";
        const r = evaluateFormula(f, { get, sheet: name, col, row });
        v = Array.isArray(r) ? (r[0] as any) ?? null : (r as any);
        if (v == null) v = 0; // 空のセルを参照する式はExcelでは0になる
        if (typeof v === "number" && !Number.isFinite(v)) throw new XlError("#NUM!");
      } catch (e) {
        if (!(e instanceof XlError)) throw e;
        inProgress.delete(key);
        if (e.code === "#NAME?" || e.code === "#CIRC!") {
          // この計算機で扱えない式：ひな形の値をそのまま残す（Excelで開くと再計算される）
          const keep = c.v != null && c.attrs.t !== "s" && c.attrs.t !== "str" && c.attrs.t !== "e" ? Number(c.v) : null;
          memo.set(key, Number.isFinite(keep as number) ? keep : null);
          return memo.get(key)!;
        }
        memo.set(key, null);
        c.v = e.code; c.attrs.t = "e";
        throw e;
      }
      inProgress.delete(key);
      memo.set(key, v);
      if (typeof v === "number") { c.v = String(v); if (c.attrs.t === "e" || c.attrs.t === "str" || c.attrs.t === "b") delete c.attrs.t; }
      else if (typeof v === "boolean") { c.v = v ? "1" : "0"; c.attrs.t = "b"; }
      else if (typeof v === "string") { c.v = v.replace(/&/g, "&amp;").replace(/</g, "&lt;"); c.attrs.t = "str"; }
      else { c.v = null; }
      return v;
    }
    if (!c) return null;
    if (c.attrs.t === "s") return book.strings[Number(c.v)] ?? "";
    if (c.attrs.t === "str") return c.v ?? "";
    if (c.attrs.t === "b") return c.v === "1";
    if (c.attrs.t === "e") throw new XlError(c.v ?? "#N/A");
    if (c.v == null) return null;
    const n = Number(c.v);
    return Number.isFinite(n) ? n : null;
  };
  for (const key of dirty) {
    const [name, col, row] = key.split("|");
    try { get(name, Number(col), Number(row)); } catch (e) { if (!(e instanceof XlError)) throw e; }
  }
}

export interface BuildResult { bytes: Uint8Array; added: string[]; updated: string[]; skipped: string[]; lastDate: string | null; xirrExpanded?: boolean }

/**
 * ひな形のExcelに、月ごとの入力を反映した列を書き足す（ひな形の最後の月と同じ月は、その列を書き換える）。
 * 月はひな形の最後の月より後のものだけを、古い順に足す。
 */
export async function buildInvestmentWorkbook(template: ArrayBuffer | Uint8Array, inputs: MonthInputs): Promise<BuildResult> {
  const book = await openBook(template);
  const main = book.sheets[MAIN];
  const cols = dateColumns(main);
  if (!cols.length) throw new Error("ひな形のExcelのSheet1・1行目に日付の列が見つかりません。");
  const locate = rowLocator(book, main);
  const fieldRows = new Map<InputKey, number>();
  for (const f of INPUT_FIELDS) { const r = locate(f.section, f.label); if (r != null) fieldRows.set(f.key, r); }
  const planRow = findLabelRow(book, main, "計画") ?? findLabelRow(book, main, "計 画") ?? Infinity;
  const fireRow = findLabelRow(book, main, "FREトライアル") ?? findLabelRow(book, main, "FIREトライアル");
  const bonusRow = fireRow != null ? findLabelRow(book, main, "ボーナス", fireRow) : null;
  const added: string[] = [], updated: string[] = [], skipped: string[] = [];
  const dirty: Dirty = new Set();
  let last = cols[cols.length - 1];
  const totalSheet = book.sheets[TOTAL], xirrSheet = book.sheets[XIRR];
  const totalDateRow = totalSheet ? (findLabelRow(book, totalSheet, "日付") ?? 1) : null;
  const totalSummaryRow = totalSheet ? findLabelRow(book, totalSheet, "【最新時点サマリー】") : null;

  const months = Object.values(inputs).filter((m) => m && /^\d{4}-\d{2}-\d{2}$/.test(m.date)).sort((a, b) => a.date.localeCompare(b.date));
  // XIRR計算シート：入金の行が足りなければ（ひな形は75回分まで）、列数＋余裕のある行数で作り直す
  const origLastCol = last.col;
  const finalCols = cols.length + months.filter((m) => m.date > last.date).length;
  const xirrRebuilt = xirrSheet ? ensureXirrCapacity(book, finalCols, cols[cols.length - 1].col, dirty) : false;
  for (const m of months) {
    if (m.date < last.date) { skipped.push(m.date); continue; }
    let col = last.col;
    if (m.date > last.date) {
      col = last.col + 1;
      // 右側にある「前月比・前年末比」などの集計列（日付の行より下）を1列右へずらす
      shiftRightBlocks(book, col, m.date, planRow);
      const rows = [...main.rows.keys()].filter((r) => r < planRow).sort((a, b) => a - b);
      // FIREトライアルの月初日・取り崩し・ボーナスの行はコピーしない（prefillFireで月に合わせて書く）
      const fireRows = new Set([fireRow, fieldRows.get("fire.withdrawal"), bonusRow, bonusRow != null ? bonusRow + 1 : null].filter((x): x is number => x != null));
      copyColumnCells(book, MAIN, last.col, col, rows, dirty, true, fireRows);
      setNumber(book, MAIN, col, 1, excelSerial(m.date), getCell(main, last.col, 1));
      alignCrossSheetRefs(book, MAIN, col, rows, [TOTAL, XIRR]);
      for (const r of rows) if (getCell(main, col, r)?.f) dirty.add(dk(MAIN, col, r));
      if (totalSheet && totalDateRow != null) {
        const tRows = [...totalSheet.rows.keys()].filter((r) => r >= totalDateRow && (totalSummaryRow == null || r < totalSummaryRow)).sort((a, b) => a - b);
        copyColumnCells(book, TOTAL, last.col, col, tRows, dirty, false);
        alignCrossSheetRefs(book, TOTAL, col, tRows, [MAIN, XIRR]);
      }
      if (xirrSheet) {
        const xRows = [...xirrSheet.rows.keys()].sort((a, b) => a - b);
        copyColumnCells(book, XIRR, last.col, col, xRows, dirty, false);
        alignCrossSheetRefs(book, XIRR, col, xRows, [TOTAL]);
      }
      // FIREトライアル：翌月の列に月初日・取り崩しを用意しておく（ひな形と同じ書き方）
      if (fireRow != null) prefillFire(book, col, m.date, fireRow, fieldRows.get("fire.withdrawal") ?? null, bonusRow, dirty);
      // ⑥将来の計画・実績の「総資産（時点/年末）」をこの列に向ける
      pointPlanActual(book, col, m.date, planRow, dirty);
      added.push(m.date);
      last = { col, date: m.date };
    } else {
      updated.push(m.date);
      pointPlanActual(book, col, m.date, planRow, dirty);
      for (const name of [MAIN, TOTAL, XIRR]) {
        const s = book.sheets[name];
        if (!s) continue;
        for (const [r, row] of s.rows) if (row.cells.get(col)?.f) dirty.add(dk(name, col, r));
      }
    }
    for (const [k, v] of Object.entries(m.values)) {
      const r = fieldRows.get(k as InputKey);
      if (r == null || typeof v !== "number") continue;
      const cur = getCell(main, col, r);
      if (cur?.f) continue; // ひな形で数式の行（例：妻の為替＝私の為替）は書き換えない
      setNumber(book, MAIN, col, r, v, getCell(main, col - 1, r));
    }
  }
  if (!added.length && !updated.length && !xirrRebuilt) return { bytes: template instanceof Uint8Array ? template : new Uint8Array(template), added, updated, skipped, lastDate: last.date, xirrExpanded: false };

  // 暦年別リターン：新しい年の列を足したら、その年の行を前の年の行から作る（例：2027年1月の列を足したら2027年の行）
  if (totalSheet && totalSummaryRow != null) addCalendarYearRow(book, Number(last.date.slice(0, 4)), totalSummaryRow, dirty);
  // 最新時点サマリー・前月比などの、列を参照する固定セルも計算し直す
  if (totalSheet && totalSummaryRow != null) {
    for (const [r, row] of totalSheet.rows) {
      if (r <= totalSummaryRow) continue;
      for (const [c, cell] of row.cells) if (cell.f) {
        // 「…$B$1:$BX$1…」のように途中の列で止まっている範囲は、新しい列まで届くよう広げる（サマリー欄のみ）
        if (cell.f.text && r < totalSummaryRow + 15) cell.f.text = cell.f.text.replace(/(\$B\$\d+:\$)([A-Z]{1,3})(\$\d+)/g, (mm, a, cl, b) => (colToNum(cl) < last.col ? `${a}BXX${b}` : mm));
        dirty.add(dk(TOTAL, c, r));
      }
    }
  }
  for (const [r, row] of main.rows) for (const [c, cell] of row.cells) if (cell.f && (c > last.col || r >= planRow)) dirty.add(dk(MAIN, c, r));
  recalc(book, dirty);

  // 列幅：日付の列まで掛かっている幅の指定を、足した列まで延ばす
  if (last.col > origLastCol) {
    for (const name of [MAIN, TOTAL, XIRR]) {
      const sh = book.sheets[name];
      if (sh) sh.head = sh.head.replace(/<col\b([^>]*?)min="(\d+)"([^>]*?)max="(\d+)"/g, (m0, a, mn, b, mx) => (Number(mx) >= origLastCol && Number(mx) < last.col && Number(mn) <= origLastCol ? `<col${a}min="${mn}"${b}max="${last.col}"` : m0));
    }
  }
  // 書き出し：シートXML・寸法・calcChain（削除）・再計算フラグ
  for (const name of [MAIN, TOTAL, XIRR]) {
    const s = book.sheets[name];
    if (!s) continue;
    let maxCol = 1, maxRow = 1;
    for (const [r, row] of s.rows) { maxRow = Math.max(maxRow, r); for (const c of row.cells.keys()) maxCol = Math.max(maxCol, c); }
    s.head = s.head.replace(/<dimension ref="[^"]*"\s*\/>/, `<dimension ref="A1:${numToCol(maxCol)}${maxRow}"/>`);
    book.entries.set(book.paths[name], bytesOf(serializeSheet(s)));
  }
  dropCalcChain(book.entries);
  const wbXml = textOf(book.entries.get("xl/workbook.xml")!);
  const wb2 = /<calcPr\b/.test(wbXml)
    ? wbXml.replace(/<calcPr\b([^>]*?)\/?>(?:<\/calcPr>)?/, (_m, a) => `<calcPr${a.replace(/\s*fullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"/>`)
    : wbXml.replace("</workbook>", '<calcPr fullCalcOnLoad="1"/></workbook>');
  book.entries.set("xl/workbook.xml", bytesOf(wb2));
  return { bytes: await zip(book.entries), added, updated, skipped, lastDate: last.date, xirrExpanded: xirrRebuilt };
}

function addCalendarYearRow(book: Book, year: number, summaryRow: number, dirty: Dirty) {
  const t = book.sheets[TOTAL];
  let header: number | null = null;
  for (const r of [...t.rows.keys()].filter((x) => x > summaryRow).sort((a, b) => a - b)) if (norm(cellText(book, getCell(t, 1, r))) === norm("年")) { header = r; break; }
  if (header == null) return;
  let lastRow = header, lastYear: number | null = null;
  for (let r = header + 1; ; r++) { const y = cellNumber(getCell(t, 1, r)); if (y == null || !Number.isInteger(y)) break; lastRow = r; lastYear = y; }
  if (lastYear == null || year <= lastYear) return;
  const masters = sharedMasters(t);
  for (let y = lastYear + 1, src = lastRow; y <= year; y++, src++) {
    const dst = src + 1;
    if (hasContent(getCell(t, 1, dst))) return; // 下に別の内容がある場合は足さない
    for (const [c, cell] of t.rows.get(src)?.cells ?? []) {
      const f = formulaOf(t, masters, c, src);
      const attrs: Record<string, string> = cell.attrs.s ? { s: cell.attrs.s } : {};
      if (c === 1) setCell(t, c, dst, { attrs, f: null, v: String(y), inner: null });
      else if (f != null) { setCell(t, c, dst, { attrs, f: { attrs: {}, text: shiftFormula(f, 0, 1) }, v: null, inner: null }); dirty.add(dk(TOTAL, c, dst)); }
      else if (cell.attrs.t === "s" || cell.attrs.t === "inlineStr") {
        // 備考（例：「2026年は最新日までのYTD」）は新しい年の行に移し、前の年の行は空にする
        const text = cellText(book, cell).replace(/\d{4}年/, `${y}年`);
        setCell(t, c, dst, { attrs: { ...attrs, t: "inlineStr" }, f: null, v: null, inner: `<is><t>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</t></is>` });
        setCell(t, c, src, { attrs, f: null, v: null, inner: null });
      }
    }
  }
}

/**
 * XIRR計算シートを、入金の行数に余裕を持たせて作り直す（ひな形は75回分の入金までしか式が無く、76回目以降の入金がXIRRに入らなかった）。
 * 各列＝その日時点までの入出金（TOTAL指標の期間純入金と入金日）と最後の総資産から XIRR を求める、という作りは同じ。
 * 使っていない行の日付は空（＝1900年）ではなくその列の日付にする（Excelは開始日より前の日付があるとXIRRがエラーになるため）。
 * 行が足りていれば何もしない（false）。作り直したら、参照しているTOTAL指標の行（XIRRの結果）も新しい行に向ける。
 */
const XIRR_MIN_ROWS = 240; // 月1回で20年分
function ensureXirrCapacity(book: Book, neededCols: number, dataLastCol: number, dirty: Dirty): boolean {
  const x = book.sheets[XIRR];
  const firstFlow = (() => { for (let r = 1; r < 50; r++) if (cellNumber(getCell(x, 1, r)) === 1) return r; return null; })();
  if (firstFlow == null) return false;
  let k = 0; while (cellNumber(getCell(x, 1, firstFlow + k)) === k + 1) k++;
  const masters = sharedMasters(x);
  const sample = formulaOf(x, masters, 2, firstFlow) ?? "";
  const narrow = /\$B\$\d+:\$BX\$\d+/.test(sample);
  if (k >= neededCols + 12 && !narrow) return false;
  const K = Math.max(XIRR_MIN_ROWS, Math.ceil((neededCols + 60) / 12) * 12);
  // 元の行の見出し・書式を控える
  const oldFinal = firstFlow + k; // 最後の総資産の行
  const labelRows = [...x.rows.keys()].filter((r) => r > oldFinal).sort((a, b) => a - b).filter((r) => hasContent(getCell(x, 1, r)));
  const dateHeadOld = labelRows.find((r) => cellNumber(getCell(x, 1, r)) == null) ?? oldFinal + 3; // 「▼ 日付」
  const firstDateOld = dateHeadOld + 1;
  const endDateOld = firstDateOld + k; // 「終点の日付」
  const resultOld = labelRows.filter((r) => cellNumber(getCell(x, 1, r)) == null && r > endDateOld)[0] ?? endDateOld + 3; // 「年率XIRR（結果）」
  const keep = (r: number) => ({ a: getCell(x, 1, r), style: getCell(x, 2, r)?.attrs.s });
  const flowS = keep(firstFlow), finalS = keep(oldFinal), headS = keep(dateHeadOld), dateS = keep(firstDateOld), endS = keep(endDateOld), resS = keep(resultOld);
  const lastCol = Math.max(...[...(x.rows.get(firstFlow - 2)?.cells.keys() ?? [2])]); // 日付（終点）の行の最後の列
  const colsUsed = Math.max(lastCol, dataLastCol);
  // 4行目より下を消して作り直す
  for (const r of [...x.rows.keys()]) if (r >= firstFlow) x.rows.delete(r);
  const F = firstFlow + K, H = F + 3, D1 = H + 1, E = H + K + 1, R = E + 3;
  const style = (s?: string) => (s ? { s } : {});
  const arr = (col: number, row: number, text: string, s?: string) => { setCell(x, col, row, { attrs: style(s), f: { attrs: { t: "array", ref: `${numToCol(col)}${row}` }, text }, v: null, inner: null }); dirty.add(dk(XIRR, col, row)); };
  const plain = (col: number, row: number, text: string, s?: string) => { setCell(x, col, row, { attrs: style(s), f: { attrs: {}, text }, v: null, inner: null }); dirty.add(dk(XIRR, col, row)); };
  const label = (row: number, c: Cell | null) => { if (c) setCell(x, 1, row, { ...c, attrs: { ...c.attrs }, f: null }); };
  for (let i = 1; i <= K; i++) {
    setCell(x, 1, firstFlow + i - 1, { attrs: style(flowS.a?.attrs.s), f: null, v: String(i), inner: null });
    setCell(x, 1, D1 + i - 1, { attrs: style(dateS.a?.attrs.s), f: null, v: String(i), inner: null });
  }
  label(F, finalS.a); label(H, headS.a); label(E, endS.a); label(R, resS.a);
  const noRow = firstFlow - 2; // 終点No.（COLUMN()-1）
  const dateRow = firstFlow - 3; // 日付（終点）
  for (let c = 2; c <= colsUsed; c++) {
    const L = numToCol(c);
    for (let i = 1; i <= K; i++) {
      const r = firstFlow + i - 1, rd = D1 + i - 1;
      arr(c, r, `IF($A${r}&lt;=${L}$${noRow},-INDEX(TOTAL指標!$B$5:$BXX$5,$A${r}),0)`, flowS.style);
      arr(c, rd, `IF($A${rd}&lt;=${L}$${noRow},INDEX(TOTAL指標!$B$12:$BXX$12,$A${rd}),${L}$${dateRow})`, dateS.style);
    }
    arr(c, F, `INDEX(TOTAL指標!$B$3:$BXX$3,${L}$${noRow})`, finalS.style);
    plain(c, E, `${L}${dateRow}`, endS.style);
    plain(c, R, `IFERROR(XIRR(${L}${firstFlow}:${L}${F},${L}${D1}:${L}${E},0.1),0)`, resS.style);
  }
  // TOTAL指標の「年率リターン（XIRR）」：XIRR計算!XX(旧結果行) → 新しい結果行。値も計算し直す
  const t = book.sheets[TOTAL];
  if (t) {
    const tm = sharedMasters(t);
    const changedRows = new Set<number>();
    for (const [r, row] of t.rows) for (const [c, cell] of row.cells) {
      const f = formulaOf(t, tm, c, r);
      if (!f || !f.includes(`${XIRR}!`)) continue;
      const nf = f.replace(new RegExp(`(${XIRR}!\\$?[A-Z]{1,3}\\$?)${resultOld}(?!\\d)`, "g"), `$1${R}`);
      cell.f = { attrs: {}, text: nf };
      dirty.add(dk(TOTAL, c, r));
      changedRows.add(r);
    }
    // この行を参照しているTOTAL指標・Sheet1のセルも計算し直す（サマリー・利回り）
    for (const r of changedRows) markDependents(book, TOTAL, r, dirty);
  }
  return true;
}
/** あるシートの行を参照している数式セル（同じシートの相対参照・他シートからの参照）を dirty にする */
function markDependents(book: Book, sheetName: string, row: number, dirty: Dirty) {
  const re = new RegExp(`(^|[^A-Za-z0-9_])\\$?[A-Z]{1,3}\\$?${row}(?!\\d)`);
  for (const name of [MAIN, TOTAL]) {
    const s = book.sheets[name];
    if (!s) continue;
    const ms = sharedMasters(s);
    for (const [r, rw] of s.rows) for (const [c, cell] of rw.cells) {
      if (!cell.f) continue;
      const f = formulaOf(s, ms, c, r) ?? "";
      const cross = name !== sheetName ? f.includes(`${sheetName}!`) && new RegExp(`${sheetName}!\\$?[A-Z]{1,3}\\$?${row}(?!\\d)`).test(f) : re.test(f.replace(/[^\s!]+![$A-Z0-9:]+/g, ""));
      if (cross) dirty.add(dk(name, c, r));
    }
  }
}

/** 新しい列の位置にある集計列（例：前月比・前年末比）を右へずらし、新しい列と比べる式にする */
function shiftRightBlocks(book: Book, col: number, monthEnd: string, planRow: number) {
  const main = book.sheets[MAIN];
  const cols = dateColumns(main);
  const occupiedRows = [...main.rows.keys()].filter((r) => r < planRow && hasContent(getCell(main, col, r)) && norm(cellText(book, getCell(main, col, r))).match(/前月比|前年末比/));
  for (const headRow of occupiedRows) {
    // 見出しの行から下へ、見出しの列にセルがある間をブロックとする
    let end = headRow;
    while (hasContent(getCell(main, col, end + 1))) end++;
    let maxC = col; while (hasContent(getCell(main, maxC + 1, headRow))) maxC++;
    for (let r = headRow; r <= end; r++) {
      for (let c = maxC; c >= col; c--) {
        const cell = getCell(main, c, r);
        if (!hasContent(cell)) continue;
        deleteCell(main, c, r);
        setCell(main, c + 1, r, cell!);
      }
    }
    // 前月比＝新しい列−前の列、前年末比＝新しい列−前年の最後の列
    const newDateCol = col, prevCol = col - 1;
    for (let c = col + 1; c <= maxC + 1; c++) {
      const h = norm(cellText(book, getCell(main, c, headRow)));
      const other = /前年末比/.test(h) ? null : /前月比/.test(h) ? prevCol : undefined;
      if (other === undefined) continue;
      for (let r = headRow + 1; r <= end; r++) {
        const cell = getCell(main, c, r);
        if (!cell?.f) continue;
        let base = other;
        if (base === null) {
          const y = Number(monthEnd.slice(0, 4));
          base = [...cols].reverse().find((x) => Number(x.date.slice(0, 4)) < y)?.col ?? null;
        }
        if (base == null) continue;
        cell.f = { attrs: {}, text: `${numToCol(newDateCol)}${r}-${numToCol(base)}${r}` };
      }
    }
  }
}

function prefillFire(book: Book, col: number, monthEnd: string, fireRow: number, withdrawalRow: number | null, bonusRow: number | null, dirty: Dirty) {
  const main = book.sheets[MAIN];
  const y = Number(monthEnd.slice(0, 4)), m = Number(monthEnd.slice(5, 7));
  const firstOf = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}-01`;
  const nextOf = (yy: number, mm: number) => (mm === 12 ? [yy + 1, 1] : [yy, mm + 1]);
  // 取り崩しの基本額：この行で最後に数値で入っている値（例：-400000）
  let baseW: number | null = null;
  if (withdrawalRow != null) for (let c = col - 1; c > 1 && baseW == null; c--) { const cell = getCell(main, c, withdrawalRow); if (cell && !cell.f) baseW = cellNumber(cell); }
  const fillMonth = (c: number, yy: number, mm: number) => {
    if (!hasContent(getCell(main, c, fireRow))) setNumber(book, MAIN, c, fireRow, excelSerial(firstOf(yy, mm)), getCell(main, c - 1, fireRow));
    if (withdrawalRow != null && baseW != null && !hasContent(getCell(main, c, withdrawalRow))) {
      const style = getCell(main, c - 1, withdrawalRow)?.attrs.s;
      // ボーナス月（6・12月）の翌月は、ボーナス分も取り崩す（ひな形の7月の列と同じ書き方：=-400000-6月のボーナス）
      if ((mm === 1 || mm === 7) && bonusRow != null) {
        setCell(main, c, withdrawalRow, { attrs: style ? { s: style } : {}, f: { attrs: {}, text: `${baseW}-${numToCol(c - 1)}${bonusRow + 1}` }, v: null, inner: null });
        dirty.add(dk(MAIN, c, withdrawalRow));
      } else setNumber(book, MAIN, c, withdrawalRow, baseW, getCell(main, c - 1, withdrawalRow));
    }
    if (bonusRow != null && (mm === 6 || mm === 12) && !hasContent(getCell(main, c, bonusRow))) {
      const perfRow = bonusRow - 1; // 超過収益の行
      const style = [...(main.rows.get(bonusRow)?.cells.values() ?? [])].find((x) => x.f)?.attrs.s;
      setCell(main, c, bonusRow, { attrs: style ? { s: style } : {}, f: { attrs: {}, text: `SUM(${numToCol(c - 5)}${perfRow}:${numToCol(c)}${perfRow})` }, v: null, inner: null });
      const style2 = [...(main.rows.get(bonusRow + 1)?.cells.values() ?? [])].find((x) => x.f)?.attrs.s;
      setCell(main, c, bonusRow + 1, { attrs: style2 ? { s: style2 } : {}, f: { attrs: {}, text: `ROUNDDOWN(${numToCol(c)}${bonusRow}*$A$${bonusRow + 1},-4)` }, v: null, inner: null });
      dirty.add(dk(MAIN, c, bonusRow)); dirty.add(dk(MAIN, c, bonusRow + 1));
    }
  };
  fillMonth(col, y, m); // この列（ひな形で用意されていなければ）
  const [ny, nm] = nextOf(y, m);
  fillMonth(col + 1, ny, nm); // 翌月の列を用意しておく
}

function pointPlanActual(book: Book, col: number, monthEnd: string, planRow: number, dirty: Dirty) {
  if (!Number.isFinite(planRow)) return;
  const main = book.sheets[MAIN];
  const actualHead = findLabelRow(book, main, "実 績", planRow) ?? findLabelRow(book, main, "実績", planRow);
  if (actualHead == null) return;
  const row = findLabelRow(book, main, "総資産（時点/年末）", actualHead);
  if (row == null) return;
  const year = Number(monthEnd.slice(0, 4));
  const yearCol = [...(main.rows.get(actualHead)?.cells.entries() ?? [])].find(([c, cell]) => c > 1 && cellNumber(cell) === year)?.[0];
  if (yearCol == null) return;
  const cur = getCell(main, yearCol, row);
  // 既存の式（例：=BZ71）の行を使う。無ければ「資産集計」の行
  const refRow = (cur?.f?.text && /^\$?[A-Z]{1,3}\$?(\d+)$/.exec(cur.f.text)?.[1]) || String(findLabelRow(book, main, "資産集計") ?? "");
  if (!refRow) return;
  setCell(main, yearCol, row, { attrs: cur?.attrs.s ? { s: cur.attrs.s } : {}, f: { attrs: {}, text: `${numToCol(col)}${refRow}` }, v: null, inner: null });
  dirty.add(dk(MAIN, yearCol, row));
}

function dropCalcChain(entries: ZipEntries) {
  if (!entries.has("xl/calcChain.xml")) return;
  entries.delete("xl/calcChain.xml");
  const ct = entries.get("[Content_Types].xml");
  if (ct) entries.set("[Content_Types].xml", bytesOf(textOf(ct).replace(/<Override\b[^>]*?PartName="\/xl\/calcChain\.xml"[^>]*?\/>/, "")));
  const rel = entries.get("xl/_rels/workbook.xml.rels");
  if (rel) entries.set("xl/_rels/workbook.xml.rels", bytesOf(textOf(rel).replace(/<Relationship\b[^>]*?Target="calcChain\.xml"[^>]*?\/>/, "")));
}

/** ひな形の最後の月（日付列の最後）。読めなければ null */
export async function templateLastDate(template: ArrayBuffer | Uint8Array): Promise<string | null> {
  try { const book = await openBook(template); const cols = dateColumns(book.sheets[MAIN]); return cols.length ? cols[cols.length - 1].date : null; } catch { return null; }
}
