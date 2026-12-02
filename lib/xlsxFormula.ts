// Excelの数式の小さな計算機（投資収支Excelで使っている関数だけ）。新しい月の列を足したとき、Excelで開く前でも
// ダッシュボードが正しい値を読めるよう、数式セルの値（キャッシュ値）を計算して書き込むために使う。
// 対応：四則演算・べき乗・比較・&、セル参照（他シート・範囲）、SUM / MAX / MIN / IF / IFERROR / ISNUMBER / ROUNDDOWN / ROUND /
// INDEX / COUNT / MATCH / DATE / COLUMN / SUMPRODUCT / XIRR / ABS。範囲は1次元（1行または1列）として扱う。
// importは外部依存なしのため、`node --test` から直接実行できる。
import { colToNum } from "./xlsxSheet.ts";

export class XlError extends Error { code: string; constructor(code: string) { super(code); this.code = code; } }
export type XlValue = number | string | boolean | null | XlValue[];

export interface XlContext {
  /** セルの値（シート名・列・行）。空セルは null */
  get(sheet: string, col: number, row: number): number | string | boolean | null;
  sheet: string; // 計算中のセルのシート
  col: number; row: number; // 計算中のセル（COLUMN()用）
}

type Tok = { t: "num"; v: number } | { t: "str"; v: string } | { t: "ref"; sheet: string | null; c1: number; r1: number; c2: number; r2: number } | { t: "fn"; v: string } | { t: "op"; v: string } | { t: "(" } | { t: ")" } | { t: "," };

const unescapeXml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

function tokenize(src: string): Tok[] {
  const s = unescapeXml(src).replace(/^=/, "");
  const out: Tok[] = [];
  let i = 0;
  const refRe = /^(?:('(?:[^']|'')+'|[^\s!(),:+\-*/^&=<>"]+)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?/;
  while (i < s.length) {
    const ch = s[i];
    if (ch === " ") { i++; continue; }
    if (ch === '"') { let j = i + 1, v = ""; while (j < s.length) { if (s[j] === '"') { if (s[j + 1] === '"') { v += '"'; j += 2; continue; } break; } v += s[j++]; } out.push({ t: "str", v }); i = j + 1; continue; }
    if (/[0-9.]/.test(ch)) { const m = /^\d*\.?\d+(?:[eE][+-]?\d+)?/.exec(s.slice(i))!; out.push({ t: "num", v: Number(m[0]) }); i += m[0].length; continue; }
    if (ch === "(") { out.push({ t: "(" }); i++; continue; }
    if (ch === ")") { out.push({ t: ")" }); i++; continue; }
    if (ch === ",") { out.push({ t: "," }); i++; continue; }
    const two = s.slice(i, i + 2);
    if (["<=", ">=", "<>"].includes(two)) { out.push({ t: "op", v: two }); i += 2; continue; }
    if ("+-*/^&=<>%".includes(ch)) { out.push({ t: "op", v: ch }); i++; continue; }
    const rm = refRe.exec(s.slice(i));
    if (rm && !/^[A-Za-z_(]/.test(s.slice(i + rm[0].length))) {
      const sheet = rm[1] ? rm[1].replace(/^'|'$/g, "").replace(/''/g, "'") : null;
      const c1 = colToNum(rm[2]), r1 = Number(rm[3]);
      out.push({ t: "ref", sheet, c1, r1, c2: rm[4] ? colToNum(rm[4]) : c1, r2: rm[5] ? Number(rm[5]) : r1 });
      i += rm[0].length; continue;
    }
    const fm = /^([A-Za-z_][A-Za-z0-9_.]*)\s*\(/.exec(s.slice(i));
    if (fm) { out.push({ t: "fn", v: fm[1].toUpperCase().replace(/^_XLFN\./, "") }); i += fm[0].length; continue; }
    const bm = /^(TRUE|FALSE)/i.exec(s.slice(i));
    if (bm) { out.push({ t: "num", v: /^t/i.test(bm[1]) ? 1 : 0 }); i += bm[1].length; continue; }
    throw new XlError("#NAME?");
  }
  return out;
}

// 構文木
type Node = { k: "num"; v: number } | { k: "str"; v: string } | { k: "ref"; sheet: string | null; c1: number; r1: number; c2: number; r2: number }
  | { k: "fn"; name: string; args: Node[] } | { k: "bin"; op: string; a: Node; b: Node } | { k: "neg"; a: Node } | { k: "pct"; a: Node };

function parse(tokens: Tok[]): Node {
  let p = 0;
  const peek = () => tokens[p];
  const PREC: Record<string, number> = { "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "&": 2, "+": 3, "-": 3, "*": 4, "/": 4, "^": 5 };
  const primary = (): Node => {
    const t = tokens[p++];
    if (!t) throw new XlError("#VALUE!");
    if (t.t === "num") return { k: "num", v: t.v };
    if (t.t === "str") return { k: "str", v: t.v };
    if (t.t === "ref") return { k: "ref", sheet: t.sheet, c1: t.c1, r1: t.r1, c2: t.c2, r2: t.r2 };
    if (t.t === "op" && (t.v === "-" || t.v === "+")) { const a = unary(); return t.v === "-" ? { k: "neg", a } : a; }
    if (t.t === "(") { const e = expr(0); p++; return e; }
    if (t.t === "fn") {
      const args: Node[] = [];
      if (peek()?.t !== ")") { for (;;) { args.push(expr(0)); if (peek()?.t === ",") { p++; continue; } break; } }
      p++; // )
      return { k: "fn", name: t.v, args };
    }
    throw new XlError("#VALUE!");
  };
  const unary = (): Node => { let n = primary(); while (peek()?.t === "op" && (peek() as any).v === "%") { p++; n = { k: "pct", a: n }; } return n; };
  const expr = (minPrec: number): Node => {
    let a = unary();
    for (;;) {
      const t = peek();
      if (!t || t.t !== "op" || PREC[t.v] == null || PREC[t.v] < minPrec) break;
      p++;
      const prec = PREC[t.v];
      const b = expr(t.v === "^" ? prec : prec + 1);
      a = { k: "bin", op: t.v, a, b };
    }
    return a;
  };
  const n = expr(0);
  return n;
}

const isErr = (v: unknown) => v instanceof XlError;
function num(v: XlValue): number {
  if (Array.isArray(v)) return num(v[0] ?? null);
  if (v == null || v === "") return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(v);
  if (Number.isFinite(n)) return n;
  throw new XlError("#VALUE!");
}
const flat = (v: XlValue): XlValue[] => (Array.isArray(v) ? v.flatMap(flat) : [v]);

function xirr(values: number[], dates: number[], guess = 0.1): number {
  const pts = values.map((v, i) => ({ v, d: dates[i] })).filter((x) => Number.isFinite(x.v) && Number.isFinite(x.d));
  if (!pts.some((x) => x.v > 0) || !pts.some((x) => x.v < 0)) throw new XlError("#NUM!");
  const d0 = pts[0].d;
  const f = (r: number) => pts.reduce((s, x) => s + x.v / Math.pow(1 + r, (x.d - d0) / 365), 0);
  const df = (r: number) => pts.reduce((s, x) => s - ((x.d - d0) / 365) * x.v / Math.pow(1 + r, (x.d - d0) / 365 + 1), 0);
  let r = guess;
  for (let k = 0; k < 100; k++) {
    const y = f(r), dy = df(r);
    if (!Number.isFinite(y) || !Number.isFinite(dy) || dy === 0) break;
    const nr = r - y / dy;
    if (!Number.isFinite(nr) || nr <= -1) break;
    if (Math.abs(nr - r) < 1e-10) return nr;
    r = nr;
  }
  // ニュートン法が収束しなければ二分法
  let lo = -0.9999, hi = 10, flo = f(lo), fhi = f(hi);
  if (flo * fhi > 0) throw new XlError("#NUM!");
  for (let k = 0; k < 300; k++) { const mid = (lo + hi) / 2, fm = f(mid); if (Math.abs(fm) < 1e-7 || hi - lo < 1e-12) return mid; if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } }
  return (lo + hi) / 2;
}

function evalNode(n: Node, ctx: XlContext): XlValue {
  switch (n.k) {
    case "num": return n.v;
    case "str": return n.v;
    case "ref": {
      const sheet = n.sheet ?? ctx.sheet;
      if (n.c1 === n.c2 && n.r1 === n.r2) return ctx.get(sheet, n.c1, n.r1);
      const out: XlValue[] = [];
      for (let r = n.r1; r <= n.r2; r++) for (let c = n.c1; c <= n.c2; c++) out.push(ctx.get(sheet, c, r));
      return out;
    }
    case "neg": { const v = evalNode(n.a, ctx); return Array.isArray(v) ? v.map((x) => -num(x)) : -num(v); }
    case "pct": return num(evalNode(n.a, ctx)) / 100;
    case "bin": {
      const a = evalNode(n.a, ctx), b = evalNode(n.b, ctx);
      const op = (x: XlValue, y: XlValue): XlValue => {
        switch (n.op) {
          case "+": return num(x) + num(y);
          case "-": return num(x) - num(y);
          case "*": return num(x) * num(y);
          case "/": { const d = num(y); if (d === 0) throw new XlError("#DIV/0!"); return num(x) / d; }
          case "^": return Math.pow(num(x), num(y));
          case "&": return `${x ?? ""}${y ?? ""}`;
          default: {
            const cmp = (typeof x === "string" || typeof y === "string") ? String(x ?? "").localeCompare(String(y ?? "")) : num(x) - num(y);
            return n.op === "=" ? cmp === 0 : n.op === "<>" ? cmp !== 0 : n.op === "<" ? cmp < 0 : n.op === ">" ? cmp > 0 : n.op === "<=" ? cmp <= 0 : cmp >= 0;
          }
        }
      };
      if (Array.isArray(a) || Array.isArray(b)) {
        const len = Math.max(Array.isArray(a) ? a.length : 1, Array.isArray(b) ? b.length : 1);
        return Array.from({ length: len }, (_, i) => op(Array.isArray(a) ? a[i] : a, Array.isArray(b) ? b[i] : b));
      }
      return op(a, b);
    }
    case "fn": return evalFn(n.name, n.args, ctx);
  }
}

function evalFn(name: string, args: Node[], ctx: XlContext): XlValue {
  const ev = (i: number) => evalNode(args[i], ctx);
  switch (name) {
    case "SUM": return args.reduce((s: number, _, i) => s + (flat(ev(i)).reduce((t: number, x) => t + (typeof x === "number" ? x : 0), 0) as number), 0);
    case "MAX": { const xs = args.flatMap((_, i) => flat(ev(i))).filter((x) => typeof x === "number") as number[]; return xs.length ? Math.max(...xs) : 0; }
    case "MIN": { const xs = args.flatMap((_, i) => flat(ev(i))).filter((x) => typeof x === "number") as number[]; return xs.length ? Math.min(...xs) : 0; }
    case "ABS": return Math.abs(num(ev(0)));
    case "IF": { const c = ev(0); const ok = typeof c === "boolean" ? c : num(c) !== 0; return ok ? ev(1) : args.length > 2 ? ev(2) : false; }
    case "IFERROR": try { const v = ev(0); if (typeof v === "number" && !Number.isFinite(v)) throw new XlError("#NUM!"); return v; } catch (e) { if (isErr(e)) return ev(1); throw e; }
    case "ISNUMBER": try { return typeof ev(0) === "number"; } catch { return false; }
    case "ROUNDDOWN": { const v = num(ev(0)), d = num(ev(1)); if (d < 0) { const f = Math.pow(10, -d); return Math.trunc(v / f) * f; } const f = Math.pow(10, d); return Math.trunc(v * f) / f; }
    case "ROUND": { const v = num(ev(0)), d = num(ev(1)); if (d < 0) { const f = Math.pow(10, -d); return Math.sign(v) * Math.round(Math.abs(v) / f) * f; } const f = Math.pow(10, d); return Math.sign(v) * Math.round(Math.abs(v) * f) / f; }
    case "INDEX": {
      const i = num(ev(1));
      const a = args[0];
      // 範囲の参照なら、その1セルだけを読む（広い範囲を毎回並べないため）
      if (a && a.k === "ref" && (a.r1 === a.r2 || a.c1 === a.c2)) {
        const len = a.r1 === a.r2 ? a.c2 - a.c1 + 1 : a.r2 - a.r1 + 1;
        if (i < 1 || i > len || !Number.isInteger(i)) throw new XlError("#REF!");
        return a.r1 === a.r2 ? ctx.get(a.sheet ?? ctx.sheet, a.c1 + i - 1, a.r1) : ctx.get(a.sheet ?? ctx.sheet, a.c1, a.r1 + i - 1);
      }
      const arr = flat(ev(0)); if (i < 1 || i > arr.length || !Number.isInteger(i)) throw new XlError("#REF!"); return arr[i - 1];
    }
    case "COUNT": return args.reduce((s, _, i) => s + flat(ev(i)).filter((x) => typeof x === "number").length, 0);
    case "MATCH": {
      const x = num(ev(0)); const arr = flat(ev(1)); const type = args.length > 2 ? num(ev(2)) : 1;
      if (type === 0) { const i = arr.findIndex((y) => typeof y === "number" && y === x); if (i < 0) throw new XlError("#N/A"); return i + 1; }
      let best = -1; for (let i = 0; i < arr.length; i++) { const y = arr[i]; if (typeof y === "number" && y <= x) best = i; }
      if (best < 0) throw new XlError("#N/A"); return best + 1;
    }
    case "DATE": { const y = num(ev(0)), m = num(ev(1)), d = num(ev(2)); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); }
    case "COLUMN": { if (!args.length) return ctx.col; const a = args[0]; return a.k === "ref" ? a.c1 : ctx.col; }
    case "SUMPRODUCT": {
      const arrs = args.map((_, i) => flat(ev(i)));
      const len = Math.max(...arrs.map((a) => a.length));
      let s = 0; for (let i = 0; i < len; i++) { let p = 1; for (const a of arrs) { const x = a.length === 1 ? a[0] : a[i]; p *= typeof x === "number" ? x : typeof x === "boolean" ? (x ? 1 : 0) : 0; } s += p; }
      return s;
    }
    case "XIRR": { const vs = flat(ev(0)).map((x) => num(x)); const ds = flat(ev(1)).map((x) => Math.trunc(num(x))); /* Excelは日付の小数部を切り捨てる */ return xirr(vs, ds, args.length > 2 ? num(ev(2)) : 0.1); }
    default: throw new XlError("#NAME?");
  }
}

/** 数式（XMLのままの文字列でよい）を計算する。エラーは XlError を投げる */
export function evaluateFormula(formula: string, ctx: XlContext): XlValue {
  return evalNode(parse(tokenize(formula)), ctx);
}
