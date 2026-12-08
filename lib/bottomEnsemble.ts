// 底値判定の総合判定：lib/bottomScore.ts の要素（深さ・戻し・RSI 等）に、ダッシュボードで使っている他の指標
// （移動平均・ボラティリティ・だまし上げ・下落の速さ・DDの長さ・直前の上昇・直近の勢い）を要素として足し、
// 全ての要素を「サンプル数」と「過去の的中度」で重み付けして1つの確率にまとめる。
// 的中度は、過去の各DDの途中の時点で、その時点までのデータだけを使って判定した結果（後からの答え合わせ）から求め、
// DDごとに記録した毎日の判定（ブラウザに保存）の答え合わせも合わせて、以降の判定の重み・補正に反映する。
// 外部依存なしの純粋関数のみ（`node --test` から直接実行できる）。
import {
  computeMddHoldProbability, buildHoldStats, detectEpisodes, countFakeRalliesInRange, LOW_SAMPLE_N,
  type HoldTier, type HoldSample, type MddHoldResult, type StatsTable, type Episode,
} from "./bottomScore.ts";

export const ENSEMBLE_VERSION = 1;
/** 縮小推定の強さ：サンプルが少ない要素の確率は、基準（いちばん広い条件）の確率へ寄せる */
export const SHRINK_K = 8;

const clampP = (p: number) => Math.min(0.99, Math.max(0.01, p));
export const logit = (p: number) => { const q = clampP(p); return Math.log(q / (1 - q)); };
export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const r1 = (v: number) => Math.round(v * 10) / 10;

/* ---------------- 追加の要素（ダッシュボードの他の指標） ---------------- */

export type Indicators = { sma50: (number | null)[]; sma200: (number | null)[]; vol20: (number | null)[]; volCut: [number, number] | null };
/** 移動平均（50日・200日）と、20日の値動きの大きさ（年率の標準偏差・%）。volCut＝値動きの大きさの3等分の境目 */
export function indicators(prices: number[]): Indicators {
  const n = prices.length;
  const sma = (w: number) => {
    const out: (number | null)[] = new Array(n).fill(null);
    let s = 0;
    for (let i = 0; i < n; i++) { s += prices[i]; if (i >= w) s -= prices[i - w]; if (i >= w - 1) out[i] = s / w; }
    return out;
  };
  const vol20: (number | null)[] = new Array(n).fill(null);
  const rets: number[] = [0];
  for (let i = 1; i < n; i++) rets.push(Math.log(prices[i] / prices[i - 1]));
  let s = 0, s2 = 0;
  for (let i = 1; i < n; i++) {
    s += rets[i]; s2 += rets[i] * rets[i];
    if (i > 20) { s -= rets[i - 20]; s2 -= rets[i - 20] * rets[i - 20]; }
    if (i >= 20) { const m = s / 20, v = Math.max(0, s2 / 20 - m * m); vol20[i] = Math.sqrt(v) * Math.sqrt(252) * 100; }
  }
  const vs = vol20.filter((v): v is number => v != null).sort((a, b) => a - b);
  const volCut: [number, number] | null = vs.length >= 300 ? [vs[Math.floor(vs.length / 3)], vs[Math.floor((vs.length * 2) / 3)]] : null;
  return { sma50: sma(50), sma200: sma(200), vol20, volCut };
}

/** 判定する時点（k＝その日、tr＝その時点の底値の日、pre＝直前ATHの日）の情報 */
type At = { k: number; tr: number; pre: number };
type ExtraDef = { key: string; factor: string; cat: (p: number[], ind: Indicators, a: At) => string | null; label: (c: string) => string };

export const EXTRA_FACTORS: ExtraDef[] = [
  {
    key: "ma200", factor: "200日移動平均との位置",
    cat: (p, ind, a) => { const m = ind.sma200[a.k]; return m == null ? null : p[a.k] >= m ? "above" : "below"; },
    label: (c) => (c === "above" ? "株価が200日線より上" : "株価が200日線より下"),
  },
  {
    key: "maTrend", factor: "50日線と200日線",
    cat: (_p, ind, a) => { const a50 = ind.sma50[a.k], a200 = ind.sma200[a.k]; return a50 == null || a200 == null ? null : a50 >= a200 ? "up" : "down"; },
    label: (c) => (c === "up" ? "50日線が200日線より上" : "50日線が200日線より下"),
  },
  {
    key: "vol", factor: "値動きの大きさ（20日）",
    cat: (_p, ind, a) => { const v = ind.vol20[a.k]; if (v == null || !ind.volCut) return null; return v <= ind.volCut[0] ? "low" : v <= ind.volCut[1] ? "mid" : "high"; },
    label: (c) => ({ low: "値動きが小さい（過去の下位1/3）", mid: "値動きが普通（中位1/3）", high: "値動きが大きい（上位1/3）" } as Record<string, string>)[c] ?? c,
  },
  {
    key: "fakeRallies", factor: "だまし上げの回数",
    cat: (p, _ind, a) => String(Math.min(2, countFakeRalliesInRange(p, a.pre + 1, a.k))),
    label: (c) => (c === "0" ? "だまし上げなし" : c === "1" ? "だまし上げ1回" : "だまし上げ2回以上"),
  },
  {
    key: "ddDuration", factor: "DDの長さ（ATHからの日数）",
    cat: (_p, _ind, a) => { const d = a.k - a.pre; return d <= 60 ? "short" : d <= 250 ? "mid" : "long"; },
    label: (c) => ({ short: "ATHから60日以内", mid: "ATHから61〜250日", long: "ATHから250日超" } as Record<string, string>)[c] ?? c,
  },
  {
    key: "descent", factor: "底値までの下落の速さ",
    cat: (_p, _ind, a) => { const d = a.tr - a.pre; return d <= 20 ? "fast" : d <= 80 ? "mid" : "slow"; },
    label: (c) => ({ fast: "20日以内で底値（急落）", mid: "21〜80日で底値", slow: "80日超かけて底値（ゆっくり）" } as Record<string, string>)[c] ?? c,
  },
  {
    key: "preTrend", factor: "直前ATHまでの1年の上昇",
    cat: (p, _ind, a) => { if (a.pre < 252) return null; const r = (p[a.pre] / p[a.pre - 252] - 1) * 100; return r < 10 ? "weak" : r <= 25 ? "mid" : "strong"; },
    label: (c) => ({ weak: "直前1年の上昇10%未満", mid: "直前1年の上昇10〜25%", strong: "直前1年の上昇25%超" } as Record<string, string>)[c] ?? c,
  },
  {
    key: "momentum", factor: "直近10日の勢い",
    cat: (p, _ind, a) => { if (a.k < 10) return null; const r = (p[a.k] / p[a.k - 10] - 1) * 100; return r > 2 ? "up" : r < -2 ? "down" : "flat"; },
    label: (c) => ({ up: "直近10日で+2%超", flat: "直近10日で±2%以内", down: "直近10日で-2%超の下落" } as Record<string, string>)[c] ?? c,
  },
];

const tierFrom = (samples: HoldSample[], key: string, factor: string, now: string, label: string, cond: HoldTier["cond"]): HoldTier => {
  const held = samples.filter((s) => s.held).length, n = samples.length;
  return { key, factor, now, label, cond, n, held, broke: n - held, pHold: n ? r1((held / n) * 100) : null, pBreak: n ? r1(((n - held) / n) * 100) : null, lowSample: n < LOW_SAMPLE_N, samples };
};

/** 追加の要素：「深さ・戻し」と同じ過去の時点のうち、その要素が今回と同じ区分だったものに絞る */
export function extraTiers(prices: number[], h: Extract<MddHoldResult, { applicable: true }>, ind: Indicators = indicators(prices)): HoldTier[] {
  const base = h.tiers.find((t) => t.key === "depthRec");
  if (!base) return [];
  const now: At = { k: prices.length - 1, tr: h.state.trough_idx, pre: h.state.pre_ath_idx };
  const out: HoldTier[] = [];
  for (const f of EXTRA_FACTORS) {
    const c = f.cat(prices, ind, now);
    if (c == null) continue;
    const smp = base.samples.filter((s) => f.cat(prices, ind, { k: s.sample_idx, tr: s.trough_idx, pre: s.pre_ath_idx }) === c);
    out.push(tierFrom(smp, f.key, f.factor, f.label(c), `${base.label}・${f.label(c)}`, base.cond));
  }
  return out;
}

/* ---------------- 総合判定 ---------------- */

export type FactorSkill = { skill: number; m: number; brier: number; brierBase: number };
export type Reliability = Record<string, FactorSkill>;
export type Calibration = { a: number; b: number; m: number };
export type EnsembleRow = {
  key: string; factor: string; now: string; label: string; n: number; held: number; broke: number;
  pHold: number | null; pBreak: number | null; lowSample: boolean;
  /** 縮小推定した確率（0〜1）・重み（全要素で合計1）・基準からの押し上げ（+）／押し下げ（−）の向き */
  pShrunk: number; weight: number; lift: number; skill: number | null; samples: HoldSample[];
};
export type Ensemble = { pHold: number; pBreak: number; pRaw: number; p0: number; rows: EnsembleRow[]; topKey: string | null; calibrated: boolean; reliabilityUsed: boolean };

/** 要素の重みの倍率：過去の的中度（基準の確率と比べてどれだけ当たったか）が高いほど大きく、低いほど小さく */
export function reliabilityWeight(sk?: FactorSkill): number {
  if (!sk || sk.m <= 0) return 1;
  const eff = sk.skill * (sk.m / (sk.m + 30));
  return Math.min(2.5, Math.max(0.15, 1 + 3 * eff));
}

/** 判定要素（tiers）を1つの確率にまとめる。基準＝いちばん広い条件（深さ（前後の区分も含む）・戻し）の確率 */
export function combineTiers(tiers: HoldTier[], opts: { reliability?: Reliability | null; calibration?: Calibration | null } = {}): Ensemble {
  const used = tiers.filter((t) => t.n > 0 && t.key);
  const baseT = tiers.find((t) => t.key === "depthRecWide") ?? used.reduce<HoldTier | null>((a, t) => (!a || t.n > a.n ? t : a), null);
  const p0 = baseT && baseT.n ? (baseT.held + 1) / (baseT.n + 2) : 0.5;
  const l0 = logit(p0);
  const rows: EnsembleRow[] = [];
  let sw = 0, sd = 0;
  for (const t of used) {
    const pS = (t.held + SHRINK_K * p0) / (t.n + SHRINK_K);
    const d = logit(pS) - l0;
    const sk = opts.reliability?.[t.key!];
    const w = (t.n / (t.n + SHRINK_K)) * reliabilityWeight(sk);
    sw += w; sd += w * d;
    rows.push({ key: t.key!, factor: t.factor ?? t.label, now: t.now ?? "", label: t.label, n: t.n, held: t.held, broke: t.broke, pHold: t.pHold, pBreak: t.pBreak, lowSample: t.lowSample, pShrunk: pS, weight: w, lift: d, skill: sk ? sk.skill : null, samples: t.samples });
  }
  rows.forEach((r) => { r.weight = sw > 0 ? r.weight / sw : 0; });
  const pRaw = sw > 0 ? sigmoid(l0 + sd / sw) : p0;
  const cal = opts.calibration && opts.calibration.m >= 30 ? opts.calibration : null;
  const p = cal ? sigmoid(cal.a + cal.b * logit(pRaw)) : pRaw;
  const top = rows.reduce<EnsembleRow | null>((a, r) => (!a || r.weight > a.weight ? r : a), null);
  return { pHold: r1(p * 100), pBreak: r1((1 - p) * 100), pRaw, p0, rows, topKey: top?.key ?? null, calibrated: !!cal, reliabilityUsed: !!opts.reliability && Object.keys(opts.reliability).length > 0 };
}

export type Judgment = { hold: MddHoldResult; ensemble: Ensemble | null; tiers: HoldTier[] };
/** その時点（prices の末尾）の底値判定：既存の要素＋追加の要素を総合する */
export function judge(prices: number[], stats: StatsTable, opts: { reliability?: Reliability | null; calibration?: Calibration | null; ind?: Indicators } = {}): Judgment {
  const hold = computeMddHoldProbability(prices, stats);
  if (!hold.applicable) return { hold, ensemble: null, tiers: [] };
  const tiers = [...hold.tiers, ...extraTiers(prices, hold, opts.ind ?? indicators(prices))];
  return { hold, ensemble: combineTiers(tiers, opts), tiers };
}

/* ---------------- 後からの答え合わせ（過去のDDでの検証） ---------------- */

/** 1つの判定時点：要素ごとの（縮小推定した）確率と、その後の結果（held＝その時点の底値を割らずにATH更新） */
export type BtPoint = { ep: number; idx: number; p0: number; preds: Record<string, number>; ns: Record<string, number>; held: boolean; pEns?: number };
export const BT_MIN_DD = -5;
export const BT_POINTS_PER_EP = 10;

/** 検証に使う過去のDD：底値まで-5%以上下げて、ATHを回復し終えたもの（古い順） */
export function backtestEpisodes(prices: number[]): Episode[] {
  return detectEpisodes(prices).filter((e) => e.resolve_idx !== null && e.min_dd <= BT_MIN_DD);
}

/** 1つの過去のDDの途中の時点で、その時点までのデータだけで判定し、結果と並べる */
export function backtestEpisode(prices: number[], e: Episode, perEp = BT_POINTS_PER_EP): BtPoint[] {
  const end = e.resolve_idx!;
  // DD-3%に届いた日から、ATHを回復する前日まで
  let first = -1;
  for (let k = e.start_idx; k < end; k++) if ((prices[k] / prices[e.pre_ath_idx] - 1) * 100 <= -3) { first = k; break; }
  if (first < 0) return [];
  const span = end - 1 - first;
  const ks = Array.from(new Set(Array.from({ length: perEp }, (_, i) => first + Math.round((span * i) / Math.max(1, perEp - 1))))).filter((k) => k < end);
  // 統計は、このDDが始まる前（直前ATHの日）までのデータで作る（それより後の結果を知らない状態で判定する）
  const stats = buildHoldStats(prices.slice(0, e.pre_ath_idx + 1));
  const out: BtPoint[] = [];
  for (const k of ks) {
    const pre = prices.slice(0, k + 1);
    const j = judge(pre, stats);
    if (!j.ensemble) continue;
    const tr = j.hold.applicable ? j.hold.state.trough_idx : k;
    let held = true;
    for (let x = k + 1; x < end; x++) if (prices[x] < prices[tr]) { held = false; break; }
    const preds: Record<string, number> = {}, ns: Record<string, number> = {};
    j.ensemble.rows.forEach((r) => { preds[r.key] = r.pShrunk; ns[r.key] = r.n; });
    out.push({ ep: e.pre_ath_idx, idx: k, p0: j.ensemble.p0, preds, ns, held });
  }
  return out;
}

/** 要素ごとの的中度：その要素の確率の外れ方（ブライア・スコア）を、基準の確率の外れ方と比べる（skill＞0なら基準より当たった） */
export function reliabilityFrom(points: { p0: number; preds: Record<string, number>; held: boolean }[]): Reliability {
  const acc: Record<string, { b: number; b0: number; m: number }> = {};
  for (const pt of points) {
    const y = pt.held ? 1 : 0;
    for (const [k, p] of Object.entries(pt.preds)) {
      const a = (acc[k] ||= { b: 0, b0: 0, m: 0 });
      a.b += (p - y) ** 2; a.b0 += (pt.p0 - y) ** 2; a.m++;
    }
  }
  const out: Reliability = {};
  for (const [k, a] of Object.entries(acc)) out[k] = { skill: a.b0 > 0 ? 1 - a.b / a.b0 : 0, m: a.m, brier: a.b / a.m, brierBase: a.b0 / a.m };
  return out;
}

/** 総合した確率の補正（ロジスティック回帰 y ~ a + b·logit(p)）。過去の判定が強気・弱気に偏っていれば直す。0・1寄りにならないよう弱く正則化 */
export function fitCalibration(pairs: { p: number; y: number }[]): Calibration {
  let a = 0, b = 1;
  const lam = 2; // (a,b) を (0,1) に寄せる強さ
  for (let it = 0; it < 25; it++) {
    let ga = lam * a, gb = lam * (b - 1), haa = lam, hab = 0, hbb = lam;
    for (const { p, y } of pairs) {
      const x = logit(p), q = sigmoid(a + b * x), w = q * (1 - q);
      ga += q - y; gb += (q - y) * x; haa += w; hab += w * x; hbb += w * x * x;
    }
    const det = haa * hbb - hab * hab;
    if (Math.abs(det) < 1e-12) break;
    const da = (hbb * ga - hab * gb) / det, db = (haa * gb - hab * ga) / det;
    a -= da; b -= db;
    if (Math.abs(da) + Math.abs(db) < 1e-7) break;
  }
  return { a, b: Math.max(0.2, Math.min(2, b)), m: pairs.length };
}

/** 判定時点の要素の確率から、総合した確率を出す（検証用。combineTiers と同じ計算） */
export function ensembleFromPoint(pt: { p0: number; preds: Record<string, number>; ns: Record<string, number> }, rel: Reliability | null, cal: Calibration | null): number {
  const l0 = logit(pt.p0);
  let sw = 0, sd = 0;
  for (const [k, p] of Object.entries(pt.preds)) {
    const n = pt.ns[k] ?? 0;
    const w = (n / (n + SHRINK_K)) * reliabilityWeight(rel?.[k]);
    sw += w; sd += w * (logit(p) - l0);
  }
  const raw = sw > 0 ? sigmoid(l0 + sd / sw) : pt.p0;
  return cal && cal.m >= 30 ? sigmoid(cal.a + cal.b * logit(raw)) : raw;
}

export type EpisodeSummary = { ep: number; trough: number; minDd: number; n: number; avgP: number; heldRate: number; hits: number; brier: number };
export type BacktestResult = {
  v: number; points: BtPoint[]; reliability: Reliability; calibration: Calibration | null;
  overall: { n: number; brier: number; brierBase: number; hitRate: number; hits: number };
  bins: { lo: number; hi: number; n: number; avgP: number; rate: number }[];
  episodes: EpisodeSummary[];
};

/**
 * 検証のまとめ：古いDDから順に、それより前のDDの答え合わせだけで重み・補正を決めて判定し直す（先の結果を知らない判定）。
 * 的中＝確率50%以上で底値確定、50%未満で底割れ、が実際と合った割合。extra＝DDごとに記録した毎日の判定の答え合わせ（同じDDの検証が無いものだけ使う）
 */
export function summarizeBacktest(points: BtPoint[], extra: { ep: number; p0: number; preds: Record<string, number>; ns: Record<string, number>; held: boolean }[] = []): BacktestResult {
  const eps = Array.from(new Set(points.map((p) => p.ep))).sort((a, b) => a - b);
  const known = new Set(eps);
  const extraUse = extra.filter((x) => !known.has(x.ep));
  const before: BtPoint[] = [];
  const pairs: { p: number; y: number }[] = [];
  for (const ep of eps) {
    const rel = before.length >= 20 ? reliabilityFrom(before) : null;
    const cal = pairs.length >= 30 ? fitCalibration(pairs) : null;
    const cur = points.filter((p) => p.ep === ep);
    cur.forEach((p) => { p.pEns = ensembleFromPoint(p, rel, cal); });
    // 補正は「重みだけで出した確率」で学ぶ（補正を補正しない）
    cur.forEach((p) => pairs.push({ p: ensembleFromPoint(p, rel, null), y: p.held ? 1 : 0 }));
    before.push(...cur);
  }
  const all = [...points, ...extraUse.map((x) => ({ ...x, idx: -1 }))];
  const reliability = reliabilityFrom(all);
  const relPairs = all.map((p) => ({ p: ensembleFromPoint(p, reliability, null), y: p.held ? 1 : 0 }));
  const calibration = relPairs.length >= 30 ? fitCalibration(relPairs) : null;
  const scored = points.filter((p) => p.pEns != null);
  const brier = scored.length ? scored.reduce((a, p) => a + (p.pEns! - (p.held ? 1 : 0)) ** 2, 0) / scored.length : 0;
  const brierBase = scored.length ? scored.reduce((a, p) => a + (p.p0 - (p.held ? 1 : 0)) ** 2, 0) / scored.length : 0;
  const hits = scored.filter((p) => (p.pEns! >= 0.5) === p.held).length;
  const bins = [0, 0.2, 0.4, 0.6, 0.8].map((lo) => {
    const hi = lo + 0.2;
    const xs = scored.filter((p) => p.pEns! >= lo && (hi >= 1 ? p.pEns! <= 1 : p.pEns! < hi));
    return { lo, hi, n: xs.length, avgP: xs.length ? xs.reduce((a, p) => a + p.pEns!, 0) / xs.length : 0, rate: xs.length ? xs.filter((p) => p.held).length / xs.length : 0 };
  });
  const episodes: EpisodeSummary[] = eps.map((ep) => {
    const xs = scored.filter((p) => p.ep === ep);
    return {
      ep, trough: -1, minDd: 0, n: xs.length,
      avgP: xs.length ? xs.reduce((a, p) => a + p.pEns!, 0) / xs.length : 0,
      heldRate: xs.length ? xs.filter((p) => p.held).length / xs.length : 0,
      hits: xs.filter((p) => (p.pEns! >= 0.5) === p.held).length,
      brier: xs.length ? xs.reduce((a, p) => a + (p.pEns! - (p.held ? 1 : 0)) ** 2, 0) / xs.length : 0,
    };
  });
  return { v: ENSEMBLE_VERSION, points, reliability, calibration, overall: { n: scored.length, brier, brierBase, hitRate: scored.length ? hits / scored.length : 0, hits }, bins, episodes };
}

/* ---------------- DDごとの毎日の判定の記録 ---------------- */

/** 記録1件（その日にダッシュボードが出した総合判定） */
export type MemoryRecord = { date: string; preAth: string; trough: string; troughPrice: number; athPrice: number; pHold: number; p0: number; preds: Record<string, number>; ns: Record<string, number>; v: number };
export type MemoryOutcome = "held" | "broke" | "pending";
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const dateKey = (d: Date | string) => (typeof d === "string" ? d.slice(0, 10) : ymd(d));

/** 今日の判定を記録の形にする */
export function memoryRecordOf(prices: number[], dates: (Date | string)[], j: Judgment): MemoryRecord | null {
  if (!j.ensemble || !j.hold.applicable) return null;
  const s = j.hold.state, last = prices.length - 1;
  const preds: Record<string, number> = {}, ns: Record<string, number> = {};
  j.ensemble.rows.forEach((r) => { preds[r.key] = Math.round(r.pShrunk * 1000) / 1000; ns[r.key] = r.n; });
  return { date: dateKey(dates[last]), preAth: dateKey(dates[s.pre_ath_idx]), trough: dateKey(dates[s.trough_idx]), troughPrice: prices[s.trough_idx], athPrice: prices[s.pre_ath_idx], pHold: j.ensemble.pHold, p0: Math.round(j.ensemble.p0 * 1000) / 1000, preds, ns, v: ENSEMBLE_VERSION };
}

/** 記録した判定の答え合わせ：その日のあと、底値を割る前にATHに戻ったか（held）、先に底値を割ったか（broke）、まだ分からないか */
export function outcomeOf(prices: number[], dates: (Date | string)[], rec: Pick<MemoryRecord, "date" | "troughPrice" | "athPrice">): MemoryOutcome {
  let i = dates.findIndex((d) => dateKey(d) === rec.date);
  if (i < 0) i = dates.findIndex((d) => dateKey(d) > rec.date) - 1;
  if (i < 0) return "pending";
  for (let k = i + 1; k < prices.length; k++) {
    if (prices[k] < rec.troughPrice) return "broke";
    if (prices[k] >= rec.athPrice) return "held";
  }
  return "pending";
}

/** 記録に今日の判定を足す（同じ日の記録は置き換え。DD（直前ATHの日）ごとに分けて持つ） */
export function addMemory(mem: Record<string, MemoryRecord[]>, rec: MemoryRecord): Record<string, MemoryRecord[]> {
  const list = (mem[rec.preAth] || []).filter((r) => r.date !== rec.date);
  list.push(rec);
  list.sort((a, b) => (a.date < b.date ? -1 : 1));
  return { ...mem, [rec.preAth]: list.slice(-1500) };
}

/** DDごとの記録の答え合わせのまとめ（結果が出た判定だけ数える） */
export function memorySummary(prices: number[], dates: (Date | string)[], mem: Record<string, MemoryRecord[]>) {
  return Object.entries(mem).map(([preAth, list]) => {
    const res = list.map((r) => ({ r, o: outcomeOf(prices, dates, r) }));
    const done = res.filter((x) => x.o !== "pending");
    const hits = done.filter((x) => (x.r.pHold >= 50) === (x.o === "held")).length;
    return { preAth, n: list.length, decided: done.length, hits, held: done.filter((x) => x.o === "held").length, last: list[list.length - 1], first: list[0], avgP: list.reduce((a, r) => a + r.pHold, 0) / Math.max(1, list.length) };
  }).sort((a, b) => (a.preAth < b.preAth ? 1 : -1));
}

/** 記録のうち結果が出た判定を、的中度の計算に使える形にする（ep＝直前ATHの日の番号） */
export function memoryPoints(prices: number[], dates: (Date | string)[], mem: Record<string, MemoryRecord[]>) {
  const out: { ep: number; p0: number; preds: Record<string, number>; ns: Record<string, number>; held: boolean }[] = [];
  for (const [preAth, list] of Object.entries(mem)) {
    const ep = dates.findIndex((d) => dateKey(d) === preAth);
    if (ep < 0) continue;
    for (const r of list) { const o = outcomeOf(prices, dates, r); if (o !== "pending") out.push({ ep, p0: r.p0, preds: r.preds, ns: r.ns, held: o === "held" }); }
  }
  return out;
}

/** 今回のDDの毎日の判定（DD-3%に届いた日から今日まで）。統計は全体のもの（今回のDDより前のDDはすべて回復済みのため同じ） */
export function dailyJudgments(prices: number[], stats: StatsTable, from: number, to: number, opts: { reliability?: Reliability | null; calibration?: Calibration | null } = {}): { idx: number; pHold: number | null; dd: number; mdd: number }[] {
  const ind = indicators(prices);
  const out: { idx: number; pHold: number | null; dd: number; mdd: number }[] = [];
  for (let k = from; k <= to; k++) {
    const pre = prices.slice(0, k + 1);
    const j = judge(pre, stats, { ...opts, ind: { ...ind, sma50: ind.sma50.slice(0, k + 1), sma200: ind.sma200.slice(0, k + 1), vol20: ind.vol20.slice(0, k + 1) } });
    const st = j.hold.applicable ? j.hold.state : null;
    out.push({ idx: k, pHold: j.ensemble ? j.ensemble.pHold : null, dd: st ? st.latest_dd : 0, mdd: st ? st.mdd : 0 });
  }
  return out;
}
