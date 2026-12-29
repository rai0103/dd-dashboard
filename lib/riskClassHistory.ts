// 実績パフォーマンス「リスククラス（A〜E）の推移」：月ごとのクラス別評価額（純関数）。
//
// 月ごとの値は次の順で決める：
//   ①記録：ダッシュボードを開いたときに、クラス別評価額（A〜E配分乖離と同じ合算済みの保有データ）を
//     risk_class_history に保存している。月は保有データの基準日（取り込んだCSV等の日付）の月で、月末の残高を取り込めば月末の値になる
//     （同じ月はあとの取り込みで上書き。月初3日以内の基準日は前月末の値とみなす）。グラフは2026年11月から。
//   ②推定：記録の無い過去の月は、投資収支Excelの口座別評価額（月末）を、口座ごとのクラスの内訳で分けて求める。
//     ・楽天証券など銘柄ごとのデータがある口座は、いまの保有銘柄のクラスの内訳（同じ月にスクショ取込の記録があれば、その月の内訳）
//     ・銘柄の内訳が無い口座（moomoo・Coin Check・iDeCo・大和コネクト）は、その口座に決めてあるクラス
//     いまのクラスの内訳を過去にも当てはめるため、売買で内訳が変わった月は実際と違う（画面では「推定」と分けて表示する）。
// このファイルは外部importを持たないため、`node --test` から直接実行できる。

export const RISK_CLASSES = ["A", "B", "C", "D", "E"] as const;
export type RiskClass = (typeof RISK_CLASSES)[number];
export type ClassValues = Record<RiskClass, number>;
export interface RecordedMonth extends ClassValues {
  at: string;
  /** csv＝過去の月末の楽天CSVから追加した月 */
  src?: "csv";
  /** 楽天CSVから追加した月の、楽天証券の分のA〜E（楽天証券以外は表示のときにその月の口座合計から求める） */
  rakuten?: ClassValues;
}
export type RiskClassHistory = Record<string, RecordedMonth>; // { "YYYY-MM": { A..E（円）, at（保存した日時） } }
export interface ClassHolding { name: string; rank: string; amount: number; owner?: string }
export interface MonthRow { month: string; values: ClassValues; total: number; source: "recorded" | "csv" | "estimated" }

const zero = (): ClassValues => ({ A: 0, B: 0, C: 0, D: 0, E: 0 });
const isClass = (r: string): r is RiskClass => (RISK_CLASSES as readonly string[]).includes(r);

// 保有銘柄の口座主（lib/owners.ts）→ 投資収支Excelの口座名
const OWNER_TO_ACCOUNT: Record<string, string> = {
  "楽天(saki)": "楽天証券（私＋妻）", "楽天(shin)": "楽天証券（私＋妻）",
  moomoo: "moomoo証券", "moomoo証券": "moomoo証券",
  "大和コネクト証券": "大和コネクト証券", iDeCo: "iDeCo", "Coin Check": "Coin Check",
};
export const RAKUTEN_ACCOUNT = "楽天証券（私＋妻）";
/** 口座主が無い・対応表に無い保有銘柄は、楽天証券（CSVの取り込み）として扱う */
export function excelAccountOf(owner?: string): string {
  return (owner && OWNER_TO_ACCOUNT[owner]) || RAKUTEN_ACCOUNT;
}

/** 評価額 → 割合（合計1）。評価額が無ければ null */
export function toShares(v: ClassValues): ClassValues | null {
  const t = RISK_CLASSES.reduce((s, c) => s + Math.max(0, v[c]), 0);
  if (!(t > 0)) return null;
  const o = zero();
  for (const c of RISK_CLASSES) o[c] = Math.max(0, v[c]) / t;
  return o;
}

/** 口座ごとのクラスの内訳（割合）。aggregateNames：Excel由来の口座合計の行（口座名そのもの）は内訳に数えない */
export function classMixByAccount(holdings: ClassHolding[], skipNames: Set<string> = new Set()): Record<string, ClassValues> {
  const sums: Record<string, ClassValues> = {};
  for (const h of holdings) {
    if (!isClass(h.rank) || !Number.isFinite(h.amount) || skipNames.has(h.name)) continue;
    const a = excelAccountOf(h.owner);
    (sums[a] ??= zero())[h.rank] += h.amount;
  }
  const out: Record<string, ClassValues> = {};
  for (const [a, v] of Object.entries(sums)) { const s = toShares(v); if (s) out[a] = s; }
  return out;
}

/** スクショ取込の記録（{ 口座名, 日付, 銘柄→評価額 }）を、月ごとの口座の内訳にする。銘柄のクラスは rankOf（いまの保有銘柄の分類） */
export function snapshotMixes(snaps: { account: string; date: string; items: Record<string, number> }[], rankOf: (name: string) => string | undefined): Record<string, Record<string, ClassValues>> {
  const out: Record<string, Record<string, ClassValues>> = {};
  const sorted = [...snaps].sort((a, b) => a.date.localeCompare(b.date)); // 同じ月は後の取込を使う
  for (const s of sorted) {
    const v = zero();
    for (const [name, amt] of Object.entries(s.items || {})) { const r = rankOf(name); if (r && isClass(r) && Number.isFinite(amt)) v[r] += amt; }
    const sh = toShares(v);
    if (sh) (out[s.account] ??= {})[s.date.slice(0, 7)] = sh;
  }
  return out;
}

/**
 * 月ごとのクラス別評価額。
 * accountSeries：投資収支Excelの口座別評価額（月末）。mixes：口座ごとのいまの内訳。fixedRank：内訳の無い口座のクラス。
 * monthMixes：月ごとの内訳（スクショ取込の記録）。recorded：記録した月（推定より優先）
 */
export function monthlyClassRows(o: {
  accountSeries: { date: string; accounts: Record<string, number | null> }[];
  mixes: Record<string, ClassValues>;
  fixedRank: Record<string, string>;
  monthMixes?: Record<string, Record<string, ClassValues>>;
  recorded?: RiskClassHistory | null;
  /** 楽天CSVから追加した月の、楽天証券以外のA〜Eの割合（直近の楽天証券以外の配分） */
  othersMix?: ClassValues | null;
}): MonthRow[] {
  // 月ごとの口座合計（投資収支Excelの月末の口座別評価額の合計）
  const accountTotal = new Map<string, number>();
  for (const p of o.accountSeries || []) {
    const month = String(p.date || "").slice(0, 7);
    const t = Object.values(p.accounts || {}).reduce<number>((s, v) => s + (v != null && Number.isFinite(Number(v)) ? Number(v) : 0), 0);
    if (t > 0) accountTotal.set(month, t);
  }
  const rows = new Map<string, MonthRow>();
  for (const p of o.accountSeries || []) {
    const month = String(p.date || "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const v = zero();
    let any = false;
    for (const [acct, raw] of Object.entries(p.accounts || {})) {
      const amt = Number(raw);
      if (raw == null || !Number.isFinite(amt) || amt === 0) continue;
      const mix = o.monthMixes?.[acct]?.[month] ?? o.mixes[acct] ?? (isClass(o.fixedRank[acct] ?? "") ? { ...zero(), [o.fixedRank[acct]]: 1 } as ClassValues : null);
      if (!mix) continue;
      for (const c of RISK_CLASSES) v[c] += amt * mix[c];
      any = true;
    }
    if (any) rows.set(month, { month, values: v, total: RISK_CLASSES.reduce((s, c) => s + v[c], 0), source: "estimated" });
  }
  for (const [month, r] of Object.entries(o.recorded || {})) {
    if (!/^\d{4}-\d{2}$/.test(month) || !r) continue;
    const v = zero();
    const acctTotal = accountTotal.get(month);
    if (r.src === "csv" && r.rakuten && acctTotal && o.othersMix) {
      // 楽天CSVから追加した月：楽天証券はCSVのA〜E、楽天証券以外は「その月の口座合計−楽天証券」を直近の楽天証券以外の配分で分ける（月の合計がExcelの口座合計と一致する）
      const rak = RISK_CLASSES.reduce((s, c) => s + (Number(r.rakuten![c]) || 0), 0);
      const rest = Math.max(0, acctTotal - rak);
      for (const c of RISK_CLASSES) v[c] = (Number(r.rakuten[c]) || 0) + rest * (o.othersMix[c] || 0);
    } else {
      for (const c of RISK_CLASSES) v[c] = Number(r[c]) || 0;
    }
    const total = RISK_CLASSES.reduce((s, c) => s + v[c], 0);
    if (total > 0) rows.set(month, { month, values: v, total, source: r.src === "csv" ? "csv" : "recorded" });
  }
  return [...rows.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/** グラフの最初の月（記録を始めた2026年11月末から） */
export const RISK_CLASS_START_MONTH = "2026-11";

/** 保有データの基準日 → どの月の値か。月初3日以内の基準日（月末の残高を翌月1日に取り込んだ等）は前月末の値とみなす */
export function monthOfAsOf(date: string): string | null {
  const m = String(date || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  let y = Number(m[1]), mo = Number(m[2]);
  if (Number(m[3]) <= 3) { mo -= 1; if (mo === 0) { mo = 12; y -= 1; } }
  return `${y}-${String(mo).padStart(2, "0")}`;
}
/** いまの保有データが何月の値か：取り込みの基準日（口座ごと）のうち最も新しい日の月。基準日が無ければ今日の月 */
export function dataMonth(asOfDates: (string | null | undefined)[], today: string): string {
  const latest = asOfDates.filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}/.test(d)).sort().pop();
  return (latest && monthOfAsOf(latest)) || today.slice(0, 7);
}

/** グラフの最初の月：2026年11月か、それより前に追加した月があればその月 */
export function displayStartMonth(history: RiskClassHistory | null | undefined): string {
  const ks = Object.keys(history ?? {}).filter((k) => /^\d{4}-\d{2}$/.test(k)).sort();
  return ks.length && ks[0] < RISK_CLASS_START_MONTH ? ks[0] : RISK_CLASS_START_MONTH;
}

/**
 * 過去の月末の楽天CSVから、その月の記録を作る。楽天証券のA〜E（rakuten）を保存し、楽天証券以外は表示のときに
 * 「その月の口座合計（投資収支Excel）−楽天証券」を直近の楽天証券以外の配分で分けて求める（monthlyClassRows）。
 * A〜Eの値（othersは追加したときの楽天証券以外の値）は、Excelにその月が無いときの予備。
 */
export function addPastMonth(history: RiskClassHistory | null | undefined, month: string, rakuten: ClassValues, others: ClassValues, at: string): RiskClassHistory | null {
  const v = zero(), rak = zero();
  for (const c of RISK_CLASSES) { rak[c] = Math.round(Number(rakuten[c]) || 0); v[c] = rak[c] + Math.round(Number(others[c]) || 0); }
  if (!/^\d{4}-\d{2}$/.test(month) || !(RISK_CLASSES.reduce((s, c) => s + v[c], 0) > 0)) return null;
  return { ...(history ?? {}), [month]: { ...v, at, src: "csv", rakuten: rak } };
}

/** その月の記録を足す・更新する。値が変わらなければ null（保存しない） */
export function recordMonth(history: RiskClassHistory | null | undefined, month: string, amounts: ClassValues, at: string): RiskClassHistory | null {
  const v = zero();
  for (const c of RISK_CLASSES) v[c] = Math.round(Number(amounts[c]) || 0);
  if (!(RISK_CLASSES.reduce((s, c) => s + v[c], 0) > 0)) return null;
  // その月より後の記録（開いた日の月で記録していた以前の版の分）は消す。月の値は保有データの基準日の月で記録する
  const later = Object.keys(history ?? {}).filter((k) => k > month);
  const cur = history?.[month];
  if (!later.length && cur && RISK_CLASSES.every((c) => Math.round(Number(cur[c]) || 0) === v[c])) return null;
  const base: RiskClassHistory = { ...(history ?? {}) };
  for (const k of later) delete base[k];
  return { ...base, [month]: { ...v, at } };
}

/** グラフ用：各月の値を構成比（%）にする */
export function toPercentRow(r: MonthRow): ClassValues {
  const o = zero();
  if (!(r.total > 0)) return o;
  for (const c of RISK_CLASSES) o[c] = (r.values[c] / r.total) * 100;
  return o;
}
