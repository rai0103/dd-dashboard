// VOO/QQQ/GOLD（XAUUSD）/SOXLの終値系列（IndexedDBキー"spy_voo_price_history"、1日1レコード { date, voo?, qqq?, gold?, goldSrc?, soxl? }）の更新ルール。
// ゴールドはStooq CSV取り込み・直接入力と、Twelve Data APIの自動取得（起動時）の2経路で更新されるため、優先順位を次のとおり決める：
//   CSV取り込み・直接入力 ＞ API自動取得
//   - CSV/直接入力は常にその日のgoldを上書きし、goldSrcを消す（＝ユーザー登録値として扱う）
//   - API取得値は「goldが未登録の日」か「前回もAPIで登録した日（goldSrc === "api"）」にだけ書き込む
//     （当日の値は取引中に変わるため、API登録分は後のAPI取得で更新してよい。ユーザー登録値は上書きしない）
// このファイルは外部importを持たないため、`node --test` から直接実行できる。

export type PriceRecord = { date: Date; voo?: number; qqq?: number; gold?: number; goldSrc?: "api"; soxl?: number; soxlSrc?: "api" };
export type PriceRow = { date: Date; price: number };
export type PriceField = "voo" | "qqq" | "gold" | "soxl";

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const byDate = (series: PriceRecord[]) => new Map(series.map((p) => [dayKey(p.date), p]));
const sorted = (map: Map<string, PriceRecord>) => Array.from(map.values()).sort((a, b) => a.date.getTime() - b.date.getTime());

// CSV一括取り込み・直接入力：同じ日付の既存レコードには該当フィールドのみ上書きで合成する。
// gold・soxlの場合はユーザー登録値になるためgoldSrc・soxlSrc（API由来の印）を消す。
export function importUserPrices(series: PriceRecord[], kind: PriceField, rows: PriceRow[]): PriceRecord[] {
  const map = byDate(series);
  for (const row of rows) {
    const key = dayKey(row.date);
    const next: PriceRecord = { ...(map.get(key) ?? { date: row.date }), [kind]: row.price };
    if (kind === "gold") delete next.goldSrc;
    if (kind === "soxl") delete next.soxlSrc;
    map.set(key, next);
  }
  return sorted(map);
}

// API自動取得のゴールド終値を反映する。ユーザー登録値（goldがありgoldSrcが無い日）は上書きしない。
// changed：1件でも書き込んだか（保存・同期の要否の判定用）
export function applyApiGold(series: PriceRecord[], rows: PriceRow[]): { series: PriceRecord[]; changed: boolean } {
  const map = byDate(series);
  let changed = false;
  for (const row of rows) {
    const key = dayKey(row.date);
    const existing = map.get(key);
    if (existing?.gold != null && existing.goldSrc !== "api") continue; // CSV/直接入力の値を優先
    if (existing?.gold === row.price && existing.goldSrc === "api") continue;
    map.set(key, { ...(existing ?? { date: row.date }), gold: row.price, goldSrc: "api" });
    changed = true;
  }
  return { series: changed ? sorted(map) : series, changed };
}

// API自動取得のSOXL終値を反映する。ユーザー登録値（soxlがありsoxlSrcが無い日＝CSV取り込み・直接入力）は上書きしない。
// applyApiGoldと全く同じ優先順位ルール（CSV/直接入力 ＞ API自動取得）をsoxl/soxlSrcに適用したもの。
// changed：1件でも書き込んだか（保存・同期の要否の判定用）
export function applyApiSoxl(series: PriceRecord[], rows: PriceRow[]): { series: PriceRecord[]; changed: boolean } {
  const map = byDate(series);
  let changed = false;
  for (const row of rows) {
    const key = dayKey(row.date);
    const existing = map.get(key);
    if (existing?.soxl != null && existing.soxlSrc !== "api") continue; // CSV/直接入力の値を優先
    if (existing?.soxl === row.price && existing.soxlSrc === "api") continue;
    map.set(key, { ...(existing ?? { date: row.date }), soxl: row.price, soxlSrc: "api" });
    changed = true;
  }
  return { series: changed ? sorted(map) : series, changed };
}

// kindのデータのみ削除する。gold・soxlの場合はAPI由来の印も消す。全フィールドが消えた日付のレコードは除去する。
export function resetPriceField(series: PriceRecord[], kind: PriceField): PriceRecord[] {
  return series
    .map((p) => { const c = { ...p }; delete c[kind]; if (kind === "gold") delete c.goldSrc; if (kind === "soxl") delete c.soxlSrc; return c; })
    .filter((p) => p.voo != null || p.qqq != null || p.gold != null || p.soxl != null);
}

// 起動時にゴールドの履歴をAPIから取り直す範囲。登録済みのgoldが無ければ全期間（startDate: null）。
// それ以外は、登録済みの最終日の redoDays 日前から毎回取り直し、API登録分を確定した終値で上書きする
// （起動時に取得した値は、その日の取引中の値のことがある。以前は最終日から3日以上空いたときだけ取得していたため、
//   取引中の値がそのまま残り、Stooqの終値と食い違っていた。2026/12/18）。
// full：API登録分を全部取り直す（以前に残った取引中の値の直し。最も古いAPI登録日から）。
export function goldHistoryFetchStart(series: PriceRecord[], today: Date, opts: { redoDays?: number; full?: boolean } = {}): { startDate: string | null } {
  const redoDays = opts.redoDays ?? 10;
  let last: Date | null = null, firstApi: Date | null = null;
  for (const p of series) {
    if (p.gold == null) continue;
    if (!last || p.date > last) last = p.date;
    if (p.goldSrc === "api" && (!firstApi || p.date < firstApi)) firstApi = p.date;
  }
  if (!last) return { startDate: null };
  if (opts.full && firstApi) return { startDate: dayKey(firstApi) };
  const from = new Date(Math.min(last.getTime(), today.getTime()) - redoDays * 86400000);
  return { startDate: dayKey(from) };
}

// アプリに同梱した終値（lib/bundledCloses.ts）で、保存済みの系列に無い日・無い項目だけを補う（計算用。保存はしない）。
// 保存済みの値（自動取得・CSV取り込み・直接入力）は変えない。
// holeOnly の項目（VOO・QQQ）は、保存済みの系列の「抜け」だけを補う（その日の7日前までに保存済みの値があるときだけ）。
// 保存済みのデータがまだ無い（読み込み前・未取り込み）ときに、同梱の数日分だけの系列にならないようにするため。
export function fillMissingCloses(series: PriceRecord[], rows: { date: Date; voo?: number; qqq?: number; soxl?: number }[], holeOnly: ("voo" | "qqq" | "soxl")[] = ["voo", "qqq"]): PriceRecord[] {
  if (!rows.length) return series;
  const map = byDate(series);
  const has: Record<string, number[]> = {};
  for (const f of holeOnly) has[f] = series.filter((p) => p[f] != null).map((p) => p.date.getTime()).sort((x, y) => x - y);
  const hasBefore = (f: string, t: number) => { const a = has[f]; if (!a || !a.length) return false; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < t) lo = m + 1; else hi = m; } return lo > 0 && t - a[lo - 1] <= 7 * 86400000; };
  let changed = false;
  for (const row of rows) {
    const key = dayKey(row.date);
    const cur = map.get(key);
    let next: PriceRecord | null = null;
    for (const f of ["voo", "qqq", "soxl"] as const) {
      if (row[f] == null || (cur && cur[f] != null)) continue;
      if (holeOnly.includes(f) && !hasBefore(f, row.date.getTime())) continue;
      next = { ...(next ?? cur ?? { date: row.date }), [f]: row[f] };
    }
    if (next) { map.set(key, next); changed = true; }
  }
  return changed ? sorted(map) : series;
}
