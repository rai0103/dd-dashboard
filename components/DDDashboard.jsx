"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ComposedChart, LineChart, Area, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceLine, ReferenceDot, ReferenceArea, ResponsiveContainer, PieChart, Pie, Cell, Brush, Customized,
} from "recharts";
import { computeRsi } from "@/lib/rsi";
import { proxyForHolding, buildProxySeries, performanceRows, stackedHoldingRows } from "@/lib/holdingProxies";
import { withInitialSnapshot, purchasesMatched, checkpointsMatched } from "@/lib/beginnerTrialSeed";
import { parseNkxBundle, parseStooqDaily, mergeNkx, nkxStoredRows, nkxNextStart, isStaleSinceTokyo } from "@/lib/nkxSeries";
import { DEFAULT_RSI_TRIGGER_SETTINGS, normalizeRsiTriggerSettings, statusFor, ymd as rsiYmd } from "@/lib/rsiTrigger";
import RsiTriggerPanel, { rsiBadge } from "@/components/RsiTriggerPanel";
import { Film, TrendingDown, TrendingUp, AlertTriangle, Info, ChevronRight, Clock, X, Upload, Download, RefreshCw, Database, Trash2, Zap, Copy, FileText, Activity, Layers, ListChecks, Smartphone, Monitor, Wallet, Gauge, Clapperboard, BarChart3, Play, Pause, Square, GripVertical, Camera, MessageSquare, Lock, Unlock, Pencil } from "lucide-react";
import { storage } from "@/lib/storage";
import { buildInvestmentWorkbook, mergeMonthInput, monthColumnFor, parseRakutenSummary, rakutenInputs, brokerInputs, templateLastDate, INPUT_FIELDS } from "@/lib/investmentAuto";
import { pullSyncAndApply, pushSyncNow, scheduleSyncPush, getLastSyncedAt, onSyncMergedFromRemote } from "@/lib/sync";
import { parseInvestmentExcel, computeOwnAssetDrawdown, computeBenchmarkCAGR, latestUsdJpyRates, fxImpact, simulateDcaBenchmark, performanceWindow, rebaseTwrIndex, periodTwr, simulateMonthlyRebasedBenchmark, accountChanges, resolveBeginnerTrial, trialAxis } from "@/lib/investmentPerformance";
import { computeRealHoldingsRanking } from "@/lib/realHoldingsRanking";
import { formatPct, calendarYearPrincipalChanges, calendarYearPriceTwr, calendarYearTwrMdd } from "@/lib/totalMetrics";
import { fxExposureOf } from "@/lib/fxExposure";
import { isStaleSince } from "@/lib/marketClock";
import { amountsByClass, largestRemainderPercent, allocationDiff, topHoldingsByClass, ddLabel } from "@/lib/currentAllocation";
import { RISK_CLASSES, classMixByAccount, monthlyClassRows, recordMonth, snapshotMixes, excelAccountOf, toPercentRow, toShares, dataMonth, RISK_CLASS_START_MONTH, RAKUTEN_ACCOUNT, addPastMonth, displayStartMonth, monthOfAsOf } from "@/lib/riskClassHistory";
import { computeAccelSensor, summarizeAccelForVideo, summarizeAthPaceForVideo } from "@/lib/accelSensor";
import { summarizeRollingReturnsForVideo } from "@/lib/rollingReturn";
import { summarizeDailyMoveBucketsForVideo } from "@/lib/dailyMoveBuckets";
import { findHistoricalAnalogs } from "@/lib/analogFinder";
import { buildVooEquivalentSeries } from "@/lib/sp500Synthetic";
import { buildYearSeries, completeYears, selectCompareYears, computeYearStats, averageYearStats, sortYearsBy, YEAR_PRESETS, presidentialTermYear } from "@/lib/yearCompare";
import { yearEventText, recoveryInfo, presidentFor } from "@/lib/yearEvents";
import { decodeCp932, parseTradeCsv, mergeTrades, computeRealizedEvents, aggregateRanking, splitRanking, periodOptions, emptyTradeHistory, TRADE_KIND_LABEL } from "@/lib/tradeHistory";
import { OWNER_RAKUTEN_SAKI, OWNER_RAKUTEN_SHIN, OWNER_MOOMOO, OWNER_OPTIONS, RAKUTEN_OWNERS, migrateHoldingsOwners, migrateAsOfKeys, detectRakutenOwnerFromFileName, ownerDisplayLabel } from "@/lib/owners";
import { BROKERS, brokerByKey, extractionToPreviewRows, previewRowsToHoldings, replaceBrokerHoldings, aggregateLabelsReplacedByBrokers, rowValue, reconcileWithAccountTotal, isPlausibleBrokerRate, guessBrokerRank, reconciliationTarget, sectionChecks, buildBrokerSummary, profitChecks, appendHoldingSnapshot, holdingChanges } from "@/lib/brokerImport";
import { importUserPrices, applyApiGold, applyApiSoxl, resetPriceField, goldHistoryFetchStart, fillMissingCloses } from "@/lib/priceSeries";
import { bundledCloseRows } from "@/lib/bundledCloses";
import { buildStatsTable, computeMddHoldProbability, depthBucketIndex, DEPTH_BUCKETS, LOW_SAMPLE_N, PROGRESSION_LEVELS, PACE_TIER_LABEL, countRsiBreaks } from "@/lib/bottomScore";
import { judge, backtestEpisodes, backtestEpisode, summarizeBacktest, memoryRecordOf, addMemory, memoryPoints, memorySummary, dailyJudgments, dateKey as ensDateKey, ENSEMBLE_VERSION, BT_POINTS_PER_EP } from "@/lib/bottomEnsemble";
import { computeYearForecast, yearForecastTrajectory, yearEndProjectionPath, computeNextYearForecast, computeQqqSpxCorrelation, buildAnnualReturns, presidentialCycleAverage, seasonalMonthlyAverages } from "@/lib/yearForecast";
import { buildQqqEquivalentSeries, parseNdxPreQqqCsv } from "@/lib/qqqSynthetic";
import { buildSoxlEquivalentSeries, parseSoxlPreListingCsv } from "@/lib/soxlSynthetic";
import { parseCSVLine, findCol, parseDateOnly, parseStooqCSV, BOM_RE } from "@/lib/csvPrice";
// [Stage E-5] 長尺動画作成UI（VideoCreateModalContent等）の廃止に伴い、そこでのみ使っていたimportを削除。
// buildVideoLongform・SP500_KANA・DEFAULT_CONTENT_SECTIONSは引き続きStage E-2のstorageキャッシュ書き込みで使用。
// 動画生成そのもの（音声合成・BGM・アバター・AIチャット等のライブラリ）はExplainerStudio.jsx側に一本化された。
import { buildVideoLongform, SP500_KANA, dailyPointsFromFull } from "@/lib/videoDataAdapter";
import { classifyDdCategory } from "@/lib/ddCategory";
import { DEFAULT_CONTENT_SECTIONS } from "@/lib/videoLongMd";
import { setupLaunchSingleton } from "@/lib/launchSingleton";

// Cloudflare Worker（当日のVOO/QQQ終値を返す。SP500はここでは扱わず引き続きCSV取り込み/直接入力で更新する）のエンドポイント。
// デプロイ先のURLに置き換えてください。
const STOCK_PRICES_API_URL = "https://stock-prices.shinichiogasawara0103.workers.dev/api/stock-prices";
// ゴールド（XAU/USD）の日次終値の履歴（同じWorker経由でTwelve Data time_seriesを取得。?start_date=YYYY-MM-DD で差分取得）。
const GOLD_HISTORY_API_URL = "https://stock-prices.shinichiogasawara0103.workers.dev/api/gold-history";
// 日経平均株価（^NKX）の日次終値（Worker経由でStooqから取得。?start_date=YYYY-MM-DD 以降の分）。
const NIKKEI_HISTORY_API_URL = "https://stock-prices.shinichiogasawara0103.workers.dev/api/nikkei-history";
// Stooqの日足（任意の銘柄）。保有銘柄の値動きの代用（指数・国内ETF・ドル円）に使う（lib/holdingProxies.ts）
const STOOQ_HISTORY_API_URL = "https://stock-prices.shinichiogasawara0103.workers.dev/api/stooq-history";

/* ---------------- design tokens ---------------- */
const C = {
  bg: "#0A0F1C", panel: "#111A2C", panel2: "#0D1424",
  border: "#22304C", borderSoft: "#1A2540",
  text: "#E7ECF3", textMuted: "#8592AC", textDim: "#56637F",
  teal: "#45C4B0", amber: "#D9A24B", rust: "#C0654B", rustSoft: "rgba(192,101,75,0.16)",
  violet: "#8B7FC7", blue: "#5B90C7",
  gray: "#7A8499", white: "#FFFFFF",
  nikkei: "#E2708F", // 日経平均（日本の赤を少し明るくしたピンク寄りの赤。DDのrust・暴落の赤と見分けやすい色）
  gold: "#F2D35B", // ゴールド（XAUUSD）系列。SP500（teal）・Nasdaq（violet）・DD節目線（amber）と見分けやすい明るい黄色
};
function depthColor(v) { if (v >= -3) return C.teal; if (v >= -18) return C.amber; return C.rust; }
function hexToRgb(hex) { const h = hex.replace("#", ""); return { r: parseInt(h.substring(0, 2), 16), g: parseInt(h.substring(2, 4), 16), b: parseInt(h.substring(4, 6), 16) }; }
function lerpColor(a, b, t) { const pa = hexToRgb(a), pb = hexToRgb(b); return `rgb(${Math.round(pa.r + (pb.r - pa.r) * t)},${Math.round(pa.g + (pb.g - pa.g) * t)},${Math.round(pa.b + (pb.b - pa.b) * t)})`; }
// 取り崩し色（rust）を白と50%ブレンドした明るい色。FIREトライアルチャートで「当月パフォーマンスと取り崩しが重なる区間」の色として使う。
C.rustLight = lerpColor(C.rust, C.white, 0.5);
// teal/rustを背景色に35%寄せた深い色。FIREトライアルチャートの「H2計・年計」（月次データではなく集計値であることが
// 一目で分かるよう、月次の当月パフォーマンス色/取り崩し色とは明度を変えた同系色）に使う。
C.tealDeep = lerpColor(C.teal, C.bg, 0.35);
C.rustDeep = lerpColor(C.rust, C.bg, 0.35);
function rankColor(rank) { const order = ["A", "B", "C", "D", "E"]; const idx = order.indexOf(rank); const t = idx / (order.length - 1); return t <= 0.5 ? lerpColor(C.teal, C.amber, t / 0.5) : lerpColor(C.amber, C.rust, (t - 0.5) / 0.5); }

const MILESTONES = [-3, -5, -8, -10, -12, -15, -18, -20, -25, -30, -35, -40, -45, -50];
// 表示期間内の最大DD%（最も深い下落）に応じてDD%軸の目盛りを動的に切り替える。
// 浅い局面ではDD3%等の初期リバランスポイントが見やすいよう細かく、深い局面では10%刻みに広げる。
// DD-3%はDD戦略の起点（最初のリバランスポイント）なので、表示期間に関わらず常に目盛に含める。
function ddAxisTicksForMaxDrawdown(maxDrawdownPct) {
  const abs = Math.abs(maxDrawdownPct);
  if (abs <= 5) return [0, -3, -5];
  if (abs <= 10) return [0, -3, -5, -8, -10];
  if (abs <= 20) return [0, -3, -5, -10, -15, -20];
  const top = Math.ceil(abs / 10) * 10;
  const ticks = [0, -3];
  for (let t = -10; t >= -top; t -= 10) ticks.push(t);
  return ticks;
}

/* ---------------- bundled seed data (~31y), used until real data is imported ---------------- */
function mulberry32(a) { return function () { let t = (a += 0x6d588f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function addTradingDay(d) { const nd = new Date(d); nd.setDate(nd.getDate() + 1); while (nd.getDay() === 0 || nd.getDay() === 6) nd.setDate(nd.getDate() + 1); return nd; }
function buildSeedSeries() {
  const rnd = mulberry32(11);
  const regimes = [[900, 0.34, 1.5], [230, -1.05, 2.3], [650, 0.32, 1.4], [420, -0.85, 2.5], [900, 0.30, 1.3], [110, -1.7, 3.3], [70, 1.9, 2.0], [1500, 0.27, 1.3], [260, -0.6, 2.1], [1600, 0.30, 1.4], [340, -0.95, 2.4], [1450, 0.28, 1.3], [330, -0.75, 2.0]];
  let price = 55; let date = new Date("1995-09-01"); const pts = [];
  for (const [len, drift, vol] of regimes) { for (let k = 0; k < len; k++) { price = Math.max(8, price + drift + (rnd() - 0.5) * vol); pts.push({ date, price: Number(price.toFixed(2)) }); date = addTradingDay(date); } }
  return pts;
}
const SEED_SERIES = buildSeedSeries();
// QQQ ETF上場（1999年3月10日）より前のNasdaq-100指数データ（lib/ndxPreQqqData.ts、出所：Stooq）。
// 起動のたびに毎回パースし直す必要はないため、モジュール読み込み時に一度だけ計算する。
const NDX_PRE_QQQ_SERIES = parseNdxPreQqqCsv();
// SOXL ETF上場（2010年3月11日）より前の合成データ（lib/soxlPreListingData.ts、SOXXから3倍＋補正値で換算・出所：Stooq）。
const SOXL_PRE_LISTING_SERIES = parseSoxlPreListingCsv();
// アプリに同梱した終値（SOXLの上場後の全期間・VOO/QQQの抜けた日。lib/bundledCloses.ts）。保存済みの値が無い日だけを補う
const BUNDLED_CLOSE_ROWS = bundledCloseRows();
// 日経平均株価の日次終値（lib/nkxData.ts、1949年5月16日〜バンドル作成日。出所：Stooq）。以降の日は起動時にWorkerから追加取得する。
const NKX_BUNDLE_SERIES = parseNkxBundle();

/* ---------------- CSV parsing (Stooq: Date,Open,High,Low,Close,Volume) ---------------- */
// parseCSVLine・findCol・parseDateOnly・BOM_RE・parseStooqCSV は lib/csvPrice.ts に切り出し済み（Stage E-1。挙動は変更していない）。
// <input type="date">のデフォルト値用：ブラウザのローカルタイムゾーンの「今日」を"YYYY-MM-DD"で返す。
// new Date().toISOString()はUTC基準のため、UTCより進んだタイムゾーン（JST等）ではローカルの日付が変わった直後から
// 最大9時間、UTC側はまだ前日のままで「今日」の初期値が実際の前日になってしまう（気づかず入力すると前日付で記録される）不具合があった。
function localYMD(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
// 本アプリの「データ出力」が生成する統合形式（見出し Date,SP500,VOO,QQQ,GOLD。GOLD列の無い旧形式も可）を検出してパースする。
// 日付は"-"/"/"区切り・ゼロ埋めなし（例:2026/9/3）どちらも parseDateOnly が吸収し、昇順・降順どちらの並びでも読めるよう都度ソートし直す。
// SP500をまとめて手入力・貼り付けでアップロードするケースにも対応できるよう、sp500/voo/qqqのいずれか1列でも
// 見出しに見つかれば統合形式として扱う（見つからない列は空配列を返す）。日付列すら見つからなければnullを返し、
// 呼び出し側は従来のStooq単一Close列形式へフォールバックする。
function parseCombinedTrackRecordCSV(text) {
  const normalized = text.replace(BOM_RE, "").trim();
  const lines = normalized.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (!lines.length) return null;
  const header = parseCSVLine(lines[0]).map((h) => h.trim().toLowerCase());
  const dateIdx = findCol(header, ["date", "日付"]);
  const sp500Idx = findCol(header, ["sp500", "s&p500"]);
  const vooIdx = findCol(header, ["voo"]);
  const qqqIdx = findCol(header, ["qqq"]);
  const goldIdx = findCol(header, ["gold", "xauusd"]);
  if (dateIdx === -1 || (sp500Idx === -1 && vooIdx === -1 && qqqIdx === -1 && goldIdx === -1)) return null;
  const sp500 = [], voo = [], qqq = [], gold = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    if (cols.length <= Math.max(dateIdx, sp500Idx, vooIdx, qqqIdx)) continue; // GOLD列は末尾のため、空欄で省略された行も他の列は読む
    const d = parseDateOnly(cols[dateIdx]);
    if (isNaN(d.getTime())) continue;
    const num = (idx) => { if (idx === -1) return null; const v = parseFloat(String(cols[idx]).replace(/,/g, "").trim()); return isNaN(v) ? null : v; };
    const sp = num(sp500Idx), vo = num(vooIdx), qq = num(qqqIdx), go = goldIdx < cols.length ? num(goldIdx) : null;
    if (sp !== null) sp500.push({ date: d, price: sp });
    if (vo !== null) voo.push({ date: d, price: vo });
    if (qq !== null) qqq.push({ date: d, price: qq });
    if (go !== null) gold.push({ date: d, price: go });
  }
  sp500.sort((a, b) => a.date - b.date);
  voo.sort((a, b) => a.date - b.date);
  qqq.sort((a, b) => a.date - b.date);
  gold.sort((a, b) => a.date - b.date);
  return { sp500, voo, qqq, gold };
}
const SPY_LISTING_DATE = new Date("1993-01-22"); // S&P500の実際の設定日（この日以前はS&P500の実データが存在しない）

/* ---------------- derived analytics (recomputed whenever the price series changes) ---------------- */
function analyzeEpisode(series) {
  const n = series.length; let athIdx = n - 1;
  for (let k = n - 1; k >= 0; k--) { if (series[k].dd === 0) { athIdx = k; break; } }
  const crossIdx = {};
  for (const t of MILESTONES) { let idx = -1; for (let k = athIdx; k < n; k++) { if (series[k].dd <= t) { idx = k; break; } } crossIdx[t] = idx; }
  let currentT = null, currentIdx = -1, prevT = null, prevIdx = -1;
  for (const t of MILESTONES) { if (crossIdx[t] !== -1) { prevT = currentT; prevIdx = currentIdx; currentT = t; currentIdx = crossIdx[t]; } }
  return { athIdx, crossIdx, currentT, currentIdx, prevT, prevIdx };
}
// 現在のDD%が到達済みの節目のうち最も深いものを選ぶ（例：DD-2%はまだ-3%未到達なのでATH、DD-6%は-5%到達済み・-8%未到達なのでDD-5%）。
function nearestModelRow(dd, modelRows = MODEL_ROWS) { const reached = modelRows.filter((r) => r.v <= 0 && dd <= r.v); return reached.length ? reached.reduce((deepest, r) => (r.v < deepest.v ? r : deepest)) : modelRows.find((r) => r.v === 0); }
// 全期間から「ATH→底値→回復（新ATH）」の下落局面を全て抽出する（DD%がminDD以下に達したもののみ、ノイズ除去）。
// 最後の局面が未回復（現在も下落中/回復モード）の場合は isOngoing:true として含める。
function findDDEpisodes(FULL, minDD) {
  const raw = [];
  let athIdx = 0;
  for (let i = 1; i < FULL.length; i++) {
    if (FULL[i].dd === 0) {
      let troughIdx = athIdx;
      for (let k = athIdx; k <= i; k++) { if (FULL[k].price < FULL[troughIdx].price) troughIdx = k; }
      if (FULL[troughIdx].dd <= minDD) raw.push({ athIdx, troughIdx, recoveryIdx: i, isOngoing: false });
      athIdx = i;
    }
  }
  const lastIdx = FULL.length - 1;
  if (athIdx < lastIdx) {
    let troughIdx = athIdx;
    for (let k = athIdx; k <= lastIdx; k++) { if (FULL[k].price < FULL[troughIdx].price) troughIdx = k; }
    if (FULL[troughIdx].dd <= minDD) raw.push({ athIdx, troughIdx, recoveryIdx: null, isOngoing: true });
  }
  return raw.map((e) => ({
    athIdx: e.athIdx, athDate: FULL[e.athIdx].date, athPrice: FULL[e.athIdx].price,
    troughIdx: e.troughIdx, troughDate: FULL[e.troughIdx].date, troughPrice: FULL[e.troughIdx].price, troughDD: FULL[e.troughIdx].dd,
    recoveryIdx: e.recoveryIdx, recoveryDate: e.recoveryIdx != null ? FULL[e.recoveryIdx].date : null, recoveryPrice: e.recoveryIdx != null ? FULL[e.recoveryIdx].price : null,
    isOngoing: e.isOngoing,
  }));
}
// DD3%級の押し目が年に何回発生するか（ddFreqPerYear）は、読み込まれているトラックレコード全体から都度算出される（computeTrackRecordStats参照）。
function freqPerYearFromP(p, ddFreqPerYear) { return (ddFreqPerYear !== null && ddFreqPerYear !== undefined) ? ddFreqPerYear * (p / 100) : null; }
function freqLabelFromP(p, ddFreqPerYear) {
  const perYear = freqPerYearFromP(p, ddFreqPerYear);
  if (perYear === null || perYear <= 0) return "算出不可";
  if (perYear >= 1) return `年に${perYear.toFixed(1)}回`;
  const years = 1 / perYear;
  return `${years < 10 ? years.toFixed(1) : Math.round(years)}年に1度`;
}
// 「現状分析」パネルの自動生成内容（毎日データ更新の都度、最新の状況から再計算される）。
// 本文は結論・データの要点だけの箇条書き（items）とし、各項目には根拠データのある画面への遷移先（link：setModalに渡す値）を付ける。
// 「サンプルが少ない」「参考値」などの留保・前提は本文に混ぜず、notes（ⓘのポップアップに表示する前提条件）へ分ける。
// 現在のDD局面を3フェーズに分類し、フェーズごとに異なる過去実績統計を差し込む：
//   フェーズ1：ATH更新後、まだDD-3%未到達（ボックス圏）→ BOX_STATS
//   フェーズ2：DD-3%到達済み、まだDD-5%未到達        → ATH_TO_DD3_STATS + speed35Backtest
//   フェーズ3：DD-5%到達済み                        → speed35Backtest（DD加速度アラートの詳細に委ねる要約のみ）
// フェーズとは別に、現在のエピソード（直近ATHから現在まで）で一度でもDD-3%圏に到達していれば、
// フェーズに関わらず「DD-3%圏への突入回数」の補助情報（DD3_ENTRY_STATS）を加える。
const ANALYSIS_DISCLAIMER = "※統計は過去傾向であり将来を保証するものではありません";
function lowSampleNote(stat, what) { return stat.lowSample ? `${what}は過去${stat.n}件と少数のため、参考値としてご覧ください。` : null; }
// 現状分析の各項目の遷移先（setModalに渡す値）と、リンクに表示するラベル。
const ANALYSIS_LINK_SPEED = { modal: { type: "speedAlert" }, label: "DD加速度アラート" };
const ANALYSIS_LINK_MODEL = { modal: { type: "modelDebug" }, label: "動的配分モデル" };
function crashRate(bucket, threshold) { const row = bucket.crashRates.find((c) => c.threshold === threshold); return row && row.rate !== null ? `${row.rate}%` : "算出不可"; }

// ②③④ DDマイルストーン到達時のCクラス買い増しペースに対するモディファイア（ポリシー定数）。
// バックテストの数値そのものではなく「その数値をどう使うか」という方針のため、固定値のまま管理する
// （将来の調整はこの定数を変更するだけでよい。効率カーブ側＝①は自動で再計算され続ける）。
const SPEED_MODIFIER = { "3日以内": 0.7, "4〜5日": 0.85, "6〜10日": 1.0, "11〜20日": 1.1, "21日超": 1.2 };
const ENTRY_COUNT_MODIFIER = { 1: 1.0, 2: 0.95, 3: 0.85, 4: 0.75, "5+": 0.6 };
const QQQ_AMPLIFICATION_ALERT_MULTIPLIER = 2; // 現在のQQQ増幅率が中央値の何倍以上で「著しく高い」とみなすか
const QQQ_MODIFIER_FACTOR = 0.9; // 著しく高い場合に買い増し額へ掛ける抑制係数
const QQQ_GAP_ALERT_THRESHOLD_PT = -5; // 現在のQQQギャップ（pt）が同程度の深さの過去平均よりこの値以上下振れしていたら注意表示

// ④QQQ/SP500の増幅率（qqqMaxDD/spMaxDD）の中央値を動的に算出する。SP500の各完了エピソードの期間
// （ATH〜底値）について、同じ期間内でのQQQ自身の最大DD（QQQ自身のATH基準）を求め、SP500の最大DDとの
// 比を取る。QQQデータの存在期間より前のエピソードは対象外（QQQは2000年前後からのデータのみのため）。
function computeQqqAmplificationStats(spEpisodes, qqqFULL) {
  if (!qqqFULL || !qqqFULL.length) return null;
  const qqqStart = qqqFULL[0].date, qqqEnd = qqqFULL[qqqFULL.length - 1].date;
  const ratios = [];
  for (const ep of spEpisodes.filter((e) => !e.isOngoing && e.troughDD < 0)) {
    if (ep.athDate < qqqStart || ep.troughDate > qqqEnd) continue;
    const inWindow = qqqFULL.filter((p) => p.date >= ep.athDate && p.date <= ep.troughDate);
    if (!inWindow.length) continue;
    const qqqMaxDD = Math.min(...inWindow.map((p) => p.dd));
    if (qqqMaxDD >= 0) continue;
    const ratio = qqqMaxDD / ep.troughDD;
    if (Number.isFinite(ratio) && ratio > 0) ratios.push(ratio);
  }
  if (!ratios.length) return { medianRatio: null, n: 0 };
  return { medianRatio: Number(median(ratios).toFixed(2)), n: ratios.length };
}
// ④' QQQとのDDギャップ（pt）統計。SP500の各完了エピソードについて、底値日・解消日時点でのQQQ自身のDD%
// （QQQ自身のATH基準）とSP500のDD%の差を深さバケット別に集計する。「現在の下落局面と同程度の深さの過去ケースでは、
// QQQとのギャップはどの程度が普通か」を底値判定パネルの参考情報として表示するために使う
// （SP500/NQ100のDDギャップ分析より。詳細はプロジェクトのdd-dashboard/sp500-qqq-dd-gap-analysis.md参照）。
function computeQqqGapStats(spEpisodes, qqqFULL) {
  if (!qqqFULL || !qqqFULL.length) return null;
  const qqqByDate = new Map(qqqFULL.map((p) => [p.date.getTime(), p.dd]));
  const qqqStart = qqqFULL[0].date, qqqEnd = qqqFULL[qqqFULL.length - 1].date;
  const rows = [];
  for (const ep of spEpisodes.filter((e) => !e.isOngoing && e.troughDD < 0)) {
    if (ep.athDate < qqqStart || ep.troughDate > qqqEnd) continue;
    const qAtTrough = qqqByDate.get(ep.troughDate.getTime());
    if (qAtTrough === undefined) continue;
    const gapAtTrough = Number((qAtTrough - ep.troughDD).toFixed(1));
    let gapAtResolve = null;
    if (ep.recoveryDate && ep.recoveryDate <= qqqEnd) {
      const qAtResolve = qqqByDate.get(ep.recoveryDate.getTime());
      if (qAtResolve !== undefined) gapAtResolve = Number(qAtResolve.toFixed(1)); // SP500側のDDは解消時点でほぼ0のためQQQのDDそのものがgap相当
    }
    rows.push({ depth: ep.troughDD, gapAtTrough, gapAtResolve });
  }
  if (!rows.length) return null;
  const withResolveAll = rows.filter((r) => r.gapAtResolve !== null);
  const overall = { n: rows.length, pctStillDownAtResolve: withResolveAll.length ? Number((withResolveAll.filter((r) => r.gapAtResolve <= -3).length / withResolveAll.length * 100).toFixed(1)) : null };
  const byBucket = DEPTH_BUCKETS.map((b) => {
    const sub = rows.filter((r) => r.depth <= b.upper && r.depth > b.lower);
    if (!sub.length) return null;
    const withResolve = sub.filter((r) => r.gapAtResolve !== null);
    return {
      key: b.key, label: b.label, n: sub.length,
      avgGapAtTrough: Number(median(sub.map((r) => r.gapAtTrough)).toFixed(1)),
      pctStillDownAtResolve: withResolve.length ? Number((withResolve.filter((r) => r.gapAtResolve <= -3).length / withResolve.length * 100).toFixed(1)) : null,
    };
  }).filter(Boolean);
  return { n: rows.length, overall, byBucket };
}
// VOO底値判定パネル／モーダルの参考情報：現在のQQQとのDDギャップが同程度の深さの過去ケースと比べて広いか（注意）、
// ATH圏ならQQQがまだ未回復か、を1つのオブジェクトにまとめる。instrumentLabelがVOO以外、またはQQQデータ未取込
// （qqqGapStats/currentQqqDDがnull）の場合はnull（何も表示しない）。
function deriveQqqGapInfo(h, instrumentLabel, qqqGapStats, currentQqqDD) {
  if (instrumentLabel !== "VOO" || !qqqGapStats || currentQqqDD === null) return null;
  if (h.applicable) {
    const bi = depthBucketIndex(h.state.mdd);
    const bucket = bi === -1 ? null : qqqGapStats.byBucket.find((b) => b.key === DEPTH_BUCKETS[bi].key);
    if (!bucket) return null;
    const currentGap = Number((currentQqqDD - h.state.latest_dd).toFixed(1));
    const alert = currentGap - bucket.avgGapAtTrough <= QQQ_GAP_ALERT_THRESHOLD_PT;
    return { kind: "live", currentGap, bucket, alert };
  }
  if (currentQqqDD <= -3 && qqqGapStats.overall.pctStillDownAtResolve !== null) {
    return { kind: "resolved", currentQqqDD, pctStillDownAtResolve: qqqGapStats.overall.pctStillDownAtResolve };
  }
  return null;
}
// ⑤ 各DDマイルストーン到達時のCクラス買い増し額 = ベース配分額（①の動的モデルの目標C%と現在C%保有比率の差）
//   × 速度モディファイア（②） × 突入回数モディファイア（③） × QQQ警戒モディファイア（④）。
// 抑制された差額は別台帳を持たず現金（A）として保有され続ける想定：次回計算時にも現在のC%保有比率がまだ
// 低いままなら同じギャップが再度現れるため、状態を持たなくても自然に「より深い水準への繰り越し」になる。
function computeDynamicAllocationAdvisory(d, dQqq, qqqAmplification, currentHoldingPct, totalValue) {
  const ddOnlyRows = d.trackRecord.dynamicModelRows.filter((r) => r.v <= -3);
  const nextRow = ddOnlyRows.find((r) => d.currentDD > r.v) ?? null; // まだ到達していない直近の節目
  if (!nextRow || !totalValue) return null;
  const baseGapPt = nextRow.C - currentHoldingPct.C;
  if (baseGapPt <= 0) return null;
  const baseAmount = totalValue * (baseGapPt / 100);

  const speedBucket = d.daysSinceDDStart !== null ? speed35Bucket(d.daysSinceDDStart, d.trackRecord.speed35Backtest) : null;
  const speedMod = speedBucket ? (SPEED_MODIFIER[speedBucket.label] ?? 1) : 1;

  const entries = countDd3Entries(d.currentEpisodeCurve.map((p) => p.dd));
  const entryKey = entries > 0 ? (entries >= 5 ? "5+" : entries) : null;
  const entryMod = entryKey !== null ? (ENTRY_COUNT_MODIFIER[entryKey] ?? 1) : 1;

  let qqqMod = 1, qqqRatio = null, qqqAlert = false;
  if (dQqq && qqqAmplification?.medianRatio && d.currentDD < 0) {
    qqqRatio = dQqq.currentDD / d.currentDD;
    if (Number.isFinite(qqqRatio) && qqqRatio >= qqqAmplification.medianRatio * QQQ_AMPLIFICATION_ALERT_MULTIPLIER) { qqqMod = QQQ_MODIFIER_FACTOR; qqqAlert = true; }
  }

  const totalMod = speedMod * entryMod * qqqMod;
  return {
    milestoneLabel: nextRow.label, baseAmount: Math.round(baseAmount), adjustedAmount: Math.round(baseAmount * totalMod), suppressionRate: Number(((1 - totalMod) * 100).toFixed(1)),
    speedLabel: speedBucket?.label ?? null, speedMod, entries, entryKey, entryMod,
    qqqRatio: qqqRatio !== null ? Number(qqqRatio.toFixed(2)) : null, qqqMedian: qqqAmplification?.medianRatio ?? null, qqqMod, qqqAlert,
  };
}
// ⑥ 現状分析に追加する、抑制係数の内訳を含む買い増し額の項目（該当なしならnull）。
function buildDynamicAllocationItem(advisory) {
  if (!advisory) return null;
  const speedPart = advisory.speedLabel ? `速度「${advisory.speedLabel}」` : "速度区分未確定";
  const qqqPart = advisory.qqqRatio !== null ? `QQQ増幅率${advisory.qqqRatio}倍${advisory.qqqAlert ? "（警戒水準）" : ""}` : "QQQ増幅率算出不可";
  const suppressPart = advisory.suppressionRate > 0 ? `計画から${advisory.suppressionRate}%抑制・` : "";
  return { text: `${advisory.milestoneLabel}到達時のCクラス買い増し額：¥${advisory.adjustedAmount.toLocaleString()}（${suppressPart}${speedPart}・突入${advisory.entries}回・${qqqPart}）`, link: ANALYSIS_LINK_MODEL };
}
function buildRebalanceItem(d, currentHoldingPct, totalValue) {
  let maxCat = "A", maxDiff = 0;
  for (const cat of CATS) {
    const diff = Number((currentHoldingPct[cat] - d.modelRow[cat]).toFixed(1));
    if (Math.abs(diff) > Math.abs(maxDiff)) { maxDiff = diff; maxCat = cat; }
  }
  const maxDiffAmount = Math.round((totalValue * maxDiff) / 100);
  const direction = maxDiff >= 0 ? "過多" : "不足";
  const verdict = Math.abs(maxDiff) >= 4 ? "リバランス推奨" : "バランス良好";
  return { text: `配分：${d.modelRow.label}の推奨比で${maxCat}クラスが${Math.abs(maxDiff).toFixed(1)}%（${maxDiffAmount >= 0 ? "+" : "-"}¥${Math.abs(maxDiffAmount).toLocaleString()}）${direction} → ${verdict}`, link: { modal: { type: "rank", rank: maxCat }, label: `${maxCat}クラスの明細` } };
}
// フェーズ1：ATH更新後・DD-3%未到達（ボックス圏、または当日ATH更新）。
function buildPhase1Analysis(d, items, notes) {
  const statusLabel = d.daysSinceATH === 0 ? "ATH更新中" : "ボックス圏";
  items.push({ text: `${statusLabel}：ATH（${fmtYMD(d.athDate)}）から${d.daysSinceATH}日・DD${d.currentDD.toFixed(1)}%`, link: ANALYSIS_LINK_SPEED });
  const stat = findBoxStat(d.daysSinceATH);
  if (stat) {
    items.push({ text: `ATH未更新が${boxStatRangeLabel(stat)}続いた過去ケース（n=${stat.n}）：最終的にATH更新${stat.athRate.toFixed(1)}%／DD-3%到達${stat.dd3Rate.toFixed(1)}%`, link: ANALYSIS_LINK_SPEED });
    notes.push(lowSampleNote(stat, `ATH未更新が${boxStatRangeLabel(stat)}続いたケース`));
  }
}
// フェーズ2：DD-3%到達済み・DD-5%未到達。
function buildPhase2Analysis(d, items, notes) {
  const dd3Str = d.speedAlert.d3Date ? fmtYMD(d.speedAlert.d3Date) : "—";
  const daysAthToDd3 = d.ddStartIdx !== -1 ? d.ddStartIdx - d.episode.athIdx : null;
  items.push({ text: `DD-3%到達：${dd3Str}（ATHの${fmtYMD(d.athDate)}から${daysAthToDd3 !== null ? daysAthToDd3 : "—"}日）・現在DD${d.currentDD.toFixed(1)}%`, link: ANALYSIS_LINK_SPEED });
  const athStat = findAthToDd3Stat(daysAthToDd3);
  if (athStat) {
    items.push({ text: `同程度の期間（${athToDd3RangeLabel(athStat)}、n=${athStat.n}）：DD-5%到達${athStat.reach5Rate.toFixed(1)}%（平均${athStat.speedMeanDays.toFixed(1)}日）・最終DD平均${athStat.finalDDMean.toFixed(1)}%／中央値${athStat.finalDDMedian.toFixed(1)}%・DD-15%以上の下落${athStat.crash15Rate.toFixed(1)}%`, link: ANALYSIS_LINK_SPEED });
    notes.push(lowSampleNote(athStat, `${athToDd3RangeLabel(athStat)}したケース`));
  }
  const daysSinceDD3 = d.daysSinceDDStart;
  const bucket = daysSinceDD3 !== null ? speed35Bucket(daysSinceDD3, d.trackRecord.speed35Backtest) : null;
  if (bucket) items.push({ text: `速度区分「${bucket.label}」（DD-3%到達から${daysSinceDD3}日、n=${bucket.n}）：最終DD-15%以上${crashRate(bucket, -15)}／-20%以上${crashRate(bucket, -20)}／-30%以上${crashRate(bucket, -30)}`, link: ANALYSIS_LINK_SPEED });
}
// フェーズ3：DD-5%到達済み。詳細はDD加速度アラートに委ね、ここでは要約のみ表示する。
function buildPhase3Analysis(d, items) {
  const dd5Str = d.speedAlert.d5Date ? fmtYMD(d.speedAlert.d5Date) : "—";
  items.push({ text: `DD-5%到達済み：${dd5Str}・現在DD${d.currentDD.toFixed(1)}%`, link: ANALYSIS_LINK_SPEED });
  const idx3 = d.episode.crossIdx[-3], idx5 = d.episode.crossIdx[-5];
  const speed35 = (idx3 !== -1 && idx5 !== -1) ? idx5 - idx3 : null;
  const bucket = speed35 !== null ? speed35Bucket(speed35, d.trackRecord.speed35Backtest) : null;
  if (bucket) items.push({ text: `速度区分「${bucket.label}」（n=${bucket.n}）：最終DD-15%以上${crashRate(bucket, -15)}／-20%以上${crashRate(bucket, -20)}／-30%以上${crashRate(bucket, -30)}／-40%以上${crashRate(bucket, -40)}／-50%以上${crashRate(bucket, -50)}`, link: ANALYSIS_LINK_SPEED });
}
// 戻り値：{ items: [{ text, link: { modal, label } }], notes: [string] }
function buildAnalysis(d, currentHoldingPct, totalValue, dQqq, qqqAmplification) {
  const items = [], notes = [];
  if (d.currentDD <= -5) buildPhase3Analysis(d, items, notes);
  else if (d.currentDD <= -3) buildPhase2Analysis(d, items, notes);
  else buildPhase1Analysis(d, items, notes);
  buildDd3EntryAnalysis(d, items, notes);
  const advisory = computeDynamicAllocationAdvisory(d, dQqq, qqqAmplification, currentHoldingPct, totalValue);
  const allocationItem = buildDynamicAllocationItem(advisory);
  if (allocationItem) {
    items.push(allocationItem);
    notes.push("買い増し額の抑制分は現金として温存し、より深い下落局面での買い増しに繰り越す前提です。");
  }
  items.push(buildRebalanceItem(d, currentHoldingPct, totalValue));
  notes.push("過去実績はVOO（上場前はSP500指数をVOO換算した長期履歴）の日次終値から都度算出した統計です。統計は過去傾向であり、将来を保証するものではありません。");
  return { items, notes: notes.filter(Boolean) };
}

// trackRecordOverride を渡すと、この系列自身の実績ではなく渡された統計（節目間の進行確率・最終到達確率・速度別確率など）を使う。
// VOO/QQQは track record として使うには期間が短いため、最も長い実績があるSP500（本系列）の統計をVOO/QQQの速度アラートにも流用するために使用する。
// opts.currency："USD"（既定・$表記）か "JPY"（円表記。日経平均）。opts.market："US"（既定）か "JP"（未更新の判定を東京市場の時間で行う）。
function computeAll(rawSeries, trackRecordOverride, opts = {}) {
  let ath = 0;
  const FULL = rawSeries.map((p, i) => { ath = Math.max(ath, p.price); return { i, date: p.date, price: p.price, ath, dd: Number((((p.price / ath) - 1) * 100).toFixed(2)) }; });
  // 評価額/DDチャートのRSI（14日・ワイルダー方式）。日次終値の全期間から計算し、各日の点に持たせる（表示期間で間引いても値は正確）
  const rsi = computeRsi(FULL.map((p) => p.price), 14);
  FULL.forEach((p, i) => { p.rsi = rsi[i]; });
  const last = FULL[FULL.length - 1];
  const currentDD = last.dd, currentPrice = last.price, currentATH = last.ath;
  const isDrawdown = currentDD <= -3;
  const mode = isDrawdown ? "下落モード" : "最高値更新モード";
  const episode = analyzeEpisode(FULL);
  const episodes = findDDEpisodes(FULL, -3); // 過去も含む全DD局面（チャートの重要ポイント表示・トラックレコード集計用）
  const trackRecord = trackRecordOverride ?? computeTrackRecordStats(FULL, episodes); // 読み込まれている実データから都度算出する進行確率・速度統計
  const ddStartIdx = episode.crossIdx[-3];
  const daysSinceDDStart = ddStartIdx !== -1 ? last.i - FULL[ddStartIdx].i : null;
  const daysSinceCurrentThreshold = episode.currentIdx !== -1 ? last.i - FULL[episode.currentIdx].i : null;
  const legDays = (episode.prevIdx !== -1 && episode.currentIdx !== -1) ? FULL[episode.currentIdx].i - FULL[episode.prevIdx].i : null;
  const isEntryLeg = episode.prevT === -3 && episode.currentT === -5;
  const currentTLabel = currentDD <= -50 ? "-50%以上" : (episode.currentT !== null ? `${episode.currentT}%` : "—");
  const currentEpisodeCurve = FULL.slice(episode.athIdx, last.i + 1).map((p, idx) => ({ day: idx, dd: p.dd, rsi: p.rsi ?? null })); // day=0が直近ATH（DD0%）起点。暴落比較チャートの各局面と同じ基準に揃える
  const speedCategory = legDays !== null ? (legDays <= 5 ? "急落" : "緩慢") : null;
  const nextProg = episode.currentT !== null ? trackRecord.progression.find((r) => r.from === episode.currentT) : null;
  const modelRow = nearestModelRow(currentDD, trackRecord.dynamicModelRows);
  const currentLevelP = currentTLabel === "-3%" ? 100 : (trackRecord.finalReach.find((r) => r.label === currentTLabel)?.p ?? null);
  const currentFreqLabel = currentLevelP !== null ? freqLabelFromP(currentLevelP, trackRecord.ddFreqPerYear) : null;
  const athDate = FULL[episode.athIdx].date; // 直近の下落局面の起点となった最高値更新日
  const daysSinceATH = last.i - FULL[episode.athIdx].i; // 前回最高値（DD3%後）からの経過日数
  let troughIdx = episode.athIdx; // 前回ATHから現在までの局面における底値（最安値）
  for (let k = episode.athIdx; k <= last.i; k++) { if (FULL[k].price < FULL[troughIdx].price) troughIdx = k; }
  const trough = FULL[troughIdx];
  const nextMilestone = MILESTONES.find((t) => currentDD > t) ?? null; // 現在のDD%からまだ到達していない直近の節目
  const distanceToNextMilestone = nextMilestone !== null ? Number((nextMilestone - currentDD).toFixed(1)) : null;
  const nextMilestonePrice = nextMilestone !== null ? currentATH * (1 + nextMilestone / 100) : null;
  const speedAlert = computeSpeedAlert(FULL, last, episode, currentDD, trackRecord);
  return { currency: opts.currency || "USD", market: opts.market || "US", FULL, last, currentDD, currentPrice, currentATH, isDrawdown, mode, episode, ddStartIdx, daysSinceDDStart, daysSinceCurrentThreshold, legDays, isEntryLeg, currentTLabel, currentEpisodeCurve, speedCategory, nextProg, modelRow, currentLevelP, currentFreqLabel, athDate, daysSinceATH, trough, episodes, trackRecord, nextMilestone, distanceToNextMilestone, nextMilestonePrice, speedAlert };
}
// vooQqqSeries（{date, voo?, qqq?}の配列。IndexedDBキー名は歴史的経緯で"spy_voo_price_history"のまま）から
// 指定フィールドのみを抽出し、computeAllにそのまま渡せる{date,price}系列に変換する。
function seriesFromVooQqq(vooQqqSeries, field) {
  return vooQqqSeries.filter((p) => p[field] != null).map((p) => ({ date: p.date, price: p[field] })).sort((a, b) => a.date - b.date);
}
// 前営業日（系列上の直前の日）比の変化率（%）。系列が2件未満なら算出不可。
function dayChangePct(dObj) {
  if (!dObj || dObj.FULL.length < 2) return null;
  const prevPrice = dObj.FULL[dObj.FULL.length - 2].price;
  return ((dObj.last.price / prevPrice) - 1) * 100;
}
// 現在のDD（ドローダウン）の深さを「小幅な下落・軽い調整・小幅調整・調整・弱気相場・暴落・歴史的暴落」に分類し（lib/ddCategory.tsの共通定義）、
// その節目の発生頻度（年に1度程度）をcrashFrequency（閾値は-10%〜-45%までしか無い）から引いて返す。
// crashFrequencyは-10%〜-45%の行しか無いため、-10%より浅い呼び名（小幅な下落〜小幅調整）は頻度なし、
// -45%より深い節目は-45%の行で代用する（呼び名の境界そのものは lib/ddCategory.ts の定義のまま）。
function ddCategoryInfo(currentDD, crashFrequency) {
  const bucket = classifyDdCategory(currentDD);
  const lookupThreshold = Math.max(bucket.thresholdPct, -45);
  const row = (crashFrequency || []).find((r) => r.threshold === lookupThreshold);
  return { label: bucket.label, thresholdPct: bucket.thresholdPct, avgIntervalYears: row?.avgIntervalYears ?? null };
}
// 直近n営業日分の{date, price, dd}を古い順で返す（動画・ショート動画制作用の直近チャートデータとして利用）。
function recentNTradingDays(FULL, n) {
  return FULL.slice(-n).map((p) => ({ date: p.date, price: p.price, dd: p.dd }));
}
// 動画制作（主にショート動画の冒頭スライド用）の、前日比・現在のDD分類・直近7営業日をまとめたナレーション文。
function buildOpeningSlideNarration(dayChg, currentDD, ddCat) {
  const chgText = dayChg !== null ? `${dayChg >= 0 ? "+" : ""}${dayChg.toFixed(2)}%` : "—";
  const freqText = ddCat.avgIntervalYears != null ? `${ddCat.avgIntervalYears}年に1度程度発生する` : "";
  const range = ddCat.thresholdPct === 0 ? "DD-3%未満" : `DD${ddCat.thresholdPct}%以上`;
  return `S&P500は、前日比${chgText}、現在のDD（ドローダウン）は${currentDD.toFixed(1)}%で、${freqText}${ddCat.label}（${range}）の水準です。直近7営業日のチャートを動的折れ線グラフで表示します。`;
}

/* ---------------- トラックレコード統計（読み込まれている実データから都度算出） ---------------- */
// 節目間の進行確率・DD-3%到達からの最終到達確率で扱う節目の刻み。
const FINAL_REACH_LEVELS = [-5, -8, -10, -12, -15, -18, -20, -25, -30, -35, -40, -45, -50];
const PROGRESSION_PAIRS = [[-3, -5], [-5, -8], [-8, -10], [-10, -12], [-12, -15], [-15, -18], [-18, -20], [-20, -25], [-25, -30], [-30, -35], [-35, -40], [-40, -45], [-45, -50]];
const SPEED_BUCKETS = [
  { label: "3日以内", min: 0, max: 3 }, { label: "4〜5日", min: 4, max: 5 }, { label: "6〜10日", min: 6, max: 10 },
  { label: "11〜20日", min: 11, max: 20 }, { label: "21日超", min: 21, max: Infinity },
];
const CRASH_THRESHOLDS = [-15, -20, -30, -40, -50]; // バックテスト表の「深い下落の到達率」列（最終DD到達水準別）
// 速度バケット内の各エピソード（{ep, speed35}）について、閾値ごとの最終到達率（%）を計算する。
// ep.troughDD（最終的な最大ドローダウン）を閾値と比較する点は既存の「DD-15%以上」列と同じロジックで、閾値だけを配列で拡張している。
function calcCrashRatesByThreshold(episodesInBucket, thresholds) {
  const n = episodesInBucket.length;
  return thresholds.map((t) => {
    const count = episodesInBucket.filter((r) => r.ep.troughDD <= t).length;
    return { threshold: t, rate: n > 0 ? Math.round((count / n) * 100) : null, count };
  });
}
// 局面（ATH→回復、未回復なら現在まで）について、各節目(-3,-5,-8,-10,-15,-20...)への到達までの営業日数を計測する。
function episodeCrossDays(FULL, ep) {
  const endIdx = ep.isOngoing ? FULL.length - 1 : ep.recoveryIdx;
  const cross = {};
  for (const t of MILESTONES) {
    let found = null;
    for (let k = ep.athIdx; k <= endIdx; k++) { if (FULL[k].dd <= t) { found = k - ep.athIdx; break; } }
    cross[t] = found;
  }
  return cross;
}
// ---- ここから：DD深度・加速度に応じた動的配分モデルのための算出ロジック ----
// いずれも「読み込まれているトラックレコード（SP500日次価格）から都度算出する」統計。
// CSVが更新されるたびに再計算され、ハードコードされた固定値としては保持しない。

// ピアソンの相関係数はpearsonCorrelation（暴落類似度ランキングで定義済み）を再利用する。
function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
// DD-3%圏への「複数回出入り」統計（動的算出版）。完了エピソード（dd3Episodes=findDDEpisodes(FULL,-3)の完了分）を
// countDd3Entriesで求めた突入回数ごとにグルーピングし、回数別の最終DD中央値・平均期間・DD-15%以上の到達率を求める。
// 5回以上は「5+」ビンとして1グループにまとめる（個々のnが小さく、特殊な長期停滞相場を含みやすいため）。
function computeDd3EntryStats(FULL, dd3Episodes) {
  const rows = dd3Episodes.filter((e) => !e.isOngoing).map((e) => ({
    entries: countDd3Entries(FULL.slice(e.athIdx, e.recoveryIdx + 1).map((p) => p.dd)),
    troughDD: e.troughDD,
    durationDays: (e.recoveryDate - e.athDate) / 86400000,
  })).filter((r) => r.entries > 0);
  const groups = new Map();
  for (const r of rows) { const key = Math.min(r.entries, 5); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(r); }
  const stats = [1, 2, 3, 4, 5].map((key) => {
    const g = groups.get(key) ?? [];
    const n = g.length;
    if (!n) return null;
    return {
      entries: key, n,
      finalDDMedian: Number(median(g.map((r) => r.troughDD)).toFixed(1)),
      avgDurationDays: Number((g.reduce((s, r) => s + r.durationDays, 0) / n).toFixed(1)),
      crash15Rate: Number(((g.filter((r) => r.troughDD <= -15).length / n) * 100).toFixed(1)),
      lowSample: key === 5, // 「5回以上」ビンは特殊な長期停滞相場を含みうるため常に参考値扱いにする
    };
  }).filter(Boolean);
  const overallN = rows.length;
  const multiEntryCount = rows.filter((r) => r.entries >= 2).length;
  return {
    stats,
    n: overallN,
    overallRate: overallN > 0 ? Number(((multiEntryCount / overallN) * 100).toFixed(1)) : null,
    correlations: {
      entriesVsFinalDD: Number((pearsonCorrelation(rows.map((r) => r.entries), rows.map((r) => r.troughDD)) ?? 0).toFixed(3)),
      entriesVsDuration: Number((pearsonCorrelation(rows.map((r) => r.entries), rows.map((r) => r.durationDays)) ?? 0).toFixed(3)),
    },
  };
}
function findDd3EntryStat(entries, dd3EntryStats) {
  if (!entries || entries <= 0 || !dd3EntryStats) return null;
  const key = Math.min(entries, 5);
  return dd3EntryStats.stats.find((s) => s.entries === key) ?? null;
}

// ①DD到達水準別「押し目買い効率」カーブ。各水準に新規到達した日（前日はその水準より浅かった日）をイベントと
// して抽出し、そこから1/3/6/12ヶ月後（営業日21/63/126/252日）のフォワードリターンの平均÷標準偏差＝
// 効率スコアを算出する（高いほど、その水準からの押し目買いが歴史的に効率的＝リターンが安定して取れている）。
const EFFICIENCY_MILESTONE_LEVELS = [-5, -8, -10, -12, -15, -18, -20, -25, -30, -40, -50];
const FORWARD_RETURN_HORIZONS = [{ label: "1ヶ月", days: 21 }, { label: "3ヶ月", days: 63 }, { label: "6ヶ月", days: 126 }, { label: "12ヶ月", days: 252 }];
function sampleStdev(arr, mean) {
  if (arr.length < 2) return null;
  return Math.sqrt(arr.reduce((s, v) => s + (v - mean) ** 2, 0) / (arr.length - 1));
}
function computeMilestoneEfficiency(FULL, level) {
  const entryIdxs = [];
  for (let i = 0; i < FULL.length; i++) {
    const below = FULL[i].dd <= level, wasBelow = i > 0 && FULL[i - 1].dd <= level;
    if (below && !wasBelow) entryIdxs.push(i);
  }
  const horizons = FORWARD_RETURN_HORIZONS.map((h) => {
    const returns = entryIdxs.map((idx) => idx + h.days).filter((fi) => fi < FULL.length).map((fi) => ((FULL[fi].price / FULL[fi - h.days].price) - 1) * 100);
    const n = returns.length;
    const mean = n ? returns.reduce((s, v) => s + v, 0) / n : null;
    const stdev = n >= 2 ? sampleStdev(returns, mean) : null;
    const efficiency = (stdev !== null && stdev > 0) ? mean / stdev : null;
    return { label: h.label, days: h.days, n, mean: mean !== null ? Number(mean.toFixed(2)) : null, stdev: stdev !== null ? Number(stdev.toFixed(2)) : null, efficiency: efficiency !== null ? Number(efficiency.toFixed(3)) : null };
  });
  const validEff = horizons.map((h) => h.efficiency).filter((e) => e !== null);
  const efficiencyScore = validEff.length ? Number((validEff.reduce((s, v) => s + v, 0) / validEff.length).toFixed(3)) : null;
  return { level, eventCount: entryIdxs.length, horizons, efficiencyScore };
}
function computeMilestoneEfficiencyCurve(FULL) { return EFFICIENCY_MILESTONE_LEVELS.map((level) => computeMilestoneEfficiency(FULL, level)); }

// 効率スコアが低い/負/算出不可の区間でも配分の重みが0や負にならないための下限（ポリシー定数）。
const EFFICIENCY_FLOOR = 0.05;
// 事象数（イベント件数）が少ない水準の効率スコアを、他の水準の中央値へ縮小（シュリンケージ）する信頼度定数。
// 例：EFFICIENCY_CREDIBILITY_K=20の場合、n=20件で「生スコア50%・中央値50%」の重みになる。
// DD-50%等はサンプルが数件しかなく生スコアが極端な外れ値になりやすいため、この縮小がないと最終区間の
// 重みだけが不自然に支配的になり、進捗ペース全体が歪む（実データで確認済み。ModelDebugContentで生値も確認可能）。
const EFFICIENCY_CREDIBILITY_K = 20;
// MODEL_ROWSのDD-3%→DD-50%の間で、目標配分を再配分する対象区間（区間の終端の節目ラベルで表す）。
const DYNAMIC_MODEL_INTERVALS = ["DD-5%", "DD-8%", "DD-10%", "DD-15%", "DD-20%", "DD-30%", "DD-50%"];
// ①のロジック本体：DD-3%とDD-50%の目標配分（MODEL_ROWSの固定アンカー。方針判断のため変更しない）は維持したまま、
// その間の各節目（DD-5〜DD-30%）のA〜E目標配分を、区間終端の効率スコア（信頼度シュリンケージ後）に比例した
// 重みで再配分する（効率が悪い区間＝重み小＝その節目までの進み方が緩やか、効率が良い区間＝重み大＝進み方が急）。
// 5クラスとも同じ「進捗曲線」を共有するため、Cクラスだけでなく、深いDDでA/BからD/Eへ資金移動していく
// 既存モデルの形（DD-3%終点からDD-50%終点への到達ペース）もそのまま効率カーブで再配分される。
function buildDynamicModelRows(FULL, efficiencyCurve) {
  const effByLevel = new Map(efficiencyCurve.map((e) => [e.level, e]));
  const validScores = efficiencyCurve.map((e) => e.efficiencyScore).filter((s) => s !== null);
  const priorScore = validScores.length ? median(validScores) : 0; // 中央値は外れ値（n極小の水準）の影響を受けにくい
  const rowByLabel = new Map(MODEL_ROWS.map((r) => [r.label, r]));
  const start = rowByLabel.get("DD-3%"), end = rowByLabel.get("DD-50%");
  const weights = DYNAMIC_MODEL_INTERVALS.map((label) => {
    const row = rowByLabel.get(label);
    const e = effByLevel.get(row.v);
    const rawScore = e?.efficiencyScore ?? null;
    const credibility = e ? e.eventCount / (e.eventCount + EFFICIENCY_CREDIBILITY_K) : 0;
    const shrunkScore = rawScore !== null ? credibility * rawScore + (1 - credibility) * priorScore : priorScore;
    return { label, v: row.v, efficiencyScore: rawScore, shrunkScore: Number(shrunkScore.toFixed(3)), weight: Math.max(EFFICIENCY_FLOOR, shrunkScore) };
  });
  const totalWeight = weights.reduce((s, w) => s + w.weight, 0);
  const fractionByLabel = new Map();
  let cumulative = 0;
  for (const w of weights) { cumulative += w.weight; fractionByLabel.set(w.label, cumulative / totalWeight); }

  // 端数調整は最大剰余法（largest remainder method）で行い、各行のA〜E合計が常にちょうど100になるようにする。
  const buildRow = (row, frac) => {
    const raw = {}; for (const cat of CATS) raw[cat] = start[cat] + frac * (end[cat] - start[cat]);
    const floorVal = {}; let sumFloor = 0;
    for (const cat of CATS) { floorVal[cat] = Math.floor(raw[cat]); sumFloor += floorVal[cat]; }
    const needed = 100 - sumFloor;
    const order = [...CATS].sort((a, b) => (raw[b] - floorVal[b]) - (raw[a] - floorVal[a]));
    const result = { ...floorVal };
    for (let i = 0; i < needed; i++) result[order[i % order.length]] += 1;
    return { label: row.label, v: row.v, ...result };
  };
  const rows = MODEL_ROWS.map((row) => (fractionByLabel.has(row.label) ? buildRow(row, fractionByLabel.get(row.label)) : { ...row }));
  return { rows, weights, totalWeight };
}
// ---- ここまで：動的配分モデルのための算出ロジック ----

// アップロード・更新された実際の価格推移（トラックレコード）から、進行確率・速度別統計をその都度算出する。
// 静的な想定値ではなく、読み込まれている全期間のデータに応じて自動的に更新される。
function computeTrackRecordStats(FULL, episodes) {
  const completed = episodes.filter((e) => !e.isOngoing); // 未回復（現在進行中）の局面は最終到達点が未確定のため集計対象から除く
  const n = completed.length;
  const totalYears = FULL.length > 1 ? (FULL[FULL.length - 1].date - FULL[0].date) / (365.25 * 86400000) : 0;
  const ddFreqPerYear = (n > 0 && totalYears > 0) ? n / totalYears : null;

  const reachCount = (t) => completed.filter((e) => e.troughDD <= t).length;
  const finalReach = [{ label: "-3%", p: n > 0 ? 100 : null, hits: n }];
  for (const t of FINAL_REACH_LEVELS) finalReach.push({ label: `${t}%`, p: n > 0 ? Number(((reachCount(t) / n) * 100).toFixed(1)) : null, hits: reachCount(t) });
  const beyond50 = completed.filter((e) => e.troughDD < -50).length;
  finalReach.push({ label: "-50%以上", p: n > 0 ? Number(((beyond50 / n) * 100).toFixed(1)) : null, hits: beyond50 });

  // 深さを問わず「ATH更新→次のATH更新」の間に発生した全ての下落局面（ごく浅い押し目も含む）のうち、-3%まで到達した割合。
  const allDips = findDDEpisodes(FULL, 0).filter((e) => !e.isOngoing);
  const dipCount = allDips.length;
  const dipToD3Count = allDips.filter((e) => e.troughDD <= -3).length;
  const dipToD3Rate = dipCount > 0 ? Number(((dipToD3Count / dipCount) * 100).toFixed(1)) : null;

  const progression = [
    { from: "dip", to: -3, label: "下落発生→-3%", p: dipToD3Rate, hits: dipToD3Count, n: dipCount },
    ...PROGRESSION_PAIRS.map(([from, to]) => {
      const reachedFrom = from === -3 ? completed : completed.filter((e) => e.troughDD <= from);
      const reachedTo = reachedFrom.filter((e) => e.troughDD <= to);
      return { from, to, p: reachedFrom.length > 0 ? Number(((reachedTo.length / reachedFrom.length) * 100).toFixed(1)) : null, hits: reachedTo.length, n: reachedFrom.length, watershed: from === -8 && to === -10 };
    }),
  ];

  const crossings = completed.map((ep) => ({ ep, cross: episodeCrossDays(FULL, ep) }));
  const reachedD5 = crossings.filter((c) => c.cross[-3] !== null && c.cross[-5] !== null).map((c) => ({ ep: c.ep, speed35: c.cross[-5] - c.cross[-3] }));
  const speed35Backtest = SPEED_BUCKETS.map((b) => {
    const inBucket = reachedD5.filter((r) => r.speed35 >= b.min && r.speed35 <= b.max);
    const avgFinalDD = inBucket.length ? Number((inBucket.reduce((s, r) => s + r.ep.troughDD, 0) / inBucket.length).toFixed(1)) : null;
    const crashRates = calcCrashRatesByThreshold(inBucket, CRASH_THRESHOLDS);
    return { label: b.label, min: b.min, max: b.max, n: inBucket.length, crashRates, avgFinalDD };
  });
  const deepRatesFor = (group) => {
    const denom = group.length;
    const rate = (t) => denom > 0 ? Math.round((group.filter((r) => r.ep.troughDD <= t).length / denom) * 100) : null;
    return { "-8": rate(-8), "-10": rate(-10), "-15": rate(-15), "-20": rate(-20) };
  };
  const speedTable = { fast: deepRatesFor(reachedD5.filter((r) => r.speed35 <= 5)), slow: deepRatesFor(reachedD5.filter((r) => r.speed35 >= 6)) };
  const crashEpisodes = reachedD5.filter((r) => r.ep.troughDD <= -15);
  const crashFastCount = crashEpisodes.filter((r) => r.speed35 <= 5).length;
  const crashFastShare = crashEpisodes.length > 0 ? Math.round((crashFastCount / crashEpisodes.length) * 100) : null;
  const fastAll = reachedD5.filter((r) => r.speed35 <= 5);
  const fastCrashRate = fastAll.length > 0 ? Math.round((fastAll.filter((r) => r.ep.troughDD <= -15).length / fastAll.length) * 100) : null;
  const fastMissRate = fastCrashRate !== null ? 100 - fastCrashRate : null;

  const dd3EntryStats = computeDd3EntryStats(FULL, episodes);
  const milestoneEfficiency = computeMilestoneEfficiencyCurve(FULL);
  const dynamicModel = buildDynamicModelRows(FULL, milestoneEfficiency);

  return {
    n, totalYears, ddFreqPerYear, finalReach, progression, speed35Backtest, speedTable, reachedD5Count: reachedD5.length, crashEpisodeCount: crashEpisodes.length, crashFastCount, crashFastShare, fastCrashRate, fastMissRate, dipCount, dipToD3Count, dipToD3Rate,
    dd3EntryStats, milestoneEfficiency, dynamicModelRows: dynamicModel.rows, dynamicModelWeights: dynamicModel.weights,
  };
}
function speed35Bucket(days, speed35Backtest) { return speed35Backtest.find((r) => days >= r.min && days <= r.max) ?? null; }
function classifySpeed35(days) { if (days <= 5) return "fast"; if (days >= 21) return "slow"; return "mid"; }
// 現在進行中の下落局面について、速度（各節目への到達日数）から警戒度を判定する。
// 局面はATH更新のたびにリセットされる（episodeが直近ATH起点で再計算されるため、前局面の速度を引きずらない）。
function computeSpeedAlert(FULL, last, episode, currentDD, trackRecord) {
  const athIdx = episode.athIdx;
  const idx3 = episode.crossIdx[-3], idx5 = episode.crossIdx[-5], idx8 = episode.crossIdx[-8];
  const d3 = idx3 !== -1 ? idx3 - athIdx : null;
  const d5 = idx5 !== -1 ? idx5 - athIdx : null;
  const d8 = idx8 !== -1 ? idx8 - athIdx : null;
  const speed35 = (d3 !== null && d5 !== null) ? d5 - d3 : null;
  const speed38 = (d3 !== null && d8 !== null) ? d8 - d3 : null;
  const d3Date = idx3 !== -1 ? FULL[idx3].date : null;
  const d5Date = idx5 !== -1 ? FULL[idx5].date : null;
  const d8Date = idx8 !== -1 ? FULL[idx8].date : null;

  if (currentDD > -3) return { level: "normal", currentDD };

  if (currentDD > -5) {
    const daysSinceDD3 = idx3 !== -1 ? last.i - idx3 : null;
    let hint = null;
    if (daysSinceDD3 !== null) {
      if (daysSinceDD3 >= 21) hint = "緩慢な滑り出し（深い下落の兆候は薄い）";
      else if (daysSinceDD3 <= 3) hint = "速い滑り出し、DD5%到達に注意";
    }
    return { level: "pending5", currentDD, d3Date, daysSinceDD3, hint };
  }

  if (currentDD > -8) {
    const category = speed35 !== null ? classifySpeed35(speed35) : null;
    const deepProb = trackRecord.speedTable[category === "fast" ? "fast" : "slow"]; // 「中間」はデータが無いため緩慢側を目安に流用
    const warnLabel = category === "fast" ? "急落・警戒" : category === "slow" ? "緩慢・安心寄り" : "中間";
    const action = category === "fast" ? "レバを外す/減らす、守りを固める。ただし66%は空振り→全撤退はしない"
      : category === "slow" ? "慌てない、押し目買いを検討（早売り防止）"
      : "通常のDD連動で段階対応";
    return { level: "confirmed5", currentDD, speed35, category, warnLabel, action, deepProb, d3Date, d5Date, backtestRow: speed35 !== null ? speed35Bucket(speed35, trackRecord.speed35Backtest) : null };
  }

  const speed38Category = speed38 !== null ? (speed38 <= 10 ? "急速（V字型）" : "緩慢（2007型）") : null;
  return {
    level: "deep8", currentDD, speed35, speed38, speed38Category, d3Date, d5Date, d8Date,
    warnLabel: "本格下落・確定", action: "守りを固め切る、レバ外し切る、現金の弾は温存（底はまだ先）",
  };
}
function speedAlertAccent(sa) {
  if (sa.level === "normal") return C.textDim;
  if (sa.level === "pending5") return C.amber;
  if (sa.level === "confirmed5") return sa.category === "fast" ? C.rust : sa.category === "slow" ? C.teal : C.amber;
  return C.rust;
}

/* ---------------- allocation model ---------------- */
const MODEL_ROWS = [
  { label: "+15%", v: 15, A: 12, B: 12, C: 36, D: 22, E: 18 }, { label: "+10%", v: 10, A: 13, B: 12, C: 37, D: 22, E: 16 },
  { label: "+5%", v: 5, A: 14, B: 13, C: 38, D: 20, E: 15 }, { label: "ATH", v: 0, A: 15, B: 13, C: 40, D: 20, E: 12 },
  { label: "DD-3%", v: -3, A: 14, B: 13, C: 41, D: 20, E: 12 }, { label: "DD-5%", v: -5, A: 15, B: 14, C: 42, D: 19, E: 10 },
  { label: "DD-8%", v: -8, A: 16, B: 15, C: 42, D: 18, E: 9 }, { label: "DD-10%", v: -10, A: 17, B: 16, C: 42, D: 17, E: 8 },
  { label: "DD-15%", v: -15, A: 16, B: 16, C: 42, D: 18, E: 8 }, { label: "DD-20%", v: -20, A: 14, B: 15, C: 40, D: 19, E: 12 },
  { label: "DD-30%", v: -30, A: 10, B: 12, C: 38, D: 22, E: 18 }, { label: "DD-50%", v: -50, A: 6, B: 9, C: 33, D: 25, E: 27 },
];
const CATS = ["A", "B", "C", "D", "E"];
// 表示スペース節約用のカテゴリー短縮名（A〜Eランクの説明文生成に使用）。
const CATEGORY_SHORT_LABEL = {
  "SP500": "SP500", "Nasdaq": "Nasdaq", "日本（N225・Topix）": "日本株",
  "個別（米）": "個別（米）", "個別（日）": "個別（日）", "ゴールド": "ゴールド", "現金": "現金",
  "テックETF・投信（米）": "テック投信（米）", "テックETF・投信（日）": "テック投信（日）",
  "高配当ETF・投信（米）": "高配当投信（米）", "高配当ETF・投信（日）": "高配当投信（日）",
  "その他ETF・投信（米）": "その他投信（米）", "その他ETF・投信（日）": "その他投信（日）",
  "レバレッジETF（米）": "レバ（米）", "レバレッジETF（日）": "レバ（日）", "暗号資産": "暗号資産", "その他": "その他",
};
// 保有銘柄を実際に走査し、A〜E各ランクに含まれるカテゴリー（評価額の大きい順・重複排除）から説明文を動的に生成する。
function rankCategoryLabels(holdings) {
  const sums = { A: {}, B: {}, C: {}, D: {}, E: {} };
  for (const h of holdings) {
    if (!sums[h.rank]) continue;
    sums[h.rank][h.category] = (sums[h.rank][h.category] || 0) + h.amount;
  }
  const result = {};
  for (const rank of CATS) {
    const catSums = sums[rank];
    const cats = Object.keys(catSums).sort((a, b) => catSums[b] - catSums[a]);
    result[rank] = cats.length ? cats.map((c) => CATEGORY_SHORT_LABEL[c] ?? c).join("・") : "該当なし";
  }
  return result;
}

/* ---------------- category taxonomy (fixed list) ---------------- */
const CATEGORIES = [
  "SP500", "Nasdaq", "日本（N225・Topix）", "個別（米）", "個別（日）", "ゴールド", "現金",
  "テックETF・投信（米）", "テックETF・投信（日）", "高配当ETF・投信（米）", "高配当ETF・投信（日）",
  "その他ETF・投信（米）", "その他ETF・投信（日）", "レバレッジETF（米）", "レバレッジETF（日）", "暗号資産", "その他",
];
const CATEGORY_COLORS = {
  "SP500": C.teal, "Nasdaq": C.blue, "日本（N225・Topix）": "#BE7A63",
  "個別（米）": "#7C8DB0", "個別（日）": "#C9A06A", "ゴールド": C.amber, "現金": "#7FA37A",
  "テックETF・投信（米）": C.violet, "テックETF・投信（日）": "#C77FB0",
  "高配当ETF・投信（米）": "#4FA0A6", "高配当ETF・投信（日）": "#A3A24B",
  "その他ETF・投信（米）": "#7B9BC7", "その他ETF・投信（日）": "#B98F6A",
  "レバレッジETF（米）": C.rust, "レバレッジETF（日）": "#D98F7A", "暗号資産": "#E0B44C", "その他": C.textDim,
  // 投資収支Excel（実績パフォーマンス）由来の口座単位評価額。個別銘柄の内訳は持たないため、
  // 口座名そのものをカテゴリー名として扱う（rankCategoryLabelsのフォールバック表示にもそのまま使われる）。
  "moomoo証券": C.violet, "Coin Check": C.amber, "iDeCo": "#7FA37A", "大和コネクト証券": "#BE7A63",
};
// カテゴリー別のデフォルトA〜Eランク（自動推定・分割時に使用。ユーザーは行ごとに自由に上書き可能。
// データ入力画面の「カテゴリー別ランク設定」で変更でき、その場合はここでの値より優先される）
const CATEGORY_DEFAULT_RANK = {
  "SP500": "C", "Nasdaq": "D", "日本（N225・Topix）": "A", "個別（米）": "D", "個別（日）": "D",
  "ゴールド": "B", "現金": "A", "テックETF・投信（米）": "D", "テックETF・投信（日）": "D",
  "高配当ETF・投信（米）": "A", "高配当ETF・投信（日）": "A",
  "その他ETF・投信（米）": "D", "その他ETF・投信（日）": "D",
  "レバレッジETF（米）": "E", "レバレッジETF（日）": "E", "暗号資産": "E", "その他": "D",
};

/* ---------------- checkpoints (DD戦略とは別に、ユーザーが任意に設定する保有比率の基準。最大5件) ---------------- */
const CHECKPOINT_SLOTS = 5;
function emptyCheckpoint() { return { enabled: false, label: "", targetType: "category", targetValues: [], direction: "max", thresholdPct: 5 }; }
const DEFAULT_CHECKPOINTS = [
  { enabled: true, label: "レバレッジETF", targetType: "category", targetValues: ["レバレッジETF（米）", "レバレッジETF（日）"], direction: "max", thresholdPct: 5 },
  emptyCheckpoint(), emptyCheckpoint(), emptyCheckpoint(), emptyCheckpoint(),
];
// チェックポイント1件を実際の保有銘柄に対して評価し、判定文を生成する（基準を満たしていればnullではなく「基準内」の文を返す）。
function evaluateCheckpoint(cp, holdings, totalValue) {
  if (!cp || !cp.enabled || !cp.targetValues || cp.targetValues.length === 0 || !totalValue) return null;
  const field = cp.targetType === "rank" ? "rank" : "category";
  const matchSum = holdings.reduce((s, h) => (cp.targetValues.includes(h[field]) ? s + h.amount : s), 0);
  const actualPct = (matchSum / totalValue) * 100;
  const threshold = Number(cp.thresholdPct) || 0;
  const isMax = cp.direction === "max";
  const overBy = isMax ? actualPct - threshold : threshold - actualPct;
  const label = cp.label?.trim() || cp.targetValues.join("+");
  const directionLabel = isMax ? "以内" : "以上";
  if (overBy <= 0) {
    return { ok: true, text: `${label}は全体の${threshold}%${directionLabel}で、現在${actualPct.toFixed(1)}%です（基準内）。`, actualPct, threshold, overBy: 0, overByValue: 0 };
  }
  const overByValue = Math.round((totalValue * overBy) / 100);
  const diffAmountMan = Math.round(overByValue / 10000);
  const verb = isMax ? "超過" : "不足";
  return { ok: false, text: `${label}は全体の${threshold}%${directionLabel}：現在${actualPct.toFixed(1)}%なので${overBy.toFixed(1)}%（約${diffAmountMan.toLocaleString()}万円）${verb}しています。`, actualPct, threshold, overBy, overByValue };
}

/* ---------------- portfolio holdings (default/seed — replaced once real data is imported) ---------------- */
const HOLDINGS_DEFAULT = [
  { id: "seed-1", name: "eMAXIS Slim 米国株式(S&P500)", category: "SP500", currency: "円", rank: "C", account: "特定", owner: OWNER_RAKUTEN_SHIN, amount: 8200000 },
  { id: "seed-2", name: "S&P500", category: "SP500", currency: "ドル", rank: "C", account: "特定", owner: OWNER_RAKUTEN_SAKI, amount: 6400000 },
  { id: "seed-3", name: "楽天SP500", category: "SP500", currency: "円", rank: "C", account: "NISA成長", owner: OWNER_RAKUTEN_SHIN, amount: 3100000 },
  { id: "seed-4", name: "2521 円ヘッジSP500", category: "SP500", currency: "円", rank: "B", account: "特定", owner: OWNER_RAKUTEN_SAKI, amount: 1400000 },
  { id: "seed-5", name: "QQQ", category: "Nasdaq", currency: "ドル", rank: "D", account: "特定", owner: OWNER_RAKUTEN_SHIN, amount: 4200000 },
  { id: "seed-6", name: "eMAXIS NASDAQ100", category: "Nasdaq", currency: "円", rank: "D", account: "NISA成長", owner: OWNER_RAKUTEN_SAKI, amount: 2600000 },
  { id: "seed-7", name: "FANG+", category: "テックETF・投信（米）", currency: "円", rank: "D", account: "特定", owner: OWNER_RAKUTEN_SHIN, amount: 1800000 },
  { id: "seed-8", name: "金プラス(株分)", category: "テックETF・投信（米）", currency: "円", rank: "D", account: "特定", owner: OWNER_RAKUTEN_SHIN, amount: 700000 },
  { id: "seed-9", name: "SPXL", category: "SP500", currency: "ドル", rank: "E", account: "特定", owner: OWNER_RAKUTEN_SHIN, amount: 1500000 },
  { id: "seed-10", name: "SOXL", category: "テックETF・投信（米）", currency: "ドル", rank: "E", account: "特定", owner: OWNER_RAKUTEN_SHIN, amount: 900000 },
  { id: "seed-11", name: "GLD", category: "ゴールド", currency: "ドル", rank: "B", account: "特定", owner: OWNER_RAKUTEN_SAKI, amount: 3300000 },
  { id: "seed-12", name: "金プラス(金分)", category: "ゴールド", currency: "円", rank: "A", account: "特定", owner: OWNER_RAKUTEN_SHIN, amount: 700000 },
  { id: "seed-13", name: "HDV", category: "高配当ETF・投信（米）", currency: "ドル", rank: "A", account: "特定", owner: OWNER_RAKUTEN_SAKI, amount: 2100000 },
  { id: "seed-14", name: "日経高配当(399A)", category: "高配当ETF・投信（日）", currency: "円", rank: "A", account: "NISAつみたて", owner: OWNER_RAKUTEN_SHIN, amount: 1900000 },
  { id: "seed-15", name: "ITA(防衛)", category: "その他ETF・投信（米）", currency: "ドル", rank: "B", account: "特定", owner: OWNER_RAKUTEN_SHIN, amount: 1600000 },
  { id: "seed-16", name: "現金(円)", category: "現金", currency: "円", rank: "A", account: "—", owner: OWNER_RAKUTEN_SHIN, amount: 4800000 },
  { id: "seed-17", name: "現金(ドル)", category: "現金", currency: "ドル", rank: "A", account: "—", owner: OWNER_RAKUTEN_SAKI, amount: 2200000 },
];
// field="fxExposure"は保存済みの値ではなく lib/fxExposure.ts の判定（実質通貨エクスポージャー）でまとめる（為替タブ・サマリー出力用）。
function groupByField(holdings, field) { const map = {}; for (const h of holdings) { const k = field === "fxExposure" ? fxExposureOf(h) : h[field]; map[k] = (map[k] || 0) + h.amount; } return Object.entries(map).map(([k, v]) => ({ name: k, value: v })); }
// A〜Eランク別表示は割合に関わらずA→B→C→D→Eの固定順、それ以外の表示は構成比の大きい順（降順）。
function sortGroupedForView(data, view) {
  if (view === "rank") { const order = CATS; return [...data].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name)); }
  return [...data].sort((a, b) => b.value - a.value);
}
// カテゴリー数が多い円グラフを見やすくするため、構成比上位n件のみ表示しそれ以降は「その他」にまとめる
// （dataは事前に降順ソート済みである前提。既存の「その他」があればそこに合算し重複させない）。
function aggregateTopN(data, n) {
  if (data.length <= n) return data;
  const top = data.slice(0, n).map((g) => ({ ...g }));
  const restSum = data.slice(n).reduce((s, g) => s + g.value, 0);
  const idx = top.findIndex((g) => g.name === "その他");
  if (idx !== -1) top[idx].value += restSum;
  else top.push({ name: "その他", value: restSum });
  return top;
}
function holdingsTotal(holdings) { return holdings.reduce((s, h) => s + h.amount, 0); }
function currentHoldingPctFromHoldings(holdings) {
  const total = holdingsTotal(holdings) || 1;
  const byRank = groupByField(holdings, "rank");
  const pct = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  for (const r of byRank) if (pct[r.name] !== undefined) pct[r.name] = Number(((r.value / total) * 100).toFixed(1));
  return pct;
}
// A〜Eクラスごとの実績評価額（円）。「A〜E配分乖離」の実績%の前に金額を添えて表示するために使う。
function currentHoldingAmountFromHoldings(holdings) {
  const byRank = groupByField(holdings, "rank");
  const amount = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  for (const r of byRank) if (amount[r.name] !== undefined) amount[r.name] = r.value;
  return amount;
}
// クラス（A〜E）内でのNISA枠（非課税・NISA成長/つみたて）と特定（それ以外全て）の内訳金額・シェアを算出する。
function isNisaAccount(account) { return account === "NISA成長" || account === "NISAつみたて"; }
function calcNisaBreakdown(holdings, rankClass) {
  const classHoldings = holdings.filter((h) => h.rank === rankClass);
  const nisaValue = classHoldings.filter((h) => isNisaAccount(h.account)).reduce((sum, h) => sum + h.amount, 0);
  const tokuteiValue = classHoldings.filter((h) => !isNisaAccount(h.account)).reduce((sum, h) => sum + h.amount, 0);
  const total = nisaValue + tokuteiValue;
  return {
    nisaValue,
    nisaPct: total > 0 ? (nisaValue / total) * 100 : 0,
    tokuteiValue,
    tokuteiPct: total > 0 ? (tokuteiValue / total) * 100 : 0,
    total,
  };
}
const CURRENCY_COLORS = { "ドル": C.teal, "円": C.amber };
const OWNER_COLORS = { [OWNER_RAKUTEN_SHIN]: C.blue, [OWNER_RAKUTEN_SAKI]: "#C77FB0", [OWNER_MOOMOO]: C.violet, "moomoo証券": C.violet, "Coin Check": C.amber, "iDeCo": "#7FA37A", "大和コネクト証券": "#BE7A63" };
function colorForView(view, key) { return view === "category" ? (CATEGORY_COLORS[key] || C.textDim) : view === "currency" ? CURRENCY_COLORS[key] : view === "owner" ? (OWNER_COLORS[key] || C.textDim) : rankColor(key); }
function fieldForView(view) { return view === "category" ? "category" : view === "currency" ? "fxExposure" : view === "owner" ? "owner" : "rank"; }

// ---- 投資収支Excel（実績パフォーマンス／investment_performance_data）由来の口座別評価額を、
//      楽天証券の保有銘柄データ（holdings）とは独立したデータソースとして扱いつつ、
//      A〜E配分乖離・ポートフォリオ構成の各表示にだけ合算して反映するための変換。
//      楽天証券のholdings配列自体は一切変更しない（互いに再計算・保存の影響を与えない）ため、
//      個別銘柄の編集・削除・チェックポイント判定・リバランス提案（楽天証券の保有銘柄が対象）には含めない。
const VIRTUAL_ACCOUNT_CONFIG = [
  { label: "moomoo証券", rank: "D", currency: "ドル" },
  { label: "Coin Check", rank: "E", currency: "ドル" },
  { label: "iDeCo", rank: "B", currency: "ドル" },
  { label: "大和コネクト証券", rank: "B", currency: "円" },
];
// 口座ごとに直近の非null評価額を取得する（口座間で更新済みの日付がずれていてもそれぞれ独立して最新値を拾う）。
function latestAccountValue(accountSeries, label) {
  for (let i = accountSeries.length - 1; i >= 0; i--) {
    const v = accountSeries[i].accounts[label];
    if (v != null) return v;
  }
  return null;
}
function latestAccountDate(accountSeries, label) {
  for (let i = accountSeries.length - 1; i >= 0; i--) if (accountSeries[i].accounts[label] != null) return accountSeries[i].date;
  return null;
}
// 投資収支Excel由来の口座ごとの最終更新日 { 口座名: YYYY-MM-DD }
function virtualAccountDates(investmentPerformance) {
  const out = {};
  if (!investmentPerformance?.accountSeries?.length) return out;
  for (const cfg of VIRTUAL_ACCOUNT_CONFIG) { const d = latestAccountDate(investmentPerformance.accountSeries, cfg.label); if (d) out[cfg.label] = d; }
  return out;
}
// 凡例に添える更新日。今年なら「M/D」、それ以外は「YYYY/M/D」
// 「口座」タブの凡例ラベル：表示用の口座名（lib/owners の対応表）＋更新日（「9/30」）を1行に収める。
// 幅が足りない時は口座名だけを「…」で省略し、日付は削らない。titleで正式名・最終更新日の完全な表記を確認できる。
function OwnerLegendLabel({ name, date, fontSize = 10, dateFontSize = 9 }) {
  const label = ownerDisplayLabel(name);
  return (
    <span className="flex items-baseline min-w-0 whitespace-nowrap" style={{ fontSize }}>
      <span className="truncate min-w-0" title={label === name ? label : `${label}（${name}）`}>{label}</span>
      {date && <span className="mono shrink-0 ml-1" title={`最終更新：${fmtDateSlash(date)}`} style={{ color: C.textDim, fontSize: dateFontSize }}>{fmtUpdatedShort(date)}</span>}
    </span>
  );
}
function fmtUpdatedShort(iso) {
  if (!iso) return "";
  const [y, m, day] = String(iso).split("-").map(Number);
  return y === new Date().getFullYear() ? `${m}/${day}` : `${y}/${m}/${day}`;
}
function buildVirtualHoldingsFromInvestmentPerformance(investmentPerformance) {
  if (!investmentPerformance?.accountSeries?.length) return [];
  return VIRTUAL_ACCOUNT_CONFIG.map((cfg) => {
    const amount = latestAccountValue(investmentPerformance.accountSeries, cfg.label);
    if (amount == null || amount <= 0) return null;
    // category・ownerには口座名をそのまま使う（rankCategoryLabelsのフォールバック表示・「口座別」タブの
    // グルーピングキーの両方にそのまま使えるため。account="—"はNISA枠外＝特定扱いとして計上される）。
    return { id: `virtual-${cfg.label}`, name: cfg.label, category: cfg.label, currency: cfg.currency, rank: cfg.rank, account: "—", owner: cfg.label, amount };
  }).filter(Boolean);
}

/* ---------------- Rakuten Securities CSV (Shift-JIS) ---------------- */
function decodeShiftJIS(buffer) { try { return new TextDecoder("shift-jis").decode(buffer); } catch (e) { return new TextDecoder("utf-8").decode(buffer); } }
function splitCsvLine(line) {
  const out = []; let cur = ""; let inQ = false;
  for (let i = 0; i < line.length; i++) { const ch = line[i]; if (ch === '"') { inQ = !inQ; continue; } if (ch === "," && !inQ) { out.push(cur); cur = ""; continue; } cur += ch; }
  out.push(cur);
  return out.map((s) => s.trim());
}
function parseYen(s) { if (s == null) return NaN; return parseFloat(String(s).replace(/[,¥\s]/g, "")); }
function toHalfWidth(s) { return String(s ?? "").normalize("NFKC"); }
function genId() { try { return crypto.randomUUID(); } catch (e) { return `id-${Date.now()}-${Math.random().toString(36).slice(2)}`; } }
// ゴールドプラス系の分割銘柄名（末尾の「（ゴールド）」「（テックETF・投信（米）」等）から元の銘柄名を取り出す。
// カテゴリー名自体に括弧を含むもの（例：「テックETF・投信（米）」）があるため、既知のカテゴリー一覧に対する完全一致で末尾を判定する（単純な正規表現では入れ子の括弧を検出できない）。
function baseHoldingName(name) {
  const s = String(name ?? "");
  for (const cat of CATEGORIES) {
    const suffix = `（${cat}）`;
    if (s.endsWith(suffix)) return s.slice(0, -suffix.length);
  }
  return s;
}
// 種別(国内株式/米国株式/投資信託/外貨預り金)とティッカー・銘柄名から、CATEGORIES（固定14分類）のいずれかを推定する。
// 楽天のCSVはティッカーと日本語の銘柄名が別列のため、両方を正規化して突き合わせる。
// テーマ別カテゴリー（高配当/テック/その他ETF）は米国・日本の2種類に分かれるため、名称に「米国」等があるかで判定する。
function guessCategory(rawName, ticker, assetType) {
  if (assetType === "外貨預り金") return "現金";
  const norm = toHalfWidth(`${ticker ?? ""} ${rawName ?? ""}`);
  if (/S&P500|SP500|VOO|SPY|楽天SP500|円ヘッジ|2521/.test(norm)) return "SP500";
  if (/NASDAQ|ナスダック|QQQ/i.test(norm)) return "Nasdaq";
  if (/GLD|ゴールド|金プラス|プラチナ/.test(norm)) return "ゴールド";
  if (/現金|MRF|預り金/.test(norm)) return "現金";
  const mentionsUS = /米国|全世界|グローバル|USA?\b/i.test(norm);
  const mentionsJP = /日経|N225|TOPIX|JPX|日本株|国内株/.test(norm);
  const isJP = mentionsJP || (assetType === "国内株式" && !mentionsUS);
  if (mentionsJP && !/高配当|テック|モメンタム/.test(norm)) return "日本（N225・Topix）";
  if (/高配当|HDV/.test(norm)) return isJP ? "高配当ETF・投信（日）" : "高配当ETF・投信（米）";
  if (/レバレッジ|ブル|SPXL|SPUU|SOXL|MSFU|METU|TQQQ|LABU|TECL|FAS|SSO|UPRO|3倍|2倍/.test(norm)) return isJP ? "レバレッジETF（日）" : "レバレッジETF（米）";
  if (/FANG|テック指数|Zテック/.test(norm)) return isJP ? "テックETF・投信（日）" : "テックETF・投信（米）";
  if (/モメンタム|トレンドランキング|ITA|防衛/.test(norm)) return isJP ? "その他ETF・投信（日）" : "その他ETF・投信（米）";
  if (assetType === "国内株式") return isJP ? "個別（日）" : "個別（米）";
  if (assetType === "米国株式") return "個別（米）";
  return "その他";
}
function guessCategoryRank(rawName, ticker, assetType) {
  const category = guessCategory(rawName, ticker, assetType);
  return { category, rank: CATEGORY_DEFAULT_RANK[category] ?? "D" };
}
// 「ゴールドプラス」系の複合ファンド（ゴールド＋株価指数）を検出し、判明しているものは自動でペア先カテゴリーを返す。
function detectKnownGoldPlusPair(normName) {
  if (normName.includes("FANG") && normName.includes("ゴールド")) return "テックETF・投信（米）";
  if (/S&P\s*500/i.test(normName) && normName.includes("ゴールド")) return "SP500";
  if ((normName.includes("NASDAQ") || normName.includes("ナスダック")) && normName.includes("ゴールド")) return "Nasdaq";
  if (/日経|N225|TOPIX|JPX/.test(normName) && normName.includes("ゴールド")) return "日本（N225・Topix）";
  return null;
}
function isGoldPlusCandidate(normName) { return /ゴールド/.test(normName) && /プラス|\+/.test(normName); }
// 明細行を「ゴールドプラス」系は自動で2行（ゴールド分＋対象カテゴリー分、評価額50%ずつ）に分割する。
// 判明していない組み合わせは分割せず、splitCandidate フラグを立ててプレビュー画面でユーザーに確認してもらう。
function expandGoldPlusSplits(rows) {
  const out = [];
  for (const r of rows) {
    const norm = toHalfWidth(r.name);
    if (!isGoldPlusCandidate(norm)) { out.push(r); continue; }
    const pair = detectKnownGoldPlusPair(norm);
    if (!pair) { out.push({ ...r, splitCandidate: true, suggestedPairCategory: "その他" }); continue; }
    const half = Math.round(r.amount / 2);
    out.push({ ...r, name: `${r.name}（ゴールド）`, category: "ゴールド", rank: CATEGORY_DEFAULT_RANK["ゴールド"], amount: half });
    const pairCurrency = fxExposureOf({ name: `${r.name}（${pair}）`, category: pair, currency: r.currency });
    out.push({ ...r, name: `${r.name}（${pair}）`, category: pair, rank: CATEGORY_DEFAULT_RANK[pair], amount: r.amount - half, currency: pairCurrency });
  }
  return out;
}
// 単位列（円/USD）から通貨を判定する。銘柄名の見た目からの推測は実データ（日本語の説明的な名称）では機能しないため使わない。
function pickCurrency(...units) {
  for (const u of units) { if (u === "USD") return "ドル"; if (u === "円") return "円"; }
  return "円";
}
// ファイル名（例: assetbalance(all)_20260831_shin.csv）に含まれる "shin"/"saki" から口座主（楽天(shin)/楽天(saki)）を判定する。
const detectOwnerFromFileName = detectRakutenOwnerFromFileName;
// ファイル名（例: assetbalance(all)_20260909_saki.csv）に含まれる8桁の日付（YYYYMMDD）から、
// このCSVが出力された日付を "YYYY-MM-DD" 形式で返す。見つからない場合はnull。
function detectDateFromFileName(name) {
  const m = String(name ?? "").match(/(20\d{2})(\d{2})(\d{2})/);
  if (!m) return null;
  const [, y, mo, day] = m;
  return `${y}-${mo}-${day}`;
}
function normalizeAccount(a) {
  if (a === "-" || a === "‐" || a === "―") return "—";
  return a.replace(/投資枠$/, "");
}
// ■資産合計欄（サマリー）から「預り金」（円建てのみ）または「外貨預り金」（外貨建てのみ）の合計額[円]を拾う。
// 「預り金合計」は円+外貨の合計なので対象外（二重計上防止のため、その行自体は探さない）。
function findSummaryCashAmount(summaryLines, label) {
  for (const line of summaryLines) {
    const c = splitCsvLine(line);
    if (c[0] === label) { const v = parseYen(c[1]); return isNaN(v) ? 0 : v; }
  }
  return 0;
}
function parseRakutenCSV(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let headerIdx = -1, cols = null;
  for (let i = 0; i < lines.length; i++) {
    const c = splitCsvLine(lines[i]);
    if (c.some((x) => x === "銘柄") && c.some((x) => x === "口座") && c.some((x) => x.includes("評価額"))) { headerIdx = i; cols = c; break; }
  }
  if (headerIdx === -1) return [];
  const typeIdx = cols.findIndex((x) => x === "種別");
  const tickerIdx = cols.findIndex((x) => x.includes("銘柄コード"));
  const nameIdx = cols.findIndex((x) => x === "銘柄");
  const accountIdx = cols.findIndex((x) => x === "口座");
  const qtyIdx = cols.findIndex((x) => x === "保有数量");
  const avgCostIdx = cols.findIndex((x) => x === "平均取得価額");
  const curValIdx = cols.findIndex((x) => x === "現在値");
  const amountIdx = cols.findIndex((x) => x.includes("時価評価額[円]"));
  if (nameIdx === -1 || amountIdx === -1) return [];
  const rows = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const c = splitCsvLine(lines[i]);
    if (c.length <= amountIdx || !c[nameIdx]) continue;
    const rawName = c[nameIdx];
    if (!rawName || rawName.includes("合計")) continue;
    const assetType = typeIdx !== -1 ? c[typeIdx] : "";
    if (assetType === "外貨預り金") continue; // 明細欄のこの行は通貨別の内訳が不完全なため使わず、サマリー欄の合計を別途使う
    const amount = parseYen(c[amountIdx]);
    if (isNaN(amount) || amount === 0) continue;
    const ticker = tickerIdx !== -1 ? c[tickerIdx] : "";
    const name = ticker ? `${ticker} ${rawName}` : rawName;
    const account = normalizeAccount(accountIdx !== -1 && c[accountIdx] ? c[accountIdx] : "特定");
    const rawCurrency = pickCurrency(
      avgCostIdx !== -1 ? c[avgCostIdx + 1] : null,
      curValIdx !== -1 ? c[curValIdx + 1] : null,
      qtyIdx !== -1 ? c[qtyIdx + 1] : null,
    );
    const guess = guessCategoryRank(rawName, ticker, assetType);
    const currency = fxExposureOf({ name: rawName, ticker, category: guess.category, currency: rawCurrency }); // 為替タブ用の実質通貨（lib/fxExposure.ts）。rawCurrency＝口座通貨
    rows.push({ name, account, amount, category: guess.category, rank: guess.rank, currency });
  }
  const summaryLines = lines.slice(0, headerIdx);
  const jpyCash = findSummaryCashAmount(summaryLines, "預り金");
  const fxCash = findSummaryCashAmount(summaryLines, "外貨預り金");
  if (jpyCash > 0) rows.push({ name: "現金(円)", account: "—", amount: jpyCash, category: "現金", rank: "A", currency: "円" });
  if (fxCash > 0) rows.push({ name: "現金(ドル)", account: "—", amount: fxCash, category: "現金", rank: "A", currency: "ドル" });
  return rows;
}

/* ---------------- historical crashes (読み込まれているSP500の全期間データからATH比-10%以上の下落局面を自動検出。固定データではない) ---------------- */
function fmtDuration(days) { const months = days / 21; if (months >= 12) return `約${(months / 12).toFixed(1)}年`; return `約${Math.round(months)}ヶ月`; }
function fmtDateSlash(iso) { const [y, m, day] = iso.split("-").map(Number); return `${y}/${m}/${day}`; }
function isoFromDate(dt) { return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`; }
function yearMonthLabel(iso) { const [y, m] = iso.split("-").map(Number); return `${y}年${m}月`; }

// 既知の歴史的暴落：自動検出された局面のうちATH到達日がfrom〜toに収まるものに、名称・原因・終息要因・学び・年表イベントを紐付ける。
// 該当する局面が読み込み中のデータに無ければ単に表示されない（データの取り込み期間に依存）。日次カーブそのものはハードコードせず、
// 読み込まれている実データ（FULL）からその都度切り出す。
// featured: trueの銘柄のみ「過去の暴落との比較」ミニウィジェットに既定でパイル表示・同時重ね描きする（8色の判別可能なカテゴリカルパレットの上限に合わせた選定）。
// featured: false（またはfalse相当の自動検出局面）は「その他の下落」プルダウン、および拡大表示モーダルのジャンプ・比較①②プルダウンから個別に選択する。
const KNOWN_CRASH_META = [
  { key: "1957", from: "1957-01-01", to: "1957-12-31", name: "景気後退と金利上昇懸念",
    annotations: [
      { date: "1957-07-15", text: "米国経済が減速局面へ。消費支出が鈍化し始める" },
      { date: "1957-07-20", text: "FRBが景気過熱への懸念から金利引き上げを継続" },
      { date: "1957-07-25", text: "失業率が上昇傾向。企業の採用姿勢が慎重化" },
      { date: "1957-08-05", text: "インフレ圧力が続く。物価指数が前年同月比3%上昇" },
      { date: "1957-12-01", text: "FRBが金融引き締めから緩和へ転換、利下げを開始" },
      { date: "1958-04-01", text: "景気底打ち感が強まる。設備投資が再び増加に転じる" },
      { date: "1958-08-01", text: "消費支出が回復。株式市場が本格的な反発局面へ" },
    ] },
  { key: "1959", from: "1959-01-01", to: "1959-12-31", name: "金利上昇と景気鈍化",
    annotations: [
      { date: "1959-08-10", text: "FRB議長が金利上昇方針を明言。市場が波乱" },
      { date: "1959-08-15", text: "企業業績見通しが弱まる。投資家心理が悪化" },
      { date: "1959-08-20", text: "金利上昇でドル買い圧力。国際通貨相場が動揺" },
      { date: "1959-09-01", text: "景気局面転換への懸念が高まる" },
      { date: "1960-06-01", text: "景気後退が明確化するも、FRBが利下げに転換" },
      { date: "1960-12-01", text: "ケネディ政権発足への期待から投資家心理が改善" },
      { date: "1961-03-01", text: "景気回復が本格化。設備投資・個人消費が拡大" },
    ] },
  { key: "1961", from: "1961-01-01", to: "1961-12-31", name: "ベルリン危機と冷戦緊張",
    annotations: [
      { date: "1961-12-05", text: "ベルリンの壁建設後、米ソ緊張が最高潮" },
      { date: "1961-12-10", text: "ケネディ大統領が軍事費増加を発表" },
      { date: "1961-12-15", text: "冷戦リスク意識から安全資産へ逃避売却" },
      { date: "1961-12-20", text: "国際紛争懸念で世界経済への不安が拡大" },
      { date: "1961-12-28", text: "企業利益予想が引き下げられ始める" },
      { date: "1962-06-01", text: "「ケネディ・スライド」が底値。鉄鋼価格統制問題が沈静化" },
      { date: "1962-10-01", text: "キューバ危機を乗り越え、投資家心理が落ち着きを取り戻す" },
      { date: "1963-02-01", text: "景気拡大が再加速。企業業績が改善に転じる" },
    ] },
  { key: "1966", from: "1966-01-01", to: "1966-12-31", name: "ベトナム戦争費とインフレ",
    annotations: [
      { date: "1966-02-05", text: "ベトナム戦争費の大幅増加を発表。財政赤字拡大懸念" },
      { date: "1966-02-15", text: "FRB金利引き上げ。景気鈍化懸念から市場心理が悪化" },
      { date: "1966-02-20", text: "コンシューマー物価上昇率が加速。スタグフレーション懸念" },
      { date: "1966-10-01", text: "FRBが金融引き締めを緩和。「クレジットクランチ」が一服" },
      { date: "1967-02-01", text: "企業業績が回復基調に。景気拡大が再確認される" },
      { date: "1967-05-01", text: "株式市場が本格反発。ベトナム特需も追い風に" },
    ] },
  { key: "1967", from: "1967-01-01", to: "1967-12-31", name: "ドル危機",
    annotations: [
      { date: "1967-09-10", text: "インフレ加速で投資家心理悪化。中央銀行の対応遅れ懸念" },
      { date: "1967-09-18", text: "ドル下落懸念とポンド危機。国際通貨体制の動揺" },
      { date: "1967-12-01", text: "ポンド切り下げ後、国際通貨不安が沈静化に向かう" },
      { date: "1968-03-01", text: "市場が落ち着きを取り戻し、緩やかな戻り歩調に" },
    ] },
  { key: "1968", from: "1968-01-01", to: "1968-12-31", name: "インフレと金利急騰", color: "#3987e5", featured: true,
    annotations: [
      { date: "1968-11-05", text: "ベトナム戦争費増加。インフレ加速で財政赤字が急拡大" },
      { date: "1968-11-15", text: "FRB金利急騰。インフレ抑制の強硬姿勢に市場が混乱" },
      { date: "1968-11-25", text: "ドル防衛のためゴールドプール廃止発表。国際通貨危機へ" },
      { date: "1970-05-01", text: "底値圏。FRBが金融引き締めから緩和へ転換" },
      { date: "1970-08-01", text: "景気後退が終息に向かう。企業収益が下げ止まる" },
      { date: "1971-01-01", text: "利下げ効果が波及し、株式市場が本格回復軌道に" },
    ] },
  { key: "1973", from: "1973-01-01", to: "1973-12-31", name: "中東戦争・OPEC石油禁輸・スタグフレーション", color: "#d95926", featured: true,
    annotations: [
      { date: "1973-01-10", text: "第4次中東戦争でOPEC石油禁輸決定。原油価格が短期で5倍に" },
      { date: "1973-01-20", text: "スタグフレーション発生。インフレと景気後退が同時進行" },
      { date: "1973-01-25", text: "ニクソンショック後の混乱。固定為替相場制の完全崩壊継続" },
      { date: "1973-02-01", text: "OPEC協調価格引き上げ。インフレが加速度的に加速" },
      { date: "1974-12-01", text: "原油価格が高止まりも一服、インフレ対策が奏功し始める" },
      { date: "1975-05-01", text: "景気底打ち。工業生産指数が下げ止まる" },
      { date: "1976-01-01", text: "インフレが鈍化に転じ、株式市場が本格回復軌道に" },
    ] },
  { key: "1980", from: "1980-01-01", to: "1980-12-31", name: "イランイスラム革命・ボルカー高金利政策",
    annotations: [
      { date: "1980-11-05", text: "イランイスラム革命で原油供給が不安定化。インフレが急騰" },
      { date: "1980-11-10", text: "ボルカーFRB議長が超高金利政策実行。短期金利が20%超に" },
      { date: "1980-11-15", text: "ソビエト連邦のアフガニスタン侵攻。冷戦リスクが最高潮に" },
      { date: "1980-11-20", text: "企業利益が高金利圧迫で悪化。株式配当利回りが金利に負ける" },
      { date: "1982-08-01", text: "ボルカーFRB議長が利下げに転換。株式市場が急反発開始" },
      { date: "1982-10-01", text: "インフレ率が大幅に低下。金融緩和期待が高まる" },
      { date: "1982-11-01", text: "景気回復期待から株価が急伸、新高値更新へ" },
    ] },
  { key: "1983", from: "1983-01-01", to: "1983-12-31", name: "冷戦緊張（KAL007撃墜・グレナダ侵攻）",
    annotations: [
      { date: "1983-10-01", text: "大韓航空KAL007撃墜事件。米ソ冷戦緊張が最高潮" },
      { date: "1983-10-10", text: "レーガンのSDI（戦略防衛構想）発表。軍事費が急増" },
      { date: "1983-10-25", text: "米軍がグレナダに侵攻。地政学リスク意識が急速に高まる" },
      { date: "1984-07-01", text: "米ソ関係の緊張緩和。地政学リスクが後退" },
      { date: "1984-11-01", text: "レーガン再選で政策継続への安心感が広がる" },
      { date: "1985-01-01", text: "景気拡大が本格化し、株式市場が新高値を更新" },
    ] },
  { key: "1987", from: "1987-01-01", to: "1987-12-31", name: "ブラックマンデー（プログラム売却）", color: "#199e70", featured: true,
    annotations: [
      { date: "1987-10-15", text: "PER35倍超の過度なバリュエーション。調整の機運が高まる" },
      { date: "1987-10-19", text: "ブラックマンデー当日。NYダウが1日で22%暴落" },
      { date: "1987-10-20", text: "プログラム売却による悪循環。機械的自動売却がパニック加速" },
      { date: "1987-10-25", text: "ドル下落と貿易赤字懸念。G5協調も市場の信頼回復に失敗" },
      { date: "1987-12-04", text: "終値ベースの真の底値を記録。市場心理が底打ちへ" },
      { date: "1988-01-01", text: "FRBの流動性供給が奏功し、金融システム不安が後退" },
      { date: "1988-06-01", text: "景気拡大が継続。企業業績が底堅く推移" },
      { date: "1989-07-01", text: "株式市場がブラックマンデー前の高値を回復" },
    ] },
  { key: "1989", from: "1989-01-01", to: "1989-12-31", name: "LBOブーム終焉・S&L危機",
    annotations: [
      { date: "1989-10-13", text: "UAL買収破談でLBOブーム終焉宣言。レバレッジの逆風本格化" },
      { date: "1989-10-20", text: "ジャンク債市場が急速に冷え込む。高レバレッジ企業に打撃" },
      { date: "1989-10-28", text: "S&L危機が本格化。貯蓄貸付組合の破綻が相次ぐ" },
      { date: "1990-01-15", text: "底値圏。ジャンク債市場の混乱が一服" },
      { date: "1990-03-01", text: "企業業績が底堅く推移。S&L危機の影響が限定的と判明" },
      { date: "1990-05-01", text: "株式市場が高値を回復" },
    ] },
  { key: "1990", from: "1990-01-01", to: "1990-12-31", name: "湾岸戦争",
    annotations: [
      { date: "1990-07-02", text: "イラク・クウェート危機で原油価格が40ドル超に急騰" },
      { date: "1990-07-10", text: "湾岸戦争勃発懸念。世界経済に対する不安感が拡大" },
      { date: "1990-07-20", text: "原油供給途絶リスク。インフレ懸念が再び表面化" },
      { date: "1990-10-15", text: "底値圏。多国籍軍のイラク包囲網が着実に進む" },
      { date: "1991-01-17", text: "「砂漠の嵐作戦」開始で不透明感が後退、株式市場が急反発" },
      { date: "1991-02-01", text: "湾岸戦争が短期終結。株式市場が高値を回復" },
    ] },
  { key: "1997", from: "1997-01-01", to: "1997-12-31", name: "アジア通貨危機",
    annotations: [
      { date: "1997-10-15", text: "タイ・韓国・インドネシアの通貨危機が米国へ波及" },
      { date: "1997-10-20", text: "新興国のドル流出加速。先進国市場への逆オイル流入" },
      { date: "1997-10-27", text: "ロシア国債デフォルト懸念。エマージング市場危機の拡大" },
      { date: "1997-11-01", text: "IMFによるアジア各国への支援策発表で不安が後退" },
      { date: "1997-12-01", text: "米国内需の底堅さが確認され、株式市場が急速に回復" },
    ] },
  { key: "1998", from: "1998-01-01", to: "1998-12-31", name: "ロシア危機・LTCM救済", color: "#c98500", featured: true,
    annotations: [
      { date: "1998-07-15", text: "ロシアが国債支払い延期を宣言。ルーブルが30%以上急落" },
      { date: "1998-07-23", text: "超大手ヘッジファンドLTCMが経営危機。FRBが救済介入" },
      { date: "1998-08-01", text: "信用不安が瞬時に拡大。金融市場が流動性危機状態に陥る" },
      { date: "1998-08-10", text: "アジア危機に続くロシア危機。新興国リスク顕在化の恐怖" },
      { date: "1998-09-23", text: "NY連銀主導のLTCM救済で金融システム不安が後退" },
      { date: "1998-10-15", text: "FRBが緊急利下げを実施。市場心理が急速に改善" },
      { date: "1998-11-01", text: "株式市場が高値を回復、年末にかけ上昇が加速" },
    ] },
  { key: "1999", from: "1999-01-01", to: "1999-12-31", name: "テック調整開始",
    annotations: [
      { date: "1999-07-20", text: "テック株の過度な上昇による調整が開始される局面" },
      { date: "1999-10-01", text: "調整が一巡し、テック株が再び上昇基調に転じる" },
      { date: "1999-12-01", text: "「Y2K」対応も無事終了、株式市場が高値圏を回復" },
    ] },
  { key: "2000", from: "2000-01-01", to: "2000-12-31", name: "ドットコムバブル崩壊", color: "#d55181", featured: true,
    annotations: [
      { date: "2000-03-05", text: "ドットコム企業の利益実績が期待を大きく下回る。バブル崩壊開始" },
      { date: "2000-03-10", text: "テック企業の赤字垂れ流しの正当性が失われる。バリュエーション急落" },
      { date: "2000-03-20", text: "NASDAQ指数が高値から80%下落。テック中心PFに壊滅的打撃" },
      { date: "2000-03-28", text: "インターネット企業の生き残り確実性が問われ始める段階" },
      { date: "2002-10-09", text: "弱気相場の底値を記録。会計不正への規制強化（SOX法）が進む" },
      { date: "2003-03-01", text: "イラク戦争開戦後、不透明感の後退で株式市場が反発開始" },
      { date: "2004-01-01", text: "景気拡大が本格化。企業業績の回復が続く" },
      { date: "2006-01-01", text: "住宅市場の活況を背景に株式市場が上昇を継続" },
      { date: "2007-05-30", text: "S&P500がドットコムバブル前の高値を回復" },
    ] },
  { key: "2007", from: "2007-01-01", to: "2007-12-31", name: "リーマンショック", color: "#008300", featured: true,
    annotations: [
      { date: "2007-10-10", text: "リーマン・ブラザーズが経営破綻。世界金融危機の象徴となる" },
      { date: "2007-10-15", text: "サブプライムローンの不良債権が金融機関に連鎖破綻をもたらす" },
      { date: "2007-10-20", text: "AIG・ワコビア・ワシントン・ミューチュアルが救済対象に。金融崩壊" },
      { date: "2007-10-25", text: "クレジット市場が完全に凍結。企業の資金調達が不可能状態" },
      { date: "2007-10-30", text: "GDP縮小と失業率急上昇。グレート・リセッション本格化確定" },
      { date: "2009-03-09", text: "弱気相場の底値。市場心理が極度の悲観から転換" },
      { date: "2009-03-18", text: "FRBが追加の量的緩和（QE1拡大）を発表" },
      { date: "2010-01-01", text: "景気回復が本格化。企業業績のV字回復が進む" },
      { date: "2012-09-13", text: "FRBがQE3を発表し追加緩和で株式市場を下支え" },
      { date: "2013-03-28", text: "S&P500がリーマン・ショック前の高値を回復" },
    ] },
  { key: "2015", from: "2015-01-01", to: "2015-12-31", name: "中国人民元切り下げ",
    annotations: [
      { date: "2015-08-11", text: "中国が急に人民元を15%切り下げ。サプライズで市場混乱" },
      { date: "2015-08-15", text: "中国経済の減速が確実視される。世界成長率への悪影響懸念" },
      { date: "2016-02-11", text: "原油安・中国懸念が一巡し、株式市場が底打ち" },
      { date: "2016-06-01", text: "世界的な金融緩和期待が高まり、株式市場が回復基調に" },
      { date: "2016-07-01", text: "株式市場が高値を回復、緩やかな上昇トレンドに復帰" },
    ] },
  // 2018年は年内に2つの下落局面（ATH1/26とATH9/20）があるため、from/toを前半・後半で分けて実データのATH日を正しく振り分ける。
  { key: "2018a", from: "2018-01-01", to: "2018-06-30", name: "FRB利上げ加速",
    annotations: [
      { date: "2018-01-15", text: "FRB利上げペースの加速化が意識される。インフレ懸念再燃" },
      { date: "2018-01-20", text: "金利上昇でハイイールド債が同時下落。クレジット懸念" },
      { date: "2018-02-09", text: "ボラティリティショックが一巡、株式市場が反発開始" },
      { date: "2018-04-01", text: "企業業績の好調さが確認され、市場心理が改善" },
      { date: "2018-08-01", text: "株式市場が1月の高値を回復" },
    ] },
  { key: "2018b", from: "2018-07-01", to: "2018-12-31", name: "米中貿易戦争",
    annotations: [
      { date: "2018-09-10", text: "トランプ政権が中国に追加25%の関税を発表し報復" },
      { date: "2018-09-20", text: "米中貿易戦争が激化。企業利益悪化の懸念が現実化開始" },
      { date: "2018-12-24", text: "クリスマスイブに底値を記録。パウエルFRB議長が利上げ路線の柔軟化を示唆" },
      { date: "2019-01-04", text: "パウエル議長が「忍耐強く」利上げを検討する方針を表明、市場が急反発" },
      { date: "2019-03-01", text: "米中通商協議の進展期待から株式市場が回復基調を強める" },
      { date: "2019-04-01", text: "株式市場が9月の高値を回復" },
    ] },
  { key: "2020", from: "2020-01-01", to: "2020-12-31", name: "コロナパンデミック", color: "#9085e9", featured: true,
    annotations: [
      { date: "2020-02-24", text: "新型コロナウイルスが世界的にパンデミック化。各国がロックダウン開始" },
      { date: "2020-03-05", text: "経済活動が停止。企業業績が大きく悪化へと向かう局面" },
      { date: "2020-03-15", text: "原油価格が20ドル割れ。需要消滅で歴史的下落局面" },
      { date: "2020-03-26", text: "失業率が急上昇。米国で失業保険申請数が過去最高記録を更新" },
      { date: "2020-03-27", text: "総額2兆ドル規模の経済対策（CARES法）が成立" },
      { date: "2020-05-01", text: "ワクチン開発への期待と経済再開で株式市場が急回復" },
      { date: "2020-08-18", text: "S&P500がコロナショック前の高値を回復、史上最速の回復に" },
    ] },
  { key: "2022", from: "2022-01-01", to: "2022-12-31", name: "インフレ・ウクライナ侵攻", color: "#e66767", featured: true,
    annotations: [
      { date: "2022-01-15", text: "インフレ加速でFRBが急速な利上げ路線を明示。グロース株に打撃" },
      { date: "2022-02-24", text: "ロシアがウクライナに侵攻。エネルギー・食料価格が急騰" },
      { date: "2022-03-01", text: "テック企業のバリュエーション調整。高成長株から機関投資家が撤退" },
      { date: "2022-10-13", text: "CPI発表を受け、株式市場が大底から反発開始" },
      { date: "2022-11-01", text: "インフレ率のピークアウトが確認され始める" },
      { date: "2023-07-01", text: "FRBの利上げ打ち止め観測が強まり、株式市場が上昇継続" },
      { date: "2024-01-19", text: "S&P500が2022年1月の高値を更新" },
    ] },
  { key: "2025", from: "2025-01-01", to: "2025-12-31", name: "中国経済減速・AI調整・トランプ関税",
    annotations: [
      { date: "2025-02-15", text: "中国経済の減速が確定的。世界GDP成長率への悪影響顕在化" },
      { date: "2025-02-20", text: "AI相場の過度な上昇が調整局面へ。グロース株が大きく下落" },
      { date: "2025-02-28", text: "トランプ関税政策の具体化懸念。世界貿易摩擦リスク上昇" },
      { date: "2025-06-01", text: "関税協議が進展し、貿易摩擦への懸念が後退" },
      { date: "2025-09-01", text: "AI関連株が再び上昇基調に転じる" },
      { date: "2026-01-01", text: "中国経済対策の効果が表れ始め、世界経済の減速懸念が緩和" },
    ] },
];
// KNOWN_CRASH_METAに該当しない下落局面（-3%〜-10%級の押し目など）のうち、下落の主因となった出来事が特定できるものの名称・トピックス。
// キーは局面のATH日（DD開始日、YYYY-MM-DD）。ここに無い局面は目立った材料の無い通常の調整として、名称なし＋ROUTINE_PULLBACK_TEXTを表示する。
const MINOR_EPISODE_META = {
  "1959-05-29": { name: "FRB公定歩合引き上げ",
    annotations: [
      { date: "1959-05-29", text: "FRBが公定歩合を3.5%へ引き上げ（同年3月に続く連続利上げ）" },
      { date: "1959-06-09", text: "金融引き締めの長期化懸念から株価が調整" },
    ] },
  "1961-04-17": { name: "ピッグス湾事件",
    annotations: [
      { date: "1961-04-17", text: "米国支援の亡命キューバ人部隊がピッグス湾に上陸、侵攻は失敗に終わる" },
      { date: "1961-04-24", text: "ケネディ政権の外交失策と冷戦激化への懸念から株価が底値" },
    ] },
  "1963-10-28": { name: "ケネディ大統領暗殺",
    annotations: [
      { date: "1963-11-22", text: "ダラスでケネディ大統領が暗殺。NY証券取引所は取引を途中停止" },
      { date: "1963-11-26", text: "ジョンソン新大統領のもとで政策継続の見通しが立ち、株価が急反発" },
    ] },
  "1964-07-17": { name: "トンキン湾事件",
    annotations: [
      { date: "1964-08-04", text: "トンキン湾事件。米軍が北ベトナムへの報復爆撃を実施" },
      { date: "1964-08-07", text: "議会がトンキン湾決議を可決、ベトナム戦争本格介入への警戒が広がる" },
    ] },
  "1964-11-20": { name: "英ポンド危機",
    annotations: [
      { date: "1964-11-23", text: "英国がポンド防衛のため公定歩合を7%へ急引き上げ" },
      { date: "1964-11-24", text: "FRBも公定歩合を4%へ引き上げ、国際通貨不安が米市場に波及" },
    ] },
  "1965-05-13": { name: "マーティンFRB議長の警告発言",
    annotations: [
      { date: "1965-06-01", text: "マーティンFRB議長が講演で現在の繁栄と1929年の類似性を指摘" },
      { date: "1965-06-28", text: "信用取引残高の膨張・ベトナム戦争拡大への警戒も重なり底値" },
    ] },
  "1967-05-08": { name: "第3次中東戦争（六日戦争）",
    annotations: [
      { date: "1967-05-22", text: "エジプトがチラン海峡を封鎖、中東の軍事的緊張が急上昇" },
      { date: "1967-06-05", text: "第3次中東戦争が勃発。開戦当日に株価が底値" },
      { date: "1967-06-10", text: "イスラエルの短期勝利で停戦、不透明感が後退" },
    ] },
  "1967-08-04": { name: "ジョンソン政権の増税案",
    annotations: [
      { date: "1967-08-03", text: "ジョンソン大統領が戦費調達のため10%の所得税付加税を議会に要請" },
      { date: "1967-08-28", text: "増税による景気減速懸念から株価が底値" },
    ] },
  "1972-04-12": { name: "ハイフォン港機雷封鎖",
    annotations: [
      { date: "1972-04-16", text: "米軍がハノイ・ハイフォンへの爆撃を再開" },
      { date: "1972-05-08", text: "ニクソン大統領が北ベトナムのハイフォン港の機雷封鎖を発表" },
      { date: "1972-05-22", text: "ニクソン訪ソが予定どおり実現し、米ソ対立激化の懸念が後退" },
    ] },
  "1972-12-11": { name: "パリ和平交渉決裂・北爆再開",
    annotations: [
      { date: "1972-12-13", text: "ベトナム和平をめぐるパリ交渉が決裂" },
      { date: "1972-12-18", text: "米軍が北ベトナムへの大規模爆撃（ラインバッカーII作戦）を開始" },
      { date: "1972-12-30", text: "北爆停止と交渉再開の発表で不安が後退" },
    ] },
  "1980-09-24": { name: "イラン・イラク戦争勃発",
    annotations: [
      { date: "1980-09-22", text: "イラクがイランへ侵攻し、イラン・イラク戦争が勃発" },
      { date: "1980-09-29", text: "原油供給不安とインフレ再燃懸念から株価が底値" },
    ] },
  "1980-10-15": { name: "金利再上昇（FRB引き締め再開）",
    annotations: [
      { date: "1980-10-15", text: "景気回復とインフレ高止まりでFRBが引き締めを再開、短期金利が再び急上昇" },
      { date: "1980-10-30", text: "高金利の長期化懸念から株価が底値" },
    ] },
  "1983-06-22": { name: "金利上昇懸念",
    annotations: [
      { date: "1983-06-22", text: "景気回復の加速でFRBが金融緩和を打ち止め、長期金利が上昇に転じる" },
      { date: "1983-08-08", text: "財政赤字拡大と金利上昇への警戒から株価が底値" },
    ] },
  "1985-07-17": { name: "景気減速懸念・プラザ合意",
    annotations: [
      { date: "1985-07-17", text: "ドル高による製造業の不振で米国景気の減速懸念が強まる" },
      { date: "1985-09-22", text: "G5がドル高是正で合意（プラザ合意）" },
      { date: "1985-09-25", text: "ドル安・金利低下への期待から株価が底打ち" },
    ] },
  "1986-01-07": { name: "プログラム売買による急落",
    annotations: [
      { date: "1986-01-08", text: "ダウが当時の過去最大の下げ幅を記録。コンピューターによるプログラム売買が下落を加速" },
      { date: "1986-01-22", text: "金利上昇懸念も重なり株価が底値" },
    ] },
  "1986-04-21": { name: "チェルノブイリ原発事故・金利反発",
    annotations: [
      { date: "1986-04-26", text: "ソ連でチェルノブイリ原発事故が発生" },
      { date: "1986-05-16", text: "長期金利の反発と原油動向への警戒から株価が底値" },
    ] },
  "1986-07-02": { name: "プログラム売買による急落",
    annotations: [
      { date: "1986-07-07", text: "企業業績への不安とプログラム売買でダウが過去最大の下げ幅を更新" },
      { date: "1986-07-15", text: "景気減速懸念から株価が底値" },
    ] },
  "1986-09-04": { name: "金利上昇懸念による記録的急落",
    annotations: [
      { date: "1986-09-11", text: "金利上昇懸念とプログラム売買でダウが1日で4.6%下落（過去最大の下げ幅）" },
      { date: "1986-09-29", text: "海外金利の上昇懸念が残り株価が底値" },
    ] },
  "1986-12-02": { name: "税制改革前の節税売り",
    annotations: [
      { date: "1986-12-02", text: "翌年からキャピタルゲイン税率が引き上げられる税制改革法を前に、年内の利益確定売りが増加" },
      { date: "1986-12-31", text: "年末の節税売りが一巡し、年明けから反発" },
    ] },
  "1987-03-24": { name: "日米半導体摩擦（対日報復関税）",
    annotations: [
      { date: "1987-03-27", text: "レーガン政権が日米半導体協定違反を理由に日本製電子製品への100%報復関税を発表" },
      { date: "1987-03-30", text: "貿易摩擦とドル急落への懸念から株価が底値" },
    ] },
  "1987-04-06": { name: "債券急落・ドル安",
    annotations: [
      { date: "1987-04-14", text: "ドル安とインフレ懸念で長期金利が急騰、債券相場が急落" },
      { date: "1987-05-20", text: "30年国債利回りが9%台に上昇し株価が底値" },
    ] },
  "1991-08-07": { name: "ソ連8月クーデター",
    annotations: [
      { date: "1991-08-19", text: "ソ連で保守派がゴルバチョフ大統領を軟禁するクーデター。株価が急落" },
      { date: "1991-08-21", text: "クーデターが3日で失敗し、株価が急反発して高値を回復" },
    ] },
  "1991-11-13": { name: "クレジットカード金利上限法案騒動",
    annotations: [
      { date: "1991-11-15", text: "上院がクレジットカード金利の上限規制案を可決し銀行株が急落、ダウが120ドル安" },
      { date: "1991-11-29", text: "景気回復の鈍さも重なり株価が底値" },
      { date: "1991-12-20", text: "FRBの大幅利下げ（1%）で株価が急反発" },
    ] },
  "1992-09-14": { name: "欧州通貨危機（ポンドERM離脱）",
    annotations: [
      { date: "1992-09-16", text: "ポンドが投機売りを受け欧州為替相場メカニズム（ERM）を離脱（ブラック・ウェンズデー）" },
      { date: "1992-10-09", text: "欧州の通貨不安と大統領選の不透明感から株価が底値" },
    ] },
  "1993-02-04": { name: "クリントン政権の増税案",
    annotations: [
      { date: "1993-02-17", text: "クリントン大統領が富裕層・法人の増税を含む財政赤字削減策を発表" },
      { date: "1993-02-18", text: "医療保険改革による製薬株への逆風も重なり株価が底値" },
    ] },
  "1994-02-02": { name: "FRB利上げ開始（債券大虐殺）",
    annotations: [
      { date: "1994-02-04", text: "FRBが5年ぶりの利上げ。市場の想定外で債券・株式が同時に急落" },
      { date: "1994-03-22", text: "FRBが追加利上げ。長期金利の急騰が続く（「1994年の債券大虐殺」）" },
      { date: "1994-04-04", text: "株価が底値。以後、年内に計6回の利上げが続く中でもみ合い" },
      { date: "1995-02-01", text: "FRBが利上げを打ち止め、株式市場が本格上昇へ" },
    ] },
  "1995-12-13": { name: "米政府閉鎖・ハイテク株調整",
    annotations: [
      { date: "1995-12-16", text: "予算を巡る対立で米連邦政府が2度目の閉鎖（翌年1月まで長期化）" },
      { date: "1996-01-10", text: "ハイテク企業の業績下方修正も重なり株価が底値" },
    ] },
  "1996-02-12": { name: "雇用統計ショック",
    annotations: [
      { date: "1996-03-08", text: "2月の雇用統計が大幅に上振れ、利下げ観測が後退しダウが3%安" },
      { date: "1996-04-11", text: "長期金利が上昇し株価が底値" },
    ] },
  "1996-05-24": { name: "ハイテク株急落・利上げ懸念",
    annotations: [
      { date: "1996-07-05", text: "6月の雇用統計が上振れ、利上げ懸念でダウが3%安" },
      { date: "1996-07-16", text: "ハイテク株の業績懸念が広がりナスダックが急落" },
      { date: "1996-07-24", text: "株価が底値。FRBが利上げを見送り反発へ" },
    ] },
  "1996-11-29": { name: "グリーンスパン「根拠なき熱狂」発言",
    annotations: [
      { date: "1996-12-05", text: "グリーンスパンFRB議長が講演で株式市場の「根拠なき熱狂」に言及" },
      { date: "1996-12-06", text: "発言を受けて世界の株式市場が一斉に下落" },
    ] },
  "1997-02-18": { name: "FRB利上げ・株価割高警告",
    annotations: [
      { date: "1997-02-26", text: "グリーンスパン議長が議会証言で株価の割高感を示唆" },
      { date: "1997-03-25", text: "FRBがインフレ予防のため利上げを実施" },
      { date: "1997-04-11", text: "追加利上げへの警戒から株価が底値" },
    ] },
  "1997-08-06": { name: "アジア通貨危機の初期波及",
    annotations: [
      { date: "1997-08-15", text: "タイ・バーツ急落に始まったアジア通貨不安が波及し、ダウが3%安" },
      { date: "1997-08-29", text: "アジア諸国の通貨下落が続き株価が底値" },
    ] },
  "1997-12-05": { name: "アジア通貨危機の再燃",
    annotations: [
      { date: "1997-12-03", text: "韓国がIMFの緊急支援を受け入れ" },
      { date: "1998-01-08", text: "インドネシア・ルピアが暴落しアジア危機が再燃" },
      { date: "1998-01-09", text: "アジア景気悪化の米企業業績への影響懸念から株価が底値" },
    ] },
  "1998-04-22": { name: "円安・日本の金融不安",
    annotations: [
      { date: "1998-06-12", text: "日本がマイナス成長に。円安が進み日本の金融システム不安が強まる" },
      { date: "1998-06-15", text: "円が1ドル146円台まで下落し株価が底値" },
      { date: "1998-06-17", text: "日米協調の円買い介入で不安が後退" },
    ] },
  "1999-01-08": { name: "ブラジル通貨危機",
    annotations: [
      { date: "1999-01-13", text: "ブラジルがレアルを事実上切り下げ、新興国危機の再燃が懸念される" },
      { date: "1999-01-15", text: "レアルの変動相場制移行で混乱が一服、株価が反発" },
    ] },
  "1999-01-29": { name: "長期金利上昇",
    annotations: [
      { date: "1999-02-05", text: "景気の強さを背景に長期金利が上昇し、ハイテク株が下落" },
      { date: "1999-02-09", text: "利上げ観測の高まりから株価が底値" },
    ] },
  "1999-03-18": { name: "コソボ紛争（NATO空爆前夜）",
    annotations: [
      { date: "1999-03-23", text: "コソボ和平交渉の決裂でNATOによるユーゴスラビア空爆が不可避となり株価が底値" },
      { date: "1999-03-24", text: "NATOが空爆を開始。不透明感の後退で株価は反発" },
    ] },
  "1999-04-12": { name: "インターネット株急落",
    annotations: [
      { date: "1999-04-19", text: "過熱していたインターネット株が急落し、ナスダックが大幅安" },
      { date: "1999-04-20", text: "景気敏感株への資金シフトで相場全体は持ち直す" },
    ] },
  "1999-05-13": { name: "インフレ指標上振れ・利上げ観測",
    annotations: [
      { date: "1999-05-14", text: "4月のCPIが大幅上振れ、インフレ再燃懸念でダウが2%安" },
      { date: "1999-05-18", text: "FRBが引き締め方向への政策バイアス転換を発表" },
      { date: "1999-06-30", text: "FRBが利上げを実施するも、今後は中立姿勢と示し株価が高値を回復" },
    ] },
  "1999-12-31": { name: "FRB利上げ継続・旧経済株売り",
    annotations: [
      { date: "2000-02-02", text: "FRBが4度目の利上げ。オールドエコノミー株からハイテク株への資金シフトが加速" },
      { date: "2000-02-25", text: "ハイテク以外の銘柄の下落が続き株価が底値" },
      { date: "2000-03-16", text: "ハイテクから割安株への資金回帰でダウが過去最大の上げ幅" },
    ] },
  "2007-06-04": { name: "長期金利5%突破",
    annotations: [
      { date: "2007-06-07", text: "米10年債利回りが5%を突破し、株価が急落" },
      { date: "2007-06-13", text: "金利上昇が一服し株価が反発" },
    ] },
  "2007-07-19": { name: "サブプライム問題の表面化（パリバ・ショック）",
    annotations: [
      { date: "2007-07-17", text: "ベアー・スターンズ傘下のヘッジファンド2本がほぼ全損と判明" },
      { date: "2007-08-09", text: "BNPパリバが傘下ファンドを凍結（パリバ・ショック）、短期金融市場が混乱" },
      { date: "2007-08-17", text: "FRBが公定歩合を緊急に引き下げ" },
      { date: "2007-09-18", text: "FRBが0.5%の大幅利下げを実施し株価が高値圏を回復" },
    ] },
  "2013-04-11": { name: "金価格急落・中国成長鈍化",
    annotations: [
      { date: "2013-04-15", text: "中国のGDPが予想を下回り、金価格が1日で9%急落。ボストン・マラソン爆弾テロも発生" },
      { date: "2013-04-18", text: "企業業績への警戒から株価が底値" },
    ] },
  "2013-05-21": { name: "テーパー・タントラム",
    annotations: [
      { date: "2013-05-22", text: "バーナンキFRB議長が量的緩和の縮小（テーパリング）の可能性に言及" },
      { date: "2013-06-19", text: "FOMC後の会見で年内の縮小開始を示唆、長期金利が急騰" },
      { date: "2013-06-24", text: "新興国からの資金流出も重なり株価が底値" },
    ] },
  "2013-08-02": { name: "シリア攻撃懸念・QE縮小観測",
    annotations: [
      { date: "2013-08-21", text: "シリアで化学兵器使用の疑い。米国の軍事介入観測が浮上" },
      { date: "2013-08-27", text: "シリア攻撃への警戒と9月のQE縮小観測から株価が底値" },
      { date: "2013-09-18", text: "FRBがQE縮小を見送り、株価が高値を回復" },
    ] },
  "2013-09-18": { name: "米政府閉鎖・債務上限問題",
    annotations: [
      { date: "2013-10-01", text: "予算不成立で米連邦政府が一部閉鎖" },
      { date: "2013-10-08", text: "債務上限到達によるデフォルト懸念から株価が底値" },
      { date: "2013-10-16", text: "議会が債務上限引き上げで合意し、政府閉鎖が終了" },
    ] },
  "2014-01-15": { name: "新興国通貨不安",
    annotations: [
      { date: "2014-01-23", text: "アルゼンチン・ペソが急落し、トルコなど新興国通貨が軒並み下落" },
      { date: "2014-01-29", text: "FRBがQE縮小の継続を決定、新興国からの資金流出懸念が強まる" },
      { date: "2014-02-03", text: "米ISM製造業景況指数の急低下も重なり株価が底値" },
    ] },
  "2014-04-02": { name: "モメンタム株・バイオ株急落",
    annotations: [
      { date: "2014-04-10", text: "高成長のネット株・バイオ株からの資金流出でナスダックが3%安" },
      { date: "2014-04-11", text: "割高なモメンタム株の調整が続き株価が底値" },
    ] },
  "2014-07-24": { name: "アルゼンチン債務不履行・ウクライナ情勢",
    annotations: [
      { date: "2014-07-17", text: "ウクライナ上空でマレーシア航空機が撃墜され、対ロ制裁が強化される" },
      { date: "2014-07-30", text: "アルゼンチンが13年ぶりのデフォルトに陥る" },
      { date: "2014-08-07", text: "ポルトガルの大手銀行の経営不安も重なり株価が底値" },
    ] },
  "2014-09-18": { name: "世界景気減速懸念・エボラ出血熱",
    annotations: [
      { date: "2014-10-01", text: "米国内でエボラ出血熱の感染者が確認される" },
      { date: "2014-10-14", text: "IMFの世界成長見通し下方修正と欧州景気の悪化懸念が強まる" },
      { date: "2014-10-15", text: "米国債市場でフラッシュ・ラリーが発生し株価が底値" },
      { date: "2014-10-29", text: "FRBがQE3の終了を決定するも、日銀の追加緩和で株価が高値を回復" },
    ] },
  "2014-12-05": { name: "原油急落・ロシア通貨危機",
    annotations: [
      { date: "2014-11-27", text: "OPECが減産見送りを決定し、原油価格の急落が加速" },
      { date: "2014-12-16", text: "ロシアが政策金利を17%へ緊急利上げ、ルーブルが暴落し株価が底値" },
      { date: "2014-12-17", text: "FRBが利上げに「忍耐強く」臨むと表明し、株価が急反発" },
    ] },
  "2014-12-29": { name: "原油安・ギリシャ不安・スイスフラン・ショック",
    annotations: [
      { date: "2015-01-05", text: "原油価格が1バレル50ドルを割り込み、ギリシャのユーロ離脱懸念も浮上" },
      { date: "2015-01-15", text: "スイス国立銀行が対ユーロ上限を突然撤廃（スイスフラン・ショック）" },
      { date: "2015-01-22", text: "ECBが量的緩和の導入を決定し、株価が持ち直す" },
    ] },
  "2015-03-02": { name: "ドル高・米利上げ観測",
    annotations: [
      { date: "2015-03-06", text: "2月の雇用統計が上振れ、年内の利上げ観測が強まる" },
      { date: "2015-03-11", text: "ECBの量的緩和開始でドル高が加速、米企業業績への悪影響懸念から株価が底値" },
      { date: "2015-03-18", text: "FOMCが利上げを急がない姿勢を示し株価が反発" },
    ] },
  "2016-08-15": { name: "米大統領選の不透明感",
    annotations: [
      { date: "2016-09-09", text: "FRB高官のタカ派発言で利上げ観測が強まり、S&P500が2.5%安" },
      { date: "2016-10-28", text: "FBIがクリントン候補のメール問題の再捜査を表明し、選挙の不透明感が増す" },
      { date: "2016-11-04", text: "S&P500が9日続落し株価が底値" },
      { date: "2016-11-09", text: "トランプ氏の勝利後、減税・規制緩和への期待から株価が急騰" },
    ] },
  "2019-04-30": { name: "米中貿易摩擦の再燃",
    annotations: [
      { date: "2019-05-05", text: "トランプ大統領が対中関税を10%から25%へ引き上げると表明" },
      { date: "2019-05-15", text: "米政府がファーウェイへの禁輸措置を発表" },
      { date: "2019-05-30", text: "メキシコからの全輸入品への関税を表明し、株価が底値へ" },
      { date: "2019-06-04", text: "パウエルFRB議長が利下げを示唆し株価が急反発" },
    ] },
  "2019-07-26": { name: "対中追加関税・人民元安・逆イールド",
    annotations: [
      { date: "2019-08-01", text: "トランプ大統領が対中追加関税（第4弾）を表明" },
      { date: "2019-08-05", text: "人民元が1ドル7元を突破。米国が中国を為替操作国に認定" },
      { date: "2019-08-14", text: "米2年債と10年債の利回りが逆転（景気後退シグナル）し株価が底値" },
    ] },
  "2020-01-17": { name: "新型コロナウイルス感染拡大（初期）",
    annotations: [
      { date: "2020-01-23", text: "中国・武漢が都市封鎖" },
      { date: "2020-01-30", text: "WHOが「国際的に懸念される公衆衛生上の緊急事態」を宣言" },
      { date: "2020-01-31", text: "米国が中国からの入国制限を発表し株価が底値" },
    ] },
  "2020-09-02": { name: "ハイテク株急落・追加経済対策の停滞",
    annotations: [
      { date: "2020-09-03", text: "過熱したハイテク株が急落。ナスダックが5%安" },
      { date: "2020-09-08", text: "ソフトバンクの巨額コールオプション取引の報道で、ハイテク株の調整が続く" },
      { date: "2020-09-23", text: "追加経済対策の協議停滞と大統領選の不透明感から株価が底値" },
    ] },
  "2021-01-25": { name: "ゲームストップ騒動",
    annotations: [
      { date: "2021-01-27", text: "個人投資家の買いでゲームストップ株が急騰、空売りしていたヘッジファンドが持ち高を圧縮" },
      { date: "2021-01-29", text: "ヘッジファンドのリスク削減売りが波及し株価が底値" },
    ] },
  "2021-02-12": { name: "長期金利急上昇",
    annotations: [
      { date: "2021-02-25", text: "米10年債利回りが一時1.6%台に急上昇し、ハイテク株が急落" },
      { date: "2021-03-04", text: "パウエルFRB議長が金利上昇への懸念を示さず、株価が底値" },
    ] },
  "2021-05-07": { name: "インフレ率上振れ",
    annotations: [
      { date: "2021-05-12", text: "4月のCPIが前年比4.2%と大幅に上振れ、インフレ懸念から株価が底値" },
      { date: "2021-05-13", text: "インフレは一時的との見方が広がり株価が持ち直す" },
    ] },
  "2021-09-02": { name: "恒大集団問題・債務上限・テーパリング観測",
    annotations: [
      { date: "2021-09-20", text: "中国恒大集団の債務危機懸念から世界的に株価が下落" },
      { date: "2021-09-22", text: "FRBが年内のテーパリング開始を示唆" },
      { date: "2021-09-28", text: "長期金利の上昇と米国の債務上限問題が重なり、ハイテク株が下落" },
      { date: "2021-10-04", text: "株価が底値。その後、債務上限の短期引き上げで合意" },
    ] },
  "2021-11-18": { name: "オミクロン株・FRBのタカ派転換",
    annotations: [
      { date: "2021-11-26", text: "新型コロナの変異株「オミクロン株」が確認され、株価が急落" },
      { date: "2021-11-30", text: "パウエルFRB議長がインフレを「一時的」とする表現の撤回を表明" },
      { date: "2021-12-01", text: "米国内で初のオミクロン株感染者が確認され株価が底値" },
    ] },
  "2021-12-10": { name: "FRB利上げ前倒し観測・オミクロン拡大",
    annotations: [
      { date: "2021-12-15", text: "FOMCがテーパリング加速と2022年の3回利上げ見通しを示す" },
      { date: "2021-12-19", text: "マンチン上院議員が大型歳出法案への不支持を表明" },
      { date: "2021-12-20", text: "オミクロン株の感染急拡大も重なり株価が底値" },
    ] },
  "2024-03-28": { name: "インフレ再加速・中東緊迫",
    annotations: [
      { date: "2024-04-10", text: "3月のCPIが予想を上回り、年内の利下げ観測が後退" },
      { date: "2024-04-13", text: "イランがイスラエルへ大規模な無人機・ミサイル攻撃" },
      { date: "2024-04-19", text: "イスラエルの報復攻撃報道で株価が底値" },
    ] },
  "2024-07-16": { name: "円キャリートレード巻き戻し",
    annotations: [
      { date: "2024-07-17", text: "半導体の対中輸出規制強化の報道で、AI・半導体株が急落" },
      { date: "2024-07-31", text: "日銀が追加利上げを決定し、円高が急進" },
      { date: "2024-08-02", text: "7月の雇用統計が大幅に悪化し、景気後退懸念が浮上（サーム・ルール抵触）" },
      { date: "2024-08-05", text: "円キャリートレードの巻き戻しで世界同時株安。VIX指数が急騰し株価が底値" },
    ] },
  "2024-12-06": { name: "FRBのタカ派姿勢・長期金利上昇",
    annotations: [
      { date: "2024-12-18", text: "FOMCが2025年の利下げ見通しを4回から2回に減らし、株価が急落" },
      { date: "2025-01-10", text: "12月の雇用統計が上振れ、米10年債利回りが4.7%台へ上昇し株価が底値" },
      { date: "2025-01-15", text: "CPIのコア指数が鈍化し、株価が反発" },
    ] },
  "2025-10-29": { name: "AIバブル懸念・利下げ観測後退",
    annotations: [
      { date: "2025-10-29", text: "FRBが利下げを決定するも、パウエル議長が12月の追加利下げは既定路線でないと発言" },
      { date: "2025-11-12", text: "約6週間続いた米政府機関の閉鎖が終了" },
      { date: "2025-11-20", text: "AI関連株の割高感への警戒からエヌビディア決算後に株価が反落し底値" },
    ] },
  "2026-01-27": { name: "AI投資懸念・イラン情勢緊迫",
    annotations: [
      { date: "2026-02-04", text: "1月の民間雇用が低調。大手テックの巨額AI投資計画への懸念からハイテク株が下落" },
      { date: "2026-03-02", text: "2月下旬の米・イスラエルによるイラン攻撃を受け、原油高とインフレ再燃懸念が強まる" },
      { date: "2026-03-27", text: "ホルムズ海峡の航行停止で原油がイラン戦争後の高値に。ダウが調整局面入り" },
      { date: "2026-04-15", text: "情勢の落ち着きとともに株価が急回復し、高値を更新" },
    ] },
  "2026-06-02": { name: "半導体株急落・利下げ観測後退",
    annotations: [
      { date: "2026-06-04", text: "ブロードコムのAI半導体売上見通しが市場予想に届かず、半導体株が急落" },
      { date: "2026-06-05", text: "5月の雇用統計が大幅に上振れし、利下げ観測が後退。米10年債利回りが4.5%台へ上昇" },
      { date: "2026-06-10", text: "ハイテク株の調整が続き株価が底値" },
    ] },
};
const ROUTINE_PULLBACK_TEXT = "特に目立った材料はなく、通常のレンジ内の調整";
const CRASH_DETECT_MIN_DD = -10; // この閾値以上の下落局面をすべて自動検出する（既知イベントに該当しないものは「その他」に分類）
// この日付以降にATHを付けて始まったDD-3%以上の下落局面は、深さに関わらずすべて暴落比較のプルダウンに並べる
// （2025年2月の関税ショック以降。以後に発生する局面も価格データの更新だけで自動的に検出・命名・追加される）。
const AUTO_EPISODE_LIST_FROM = "2025-02-01";
const ONGOING_CRASH_COLOR = C.amber;
// KNOWN_CRASH_META・MINOR_EPISODE_METAに登録の無い局面（AUTO_EPISODE_LIST_FROM以降）の名称を、下落の深さと底値までの速さから自動生成する。
function autoEpisodeName(maxDD, troughDay, isOngoing) {
  const depth = classifyDdCategory(maxDD).label; // 下落の呼び名は lib/ddCategory.ts の定義に統一（軽い調整・小幅調整・調整・弱気相場・暴落…）
  const speed = troughDay <= 10 ? "急落型の" : troughDay >= 40 ? "長期化した" : "";
  return `${isOngoing ? "" : speed}${depth}`; // 進行中は底値が未確定のため速さの形容は付けない
}
// 価格データから下落局面の主要イベント（ATH・DD節目の到達・底値・ATH回復／直近の状況）を年表形式（{ date, text }）で自動生成する。
function autoEpisodeAnnotations(FULL, e) {
  const out = [{ date: isoFromDate(e.athDate), text: `VOOが最高値 $${e.athPrice.toFixed(2)} を記録（この局面の起点）` }];
  const endIdx = e.isOngoing ? FULL.length - 1 : e.recoveryIdx;
  for (const level of [-3, -5, -10, -20, -30]) {
    if (e.troughDD > level) break;
    const idx = FULL.findIndex((pt, i) => i > e.athIdx && i <= endIdx && pt.dd <= level);
    if (idx !== -1) out.push({ date: isoFromDate(FULL[idx].date), text: `DD${level}%に到達（ATHから${idx - e.athIdx}営業日・$${FULL[idx].price.toFixed(2)}）` });
  }
  out.push({ date: isoFromDate(e.troughDate), text: `${e.isOngoing ? "現時点の底値" : "底値"} $${e.troughPrice.toFixed(2)}（DD${e.troughDD.toFixed(2)}%・ATHから${e.troughIdx - e.athIdx}営業日）` });
  if (e.isOngoing) {
    const last = FULL[FULL.length - 1];
    if (last.i !== e.troughIdx) out.push({ date: isoFromDate(last.date), text: `最新値 $${last.price.toFixed(2)}（DD${last.dd.toFixed(2)}%・底値から+${(((last.price / e.troughPrice) - 1) * 100).toFixed(1)}%）。ATH未回復で進行中` });
  } else {
    out.push({ date: isoFromDate(e.recoveryDate), text: `最高値を回復（底値から${e.recoveryIdx - e.troughIdx}営業日・$${e.recoveryPrice.toFixed(2)}）` });
  }
  return out;
}
const OTHER_CRASH_COLORS = ["#7C8DB0", "#C9A06A", "#4FA0A6", "#A3A24B", "#B98F6A", "#7B9BC7", C.textDim];
// FULL（読み込まれているSP500の全期間データ）からATH比-10%以上の下落局面をすべて自動抽出し、既知イベントを紐付ける。
// includeOngoing=trueのときは、現在進行中（ATH未回復）の局面もisOngoing付きで含める（終点は最新日、recoveryDayは最新日までの経過日数）。
function buildHistoricalCrashes(FULL, minDD = CRASH_DETECT_MIN_DD, { includeOngoing = false } = {}) {
  if (!FULL || FULL.length < 2) return [];
  const episodes = findDDEpisodes(FULL, minDD).filter((e) => includeOngoing || !e.isOngoing); // 既定では現在進行中の局面（＝「現在」として別枠表示）は除外
  return episodes.map((e, idx) => {
    // 既知の暴落名は-10%以上の局面にだけ付ける（同じ期間内の浅い押し目に暴落名が付かないように）
    const known = e.troughDD <= CRASH_DETECT_MIN_DD ? KNOWN_CRASH_META.find((k) => e.athDate >= parseDateOnly(k.from) && e.athDate <= parseDateOnly(k.to)) : null;
    const endIdx = e.isOngoing ? FULL.length - 1 : e.recoveryIdx;
    const start = isoFromDate(e.athDate), low = isoFromDate(e.troughDate), athRecoveryDate = e.isOngoing ? null : isoFromDate(e.recoveryDate);
    const troughDay = e.troughIdx - e.athIdx, recoveryDay = endIdx - e.athIdx;
    const curve = FULL.slice(e.athIdx, endIdx + 1).map((p, i) => ({ day: i, dd: p.dd, date: p.date, rsi: p.rsi ?? null }));
    const maxDD = Number(e.troughDD.toFixed(1));
    // KNOWN_CRASH_METAに該当しない局面は、ATH日（DD開始日）をキーにMINOR_EPISODE_METAの名称・トピックスを引く。
    // 登録が無い局面のうち、AUTO_EPISODE_LIST_FROM以降のものは名称・主要イベントを価格データから自動生成する。
    // それより前の登録の無い局面（＝目立った材料の無い通常の調整）は名称なし（null）とし、その旨のトピックスを1件付ける。
    const minor = known ? null : MINOR_EPISODE_META[start] ?? null;
    const meta = known ?? minor;
    const isAuto = !meta && start >= AUTO_EPISODE_LIST_FROM;
    const autoCause = `価格データから自動検出したDD${maxDD}%の下落局面です（ATHから${troughDay}営業日で${e.isOngoing ? "現時点の" : ""}底値、${e.isOngoing ? "ATH未回復で進行中" : `底値から${recoveryDay - troughDay}営業日でATH回復`}）。下落要因のニュースは未登録です。`;
    return {
      id: known ? known.key : `${e.isOngoing ? "ongoing" : "auto"}-${start}`,
      name: meta ? meta.name : isAuto ? autoEpisodeName(maxDD, troughDay, e.isOngoing) : null,
      start, low, athRecoveryDate, athRecovery: e.isOngoing ? "未回復" : `${e.recoveryDate.getUTCFullYear()}年${e.recoveryDate.getUTCMonth() + 1}月頃`,
      maxDD, troughDay, recoveryDay,
      color: e.isOngoing ? ONGOING_CRASH_COLOR : known?.color ?? OTHER_CRASH_COLORS[idx % OTHER_CRASH_COLORS.length],
      cause: meta?.cause ?? (meta ? meta.name : isAuto ? autoCause : ROUTINE_PULLBACK_TEXT),
      resolution: known?.resolution ?? "—",
      lesson: known?.lesson ?? "—",
      annotations: meta?.annotations ?? (isAuto ? autoEpisodeAnnotations(FULL, e) : [{ date: low, text: ROUTINE_PULLBACK_TEXT }]),
      curve,
      isKnown: !!known,
      isOngoing: e.isOngoing,
      featured: !!known?.featured,
    };
  }).sort((a, b) => a.start.localeCompare(b.start));
}
// 既知/自動検出を問わず、ボタン・プルダウンで使う表示ラベル。「年月 イベント名（下落率）」（例：「2000年3月 ドットコムバブル崩壊（-49%）」）、
// イベント名の無い通常の調整は「年月（下落率）」（例：「1995年12月（-3.7%）」）に統一する。
function crashButtonLabel(c) { return `${yearMonthLabel(c.start)}${c.name ? ` ${c.name}` : ""}（${c.maxDD}%${c.isOngoing ? "・進行中" : ""}）`; }
// 凡例・見出しなど名称単体を出す箇所用。名称の無い局面は年月＋下落率のラベルで代用する。
function crashDisplayName(c) { return c.name ? `${c.name}${c.isOngoing ? "（進行中）" : ""}` : crashButtonLabel(c); }
function pearsonCorrelation(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0, dx2 = 0, dy2 = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; num += dx * dy; dx2 += dx * dx; dy2 += dy * dy; }
  const denom = Math.sqrt(dx2 * dy2);
  return denom === 0 ? null : num / denom;
}
function rmse(xs, ys) {
  const n = xs.length;
  let sum = 0;
  for (let i = 0; i < n; i++) { const diff = xs[i] - ys[i]; sum += diff * diff; }
  return Math.sqrt(sum / n);
}
// 「経過日数ベース」比較に使う類似度ランキング（現在のDD%推移と各過去局面の同じ経過日数までの推移を比較）。
// 底値判定（lib/bottomScore.ts）と同じ考え方で、
//   ① 経過日数：直前ATHから同じ日数（daysSinceATH）が経ってもまだ回復していない局面だけを比較する
//   ② 深度帯：その時点までのMDDが現在と同じ深度帯（-3〜-5% / -5〜-8% / …）の局面を優先し、無ければ隣接帯まで広げる
//   ③ 形状と深さ：同区間のDD%推移の誤差（RMSE・%ポイント）が小さい順。同程度ならMDDの差が小さい順
// 以前は相関係数（形の似方だけで深さを見ない）で並べていたため、浅い押し目でも-30%級の暴落が選ばれていた。
const RMSE_TIE_EPS = 0.05;
function rankCrashesBySimilarity(currentEpisodeCurve, daysSinceATH, crashes, excludeIds = []) {
  if (!currentEpisodeCurve || daysSinceATH < 1) return [];
  const currentSeg = currentEpisodeCurve.slice(0, daysSinceATH + 1).map((p) => p.dd);
  const currentMdd = Math.min(...currentSeg);
  const currentBucket = depthBucketIndex(currentMdd);
  const scored = crashes
    .filter((c) => !c.isOngoing && !excludeIds.includes(c.id) && c.curve.length > daysSinceATH) // 進行中の局面は「現在」そのものなので類似候補にしない
    .map((c) => {
      const seg = c.curve.slice(0, daysSinceATH + 1).map((p) => p.dd);
      const mddSoFar = Math.min(...seg);
      return { crash: c, corr: pearsonCorrelation(currentSeg, seg), rmse: rmse(currentSeg, seg), mddSoFar, bucketGap: Math.abs(depthBucketIndex(mddSoFar) - currentBucket) };
    });
  const sameBand = scored.filter((r) => r.bucketGap === 0);
  const nearBand = scored.filter((r) => r.bucketGap <= 1);
  const pool = sameBand.length ? sameBand : nearBand.length ? nearBand : scored;
  return pool.sort((a, b) => (Math.abs(a.rmse - b.rmse) > RMSE_TIE_EPS ? a.rmse - b.rmse : Math.abs(a.mddSoFar - currentMdd) - Math.abs(b.mddSoFar - currentMdd)));
}
// 類似度判定の候補にする過去局面の深さ（底値判定・DD戦略の起点と同じ-3%）
const SIMILARITY_MIN_DD = -3;
// プルダウンに追加表示する類似局面の件数（-10%未満の浅い局面でも、類似上位はプルダウンから選べるようにする）
const SIMILAR_IN_DROPDOWN = 5;
// 暴落比較チャートの縦軸（DD%）の範囲。表示中の曲線の最も深いDDに合わせる（浅い押し目同士の比較でも形が見えるように）。
// GOLD（価格$）は専用の右軸に描くため、DD%軸の範囲の計算からは除く。
function comparisonYDomain(data) {
  let min = 0;
  for (const row of data) for (const [k, v] of Object.entries(row)) if (k !== "day" && k !== "gold" && typeof v === "number" && v < min) min = v;
  const step = min > -10 ? 1 : min > -30 ? 5 : 10;
  return [Math.floor((min * 1.1) / step) * step - step, 1];
}
// 暴落比較チャートのGOLDは補助的な参考情報のため、半透明の線で描き、価格（$）を専用の右軸（DD%軸のさらに右）で読ませる。
const GOLD_LINE_OPACITY = 0.45;
function goldTooltipFormatter(v, name, item) { return item?.dataKey === "gold" || name === "gold" ? [`$${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })}`, name === "gold" ? "GOLD" : name] : [v, name]; }
// SP500の過去局面（crash）の各営業日（crash.curveの日付）に、別の銘柄の終値を揃える。銘柄側に終値が無い日は直前の終値を引き継ぐ。
// 銘柄の日次終値が局面の開始日をカバーしていない（データ開始より前の局面）場合はnull。
function alignPricesToCrash(crash, full) {
  if (!crash?.curve?.length || !full?.length || full[0].date > crash.curve[0].date) return null;
  let j = 0, price = null;
  return crash.curve.map((pt) => {
    while (j < full.length && full[j].date <= pt.date) { price = full[j].price; j++; }
    return { day: pt.day, date: pt.date, price };
  });
}
// SP500の過去局面と同じ日付区間における、ゴールド（XAUUSD）の価格（price）と騰落率（dd：SP500のATH日＝day=0の終値比、%）を求める。
// チャートには価格を専用の右軸で描き、騰落率は詳細比較の文章（株価下落時にゴールドが上がったか下がったか）に使う。
function buildGoldCrashCurve(crash, goldFull) {
  const aligned = alignPricesToCrash(crash, goldFull);
  if (!aligned) return null;
  const base = aligned[0].price;
  const curve = aligned.map((pt) => ({ day: pt.day, dd: Number((((pt.price / base) - 1) * 100).toFixed(2)), price: pt.price, date: pt.date }));
  const values = curve.map((pt) => pt.dd);
  const minPct = Math.min(...values), maxPct = Math.max(...values);
  return { curve, minPct: Number(minPct.toFixed(1)), maxPct: Number(maxPct.toFixed(1)), maxDay: curve.find((pt) => pt.dd === maxPct).day, minDay: curve.find((pt) => pt.dd === minPct).day };
}
// SP500の過去局面（crash：SP500のATH日〜ATH回復日）と同じ日付区間における、Nasdaq（QQQ）のDD%推移を求める。
// 局面ごとに比較できるよう、DDの基準はQQQ自身の過去最高値ではなく「SP500のATH日（day=0）以降のQQQの高値」とする（day=0で0%）。
// SP500の営業日（crash.curveの各日付）に揃え、QQQ側に終値が無い日は直前の終値を引き継ぐ。
// QQQの日次終値が局面の開始日をカバーしていない（QQQデータ開始より前の局面）場合はnull。
function buildQqqCrashCurve(crash, qqqFull) {
  const aligned = alignPricesToCrash(crash, qqqFull);
  if (!aligned) return null;
  let high = 0, minDD = 0;
  const curve = aligned.map(({ price, ...pt }) => {
    high = Math.max(high, price);
    const dd = Number((((price / high) - 1) * 100).toFixed(2));
    minDD = Math.min(minDD, dd);
    return { day: pt.day, dd, date: pt.date };
  });
  const troughDay = curve.find((pt) => pt.dd === minDD).day;
  return { curve, maxDD: Number(minDD.toFixed(1)), troughDay };
}
// qqqCrashCurve：表示中の過去局面と同じ期間のNasdaq（QQQ）のDD%推移（buildQqqCrashCurveの戻り値。データ範囲外・未取り込み時はnull）。
// goldCrashCurve：同じ期間のゴールド（buildGoldCrashCurveの戻り値。データ範囲外・未取り込み時はnull）。行には価格（$）を入れる。
function buildComparisonData(currentEpisodeCurve, crashes, qqqCrashCurve = null, goldCrashCurve = null) {
  const maxDay = crashes.length ? Math.max(...crashes.map((c) => c.recoveryDay)) : Math.max(0, currentEpisodeCurve.length - 1);
  const qqqEpisodeCurve = qqqCrashCurve?.curve ?? null;
  const rows = [];
  for (let d = 0; d <= maxDay; d++) {
    const row = { day: d };
    for (const c of crashes) { row[c.id] = d < c.curve.length ? c.curve[d].dd : 0; row[`${c.id}__rsi`] = d < c.curve.length ? c.curve[d].rsi ?? undefined : undefined; }
    row.current = d < currentEpisodeCurve.length ? currentEpisodeCurve[d].dd : undefined;
    row.current__rsi = d < currentEpisodeCurve.length ? currentEpisodeCurve[d].rsi ?? undefined : undefined; // RSI（下の枠）
    if (qqqEpisodeCurve) row.qqq = d < qqqEpisodeCurve.length ? qqqEpisodeCurve[d].dd : undefined;
    if (goldCrashCurve) row.gold = d < goldCrashCurve.curve.length ? goldCrashCurve.curve[d].price : undefined; // 価格（$）。右軸で表示
    rows.push(row);
  }
  const step = Math.max(1, Math.ceil(rows.length / 320));
  const out = []; for (let k = 0; k < rows.length; k += step) out.push(rows[k]);
  if (out[out.length - 1] !== rows[rows.length - 1]) out.push(rows[rows.length - 1]);
  return out;
}
// 局面のcurve配列（day・dd・dateを持つ）から、年表イベントの日付に最も近い実データ点を見つけてday/dd座標を確定する。
// 年表イベントの日付がATH日より前（curveの開始日より前）の場合は全てcurve先頭の点にクランプされるため、
// 同じ点に複数イベントが解決されるケースがある。マーカーが完全に重なって奥のイベントがホバーできなくなるのを防ぐため、
// 同じ点（day）に解決されたイベントは1つのマーカーにまとめ、ホバー時に全てのテキストをまとめて表示する。
function resolveCrashAnnotations(crash) {
  if (!crash.annotations?.length || !crash.curve.length) return [];
  const resolved = crash.annotations.map((a) => {
    const target = parseDateOnly(a.date);
    let best = crash.curve[0], bestDiff = Math.abs(crash.curve[0].date - target);
    for (const p of crash.curve) { const diff = Math.abs(p.date - target); if (diff < bestDiff) { best = p; bestDiff = diff; } }
    return { day: best.day, dd: best.dd, date: a.date, text: a.text };
  });
  const byDay = new Map();
  for (const r of resolved) {
    if (!byDay.has(r.day)) byDay.set(r.day, { day: r.day, dd: r.dd, items: [] });
    byDay.get(r.day).items.push({ date: r.date, text: r.text });
  }
  return Array.from(byDay.values()).sort((a, b) => a.day - b.day);
}
function wrapJaLines(text, maxChars) { const lines = []; for (let i = 0; i < text.length; i += maxChars) lines.push(text.slice(i, i + maxChars)); return lines; }
// resolveCrashAnnotationsは「同じ最近傍取引日」に丸められたイベントのみを1マーカーに統合するが、日付が異なっても
// 描画ピクセル位置（cx）が近いイベント同士は別マーカーのまま重なって表示され、丸印やホバー判定が視覚的に衝突する
// （暴落初期など出来事が短期間に集中する局面で顕著）。そのためxScale適用後のピクセル距離で隣接クラスタリングし、
// 閾値以下で連なる点を1つの統合マーカーにまとめる（同日マージの後段として積み上げる、日数ベースでは判定しない：
// ズーム/表示幅でピクセル距離が変わるため）。
const MARKER_GROUP_PX = 15;
function groupMarkersByPixelProximity(positioned, threshold = MARKER_GROUP_PX) {
  const sorted = [...positioned].sort((a, b) => a.cx - b.cx);
  const clusters = [];
  for (const pt of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && pt.cx - last[last.length - 1].cx <= threshold) last.push(pt);
    else clusters.push([pt]);
  }
  return clusters.map((cluster) => {
    const rep = cluster[Math.floor((cluster.length - 1) / 2)]; // 代表点＝クラスタ中央の点の座標を使う
    const items = cluster.flatMap((p) => p.items).sort((a, b) => parseDateOnly(a.date) - parseDateOnly(b.date));
    return { day: rep.day, dd: rep.dd, cx: rep.cx, cy: rep.cy, items };
  });
}
// 暴落局面の年表イベント（annotations）をチャート上のマーカーとして描画し、ホバー時に吹き出しで詳細を表示する（ChartMarkersと同じCustomizedパターン）。
// ニュースの吹き出し表示中はhover位置がRechartsの標準Tooltip（経過日数のポップアップ）とも重なるため、
// onHoverChangeで親（CrashDetailChart）にホバー状態を伝え、標準Tooltipを非表示にする。
// マーカーは実データ点（cy=yScale(dd)）の真上ではなく、プロット上端よりさらに上の専用帯（マージン内の余白）に固定の高さで描画する。
// 暴落初期など出来事がATH直後（dd≈0%）に集中する局面では、実データ点の高さに置くと「現在」基準線のラベルや
// 曲線の起点（ATH地点）と物理的に重なって見分けがつかなくなるため。帯の高さはyスケールの値域（プロット上端=topPx）から
// 導出するため、データのdd値とは完全に独立しており、プロット内の他要素と高さの面で重なることが構造的にない。
// どのx位置のイベントかをひと目で対応づけられるよう、マーカーからプロット上端まで薄いティック線を垂らす。
const MARKER_BAND_OFFSET = 16; // プロット上端からこの分だけ上（マージン内）にマーカーの丸印を配置
function CrashEventMarkers({ xAxisMap, yAxisMap, points, chartWidth, onHoverChange }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const xAxis = xAxisMap && xAxisMap[Object.keys(xAxisMap)[0]];
  const yAxis = yAxisMap && yAxisMap[Object.keys(yAxisMap)[0]];
  if (!xAxis || !yAxis) return null;
  const xScale = xAxis.scale, yScale = yAxis.scale;
  const plotTopY = Math.min(...yScale.range());
  const bandY = plotTopY - MARKER_BAND_OFFSET;
  const positioned = points.map((pt) => ({ ...pt, cx: xScale(pt.day), cy: bandY })).filter((pt) => Number.isFinite(pt.cx));
  const markers = groupMarkersByPixelProximity(positioned);
  const hovered = hoverIdx != null ? markers[hoverIdx] : null;
  const enter = (i) => { setHoverIdx(i); onHoverChange?.(true); };
  const leave = (i) => { setHoverIdx((h) => (h === i ? null : h)); onHoverChange?.(false); };
  return (
    <g>
      {markers.map((pt, i) => (
        <g key={i} onMouseEnter={() => enter(i)} onMouseLeave={() => leave(i)} style={{ cursor: "pointer" }}>
          <line x1={pt.cx} y1={pt.cy + 6} x2={pt.cx} y2={plotTopY} stroke={C.amber} strokeOpacity={0.5} strokeWidth={1} />
          <circle cx={pt.cx} cy={pt.cy} r={5} fill={C.bg} stroke={C.amber} strokeWidth={1.6} />
          <circle cx={pt.cx} cy={pt.cy} r={10} fill="transparent" />
        </g>
      ))}
      {hovered && (() => {
        const lines = hovered.items.flatMap((it) => wrapJaLines(`${fmtDateSlash(it.date)} ${it.text}`, 22));
        const w = 216, lineH = 13, h = lines.length * lineH + 10;
        const cxClamped = Math.min(Math.max(hovered.cx, w / 2 + 2), (chartWidth ?? 100000) - w / 2 - 2);
        // マーカーからプロット上端まで垂らしたティック線（ポインター）とポップアップが重ならないよう、
        // 常にそのティック線より下＝プロット上端の内側に固定表示する（マーカー位置cyの直下には出さない）。
        const boxY = plotTopY + 8;
        return (
          <g style={{ pointerEvents: "none" }}>
            <rect x={cxClamped - w / 2} y={boxY} width={w} height={h} rx={4} fill={C.panel} stroke={C.amber} />
            {lines.map((line, li) => (<text key={li} x={cxClamped - w / 2 + 8} y={boxY + 15 + li * lineH} fontSize={10} fill={C.text}>{line}</text>))}
          </g>
        );
      })()}
    </g>
  );
}

/* ---------------- period selector ---------------- */
const PERIODS = [{ key: "1M", label: "1m", days: 21 }, { key: "3M", label: "3m", days: 63 }, { key: "6M", label: "6m", days: 126 }, { key: "YTD", label: "ytd" }, { key: "1Y", label: "1y", days: 252 }, { key: "3Y", label: "3y", days: 756 }, { key: "5Y", label: "5y", days: 1260 }, { key: "10Y", label: "10y", days: 2520 }, { key: "20Y", label: "20y", days: 5040 }, { key: "30Y", label: "30y", days: 7560 }, { key: "MAX", label: "max" }];
// 期間キーから、間引き前（フル解像度）の対象範囲を切り出す。期間の正確な開始・終了日/騰落%等の算出はこちらを使う。
// 開始年を指定したとき（キーが「期間@開始年」、例：3Y@2018）は、その年の1月から選んだ期間を表示する
// （1y＝その年、3y＝2018〜2020年、max＝その年から最新まで、1m〜6m＝その年の初めから◯営業日）。開始年が無ければ従来どおり最新から遡る。
const PERIOD_YEARS = { YTD: 1, "1Y": 1, "3Y": 3, "5Y": 5, "10Y": 10, "20Y": 20, "30Y": 30 };
function periodDateRange(FULL, last, key) {
  let sliced;
  const [base, ys] = String(key || "1Y").split("@");
  const y0 = Number(ys);
  if (ys && y0) {
    const startIdx = FULL.findIndex((p) => p.date.getFullYear() >= y0);
    if (startIdx < 0) sliced = [];
    else if (base === "MAX") sliced = FULL.slice(startIdx);
    else if (PERIOD_YEARS[base]) { const yEnd = y0 + PERIOD_YEARS[base]; sliced = FULL.slice(startIdx).filter((p) => p.date.getFullYear() < yEnd); }
    else { const days = PERIODS.find((p) => p.key === base)?.days ?? 252; sliced = FULL.slice(startIdx, startIdx + days); }
    if (sliced.length < 2) sliced = FULL.slice(-21); // その年のデータが無い銘柄（上場前など）は直近を出す
  }
  else if (base === "MAX") sliced = FULL;
  else if (base === "YTD") { const y = last.date.getFullYear(); sliced = FULL.filter((p) => p.date.getFullYear() === y); }
  else { const days = PERIODS.find((p) => p.key === base)?.days ?? 252; sliced = FULL.slice(-days); }
  if (!sliced.length) sliced = FULL;
  return sliced;
}
function sliceForPeriod(FULL, last, key) {
  const sliced = periodDateRange(FULL, last, key);
  const step = Math.max(1, Math.ceil(sliced.length / 260));
  // 単純な等間隔の間引きだと、バケット内で一瞬だけ付けた高値（ATH更新）や急落の底値がサンプル点から漏れ、
  // 長期間表示でDD%が実際の値動きより滑らかに（＝評価額の形をなぞっただけのように）見えてしまう。
  // そのためバケットごとに「評価額のピーク」と「DDの底」を両方残し、実際の高値・安値を欠落させない。
  const out = [];
  for (let k = 0; k < sliced.length; k += step) {
    const end = Math.min(k + step, sliced.length);
    let peak = sliced[k], trough = sliced[k];
    for (let j = k + 1; j < end; j++) { if (sliced[j].price > peak.price) peak = sliced[j]; if (sliced[j].dd < trough.dd) trough = sliced[j]; }
    if (peak === trough) out.push(peak);
    else if (peak.i < trough.i) out.push(peak, trough);
    else out.push(trough, peak);
  }
  if (out[out.length - 1] !== sliced[sliced.length - 1]) out.push(sliced[sliced.length - 1]);
  return out;
}
// 選択期間内のDD-3%以上の発生回数・最大DD・評価額の騰落%、および期間内に大底が収まっている局面（あれば）を算出する。
// フル解像度のperiodRange（間引き前）から直接計算するため、チャートの間引き表示の影響を受けない。
function computePeriodStats(periodRange, episodes) {
  const start = periodRange[0], end = periodRange[periodRange.length - 1];
  const periodReturn = Number((((end.price / start.price) - 1) * 100).toFixed(1));
  const maxDD = Number(Math.min(...periodRange.map((p) => p.dd)).toFixed(1));
  const eventsInRange = episodes.filter((e) => e.troughDate >= start.date && e.troughDate <= end.date);
  const worstEpisode = eventsInRange.reduce((worst, e) => (!worst || e.troughDD < worst.troughDD ? e : worst), null);
  const athUpdateCount = periodRange.filter((p) => p.dd === 0).length; // 期間内でその日の終値が新たな最高値を更新した回数
  // 「DD-3%以上：N回」は、ATHとその次のATHの間で最も低い評価額（=そのATH更新局面の底値）が-3%以下に達した回数。
  // 同じATH更新局面内で-3%を何度跨いでも（新高値を更新しないまま部分反発→再下落する「二番底」等）1回として数える。
  return { periodReturn, maxDD, ddCount: eventsInRange.length, worstEpisode, athUpdateCount };
}
// 目盛りの日付：6年を超える範囲は年だけ、それ以下は年/月（3〜5年の表示で同じ年が並ばないように）
// 年の切れ目（その年の最初のデータの日付）。縦の補助線と、長い期間の横軸の目盛に使う。
// 年が多いときは間引く（16年以上＝2年ごと、31年以上＝5年ごと）。1年強より短い期間では使わない
function yearStartDates(rows, rangeDays) {
  if (!rows?.length || rangeDays < 400) return [];
  const out = [];
  let prevY = null;
  for (const p of rows) { const y = p.date.getFullYear(); if (prevY !== null && y !== prevY) out.push(p.date); prevY = y; }
  const step = out.length > 30 ? 5 : out.length > 15 ? 2 : 1;
  return out.filter((dt) => dt.getFullYear() % step === 0);
}
// 年の切れ目の縦の補助線（RechartsのReferenceLineは日付の値を受け付けないため、横軸の目盛の位置に自分で線を引く）
function YearGridLines({ xAxisMap, offset, dates, labels = null, fontSize = 10 }) {
  const ax = xAxisMap && Object.values(xAxisMap)[0];
  if (!ax?.scale || !offset || !dates?.length) return null;
  const half = typeof ax.scale.bandwidth === "function" ? ax.scale.bandwidth() / 2 : 0;
  const xOf = (dt) => { const x = ax.scale(dt); return x == null || !Number.isFinite(x) ? null : x + half; };
  const xs = dates.map(xOf);
  // 年の表示（labels＝[最初の日付, 最後の日付]を渡したとき）：線と線の間（その年の範囲）の真ん中に年を書く。
  // 端の年は表示期間に入っている部分の真ん中。狭すぎて文字が入らない区間は書かない
  const spans = [];
  if (labels) {
    const [first, last] = labels;
    const edges = [{ x: xOf(first), year: first.getFullYear() }, ...dates.map((dt, i) => ({ x: xs[i], year: dt.getFullYear() })), { x: xOf(last), year: null }];
    for (let i = 0; i < edges.length - 1; i++) {
      const a = edges[i], b = edges[i + 1];
      if (a.x == null || b.x == null || b.x - a.x < fontSize * 3.2) continue;
      // 間引いた線（2年・5年ごと）のときは「2018〜19」のように範囲で書く
      const endYear = b.year != null ? b.year - 1 : last.getFullYear();
      const label = endYear > a.year ? `${a.year}〜${String(endYear).slice(-2)}` : String(a.year);
      spans.push({ x: (a.x + b.x) / 2, label });
    }
  }
  return (
    <g pointerEvents="none">
      {xs.map((x, i) => (x == null ? null : <line key={dates[i].getTime()} x1={x} x2={x} y1={offset.top} y2={offset.top + offset.height} stroke={C.textMuted} strokeOpacity={0.4} strokeWidth={1} strokeDasharray="3 4" />))}
      {spans.map((sp) => <text key={sp.label + sp.x} x={sp.x} y={offset.top + offset.height + fontSize + 6} textAnchor="middle" fill={C.textDim} fontSize={fontSize}>{sp.label}</text>)}
    </g>
  );
}
function fmtAxisDate(d, rangeDays) { if (rangeDays > 2200) return `${d.getFullYear()}`; if (rangeDays > 120) return `${d.getFullYear()}/${d.getMonth() + 1}`; return `${d.getMonth() + 1}/${d.getDate()}`; }
function fmtYMD(d) { return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; }
// 米国東部時間（NY市場基準）の年月日を "YYYY/M/D" 形式で返す。ヘッダーの日付表示・当日更新判定の基準に使う。
function usEasternYMD(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}/${get("month")}/${get("day")}`;
}
// 系列の各日付はUTC0時基準（CSV/API取り込み・手動入力とも "YYYY-MM-DD" をnew Date()した値）で保持されているため、
// UTC基準の年月日がそのまま米国の取引日になる。最新データの日付の「翌取引日の開場（9:30 ET、NYSE休場日は飛ばす）」を過ぎても
// 次の終値が入っていなければ未更新とみなす（開場前は前取引日の終値が最新なので、グレーアウトしない）。
function dateYMD_UTC(d) { return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`; }
function isUpdatedToday(dObj) { return !!dObj && !(dObj.market === "JP" ? isStaleSinceTokyo : isStaleSince)(dObj.last.date.toISOString().slice(0, 10)); }
// 価格の表記：米国の銘柄は "$123.45"、日経平均は "61,142円"（currency は computeAll の d.currency）
function money(v, currency = "USD") { if (v == null || !isFinite(v)) return "—"; return currency === "JPY" ? `${Math.round(v).toLocaleString()}円` : `$${Number(v).toFixed(2)}`; }
// チャートのX軸はcategory軸のため、ReferenceDotのxはchartData内の実際の点と一致している必要がある。
// 間引き表示で厳密な日付が省略されている場合があるため、表示中の点のうち最も日付が近いものにスナップする。
function nearestChartPoint(chartData, targetDate) {
  let best = chartData[0], bestDiff = Math.abs(chartData[0].date - targetDate);
  for (const p of chartData) { const diff = Math.abs(p.date - targetDate); if (diff < bestDiff) { best = p; bestDiff = diff; } }
  return best;
}

// Rechartsの<ReferenceDot>はx値がnumber/stringでないと描画されず(Date型のcategory軸では使えない)、
// このアプリの日付軸(dataKey="date"がDateオブジェクト)とは相性が悪い。
// そのためxAxisMap/yAxisMapの実スケール関数を<Customized>経由で直接使い、マーカーを自前のSVGで描画する。
// dotOnly:true の点は常時ラベルを表示せず点のみ描画する（長期チャート向け）。詳細はホバー時にEvalTooltipContent側の
// 統合ツールチップに表示するため、このコンポーネント自身は別の吹き出しを持たない（カーソル追従ツールチップとの重なりを構造的に無くすため）。
// activeDateはEvalDDChartBody側で追跡している現在ホバー中の日付。常時表示ラベルがこの日付と一致する間は、
// カーソル追従ツールチップと重なって読めなくなるのを避けるため一時的に非表示にする（詳細はツールチップ側に統合表示済み）。
function ChartMarkers({ xAxisMap, yAxisMap, points, activeDate }) {
  const xAxis = xAxisMap && xAxisMap[Object.keys(xAxisMap)[0]];
  if (!xAxis || !yAxisMap) return null;
  const xScale = xAxis.scale;
  const bandOffset = xScale && xScale.bandwidth ? xScale.bandwidth() / 2 : 0;
  // 点ごとにyAxisId（既定は"price"）を持てるようにし、「両方」表示の2軸チャート（sp500/qqq軸）でも同じ描画を使えるようにする。
  const positioned = points
    .filter((pt) => yAxisMap[pt.yAxisId || "price"])
    .map((pt) => ({ ...pt, cx: xScale(pt.date) + bandOffset, cy: yAxisMap[pt.yAxisId || "price"].scale(pt.price) }))
    .filter((pt) => pt.cx != null && pt.cy != null && !Number.isNaN(pt.cx) && !Number.isNaN(pt.cy));
  // ラベル同士が近接して重なる場合は、後の点（x座標が右側）のラベルを上に積んでずらす（常時ラベル表示の点のみ対象）。
  const sorted = [...positioned].sort((a, b) => a.cx - b.cx);
  let labelOffset = 0;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].dotOnly || sorted[i - 1].dotOnly) { labelOffset = 0; continue; }
    if (sorted[i].cx - sorted[i - 1].cx < 70) { labelOffset += 12; sorted[i].labelOffset = labelOffset; } else { labelOffset = 0; }
  }
  const activeTime = activeDate ? activeDate.getTime() : null;
  return (
    <g>
      {sorted.map((pt, i) => {
        const isActive = activeTime != null && pt.date.getTime() === activeTime;
        return (
          <g key={i}>
            {pt.isCurrent ? (
              <rect x={pt.cx - 4} y={pt.cy - 4} width={8} height={8} fill={pt.currentFill || "#fff"} stroke={C.bg} strokeWidth={1.5} />
            ) : pt.shape === "up" ? (
              <path d={`M${pt.cx},${pt.cy - 5.5} L${pt.cx + 5},${pt.cy + 3.5} L${pt.cx - 5},${pt.cy + 3.5} Z`} fill={pt.color} stroke={C.bg} strokeWidth={1.2} />
            ) : pt.shape === "diamond" ? (
              <path d={`M${pt.cx},${pt.cy - 5.5} L${pt.cx + 5},${pt.cy} L${pt.cx},${pt.cy + 5.5} L${pt.cx - 5},${pt.cy} Z`} fill={pt.color} stroke={C.bg} strokeWidth={1.2} />
            ) : pt.shape === "down" ? (
              <path d={`M${pt.cx},${pt.cy + 5.5} L${pt.cx + 5},${pt.cy - 3.5} L${pt.cx - 5},${pt.cy - 3.5} Z`} fill={pt.color} stroke={C.bg} strokeWidth={1.2} />
            ) : (
              <circle cx={pt.cx} cy={pt.cy} r={4} fill={pt.color} stroke={C.bg} strokeWidth={1.5} />
            )}
            {!pt.dotOnly && !isActive && (
              <text x={pt.cx} y={pt.cy - 8 - (pt.labelOffset || 0)} textAnchor={pt.anchor || "middle"} fontSize={pt.fontSize} fill={pt.color} className="mono">{pt.label}</text>
            )}
          </g>
        );
      })}
    </g>
  );
}
// マーカーの注釈（例：「$456.41（2025/4/8）DD-18.9%　DD開始～大底：34日間、DD-3%→-5%：5日間、大底～回復：55日間」）を、
// ツールチップの中では区切り（全角スペース・読点）ごとに改行して幅を狭める（チャートの前後が隠れないように）
const markerLines = (label) => String(label || "").split(/[　、]/).map((x) => x.trim()).filter(Boolean);
// ツールチップをカーソルから離して出す距離（px）。近すぎると、見たい点の前後のチャートが隠れる
const TOOLTIP_OFFSET = 56;
// ツールチップを、線から離れたチャートの下の方（空いている所）に出す：横はカーソルに追従、縦はグラフ枠の下端に下辺をそろえる。
// plotBottom＝グラフ枠の下端のy（チャートの高さ−下余白−X軸（30）−スクロールバー）。高さが分からないときは今までどおりカーソルの近く
const tooltipBottomPos = (chartH, marginBottom = 0, brushH = 0) => (chartH ? { y: chartH - marginBottom - 30 - brushH - 6 } : undefined);
const AnchorBottom = ({ on, children }) => (on ? <div style={{ transform: "translateY(-100%)" }}>{children}</div> : children);
// カーソル追従ツールチップの中身。標準の日付・DD%・評価額・ATHに加え、ホバー中の日付がマーカー点（大底・高値更新等）と
// 一致する場合はその注釈をこの同じ吹き出しの中に追記する。吹き出しを1つに統合することで、
// マーカー用の別の吹き出しとカーソル追従ツールチップが別々の位置に出て重なる、という問題が構造的に起きなくなる。
function EvalTooltipContent({ active, payload, label, markerByTime, showRsi = false, currency = "USD" }) {
  if (!active || !payload || !payload.length || !label) return null;
  const marker = markerByTime.get(label.getTime());
  return (
    <div style={{ margin: 0, padding: 10, background: C.panel, border: `1px solid ${C.border}`, fontSize: 12, whiteSpace: "nowrap" }}>
      <p style={{ margin: 0, color: C.textMuted }}>{label.toLocaleDateString("ja-JP")}</p>
      <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {payload.map((entry, i) => {
          const name = entry.dataKey === "dd" ? "DD" : entry.dataKey === "ath" ? "ATH" : "評価額";
          const value = entry.dataKey === "dd" ? `${entry.value}%` : money(entry.value, currency);
          return (<li key={i} style={{ display: "block", paddingTop: 4, paddingBottom: 4, color: entry.color }}>{name} : {value}</li>);
        })}
        {showRsi && payload[0]?.payload?.rsi != null && (() => { const v = payload[0].payload.rsi; return (<li style={{ display: "block", paddingTop: 4, paddingBottom: 4, color: C.violet }}>RSI(14) : {v.toFixed(1)}{v >= 70 ? "（買われすぎ）" : v <= 30 ? "（売られすぎ）" : ""}</li>); })()}
      </ul>
      {marker && (
        <div className="mono" style={{ marginTop: 4, paddingTop: 4, borderTop: `1px solid ${C.borderSoft}`, color: marker.color, fontWeight: 700, lineHeight: 1.5 }}>{markerLines(marker.label).map((l, k) => <div key={k}>{l}</div>)}</div>
      )}
    </div>
  );
}

// 局面の底値マーカー用ラベルを組み立てる。「DD開始～大底」「大底～回復」の経過営業日数は全ての底値マーカーに共通で付記し、
// 選択期間内で最も深い局面（大底）の場合のみ、末尾に「（大底）」を追加で付記する。
// あわせてDD-3%→-5%の通過営業日数（DD加速度アラートの「3→5%の速度」と同じ定義）も付記する。
function troughLabel(FULL, athIdx, troughIdx, troughDate, troughPrice, troughDD, recoveryIdx, isWorst, currency = "USD") {
  const base = `${money(troughPrice, currency)}（${fmtYMD(troughDate)}）DD${troughDD.toFixed(1)}%${isWorst ? "（大底）" : ""}`;
  const daysToTrough = troughIdx - athIdx;
  const daysToRecovery = recoveryIdx != null ? recoveryIdx - troughIdx : null;
  let idx3 = -1, idx5 = -1;
  for (let k = athIdx; k <= troughIdx; k++) {
    if (idx3 === -1 && FULL[k].dd <= -3) idx3 = k;
    if (FULL[k].dd <= -5) { idx5 = k; break; }
  }
  const speed35 = idx3 !== -1 && idx5 !== -1 ? `${idx5 - idx3}日間` : "-5%未到達";
  return `${base}　DD開始～大底：${daysToTrough}日間、DD-3%→-5%：${speed35}、大底～回復：${daysToRecovery !== null ? `${daysToRecovery}日間` : "未回復"}`;
}
// 選択期間の要約（DD-3%以上の発生回数・最大DD・評価額の騰落%）。チャートに重ねず、期間選択ボタンの下に常時表示する。
// label・color：複数選択時に先頭へ銘柄名を付ける（単体表示では省略）。compact：複数行を詰めて並べるときに下余白をなくす。
// wrap：スマホ縦画面など横幅が狭いときに折り返して表示する。
function PeriodStatsBar({ periodStats, label = null, color = C.textMuted, compact = false, wrap = false }) {
  return (
    <div className={`mono text-[10px] flex items-center ${wrap ? "flex-wrap gap-x-3 gap-y-0" : "gap-3 whitespace-nowrap"} px-1 ${compact ? "" : "mb-1.5 "}`} style={{ color: C.textMuted, flexShrink: 0 }}>
      {label && <b style={{ color, minWidth: 34 }}>{label}</b>}
      <span>この期間 DD-3%以上：<b style={{ color: C.text }}>{periodStats.ddCount}回</b></span>
      <span>最大DD：<b style={{ color: depthColor(periodStats.maxDD) }}>{periodStats.maxDD.toFixed(1)}%</b></span>
      <span>最高値更新：<b style={{ color: C.teal }}>{periodStats.athUpdateCount}回</b></span>
      <span>騰落：<b style={{ color: periodStats.periodReturn >= 0 ? C.teal : C.rust }}>{periodStats.periodReturn >= 0 ? "+" : ""}{periodStats.periodReturn.toFixed(1)}%</b></span>
    </div>
  );
}
// 複数選択時：選択した銘柄（VOO・QQQ・GOLD）ごとの期間統計を1行ずつ縦に並べる。
function MultiPeriodStatsBar({ keys, views, wrap = false }) {
  return (
    <div className="flex flex-col gap-0.5 mb-1.5" style={{ flexShrink: 0 }}>
      {keys.filter((k) => views[k]).map((k) => (<PeriodStatsBar key={k} periodStats={views[k].periodStats} label={MULTI_SERIES[k].name} color={MULTI_SERIES[k].color} compact wrap={wrap} />))}
    </div>
  );
}
// DD局面（DD開始＝ATH・大底・DD回復）と現在値のマーカー点を組み立てる。単体表示（EvalDDChartBody）と複数選択の比較表示（MultiPriceChartBody）で共通。
// series指定時（複数選択の比較表示）は色を単体表示と同じ種別色（DD開始=緑／大底=オレンジ／DD回復=青）にし、銘柄は形（series.shape：VOO=●／QQQ=▲／GOLD=▼、現在値は系列色の■）で区別する。
// あわせてラベル先頭に銘柄名と種別を付け、ツールチップ内でどちらの銘柄のどのポイントか分かるようにする。
function buildEpisodeMarkers({ chartData, d, periodStats, fontSize, series = null }) {
  const chartFirst = chartData[0].date, chartLast = chartData[chartData.length - 1].date;
  const markerPoints = [];
  const seenIdx = new Set();
  const KIND = {
    ath: { color: C.teal, name: "DD開始" },
    trough: { color: C.rust, name: "大底" },
    recovery: { color: C.blue, name: "DD回復" },
  };
  const tag = (kind, label) => (series ? `${series.name} ${kind ? KIND[kind].name : "現在"}　${label}` : label);
  // DD開始・底値・回復ポイントのラベルは期間を問わず常時表示せず点のみ描画し、ホバー時のツールチップ
  // （マーカー注釈を統合表示）でのみ内容を見せる（全期間で共通の挙動に統一）。
  const addPt = (idx, date, price, kind, label) => {
    if (seenIdx.has(idx) || !(chartFirst <= date && date <= chartLast)) return;
    seenIdx.add(idx);
    const p = nearestChartPoint(chartData, date);
    markerPoints.push({
      date: p.date, price: p.price, color: KIND[kind].color, shape: series?.shape || "circle",
      yAxisId: series?.yAxisId, anchor: "middle", fontSize, label: tag(kind, label), dotOnly: true,
    });
  };
  // 過去の各DD局面（ATH→底値→回復）
  for (const ep of d.episodes) {
    if (ep.isOngoing) continue;
    addPt(ep.athIdx, ep.athDate, ep.athPrice, "ath", `${money(ep.athPrice, d.currency)}（${fmtYMD(ep.athDate)}）`);
    if (ep.troughIdx !== ep.athIdx) {
      const isWorst = periodStats?.worstEpisode?.troughIdx === ep.troughIdx;
      addPt(ep.troughIdx, ep.troughDate, ep.troughPrice, "trough", troughLabel(d.FULL, ep.athIdx, ep.troughIdx, ep.troughDate, ep.troughPrice, ep.troughDD, ep.recoveryIdx, isWorst, d.currency));
    }
    if (ep.recoveryIdx !== ep.troughIdx) addPt(ep.recoveryIdx, ep.recoveryDate, ep.recoveryPrice, "recovery", `${money(ep.recoveryPrice, d.currency)}（${fmtYMD(ep.recoveryDate)}）`);
  }
  // 現在進行中の局面（ATH→底値→現在）
  addPt(d.episode.athIdx, d.athDate, d.currentATH, "ath", `${money(d.currentATH, d.currency)}（${fmtYMD(d.athDate)}）`);
  const troughIsToday = d.trough.i === d.last.i; // 底値がまだ今日（未回復）の場合は現在値マーカーと重なるため統合する
  const troughIsWorst = periodStats?.worstEpisode?.troughIdx === d.trough.i;
  if (!troughIsToday && d.trough.i !== d.episode.athIdx) addPt(d.trough.i, d.trough.date, d.trough.price, "trough", troughLabel(d.FULL, d.episode.athIdx, d.trough.i, d.trough.date, d.trough.price, d.trough.dd, null, troughIsWorst, d.currency));
  const currentLabel = troughIsToday
    ? troughLabel(d.FULL, d.episode.athIdx, d.trough.i, d.trough.date, d.trough.price, d.currentDD, null, troughIsWorst, d.currency)
    : `${money(d.currentPrice, d.currency)}（${fmtYMD(d.last.date)}）`;
  markerPoints.push({
    date: chartLast, price: d.currentPrice, color: series ? series.color : depthColor(d.currentDD), currentFill: series?.color,
    yAxisId: series?.yAxisId, anchor: "end", fontSize, label: tag(troughIsToday ? "trough" : null, currentLabel), dotOnly: true, isCurrent: true,
  });
  return markerPoints;
}
/* ---------------- reusable evaluation/DD composed chart ---------------- */
// showSpyListing：S&P500上場日の縦線を出すか（SP500系列のみ。GOLDのように1993年以前のデータがある別銘柄では出さない）
// compact：スマホ縦画面用。右端の余白と左右の軸幅を詰めて、プロット部分を画面幅いっぱいに広げる（PC・拡大表示は既定値のまま）。
// seriesKey（sp500/qqq/gold）で評価額の線・軸の色を SERIES_COLORS から決める（複数選択時と同じ銘柄別の色）。
function EvalDDChartBody({ chartData, rangeDays, d, hidden, periodStats, withBrush = false, showSpyListing = true, fontSize = 10, compact = false, width, height, seriesKey = "sp500" }) {
  const priceColor = SERIES_COLORS[seriesKey] ?? SERIES_COLORS.sp500;
  const priceFillId = `priceFill-${seriesKey}`;
  // 現在カーソル追従ツールチップが指している日付。ChartMarkersの常時表示ラベルをこの日付と重ならないよう
  // 一時的に隠す判定と、EvalTooltipContentでマーカー注釈を同じ吹き出しに統合するための照合の両方に使う。
  const [activeDate, setActiveDate] = useState(null);
  const markerFontSize = Math.max(8, fontSize - 1);
  const maxDrawdownInView = Math.min(0, ...chartData.map((p) => p.dd)); // 表示期間内の最大DD%（最も深い下落）
  const ddTicks = ddAxisTicksForMaxDrawdown(maxDrawdownInView);
  const episodeMarkers = hidden.price ? [] : buildEpisodeMarkers({ chartData, d, periodStats, fontSize: markerFontSize });
  const markerPoints = hidden.markers ? episodeMarkers.filter((m) => m.isCurrent) : episodeMarkers; // 「DD印」オフ時は現在値の■だけ残す
  const markerByTime = new Map(markerPoints.map((m) => [m.date.getTime(), m]));
  // RSI：凡例の「RSI(14)」で表示したときだけ、評価額/DDチャートの下に別の枠（高さの約28%）で表示する。
  // 2つのチャートは syncId でカーソル位置をそろえ、左右の軸の幅・余白も同じにして日付の位置を合わせる。
  const syncId = useId();
  const showRsi = !hidden.rsi && chartData.some((p) => p.rsi != null);
  const margin = compact ? { top: 10, right: 2, left: 0, bottom: 0 } : { top: 12, right: 44, left: 0, bottom: 0 };
  const leftW = compact ? 40 : 48, rightW = compact ? 38 : 46;
  // スクロールバー（Brush）は一番下に置く：RSI表示時はRSIの枠の下に付け、syncIdで上のチャートも同じ期間に絞り込む
  const mainH = showRsi && height ? Math.round((height - (withBrush ? 30 : 0)) * 0.72) : height;
  // 年の切れ目の縦の補助線。長い期間（年表示）のときは、横軸の目盛も年の切れ目にそろえる（同じ年が2回出ないように）
  const yearLines = yearStartDates(chartData, rangeDays);
  const yearMode = rangeDays > 2200 && yearLines.length > 0;
  const yearTicks = yearMode ? { tick: false } : {};
  const main = (
    <ComposedChart
      syncId={showRsi ? syncId : undefined}
      width={width} height={mainH} data={chartData} margin={margin}
      onMouseMove={(state) => setActiveDate(state && state.isTooltipActive && state.activeLabel ? state.activeLabel : null)}
      onMouseLeave={() => setActiveDate(null)}
    >
      <defs>
        <linearGradient id="ddFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.rust} stopOpacity={0} /><stop offset="100%" stopColor={C.rust} stopOpacity={0.32} /></linearGradient>
        <linearGradient id={priceFillId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={priceColor} stopOpacity={0.22} /><stop offset="100%" stopColor={priceColor} stopOpacity={0} /></linearGradient>
      </defs>
      <CartesianGrid stroke={C.borderSoft} vertical={false} />
      <XAxis dataKey="date" tickFormatter={(dt) => fmtAxisDate(dt, rangeDays)} tick={{ fill: C.textDim, fontSize }} axisLine={{ stroke: C.border }} tickLine={false} minTickGap={40} {...yearTicks} />
      <YAxis yAxisId="price" domain={["auto", "auto"]} tick={{ fill: priceColor, fontSize }} axisLine={false} tickLine={false} width={compact ? 40 : 48} label={{ value: "評価額", angle: -90, position: "insideLeft", fill: priceColor, fontSize }} />
      <YAxis yAxisId="dd" orientation="right" domain={[ddTicks[ddTicks.length - 1], 0]} ticks={ddTicks} interval={0} tick={{ fill: C.rust, fontSize }} axisLine={false} tickLine={false} width={compact ? 38 : 46} label={{ value: "DD%", angle: 90, position: "insideRight", fill: C.rust, fontSize }} />
      <Tooltip offset={TOOLTIP_OFFSET} position={tooltipBottomPos(mainH, margin.bottom, withBrush && !showRsi ? 26 : 0)} content={(props) => <AnchorBottom on={!!mainH}><EvalTooltipContent {...props} markerByTime={markerByTime} showRsi={showRsi} currency={d?.currency} /></AnchorBottom>} />
      {MILESTONES.filter((t) => t !== -3).map((t) => (<ReferenceLine key={t} yAxisId="dd" y={t} stroke={C.borderSoft} strokeDasharray="2 3" label={{ value: `${t}%`, position: "insideBottomRight", fill: C.textDim, fontSize: Math.max(8, fontSize - 2) }} />))}
      {/* DD-3%の目安ライン。値はDD%軸の目盛（常に-3を含む）で示すため、チャート内のラベルは付けない */}
      <ReferenceLine yAxisId="dd" y={-3} stroke={C.rust} strokeDasharray="4 3" strokeWidth={1.3} />
      {yearLines.length > 0 && <Customized component={<YearGridLines dates={yearLines} labels={yearMode ? [chartData[0].date, chartData[chartData.length - 1].date] : null} fontSize={fontSize} />} />}
      {showSpyListing && chartData[0].date < SPY_LISTING_DATE && chartData[chartData.length - 1].date > SPY_LISTING_DATE && (<ReferenceLine yAxisId="price" x={SPY_LISTING_DATE} stroke={C.violet} strokeDasharray="3 3" label={{ value: "SPY上場（1993）", fill: C.violet, fontSize: Math.max(9, fontSize - 1), position: "top" }} />)}
      <Area yAxisId="dd" type="linear" dataKey="dd" stroke={C.rust} fill="url(#ddFill)" strokeWidth={1.3} dot={false} isAnimationActive={false} fillOpacity={hidden.dd ? 0 : 1} strokeOpacity={hidden.dd ? 0 : 1} />
      <Area yAxisId="price" type="linear" dataKey="price" stroke={priceColor} fill={`url(#${priceFillId})`} strokeWidth={1.8} dot={false} isAnimationActive={false} fillOpacity={hidden.price ? 0 : 1} strokeOpacity={hidden.price ? 0 : 1} />
      <Line yAxisId="price" type="linear" dataKey="ath" stroke={C.textDim} strokeDasharray="3 4" strokeWidth={1} dot={false} isAnimationActive={false} strokeOpacity={hidden.price || hidden.markers ? 0 : 1} />
      {markerPoints.length > 0 && <Customized component={<ChartMarkers points={markerPoints} activeDate={activeDate} />} />}
      {withBrush && !showRsi && <Brush dataKey="date" height={26} stroke={priceColor} fill={C.panel2} tickFormatter={(dt) => fmtAxisDate(new Date(dt), rangeDays)} travellerWidth={8} />}
    </ComposedChart>
  );
  if (!showRsi) return main;
  const rsiH = Math.max(60, (height || 0) - mainH);
  const small = Math.max(8, fontSize - 1);
  return (
    <div style={{ width, height }}>
      {main}
      <ComposedChart syncId={syncId} width={width} height={rsiH} data={chartData} margin={{ ...margin, top: 4, bottom: 0 }}>
        <CartesianGrid stroke={C.borderSoft} vertical={false} />
        <XAxis dataKey="date" hide />
        <YAxis yAxisId="rsi" domain={[0, 100]} ticks={[30, 70]} interval={0} tick={{ fill: C.violet, fontSize: small }} axisLine={false} tickLine={false} width={leftW} label={{ value: "RSI", angle: -90, position: "insideLeft", fill: C.violet, fontSize }} />
        <YAxis yAxisId="rsiR" orientation="right" domain={[0, 100]} tick={false} axisLine={false} tickLine={false} width={rightW} />
        <Tooltip content={() => null} cursor={{ stroke: C.textDim, strokeDasharray: "3 3" }} />
        {/* 70以上＝買われすぎ・30以下＝売られすぎの帯と線 */}
        <ReferenceArea yAxisId="rsi" y1={70} y2={100} fill={C.rust} fillOpacity={0.07} />
        {yearLines.length > 0 && <Customized component={<YearGridLines dates={yearLines} />} />}
        <ReferenceArea yAxisId="rsi" y1={0} y2={30} fill={C.teal} fillOpacity={0.07} />
        <ReferenceLine yAxisId="rsi" y={70} stroke={C.rust} strokeDasharray="4 3" strokeWidth={1.2} label={{ value: "70 買われすぎ", position: "insideBottomRight", fill: C.rust, fontSize: small }} />
        <ReferenceLine yAxisId="rsi" y={30} stroke={C.teal} strokeDasharray="4 3" strokeWidth={1.2} label={{ value: "30 売られすぎ", position: "insideTopRight", fill: C.teal, fontSize: small }} />
        <Line yAxisId="rsi" type="linear" dataKey="rsi" stroke={C.violet} strokeWidth={1.3} dot={false} isAnimationActive={false} connectNulls />
        {withBrush && <Brush dataKey="date" height={26} stroke={priceColor} fill={C.panel2} tickFormatter={(dt) => fmtAxisDate(new Date(dt), rangeDays)} travellerWidth={8} />}
      </ComposedChart>
    </div>
  );
}
// 評価額/DDチャートのタイトル文言（選択中のchartSourceに応じて切り替える）。
// 対象（VOO/QQQ/GOLD）はヘッダーの切替ボタンで分かるため、タイトルは共通の「評価額/DD」とする。
function chartSourceTitle(chartSource) {
  if (chartSource === "multi") return "評価額比較";
  return "評価額/DD";
}
// 評価額/DDチャートの対象（VOO＝SP500本系列・QQQ・GOLD）の並び順。複数選択時もこの順に並べる（1つ目が左軸）。
const CHART_SOURCE_ORDER = ["sp500", "qqq", "gold", "nkx"];
// 選択中の対象一覧から表示モードを決める：1つならその対象のキー（評価額/DD%チャート）、2つ以上なら"multi"（評価額のみの比較チャート）。
function chartSourceMode(chartSources) { return chartSources.length === 1 ? chartSources[0] : "multi"; }
// ボタンのクリックで対象を追加/解除する（最低1つは選択された状態を保つ）。
function toggleChartSourceList(prev, key) {
  if (prev.includes(key)) return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
  return CHART_SOURCE_ORDER.filter((k) => k === key || prev.includes(k));
}
// 評価額/DDチャートの「DD印」ボタン：DD開始（緑●）・大底（赤●）・DD回復（青●）の点と、DD開始〜DD回復の谷をつなぐATH点線の表示/非表示を切り替える。
// 状態はチャートの凡例と同じhidden（キー"markers"）で持つ。点灯＝表示中。
function DDMarkerToggle({ hidden, toggle, size = "sm" }) {
  const on = !hidden.markers;
  return (
    <button onClick={(e) => { e.stopPropagation(); toggle("markers"); }} title={on ? "DD開始・大底・DD回復の点とATH点線を隠す" : "DD開始・大底・DD回復の点とATH点線を表示する"} className="rounded flex items-center gap-1"
      style={{ fontSize: size === "sm" ? 10 : 11, padding: size === "sm" ? "1.5px 6px" : "2px 8px", color: on ? C.text : C.textDim, background: "transparent", border: `1px solid ${on ? C.borderSoft : "transparent"}`, cursor: "pointer", textDecoration: on ? "none" : "line-through" }}>
      <span style={{ display: "inline-flex", gap: 2 }}>{[C.teal, C.rust, C.blue].map((c) => (<span key={c} style={{ width: 6, height: 6, borderRadius: "50%", background: c, opacity: on ? 1 : 0.35 }} />))}</span>DD印
    </button>
  );
}
// 評価額/DDチャートの期間選択（ドロップダウン）。
// 左に「開始年」（最新まで＝従来どおり最新から遡る／◯年〜＝その年の1月から）、右に期間。値は「期間」または「期間@開始年」
const PERIOD_START_YEARS = Array.from({ length: new Date().getFullYear() - 1949 }, (_, i) => new Date().getFullYear() - i);
function PeriodSelect({ value, onChange, size = "sm" }) {
  const [base, ys] = String(value || "1Y").split("@");
  const set = (b, y) => onChange(y ? `${b}@${y}` : b);
  const st = { fontSize: size === "sm" ? 10 : 11, padding: size === "sm" ? "1px 4px" : "2px 6px", background: C.panel2, border: `1px solid ${ys ? C.teal : C.borderSoft}`, color: C.text, cursor: "pointer" };
  return (
    <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <select value={ys || ""} onChange={(e) => set(base, e.target.value)} title="開始年：指定すると、その年の1月から右の期間を表示します（例：2018年〜と3y＝2018〜2020年）" className="mono rounded" style={st}>
        <option value="">最新まで</option>
        {PERIOD_START_YEARS.map((y) => (<option key={y} value={y}>{y}年〜</option>))}
      </select>
      <select value={base} onChange={(e) => set(e.target.value, ys)} title={ys ? `${ys}年から表示する期間` : "表示期間"} className="mono rounded" style={{ ...st, border: `1px solid ${C.borderSoft}` }}>
        {PERIODS.map((p) => (<option key={p.key} value={p.key}>{ys && p.key === "YTD" ? "1年" : p.label}</option>))}
      </select>
    </span>
  );
}
// VOO（SP500本系列）・QQQ・GOLDのどれを表示するかを選ぶボタン（複数選択可）。1つなら評価額/DD%チャート、
// 2つ以上なら評価額のみの比較チャートになる。valueは選択中のキーの配列、onToggleはクリックしたキーを受け取る。
// qqqAvailable/goldAvailableがfalseの間（未取り込み時）は該当ボタンを無効化する。
function ChartSourceToggle({ value, onToggle, qqqAvailable, goldAvailable = false, nkxAvailable = false, size = "sm" }) {
  const options = [{ key: "sp500", label: "VOO" }, { key: "qqq", label: "QQQ" }, { key: "gold", label: "GOLD" }, { key: "nkx", label: "日経" }];
  const pad = size === "sm" ? "1.5px 6px" : "2px 8px";
  const fontSize = size === "sm" ? 10 : 11;
  return (
    <div className="flex gap-0.5">
      {options.map((o) => {
        const disabled = o.key === "gold" ? !goldAvailable : o.key === "nkx" ? !nkxAvailable : o.key === "qqq" && !qqqAvailable;
        const active = value.includes(o.key);
        return (
          <button key={o.key} disabled={disabled} onClick={(e) => { e.stopPropagation(); onToggle(o.key); }} title={disabled ? `${o.label}のトラックレコードが未取り込みです` : undefined}
            className="rounded" style={{ fontSize, padding: pad, color: active ? C.bg : C.textMuted, background: active ? MULTI_SERIES[o.key].color : "transparent", fontWeight: active ? 700 : 400, border: "none", opacity: disabled ? 0.35 : 1, cursor: disabled ? "default" : "pointer" }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
// VOO・QQQ・GOLDのうち複数を選択したときの、評価額のみ（DD%なし）の比較チャート。
// 価格水準が大きく異なる（VOOは$数百、GOLDは$数千）ため銘柄ごとに軸を分け、1つ目を左軸・残りを右軸（外側へ順に）に置いて独立にautoスケールする。
// 単体表示と同じDD開始・大底・DD回復マーカーを銘柄ごとの形（●VOO／▲QQQ／▼GOLD）で重ねて描画し、
// ツールチップには各銘柄の評価額・DD%・ATHと、ホバー日付に該当するマーカー注釈（銘柄名付き）をまとめて表示する。
// 銘柄ごとの線の色（単独表示の評価額チャート・複数選択の比較チャート・切替ボタンの共通の正本）。
const SERIES_COLORS = { sp500: C.teal, qqq: C.violet, gold: C.gold, nkx: C.nikkei };
const MULTI_SERIES = {
  sp500: { name: "VOO", title: "VOO", color: SERIES_COLORS.sp500, shape: "circle", yAxisId: "sp500", hiddenKey: "sp500Line", priceKey: "sp500Price", ddKey: "sp500DD", athKey: "sp500Ath" },
  qqq: { name: "QQQ", title: "QQQ", color: SERIES_COLORS.qqq, shape: "up", yAxisId: "qqq", hiddenKey: "qqqLine", priceKey: "qqqPrice", ddKey: "qqqDD", athKey: "qqqAth" },
  gold: { name: "GOLD", title: "GOLD", color: SERIES_COLORS.gold, shape: "down", yAxisId: "gold", hiddenKey: "goldLine", priceKey: "goldPrice", ddKey: "goldDD", athKey: "goldAth" },
  nkx: { name: "日経", title: "日経平均", color: SERIES_COLORS.nkx, shape: "diamond", yAxisId: "nkx", hiddenKey: "nkxLine", priceKey: "nkxPrice", ddKey: "nkxDD", athKey: "nkxAth", currency: "JPY" },
};
// 選択した銘柄の期間データを日付キーでマージする（{ date, sp500Price, sp500DD, sp500Ath, qqqPrice, … }。無い日はそのフィールドがundefined）。
function mergeMultiChartData(keys, views) {
  const map = new Map();
  for (const k of keys) {
    const sr = MULTI_SERIES[k];
    for (const pt of views[k]?.chartData ?? []) {
      const t = pt.date.getTime();
      if (!map.has(t)) map.set(t, { date: pt.date });
      Object.assign(map.get(t), { [sr.priceKey]: pt.price, [sr.ddKey]: pt.dd, [sr.athKey]: pt.ath });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.date - b.date);
}
function MultiTooltipContent({ active, payload, label, markersByTime, hidden, keys }) {
  if (!active || !payload || !payload.length || !label) return null;
  const row = payload[0].payload;
  const markers = markersByTime.get(label.getTime()) || [];
  return (
    <div style={{ margin: 0, padding: 10, background: C.panel, border: `1px solid ${C.border}`, fontSize: 12, whiteSpace: "nowrap" }}>
      <p style={{ margin: 0, color: C.textMuted }}>{label.toLocaleDateString("ja-JP")}</p>
      {keys.map((k) => MULTI_SERIES[k]).filter((sr) => !hidden[sr.hiddenKey] && row[sr.priceKey] != null).map((sr) => (
        <div key={sr.name} style={{ paddingTop: 4, color: sr.color }}>
          <b>{sr.title}</b>　評価額 : {money(Number(row[sr.priceKey]), sr.currency)}　<span style={{ color: C.rust }}>DD : {row[sr.ddKey]}%</span>　<span style={{ color: C.textDim }}>ATH : {money(Number(row[sr.athKey]), sr.currency)}</span>
        </div>
      ))}
      {markers.map((m, i) => (
        <div key={i} className="mono" style={{ marginTop: 4, paddingTop: 4, borderTop: `1px solid ${C.borderSoft}`, color: m.color, fontWeight: 700, lineHeight: 1.5 }}>{markerLines(m.label).map((l, k) => <div key={k}>{l}</div>)}</div>
      ))}
    </div>
  );
}
// keys：選択中の銘柄（CHART_SOURCE_ORDER順）、views：銘柄ごとの { d, chartData, periodStats }
function MultiPriceChartBody({ keys, views, hidden, fontSize = 10, compact = false, width, height }) {
  const active = keys.filter((k) => views[k]);
  const data = mergeMultiChartData(active, views);
  const rangeDays = data.length ? Math.round((data[data.length - 1].date - data[0].date) / 86400000) : 0;
  const yearLines = yearStartDates(data, rangeDays);
  const yearMode = rangeDays > 2200 && yearLines.length > 0;
  const yearTicks = yearMode ? { tick: false } : {};
  const markerFontSize = Math.max(8, fontSize - 1);
  const markerPoints = [];
  for (const k of active) {
    const sr = MULTI_SERIES[k], v = views[k];
    if (!hidden[sr.hiddenKey] && v.chartData?.length) markerPoints.push(...buildEpisodeMarkers({ chartData: v.chartData, d: v.d, periodStats: v.periodStats, fontSize: markerFontSize, series: sr }).filter((m) => !hidden.markers || m.isCurrent));
  }
  // 同じ日付に複数銘柄のマーカーが来る場合があるため、日付ごとに配列で保持してツールチップに全件（銘柄名付き）を並べる。
  const markersByTime = new Map();
  for (const m of markerPoints) { const t = m.date.getTime(); if (!markersByTime.has(t)) markersByTime.set(t, []); markersByTime.get(t).push(m); }
  return (
    <ComposedChart width={width} height={height} data={data} margin={compact ? { top: 10, right: 2, left: 0, bottom: 0 } : { top: 12, right: 8, left: 0, bottom: 0 }}>
      <CartesianGrid stroke={C.borderSoft} vertical={false} />
      <XAxis dataKey="date" tickFormatter={(dt) => fmtAxisDate(dt, rangeDays)} tick={{ fill: C.textDim, fontSize }} axisLine={{ stroke: C.border }} tickLine={false} minTickGap={40} {...yearTicks} />
      {active.map((k, i) => {
        const sr = MULTI_SERIES[k];
        return <YAxis key={k} yAxisId={sr.yAxisId} orientation={i === 0 ? "left" : "right"} domain={["auto", "auto"]} tick={{ fill: sr.color, fontSize }} axisLine={false} tickLine={false} width={compact ? 44 : 52} label={{ value: sr.name, angle: i === 0 ? -90 : 90, position: i === 0 ? "insideLeft" : "insideRight", fill: sr.color, fontSize }} />;
      })}
      <Tooltip offset={TOOLTIP_OFFSET} position={tooltipBottomPos(height, 0)} content={(props) => <AnchorBottom on={!!height}><MultiTooltipContent {...props} markersByTime={markersByTime} hidden={hidden} keys={active} /></AnchorBottom>} />
      {yearLines.length > 0 && <Customized component={<YearGridLines dates={yearLines} labels={yearMode ? [data[0].date, data[data.length - 1].date] : null} fontSize={fontSize} />} />}
      {active.map((k) => { const sr = MULTI_SERIES[k]; return <Line key={k} yAxisId={sr.yAxisId} type="linear" dataKey={sr.priceKey} stroke={sr.color} strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls hide={!!hidden[sr.hiddenKey]} name={sr.name} />; })}
      {/* 単体表示と同様のATH補助線（DD開始～回復の間は水平になり、ドローダウン区間が分かる）。各銘柄の系列色の点線で描く */}
      {active.map((k) => { const sr = MULTI_SERIES[k]; return <Line key={`${k}-ath`} yAxisId={sr.yAxisId} type="linear" dataKey={sr.athKey} stroke={sr.color} strokeDasharray="3 4" strokeWidth={1} strokeOpacity={0.7} dot={false} activeDot={false} isAnimationActive={false} connectNulls hide={!!hidden[sr.hiddenKey] || !!hidden.markers} name={`${sr.name} ATH`} />; })}
      {markerPoints.length > 0 && <Customized component={<ChartMarkers points={markerPoints} />} />}
    </ComposedChart>
  );
}
const MULTI_CHART_NOTE = "1つ目に選んだ銘柄を左軸、それ以外を右軸で表示しています（評価額のみ・DD%は表示しません）。マーカーは色が種別（緑=DD開始・オレンジ=大底・青=DD回復）、形が銘柄（●VOO・▲QQQ・▼GOLD、■は現在値）で、カーソルを合わせると銘柄名付きで詳細を表示します。凡例クリックで系列の表示/非表示を切り替えられます。";
function multiLegendItems(keys, views) { return keys.filter((k) => views[k]).map((k) => ({ key: MULTI_SERIES[k].hiddenKey, label: MULTI_SERIES[k].name, color: MULTI_SERIES[k].color })); }
// 年比較（lib/yearCompare.ts）：比較年（プリセットで選択）の1〜12月の値動きを薄い白線で重ね、今年（途中経過）を強調表示する。
// 評価額＝年初（前年最終値）=100の指数、DD＝年初来高値からの下落率。線（または下の年ボタン）にホバー／タップするとその年を強調して表示する。
// VOO/QQQの切替に対応（qqqFULLが無い/空の場合はVOO固定）。切替時は比較年セット・一覧表・チェック状態も丸ごとその銘柄基準に切り替わる。
const YEAR_MONTH_TICKS = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335]; // 各月1日の通算日（平年）
const doyLabel = (doy) => { const d = new Date(Date.UTC(2025, 0, doy)); return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`; };
// showTable：拡大表示ページだけ、チャートの下に年ごとのパフォーマンス一覧表（騰落率・MDD・ATH更新・DD-3%・イベント）を出す。
// 一覧表の「年」をクリックすると、その年の線を太線で強調する（もう一度クリックで解除。年ボタンのクリック固定と同じ状態）。
// state/setState：通常表示と拡大表示で同じ選択状態（評価額/DD・プリセット・入力年・チェックで非表示にした年）を共有するため、
// 親（ダッシュボード本体）が持つ状態を渡す。渡されない場合はこのパネル内だけの状態で動く。
const YEAR_COMPARE_INITIAL = { metric: "index", preset: "recent10", inputYear: "", hidden: { key: "", years: [] }, source: "voo" };
// onChartTap：指定時（スマホ縦画面のチャートタブ）はチャート本体のタップで拡大表示を開く。年の強調固定は下の年ボタンで行う。
function YearComparePanel({ FULL, qqqFULL = [], nkxFULL = [], fontSize = 10, showTable = false, state: sharedState = null, setState: setSharedState = null, onChartTap = null }) {
  const [localState, setLocalState] = useState(YEAR_COMPARE_INITIAL);
  const state = sharedState ?? localState;
  const setState = setSharedState ?? setLocalState;
  const { metric, preset, inputYear, source = "voo" } = state;
  const setMetric = (v) => setState((st) => ({ ...st, metric: v }));
  const setPreset = (v) => setState((st) => ({ ...st, preset: v }));
  const setInputYear = (v) => setState((st) => ({ ...st, inputYear: v }));
  const hasQqq = Array.isArray(qqqFULL) && qqqFULL.length > 0;
  const hasNkx = Array.isArray(nkxFULL) && nkxFULL.length > 0;
  const activeSource = source === "qqq" && hasQqq ? "qqq" : source === "nkx" && hasNkx ? "nkx" : "voo"; // 未取込ならVOOに自動フォールバック
  const setSource = (v) => setState((st) => ({ ...st, source: v }));
  const activeFULL = activeSource === "qqq" ? qqqFULL : activeSource === "nkx" ? nkxFULL : FULL;
  const [hoverYearRaw, setHoverYear] = useState(null); // マウスが乗っている年（一時的）
  const [pinnedYear, setPinnedYear] = useState(null); // クリック／タップで固定した年（もう一度押すと解除）
  const hoverYear = hoverYearRaw ?? pinnedYear;
  const togglePin = (y) => setPinnedYear((v) => (v === y ? null : y));
  // 一覧表のチェックボックスで非表示にした年（既定は全年表示）。比較年セット（yearsKey）と組で保持し、セットが変わったら全表示に戻る
  // （拡大表示を開いたときなど、同じセットのままなら選択状態をそのまま引き継ぐ）。
  const series = useMemo(() => buildYearSeries(activeFULL.map((pt) => ({ date: pt.date, price: pt.price }))), [activeFULL]);
  const currentYear = useMemo(() => Math.max(...series.keys()), [series]);
  const allYears = useMemo(() => completeYears(series, currentYear), [series, currentYear]);
  const presetDef = YEAR_PRESETS.find((x) => x.key === preset);
  const yearNum = inputYear === "" ? null : Number(inputYear);
  const { years, note } = useMemo(() => selectCompareYears(preset, { series, currentYear, metric, inputYear: yearNum }), [preset, series, currentYear, metric, yearNum]);
  // 通算日（1〜366）ごとの行に、各年の値（y{年}）を入れる。営業日以外は空欄で、線はconnectNullsでつなぐ。
  const data = useMemo(() => {
    const rows = new Map();
    for (const y of [...years, currentYear]) for (const pt of series.get(y) ?? []) {
      if (!rows.has(pt.doy)) rows.set(pt.doy, { doy: pt.doy });
      rows.get(pt.doy)[`y${y}`] = Number(pt[metric].toFixed(2));
    }
    return [...rows.values()].sort((a, b) => a.doy - b.doy);
  }, [years, currentYear, series, metric]);
  const unit = metric === "index" ? "" : "%";
  const tableYears = useMemo(() => [currentYear, ...[...years].sort((a, b) => b - a)], [years, currentYear]);
  // 一覧表の並び順（表示順だけを変える。チェック・強調・平均・グラフはyear単位で持っているので影響しない）。既定は年の降順
  const [tableSort, setTableSort] = useState({ key: "year", dir: "desc" });
  const clickSort = (key) => setTableSort((cur) => (cur.key === key ? { key, dir: cur.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  const yearsKey = `${years.join(",")}|${currentYear}`;
  const hiddenYears = useMemo(() => new Set(state.hidden?.key === yearsKey ? state.hidden.years : []), [state.hidden, yearsKey]);
  const setHiddenYears = (next) => setState((st) => {
    const cur = new Set(st.hidden?.key === yearsKey ? st.hidden.years : []);
    const value = typeof next === "function" ? next(cur) : next;
    return { ...st, hidden: { key: yearsKey, years: [...value] } };
  });
  const toggleHidden = (y) => setHiddenYears((prev) => { const next = new Set(prev); if (next.has(y)) next.delete(y); else next.add(y); return next; });
  const visibleYears = years.filter((y) => !hiddenYears.has(y));
  const showCurrent = !hiddenYears.has(currentYear);
  // 比較年の線の見え方：表示している年が少ないほどはっきり（1年のみ＝強調表示と同じ）、多いほど薄く（全年表示＝従来の薄い白線）。
  // 中間は表示年数に応じて不透明度・太さを線形に補間する。
  const LINE_FAINT = { opacity: 0.22, width: 0.9 }, LINE_STRONG = { opacity: 0.95, width: 2.6 };
  const lineT = visibleYears.length <= 1 ? 1 : years.length <= 1 ? 1 : (years.length - visibleYears.length) / (years.length - 1);
  const baseLine = { opacity: LINE_FAINT.opacity + (LINE_STRONG.opacity - LINE_FAINT.opacity) * lineT, width: LINE_FAINT.width + (LINE_STRONG.width - LINE_FAINT.width) * lineT };
  // 年初来ATH更新回数の区切り：今年の最新データの月日（例 "10-06"）。過去の各年も1月1日〜この月日で数える
  const cutoffMD = series.get(currentYear)?.at(-1)?.date.slice(5) ?? null;
  const cutoffLabel = cutoffMD ? `${Number(cutoffMD.slice(0, 2))}/${Number(cutoffMD.slice(3))}` : "";
  const yearStats = useMemo(() => (showTable ? computeYearStats(activeFULL, tableYears, cutoffMD) : null), [showTable, activeFULL, tableYears, cutoffMD]);
  const sel = { background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "2px 6px", cursor: "pointer" };
  const curLast = series.get(currentYear)?.at(-1);
  const TooltipBody = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    // カーソル位置の日にその年の取引が無い場合は、その日以前で最も近い営業日の値を出す
    const valueNear = (y) => { let v = null; for (const pt of series.get(y) ?? []) { if (pt.doy > label) break; v = pt[metric]; } return v == null ? null : Number(v.toFixed(2)); };
    const showYears = [hoverYear, currentYear].filter((y, i, a) => y != null && a.indexOf(y) === i && valueNear(y) != null);
    if (!showYears.length) return null;
    return (
      <div className="mono" style={{ background: C.panel, border: `1px solid ${C.border}`, padding: "6px 8px", fontSize: 11 }}>
        <div style={{ color: C.textDim }}>{doyLabel(label)}頃</div>
        {showYears.map((y) => <div key={y} style={{ color: y === currentYear ? C.teal : C.text }}><b>{y}年</b>{y === currentYear ? "（今年）" : ""}：{valueNear(y)}{unit}</div>)}
      </div>
    );
  };
  return (
    <div className={showTable ? "flex flex-col" : "h-full flex flex-col min-h-0"} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2 flex-wrap px-2 pt-1 pb-1 shrink-0 text-[11px]" style={{ color: C.textMuted }}>
        <div className="flex gap-0.5">{[{ k: "index", l: "評価額" }, { k: "dd", l: "DD" }].map((t) => (<button key={t.k} onClick={() => setMetric(t.k)} className="px-2 py-0.5 rounded" style={{ color: metric === t.k ? C.bg : C.textMuted, background: metric === t.k ? C.teal : "transparent", fontWeight: metric === t.k ? 700 : 400, border: `1px solid ${metric === t.k ? C.teal : C.borderSoft}`, cursor: "pointer" }}>{t.l}</button>))}</div>
        <div className="flex gap-0.5">{[{ k: "voo", l: "VOO" }, { k: "qqq", l: "QQQ" }, { k: "nkx", l: "日経" }].map((t) => { const disabled = (t.k === "qqq" && !hasQqq) || (t.k === "nkx" && !hasNkx); return (<button key={t.k} onClick={() => !disabled && setSource(t.k)} disabled={disabled} title={disabled ? `${t.l}のトラックレコードが未取り込みです` : undefined} className="px-2 py-0.5 rounded" style={{ color: activeSource === t.k ? C.bg : disabled ? C.textDim : C.textMuted, background: activeSource === t.k ? C.violet : "transparent", fontWeight: activeSource === t.k ? 700 : 400, border: `1px solid ${activeSource === t.k ? C.violet : C.borderSoft}`, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1 }}>{t.l}</button>); })}</div>
        <select value={preset} onChange={(e) => setPreset(e.target.value)} className="rounded" style={sel}>{YEAR_PRESETS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
        {presetDef?.needsYear && <input type="number" value={inputYear} onChange={(e) => setInputYear(e.target.value)} placeholder={`${allYears[0] ?? ""}〜${allYears.at(-1) ?? ""}`} min={allYears[0]} max={allYears.at(-1)} className="mono rounded" style={{ ...sel, width: 92 }} />}
        <span className="text-[10px]" style={{ color: C.textDim }}>{activeSource === "qqq" ? "QQQ基準" : activeSource === "nkx" ? "日経平均基準" : "VOO基準"}・{metric === "index" ? "年初=100の指数" : "年初来高値からの下落率"}・比較{years.length}年{curLast ? `・今年 ${curLast[metric].toFixed(metric === "index" ? 1 : 1)}${unit}（${fmtDateSlash(curLast.date)}）` : ""}</span>
        {note && <span className="text-[10px]" style={{ color: C.amber }}>{note}</span>}
      </div>
      <div className={showTable ? "relative" : `flex-1 min-h-0 relative${onChartTap ? " cursor-zoom-in" : ""}`} style={showTable ? { height: "min(56vh, 520px)" } : undefined} onClick={onChartTap ?? undefined}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }} onMouseLeave={() => setHoverYear(null)}>
            <CartesianGrid stroke={C.borderSoft} vertical={false} />
            <XAxis dataKey="doy" type="number" domain={[1, 366]} ticks={YEAR_MONTH_TICKS} tickFormatter={(v) => `${new Date(Date.UTC(2025, 0, v)).getUTCMonth() + 1}月`} tick={{ fill: C.textDim, fontSize }} axisLine={{ stroke: C.border }} tickLine={false} />
            <YAxis domain={metric === "index" ? ["auto", "auto"] : ["auto", 0]} tick={{ fill: C.textDim, fontSize }} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => `${Math.round(v)}${unit}`} />
            <ReferenceLine y={metric === "index" ? 100 : 0} stroke={C.border} />
            <Tooltip content={<TooltipBody />} />
            {visibleYears.map((y) => (
              <Line key={y} type="linear" dataKey={`y${y}`} stroke={C.white} strokeOpacity={hoverYear === y ? LINE_STRONG.opacity : baseLine.opacity} strokeWidth={hoverYear === y ? LINE_STRONG.width : baseLine.width} dot={false} activeDot={false} isAnimationActive={false} connectNulls name={`${y}年`} />
            ))}
            {showCurrent && <Line type="linear" dataKey={`y${currentYear}`} stroke={C.teal} strokeWidth={hoverYear === currentYear ? 3.8 : 2.6} dot={false} isAnimationActive={false} connectNulls name={`${currentYear}年（今年）`} />}
            {/* ホバー判定用の透明な太線（細い線の上にマウスを乗せやすくする）。タップでも選択できる */}
            {!onChartTap && [...visibleYears, ...(showCurrent ? [currentYear] : [])].map((y) => (
              <Line key={`hit-${y}`} type="linear" dataKey={`y${y}`} stroke="#000" strokeOpacity={0} strokeWidth={10} dot={false} activeDot={false} isAnimationActive={false} connectNulls legendType="none"
                onMouseEnter={() => setHoverYear(y)} onMouseLeave={() => setHoverYear(null)} onClick={() => togglePin(y)} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center gap-1 flex-wrap px-2 pt-1 shrink-0 text-[10px] mono" style={{ color: C.textDim }}>
        {/* 触れている（または固定した）年のラベル：グラフの線やツールチップと重ならないよう、チャートの外の左下に出す（幅を確保して年ボタンの位置がずれないようにする） */}
        <span data-testid="year-hover-label" className="font-bold text-sm" style={{ minWidth: 58, color: hoverYear === currentYear ? C.teal : C.text }}>{hoverYear != null ? `${hoverYear}年` : ""}</span>
        <span className="mr-1">年：</span>
        {visibleYears.map((y) => (<button key={y} onMouseEnter={() => setHoverYear(y)} onMouseLeave={() => setHoverYear(null)} onClick={() => togglePin(y)} title={pinnedYear === y ? "クリックで固定を解除" : "クリックで強調を固定"} className="px-1 rounded" style={{ color: hoverYear === y ? C.bg : C.textMuted, background: hoverYear === y ? C.white : "transparent", border: `1px solid ${pinnedYear === y ? C.white : C.borderSoft}`, cursor: "pointer" }}>{y}</button>))}
        <span className="ml-1" style={{ color: C.teal }}>━ {currentYear}年（今年）</span>
      </div>
      {showTable && yearStats && (() => {
        const checkedPast = years.filter((y) => !hiddenYears.has(y) && yearStats.get(y));
        const checkedCount = tableYears.filter((y) => !hiddenYears.has(y)).length; // 当年を含むチェック数（ヘッダーの親チェックボックス用）
        const avg = averageYearStats(checkedPast.map((y) => yearStats.get(y)));
        const sub = "text-right font-normal py-0.5 px-1";
        const cnt = (v) => (v == null ? "—" : `${v}回`);
        const pct = (v, signed = false) => (v == null || !Number.isFinite(v) ? "—" : `${signed && v >= 0 ? "+" : ""}${v.toFixed(1)}%`);
        const dim = (v) => (v ? C.text : C.textDim);
        const sortedYears = sortYearsBy(tableYears, yearStats, tableSort.key, tableSort.dir);
        // 並び替えできる見出し：クリックで降順→昇順をトグル。並び替え中の列は▼（降順）／▲（昇順）、それ以外は薄い↕
        const sortHead = (key, label, title) => {
          const on = tableSort.key === key;
          return (
            <button type="button" onClick={() => clickSort(key)} title={`${title ? `${title}
` : ""}クリックで並び替え（${on && tableSort.dir === "desc" ? "昇順" : "降順"}にする）`} aria-sort={on ? (tableSort.dir === "asc" ? "ascending" : "descending") : "none"}
              className="inline-flex items-center gap-0.5 whitespace-nowrap" style={{ background: "transparent", border: "none", padding: "2px 0", cursor: "pointer", color: on ? C.text : "inherit", fontWeight: on ? 700 : 400, font: "inherit" }}>
              {label}<span className="text-[8px]" style={{ color: on ? C.amber : C.textDim, opacity: on ? 1 : 0.5 }}>{on ? (tableSort.dir === "desc" ? "▼" : "▲") : "↕"}</span>
            </button>
          );
        };
        return (
        <div className="mt-3 px-2">
          <div className="flex items-center gap-2 mb-1 text-[11px]" style={{ color: C.textMuted }}>
            <span>パフォーマンス一覧</span>
            <span className="text-[10px]" style={{ color: C.textDim }}>チェックでグラフに表示／年をクリックで太線強調</span>
          </div>
          {/* 列幅を固定し、各行を1行に収める（イベント欄は長い場合「…」で省略し、ホバーで全文を表示） */}
          <table className="mono text-[10.5px] w-full" style={{ borderCollapse: "collapse", tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: 92 }} /><col style={{ width: 56 }} />
              <col style={{ width: 48 }} /><col style={{ width: 54 }} /><col style={{ width: 56 }} />
              <col style={{ width: 72 }} /><col style={{ width: 54 }} /><col style={{ width: 56 }} />
              <col />
            </colgroup>
            <thead>
              <tr className="whitespace-nowrap" style={{ color: C.textDim }}>
                <th rowSpan={2} className="text-left font-normal py-1" style={{ borderBottom: `1px solid ${C.borderSoft}` }}>
                  <input type="checkbox" ref={(el) => { if (el) el.indeterminate = checkedCount > 0 && checkedCount < tableYears.length; }} checked={checkedCount === tableYears.length} onChange={() => setHiddenYears(checkedCount === tableYears.length ? new Set(tableYears) : new Set())} title="全チェック／全解除" style={{ verticalAlign: "middle", marginRight: 4, accentColor: C.textMuted, cursor: "pointer" }} />{sortHead("year", "年")}
                </th>
                <th rowSpan={2} className="text-right font-normal py-1 px-1" style={{ borderBottom: `1px solid ${C.borderSoft}` }}>{sortHead("returnPct", "騰落率")}</th>
                <th colSpan={3} className="font-normal py-0.5" style={{ color: C.textMuted, borderBottom: `1px solid ${C.borderSoft}`, borderLeft: `1px solid ${C.borderSoft}` }} title="その年単独：年初来高値（年内の最高値）を基準にした値（年ごとにリセット）">年度</th>
                <th colSpan={3} className="font-normal py-0.5" style={{ color: C.textMuted, borderBottom: `1px solid ${C.borderSoft}`, borderLeft: `1px solid ${C.borderSoft}` }} title="全期間を通した史上最高値を基準にした値">通期</th>
                <th rowSpan={2} className="text-left font-normal py-1 pl-2" style={{ borderBottom: `1px solid ${C.borderSoft}`, borderLeft: `1px solid ${C.borderSoft}` }}>イベント</th>
              </tr>
              <tr className="whitespace-nowrap" style={{ color: C.textDim, borderBottom: `1px solid ${C.borderSoft}` }}>
                <th className={sub} style={{ borderLeft: `1px solid ${C.borderSoft}` }} >{sortHead("athCountYear", "ATH", "年初来高値を更新した日数")}</th>
                <th className={sub}>{sortHead("mddYear", "MDD", "年初来高値からの最大下落率")}</th>
                <th className={sub}>{sortHead("dd3CountYtd", "DD-3%", "年初来高値から-3%以下に入った回数（年内の高値を更新するまでは1回）")}</th>
                <th className={sub} style={{ borderLeft: `1px solid ${C.borderSoft}` }} >{sortHead("athCount", <>ATH<span className="text-[9px] font-normal">（{cutoffLabel}）</span></>, `史上最高値を更新した日数（括弧内は1月1日〜${cutoffLabel}の年初来）。並び替えは通期の回数で行う`)}</th>
                <th className={sub}>{sortHead("mdd", "MDD", "史上最高値からの最大下落率")}</th>
                <th className={sub}>{sortHead("dd3Count", "DD-3%", "史上最高値から-3%以下に入った回数（史上最高値を更新するまでは1回、前年から続く局面は数えない）")}</th>
              </tr>
            </thead>
            <tbody>
              {sortedYears.map((y) => {
                const st = yearStats.get(y);
                if (!st) return null;
                const isCur = y === currentYear;
                const visible = !hiddenYears.has(y);
                const ev = yearEventText(y, currentYear, true); // 党名は「民」「共」に省略して1行に収める
                const rec = recoveryInfo(y, st.athCount, st.dd3Count);
                const recovery = rec?.text ?? null;
                // 回復期コメントと同じ暴落を指すイベント（例：サブプライム・世界金融危機（2年目））は重複になるので省く
                const evParts = [...ev.market.filter((m) => !rec || !m.startsWith(rec.crashLabel)), ev.president].filter(Boolean);
                const fullText = [recovery, ...evParts].filter(Boolean).join(" ／ ");
                const active = pinnedYear === y;
                const lastMd = `${Number(st.lastDate.slice(5, 7))}/${Number(st.lastDate.slice(8, 10))}`;
                // グラフに表示中（チェック済み）の行をハイライト。年クリックで太線強調中の行はさらに濃くする
                const bg = active ? (isCur ? "rgba(69,196,176,0.22)" : "rgba(255,255,255,0.13)") : visible ? (isCur ? "rgba(69,196,176,0.08)" : "rgba(255,255,255,0.045)") : "transparent";
                return (
                  <tr key={y} className="whitespace-nowrap" style={{ borderBottom: `1px solid ${C.borderSoft}`, background: bg, opacity: visible ? 1 : 0.6 }}>
                    <td className="py-1 overflow-hidden">
                      <input type="checkbox" checked={visible} onChange={() => toggleHidden(y)} title="グラフに表示" style={{ verticalAlign: "middle", marginRight: 4, accentColor: isCur ? C.teal : C.textMuted, cursor: "pointer" }} />
                      <button onClick={() => togglePin(y)} className="font-bold underline-offset-2 hover:underline" style={{ color: isCur ? C.teal : active ? C.white : C.text, background: "transparent", border: "none", padding: 0, cursor: "pointer", verticalAlign: "middle" }}>
                        {isCur ? <>{y}<span className="font-normal text-[9.5px]">（{lastMd}）</span></> : y}
                      </button>
                    </td>
                    <td className="py-1 px-1 text-right font-bold" style={{ color: st.returnPct >= 0 ? C.teal : C.rust }}>{pct(st.returnPct, true)}</td>
                    <td className="py-1 px-1 text-right" style={{ color: C.textMuted, borderLeft: `1px solid ${C.borderSoft}` }}>{cnt(st.athCountYear)}</td>
                    <td className="py-1 px-1 text-right" style={{ color: depthColor(st.mddYear) }}>{pct(st.mddYear)}</td>
                    <td className="py-1 px-1 text-right" style={{ color: dim(st.dd3CountYtd) }}>{cnt(st.dd3CountYtd)}</td>
                    <td className="py-1 px-1 text-right" style={{ color: C.textMuted, borderLeft: `1px solid ${C.borderSoft}` }}>{isCur ? cnt(st.athCount) : <>{st.athCount}回<span style={{ color: C.textDim }}>（{st.athCountToDate}）</span></>}</td>
                    <td className="py-1 px-1 text-right" style={{ color: depthColor(st.mdd) }}>{pct(st.mdd)}</td>
                    <td className="py-1 px-1 text-right" style={{ color: dim(st.dd3Count) }}>{cnt(st.dd3Count)}</td>
                    <td className="py-1 pl-2 text-[10px]" title={fullText} style={{ color: C.textMuted, overflow: "hidden", textOverflow: "ellipsis", borderLeft: `1px solid ${C.borderSoft}` }}>
                      {recovery && <span style={{ color: C.amber }}>{recovery}{evParts.length ? " ／ " : ""}</span>}{evParts.join(" ／ ")}
                    </td>
                  </tr>
                );
              })}
              {/* チェックした比較年（当年を除く）の平均。チェックを変えるたびに再計算 */}
              <tr className="whitespace-nowrap" style={{ borderTop: `2px solid ${C.border}`, background: "rgba(217,162,75,0.08)" }}>
                <td className="py-1 font-bold" style={{ color: C.amber }}>平均<span className="font-normal text-[9.5px]">（{checkedPast.length}年）</span></td>
                <td className="py-1 px-1 text-right font-bold" style={{ color: avg && avg.returnPct < 0 ? C.rust : C.teal }}>{avg ? pct(avg.returnPct, true) : "—"}</td>
                <td className="py-1 px-1 text-right" style={{ color: C.textMuted, borderLeft: `1px solid ${C.borderSoft}` }}>{avg ? `${avg.athCountYear.toFixed(1)}回` : "—"}</td>
                <td className="py-1 px-1 text-right" style={{ color: avg ? depthColor(avg.mddYear) : C.textDim }}>{avg ? pct(avg.mddYear) : "—"}</td>
                <td className="py-1 px-1 text-right" style={{ color: C.text }}>{avg ? `${avg.dd3CountYtd.toFixed(1)}回` : "—"}</td>
                <td className="py-1 px-1 text-right" style={{ color: C.textMuted, borderLeft: `1px solid ${C.borderSoft}` }}>{avg ? `${avg.athCount.toFixed(1)}回` : "—"}</td>
                <td className="py-1 px-1 text-right" style={{ color: avg ? depthColor(avg.mdd) : C.textDim }}>{avg ? pct(avg.mdd) : "—"}</td>
                <td className="py-1 px-1 text-right" style={{ color: C.text }}>{avg ? `${avg.dd3Count.toFixed(1)}回` : "—"}</td>
                <td className="py-1 pl-2 text-[10px]" style={{ color: C.textDim, borderLeft: `1px solid ${C.borderSoft}` }}>チェックした比較年（当年{currentYear}を除く）の平均</td>
              </tr>
            </tbody>
          </table>
          <div className="text-[10px] mt-1 leading-relaxed" style={{ color: C.textDim }}>
            ※騰落率は年初（前年最終営業日の終値）→年末（今年は最新日）の終値。年度＝その年単独で年初来高値を基準（ATH＝年初来高値を更新した日数、MDD＝年初来高値からの最大下落率、DD-3%＝年内の高値を更新するまでを1回）。通期＝全期間の史上最高値を基準（ATH＝史上最高値を更新した日数で括弧内は1月1日〜{cutoffLabel}の年初来、MDD＝史上最高値からの最大下落率、DD-3%＝史上最高値を更新するまでを1回・前年から続く局面は数えない）。
            <span style={{ color: C.amber }}>オレンジ</span>の注記は、通期ATH0〜1回かつ通期DD-3%0〜1回の年に、直近の暴落の発生年・底値年から自動で付けています。平均は当年を除くチェックした比較年の単純平均です。
          </div>
        </div>
        );
      })()}
    </div>
  );
}
// 暴落比較（経過日数ベース）のチャート本体。拡大表示（DDChartModalContent）とスマホ縦画面のチャートタブで共通。
// ResponsiveContainerの直下に置く（width/heightはResponsiveContainerから渡される）。
function CrashCompareChartBody({ comparisonData, selectedCrash, hiddenCrash, fontSize = 10, margin = { top: 12, right: 20, left: 0, bottom: 0 }, width, height }) {
  // RSI（14日）：高さに余裕がある拡大表示のときは、下に別の枠でメインの暴落と現在のRSIを重ねる（syncIdで日数の位置をそろえる）
  const syncId = useId();
  const showRsi = (height ?? 0) >= 300 && comparisonData.some((r) => r.current__rsi != null || (selectedCrash && r[`${selectedCrash.id}__rsi`] != null));
  const mainH = showRsi ? Math.round(height * 0.72) : height;
  const hasGoldAxis = comparisonData[0]?.gold !== undefined && !hiddenCrash.gold;
  const main = (
    <LineChart syncId={showRsi ? syncId : undefined} width={width} height={mainH} data={comparisonData} margin={showRsi ? { ...margin, bottom: Math.max(margin.bottom ?? 0, 12) } : margin}>
      <CartesianGrid stroke={C.borderSoft} vertical={false} />
      <XAxis dataKey="day" tick={{ fill: C.textDim, fontSize }} axisLine={{ stroke: C.border }} tickLine={false} label={{ value: "経過日数（下落開始起点）", position: "insideBottom", offset: -2, fill: C.textDim, fontSize }} />
      <YAxis domain={comparisonYDomain(comparisonData)} tick={{ fill: C.textDim, fontSize }} axisLine={false} tickLine={false} width={44} />
      {comparisonData[0]?.gold !== undefined && !hiddenCrash.gold && <YAxis yAxisId="gold" orientation="right" domain={["auto", "auto"]} tick={{ fill: C.gold, fillOpacity: 0.75, fontSize }} tickFormatter={(v) => `$${Math.round(v).toLocaleString()}`} axisLine={false} tickLine={false} width={52} />}
      <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 12 }} formatter={goldTooltipFormatter} />
      {selectedCrash && !hiddenCrash[selectedCrash.id] && <Line type="monotone" dataKey={selectedCrash.id} stroke={C.rust} strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls={false} name={crashDisplayName(selectedCrash)} />}
      {!hiddenCrash.current && <Line type="monotone" dataKey="current" stroke={C.teal} strokeWidth={2.6} dot={false} isAnimationActive={false} connectNulls={false} name="VOO（現在）" />}
      {comparisonData[0]?.qqq !== undefined && !hiddenCrash.qqq && <Line type="monotone" dataKey="qqq" stroke={C.violet} strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls={false} name="Nasdaq（QQQ・同期間）" />}
      {comparisonData[0]?.gold !== undefined && !hiddenCrash.gold && <Line yAxisId="gold" type="monotone" dataKey="gold" stroke={C.gold} strokeOpacity={GOLD_LINE_OPACITY} strokeWidth={1.6} dot={false} isAnimationActive={false} connectNulls={false} name="GOLD（同期間・右軸$）" />}
    </LineChart>
  );
  if (!showRsi) return main;
  const small = Math.max(8, fontSize - 1);
  return (
    <div style={{ width, height }}>
      {main}
      <LineChart syncId={syncId} width={width} height={height - mainH} data={comparisonData} margin={{ ...margin, top: 4, bottom: 0 }}>
        <CartesianGrid stroke={C.borderSoft} vertical={false} />
        <XAxis dataKey="day" hide />
        <YAxis domain={[0, 100]} ticks={[30, 70]} interval={0} tick={{ fill: C.violet, fontSize: small }} axisLine={false} tickLine={false} width={44} label={{ value: "RSI", angle: -90, position: "insideLeft", fill: C.violet, fontSize }} />
        {hasGoldAxis && <YAxis yAxisId="pad" orientation="right" tick={false} axisLine={false} tickLine={false} width={52} />}
        <Tooltip content={() => null} cursor={{ stroke: C.textDim, strokeDasharray: "3 3" }} />
        <ReferenceArea y1={70} y2={100} fill={C.rust} fillOpacity={0.07} />
        <ReferenceArea y1={0} y2={30} fill={C.teal} fillOpacity={0.07} />
        <ReferenceLine y={70} stroke={C.rust} strokeDasharray="4 3" strokeWidth={1.1} label={{ value: "70 買われすぎ", position: "insideBottomRight", fill: C.rust, fontSize: small }} />
        <ReferenceLine y={30} stroke={C.teal} strokeDasharray="4 3" strokeWidth={1.1} label={{ value: "30 売られすぎ", position: "insideTopRight", fill: C.teal, fontSize: small }} />
        {!hiddenCrash.current && <Line type="monotone" dataKey="current__rsi" stroke={C.teal} strokeOpacity={0.5} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />}
        {selectedCrash && !hiddenCrash[selectedCrash.id] && <Line type="monotone" dataKey={`${selectedCrash.id}__rsi`} stroke={C.rust} strokeWidth={1.3} dot={false} isAnimationActive={false} connectNulls />}
      </LineChart>
    </div>
  );
}
// 通常表示（評価額/DD%）と暴落比較（経過日数ベース）をタブで切り替えられる拡大チャート。
// PCの拡大表示（ddChartモーダル）とスマホの横向き拡大表示（MobileChartZoomModal）の両方から共通で使う。
// chartSourcesでVOO/QQQ/GOLDを選択（複数選択時は評価額のみの比較チャート）。暴落比較タブはVOOのみ選択時。
function DDChartModalContent({ chartData, rangeDays, d, hidden, toggle, period, setPeriod, periodStats, historicalCrashes, selectedCrash, onSelectCrash, comparisonData, hiddenCrash, toggleCrash, crashLegendItems, dQqq, qqqChartData, qqqRangeDays, qqqPeriodStats, goldView = null, sourceViews, chartSources, onToggleChartSource, initialTab = null, yearCompare = null, setYearCompare = null, fontSize = 12 }) {
  const [chartTab, setChartTab] = useState(initialTab ?? "normal"); // initialTab：メイン画面で開いていたタブ（年比較から拡大した場合など）
  const chartSource = chartSourceMode(chartSources); // "sp500" | "qqq" | "gold" | "multi"（複数選択）
  const hasCrashCompare = !!(historicalCrashes && onSelectCrash); // 通常/暴落/年比較はVOO・QQQ・GOLDのどれを選んでいても表示する（暴落・年比較はVOO基準）
  const isQqqSource = chartSource === "qqq";
  // GOLD・日経は同じ形の view（{ d, chartData, rangeDays, periodStats }）で扱う
  const isGoldSource = chartSource === "gold" || chartSource === "nkx";
  const altView = chartSource === "nkx" ? sourceViews?.nkx ?? null : goldView;
  const altLabel = chartSource === "nkx" ? "日経平均" : "GOLD";
  const isMultiSource = chartSource === "multi";
  // goldView：GOLD（XAUUSD）ソース用の { d, chartData, rangeDays, periodStats }（未取り込み時はnull）
  const activeChartData = isQqqSource ? qqqChartData : isGoldSource ? altView?.chartData : chartData;
  const activeRangeDays = isQqqSource ? qqqRangeDays : isGoldSource ? altView?.rangeDays : rangeDays;
  const activeD = isQqqSource ? dQqq : isGoldSource ? altView?.d : d;
  const activePeriodStats = isQqqSource ? qqqPeriodStats : isGoldSource ? altView?.periodStats : periodStats;
  const sourceUnavailable = (isQqqSource && !dQqq) || (isGoldSource && !altView);
  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
        {hasCrashCompare && (
          <div className="flex gap-0.5 mr-1">{[{ k: "normal", l: "通常" }, { k: "crash", l: "暴落" }, { k: "year", l: "年比較" }].map((t) => (<button key={t.k} onClick={() => setChartTab(t.k)} className="text-[11px] px-2 py-1 rounded" style={{ color: chartTab === t.k ? C.bg : C.textMuted, background: chartTab === t.k ? C.amber : "transparent", fontWeight: chartTab === t.k ? 700 : 400 }}>{t.l}</button>))}</div>
        )}
        {chartTab === "normal" || !hasCrashCompare ? (
          <>
            {isMultiSource ? (
              <ClickLegend items={multiLegendItems(chartSources, sourceViews)} hidden={hidden} onToggle={toggle} />
            ) : (
              <ClickLegend items={[{ key: "price", label: "評価額", color: SERIES_COLORS[chartSource] ?? SERIES_COLORS.sp500 }, { key: "dd", label: "DD%", color: C.rust }, { key: "rsi", label: "RSI(14)", color: C.violet }]} hidden={hidden} onToggle={toggle} />
            )}
            <DDMarkerToggle hidden={hidden} toggle={toggle} size="md" />
            <PeriodSelect value={period} onChange={setPeriod} size="md" />
            <ChartSourceToggle value={chartSources} onToggle={onToggleChartSource} qqqAvailable={!!dQqq} goldAvailable={!!goldView} nkxAvailable={!!sourceViews?.nkx} />
          </>
        ) : chartTab === "year" ? null : (
          <>
            <ClickLegend items={crashLegendItems} hidden={hiddenCrash} onToggle={toggleCrash} />
            {historicalCrashes.length > 0 && (
              <select value={selectedCrash?.id ?? ""} onChange={(e) => onSelectCrash(e.target.value)} className="mono text-[11px] rounded px-2 py-1" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, cursor: "pointer" }}>
                {historicalCrashes.map((c) => (<option key={c.id} value={c.id}>{crashButtonLabel(c)}</option>))}
              </select>
            )}
          </>
        )}
      </div>
      {chartTab === "normal" || !hasCrashCompare ? (
        <>
          {isMultiSource ? <MultiPeriodStatsBar keys={chartSources} views={sourceViews} /> : <PeriodStatsBar periodStats={activePeriodStats} />}
          <div style={{ height: "min(70vh, 640px)" }}>
            {sourceUnavailable ? (
              <div className="h-full flex items-center justify-center text-sm" style={{ color: C.textDim }}>{isGoldSource ? altLabel : "QQQ"}のトラックレコードが未取り込みです。データ入力・出力画面から{isGoldSource ? altLabel : "QQQ"}のCSVを取り込んでください。</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" key={`${period}-${chartSources.join("+")}`}>
                {isMultiSource
                  ? <MultiPriceChartBody keys={chartSources} views={sourceViews} hidden={hidden} fontSize={fontSize} />
                  : <EvalDDChartBody chartData={activeChartData} rangeDays={activeRangeDays} d={activeD} hidden={hidden} periodStats={activePeriodStats} withBrush showSpyListing={!isGoldSource} fontSize={fontSize} seriesKey={chartSource} />}
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-3 text-[10px]" style={{ color: C.textDim }}>{isMultiSource ? MULTI_CHART_NOTE : "下部のスクロールバーをドラッグして期間を絞り込み（ズーム）できます。グラフ上にカーソルを合わせるとツールチップが表示されます。"}</div>
        </>
      ) : chartTab === "year" ? (
        <YearComparePanel FULL={d.FULL} qqqFULL={dQqq?.FULL ?? []} nkxFULL={sourceViews?.nkx?.d?.FULL ?? []} fontSize={fontSize} showTable state={yearCompare} setState={setYearCompare} />
      ) : (
        <div style={{ height: "min(70vh, 640px)" }}>
          <ResponsiveContainer width="100%" height="100%">
            <CrashCompareChartBody comparisonData={comparisonData} selectedCrash={selectedCrash} hiddenCrash={hiddenCrash} fontSize={fontSize} />
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

/* ---------------- depth gauge ---------------- */
function DepthGauge({ dd }) {
  const marks = [0, ...MILESTONES]; const top = 0, bottom = -55;
  const pct = (v) => ((v - top) / (bottom - top)) * 100;
  const markerPct = Math.min(100, Math.max(0, pct(Math.max(dd, bottom))));
  return (
    <div className="flex flex-col items-center h-full py-4" style={{ width: 64, background: C.panel2, borderRight: `1px solid ${C.border}` }}>
      <div className="text-[10px] tracking-widest" style={{ color: C.textDim, writingMode: "vertical-rl" }}>DEPTH GAUGE</div>
      <div className="relative flex-1 mt-3" style={{ width: 6 }}>
        <div className="absolute inset-0 rounded-full" style={{ background: `linear-gradient(to bottom, ${C.teal} 0%, ${C.amber} 45%, ${C.rust} 100%)`, opacity: 0.35 }} />
        {marks.map((m) => (<div key={m} className="absolute flex items-center" style={{ top: `${pct(m)}%`, left: 10, transform: "translateY(-50%)" }}><div style={{ width: 8, height: 1, background: C.borderSoft }} /><span className="ml-1 text-[8px] font-mono" style={{ color: C.textDim }}>{m === 0 ? "ATH" : `${m}`}</span></div>))}
        <div className="absolute rounded-full" style={{ top: `${markerPct}%`, left: "50%", width: 14, height: 14, transform: "translate(-50%,-50%)", background: depthColor(dd), boxShadow: `0 0 0 4px ${depthColor(dd)}33, 0 0 12px ${depthColor(dd)}88` }} />
      </div>
      <div className="mt-3 font-mono text-sm font-semibold px-2 py-1 rounded" style={{ color: depthColor(dd), background: `${depthColor(dd)}1a` }}>{dd.toFixed(1)}%</div>
    </div>
  );
}

/* ---------------- atoms ---------------- */
// compactHeader：ヘッダーの上下余白を詰めてチャート領域を広く取る（評価額/DDチャート用）
function Panel({ title, action, children, className = "", style, hideHeader = false, compactHeader = false }) {
  return (
    <div className={`rounded-lg flex flex-col ${className}`} style={{ background: C.panel, border: `1px solid ${C.border}`, ...style }}>
      {!hideHeader && (
        <div className={`flex items-center justify-between ${compactHeader ? "px-3 py-0.5 gap-2" : "px-4 py-2"}`} style={{ borderBottom: `1px solid ${C.borderSoft}` }}>
          <span className={`text-xs font-medium tracking-wide${compactHeader ? " whitespace-nowrap" : ""}`} style={{ color: C.textMuted }}>{title}</span>
          {action}
        </div>
      )}
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}
// true=マウスホバーが効く環境（PC等）、false=タッチのみの環境（スマホ等）。
// SSR/取得失敗時はPC相当（true）を既定値にしておく。
function useHoverCapable() {
  const [hoverCapable, setHoverCapable] = useState(true);
  useEffect(() => {
    try { setHoverCapable(window.matchMedia("(hover: hover) and (pointer: fine)").matches); } catch (e) { /* keep default */ }
  }, []);
  return hoverCapable;
}
// true=スマートフォン幅（768px未満）で表示中。専用のスマホ向け6ページ構成に切り替えるために使う。
// 初回描画（マウント前）はfalse（PC相当）を返し、マウント後にmatchMediaの実値へ更新する。
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isMobile;
}
const NISA_POPUP_FLIP_THRESHOLD = 130; // ポインターがこれより画面上端に近い場合、ポップアップを上→下表示に切り替える
function NisaPopupContent({ cat, nisa }) {
  return (
    <>
      <div className="font-semibold mb-1.5" style={{ color: C.text }}>{cat}クラス　内訳</div>
      <div className="flex items-center justify-between gap-4 mb-1 mono"><span style={{ color: C.textMuted }}>NISA</span><span style={{ color: C.text }}>{Math.round(nisa.nisaValue).toLocaleString()}円（{nisa.nisaPct.toFixed(1)}%）</span></div>
      <div className="flex items-center justify-between gap-4 pb-1.5 mono" style={{ borderBottom: `1px solid ${C.borderSoft}` }}><span style={{ color: C.textMuted }}>特定</span><span style={{ color: C.text }}>{Math.round(nisa.tokuteiValue).toLocaleString()}円（{nisa.tokuteiPct.toFixed(1)}%）</span></div>
      <div className="flex items-center justify-between gap-4 mt-1.5 mono"><span style={{ color: C.textDim }}>合計</span><span className="font-semibold" style={{ color: C.text }}>{Math.round(nisa.total).toLocaleString()}円</span></div>
    </>
  );
}
function DiffBar({ cat, current, amount, target, onClick, label, holdings }) {
  const diff = Number((current - target).toFixed(1)); const max = 50; const emphasize = Math.abs(diff) >= 4;
  const catColor = rankColor(cat); // ポートフォリオ構成（A〜Eクラス）の円グラフと同じ配色に統一
  const hoverCapable = useHoverCapable();
  const [popup, setPopup] = useState(null); // { x, y } = ポインター/タップ位置（viewport座標）。nullなら非表示
  const nisa = useMemo(() => calcNisaBreakdown(holdings, cat), [holdings, cat]);
  const hasSplit = nisa.nisaValue > 0 && nisa.tokuteiValue > 0;
  const hasBar = nisa.total > 0;
  const flip = popup ? popup.y < NISA_POPUP_FLIP_THRESHOLD : false; // 画面上端に近い場合はポインター下側に表示
  const hoverHandlers = hasBar && hoverCapable ? {
    onMouseEnter: (e) => setPopup({ x: e.clientX, y: e.clientY }),
    onMouseMove: (e) => setPopup({ x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setPopup(null),
  } : {};
  const tapHandlers = hasBar && !hoverCapable ? {
    onClick: (e) => { e.stopPropagation(); setPopup((p) => (p ? null : { x: e.clientX, y: e.clientY })); },
  } : {};
  return (
    <div onClick={onClick} className="px-3 py-0.5 flex items-center gap-2" style={{ borderBottom: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between">
          <div className="flex items-baseline gap-1.5 min-w-0"><span className="text-xs font-semibold shrink-0" style={{ color: catColor }}>{cat}</span><span className="text-[10px] truncate" style={{ color: C.textDim }} title={label}>{label}</span></div>
          <div className="flex items-baseline gap-1 font-mono text-[10px] shrink-0 ml-2">
            <span className="text-right whitespace-nowrap" style={{ color: C.textDim, width: 78, display: "inline-block" }}>¥{Math.round(amount).toLocaleString()}</span>
            <span style={{ color: C.textMuted }}>実績{current}%</span><span style={{ color: C.textDim }}>モデル{target}%</span><span className="font-semibold px-1 rounded" style={{ color: emphasize ? C.rust : C.textMuted, background: emphasize ? C.rustSoft : "transparent" }}>{diff > 0 ? "+" : ""}{diff}</span>
          </div>
        </div>
        {/* 実績評価額を統計行に追加した分、横棒グラフは幅を抑えて全体を縦にコンパクトにまとめる */}
        <div className="relative h-1 rounded-full" style={{ background: C.panel2, maxWidth: "75%" }}>
          <div className="absolute top-0 h-1 rounded-full" style={{ width: `${(target / max) * 100}%`, background: C.borderSoft }} />
          {/* 実績バー：NISA枠（不透明・左）と特定（半透明・右）の2セグメントに分割。ホバー（PC）/タップ（モバイル）で内訳ポップアップ */}
          <div
            className="absolute top-0 h-1 rounded-full overflow-hidden"
            style={{ width: `${(current / max) * 100}%`, cursor: hasBar ? "pointer" : "inherit" }}
            {...hoverHandlers}
            {...tapHandlers}
          >
            <div className="absolute top-0 left-0 h-1" style={{ width: `${nisa.nisaPct}%`, background: catColor, opacity: emphasize ? 1 : 0.75, borderRight: hasSplit ? `1px solid ${C.bg}` : "none" }} />
            <div className="absolute top-0 h-1" style={{ left: `${nisa.nisaPct}%`, right: 0, background: catColor, opacity: emphasize ? 0.35 : 0.28 }} />
          </div>
          <div className="absolute" style={{ left: `${(target / max) * 100}%`, top: -2.5, width: 2, height: 10, background: C.text, opacity: 0.6 }} />
        </div>
      </div>
      <ChevronRight size={13} style={{ color: C.textDim, flexShrink: 0 }} />
      {popup && (
        <>
          {!hoverCapable && <div onClick={(e) => { e.stopPropagation(); setPopup(null); }} style={{ position: "fixed", inset: 0, zIndex: 55 }} />}
          <div
            onClick={(e) => e.stopPropagation()}
            className="text-xs"
            style={{
              position: "fixed",
              left: popup.x,
              top: flip ? popup.y + 14 : popup.y - 14,
              transform: flip ? "translate(-50%, 0)" : "translate(-50%, -100%)",
              zIndex: 60,
              minWidth: 210,
              background: C.panel,
              border: `1px solid ${C.border}`,
              borderRadius: 6,
              padding: "8px 10px",
              boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
              pointerEvents: hoverCapable ? "none" : "auto",
            }}
          >
            <NisaPopupContent cat={cat} nisa={nisa} />
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------- sortable table ---------------- */
function SortableTable({ columns, rows, defaultSortKey, defaultDir = "desc", onEditCell, onDeleteRow }) {
  const [sortKey, setSortKey] = useState(defaultSortKey);
  const [dir, setDir] = useState(defaultDir);
  const sorted = useMemo(() => { const copy = [...rows]; copy.sort((a, b) => { const av = a[sortKey], bv = b[sortKey]; if (typeof av === "number") return dir === "asc" ? av - bv : bv - av; return dir === "asc" ? String(av).localeCompare(String(bv), "ja") : String(bv).localeCompare(String(av), "ja"); }); return copy; }, [rows, sortKey, dir]);
  const headerClick = (key) => { if (key === sortKey) setDir((d) => (d === "asc" ? "desc" : "asc")); else { setSortKey(key); setDir("desc"); } };
  return (
    <table className="w-full text-xs mono">
      <thead><tr style={{ color: C.textDim }}>{columns.map((col) => (<th key={col.key} onClick={() => headerClick(col.key)} className={`font-normal py-1 select-none ${col.align === "right" ? "text-right" : "text-left"}`} style={{ cursor: "pointer", color: sortKey === col.key ? C.textMuted : C.textDim }}>{col.label}{sortKey === col.key ? (dir === "asc" ? " ▲" : " ▼") : ""}</th>))}{onDeleteRow && <th style={{ width: 24 }} />}</tr></thead>
      <tbody>{sorted.map((row, i) => (<tr key={row.id ?? i} style={{ borderTop: `1px solid ${C.borderSoft}` }}>{columns.map((col) => (
        <td key={col.key} className={col.align === "right" ? "text-right" : ""} style={{ color: col.emphasize ? C.text : C.textMuted, padding: "4px 4px" }}>
          {col.editable ? (
            <select
              value={row[col.key]}
              onChange={(e) => onEditCell && onEditCell(row, col.key, e.target.value)}
              className="text-xs rounded"
              style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "1px 3px" }}
            >
              {col.options.map((o) => (<option key={o} value={o}>{o}</option>))}
            </select>
          ) : (col.format ? col.format(row[col.key], row) : row[col.key])}
        </td>
      ))}{onDeleteRow && (
        <td className="text-right" style={{ padding: "4px 4px" }}>
          <button onClick={() => onDeleteRow(row)} title="この銘柄を削除" style={{ background: "transparent", border: "none", cursor: "pointer", color: C.textDim, display: "inline-flex" }}>
            <Trash2 size={12} />
          </button>
        </td>
      )}</tr>))}</tbody>
    </table>
  );
}

/* ---------------- box zone stats (ATH未更新・DD-3%未到達の滞留日数別・最終到達確率) ---------------- */
// S&P500実績・過去69年・完了エピソードn=1297件（5日刻みビン・累積条件付き確率）に基づく。
const BOX_STATS = [
  { minDays: 5, maxDays: 9, n: 251, athRate: 64.9, dd3Rate: 35.1 },
  { minDays: 10, maxDays: 14, n: 103, athRate: 62.1, dd3Rate: 37.9 },
  { minDays: 15, maxDays: 19, n: 45, athRate: 60.0, dd3Rate: 40.0 },
  { minDays: 20, maxDays: 24, n: 22, athRate: 63.6, dd3Rate: 36.4 },
  { minDays: 25, maxDays: 29, n: 12, athRate: 66.7, dd3Rate: 33.3 },
  { minDays: 30, maxDays: 9999, n: 15, athRate: 80.0, dd3Rate: 20.0, lowSample: true },
];
const BASE_DD3_RATE = 8.9; // 無条件（通常時）のDD-3%到達率
function findBoxStat(days) {
  if (days === null || days === undefined || days < 5) return null;
  return BOX_STATS.find((s) => days >= s.minDays && days <= s.maxDays) ?? null;
}
// ATH→DD-3%到達までの所要日数バケット別統計（S&P500実績に基づく）。
// 「今回の下落がATHからどれくらいの期間をかけてDD-3%に至ったか」で過去エピソードを分類し、
// その後の展開（DD-5%到達率・所要日数・最終下落幅・深い下落の到達率）の傾向を示す。
const ATH_TO_DD3_STATS = [
  { minDays: 0, maxDays: 10, n: 83, reach5Rate: 51.8, speedMeanDays: 6.6, speedMedianDays: 5.0, finalDDMean: -8.8, finalDDMedian: -5.3, crash15Rate: 12.0 },
  { minDays: 11, maxDays: 20, n: 26, reach5Rate: 50.0, speedMeanDays: 7.0, speedMedianDays: 5.0, finalDDMean: -9.9, finalDDMedian: -5.1, crash15Rate: 19.2 },
  { minDays: 21, maxDays: 9999, n: 6, reach5Rate: 83.3, speedMeanDays: 18.6, speedMedianDays: 8.0, finalDDMean: -8.7, finalDDMedian: -8.4, crash15Rate: 0.0, lowSample: true },
];
function findAthToDd3Stat(days) {
  if (days === null || days === undefined || days < 0) return null;
  return ATH_TO_DD3_STATS.find((s) => days >= s.minDays && days <= s.maxDays) ?? null;
}
function athToDd3RangeLabel(stat) { return stat.maxDays >= 9999 ? `ATHから${stat.minDays}日以上かけて到達` : `ATHから${stat.minDays}〜${stat.maxDays}日で到達`; }
function boxStatRangeLabel(stat) { return stat.maxDays >= 9999 ? `${stat.minDays}日以上` : `${stat.minDays}〜${stat.maxDays}日`; }

// DD-3%圏への「複数回出入り」統計・現在のエピソードの突入回数カウント。
// 統計そのもの（DD3_ENTRY_STATS相当）は computeDd3EntryStats により、読み込まれているトラックレコードから
// その都度動的に算出される（d.trackRecord.dd3EntryStats）。ここでは現在のエピソードの突入回数を数える
// countDd3Entries と、それを補足文として組み立てる関数のみを定義する。
// 現在のエピソード（直近ATHから現在まで）の日次DD%系列から、DD-3%圏（DD<=-3%）へ跨いだ回数を数える。
// 初日（i=0）でDD<=-3%の場合も1回としてカウントする。
function countDd3Entries(ddSeries) {
  let entries = 0;
  for (let i = 0; i < ddSeries.length; i++) {
    const below = ddSeries[i] <= -3.0;
    const wasBelow = i > 0 && ddSeries[i - 1] <= -3.0;
    if (below && !wasBelow) entries++;
  }
  return entries;
}
// 現在のエピソードで一度でもDD-3%圏に到達していれば、フェーズ判定とは独立に突入回数の統計を現状分析の項目に加える
// （未到達なら何もしない）。DD-3%を回復済み・新ATH未達の状態では「複数回出入りする方が多数派」という項目を必ず添える。
function buildDd3EntryAnalysis(d, items, notes) {
  const entries = countDd3Entries(d.currentEpisodeCurve.map((p) => p.dd));
  if (entries <= 0) return;
  const dd3EntryStats = d.trackRecord.dd3EntryStats;
  const stat = findDd3EntryStat(entries, dd3EntryStats);
  if (!stat) return;
  const bucketLabel = entries <= 4 ? `${entries}回` : "5回以上";
  items.push({ text: `DD-3%圏への突入${entries}回目（同じ${bucketLabel}のケース n=${stat.n}）：最終DD中央値${stat.finalDDMedian}%・平均期間${stat.avgDurationDays.toFixed(1)}日`, link: ANALYSIS_LINK_MODEL });
  if (entries === 1) notes.push("DD-3%圏への突入は今回が初回のため、突入回数による傾向を判断するにはまだ早い段階です。");
  else items.push({ text: `複数回の出入りは全体の${dd3EntryStats.overallRate}%（n=${dd3EntryStats.n}）。回数が多いほど深く・長期化する傾向（相関：最終DD ${dd3EntryStats.correlations.entriesVsFinalDD}・期間 ${dd3EntryStats.correlations.entriesVsDuration}）`, link: ANALYSIS_LINK_MODEL });
  notes.push(lowSampleNote(stat, `突入回数${bucketLabel}のケース`));
  if (d.currentDD > -3 && dd3EntryStats.overallRate !== null) {
    items.push({ text: `DD-3%を回復しても再び下回るケースが多数派（全体の${dd3EntryStats.overallRate}%）→ 今回の回復＝下落終了とは限らない`, link: ANALYSIS_LINK_MODEL });
  }
}
// compact: ダッシュボード上部の小さいステータス欄用。false: DD加速度アラートモーダル内の詳細カード用。
function BoxStatsPanel({ days, compact }) {
  const stat = findBoxStat(days);
  if (!stat) return null;
  const rangeLabel = boxStatRangeLabel(stat);
  const diff = (stat.dd3Rate - BASE_DD3_RATE).toFixed(1);
  const multiple = (stat.dd3Rate / BASE_DD3_RATE).toFixed(1);
  if (compact) {
    return (
      <div className="mt-1 pt-1" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
        <div className="text-[9px]" style={{ color: C.textDim }}>{rangeLabel}滞留（n={stat.n}{stat.lowSample ? "・参考値" : ""}）</div>
        <div className="text-[10px] mono">
          <span style={{ color: C.teal }}>ATH{stat.athRate.toFixed(1)}%</span>
          <span style={{ color: C.textDim }}> / </span>
          <span style={{ color: C.rust }}>DD-3% {stat.dd3Rate.toFixed(1)}%</span>
          <span style={{ color: C.textDim }}>（通常+{diff}pt）</span>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded px-3 py-2" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
      <div className="text-xs mb-1.5" style={{ color: C.textDim }}>現在「{rangeLabel}」ゾーン（過去{stat.n}件の実績{stat.lowSample ? "・参考値：サンプル少" : ""}）</div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm mono mb-1.5">
        <span>最終的にATH更新：<b style={{ color: C.teal }}>{stat.athRate.toFixed(1)}%</b></span>
        <span>最終的にDD-3%到達：<b style={{ color: C.rust }}>{stat.dd3Rate.toFixed(1)}%</b><span className="text-xs" style={{ color: C.textDim }}>（通常時{BASE_DD3_RATE}%の約{multiple}倍・+{diff}pt）</span></span>
      </div>
      <div className="text-[10px]" style={{ color: C.textDim }}>※統計は過去傾向であり将来を保証するものではありません</div>
    </div>
  );
}
// 「DD開始から」＝直近ATH更新から「ATH更新中」「ボックス圏」「DD3%以降」の状態を一本化して表示する。
function ATHProgressBlock({ dInstrument }) {
  if (!dInstrument) return <div className="text-xs" style={{ color: C.textDim }}>データ未取り込み</div>;
  const { daysSinceATH, athDate, currentPrice, currentDD, isDrawdown } = dInstrument;
  if (daysSinceATH === 0) {
    return (
      <div>
        <div className="text-xs font-bold" style={{ color: C.teal }}>最高値更新</div>
        <div className="text-[10px] mono" style={{ color: C.textDim }}>{fmtYMD(athDate)}　{money(currentPrice, dInstrument.currency)}</div>
      </div>
    );
  }
  const stat = !isDrawdown ? findBoxStat(daysSinceATH) : null;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span style={{ color: C.textMuted }}>DD開始から</span>
        <span className="mono font-semibold">{daysSinceATH}日</span>
      </div>
      <div className="text-[10px] mono" style={{ color: C.textDim }}>ATH：{fmtYMD(athDate)}{isDrawdown ? `・DD${currentDD.toFixed(1)}%` : ""}</div>
      {stat && <BoxStatsPanel days={daysSinceATH} compact />}
    </div>
  );
}

// 平常期間：前回のDD解消日（直近のDD−3%以上の下落局面が、ATHを回復して解消した日）を起点に、経過日数（営業日）・起点からの上昇幅・
// 起点からのATH更新回数を測る。DD−3%に到達した時点でリセットし（reset: true）、その局面が解消（ATH回復）したら新しい起点から計測を再開する。
function computeCalmStretch(dObj) {
  if (!dObj) return null;
  const { FULL, last, episodes } = dObj;
  if (episodes.some((e) => e.isOngoing)) return { reset: true, d3Date: dObj.speedAlert?.d3Date ?? null }; // 直近ATH以降にDD−3%到達済み・未解消
  const lastDone = [...episodes].reverse().find((e) => !e.isOngoing && e.recoveryIdx != null);
  if (!lastDone) return null; // 過去にDD−3%の局面が無い
  const r = lastDone.recoveryIdx;
  let athCount = 0;
  for (let k = r + 1; k <= last.i; k++) if (FULL[k].price > FULL[k - 1].ath) athCount++;
  return { reset: false, startDate: FULL[r].date, days: last.i - r, gainPct: ((last.price / FULL[r].price) - 1) * 100, athCount };
}
// 平常期間の指標（前回DD解消からの日数・上昇幅・ATH更新回数）の文言。PC上部パネルとスマホの経過日数カードで共用する。
function CalmStretchText({ calm }) {
  if (!calm) return "前回DD解消：記録なし";
  if (calm.reset) return <span style={{ color: C.amber }}>DD−3%到達中{calm.d3Date ? `（${fmtYMD(calm.d3Date)}〜）` : ""}：解消後に計測再開</span>;
  return <>前回DD解消 {fmtYMD(calm.startDate)}〜 <b style={{ color: C.text }}>{calm.days}日</b>・<b style={{ color: calm.gainPct >= 0 ? C.teal : C.rust }}>{calm.gainPct >= 0 ? "+" : ""}{calm.gainPct.toFixed(1)}%</b>・ATH更新<b style={{ color: C.text }}>{calm.athCount}回</b></>;
}
// 上部パネル「経過日数」の1銘柄分（VOO/QQQを上下2段で常時表示する）。DD開始からの日数に加え、平常期間の指標を出す。
function ElapsedDaysRow({ label, dInstrument }) {
  if (!dInstrument) return <div className="text-xs" style={{ color: C.textDim }}><b style={{ color: C.textMuted }}>{label}</b>　データ未取り込み</div>;
  const { daysSinceATH, athDate, currentPrice, currentDD, isDrawdown } = dInstrument;
  const calm = computeCalmStretch(dInstrument);
  return (
    <div className="mono min-w-0">
      <div className="flex items-baseline gap-2 text-xs whitespace-nowrap">
        <b style={{ color: C.textMuted, width: 26, display: "inline-block" }}>{label}</b>
        {daysSinceATH === 0
          ? <><span className="font-bold" style={{ color: C.teal }}>最高値更新</span><span className="text-[10px]" style={{ color: C.textDim }}>{fmtYMD(athDate)} {money(currentPrice, dInstrument.currency)}</span></>
          : <><span style={{ color: C.textMuted }}>DD開始から</span><span className="font-semibold">{daysSinceATH}日</span><span className="text-[10px]" style={{ color: C.textDim }}>ATH {fmtYMD(athDate)}{isDrawdown ? `・DD${currentDD.toFixed(1)}%` : ""}</span></>}
      </div>
      <div className="text-[10px] whitespace-nowrap truncate" style={{ color: C.textDim, paddingLeft: 32 }}><CalmStretchText calm={calm} /></div>
    </div>
  );
}
// 上部パネル「DD加速度アラート」の1銘柄分（VOO/QQQを上下2段で常時表示。クリックでその銘柄の詳細ページを開く）。
function SpeedAlertRow({ label, dInstrument, onOpen, hideLabel = false }) {
  const sa = dInstrument?.speedAlert;
  const accent = sa ? speedAlertAccent(sa) : C.textDim;
  return (
    <button onClick={sa ? onOpen : undefined} disabled={!sa} className="text-left w-full min-w-0" style={{ background: "transparent", border: "none", padding: 0, cursor: sa ? "pointer" : "default" }}>
      <div className="flex items-baseline gap-2 text-xs whitespace-nowrap">
        {!hideLabel && <b className="mono" style={{ color: C.textMuted, width: 30, display: "inline-block" }}>{label}</b>}
        {!sa && <span style={{ color: C.textDim }}>データ未取り込み</span>}
        {sa?.level === "normal" && <span style={{ color: C.textMuted }}>待機中（DD{sa.currentDD.toFixed(1)}%）</span>}
        {sa?.level === "pending5" && <span style={{ color: C.textMuted }}>DD3%到達後{sa.daysSinceDD3}営業日・DD5%未達</span>}
        {(sa?.level === "confirmed5" || sa?.level === "deep8") && <span className="font-bold" style={{ color: accent }}>{sa.warnLabel}</span>}
        {sa && <ChevronRight size={11} style={{ color: C.textDim, alignSelf: "center" }} />}
      </div>
      <div className="text-[10px] whitespace-nowrap truncate mono" style={{ color: sa?.level === "pending5" ? C.amber : C.textDim, paddingLeft: hideLabel ? 0 : 38 }}>
        {sa?.level === "normal" && "DD3%到達で速度を自動計測"}
        {sa?.level === "pending5" && (sa.hint ?? "速度計測中")}
        {sa?.level === "confirmed5" && `3→5%の速度：${sa.speed35}営業日`}
        {sa?.level === "deep8" && (sa.speed38Category ?? "3→8%速度：計測不可")}
      </div>
    </button>
  );
}

/* ---------------- status panel ---------------- */
// 経過日数・DD加速度アラートはVOO/QQQを上下2段で常時表示する（切替トグルは使わない）。onOpenSpeedAlert(instrument)でその銘柄の詳細ページを開く。
// RSIの値からアラートを決める（40以下＝ナンピン買い・60以上＝売却。30以下・70以上は強いシグナル）
function rsiSignal(rsi) {
  if (rsi == null) return null;
  if (rsi <= 30) return { label: "ナンピン買い", color: C.teal, strong: true };
  if (rsi <= 40) return { label: "ナンピン買い", color: C.teal, strong: false };
  if (rsi >= 70) return { label: "売却", color: C.rust, strong: true };
  if (rsi >= 60) return { label: "売却", color: C.rust, strong: false };
  return null;
}
const todayUtcDate = () => { const t = new Date(); return new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())); };
// RSI(14)トリガー列の1行：RSIの値（40以下＝緑・60以上＝赤、30以下・70以上は塗りつぶし）と、RSIトリガーの状態
// （待機中・買いサイン・保有中のカウントダウン・利確サイン・期限撤退）を2段で表示する
function RsiStatusRow({ rsi, st, s }) {
  const sig = rsiSignal(rsi);
  const b = rsiBadge(st, s);
  return (
    <div className="mono whitespace-nowrap flex flex-col min-w-0 w-full" style={{ lineHeight: 1.2 }}>
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-bold text-[13px] rounded px-1" title={sig ? `RSI ${rsi.toFixed(1)}：${rsi <= 40 ? "40以下（ナンピン買いの目安）" : "60以上（売却の目安）"}` : "RSI 40〜60：中立"}
          style={{ color: sig ? (sig.strong ? C.bg : sig.color) : C.text, background: sig?.strong ? sig.color : sig ? `${sig.color}22` : "transparent", border: `1px solid ${sig ? sig.color : "transparent"}` }}>{rsi == null ? "—" : rsi.toFixed(1)}</span>
        <span className="text-[11px] font-bold rounded px-1.5 truncate" style={{ color: b.filled ? C.bg : b.color, background: b.filled ? b.color : "transparent", border: `1px solid ${b.color}${b.filled ? "" : "88"}` }}>{b.short}</span>
      </div>
      {st && (st.kind === "hold" || st.kind === "take" || st.kind === "timeout") ? (
        <div className="flex items-center gap-1.5 text-[10px] min-w-0" style={{ color: C.textDim }}>
          <span className="rounded-full overflow-hidden shrink-0" style={{ width: 46, height: 5, background: C.panel2, border: `1px solid ${C.borderSoft}` }}><span style={{ display: "block", width: `${Math.round(st.progress * 100)}%`, height: "100%", background: st.progress > 0.85 ? C.amber : C.blue }} /></span>
          <span>期限{rsiYmd(st.deadline).slice(2)}</span>
          <span style={{ color: st.pnlPct >= 0 ? C.teal : C.rust }}>{st.pnlPct >= 0 ? "+" : ""}{st.pnlPct.toFixed(1)}%</span>
        </div>
      ) : st?.kind === "wait" ? (
        <div className="text-[10px] truncate" style={{ color: C.textDim }}>買い目標≦{s.buy}（あと{st.toBuy?.toFixed(1)}）・利確≧{s.sell}</div>
      ) : st?.kind === "buy" ? (
        <div className="text-[10px] truncate" style={{ color: C.teal }}>RSI≦{s.buy}到達。買付したら登録（クリック）</div>
      ) : null}
    </div>
  );
}
// 「現在のステータス」の各列：上段＝VOO・下段＝QQQを同じ高さで並べ、間に横線を引く（全列で線の位置がそろう）。
// 銘柄名は左端の「評価額 / ATH」列と「経過日数」列にだけ出し、他の列（最高値比・RSI・DD加速度アラート）は省いて幅を詰める。
function StatusRows({ rows }) {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      {rows.map((r, i) => (
        <Fragment key={i}>
          {i > 0 && <div className="-mx-3" style={{ borderTop: `1px solid ${C.border}` }} />}
          <div className="flex-1 flex items-center min-h-0 min-w-0">{r}</div>
        </Fragment>
      ))}
    </div>
  );
}
function StatusPanel({ d, dVoo, dQqq, dNkx = null, rsiTrigger, onOpenRsiTrigger, onOpenSpeedAlert }) {
  // 上からVOO・QQQ・日経平均（日経は取り込み済みのときだけ）。SP500はVOO換算に統合済みのため行を廃止
  const tickers = [{ key: "voo", label: "VOO", data: dVoo }, { key: "qqq", label: "QQQ", data: dQqq }, ...(dNkx ? [{ key: "nkx", label: "日経", data: dNkx }] : [])];
  // 見出し横に出す最新データの日付（米国時間の取引日。VOO・QQQのうち新しい方）。系列の日付はUTC0時基準のためUTCの年月日がそのまま米国の取引日
  const latestDate = [dVoo?.last.date, dQqq?.last.date].filter(Boolean).sort((a, b) => b - a)[0];
  return (
    <Panel title="現在のステータス" hideHeader className="h-full">
      {/* 列幅：評価額/ATH・最高値比は内容の幅ちょうど（auto）に詰め、残りをVOO/QQQ2段＋平常期間の指標を出す「経過日数」（広め）と
          DD加速度アラートで分け合う（画面幅が狭くても前2列の数値が重ならないようにする） */}
      <div className="grid h-full" style={{ gridTemplateColumns: "auto auto minmax(250px, 1.25fr) minmax(0, 1.5fr) minmax(0, 1fr)" }}>
        <div className="px-3 py-1 flex flex-col min-w-0" style={{ borderRight: `1px solid ${C.borderSoft}` }}>
          <div className="text-[10px] mb-0.5 whitespace-nowrap" style={{ color: C.textDim }}>
            評価額 / ATH
            {latestDate && <span className="ml-2" title="最新データの日付（米国時間）">{dateYMD_UTC(latestDate)}</span>}
          </div>
          {/* VOO（上段）・QQQ（下段）を横線で区切って表示する */}
          {(() => { const rowsEls = tickers.map(({ label, data }) => {
            const chg = dayChangePct(data);
            const updated = isUpdatedToday(data); // 翌取引日の開場（9:30 ET）を過ぎても次の終値が無ければ未更新（文字をグレーアウトして示す）
            const atAth = data ? data.currentDD >= 0 : false; // 最新値がATH（ATH更新中）
            return (
              <div key={label} className="mono whitespace-nowrap flex items-center rounded" style={{ padding: "1px 5px", marginLeft: -6, border: `1px solid ${atAth ? C.rust : "transparent"}`, background: atAth ? "rgba(192,101,75,0.08)" : "transparent" }}>
                <span className="font-bold text-[13px]" style={{ color: atAth ? C.text : C.textMuted, display: "inline-block", width: 38 }}>{label}</span>
                {data ? (
                  <div className="flex flex-col" style={{ lineHeight: 1.15 }}>
                    {/* ATHは値の上に小さく表示して横幅を詰める。ATH更新中は枠を赤にし、ATHの金額・日付をtealで強調する（当日未更新ならやや薄く） */}
                    <span className="text-[10px]" style={{ color: atAth ? C.teal : C.textDim, fontWeight: atAth ? 700 : 400, opacity: atAth && !updated ? 0.6 : 1 }}>ATH {money(data.currentATH, data.currency)}（{fmtYMD(data.athDate)}）</span>
                    <span className="text-[13px]">
                      <span style={{ color: updated ? C.text : C.textDim }}>{money(data.currentPrice, data.currency)}</span>
                      {chg !== null && (<span style={{ marginLeft: 2, color: updated ? (chg >= 0 ? C.teal : C.rust) : C.textDim }}>（{chg >= 0 ? "+" : ""}{chg.toFixed(1)}%）</span>)}
                    </span>
                  </div>
                ) : (<span className="text-[13px]" style={{ color: C.textDim }}>データ未取り込み</span>)}
              </div>
            );
          }); return <StatusRows rows={rowsEls} />; })()}
        </div>
        <div className="px-3 py-1 flex flex-col min-w-0 overflow-hidden" style={{ borderRight: `1px solid ${C.borderSoft}` }}>
          <div className="flex items-center gap-1.5 mb-0.5"><TrendingDown size={11} style={{ color: C.rust }} /><span className="text-[10px] font-bold" style={{ color: C.rust }}>最高値比</span></div>
          {(() => { const rowsEls = tickers.map(({ label, data }) => (
            <div key={label} className="mono whitespace-nowrap flex items-center text-[13px]" style={{ height: 26 }}>
              {data ? (<>
                <span className="font-bold" style={{ display: "inline-block", width: 50, textAlign: "right", color: data.currentDD >= 0 ? C.teal : C.rust }}>{data.currentDD.toFixed(1)}%</span>
                {/* 次の節目：「DD-3%（$評価額） 残り%」の短い表記（横幅を経過日数パネルに回すため「評価額」「まで」は省く） */}
                {data.nextMilestone !== null && (<>
                  <span className="" style={{ marginLeft: 8, color: C.textMuted }}>DD{data.nextMilestone}%</span>
                  <span className="font-bold" style={{ color: C.text }}>（{money(data.nextMilestone === -3 ? data.currentATH * 0.97 : data.nextMilestonePrice, data.currency)}）</span>
                </>)}
              </>) : (<span style={{ color: C.textDim }}>—</span>)}
            </div>
          )); return <StatusRows rows={rowsEls} />; })()}
        </div>
        {/* RSI(14)：40以下＝ナンピン買い（緑）、60以上＝売却（赤）。30以下・70以上（売られすぎ・買われすぎ）は塗りつぶして強調する */}
        <button onClick={onOpenRsiTrigger} className="px-3 py-1 flex flex-col min-w-0 text-left" style={{ borderRight: `1px solid ${C.borderSoft}`, background: "transparent", border: "none", borderRightStyle: "solid", borderRightWidth: 1, borderRightColor: C.borderSoft, cursor: "pointer" }} title="クリックでRSIトリガーの設定・バックテスト・履歴">
          <div className="flex items-center gap-1.5 mb-0.5 min-w-0"><Activity size={11} style={{ color: C.violet }} /><span className="text-[10px] font-bold whitespace-nowrap" style={{ color: C.violet }}>RSI(14)トリガー</span><span className="text-[9px] truncate" style={{ color: C.textDim }}>（クリックで設定・バックテスト）</span></div>
          <StatusRows rows={tickers.map(({ key, data }) => <RsiStatusRow key={key} rsi={data?.last?.rsi ?? null} st={statusFor(data?.FULL, rsiTrigger[key], rsiTrigger.base, todayUtcDate())} s={rsiTrigger[key]} />)} />
        </button>
        <div className="px-3 py-1 flex flex-col min-w-0" style={{ borderRight: `1px solid ${C.borderSoft}` }}>
          <div className="flex items-center gap-1.5 mb-0.5"><Clock size={11} style={{ color: C.textDim }} /><span className="text-[10px]" style={{ color: C.textDim }}>経過日数</span></div>
          <StatusRows rows={tickers.map(({ key, label, data }) => <ElapsedDaysRow key={key} label={label} dInstrument={data} />)} />
        </div>
        <div className="px-3 py-1 flex flex-col min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5 min-w-0"><Zap size={11} style={{ color: C.textDim, flexShrink: 0 }} /><span className="text-[10px] whitespace-nowrap" style={{ color: C.textDim }}>DD加速度アラート</span><span className="text-[9px] truncate" style={{ color: C.textDim }}>（クリックで詳細・加速度センサー）</span></div>
          <StatusRows rows={tickers.map(({ key, label, data }) => <SpeedAlertRow key={key} label={label} hideLabel dInstrument={data} onOpen={() => onOpenSpeedAlert(key)} />)} />
        </div>
      </div>
    </Panel>
  );
}

/* ---------------- portfolio pie panel ---------------- */
// 為替タブの凡例の下に出す為替感応度の目安。レートは投資収支Excelの月末ドル円（Sheet1の10行目）の直近値・前月末値。
function FxImpactNote({ usdAssetsJpy, fxRates, compact = false }) {
  const yen = (v) => `¥${Math.round(Math.abs(v)).toLocaleString()}`;
  const md = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${m}/${d}`; };
  if (!fxRates?.latest) return <div className="text-[9px] leading-snug" style={{ color: C.textDim }}>為替の影響：投資収支Excel（10行目の月末ドル円）を再アップロードすると表示されます</div>;
  const { perYen, month } = fxImpact(usdAssetsJpy, fxRates);
  const fs = compact ? "text-[10px]" : "text-[11px]";
  return (
    <div className={`${fs} leading-snug mono`} style={{ color: C.textMuted, borderTop: `1px solid ${C.borderSoft}`, paddingTop: 4 }}>
      <div className="flex justify-between gap-2"><span>1円円高・安の場合の影響</span><b style={{ color: C.text }}>{perYen == null ? "—" : `±${yen(perYen)}`}</b></div>
      <div className="flex justify-between gap-2"><span>1カ月の為替の影響</span><b style={{ color: month == null ? C.textDim : month >= 0 ? C.teal : C.rust }}>{month == null ? "—" : `${month >= 0 ? "+" : "−"}${yen(month)}`}</b></div>
      <div className="text-[9px]" style={{ color: C.textDim }}>ドル円 {fxRates.prev ? `${md(fxRates.prev.date)} ${fxRates.prev.rate.toFixed(2)}円 → ` : ""}{md(fxRates.latest.date)} {fxRates.latest.rate.toFixed(2)}円（投資収支Excel）</div>
    </div>
  );
}
// layout="row"（既定・PC）は円グラフと凡例を横並びに、layout="column"（スマホ）は円グラフを上に大きく・凡例をその下に配置し、
// 横幅が狭い画面でも凡例と重ならずに円グラフ自体を大きく表示できるようにする。
function PortfolioPie({ view, holdings, onOpen, layout = "row", ownerDates = {}, fxRates = null }) {
  const field = fieldForView(view);
  const total = useMemo(() => holdingsTotal(holdings), [holdings]);
  const data = useMemo(() => {
    const grouped = sortGroupedForView(groupByField(holdings, field), view);
    return view === "category" ? aggregateTopN(grouped, 6) : grouped;
  }, [holdings, field, view]);
  const isColumn = layout === "column";
  const fxNote = view === "currency" ? <FxImpactNote usdAssetsJpy={data.find((d) => d.name === "ドル")?.value ?? 0} fxRates={fxRates} compact={!isColumn} /> : null;
  return (
    <div onClick={onOpen} className={`h-full flex cursor-pointer ${isColumn ? "flex-col" : "items-center"}`} style={isColumn ? { padding: "6px 8px", gap: 6 } : { padding: "4px 6px", gap: 8 }}>
      <div className="relative shrink-0" style={isColumn ? { width: "100%", height: "64%" } : { width: 130, height: "92%" }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart><Pie data={data} dataKey="value" nameKey="name" startAngle={90} endAngle={-270} innerRadius="55%" outerRadius="88%" paddingAngle={2} stroke={C.panel} strokeWidth={2} isAnimationActive={false}>{data.map((d, i) => (<Cell key={i} fill={colorForView(view, d.name)} />))}</Pie><Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 12 }} itemStyle={{ color: C.text }} labelStyle={{ color: C.textMuted }} formatter={(v, n) => [`¥${v.toLocaleString()}`, view === "owner" ? ownerDisplayLabel(n) : n]} /></PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"><span className="text-[9px]" style={{ color: C.textDim }}>合計評価額</span><span className="mono text-xs font-bold">¥{Math.round(total / 10000).toLocaleString()}万</span></div>
      </div>
      {isColumn ? (
        <div className="flex-1 min-w-0 min-h-0 flex flex-col justify-center gap-1 overflow-y-auto w-full">
          {data.map((d) => (<div key={d.name} title={`${view === "owner" ? ownerDisplayLabel(d.name) : d.name}：¥${Math.round(d.value).toLocaleString()}`} className="flex items-center gap-1 text-[10px]"><span style={{ width: 7, height: 7, borderRadius: 2, background: colorForView(view, d.name), flexShrink: 0 }} />{view === "owner" ? <span className="flex-1 min-w-0" style={{ color: C.textMuted }}><OwnerLegendLabel name={d.name} date={ownerDates[d.name]} /></span> : <span style={{ color: C.textMuted }} className="flex-1 min-w-0 truncate">{d.name}</span>}<span className="mono shrink-0 text-right whitespace-nowrap" style={{ color: C.textDim, width: isColumn ? 76 : 50 }}>{isColumn ? `¥${Math.round(d.value).toLocaleString()}` : `¥${Math.round(d.value / 10000).toLocaleString()}万`}</span><span className="mono shrink-0 text-right" style={{ color: C.text, width: 36 }}>{((d.value / total) * 100).toFixed(1)}%</span></div>))}
          {fxNote}
        </div>
      ) : (
        /* PC：凡例を内容幅の4列グリッド（色・口座名＋更新日・金額（万円）・構成比）に詰めて並べる。金額・構成比は右揃えで桁を揃える。
           省略された名前・正確な金額はホバーで確認できる */
        <div className="min-w-0 min-h-0 flex flex-col justify-center gap-2" style={{ maxHeight: "100%" }}>
        <div className="min-w-0 min-h-0 overflow-y-auto text-[10px]" style={{ display: "grid", gridTemplateColumns: "7px minmax(0, max-content) max-content max-content", columnGap: 5, rowGap: 3, alignItems: "center", alignContent: "center", maxHeight: "100%" }}>
          {data.map((d) => (<Fragment key={d.name}>
            <span title={`${view === "owner" ? ownerDisplayLabel(d.name) : d.name}：¥${Math.round(d.value).toLocaleString()}`} style={{ width: 7, height: 7, borderRadius: 2, background: colorForView(view, d.name) }} />
            {view === "owner" ? <span className="min-w-0 overflow-hidden" style={{ color: C.textMuted }}><OwnerLegendLabel name={d.name} date={ownerDates[d.name]} /></span> : <span style={{ color: C.textMuted }} className={"min-w-0 line-clamp-2 leading-tight"}>{d.name}</span>}
            <span className="mono text-right whitespace-nowrap" style={{ color: C.textDim, fontVariantNumeric: "tabular-nums" }}>¥{Math.round(d.value / 10000).toLocaleString()}万</span>
            <span className="mono text-right" style={{ color: C.text, fontVariantNumeric: "tabular-nums" }}>{((d.value / total) * 100).toFixed(1)}%</span>
          </Fragment>))}
        </div>
        {fxNote}
        </div>
      )}
    </div>
  );
}

/* ---------------- modal shell ---------------- */
function FullScreenModal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: "rgba(5,8,16,0.82)" }} onClick={onClose}>
      <div className="w-full h-full rounded-lg overflow-hidden flex flex-col" style={{ maxWidth: 1150, background: C.panel, border: `1px solid ${C.border}`, fontFamily: "'Zen Kaku Gothic New',sans-serif", color: C.text }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.borderSoft}` }}>
          <span className="text-sm font-semibold">{title}</span>
          <button onClick={onClose} className="flex items-center gap-1 text-xs px-2 py-1 rounded" style={{ color: C.textMuted, background: "transparent", border: "none", cursor: "pointer" }}><X size={13} /> 閉じる</button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

// stacked=true（スマホ）：節目間の進行確率と最終到達確率を横並びではなく上下に並べる。
function TrackRecordContent({ currentT, trackRecord, instrumentLabel = "VOO", stacked = false }) {
  const tr = trackRecord;
  const pct = (v, hits, n) => v === null ? "—" : `${v}%${(hits !== undefined && n !== undefined) ? `（${hits}/${n}）` : ""}`;
  return (
    <div className={`grid ${stacked ? "grid-cols-1" : "grid-cols-2"} gap-x-8 gap-y-6`}>
      <div>
        <div className="text-xs mb-3" style={{ color: C.textDim }}>節目間の進行確率<span className="ml-1" style={{ color: C.textDim }}>（{instrumentLabel}実績 n={tr.n}局面）</span></div>
        {tr.progression.map((row) => (
          <div key={row.from} className="grid items-center gap-2 mb-1.5" style={{ gridTemplateColumns: stacked ? "84px 1fr 98px 36px" : "92px 1fr 76px 44px" }}>
            <span className="mono text-xs" style={{ color: row.from === currentT ? C.text : C.textMuted }}>{row.label ?? `${row.from}%→${row.to}%`}</span>
            <div className="h-2 rounded-full" style={{ background: C.panel2 }}><div className="h-2 rounded-full" style={{ width: `${row.p ?? 0}%`, background: row.watershed ? C.rust : C.teal }} /></div>
            <span className="mono text-xs text-right">{pct(row.p, row.hits, row.n)}</span>
            <span className="text-[9px]" style={{ color: C.rust }}>{row.watershed ? "分水嶺" : ""}</span>
          </div>
        ))}
      </div>
      <div>
        <div className="text-xs mb-3" style={{ color: C.textDim }}>DD-3%到達からの最終到達確率<span className="ml-1" style={{ color: C.textDim }}>（{instrumentLabel}実績 n={tr.n}局面）</span></div>
        {tr.finalReach.map((r) => (
          <div key={r.label} className="grid items-center gap-2 mb-1.5" style={{ gridTemplateColumns: "56px 1fr 76px 76px" }}>
            <span className="mono text-xs" style={{ color: C.textMuted }}>{r.label}</span>
            <div className="h-2 rounded-full" style={{ background: C.panel2 }}><div className="h-2 rounded-full" style={{ width: `${r.p ?? 0}%`, background: C.amber }} /></div>
            <span className="mono text-xs text-right">{r.label === "-3%" ? (r.p === null ? "—" : `${r.p}%（${r.hits}）`) : pct(r.p, r.hits, tr.n)}</span>
            <span className="text-[10px] text-right" style={{ color: C.textDim }}>{r.p !== null ? freqLabelFromP(r.p, tr.ddFreqPerYear) : "—"}</span>
          </div>
        ))}
        <div className="text-[9px] mt-2" style={{ color: C.textDim }}>発生頻度は、{instrumentLabel}（換算込み）の実績データ全体でDD3%級の押し目が年{tr.ddFreqPerYear !== null ? tr.ddFreqPerYear.toFixed(1) : "—"}回発生している実績に基づく換算値です。</div>
      </div>
      <div className="col-span-full">
        <div className="text-xs mb-3" style={{ color: C.textDim }}>速度条件付き確率（DD3→5%区間の日数別・{instrumentLabel}実績 DD5%到達{tr.reachedD5Count}局面）</div>
        <table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className="text-left font-normal py-1">区分</th><th>→8%</th><th>→10%</th><th>→15%</th><th>→20%</th></tr></thead>
          <tbody>
            <tr style={{ borderTop: `1px solid ${C.borderSoft}` }}><td className="py-1" style={{ color: C.textMuted }}>急落（5日以内）</td><td className="text-center">{pct(tr.speedTable.fast["-8"])}</td><td className="text-center">{pct(tr.speedTable.fast["-10"])}</td><td className="text-center">{pct(tr.speedTable.fast["-15"])}</td><td className="text-center">{pct(tr.speedTable.fast["-20"])}</td></tr>
            <tr style={{ borderTop: `1px solid ${C.borderSoft}` }}><td className="py-1" style={{ color: C.textMuted }}>緩慢（6日以上）</td><td className="text-center">{pct(tr.speedTable.slow["-8"])}</td><td className="text-center">{pct(tr.speedTable.slow["-10"])}</td><td className="text-center">{pct(tr.speedTable.slow["-15"])}</td><td className="text-center">{pct(tr.speedTable.slow["-20"])}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="col-span-full text-[11px] leading-relaxed" style={{ color: C.textDim }}>これらは{instrumentLabel}{instrumentLabel === "日経平均" ? "（1949年5月からの日次の長期履歴）" : `（上場前は${instrumentLabel === "QQQ" ? "NDX指数をQQQ" : "SP500指数をVOO"}換算した長期履歴）`}のトラックレコード（約{tr.totalYears.toFixed(0)}年・DD3%到達{tr.n}局面）から都度算出した実績値です。データをアップロード・更新すると自動的に再計算されます。過去確率は将来を保証しません。</div>
    </div>
  );
}

/* ---------------- 加速度センサー（VOO・QQQ。lib/accelSensor.ts） ---------------- */
// 既存のDD加速度アラート（SP500の統計を流用）とは別の機能。各シリーズ自身の履歴から、DD−3%到達〜高値更新までを1つの調整エピソードとして抽出し（途中の浅い戻りでは終了・リセットしない）、
// DD−3%→−5%の到達営業日数（acc）別に「最終的にどこまで深くなったか」の割合を毎回再計算して表示する（データ更新で自動的に再計算）。
const ACCEL_DISCLAIMER = "過去の標本に基づく参考値であり、予測ではありません。高速に到達した場合の深い下落の確率は、標本数が少なく、不確実性が大きい。";
const ACCEL_STATUS = { normal: { label: "平常", color: C.teal }, over3: { label: "DD−3%超過中", color: C.amber }, reached5: { label: "DD−5%到達済み", color: C.rust } };
const accelPct = (v, d = 1) => (v == null || !Number.isFinite(v) ? "—" : `${(v * 100).toFixed(d)}%`);
function AccelSensorCard({ label, series }) {
  const r = useMemo(() => (series?.length ? computeAccelSensor(series) : null), [series]); // シリーズ（最終日付）が変われば再計算
  if (!r || r.series.length < 2) return <div className="rounded-lg p-3 text-xs" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textDim }}>{label}：データ未取り込み</div>;
  const { state, stats, config } = r;
  const st = ACCEL_STATUS[state.status];
  const fmtD = (iso) => (iso ? fmtDateSlash(iso) : "—");
  const rows = [stats.overall, ...stats.buckets];
  const isCurrentRow = (g) => state.bucket && g.label === state.bucket.label;
  return (
    <div className="rounded-lg p-3 min-w-0" style={{ background: C.panel2, border: `1px solid ${state.status === "normal" ? C.borderSoft : st.color + "88"}` }}>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-bold">{label}</span>
        <span className="text-[10px] font-bold rounded px-1.5" style={{ color: C.bg, background: st.color }}>{st.label}</span>
      </div>
      <div className="mono text-xs leading-relaxed" style={{ color: C.textMuted }}>
        <div>現在のDD：<b style={{ color: state.status === "normal" ? C.text : st.color }}>{accelPct(state.currentDD)}</b> <span className="text-[10px]" style={{ color: C.textDim }}>（基準高値 ${state.peak?.toFixed(2)}・{fmtD(state.peakDate)}）</span></div>
        {state.status !== "normal" && (<>
          <div>−3%到達日：{fmtD(state.startDate)}・経過 {state.elapsedDays}営業日{state.maxDD != null && <>・最大DD {accelPct(state.maxDD)}</>}</div>
          {state.status === "reached5" && <div>−5%到達日：{fmtD(state.judgeDate)}・acc <b>{state.acc}営業日</b></div>}
          {state.status === "over3" && <div style={{ color: C.amber }}>あと <b>{accelPct(state.remainingToJudge)}</b> で判定（DD−{Math.round(config.judgeDD * 100)}%到達時）</div>}
          <div>判定バケット：<b style={{ color: st.color }}>{state.bucket ? state.bucket.label : "未確定（−5%到達時に決定）"}</b>{state.bucket && !state.bucketFixed && <span className="text-[10px]" style={{ color: C.textDim }}>（−5%に到達した場合）</span>}</div>
        </>)}
      </div>
      <table className="mono text-[10px] w-full mt-2" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ color: C.textDim, borderBottom: `1px solid ${C.borderSoft}` }}>
            <th className="text-left font-normal py-0.5">acc</th><th className="text-right font-normal py-0.5">n</th>
            {config.thresholds.map((t) => <th key={t} className="text-right font-normal py-0.5">≥{Math.round(t * 100)}%</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.label} style={{ borderBottom: `1px solid ${C.borderSoft}`, background: isCurrentRow(g) ? st.color + "22" : "transparent" }}>
              <td className="py-1 pr-1 whitespace-nowrap" style={{ color: isCurrentRow(g) ? st.color : C.textMuted, fontWeight: isCurrentRow(g) ? 700 : 400 }}>{g.label}</td>
              <td className="py-1 text-right" style={{ color: g.lowSample ? C.amber : C.textMuted }}>{g.n}{g.lowSample && "⚠"}</td>
              {g.rates.map((x) => (
                <td key={x.threshold} className="py-1 text-right" title={x.ci ? `95%信頼区間 ${accelPct(x.ci[0])}〜${accelPct(x.ci[1])}（${x.hits}/${g.n}件）` : undefined}>
                  <div style={{ color: C.text }}>{accelPct(x.p, 0)}</div>
                  <div className="text-[8px]" style={{ color: C.textDim }}>{x.ci ? `${Math.round(x.ci[0] * 100)}–${Math.round(x.ci[1] * 100)}` : ""}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.some((g) => g.lowSample) && <div className="text-[10px] mt-1" style={{ color: C.amber }}>⚠ 標本数が{config.minSample}件未満：確率の不確実性が大きい（下段は95%信頼区間）</div>}
      <div className="text-[10px] mt-1.5" style={{ color: C.textDim }}>
        標本：{fmtD(stats.periodStart)}〜{fmtD(stats.periodEnd)}・エピソード{stats.episodeCount}件（DD−{Math.round(config.startDD * 100)}%以上・終了済み）・−{Math.round(config.judgeDD * 100)}%到達{stats.judgedCount}件・acc中央値{stats.accMedian ?? "—"}／最大{stats.accMax ?? "—"}営業日
      </div>
    </div>
  );
}
function AccelSensorSection({ vooSeries, qqqSeries, compact = false }) {
  return (
    <div>
      <div className="text-xs font-semibold mb-1">加速度センサー（VOO・QQQ）</div>
      <div className="text-[10px] mb-2 leading-relaxed" style={{ color: C.textDim }}>
        各銘柄自身の終値の履歴から、DD−3%で始まり「高値更新」で終わる調整局面を抽出し（−3%到達後は、途中で浅い戻りを挟んでも高値を更新するまで同じ局面として扱います）、−3%→−5%の到達営業日数（acc、同日到達は0）ごとに、最終的な最大DDが各水準以上になった割合を集計しています。データ更新のたびに再計算します。
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: compact ? "1fr" : "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <AccelSensorCard label="VOO" series={vooSeries} />
        <AccelSensorCard label="QQQ" series={qqqSeries} />
      </div>
      <div className="text-[10px] mt-2 rounded px-2 py-1.5" style={{ color: C.amber, background: "rgba(217,162,75,0.10)", border: `1px solid ${C.amber}33` }}>※{ACCEL_DISCLAIMER}</div>
    </div>
  );
}

/* ---------------- 類似局面サーチ（lib/analogFinder.ts） ---------------- */
// 直近の複数チェックポイント（例：1・10・30・90・180・252日前の騰落率）が現在と±0.5pt以内で一致する
// 過去日を段階的に絞り込み、一致した各局面の「その後」の値動きを現在までの軌跡に重ねて表示する。
const ANALOG_DISCLAIMER = "過去の似た値動きの局面を機械的に検索した参考情報であり、将来の予測や保証ではありません。一致件数が少ない場合は特に不確実性が大きい。全く同じ値動きが繰り返される保証もありません。";
const ANALOG_FAN_HORIZONS = [20, 60, 120, 252];
// matchedSteps：全基準点で一致する日が無い場合、1件以上残った最も深い段までで一致した件数を表示する（lib/analogFinder.ts）
const analogMatchedSteps = (result) => result.matchedSteps ?? result.checkpointTargets.length;
function analogSummaryText(result) {
  if (!result) return "データ不足（基準点をすべて計算できるだけの履歴がありません）";
  if (!result.matches.length) return "条件（前後0.5%以内）で一致する過去局面はありませんでした。";
  const top = result.matches[0];
  const total = result.checkpointTargets.length, steps = analogMatchedSteps(result);
  if (steps < total) return `${total}つの基準点すべてで一致する局面は無し。${result.checkpointTargets[steps - 1].label}までの${steps}条件で一致した${result.matches.length}件（最も近い局面：${fmtDateSlash(top.date)}）`;
  return `${total}つの基準点で絞り込み、${result.matches.length}件が一致（最も近い局面：${fmtDateSlash(top.date)}・誤差合計${top.distance.toFixed(1)}pt）`;
}
function AnalogFunnelView({ result }) {
  const first = result.funnel[0]?.remaining || 1;
  return (
    <div className="flex flex-col gap-1">
      {result.funnel.map((f, i) => (
        <div key={i} className="flex items-center gap-2 text-[11px]">
          <span className="mono whitespace-nowrap" style={{ color: C.textDim, minWidth: 56 }}>{f.label}</span>
          <span className="mono text-right" style={{ color: f.targetPct >= 0 ? C.teal : C.rust, minWidth: 58 }}>{f.targetPct >= 0 ? "+" : ""}{f.targetPct.toFixed(1)}%</span>
          <div className="flex-1 rounded h-2.5 overflow-hidden" style={{ background: C.panel2 }}>
            <div className="h-full rounded" style={{ width: `${Math.max(2, Math.round((f.remaining / first) * 100))}%`, background: i === analogMatchedSteps(result) - 1 ? C.amber : C.borderSoft }} />
          </div>
          <span className="mono text-right" style={{ color: C.textMuted, minWidth: 48 }}>{f.remaining}件</span>
        </div>
      ))}
    </div>
  );
}
function AnalogFinderChart({ result, fontSize = 10 }) {
  const data = useMemo(() => {
    const rows = new Map();
    for (const p of result.currentPath) {
      if (!rows.has(p.x)) rows.set(p.x, { x: p.x });
      rows.get(p.x).cur = p.pct;
    }
    result.matches.forEach((m, i) => {
      m.forward.forEach((f, k) => {
        if (!rows.has(k)) rows.set(k, { x: k });
        rows.get(k)[`m${i}`] = f.pct;
      });
    });
    return [...rows.values()].sort((a, b) => a.x - b.x);
  }, [result]);
  const maxX = Math.max(0, ...result.matches.map((m) => m.forward.length - 1));
  const minX = Math.min(0, ...result.currentPath.map((p) => p.x));
  return (
    <div style={{ height: 260 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={C.borderSoft} vertical={false} />
          <XAxis dataKey="x" type="number" domain={[minX, maxX]} tick={{ fill: C.textDim, fontSize }} axisLine={{ stroke: C.border }} tickLine={false} tickFormatter={(v) => (v === 0 ? "現在" : `${v > 0 ? "+" : ""}${v}営業日`)} />
          <YAxis tick={{ fill: C.textDim, fontSize }} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => `${v}%`} />
          <ReferenceLine x={0} stroke={C.amber} strokeDasharray="3 3" />
          <ReferenceLine y={0} stroke={C.border} />
          <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 11 }} formatter={(v, name) => [`${v}%`, name]} labelFormatter={(v) => (v === 0 ? "現在" : `${v > 0 ? "+" : ""}${v}営業日`)} />
          {result.matches.map((m, i) => (
            <Line key={i} type="monotone" dataKey={`m${i}`} stroke={C.white} strokeOpacity={0.35} strokeWidth={1.1} dot={false} isAnimationActive={false} connectNulls={false} name={`${fmtDateSlash(m.date)}〜`} legendType="none" />
          ))}
          <Line type="monotone" dataKey="cur" stroke={C.teal} strokeWidth={2.6} dot={false} isAnimationActive={false} connectNulls={false} name="現在までの軌跡" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
function AnalogMatchTable({ result }) {
  return (
    <table className="mono text-[10px] w-full mt-2" style={{ borderCollapse: "collapse" }}>
      <thead>
        <tr style={{ color: C.textDim, borderBottom: `1px solid ${C.borderSoft}` }}>
          <th className="text-left font-normal py-0.5">日付</th>
          <th className="text-right font-normal py-0.5">誤差合計</th>
          {ANALOG_FAN_HORIZONS.map((h) => <th key={h} className="text-right font-normal py-0.5">{h}営業日後</th>)}
        </tr>
      </thead>
      <tbody>
        {result.matches.map((m, i) => (
          <tr key={i} style={{ borderBottom: `1px solid ${C.borderSoft}` }}>
            <td className="py-1 pr-1 whitespace-nowrap" style={{ color: C.text }}>{fmtDateSlash(m.date)}</td>
            <td className="py-1 text-right" style={{ color: C.textMuted }}>{m.distance.toFixed(1)}pt</td>
            {ANALOG_FAN_HORIZONS.map((h) => {
              const f = m.forward[h];
              return <td key={h} className="py-1 text-right" style={{ color: f == null ? C.textDim : f.pct >= 0 ? C.teal : C.rust }}>{f == null ? "—" : `${f.pct >= 0 ? "+" : ""}${f.pct.toFixed(1)}%`}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function AnalogFinderPanel({ result, instrumentLabel = "S&P500" }) {
  if (!result) return <div className="rounded-lg p-3 text-xs" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textDim }}>{instrumentLabel}：類似局面サーチに必要な履歴が不足しています。</div>;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="text-xs font-semibold mb-1.5">{instrumentLabel}・{fmtDateSlash(result.asOfDate)}時点の絞り込み</div>
        <AnalogFunnelView result={result} />
      </div>
      {result.matches.length > 0 ? (
        <div>
          <div className="text-xs font-semibold mb-1.5">一致した過去局面（{result.matches.length}件・近接する日付は間引いて代表日のみ表示）とその後</div>
          {analogMatchedSteps(result) < result.checkpointTargets.length && (
            <div className="text-[11px] mb-1.5" style={{ color: C.amber }}>{result.checkpointTargets.length}つの基準点すべてで一致する局面は無かったため、{result.checkpointTargets[analogMatchedSteps(result) - 1].label}までの{analogMatchedSteps(result)}条件で一致した局面を表示しています（ファネルの黄色の段）。</div>
          )}
          <AnalogFinderChart result={result} />
          <AnalogMatchTable result={result} />
        </div>
      ) : (
        <div className="text-[11px]" style={{ color: C.textDim }}>条件（各基準点で前後0.5%以内）を満たす過去局面は見つかりませんでした。</div>
      )}
      <div className="text-[10px] rounded px-2 py-1.5" style={{ color: C.amber, background: "rgba(217,162,75,0.10)", border: `1px solid ${C.amber}33` }}>※{ANALOG_DISCLAIMER}</div>
    </div>
  );
}

/* ---------------- DD加速度アラート 詳細モーダル ---------------- */
function SpeedAlertModalContent({ d, instrumentLabel = "VOO", vooSeries = null, qqqSeries = null, isMobile = false }) {
  const sa = d.speedAlert;
  const deepProbRows = sa.level === "confirmed5" ? [
    { label: "DD8%まで", p: sa.deepProb["-8"] }, { label: "DD10%まで", p: sa.deepProb["-10"] },
    { label: "DD15%まで", p: sa.deepProb["-15"], watershed: true }, { label: "DD20%まで", p: sa.deepProb["-20"] },
  ] : [];
  return (
    <div className="flex flex-col gap-5">
      <AccelSensorSection vooSeries={vooSeries} qqqSeries={qqqSeries} />
      <div className="pt-4" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
        <div className="text-xs font-semibold mb-2">DD加速度アラート（{instrumentLabel}）</div>
        <div className="text-xs mb-2" style={{ color: C.textDim }}>現在の状況（{instrumentLabel}の評価額を参照）</div>
        <div className="flex items-center gap-4 mb-1.5">
          <span className="mono text-lg font-bold" style={{ color: depthColor(sa.currentDD) }}>DD {sa.currentDD.toFixed(1)}%</span>
          <span className="text-xs" style={{ color: C.textMuted }}>モード：{d.mode}</span>
        </div>
        {sa.level === "normal" && (
          <div className="text-sm" style={{ color: C.textMuted }}>
            {d.daysSinceATH === 0 ? "現在ATH更新中です。" : `直近ATH更新（${fmtYMD(d.athDate)}）から${d.daysSinceATH}営業日、まだDD3%には未到達です（ボックス圏）。`}
            {" "}DD3%に到達すると、そこからの速度計測が自動的に始まります。
          </div>
        )}
        {sa.level === "pending5" && (
          <div className="text-sm" style={{ color: C.textMuted }}>
            DD3%到達：{sa.d3Date ? fmtYMD(sa.d3Date) : "—"}（{sa.daysSinceDD3}営業日経過、DD5%未達）
            {sa.hint && <div className="mono mt-1" style={{ color: C.amber }}>{sa.hint}</div>}
          </div>
        )}
        {sa.level === "confirmed5" && (
          <div className="text-sm" style={{ color: C.textMuted }}>
            DD3%到達：{sa.d3Date ? fmtYMD(sa.d3Date) : "—"}　DD5%到達：{sa.d5Date ? fmtYMD(sa.d5Date) : "—"}
            <div className="mono mt-1">3→5%の速度：<b>{sa.speed35}営業日</b>{sa.backtestRow && `（${sa.backtestRow.label}区分）`}</div>
          </div>
        )}
        {sa.level === "deep8" && (
          <div className="text-sm" style={{ color: C.textMuted }}>
            DD3%到達：{sa.d3Date ? fmtYMD(sa.d3Date) : "—"}　DD5%到達：{sa.d5Date ? fmtYMD(sa.d5Date) : "—"}　DD8%到達：{sa.d8Date ? fmtYMD(sa.d8Date) : "—"}
            {sa.speed38 !== null && <div className="mono mt-1">3→8%の速度：<b>{sa.speed38}営業日</b>（{sa.speed38Category}）</div>}
          </div>
        )}
      </div>

      {sa.level === "normal" && d.daysSinceATH > 0 && findBoxStat(d.daysSinceATH) && (
        <BoxStatsPanel days={d.daysSinceATH} />
      )}

      {sa.level === "confirmed5" && (
        <div>
          <div className="text-xs mb-2" style={{ color: C.textDim }}>この先の確率（{sa.category === "fast" ? "急落型" : sa.category === "slow" ? "緩慢型" : "中間型（参考として緩慢型の値を表示）"}）</div>
          <table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className="text-left font-normal py-1">節目</th><th className="text-right">確率</th><th className="text-left font-normal"></th></tr></thead>
            <tbody>
              {deepProbRows.map((r) => (<tr key={r.label} style={{ borderTop: `1px solid ${C.borderSoft}` }}><td className="py-1" style={{ color: C.textMuted }}>{r.label}</td><td className="text-right" style={{ color: r.watershed ? C.rust : C.text }}>{r.p !== null ? `${r.p}%` : "—"}</td><td className="pl-2 text-[9px] font-normal" style={{ color: C.rust }}>{r.watershed ? "← 本格下落" : ""}</td></tr>))}
            </tbody>
          </table>
        </div>
      )}

      {(sa.level === "confirmed5" || sa.level === "deep8") && (
        <div className="rounded px-3 py-2" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
          <div className="flex items-center gap-1.5 mb-1"><AlertTriangle size={13} style={{ color: C.rust }} /><span className="text-sm font-bold" style={{ color: C.rust }}>警戒度：{sa.warnLabel}</span></div>
          <div className="text-xs" style={{ color: C.textMuted }}>推奨：{sa.action}</div>
        </div>
      )}

      <div>
        <div className="text-xs mb-2" style={{ color: C.textDim }}>バックテスト：DD3→5%の速度別・深い下落の到達率（最終DD到達水準別）（{instrumentLabel}{instrumentLabel === "日経平均" ? "（1949年5月からの日次の長期履歴）" : `（上場前は${instrumentLabel === "QQQ" ? "NDX指数をQQQ" : "SP500指数をVOO"}換算した長期履歴）`}のデータ 約{d.trackRecord.totalYears.toFixed(0)}年・DD5%到達{d.trackRecord.reachedD5Count}局面）</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs mono" style={{ minWidth: 560 }}>
            <thead><tr style={{ color: C.textDim }}>
              <th className="text-left font-normal py-1">速度区分</th><th>件数</th>
              {CRASH_THRESHOLDS.map((t) => (<th key={t}>{t}%<br />以上</th>))}
              <th>平均<br />最終DD</th>
            </tr></thead>
            <tbody>
              {d.trackRecord.speed35Backtest.map((r) => (
                <tr key={r.label} style={{ borderTop: `1px solid ${C.borderSoft}`, background: sa.backtestRow?.label === r.label ? `${C.teal}1a` : "transparent" }}>
                  <td className="py-1" style={{ color: C.textMuted }}>{r.label}{r.n > 0 && r.n < 10 && <span className="text-[9px]" style={{ color: C.textDim }}>（参考値）</span>}</td>
                  <td className="text-center">{r.n}</td>
                  {r.crashRates.map((cr) => (
                    <td key={cr.threshold} className="text-center" style={{ color: cr.rate === null ? C.textDim : cr.rate >= 30 ? C.rust : cr.rate === 0 ? C.teal : C.text }}>{cr.rate !== null ? `${cr.rate}%` : "—"}</td>
                  ))}
                  <td className="text-center">{r.avgFinalDD !== null ? `${r.avgFinalDD}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-[10px] mt-1.5" style={{ color: C.textDim }}>
          {d.trackRecord.crashEpisodeCount > 0
            ? `DD-15%以上の局面${d.trackRecord.crashEpisodeCount}件のうち${d.trackRecord.crashFastCount}件（${d.trackRecord.crashFastShare}%）が「5日以内の急落型」で始まりました。`
            : "読み込まれているデータには最終DD-15%以上に達した局面がまだありません。"}
          　※統計は過去傾向であり将来を保証するものではありません
        </div>
      </div>

      <TrackRecordContent currentT={d.episode.currentT} trackRecord={d.trackRecord} instrumentLabel={instrumentLabel} stacked={isMobile} />

      <div className="text-[11px] leading-relaxed rounded px-3 py-2" style={{ color: C.textDim, background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
        <div className="font-semibold mb-1" style={{ color: C.textMuted }}>重要な限界（必ずお読みください）</div>
        ・急落警報（5日以内）は{d.trackRecord.fastMissRate !== null ? `${d.trackRecord.fastMissRate}%` : "多くの場合"}が空振り（浅く終わる）です。「確信」ではなく「警戒レベルを上げる」材料として使ってください。<br />
        ・緩やかに始まる歴史的暴落もあります（2007年金融危機はspeed_3to5=13日で最終DD-57%でした）。緩慢でも油断しないでください。<br />
        ・DD8%突破後は速度の予測力が落ち、節目の進行確率（上表）が判断の主役になります。<br />
        ・現在のDD%・速度計測は{instrumentLabel}の評価額、確率・バックテストは{instrumentLabel}{instrumentLabel === "日経平均" ? "（1949年5月からの日次の長期履歴）" : `（上場前は${instrumentLabel === "QQQ" ? "NDX指数をQQQ" : "SP500指数をVOO"}換算した長期履歴）`}のトラックレコード（約{d.trackRecord.totalYears.toFixed(0)}年・DD3%到達{d.trackRecord.n}局面）から都度算出した傾向であり、確定予測ではありません。データをアップロード・更新すると自動的に再計算されます。DD深度・金の動き・自己の判断と併用する補助指標です。本ツールは投資助言ではなく判断補助です。
      </div>
    </div>
  );
}

const BREAKDOWN_COLLAPSE_LIMIT = 10;
function PortfolioTableContent({ view, holdings, brokerSummaries = {}, ownerDates = {}, onEditHolding, onDeleteHolding }) {
  const [showAllBreakdown, setShowAllBreakdown] = useState(false);
  useEffect(() => { setShowAllBreakdown(false); }, [view]);
  const field = fieldForView(view);
  const total = holdingsTotal(holdings);
  const grouped = sortGroupedForView(groupByField(holdings, field), view);
  const hasMore = grouped.length > BREAKDOWN_COLLAPSE_LIMIT;
  const visibleGrouped = showAllBreakdown ? grouped : grouped.slice(0, BREAKDOWN_COLLAPSE_LIMIT);
  const viewLabel = view === "category" ? "カテゴリー別" : view === "currency" ? "為替別" : view === "owner" ? "口座別" : "A〜Eクラス別";
  const rows = holdings.map((h) => ({ ...h, fxExposure: fxExposureOf(h), share: (h.amount / total) * 100 }));
  const columns = [
    { key: "name", label: "銘柄" },
    { key: "category", label: "カテゴリー", editable: true, options: CATEGORIES },
    { key: "fxExposure", label: "為替", editable: true, options: ["円", "ドル"] }, // 実質通貨（lib/fxExposure.ts）。変更すると手動指定（fxManual）として最優先
    { key: "rank", label: "ランク", editable: true, options: CATS },
    { key: "account", label: "口座" },
    { key: "owner", label: "口座主", editable: true, options: OWNER_OPTIONS },
    { key: "amount", label: "金額", align: "right", format: (v) => `¥${v.toLocaleString()}` },
    { key: "share", label: "構成比", align: "right", format: (v) => `${v.toFixed(1)}%` },
  ];
  return (
    <div>
      <div className="mb-6">
        <div className="text-xs mb-3" style={{ color: C.textDim }}>内訳（{viewLabel}）</div>
        {visibleGrouped.map((g) => (<div key={g.name} className="flex items-center gap-2 mb-1.5"><span style={{ width: 10, height: 10, borderRadius: 2, background: colorForView(view, g.name), flexShrink: 0 }} /><span className="text-xs shrink-0" style={{ width: 168, color: C.textMuted, whiteSpace: "nowrap", overflow: "visible" }}>{view === "owner" ? ownerDisplayLabel(g.name) : g.name}{view === "owner" && ownerDates[g.name] && <span className="mono text-[10px] ml-1.5" title={`最終更新：${fmtDateSlash(ownerDates[g.name])}`} style={{ color: C.textDim }}>{fmtUpdatedShort(ownerDates[g.name])}</span>}</span><div className="flex-1 h-2 rounded-full" style={{ background: C.panel2 }}><div className="h-2 rounded-full" style={{ width: `${(g.value / total) * 100}%`, background: colorForView(view, g.name) }} /></div><span className="mono text-xs w-14 text-right shrink-0">{((g.value / total) * 100).toFixed(1)}%</span><span className="mono text-xs w-28 text-right shrink-0" style={{ color: C.textMuted }}>¥{g.value.toLocaleString()}</span></div>))}
        {hasMore && (
          <button onClick={() => setShowAllBreakdown((v) => !v)} className="text-[11px] mt-1 flex items-center gap-1" style={{ color: C.textMuted, background: "transparent", border: "none", cursor: "pointer" }}>
            {showAllBreakdown ? "▲ 閉じる" : `▼ もっと見る（他${grouped.length - BREAKDOWN_COLLAPSE_LIMIT}件）`}
          </button>
        )}
      </div>
      <BrokerSummaryCards summaries={Object.values(brokerSummaries).filter((s) => holdings.some((h) => h.broker === s.broker))} />
      <div className="text-xs mb-2" style={{ color: C.textDim }}>保有銘柄一覧（列見出しクリックでソート・カテゴリー/ランク/口座主は変更可・右端の🗑で削除）</div>
      <SortableTable columns={columns} rows={rows} defaultSortKey="amount" onEditCell={(row, key, value) => onEditHolding && onEditHolding(row.id, key === "fxExposure" ? "fxManual" : key, value)} onDeleteRow={(row) => onDeleteHolding && onDeleteHolding(row.id)} />
    </div>
  );
}

// 証券会社スクショ取込で保存した口座サマリー（iDeCoの資産評価額・評価損益・運用利回り・リスク）。表示する項目があるものだけ出す。
const fmtSignedYen = (v) => `${v >= 0 ? "+" : "−"}¥${Math.round(Math.abs(v)).toLocaleString()}`;
function BrokerSummaryCards({ summaries }) {
  const list = summaries.filter((s) => s.unrealizedPl != null || s.returnRatePct != null || s.risk);
  if (!list.length) return null;
  return (
    <div className="mb-6">
      <div className="text-xs mb-2" style={{ color: C.textDim }}>口座サマリー（スクショ取込）</div>
      <div className="flex flex-col gap-2">
        {list.map((s) => (
          <div key={s.broker} className="rounded p-2 text-xs" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
            <div className="flex items-center gap-1.5 mb-1"><span style={{ width: 8, height: 8, borderRadius: 2, background: OWNER_COLORS[s.label] ?? C.textDim, display: "inline-block" }} /><b>{s.label}</b><span className="text-[10px]" style={{ color: C.textDim }}>{s.asOf ? `${fmtDateSlash(s.asOf)} 時点` : `${new Date(s.importedAt).toLocaleDateString("ja-JP")} 取込`}</span></div>
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 mono">
              <span>資産評価額 <b>¥{Math.round(s.screenTotal ?? s.totalValue).toLocaleString()}</b></span>
              {s.costBasis != null && <span>取得価額 ¥{Math.round(s.costBasis).toLocaleString()}</span>}
              {s.unrealizedPl != null && <span style={{ color: s.unrealizedPl >= 0 ? C.teal : C.rust }}>評価損益 {fmtSignedYen(s.unrealizedPl)}</span>}
              {s.returnRatePct != null && <span>運用利回り（当初から） {s.returnRatePct.toFixed(2)}%</span>}
              {s.risk && <span>リスク {s.risk}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ETF・投資信託を構成銘柄まで分解し、個別直接保有分と合算した「実質保有額」でランキング表示する。
// 行クリックで「どのファンド経由でいくら」の内訳を展開する。構成データ未整備のファンドは下部に別掲する。
function RealHoldingsRankingContent({ holdings }) {
  const result = useMemo(() => computeRealHoldingsRanking(holdings), [holdings]);
  const [expandedKey, setExpandedKey] = useState(null);
  return (
    <div>
      <div className="text-[11px] mb-4 leading-relaxed" style={{ color: C.textDim }}>
        ETF・投資信託を構成銘柄まで分解し、個別直接保有分と合算した実質保有額のランキングです。構成比率は{result.asOf}時点の概算値（{result.source}）。{result.note}
      </div>
      <div className="flex flex-col gap-1">
        {result.ranking.map((r, i) => {
          const isOpen = expandedKey === r.key;
          const sortedBreakdown = [...r.breakdown].sort((a, b) => b.amount - a.amount);
          return (
            <div key={r.key} className="rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
              <button onClick={() => setExpandedKey(isOpen ? null : r.key)} className="w-full flex flex-col gap-1 px-3 py-2 text-left md:flex-row md:items-center md:gap-2" style={{ background: "transparent", border: "none", cursor: "pointer" }}>
                <div className="flex items-center gap-2 min-w-0 md:flex-1">
                  <span className="mono text-[10px] w-5 text-right shrink-0" style={{ color: C.textDim }}>{i + 1}</span>
                  <span className="text-xs font-medium min-w-0 truncate">{r.displayName}{r.ticker && <span className="ml-1 mono" style={{ color: C.textDim }}>({r.ticker})</span>}</span>
                </div>
                <div className="flex items-center justify-end gap-2 shrink-0 pl-7 md:pl-0">
                  <span className="mono text-xs shrink-0 text-right" style={{ width: 96 }}>¥{r.total.toLocaleString()}</span>
                  <span className="mono text-xs shrink-0 text-right" style={{ width: 48, color: C.teal }}>{r.pct}%</span>
                  <ChevronRight size={13} style={{ transform: isOpen ? "rotate(90deg)" : "none", transition: "transform 0.15s", color: C.textDim, flexShrink: 0 }} />
                </div>
              </button>
              {isOpen && (
                <div className="px-3 pb-2 pt-1 flex flex-col gap-1" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
                  {sortedBreakdown.map((b, bi) => (
                    <div key={bi} className="flex items-center justify-between gap-2 text-[11px]" style={{ color: C.textMuted }}>
                      <span className="truncate">{b.fundLabel ? `${b.via}（${b.fundLabel}）経由` : `${b.via}（直接保有）`}</span>
                      <span className="mono shrink-0">¥{Math.round(b.amount).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {result.unmatched.length > 0 && (
        <div className="mt-5">
          <div className="text-xs font-semibold mb-1.5" style={{ color: C.textDim }}>未対応（構成比率データなし・分解せずそのまま1銘柄として計上）</div>
          <div className="flex flex-col gap-1">
            {result.unmatched.map((u) => (
              <div key={u.name} className="flex items-center justify-between gap-2 text-[11px] px-3 py-1.5 rounded" style={{ background: C.panel2, color: C.textMuted }}>
                <span className="truncate">{u.name}<span className="ml-1" style={{ color: C.textDim }}>（{u.category}）</span></span>
                <span className="mono shrink-0">¥{Math.round(u.amount).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const AXIS_TICKS = [0, 20, 40, 60, 80, 100];
// A〜Eの100%積み上げバー（目標行・現状行で共通）。titleOf(cat, v) で各セグメントのツールチップを作る。
function AllocationBar({ values, outlineColor, titleOf }) {
  return (
    <div className="flex-1 relative flex rounded overflow-hidden h-11 md:h-[22px]" style={{ background: C.panel2, outline: outlineColor ? `1.5px solid ${outlineColor}` : "none", outlineOffset: 1 }}>
      {AXIS_TICKS.slice(1, -1).map((t) => (<div key={t} className="absolute top-0 bottom-0" style={{ left: `${t}%`, width: 1, background: C.borderSoft, opacity: 0.6 }} />))}
      {CATS.map((cat) => {
        const v = values[cat];
        return (
          <div key={cat} title={titleOf(cat, v)} className="flex items-center justify-center mono font-semibold" style={{ width: `${v}%`, background: rankColor(cat), color: C.bg }}>
            {/* PC幅：従来通り横一列（8%未満は省略） */}
            <span className="hidden md:inline" style={{ fontSize: 10 }}>{v >= 8 ? `${cat} ${v}%` : ""}</span>
            {/* スマホ幅：5%未満は省略、狭い区間はラベルを縦2行に分けて幅を節約 */}
            <span className="md:hidden leading-tight" style={{ fontSize: v >= 12 ? 10 : 9 }}>
              {v < 5 ? "" : v < 12 ? (
                <span className="flex flex-col items-center">
                  <span>{cat}</span>
                  <span>{v}%</span>
                </span>
              ) : `${cat} ${v}%`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// 最上段に「現状」行（実際のA〜E構成比＋VOOのDD）を出し、現在のDDに対応する目標行（既存の「←現在」行＝A〜E配分乖離・リバランス提案と同じ行）との差を添える。
// currentDD は DEPTH GAUGE と同じ d.currentDD、actualHoldings は「A〜E配分乖離」と同じ合算済み保有データ（combinedHoldings）。
function DDTableContent({ modelRow, modelRows = MODEL_ROWS, holdings, actualHoldings = holdings, currentDD, asOfLabel, lastSyncedLabel }) {
  const rankLabels = useMemo(() => rankCategoryLabels(actualHoldings), [actualHoldings]);
  const actualAmounts = useMemo(() => amountsByClass(actualHoldings), [actualHoldings]);
  const actualPct = useMemo(() => largestRemainderPercent(actualAmounts), [actualAmounts]);
  const actualTotal = CATS.reduce((sum, c) => sum + actualAmounts[c], 0);
  const diff = actualPct ? allocationDiff(actualPct, modelRow) : null;
  const longDD = ddLabel(currentDD) ?? "VOO DD —", shortDD = ddLabel(currentDD, true) ?? "—";
  const rowTitle = [`VOOのDD：${longDD.replace("VOO ", "")}`, asOfLabel ? `資産データ基準日：${asOfLabel}` : null, lastSyncedLabel ? `最終同期：${lastSyncedLabel}` : null].filter(Boolean).join("\n");
  const actualTitle = (cat, v) => {
    const tops = topHoldingsByClass(actualHoldings, cat, 3).map((h) => `・${h.name} ¥${Math.round(h.amount).toLocaleString()}`);
    return [`${cat}（${rankLabels[cat]}）：${v}%　¥${Math.round(actualAmounts[cat]).toLocaleString()}`, `目標（${modelRow.label}）：${modelRow[cat]}%（${diff[cat] > 0 ? "+" : ""}${diff[cat]}pt）`, ...(tops.length ? ["主な銘柄：", ...tops] : [])].join("\n");
  };
  return (
    <div>
      <div className="flex items-center gap-4 mb-4 flex-wrap">
        {CATS.map((cat) => (
          <div key={cat} className="flex items-center gap-1.5 text-[11px]">
            <span style={{ width: 10, height: 10, borderRadius: 2, background: rankColor(cat), flexShrink: 0 }} />
            <span style={{ color: C.textMuted }}>{cat}（{rankLabels[cat]}）</span>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 mb-1">
        <div className="hidden md:block" style={{ width: 96, flexShrink: 0 }} />
        <div className="flex-1 relative" style={{ height: 14 }}>
          {AXIS_TICKS.map((t) => (
            <span key={t} className="absolute mono text-[9px]" style={{ left: `${t}%`, top: 0, transform: t === 100 ? "translateX(-100%)" : t === 0 ? "translateX(0)" : "translateX(-50%)", color: C.textDim }}>{t}%</span>
          ))}
        </div>
      </div>

      {/* 現状行：背景と区切り線で目標行と区別する */}
      <div className="rounded px-2 py-2 mb-3 -mx-2" style={{ background: "rgba(217,162,75,0.07)", borderBottom: `1px solid ${C.border}` }}>
        <div className="flex flex-col gap-1 md:flex-row md:items-center md:gap-3">
          <div className="mono shrink-0 whitespace-nowrap md:w-24 md:text-right leading-tight" title={rowTitle}>
            <span className="text-xs font-bold" style={{ color: C.amber }}>現状</span>
            <span className="md:hidden text-[10px] ml-2" style={{ color: C.textMuted }}>VOO {shortDD}</span>
            <div className="hidden md:block text-[10px]" style={{ color: C.textMuted }}>{longDD}</div>
          </div>
          {actualPct ? (
            <AllocationBar values={actualPct} outlineColor={C.amber} titleOf={actualTitle} />
          ) : (
            <div className="flex-1 flex items-center rounded h-11 md:h-[22px] px-3 text-[11px]" style={{ background: C.panel2, color: C.textDim }}>資産データ未登録</div>
          )}
        </div>
        {diff && (
          <div className="flex items-center gap-3 mt-1 md:pl-[108px] flex-wrap mono text-[10px]" style={{ color: C.textMuted }}>
            <span style={{ color: C.textDim }}>対応目標（{modelRow.label}）との差</span>
            {CATS.map((cat) => {
              const v = diff[cat], strong = Math.abs(v) >= 2;
              return <span key={cat} style={{ color: strong ? rankColor(cat) : C.textMuted, fontWeight: strong ? 700 : 400 }}>{cat} {v > 0 ? `+${v}pt` : v < 0 ? `−${Math.abs(v)}pt` : "0"}</span>;
            })}
            <span style={{ color: C.textDim }}>（合計 ¥{Math.round(actualTotal).toLocaleString()}）</span>
          </div>
        )}
      </div>

      {modelRows.map((r) => {
        const isCurrent = r.label === modelRow.label;
        return (
          <div key={r.label} className="flex flex-col gap-1 mb-3 md:flex-row md:items-center md:gap-3 md:mb-1.5">
            <div className="mono text-xs md:text-right shrink-0 whitespace-nowrap md:w-24" style={{ color: isCurrent ? C.teal : C.textMuted, fontWeight: isCurrent ? 700 : 400 }}>
              {r.label}{isCurrent && " ←現在"}
            </div>
            <AllocationBar values={r} outlineColor={isCurrent ? C.teal : null} titleOf={(cat, v) => `${cat}（${rankLabels[cat]}）: ${v}%${actualPct ? `（現状 ${actualPct[cat]}%）` : ""}`} />
          </div>
        );
      })}
      <div className="text-[10px] mt-3" style={{ color: C.textDim }}>各行は横棒の合計が100%（A〜Eの構成比の目安）。最上段の「現状」は保有データの実際の構成比（合計100%に端数調整）で、「←現在」はVOOの現在のDDが到達している行（A〜E配分乖離・リバランス提案と同じ基準）です。バーにマウスを乗せると各セグメントの詳細を確認できます。</div>
    </div>
  );
}

// 管理者向けデバッグビュー：動的配分モデルの元になっているバックテスト統計（読み込み済みトラックレコードから
// その都度算出される値）と、固定のポリシー定数を並べて確認できるようにする。CSVを差し替えて統計値が
// 実際に変化する（＝ハードコードされていない）ことをここで目視確認できる。
function DebugSectionTitle({ children }) { return <div className="text-xs font-semibold mt-4 mb-2" style={{ color: C.text }}>{children}</div>; }
function ModelDebugContent({ d, dQqq, qqqAmplification }) {
  const tr = d.trackRecord;
  const currentQqqRatio = (dQqq && d.currentDD < 0) ? Number((dQqq.currentDD / d.currentDD).toFixed(2)) : null;
  return (
    <div className="text-xs" style={{ color: C.textMuted }}>
      <div style={{ color: C.textDim }}>読み込み済みトラックレコード: 約{tr.totalYears.toFixed(0)}年・完了エピソードn={tr.n}件。以下は全てこのデータから都度再計算された値。</div>

      <DebugSectionTitle>①DD到達水準別「押し目買い効率」カーブ（フォワードリターン平均÷標準偏差）</DebugSectionTitle>
      <div className="overflow-x-auto">
        <table className="mono text-[10px]" style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr style={{ color: C.textDim }}>
            <th className="text-right pr-3">水準</th><th className="text-right pr-3">イベント数</th>
            {FORWARD_RETURN_HORIZONS.map((h) => <th key={h.label} className="text-right pr-3">{h.label}(n/効率)</th>)}
            <th className="text-right">効率スコア</th>
          </tr></thead>
          <tbody>
            {tr.milestoneEfficiency.map((e) => (
              <tr key={e.level} style={{ borderTop: `1px solid ${C.borderSoft}` }}>
                <td className="text-right pr-3">{e.level}%</td>
                <td className="text-right pr-3">{e.eventCount}</td>
                {e.horizons.map((h) => <td key={h.label} className="text-right pr-3">{h.n}/{h.efficiency ?? "—"}</td>)}
                <td className="text-right font-semibold" style={{ color: C.teal }}>{e.efficiencyScore ?? "算出不可"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <DebugSectionTitle>①区間ウェイト（DD-3%→DD-50%の配分再構成に使用する区間終端の効率スコア。信頼度シュリンケージ後の値を使用）</DebugSectionTitle>
      <div className="mono text-[10px]">
        {tr.dynamicModelWeights.map((w) => (
          <div key={w.label}>{w.label}（{w.v}%）: 生スコア {w.efficiencyScore ?? "算出不可"} → シュリンケージ後 {w.shrunkScore} → 重み {w.weight.toFixed(3)}（全体比{((w.weight / tr.dynamicModelWeights.reduce((s, x) => s + x.weight, 0)) * 100).toFixed(1)}%）</div>
        ))}
      </div>

      <DebugSectionTitle>動的モデル vs 固定モデル（A〜E目標配分の比較）</DebugSectionTitle>
      <div className="overflow-x-auto">
        <table className="mono text-[10px]" style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr style={{ color: C.textDim }}><th className="text-right pr-3">節目</th>{CATS.map((c) => <th key={c} className="text-right pr-3">{c}（動的/固定）</th>)}</tr></thead>
          <tbody>
            {tr.dynamicModelRows.map((dyn) => {
              const stat = MODEL_ROWS.find((r) => r.label === dyn.label);
              return (
                <tr key={dyn.label} style={{ borderTop: `1px solid ${C.borderSoft}` }}>
                  <td className="text-right pr-3">{dyn.label}</td>
                  {CATS.map((c) => (
                    <td key={c} className="text-right pr-3" style={{ color: dyn[c] !== stat[c] ? C.amber : undefined }}>{dyn[c]}/{stat[c]}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <DebugSectionTitle>③DD-3%圏「複数回出入り」統計（動的算出）</DebugSectionTitle>
      <div className="mono text-[10px]">
        <div>全体n={tr.dd3EntryStats.n}・複数回出入り率{tr.dd3EntryStats.overallRate ?? "算出不可"}%・相関（回数×最終DD）{tr.dd3EntryStats.correlations.entriesVsFinalDD}・相関（回数×期間）{tr.dd3EntryStats.correlations.entriesVsDuration}</div>
        {tr.dd3EntryStats.stats.map((s) => (
          <div key={s.entries}>{s.entries >= 5 ? "5回以上" : `${s.entries}回`}: n={s.n} 最終DD中央値{s.finalDDMedian}% 平均期間{s.avgDurationDays}日 DD-15%以上{s.crash15Rate}%{s.lowSample ? "（参考値）" : ""}</div>
        ))}
      </div>

      <DebugSectionTitle>④QQQ増幅率</DebugSectionTitle>
      <div className="mono text-[10px]">
        <div>平時の中央値（動的算出）: {qqqAmplification?.medianRatio ?? "QQQデータ未取り込み"}{qqqAmplification?.n ? `（n=${qqqAmplification.n}エピソード）` : ""}</div>
        <div>現在の増幅率: {currentQqqRatio ?? "算出不可"}{currentQqqRatio !== null && qqqAmplification?.medianRatio ? `（中央値の${(currentQqqRatio / qqqAmplification.medianRatio).toFixed(1)}倍）` : ""}</div>
      </div>

      <DebugSectionTitle>ポリシー定数（バックテスト結果ではなく、方針として固定で管理している値）</DebugSectionTitle>
      <div className="mono text-[10px]">
        <div>EFFICIENCY_FLOOR（効率ウェイトの下限）: {EFFICIENCY_FLOOR}</div>
        <div>SPEED_MODIFIER: {Object.entries(SPEED_MODIFIER).map(([k, v]) => `${k}=${v}`).join(" / ")}</div>
        <div>ENTRY_COUNT_MODIFIER: {Object.entries(ENTRY_COUNT_MODIFIER).map(([k, v]) => `${k}=${v}`).join(" / ")}</div>
        <div>QQQ_AMPLIFICATION_ALERT_MULTIPLIER（中央値の何倍で警戒）: {QQQ_AMPLIFICATION_ALERT_MULTIPLIER}</div>
        <div>QQQ_MODIFIER_FACTOR（警戒時の抑制係数）: {QQQ_MODIFIER_FACTOR}</div>
      </div>
      <div className="text-[10px] mt-3" style={{ color: C.textDim }}>{ANALYSIS_DISCLAIMER}</div>
    </div>
  );
}

function RankHoldingsContent({ rank, holdings, onEditHolding, onDeleteHolding }) {
  const items = holdings.filter((h) => h.rank === rank);
  const total = items.reduce((s, h) => s + h.amount, 0);
  const rankLabel = useMemo(() => rankCategoryLabels(holdings)[rank], [holdings, rank]);
  const rows = items.map((h) => ({ ...h, share: (h.amount / total) * 100 }));
  const columns = [
    { key: "name", label: "銘柄" },
    { key: "category", label: "カテゴリー", editable: true, options: CATEGORIES },
    { key: "account", label: "口座" },
    { key: "owner", label: "口座主", editable: true, options: OWNER_OPTIONS },
    { key: "rank", label: "ランク", editable: true, options: CATS },
    { key: "amount", label: "金額", align: "right", format: (v) => `¥${v.toLocaleString()}` },
    { key: "share", label: "構成比", align: "right", format: (v) => `${v.toFixed(1)}%` },
  ];
  return (<div><div className="text-xs mb-3" style={{ color: C.textDim }}>{rank}（{rankLabel}） 合計 ¥{total.toLocaleString()}　（列見出しクリックでソート・カテゴリー/ランク/口座主は変更可・右端の🗑で削除）</div><SortableTable columns={columns} rows={rows} defaultSortKey="amount" onEditCell={(row, key, value) => onEditHolding && onEditHolding(row.id, key, value)} onDeleteRow={(row) => onDeleteHolding && onDeleteHolding(row.id)} /></div>);
}

// Customized経由でxAxisMap/yAxisMapの実スケール関数を受け取り、Line等と同じチャート内に描画されるReact要素として振る舞う必要があるため、
// ResponsiveContainerの直接の子として渡す（widthValueがResponsiveContainerから自動注入される）。
// メインの暴落＝赤、追加1＝白（細）、追加2＝グレー（細）、現在＝グリーン（通常表示のATH/評価額ラインと同色）。点線は使用しない。
const COMPARE_COLORS = [C.white, C.gray];
// qqq：選択した過去局面と同じ期間のNasdaq（QQQ）のDD%推移（buildQqqCrashCurveの戻り値＋crash）。非表示・データ範囲外の場合はnull。
// gold：選択した過去局面と同じ期間のゴールドの騰落率（buildGoldCrashCurveの戻り値＋crash）。非表示・データ範囲外の場合はnull。
// GOLDは補助的な参考情報として半透明の線で描き、価格（$）をDD%軸のさらに右の専用軸で読ませる。
// hiddenLines：凡例の色見本クリックで非表示にした系列（main＝メインの暴落、current＝SP500現在。追加1/2・QQQ・GOLDは呼び出し側で除いて渡す）。
// compareCrashesの各要素はlineColor（追加1＝白／追加2＝グレー）を持つ。
function CrashDetailChart({ crash, compareCrashes = [], daysSinceATH, currentDD, currentEpisodeCurve, qqq = null, gold = null, hiddenLines = {}, annotationPoints, ddTicks, maxDay, width, height }) {
  const showMain = !hiddenLines.main, showCurrent = !hiddenLines.current;
  // ニュースの吹き出し表示中は標準Tooltip（経過日数のポップアップ）と重なるため非表示にする。
  const [newsHover, setNewsHover] = useState(false);
  const nameFor = (id) => {
    if (id === "current") return "VOO（現在）";
    if (id === "qqq") return `Nasdaq（QQQ・${crashDisplayName(qqq.crash)}）`;
    if (id === "gold") return `GOLD（${crashDisplayName(gold.crash)}）`;
    if (id === crash.id) return crashDisplayName(crash);
    const found = compareCrashes.find((c) => c.id === id);
    return found ? crashDisplayName(found) : id;
  };
  return (
    <LineChart width={width} height={height} margin={{ top: 34, right: 20, left: 0, bottom: 28 }}>
      <CartesianGrid stroke={C.borderSoft} vertical={false} />
      <XAxis dataKey="day" type="number" domain={[0, maxDay ?? crash.recoveryDay]} allowDuplicatedCategory={false} tick={{ fill: C.textDim, fontSize: 10 }} axisLine={{ stroke: C.border }} tickLine={false} label={{ value: "経過日数（ATH起点、左端=ATH・右端=次のATH）", position: "bottom", offset: 4, fill: C.textDim, fontSize: 10 }} />
      <YAxis domain={[ddTicks[ddTicks.length - 1], 2]} ticks={ddTicks} tick={{ fill: C.textDim, fontSize: 10 }} axisLine={false} tickLine={false} width={48} tickFormatter={(v) => `${v}%`} label={{ value: "DD%", angle: -90, position: "insideLeft", fill: C.textDim, fontSize: 10 }} />
      {gold && <YAxis yAxisId="gold" orientation="right" domain={["auto", "auto"]} tick={{ fill: C.gold, fillOpacity: 0.75, fontSize: 10 }} tickFormatter={(v) => `$${Math.round(v).toLocaleString()}`} axisLine={false} tickLine={false} width={56} label={{ value: "GOLD（$）", angle: 90, position: "insideRight", fill: C.gold, fillOpacity: 0.75, fontSize: 10 }} />}
      <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 12 }} formatter={(v, n) => [n === "gold" ? `$${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : `${v}%`, nameFor(n)]} wrapperStyle={newsHover ? { visibility: "hidden" } : undefined} />
      <ReferenceLine y={-3} stroke={C.amber} strokeDasharray="4 3" strokeWidth={1.3} label={{ value: "-3%", position: "left", fill: C.amber, fontSize: 9 }} />
      <ReferenceLine y={-5} stroke={C.amber} strokeDasharray="4 3" strokeWidth={1.3} label={{ value: "-5%", position: "left", fill: C.amber, fontSize: 9 }} />
      {showMain && <ReferenceLine x={crash.troughDay} stroke={C.borderSoft} strokeDasharray="2 3" label={{ value: "底値", fill: C.textDim, fontSize: 9, position: "insideTopLeft" }} />}
      {showCurrent && <ReferenceLine x={daysSinceATH} stroke={C.teal} strokeDasharray="2 3" label={{ value: "現在", fill: C.teal, fontSize: 9, position: "insideTopRight" }} />}
      {showMain && <Line data={crash.curve} dataKey="dd" type="monotone" stroke={C.rust} strokeWidth={1.8} dot={false} isAnimationActive={false} name={crash.id} />}
      {compareCrashes.map((c, i) => (
        <Line key={c.id} data={c.curve} dataKey="dd" type="monotone" stroke={c.lineColor ?? COMPARE_COLORS[i] ?? C.gray} strokeWidth={0.8} dot={false} isAnimationActive={false} name={c.id} />
      ))}
      {gold && <Line yAxisId="gold" data={gold.curve} dataKey="price" type="monotone" stroke={C.gold} strokeOpacity={GOLD_LINE_OPACITY} strokeWidth={1.6} dot={false} isAnimationActive={false} connectNulls={false} name="gold" />}
      {qqq && <Line data={qqq.curve} dataKey="dd" type="monotone" stroke={C.violet} strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls={false} name="qqq" />}
      {showCurrent && <Line data={currentEpisodeCurve} dataKey="dd" type="monotone" stroke={C.teal} strokeWidth={2.6} dot={false} isAnimationActive={false} connectNulls={false} name="current" />}
      {showMain && <ReferenceDot x={crash.troughDay} y={crash.maxDD} r={4} fill={C.rust} stroke={C.bg} strokeWidth={2} />}
      {compareCrashes.map((c, i) => (
        <ReferenceDot key={c.id} x={c.troughDay} y={c.maxDD} r={3.5} fill={c.lineColor ?? COMPARE_COLORS[i] ?? C.gray} stroke={C.bg} strokeWidth={1.5} />
      ))}
      {qqq && <ReferenceDot x={qqq.troughDay} y={qqq.maxDD} r={3.5} fill={C.violet} stroke={C.bg} strokeWidth={1.5} />}
      {showCurrent && <ReferenceDot x={daysSinceATH} y={currentDD} r={4.5} fill={C.teal} stroke={C.bg} strokeWidth={2} />}
      {showMain && annotationPoints.length > 0 && <Customized component={<CrashEventMarkers points={annotationPoints} chartWidth={width} onHoverChange={setNewsHover} />} />}
    </LineChart>
  );
}
// 暴落比較のRSI（14日）：上の比較チャートと同じ経過日数の横軸で、メインの暴落・追加1/2・現在のRSIを重ねる。
// 70以上＝買われすぎ・30以下＝売られすぎの帯。左右の軸の幅を上のチャートとそろえて、日数の位置を合わせる。
function CrashRsiChart({ crash, compareCrashes = [], currentEpisodeCurve, hiddenLines = {}, maxDay, rightAxisW = 0, width, height }) {
  const names = { main: crashDisplayName(crash), current: "VOO（現在）" };
  compareCrashes.forEach((c) => { names[c.id] = crashDisplayName(c); });
  return (
    <LineChart width={width} height={height} margin={{ top: 6, right: 20, left: 0, bottom: 4 }}>
      <CartesianGrid stroke={C.borderSoft} vertical={false} />
      <XAxis dataKey="day" type="number" domain={[0, maxDay ?? crash.recoveryDay]} allowDuplicatedCategory={false} tick={{ fill: C.textDim, fontSize: 9 }} axisLine={{ stroke: C.border }} tickLine={false} height={16} />
      <YAxis domain={[0, 100]} ticks={[30, 50, 70]} interval={0} tick={{ fill: C.violet, fontSize: 9 }} axisLine={false} tickLine={false} width={48} label={{ value: "RSI", angle: -90, position: "insideLeft", fill: C.violet, fontSize: 10 }} />
      {rightAxisW > 0 && <YAxis yAxisId="pad" orientation="right" tick={false} axisLine={false} tickLine={false} width={rightAxisW} />}
      <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 12 }} labelFormatter={(v) => `ATHから${v}日目`} formatter={(v, n) => [Number(v).toFixed(1), `RSI ${names[n] ?? n}`]} />
      <ReferenceArea y1={70} y2={100} fill={C.rust} fillOpacity={0.07} />
      <ReferenceArea y1={0} y2={30} fill={C.teal} fillOpacity={0.07} />
      <ReferenceLine y={70} stroke={C.rust} strokeDasharray="4 3" strokeWidth={1.1} label={{ value: "70 買われすぎ", position: "insideBottomRight", fill: C.rust, fontSize: 9 }} />
      <ReferenceLine y={30} stroke={C.teal} strokeDasharray="4 3" strokeWidth={1.1} label={{ value: "30 売られすぎ", position: "insideTopRight", fill: C.teal, fontSize: 9 }} />
      {/* 現在（緑）は半透明で下に描き、重なった部分でも過去の暴落のRSIが見えるようにする */}
      {!hiddenLines.current && <Line data={currentEpisodeCurve} dataKey="rsi" type="monotone" stroke={C.teal} strokeOpacity={0.5} strokeWidth={2.2} dot={false} isAnimationActive={false} connectNulls name="current" />}
      {!hiddenLines.main && <Line data={crash.curve} dataKey="rsi" type="monotone" stroke={C.rust} strokeWidth={1.4} dot={false} isAnimationActive={false} connectNulls name="main" />}
      {compareCrashes.map((c, i) => <Line key={c.id} data={c.curve} dataKey="rsi" type="monotone" stroke={c.lineColor ?? COMPARE_COLORS[i] ?? C.gray} strokeWidth={0.8} dot={false} isAnimationActive={false} connectNulls name={c.id} />)}
    </LineChart>
  );
}
// 暴落の拡大画面の凡例の色見本。クリックでその系列の表示/非表示を切り替える（非表示中は枠線だけの□）。
// disabled：プルダウンで「選択しない」になっていて切り替える線が無いとき。
function LineSwatch({ color, hidden, onToggle, disabled = false }) {
  return (
    <button type="button" onClick={onToggle} disabled={disabled} title={disabled ? undefined : hidden ? "クリックで表示" : "クリックで非表示"} aria-pressed={!hidden}
      style={{ width: 11, height: 11, borderRadius: 2, flexShrink: 0, padding: 0, background: hidden || disabled ? "transparent" : color, border: `1.5px solid ${color}`, opacity: disabled ? 0.35 : 1, cursor: disabled ? "default" : "pointer" }} />
  );
}
function CrashModalContent({ crash, daysSinceATH, currentDD, currentEpisodeCurve, qqqFull = null, goldFull = null, allCrashes, onJump }) {
  const [showDetail, setShowDetail] = useState(false);
  // 凡例の色見本クリックで非表示にした系列（main・compare1・compare2・current・qqq・gold）。プルダウンの選択は保ったまま線だけ隠す。
  const [hiddenLines, setHiddenLines] = useState({});
  const toggleLine = (key) => setHiddenLines((prev) => ({ ...prev, [key]: !prev[key] }));
  const rowStyle = (key) => (hiddenLines[key] ? { opacity: 0.5 } : undefined);
  // Nasdaq（QQQ）：選択した過去局面（SP500のATH日〜回復日）と同じ期間のQQQのDD%推移を重ねる。
  // 既定はメインの暴落と同じ期間で、追加1/追加2と同じプルダウンで別の局面の期間や「選択しない」（非表示）を選べる。
  const [qqqCrashId, setQqqCrashId] = useState(crash.id);
  const qqqOptions = useMemo(() => (qqqFull?.length && allCrashes ? allCrashes.filter((c) => buildQqqCrashCurve(c, qqqFull)) : []), [allCrashes, qqqFull]);
  const qqq = useMemo(() => {
    const target = qqqOptions.find((c) => c.id === qqqCrashId);
    const res = target ? buildQqqCrashCurve(target, qqqFull) : null;
    return res ? { ...res, crash: target } : null;
  }, [qqqOptions, qqqCrashId, qqqFull]);
  // GOLD：Nasdaqと同じ仕様で、選択した過去局面と同じ期間のゴールドの騰落率（day=0の終値比）を重ねる。
  const [goldCrashId, setGoldCrashId] = useState(crash.id);
  const goldOptions = useMemo(() => (goldFull?.length && allCrashes ? allCrashes.filter((c) => alignPricesToCrash(c, goldFull)) : []), [allCrashes, goldFull]);
  const gold = useMemo(() => {
    const target = goldOptions.find((c) => c.id === goldCrashId);
    const res = target ? buildGoldCrashCurve(target, goldFull) : null;
    return res ? { ...res, crash: target } : null;
  }, [goldOptions, goldCrashId, goldFull]);
  // 追加比較①②：メインの下落（crash・上部プルダウンで切替）とは別に、もう2つまで下落局面を選んで同時に重ね描きできるようにする。
  const [compareId1, setCompareId1] = useState("");
  const [compareId2, setCompareId2] = useState("");
  // crash.id と重複しうる間（プルダウンのstate更新がuseEffectで反映されるまでの1フレーム）も
  // 重複キーで描画されないよう、選択IDの解決自体でも主要因（crash.id・互いの重複）を除外する。
  const compare1 = useMemo(() => (compareId1 && compareId1 !== crash.id ? allCrashes?.find((c) => c.id === compareId1) ?? null : null), [allCrashes, compareId1, crash.id]);
  const compare2 = useMemo(() => (compareId2 && compareId2 !== crash.id && compareId2 !== compareId1 ? allCrashes?.find((c) => c.id === compareId2) ?? null : null), [allCrashes, compareId2, crash.id, compareId1]);
  const compareCrashes = [compare1, compare2].filter(Boolean);
  // チャートに描く追加1/2（色見本で非表示にしたものを除く）。追加1＝白・追加2＝グレーの色は、片方だけ選択中でも変わらないよう明示する。
  const visibleCompares = [compare1 && !hiddenLines.compare1 && { ...compare1, lineColor: C.white }, compare2 && !hiddenLines.compare2 && { ...compare2, lineColor: C.gray }].filter(Boolean);
  const maxDay = Math.max(crash.recoveryDay, daysSinceATH, ...compareCrashes.map((c) => c.recoveryDay), qqq ? qqq.crash.recoveryDay : 0, gold ? gold.crash.recoveryDay : 0);
  const ddTicks = ddAxisTicksForMaxDrawdown(Math.min(crash.maxDD, ...compareCrashes.map((c) => c.maxDD), qqq ? qqq.maxDD : 0)); // GOLDは専用の右軸のため含めない
  const annotationPoints = useMemo(() => resolveCrashAnnotations(crash), [crash]);
  // RSI：日次終値から計算した値が曲線に入っているとき（以前の保存データ等で無いときは出さない）
  const hasRsi = crash.curve.some((p) => p.rsi != null) || currentEpisodeCurve?.some((p) => p.rsi != null);
  // メインの下落を切り替えたら詳細解説を閉じ、切替先と重複する比較選択はクリアする。
  useEffect(() => {
    setShowDetail(false);
    setCompareId1((id) => (id === crash.id ? "" : id));
    setCompareId2((id) => (id === crash.id ? "" : id));
    setQqqCrashId(crash.id);
    setGoldCrashId(crash.id);
  }, [crash.id]);
  useEffect(() => { if (compareId2 && compareId2 === compareId1) setCompareId2(""); }, [compareId1, compareId2]);
  const compare1Options = allCrashes ? allCrashes.filter((c) => c.id !== crash.id && c.id !== compareId2) : [];
  const compare2Options = allCrashes ? allCrashes.filter((c) => c.id !== crash.id && c.id !== compareId1) : [];
  // 追加1/追加2の「類似設定」ボタン：メインの暴落（crash.id）を除外した中で、現在のDD%推移に類似した順に2位・3位を自動セットする。
  const rankedSimilar = useMemo(() => rankCrashesBySimilarity(currentEpisodeCurve, daysSinceATH, allCrashes ?? [], [crash.id]), [currentEpisodeCurve, daysSinceATH, allCrashes, crash.id]);
  const autoSetCompare1 = () => { if (rankedSimilar[0]) setCompareId1(rankedSimilar[0].crash.id); };
  const autoSetCompare2 = () => { if (rankedSimilar[1]) setCompareId2(rankedSimilar[1].crash.id); };
  const comparisonRow = (c) => {
    const idx = Math.min(daysSinceATH, c.curve.length - 1);
    const ddAtSameDay = c.curve[idx].dd;
    return { c, ddAtSameDay, isDeeper: currentDD < ddAtSameDay };
  };
  const summaryLine = (c) => `${fmtDateSlash(c.start)}（ATH）→ ${fmtDateSlash(c.low)}（${c.isOngoing ? "現時点の底値" : "底値"} DD${c.maxDD}%・${fmtDuration(c.troughDay)}）→ ${c.isOngoing ? "進行中（ATH未回復）" : `${fmtDateSlash(c.athRecoveryDate)}（回復・${fmtDuration(c.recoveryDay - c.troughDay)}）`}`;
  return (
    <div>
      {allCrashes && allCrashes.length > 1 && (
        <div className="flex flex-col gap-1 mb-2">
          <div className="flex items-center gap-2 flex-wrap text-[11px]" style={{ color: C.textDim }}>
            <LineSwatch color={C.rust} hidden={!!hiddenLines.main} onToggle={() => toggleLine("main")} />
            <span style={{ minWidth: 60, ...rowStyle("main") }}>メインの暴落</span>
            <select
              value={crash.id}
              onChange={(e) => { const next = allCrashes.find((c) => c.id === e.target.value); if (next) onJump(next); }}
              className="rounded"
              style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "3px 6px", cursor: "pointer" }}
            >
              {allCrashes.map((c) => (<option key={c.id} value={c.id}>{crashButtonLabel(c)}</option>))}
            </select>
            <span className="mono" style={{ color: C.textMuted }}>{summaryLine(crash)}</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-[11px]" style={{ color: C.textDim }}>
            <LineSwatch color={C.white} hidden={!!hiddenLines.compare1} onToggle={() => toggleLine("compare1")} disabled={!compare1} />
            <span style={{ minWidth: 60, ...rowStyle("compare1") }}>追加1</span>
            <select
              value={compareId1}
              onChange={(e) => setCompareId1(e.target.value)}
              className="rounded"
              style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "3px 6px", cursor: "pointer" }}
            >
              <option value="">選択しない</option>
              {compare1Options.map((c) => (<option key={c.id} value={c.id}>{crashButtonLabel(c)}</option>))}
            </select>
            <button onClick={autoSetCompare1} disabled={!rankedSimilar[0]} className="text-[10px] px-2 py-1 rounded" style={{ color: rankedSimilar[0] ? C.text : C.textMuted, background: C.panel2, border: `1px solid ${C.borderSoft}`, cursor: rankedSimilar[0] ? "pointer" : "not-allowed" }}>類似設定</button>
            {compare1 && <span className="mono" style={{ color: C.textMuted }}>{summaryLine(compare1)}</span>}
          </div>
          <div className="flex items-center gap-2 flex-wrap text-[11px]" style={{ color: C.textDim }}>
            <LineSwatch color={C.gray} hidden={!!hiddenLines.compare2} onToggle={() => toggleLine("compare2")} disabled={!compare2} />
            <span style={{ minWidth: 60, ...rowStyle("compare2") }}>追加2</span>
            <select
              value={compareId2}
              onChange={(e) => setCompareId2(e.target.value)}
              className="rounded"
              style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "3px 6px", cursor: "pointer" }}
            >
              <option value="">選択しない</option>
              {compare2Options.map((c) => (<option key={c.id} value={c.id}>{crashButtonLabel(c)}</option>))}
            </select>
            <button onClick={autoSetCompare2} disabled={!rankedSimilar[1]} className="text-[10px] px-2 py-1 rounded" style={{ color: rankedSimilar[1] ? C.text : C.textMuted, background: C.panel2, border: `1px solid ${C.borderSoft}`, cursor: rankedSimilar[1] ? "pointer" : "not-allowed" }}>類似設定</button>
            {compare2 && <span className="mono" style={{ color: C.textMuted }}>{summaryLine(compare2)}</span>}
          </div>
          <div className="flex items-center gap-2 text-[11px]" style={{ color: C.textDim }}>
            <LineSwatch color={C.teal} hidden={!!hiddenLines.current} onToggle={() => toggleLine("current")} />
            <span style={rowStyle("current")}>VOO 現在（ATH更新から{daysSinceATH}日目・DD{currentDD.toFixed(1)}%）</span>
          </div>
          {hasRsi && (
            <div className="flex items-center gap-2 text-[11px]" style={{ color: C.textDim }}>
              <LineSwatch color={C.textMuted} hidden={!!hiddenLines.rsi} onToggle={() => toggleLine("rsi")} />
              <span style={rowStyle("rsi")}>RSI(14)（下の枠。メインの暴落・追加1/2・現在。70以上＝買われすぎ・30以下＝売られすぎ）</span>
            </div>
          )}
          {qqqFull?.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap text-[11px]" style={{ color: C.textDim }}>
              <LineSwatch color={C.violet} hidden={!!hiddenLines.qqq} onToggle={() => toggleLine("qqq")} disabled={!qqq} />
              <span style={{ minWidth: 60, ...rowStyle("qqq") }}>Nasdaq</span>
              <select
                value={qqq ? qqqCrashId : ""}
                onChange={(e) => setQqqCrashId(e.target.value)}
                className="rounded"
                style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "3px 6px", cursor: "pointer" }}
              >
                <option value="">選択しない</option>
                {qqqOptions.map((c) => (<option key={c.id} value={c.id}>{crashButtonLabel(c)}</option>))}
              </select>
              {qqq
                ? <span className="mono" style={{ color: C.textMuted }}>同期間のQQQ：最大DD{qqq.maxDD}%（{fmtDuration(qqq.troughDay)}で底値）</span>
                : qqqCrashId && <span style={{ color: C.textMuted }}>この局面はQQQのデータ範囲外です</span>}
            </div>
          )}
          {goldFull?.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap text-[11px]" style={{ color: C.textDim }}>
              <LineSwatch color={C.gold} hidden={!!hiddenLines.gold} onToggle={() => toggleLine("gold")} disabled={!gold} />
              <span style={{ minWidth: 60, ...rowStyle("gold") }}>GOLD</span>
              <select
                value={gold ? goldCrashId : ""}
                onChange={(e) => setGoldCrashId(e.target.value)}
                className="rounded"
                style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "3px 6px", cursor: "pointer" }}
              >
                <option value="">選択しない</option>
                {goldOptions.map((c) => (<option key={c.id} value={c.id}>{crashButtonLabel(c)}</option>))}
              </select>
              {gold
                ? <span className="mono" style={{ color: C.textMuted }}>同期間のGOLD騰落率：最高{gold.maxPct > 0 ? "+" : ""}{gold.maxPct}%・最低{gold.minPct > 0 ? "+" : ""}{gold.minPct}%・終点{gold.curve[gold.curve.length - 1].dd > 0 ? "+" : ""}{gold.curve[gold.curve.length - 1].dd.toFixed(1)}%</span>
                : goldCrashId && <span style={{ color: C.textMuted }}>この局面はGOLDのデータ範囲外です</span>}
            </div>
          )}
        </div>
      )}
      <div style={{ height: 460 }} className="mb-2">
        <ResponsiveContainer width="100%" height="100%">
          <CrashDetailChart crash={crash} compareCrashes={visibleCompares} daysSinceATH={daysSinceATH} currentDD={currentDD} currentEpisodeCurve={currentEpisodeCurve} qqq={hiddenLines.qqq ? null : qqq} gold={hiddenLines.gold ? null : gold} hiddenLines={hiddenLines} annotationPoints={annotationPoints} ddTicks={ddTicks} maxDay={maxDay} />
        </ResponsiveContainer>
      </div>
      {hasRsi && !hiddenLines.rsi && (
        <div style={{ height: 150 }} className="mb-2">
          <ResponsiveContainer width="100%" height="100%">
            <CrashRsiChart crash={crash} compareCrashes={visibleCompares} currentEpisodeCurve={currentEpisodeCurve} hiddenLines={hiddenLines} maxDay={maxDay} rightAxisW={gold && !hiddenLines.gold ? 56 : 0} />
          </ResponsiveContainer>
        </div>
      )}
      {annotationPoints.length > 0 && <div className="text-[10px] mb-2" style={{ color: C.textDim }}>● にカーソルを合わせると当時の出来事を表示します。</div>}
      <div className="rounded px-4 py-2 mb-2 text-sm leading-relaxed" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text }}>
        <div>現在はATH更新から{daysSinceATH}日目でDD{currentDD.toFixed(1)}%。</div>
        {[crash, ...compareCrashes].map((c) => {
          // 進行中の局面は現在のSP500そのもの（同じ系列）なので、ペース比較ではなく現時点の底値を示す。
          if (c.isOngoing) return <div key={c.id}>{crashDisplayName(c)}は現在のVOOの局面です（{fmtDateSlash(c.start)}のATHから、{fmtDateSlash(c.low)}に現時点の底値DD{c.maxDD}%）。</div>;
          const { ddAtSameDay, isDeeper } = comparisonRow(c);
          return (
            <div key={c.id}>
              {crashDisplayName(c)}の同じ経過日数時点ではDD{ddAtSameDay}%でした（現状の方が<span style={{ color: isDeeper ? C.rust : C.teal, fontWeight: 700 }}>{isDeeper ? "深い" : "浅い"}</span>ペース）。
            </div>
          );
        })}
        {gold && (() => { const v = gold.curve[Math.min(daysSinceATH, gold.curve.length - 1)].dd; return <div>同じ期間のGOLDは、同じ経過日数時点で<span style={{ color: v >= 0 ? C.teal : C.rust, fontWeight: 700 }}>{v > 0 ? "+" : ""}{v}%</span>（期間中の最高{gold.maxPct > 0 ? "+" : ""}{gold.maxPct}%・最低{gold.minPct > 0 ? "+" : ""}{gold.minPct}%）でした。</div>; })()}
        {qqq && <div>同じ期間のNasdaq（QQQ）は、同じ経過日数時点でDD{qqq.curve[Math.min(daysSinceATH, qqq.curve.length - 1)].dd}%（期間中の最大DD{qqq.maxDD}%）でした。</div>}
      </div>
      {crash.isKnown ? (
        <div>
          <button onClick={() => setShowDetail((v) => !v)} className="text-[11px] mb-2 flex items-center gap-1" style={{ color: C.textMuted, background: "transparent", border: "none", cursor: "pointer" }}>
            {showDetail ? "▲ 詳細解説を閉じる" : "▼ 詳細解説（原因・終息要因・学び）を表示"}
          </button>
          {showDetail && (
            <div className="grid grid-cols-1 gap-4">
              <div><div className="text-[10px] mb-1" style={{ color: C.textDim }}>原因</div><div className="text-sm leading-relaxed" style={{ color: C.textMuted }}>{crash.cause}</div></div>
              {crash.resolution !== "—" && <div><div className="text-[10px] mb-1" style={{ color: C.textDim }}>終息した要因</div><div className="text-sm leading-relaxed" style={{ color: C.textMuted }}>{crash.resolution}</div></div>}
              {crash.lesson !== "—" && <div><div className="text-[10px] mb-1" style={{ color: C.textDim }}>その後の学び</div><div className="text-sm leading-relaxed" style={{ color: C.textMuted }}>{crash.lesson}</div></div>}
            </div>
          )}
        </div>
      ) : (
        <div className="text-[11px]" style={{ color: C.textDim }}>{crash.cause}</div>
      )}
      <div className="mt-2 text-[10px]" style={{ color: C.textDim }}>※ VOO（上場前はSP500指数をVOO換算した長期履歴）の日次終値をもとに算出しています。ATH・底値・回復日の判定は終値ベースです。</div>
    </div>
  );
}

/* ---------------- checkpoint settings (add / edit) ---------------- */
function CheckpointSettingsContent({ checkpoints, onCheckpointChange, holdings }) {
  const total = holdingsTotal(holdings);
  return (
    <div>
      <p className="text-xs mb-5 leading-relaxed" style={{ color: C.textDim }}>
        DD戦略のA〜Eモデルとは別に、任意の基準（最大{CHECKPOINT_SLOTS}件）を保有ポートフォリオに対して評価します。例：「レバレッジETFは全体の5%以内」。
        有効にしたチェックポイントは「現状分析」パネルに表示されます。
      </p>
      {checkpoints.map((cp, i) => {
        const preview = evaluateCheckpoint(cp, holdings, total);
        const options = cp.targetType === "rank" ? CATS : CATEGORIES;
        return (
          <div key={i} className="rounded p-3 mb-3" style={{ background: C.panel2, border: `1px solid ${cp.enabled ? C.teal : C.borderSoft}` }}>
            <div className="flex items-center gap-2 mb-2.5">
              <input type="checkbox" checked={cp.enabled} onChange={(e) => onCheckpointChange(i, "enabled", e.target.checked)} />
              <span className="text-xs font-semibold shrink-0" style={{ color: cp.enabled ? C.teal : C.textDim }}>チェックポイント{i + 1}</span>
              <input
                type="text"
                placeholder="ラベル（任意・例：レバレッジETF）"
                value={cp.label}
                onChange={(e) => onCheckpointChange(i, "label", e.target.value)}
                className="text-xs rounded flex-1"
                style={{ background: C.panel, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "3px 8px" }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 mb-2.5">
              <div className="flex items-center gap-1.5">
                <label className="text-[10px]" style={{ color: C.textDim }}>対象</label>
                <select
                  value={cp.targetType}
                  onChange={(e) => { onCheckpointChange(i, "targetType", e.target.value); onCheckpointChange(i, "targetValues", []); }}
                  className="text-xs rounded"
                  style={{ background: C.panel, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "2px 5px" }}
                >
                  <option value="category">カテゴリー</option>
                  <option value="rank">ランク（A〜E）</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <label className="text-[10px]" style={{ color: C.textDim }}>条件</label>
                <select
                  value={cp.direction}
                  onChange={(e) => onCheckpointChange(i, "direction", e.target.value)}
                  className="text-xs rounded"
                  style={{ background: C.panel, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "2px 5px" }}
                >
                  <option value="max">以内（上限）</option>
                  <option value="min">以上（下限）</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <label className="text-[10px]" style={{ color: C.textDim }}>基準</label>
                <input
                  type="number" min="0" max="100" step="0.5"
                  value={cp.thresholdPct}
                  onChange={(e) => onCheckpointChange(i, "thresholdPct", e.target.value === "" ? "" : parseFloat(e.target.value))}
                  className="text-xs rounded"
                  style={{ background: C.panel, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "3px 6px", width: 60 }}
                />
                <span className="text-[10px]" style={{ color: C.textDim }}>%</span>
              </div>
            </div>

            <label className="text-[10px] block mb-1" style={{ color: C.textDim }}>対象項目（複数選択可）</label>
            <div className="flex flex-wrap gap-x-3 gap-y-1 p-2 rounded" style={{ background: C.panel, border: `1px solid ${C.borderSoft}`, maxHeight: 90, overflowY: "auto" }}>
              {options.map((v) => (
                <label key={v} className="flex items-center gap-1 text-[11px]" style={{ color: C.textMuted, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={cp.targetValues.includes(v)}
                    onChange={(e) => {
                      const next = e.target.checked ? [...cp.targetValues, v] : cp.targetValues.filter((x) => x !== v);
                      onCheckpointChange(i, "targetValues", next);
                    }}
                  />
                  {v}
                </label>
              ))}
            </div>

            {preview && (
              <div className="mt-2 text-[11px] leading-relaxed" style={{ color: preview.ok ? C.teal : C.rust }}>プレビュー：{preview.text}</div>
            )}
            {cp.enabled && !preview && (
              <div className="mt-2 text-[11px]" style={{ color: C.textDim }}>対象項目を選択するとプレビューが表示されます。</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- data input modal ---------------- */
// VOO/QQQ/GOLD単体のデータ管理パネル（CSV一括取り込み・1日分の手動入力・現在のデータ表示・削除）。
const INSTRUMENT_META = {
  voo: { label: "VOO", stooqSymbol: "VOO.US", stooqQuery: "voo.us", columns: "Date,Open,High,Low,Close,Volume" },
  qqq: { label: "QQQ", stooqSymbol: "QQQ.US", stooqQuery: "qqq.us", columns: "Date,Open,High,Low,Close,Volume" },
  gold: { label: "GOLD", stooqSymbol: "XAUUSD（金スポット・ドル建て）", stooqQuery: "xauusd", columns: "Date,Open,High,Low,Close" },
  soxl: { label: "SOXL", stooqSymbol: "SOXL.US", stooqQuery: "soxl.us", columns: "Date,Open,High,Low,Close,Volume" },
};
function InstrumentPanel({ instrument, vooQqqSeries, fileName, fileMsg, onFileChange, manualDate, setManualDate, manualPrice, setManualPrice, onAddManual, onResetField }) {
  const meta = INSTRUMENT_META[instrument];
  const label = meta.label;
  const entries = vooQqqSeries.filter((p) => p[instrument] != null);
  const prevPrice = entries.length ? entries[entries.length - 1][instrument] : null;
  const apiSrcField = instrument === "gold" ? "goldSrc" : instrument === "soxl" ? "soxlSrc" : null;
  return (
    <div>
      <p className="text-sm mb-1 leading-relaxed" style={{ color: C.textMuted }}>Stooqからダウンロードした {meta.stooqSymbol} の日次CSV（{meta.columns}・日付昇順）を選択するか、1日分だけ直接入力してください。</p>
      <p className="text-xs mb-4" style={{ color: C.textDim }}>取得元: https://stooq.com/q/d/l/?s={meta.stooqQuery}&i=d</p>
      {instrument === "gold" && <p className="text-xs mb-4 leading-relaxed" style={{ color: C.textDim }}>GOLDは起動時にTwelve Data（XAU/USD）からも自動取得します（未登録なら2008年以降の全期間、以後は最新値と抜けた日のみ）。CSV取り込み・直接入力した日の値はAPIで上書きされません（CSV/直接入力を優先）。2008年より前の局面と比較するにはCSVを取り込んでください。</p>}
      {instrument === "soxl" && <p className="text-xs mb-4 leading-relaxed" style={{ color: C.textDim }}>SOXLは「データ更新」ボタン（VOO/QQQ/GOLDと同時）でTwelve Dataから当日の終値も自動取得します。CSV取り込み・直接入力した日の値はAPIで上書きされません（CSV/直接入力を優先）。</p>}
      <label className="inline-flex items-center gap-2 text-xs px-3 py-2 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted, cursor: "pointer" }}>
        <Upload size={13} /> {label} CSVを選択
        <input type="file" accept=".csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain,application/octet-stream" onChange={onFileChange} style={{ display: "none" }} />
      </label>
      {fileName && <div className="text-xs mt-2" style={{ color: C.textDim }}>選択中: {fileName}</div>}
      {fileMsg && <div className="text-xs mt-2" style={{ color: C.teal }}>{fileMsg}</div>}

      <div className="mt-8 pt-5" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
        <p className="text-sm mb-4" style={{ color: C.textMuted }}>1日分だけ{label}の終値を直接入力する場合はこちら。既存データに追記・上書きされます。</p>
        <div className="flex items-end gap-3">
          <div><label className="text-[10px] block mb-1" style={{ color: C.textDim }}>日付</label><input type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)} className="text-xs px-2 py-1.5 rounded mono" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text }} /></div>
          <div><label className="text-[10px] block mb-1" style={{ color: C.textDim }}>終値（$）</label><input type="number" step="0.01" value={manualPrice} onChange={(e) => setManualPrice(e.target.value)} placeholder={prevPrice != null ? prevPrice.toFixed(2) : "704.20"} className="text-xs px-2 py-1.5 rounded w-28 mono" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text }} /></div>
          <button onClick={onAddManual} className="text-xs px-4 py-1.5 rounded" style={{ background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>追加</button>
        </div>
      </div>

      <div className="mt-8 pt-4 flex items-center justify-between" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
        <div className="flex items-center gap-2 text-xs" style={{ color: C.textDim }}>
          <Database size={13} />
          <span>現在の{label}データ: {entries.length.toLocaleString()}件{apiSrcField && entries.length > 0 && `（うちAPI自動取得 ${entries.filter((p) => p[apiSrcField] === "api").length.toLocaleString()}件）`}{entries.length > 0 && `・最終日 ${entries[entries.length - 1].date.toLocaleDateString("ja-JP")}`}</span>
        </div>
        <button onClick={onResetField} className="text-xs px-2 py-1 rounded" style={{ color: C.textMuted, background: "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>{label}データを初期化</button>
      </div>
    </div>
  );
}

/* ---------------- 証券会社アプリのスクリーンショット取り込み ---------------- */
// 画像はCloudflare Worker（/api/extract-holdings → Claude Vision）で読み取り、結果は必ずプレビューで確認・修正してから登録する。
// 対応証券会社・登録ルールは lib/brokerImport.ts の BROKERS で管理する。
const WORKER_BASE_URL = STOCK_PRICES_API_URL.replace(/\/api\/stock-prices$/, "");
const WORKER_SYNC_TOKEN = process.env.NEXT_PUBLIC_SYNC_TOKEN || "";
const SCREENSHOT_MAX_EDGE = 2400; // 長辺の上限（px）。スマホのスクショは縦長なので、文字が潰れない程度に縮小して送る
function readImageAsJpegBase64(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, SCREENSHOT_MAX_EDGE / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
      URL.revokeObjectURL(url);
      resolve({ name: file.name, mediaType: "image/jpeg", data: dataUrl.split(",")[1], previewUrl: dataUrl });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${file.name} を画像として読み込めませんでした`)); };
    img.src = url;
  });
}
const numOrNull = (v) => { if (v === "" || v == null) return null; const n = parseFloat(String(v).replace(/[,$¥\s]/g, "")); return Number.isFinite(n) ? n : null; };
const fmtNum = (v, digits = 2) => (v == null ? "" : String(Math.round(v * 10 ** digits) / 10 ** digits));

function BrokerScreenshotImport({ holdings, virtualAggregateLabels, onRegister, brokerSummaries = {} }) {
  const [brokerKey, setBrokerKey] = useState(BROKERS[0].key);
  const broker = brokerByKey(brokerKey);
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [rows, setRows] = useState(null);
  const [notes, setNotes] = useState("");
  const [usdJpy, setUsdJpy] = useState("");
  const [fxSource, setFxSource] = useState(null);
  const [marketRate, setMarketRate] = useState(null); // Twelve Dataから取得した市場レート
  const [accountTotal, setAccountTotal] = useState(null); // 照合に使う口座合計 { account_total, account_total_currency, fromSections }（reconciliationTarget）
  const [sectionTotals, setSectionTotals] = useState([]);
  const [summaryExt, setSummaryExt] = useState(null); // 口座サマリー（評価損益・運用利回り・リスク）と基準日 { summary, as_of, account_total, account_total_currency } // 画面ごとの合計評価額（大和コネクト証券の「株式」「投資信託」など）
  const [doneMsg, setDoneMsg] = useState(null);

  // 円換算に使うUSD/JPY。Worker経由で取得し、取れなければ手入力してもらう。
  useEffect(() => {
    let cancelled = false;
    fetch(`${WORKER_BASE_URL}/api/fx`).then((r) => r.json()).then((j) => {
      if (cancelled || !j?.rate) return;
      setMarketRate(j.rate);
      setUsdJpy(String(Math.round(j.rate * 100) / 100));
      setFxSource(j.timestamp ? new Date(j.timestamp * 1000).toLocaleString("ja-JP") : "取得済み");
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const replacedCount = holdings.filter((h) => h.broker === broker.key || (!h.broker && broker.aggregateNames.includes(h.name))).length;
  const hasVirtualAggregate = broker.aggregateNames.some((n) => virtualAggregateLabels.has(n));

  async function handleFiles(e) {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (!files.length) return;
    setError(null); setDoneMsg(null);
    try {
      const loaded = await Promise.all(files.map(readImageAsJpegBase64));
      setImages((prev) => [...prev, ...loaded].slice(0, 10));
    } catch (err) { setError(err.message); }
  }

  async function handleExtract() {
    if (!images.length) return;
    setLoading(true); setError(null); setDoneMsg(null);
    try {
      const res = await fetch(`${WORKER_BASE_URL}/api/extract-holdings`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Sync-Token": WORKER_SYNC_TOKEN },
        body: JSON.stringify({ broker: broker.key, images: images.map(({ mediaType, data }) => ({ mediaType, data })) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `読み取りに失敗しました（HTTP ${res.status}）`);
      const preview = extractionToPreviewRows(j.extraction, broker);
      if (!preview.length) throw new Error("画像から保有銘柄を読み取れませんでした。保有銘柄一覧が写っているか確認してください。");
      setRows(preview);
      setNotes(j.extraction.notes || "");
      const total = reconciliationTarget(j.extraction);
      setAccountTotal(total);
      setSectionTotals(j.extraction.section_totals || []);
      setSummaryExt({ summary: j.extraction.summary ?? null, as_of: j.extraction.as_of ?? "", account_total: j.extraction.account_total, account_total_currency: j.extraction.account_total_currency });
      const rec = reconcileWithAccountTotal(preview, marketRate, total);
      if (rec && isPlausibleBrokerRate(rec.impliedRate, marketRate)) {
        setUsdJpy(String(Math.round(rec.impliedRate * 10000) / 10000));
        setFxSource(`スクショの純資産から逆算した${broker.label}の換算レート（市場レート ${marketRate ? marketRate.toFixed(2) : "—"}）`);
      }
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  }

  // カテゴリー別のクラス初期値を持つ証券会社（大和コネクト証券）は、カテゴリーを変えたらクラスも初期値に追従させる（クラスは後から個別に変更可）
  const updateRow = (key, field, value) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value, ...(field === "category" && broker.rankByCategory ? { rank: guessBrokerRank(broker, value) } : {}) } : r)));
  const addRow = () => setRows((prev) => {
    const category = broker.defaultCurrency === "JPY" ? "その他ETF・投信（日）" : "個別（米）";
    return [...(prev || []), { key: `manual-${Date.now()}`, include: true, name: "", code: "", costBasis: null, unrealizedPl: null, unrealizedPlPct: null, quantity: null, marketValue: null, currentPrice: null, avgCost: null, valueCurrency: broker.defaultCurrency, category, rank: guessBrokerRank(broker, category) }];
  });

  function handleRegister() {
    const rate = numOrNull(usdJpy);
    const { holdings: incoming, errors } = previewRowsToHoldings(rows, broker, rate, genId);
    if (errors.length) { setError(errors.join(" / ")); return; }
    if (!incoming.length) { setError("登録する銘柄がありません"); return; }
    const total = incoming.reduce((s, h) => s + h.amount, 0);
    const ok = window.confirm(`${broker.label}の既存エントリ${replacedCount}件${hasVirtualAggregate ? "（＋投資収支Excelの合算額）" : ""}を削除し、${incoming.length}銘柄（合計¥${total.toLocaleString()}）を登録します。よろしいですか？`);
    if (!ok) return;
    onRegister(broker, incoming, summaryExt ? buildBrokerSummary(broker, summaryExt, incoming, new Date()) : null);
    setDoneMsg(`${incoming.length}銘柄を登録しました（合計¥${total.toLocaleString()}）。${broker.label}の合算エントリは置き換えられました。`);
    setRows(null); setImages([]); setError(null); setSummaryExt(null);
  }

  const inputCls = "text-xs px-1.5 py-1 rounded mono w-full";
  const inputStyle = { background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text };
  const fieldLabel = (t) => <span className="text-[9px] block mb-0.5" style={{ color: C.textDim }}>{t}</span>;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="text-[11px] mb-1" style={{ color: C.textDim }}>1. 証券会社を選択</div>
        <div className="flex gap-2 flex-wrap">
          {BROKERS.map((b) => (
            <button key={b.key} onClick={() => { setBrokerKey(b.key); setRows(null); setImages([]); setError(null); setDoneMsg(null); }} className="text-xs px-3 py-1.5 rounded" style={{ color: brokerKey === b.key ? C.bg : C.textMuted, background: brokerKey === b.key ? C.teal : "transparent", border: `1px solid ${brokerKey === b.key ? C.teal : C.borderSoft}`, fontWeight: brokerKey === b.key ? 700 : 400, cursor: "pointer", opacity: b.available === false && brokerKey !== b.key ? 0.6 : 1 }}>{b.label}{b.available === false ? "（準備中）" : ""}</button>
          ))}
        </div>
      </div>

      {broker.available === false ? (
        <p className="text-xs leading-relaxed" style={{ color: C.textMuted }}>{broker.hint}</p>
      ) : (<>
      <div>
        <div className="text-[11px] mb-1" style={{ color: C.textDim }}>2. スクリーンショットを選択・撮影（最大10枚）</div>
        <p className="text-xs mb-2 leading-relaxed" style={{ color: C.textMuted }}>{broker.hint}</p>
        {brokerSummaries[broker.key] && <div className="text-[10px] mb-2" style={{ color: C.textDim }}>前回の取込：{new Date(brokerSummaries[broker.key].importedAt).toLocaleString("ja-JP")}（{brokerSummaries[broker.key].asOf ? `${fmtDateSlash(brokerSummaries[broker.key].asOf)}時点・` : ""}¥{Math.round(brokerSummaries[broker.key].totalValue).toLocaleString()}）。新しいスクショを取り込むと置き換わります。</div>}
        <div className="flex gap-2 flex-wrap">
          <label className="inline-flex items-center gap-2 text-xs px-3 py-2 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted, cursor: "pointer" }}>
            <Upload size={13} /> 画像を選択
            <input type="file" accept="image/*" multiple onChange={handleFiles} style={{ display: "none" }} />
          </label>
          <label className="inline-flex items-center gap-2 text-xs px-3 py-2 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted, cursor: "pointer" }}>
            <Smartphone size={13} /> その場で撮影
            <input type="file" accept="image/*" capture="environment" onChange={handleFiles} style={{ display: "none" }} />
          </label>
          {images.length > 0 && (
            <button onClick={handleExtract} disabled={loading} className="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded" style={{ background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: loading ? "default" : "pointer", opacity: loading ? 0.6 : 1 }}>
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> {loading ? "読み取り中…（数十秒かかります）" : `${images.length}枚を読み取る`}
            </button>
          )}
        </div>
        {images.length > 0 && (
          <div className="flex gap-2 mt-2 flex-wrap">
            {images.map((img, i) => (
              <div key={i} className="relative">
                <img src={img.previewUrl} alt={img.name} style={{ height: 96, borderRadius: 4, border: `1px solid ${C.borderSoft}` }} />
                <button onClick={() => setImages((prev) => prev.filter((_, k) => k !== i))} title="この画像を外す" className="absolute" style={{ top: 2, right: 2, background: C.bg, border: "none", borderRadius: 999, padding: 1, cursor: "pointer" }}><X size={11} style={{ color: C.textMuted }} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
      </>)}

      {error && <div className="text-xs leading-relaxed" style={{ color: C.rust }}>{error}</div>}
      {doneMsg && <div className="text-xs leading-relaxed" style={{ color: C.teal }}>{doneMsg}</div>}

      {rows && (
        <div>
          <div className="text-[11px] mb-1" style={{ color: C.textDim }}>3. 読み取り結果を確認・修正（読み取り誤りがあり得るため、必ず画面と見比べてください）</div>
          {notes && <div className="text-[11px] mb-2 leading-relaxed" style={{ color: C.amber }}>読み取り時の注意：{notes}</div>}
          {rows.some((r) => r.valueCurrency === "USD") && <div className="flex items-end gap-2 mb-3 flex-wrap">
            <div style={{ width: 120 }}>{fieldLabel("USD/JPY（円換算に使用）")}<input value={usdJpy} onChange={(e) => setUsdJpy(e.target.value)} inputMode="decimal" className={inputCls} style={inputStyle} /></div>
            <span className="text-[10px]" style={{ color: C.textDim }}>{fxSource ? `${fxSource.startsWith("スクショ") ? fxSource : `自動取得（${fxSource}）`}・修正可` : "自動取得できませんでした。レートを入力してください"}</span>
          </div>}
          {summaryExt?.summary && (summaryExt.summary.unrealized_pl != null || summaryExt.summary.return_rate_pct != null || summaryExt.summary.risk) && (() => {
            const sm = summaryExt.summary;
            const pc = profitChecks(rows, sm);
            return (
              <div className="rounded p-2 mb-3 text-[11px] leading-relaxed" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                <div className="mb-0.5" style={{ color: C.textDim }}>資産サマリー{summaryExt.as_of ? `（${fmtDateSlash(summaryExt.as_of)} 時点）` : ""}</div>
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 mono">
                  {summaryExt.account_total != null && <span>資産評価額 <b>¥{Math.round(summaryExt.account_total).toLocaleString()}</b></span>}
                  {sm.unrealized_pl != null && <span style={{ color: sm.unrealized_pl >= 0 ? C.teal : C.rust }}>評価損益 {fmtSignedYen(sm.unrealized_pl)}</span>}
                  {sm.return_rate_pct != null && <span>運用利回り（当初から） {sm.return_rate_pct.toFixed(2)}%</span>}
                  {sm.risk && <span>リスク {sm.risk}</span>}
                </div>
                {pc.diff != null && <div style={{ color: Math.abs(pc.diff) <= 1 ? C.textDim : C.rust }}>商品別の簿価損益の合計 {fmtSignedYen(pc.rowsPl)}：{Math.abs(pc.diff) <= 1 ? "評価損益と一致しています。" : `評価損益と ${fmtSignedYen(pc.diff)} ずれています。読み取り誤り・画面外の商品がないか確認してください。`}</div>}
                {pc.mismatchedRows.length > 0 && <div style={{ color: C.rust }}>評価額−取得価額が簿価損益と合わない商品：{pc.mismatchedRows.join("、")}</div>}
              </div>
            );
          })()}
          {(() => {
            const rec = accountTotal ? reconcileWithAccountTotal(rows, numOrNull(usdJpy), accountTotal) : null;
            if (!rec) return <div className="text-[10px] mb-3" style={{ color: C.textDim }}>スクショから{broker.totalLabel.replace(/^スクショの/, "")}（JPY）を読み取れなかったため、合計の照合はできません。</div>;
            const totalLabel = accountTotal.fromSections ? "各画面の合計評価額の和" : broker.totalLabel;
            const abs = Math.abs(rec.diffJpy);
            const color = abs <= 100 ? C.teal : Math.abs(rec.diffPct) <= 1 ? C.amber : C.rust;
            const plausible = isPlausibleBrokerRate(rec.impliedRate, marketRate);
            return (
              <div className="rounded p-2 mb-3 text-[11px] leading-relaxed" style={{ background: C.panel2, border: `1px solid ${color}66` }}>
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 mono">
                  <span>{totalLabel} <b>¥{Math.round(rec.accountTotalJpy).toLocaleString()}</b></span>
                  <span>{rows.some((r) => r.include && r.valueCurrency === "USD") ? "円換算合計" : "銘柄の合計"} <b>¥{Math.round(rec.computedJpy).toLocaleString()}</b></span>
                  <span style={{ color }}>差 {rec.diffJpy >= 0 ? "+" : "−"}¥{Math.round(abs).toLocaleString()}（{rec.diffPct >= 0 ? "+" : ""}{rec.diffPct.toFixed(3)}%）</span>
                </div>
                <div style={{ color: C.textDim }}>
                  {abs <= 100 ? (rec.impliedRate == null ? `${totalLabel}と一致しています。` : `${totalLabel}と一致しています（差はレートの丸め誤差の範囲）。`)
                    : plausible ? `純資産から逆算したレートは ${rec.impliedRate.toFixed(4)} 円です。証券会社の換算レートと市場レートの差によるずれと考えられます。`
                    : "ずれが大きいため、評価額の読み取り誤り・画面外で読み取れていない銘柄・現金の漏れがないか確認してください。"}
                  {!plausible && rec.impliedRate ? `（逆算レート ${rec.impliedRate.toFixed(2)} 円）` : ""}
                </div>
                {plausible && abs > 100 && <button onClick={() => { setUsdJpy(String(Math.round(rec.impliedRate * 10000) / 10000)); setFxSource(`スクショの純資産から逆算した${broker.label}の換算レート（市場レート ${marketRate ? marketRate.toFixed(2) : "—"}）`); }} className="mt-1 text-[11px] underline" style={{ color: C.teal, background: "transparent", border: "none", cursor: "pointer" }}>逆算レート（{rec.impliedRate.toFixed(4)}）を使う</button>}
              </div>
            );
          })()}
          <div className="flex flex-col gap-2">
            {rows.map((r, _i, all) => {
              const showPl = broker.key === "ideco" || all.some((x) => x.costBasis != null || x.unrealizedPl != null);
              const value = rowValue(r);
              const yen = value != null ? (r.valueCurrency === "USD" ? (numOrNull(usdJpy) ? value * numOrNull(usdJpy) : null) : value) : null;
              return (
                <div key={r.key} className="rounded p-2" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, opacity: r.include ? 1 : 0.45 }}>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="flex items-center gap-1.5 text-xs" style={{ color: C.text }}>
                      <input type="checkbox" checked={r.include} onChange={(e) => updateRow(r.key, "include", e.target.checked)} /> 登録する
                      {r.section && <span className="text-[10px] px-1.5 rounded" style={{ color: C.textMuted, border: `1px solid ${C.borderSoft}` }}>{r.section}</span>}
                    </label>
                    <span className="mono text-xs" style={{ color: C.teal }}>{yen != null ? `¥${Math.round(yen).toLocaleString()}` : "—"}</span>
                  </div>
                  <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))" }}>
                    <div>{fieldLabel("コード")}<input value={r.code} onChange={(e) => updateRow(r.key, "code", e.target.value.toUpperCase())} className={inputCls} style={inputStyle} /></div>
                    <div style={{ gridColumn: "span 2" }}>{fieldLabel("銘柄名")}<input value={r.name} onChange={(e) => updateRow(r.key, "name", e.target.value)} className={inputCls} style={inputStyle} />{r.nameRaw && <span className="text-[9px] block mt-0.5" style={{ color: C.textDim }}>画面表記「{r.nameRaw}」→ 正式名称に補完</span>}</div>
                    <div>{fieldLabel("数量")}<input value={fmtNum(r.quantity, 4)} onChange={(e) => updateRow(r.key, "quantity", numOrNull(e.target.value))} inputMode="decimal" className={inputCls} style={inputStyle} /></div>
                    <div>{fieldLabel(`評価額（${r.valueCurrency}）`)}<input value={fmtNum(r.marketValue)} onChange={(e) => updateRow(r.key, "marketValue", numOrNull(e.target.value))} inputMode="decimal" className={inputCls} style={inputStyle} /></div>
                    <div>{fieldLabel("現在値")}<input value={fmtNum(r.currentPrice, 4)} onChange={(e) => updateRow(r.key, "currentPrice", numOrNull(e.target.value))} inputMode="decimal" className={inputCls} style={inputStyle} /></div>
                    <div>{fieldLabel("取得単価")}<input value={fmtNum(r.avgCost, 4)} onChange={(e) => updateRow(r.key, "avgCost", numOrNull(e.target.value))} inputMode="decimal" className={inputCls} style={inputStyle} /></div>
                    <div>{fieldLabel("通貨")}<select value={r.valueCurrency} onChange={(e) => updateRow(r.key, "valueCurrency", e.target.value)} className={inputCls} style={inputStyle}><option value="USD">USD</option><option value="JPY">JPY</option></select></div>
                    <div style={{ gridColumn: "span 2" }}>{fieldLabel("カテゴリー")}<select value={r.category} onChange={(e) => updateRow(r.key, "category", e.target.value)} className={inputCls} style={inputStyle}>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                    <div>{fieldLabel("クラス")}<select value={r.rank} onChange={(e) => updateRow(r.key, "rank", e.target.value)} className={inputCls} style={inputStyle}>{CATS.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                    <div>{fieldLabel("為替区分")}<div className="text-xs py-1" style={{ color: C.textMuted }}>{fxExposureOf({ name: r.name, ticker: r.code, category: r.category, valueCurrency: r.valueCurrency })}</div></div>
                    {showPl && <>
                      <div>{fieldLabel("取得価額")}<input value={fmtNum(r.costBasis)} onChange={(e) => updateRow(r.key, "costBasis", numOrNull(e.target.value))} inputMode="decimal" className={inputCls} style={inputStyle} /></div>
                      <div>{fieldLabel("簿価損益")}<input value={fmtNum(r.unrealizedPl)} onChange={(e) => updateRow(r.key, "unrealizedPl", numOrNull(e.target.value.replace(/[▲△−]/g, "-")))} inputMode="decimal" className={inputCls} style={{ ...inputStyle, color: r.unrealizedPl != null && r.unrealizedPl < 0 ? C.rust : C.text }} /></div>
                      <div>{fieldLabel("損益率（%）")}<input value={fmtNum(r.unrealizedPlPct)} onChange={(e) => updateRow(r.key, "unrealizedPlPct", numOrNull(e.target.value.replace(/[▲△−]/g, "-")))} inputMode="decimal" className={inputCls} style={inputStyle} /></div>
                    </>}
                  </div>
                </div>
              );
            })}
          </div>
          <button onClick={addRow} className="text-xs mt-2 underline" style={{ color: C.textDim, background: "transparent", border: "none", cursor: "pointer" }}>＋ 行を追加</button>
          {sectionTotals.length > 0 && (
            <div className="mt-3 text-[11px] leading-relaxed mono" style={{ color: C.textMuted }}>
              <div className="mb-0.5" style={{ color: C.textDim }}>画面ごとの照合（画面の合計評価額 ↔ 読み取った銘柄の合計）</div>
              {sectionChecks(rows, { section_totals: sectionTotals }).map((c) => (
                <div key={c.section}>
                  {c.section}：画面 ¥{Math.round(c.screenTotal).toLocaleString()} ／ 銘柄合計 ¥{Math.round(c.rowsTotal).toLocaleString()}{" "}
                  <span style={{ color: Math.abs(c.diff) <= 1 ? C.teal : C.rust }}>{Math.abs(c.diff) <= 1 ? "一致" : `差 ${c.diff >= 0 ? "+" : "−"}¥${Math.round(Math.abs(c.diff)).toLocaleString()}`}</span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 text-[11px] leading-relaxed" style={{ color: C.textMuted }}>
            4. 「登録」すると、{broker.label}の既存エントリ{replacedCount}件{hasVirtualAggregate ? "と、投資収支Excel由来の合算額" : ""}を置き換え、上の個別銘柄として保存します（再取り込み時も前回分はすべて削除されるため増殖しません）。{rows.some((r) => r.valueCurrency === "USD") ? "USD建ての評価額はUSD/JPYで円換算して保存し、" : ""}為替区分は米国株関連＝ドル、日本株関連＝円として集計します。
          </div>
          <div className="flex gap-2 mt-2">
            <button onClick={handleRegister} className="text-xs px-4 py-2 rounded" style={{ background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>登録</button>
            <button onClick={() => { setRows(null); setError(null); }} className="text-xs px-3 py-2 rounded" style={{ background: "transparent", color: C.textMuted, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>キャンセル</button>
          </div>
        </div>
      )}
    </div>
  );
}

function DataInputModal({ onClose, synthetic = null, qqqSynthetic = null, soxlSynthetic = null, nkxSeries = [], onImportNkx = null, rawSeries, onReplace, onAppend, onReset, source, holdings, onUpdateHoldings, onResetAndImportHoldings, onResetHoldings, holdingsSource, overrides, categoryDefaultRanks, onCategoryDefaultRankChange, vooQqqSeries, onAppendVooQqq, onImportVooQqq, onApplyApiGold, onApplyApiSoxl, onResetVooQqqField, virtualAggregateLabels, onRegisterBrokerHoldings, brokerSummaries, investmentAuto = null }) {
  const [dataset, setDataset] = useState("voo"); // "voo" | "holdings" | "broker" | "investment"
  const [instrument, setInstrument] = useState("sp500"); // "sp500" | "voo" | "qqq" | "gold"（voo/qqq/goldのCSV/手動入力/削除の対象切り替え）
  const [tab, setTab] = useState("csv");
  const [instrManualDate, setInstrManualDate] = useState(localYMD());
  const [instrManualPrice, setInstrManualPrice] = useState("");
  // SP500の日付・終値入力欄のデフォルトは「今日（日本時間）」ではなく、直近で入力済みのSP500最終日・その評価額を表示する。
  // 「今日」をデフォルトにすると、日本時間の日付が米国の実際の取引日とずれていることに気づかず、
  // ずれた日付でデータを記録してしまい（ステータスの「更新済」判定は米国東部時間基準のため）「値は更新されたのにステータスが未更新のまま」という不具合の原因になっていた。
  const [manualDate, setManualDate] = useState(() => (rawSeries.length ? rawSeries[rawSeries.length - 1].date.toISOString().slice(0, 10) : localYMD()));
  const [manualPrice, setManualPrice] = useState(() => (rawSeries.length ? String(rawSeries[rawSeries.length - 1].price) : ""));
  const [fileName, setFileName] = useState(null);
  const [fileMsg, setFileMsg] = useState(null);
  const [rakutenFileName, setRakutenFileName] = useState(null);
  const [rakutenMsg, setRakutenMsg] = useState(null);
  const [preview, setPreview] = useState(null); // rows pending confirmation
  const [previewOwner, setPreviewOwner] = useState(OWNER_RAKUTEN_SHIN);
  const [ownerAutoDetected, setOwnerAutoDetected] = useState(false);
  const [previewAsOf, setPreviewAsOf] = useState(null); // ファイル名から検出したCSVのデータ日付（YYYY-MM-DD）
  const [showCategoryRankSettings, setShowCategoryRankSettings] = useState(false);
  const [updateLoading, setUpdateLoading] = useState(false);
  const [updateMsg, setUpdateMsg] = useState(null);
  const [updateError, setUpdateError] = useState(false);
  const [qqqImportFileName, setQqqImportFileName] = useState(null);
  const [qqqImportMsg, setQqqImportMsg] = useState(null);
  const [vooImportFileName, setVooImportFileName] = useState(null);
  const [vooImportMsg, setVooImportMsg] = useState(null);
  const [goldImportFileName, setGoldImportFileName] = useState(null);
  const [goldImportMsg, setGoldImportMsg] = useState(null);
  const [soxlImportFileName, setSoxlImportFileName] = useState(null);
  const [soxlImportMsg, setSoxlImportMsg] = useState(null);

  // 「方式B：直接入力」の終値欄のデフォルト表示（プレースホルダー）＝選択中の指数の前日（直近取り込み済み）の評価額。
  const sp500PrevPrice = rawSeries.length ? rawSeries[rawSeries.length - 1].price : null;

  const handleQqqImportFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setQqqImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const parsed = parseStooqCSV(String(ev.target.result));
      if (parsed.length) { onImportVooQqq("qqq", parsed); setQqqImportMsg(`${parsed.length}件のQQQ終値を取り込みました（${parsed[0].date.toLocaleDateString("ja-JP")} 〜 ${parsed[parsed.length - 1].date.toLocaleDateString("ja-JP")}）`); }
      else setQqqImportMsg("CSVを解析できませんでした。Date,Open,High,Low,Close,Volume 形式か確認してください。");
    };
    reader.readAsText(file);
  };
  const handleVooImportFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setVooImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const parsed = parseStooqCSV(String(ev.target.result));
      if (parsed.length) { onImportVooQqq("voo", parsed); setVooImportMsg(`${parsed.length}件のVOO終値を取り込みました（${parsed[0].date.toLocaleDateString("ja-JP")} 〜 ${parsed[parsed.length - 1].date.toLocaleDateString("ja-JP")}）`); }
      else setVooImportMsg("CSVを解析できませんでした。Date,Open,High,Low,Close,Volume 形式か確認してください。");
    };
    reader.readAsText(file);
  };

  // ゴールド（XAUUSD）：Stooqの日次CSV（Date,Open,High,Low,Close[,Volume]）のClose列を取り込む。
  const handleGoldImportFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setGoldImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const parsed = parseStooqCSV(String(ev.target.result));
      if (parsed.length) { onImportVooQqq("gold", parsed); setGoldImportMsg(`${parsed.length}件のGOLD（XAUUSD）終値を取り込みました（${parsed[0].date.toLocaleDateString("ja-JP")} 〜 ${parsed[parsed.length - 1].date.toLocaleDateString("ja-JP")}）`); }
      else setGoldImportMsg("CSVを解析できませんでした。Date,Open,High,Low,Close 形式か確認してください。");
    };
    reader.readAsText(file);
  };

  // SOXL：Stooqの日次CSV（Date,Open,High,Low,Close,Volume）のClose列を取り込む（上場日2010/3/11以降の実データ）。
  // 上場前の期間は lib/soxlPreListingData.ts の合成データ（SOXL_PRE_LISTING_SERIES）で自動的に補われる。
  const handleSoxlImportFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setSoxlImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const parsed = parseStooqCSV(String(ev.target.result));
      if (parsed.length) { onImportVooQqq("soxl", parsed); setSoxlImportMsg(`${parsed.length}件のSOXL終値を取り込みました（${parsed[0].date.toLocaleDateString("ja-JP")} 〜 ${parsed[parsed.length - 1].date.toLocaleDateString("ja-JP")}）`); }
      else setSoxlImportMsg("CSVを解析できませんでした。Date,Open,High,Low,Close,Volume 形式か確認してください。");
    };
    reader.readAsText(file);
  };

  const handleUpdatePrices = async () => {
    setUpdateLoading(true);
    setUpdateMsg(null);
    setUpdateError(false);
    try {
      const res = await fetch(STOCK_PRICES_API_URL);
      if (!res.ok) throw new Error("fetch failed");
      const data = await res.json();
      if (!data || !data.date || typeof data.voo !== "number" || typeof data.qqq !== "number") throw new Error("invalid response");
      const date = parseDateOnly(data.date);
      onAppendVooQqq({ date, voo: data.voo, qqq: data.qqq });
      const hasGold = data.goldDate && typeof data.gold === "number";
      if (hasGold) onApplyApiGold([{ date: parseDateOnly(data.goldDate), price: data.gold }]); // CSV/直接入力で登録済みの日は上書きしない
      const hasSoxl = typeof data.soxl === "number";
      if (hasSoxl) onApplyApiSoxl([{ date, price: data.soxl }]); // CSV/直接入力で登録済みの日は上書きしない（VOO/QQQと同じ日付を使う）
      const updatedParts = [];
      if (hasSoxl) updatedParts.push("SOXL");
      if (hasGold) updatedParts.push("GOLD");
      setUpdateMsg(`更新完了：${date.toLocaleDateString("ja-JP")} のVOO/QQQ終値${updatedParts.length ? "・" + updatedParts.join("・") + "の最新値" : ""}を記録しました（本系列はVOO換算で自動的に更新されます）`);
    } catch (e) {
      setUpdateError(true);
      setUpdateMsg("データ取得失敗。稼働時間外の可能性があります");
    } finally {
      setUpdateLoading(false);
    }
  };

  // SP500指数の手動入力は終了済みのため列は出力しない（過去データはrawSeries/バックアップ側に残る）。
  // VOO・QQQはsynthetic/qqqSynthetic（上場前はそれぞれSP500指数・Nasdaq-100指数を実際の終値に接続する形で
  // 補正した合成系列。lib/sp500Synthetic.ts・lib/qqqSynthetic.ts）から出力し、上場前の補正値には
  // 「VOO備考」「QQQ備考」列で注釈を付ける（騰落率・DD率はスケール変換の影響を受けないため、補正値もそのまま使える）。
  // GOLDはvooQqqSeries（実際に取得できた日のみ値が入る。上場前換算の対象外）から出力する。
  // RSI（14日・ワイルダー方式。評価額/DDチャートのRSIと同じ計算）は、各銘柄の終値の並びから計算して末尾の列に出す
  // （既存の列の位置は変えない。取り込み時は列名で読むため、RSI列は無視される）。
  // SOXLは末尾に「SOXL,SOXL備考,SOXL_RSI14」を出す。SOXL上場（2010/3/11）より前は、SOXXの日次騰落率×3＋補正値で
  // 合成した値（lib/soxlPreListingData.ts、SOXX上場の2001/7/13〜）を実際の終値に接続したもの（lib/soxlSynthetic.ts）で、備考に注釈を付ける。
  const handleExportCSV = () => {
    const header = "Date,VOO,QQQ,GOLD,VOO備考,QQQ備考,VOO_RSI14,QQQ_RSI14,GOLD_RSI14,NKX,NKX_RSI14,SOXL,SOXL備考,SOXL_RSI14";
    const vooRows = synthetic ? synthetic.series : [];
    const qqqRows = qqqSynthetic ? qqqSynthetic.series : [];
    const vooByDate = new Map(vooRows.map((p) => [p.date.toISOString().slice(0, 10), p.price]));
    const qqqByDate = new Map(qqqRows.map((p) => [p.date.toISOString().slice(0, 10), p.price]));
    const goldByDate = new Map(vooQqqSeries.filter((p) => p.gold != null).map((p) => [p.date.toISOString().slice(0, 10), p.gold]));
    // 日経平均（円・1949/5/16〜）。東京市場の営業日は米国と異なるため、日経だけの行もある（その行のVOO等は空欄）
    const nkxByDate = new Map(nkxSeries.map((p) => [p.date.toISOString().slice(0, 10), p.price]));
    const soxlByDate = new Map((soxlSynthetic ? soxlSynthetic.series : []).map((p) => [p.date.toISOString().slice(0, 10), p.price]));
    const allDates = new Set([...vooByDate.keys(), ...qqqByDate.keys(), ...goldByDate.keys(), ...nkxByDate.keys(), ...soxlByDate.keys()]);
    const rsiByDate = (byDate) => {
      const ds = [...byDate.keys()].sort();
      const r = computeRsi(ds.map((k) => Number(byDate.get(k))), 14);
      return new Map(ds.map((k, i) => [k, r[i]]));
    };
    const vooRsi = rsiByDate(vooByDate), qqqRsi = rsiByDate(qqqByDate), goldRsi = rsiByDate(goldByDate), nkxRsi = rsiByDate(nkxByDate), soxlRsi = rsiByDate(soxlByDate);
    const soxlJunction = soxlSynthetic?.junctionDate || null; // この日より前＝SOXXから合成した値
    const rsiCell = (m, k) => { const v = m.get(k); return v != null ? v.toFixed(1) : ""; };
    const vooJunction = synthetic?.junctionDate || null; // この日より前＝SP500指数を補正した値
    const qqqJunction = qqqSynthetic?.junctionDate || null; // この日より前＝Nasdaq-100指数を補正した値
    const rows = [...allDates].sort().map((dateStr) => {
      const voo = vooByDate.get(dateStr), qqq = qqqByDate.get(dateStr), gold = goldByDate.get(dateStr);
      const vooNote = voo != null && vooJunction && dateStr < vooJunction ? "SP500指数を補正" : "";
      const qqqNote = qqq != null && qqqJunction && dateStr < qqqJunction ? "Nasdaq-100指数を補正" : "";
      return [
        dateStr,
        voo != null ? voo.toFixed(2) : "",
        qqq != null ? qqq.toFixed(2) : "",
        gold != null ? gold : "",
        vooNote,
        qqqNote,
        rsiCell(vooRsi, dateStr),
        rsiCell(qqqRsi, dateStr),
        rsiCell(goldRsi, dateStr),
        nkxByDate.has(dateStr) ? nkxByDate.get(dateStr).toFixed(2) : "",
        rsiCell(nkxRsi, dateStr),
        soxlByDate.has(dateStr) ? soxlByDate.get(dateStr).toFixed(4) : "",
        soxlByDate.has(dateStr) && soxlJunction && dateStr < soxlJunction ? "SOXXから合成" : "",
        rsiCell(soxlRsi, dateStr),
      ].join(",");
    });
    const csv = [header, ...rows].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    a.href = url;
    a.download = `sp500_voo_qqq_trackrecord_${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target.result);
      // 「データ出力」で生成した統合形式（Date,SP500,VOO,QQQ）を優先的に検出する。SP500列だけをまとめて
      // 手入力・貼り付けでアップロードするケースにも対応できるよう、いずれか1列でもあれば取り込む。
      // 見つかればSP500・VOO・QQQをそれぞれの既存の取り込み経路（onReplace/onImportVooQqq）にそのまま渡すため、
      // ロジックはPC・スマホどちらでこのモーダルを開いても完全に同一になる。
      const combined = parseCombinedTrackRecordCSV(text);
      // SP500指数の手動入力は終了したため、統合形式のSP500列は取り込まない（バックアップの手動データを上書きしない）。
      if (combined && (combined.voo.length || combined.qqq.length || combined.gold.length)) {
        if (combined.voo.length) onImportVooQqq("voo", combined.voo);
        if (combined.qqq.length) onImportVooQqq("qqq", combined.qqq);
        if (combined.gold.length) onImportVooQqq("gold", combined.gold);
        const parts = [];
        if (combined.voo.length) parts.push(`VOO ${combined.voo.length}件`);
        if (combined.qqq.length) parts.push(`QQQ ${combined.qqq.length}件`);
        if (combined.gold.length) parts.push(`GOLD ${combined.gold.length}件`);
        setFileMsg(`統合形式（Date,SP500,VOO,QQQ,GOLD）として読み込みました：${parts.join("・")}${combined.sp500.length ? "（SP500列は手動入力終了のため取り込んでいません）" : ""}`);
        return;
      }
      setFileMsg("SP500指数の手動取り込みは終了しました。VOO・QQQ・GOLD単体のCSVは各タブから、「データ出力」のCSVはここから取り込めます。");
    };
    reader.readAsText(file);
  };
  const handleAddManual = () => {
    const price = parseFloat(manualPrice);
    if (!manualDate || isNaN(price)) return;
    onAppend({ date: parseDateOnly(manualDate), price });
    setManualPrice("");
  };
  const handleAddInstrManual = () => {
    const price = parseFloat(instrManualPrice);
    if (!instrManualDate || isNaN(price)) return;
    onImportVooQqq(instrument, [{ date: parseDateOnly(instrManualDate), price }]);
    setInstrManualPrice("");
  };
  const [rakutenSummary, setRakutenSummary] = useState(null);
  const handleRakutenFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setRakutenFileName(file.name);
    setRakutenMsg(null);
    const detectedOwner = detectOwnerFromFileName(file.name);
    setOwnerAutoDetected(!!detectedOwner);
    if (detectedOwner) setPreviewOwner(detectedOwner);
    setPreviewAsOf(detectDateFromFileName(file.name));
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = decodeShiftJIS(ev.target.result);
      setRakutenSummary(parseRakutenSummary(text)); // 投資収支Excelの自動更新用（■資産合計欄の資産合計・評価損益・実現損益・配当など）
      const parsed = expandGoldPlusSplits(parseRakutenCSV(text));
      // カテゴリー別ランク設定（ユーザーがカスタマイズ済みならそれを優先）→ 銘柄名ごとの個別修正、の順で上書きする。
      const withDefaultRanks = parsed.map((r) => ({ ...r, rank: categoryDefaultRanks[r.category] ?? r.rank }));
      const rows = withDefaultRanks.map((r) => (overrides[r.name] ? { ...r, ...overrides[r.name] } : r));
      if (rows.length) setPreview(rows);
      else setRakutenMsg("銘柄・評価額の列が見つかりませんでした。楽天証券の残高CSV（Shift-JIS）か確認してください。");
    };
    reader.readAsArrayBuffer(file);
  };
  const updatePreviewRow = (i, field, value) => setPreview((prev) => prev.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)));
  const splitPreviewRow = (i, pairCategory) => setPreview((prev) => {
    const r = prev[i];
    const half = Math.round(r.amount / 2);
    const rowA = { ...r, name: `${r.name}（ゴールド）`, category: "ゴールド", rank: CATEGORY_DEFAULT_RANK["ゴールド"], amount: half, splitCandidate: false };
    const rowB = { ...r, name: `${r.name}（${pairCategory}）`, category: pairCategory, rank: CATEGORY_DEFAULT_RANK[pairCategory] ?? "D", amount: r.amount - half, splitCandidate: false };
    const next = [...prev];
    next.splice(i, 1, rowA, rowB);
    return next;
  });
  const confirmUpdate = () => {
    onUpdateHoldings(previewOwner, preview, previewAsOf, rakutenSummary);
    setRakutenMsg(`${previewOwner}のデータを${preview.length}件のこのCSVの内容に更新しました（重複銘柄は新データで上書き、CSVに無くなった銘柄＝売却済み等は削除）。修正内容は銘柄名ごとに記憶され、次回以降は自動で適用されます。`);
    setPreview(null);
  };
  const confirmResetImport = () => {
    onResetAndImportHoldings(previewOwner, preview, previewAsOf, rakutenSummary);
    setRakutenMsg(`既存の保有資産データと分類の記憶を全て削除し、${preview.length}件を${previewOwner}のデータとして新規登録しました。`);
    setPreview(null);
  };

  const tabBtn = (val, setter, key, label) => (<button onClick={() => setter(key)} className="text-xs px-3 py-1.5 rounded" style={{ color: val === key ? C.bg : C.textMuted, background: val === key ? C.teal : "transparent", border: `1px solid ${val === key ? C.teal : C.borderSoft}`, fontWeight: val === key ? 700 : 400, cursor: "pointer" }}>{label}</button>);

  // モーダル右上の×：プレビュー画面（下位階層）にいる場合はアップロード画面（データ入力パネル）に戻るだけにし、それ以外ではダッシュボードへ戻る。
  const handleModalClose = () => { if (preview) { setPreview(null); return; } onClose(); };

  return (
    <FullScreenModal title="データの入力" onClose={handleModalClose}>
      <div className="flex gap-2 mb-3 flex-wrap">{tabBtn(dataset, setDataset, "voo", "VOO/QQQ/GOLD価格データ")}{tabBtn(dataset, setDataset, "holdings", "保有資産データ（ポートフォリオ）")}{tabBtn(dataset, setDataset, "broker", "証券会社スクショ取込")}{investmentAuto && tabBtn(dataset, setDataset, "investment", "投資収支Excel（自動更新・出力）")}</div>

      {dataset === "investment" && investmentAuto ? (
        <InvestmentAutoPanel {...investmentAuto} />
      ) : dataset === "broker" ? (
        <BrokerScreenshotImport holdings={holdings} virtualAggregateLabels={virtualAggregateLabels} onRegister={onRegisterBrokerHoldings} brokerSummaries={brokerSummaries || {}} />
      ) : dataset === "voo" ? (
        <>
          <div className="flex items-center gap-2 mb-5">
            <button onClick={handleUpdatePrices} disabled={updateLoading} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted, cursor: updateLoading ? "default" : "pointer", opacity: updateLoading ? 0.6 : 1 }}>
              <RefreshCw size={13} className={updateLoading ? "animate-spin" : ""} /> {updateLoading ? "更新中…" : "データ更新"}
            </button>
            <button onClick={handleExportCSV} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted, cursor: "pointer" }}>
              <Download size={13} /> データ出力
            </button>
          </div>
          <div className="text-[10px] mb-2" style={{ color: C.textDim }}>※「データ更新」はVOO/QQQ・GOLD・SOXLの最新値を自動取得します（GOLD・SOXLはCSV/直接入力で登録済みの日は上書きしません）。本系列（DD計算に使用）はVOOの終値で自動更新されるため、手動入力は不要です。</div>
          {updateMsg && <div className="text-xs mb-4" style={{ color: updateError ? C.rust : C.teal }}>{updateMsg}</div>}
          {/* 日経平均：起動時にWorker経由でStooqから自動取得する。取得できないとき用に、StooqのCSV（^nkx の日次）も取り込めるようにする */}
          <div className="text-[11px] mb-4 px-2 py-1.5 rounded flex items-center gap-2 flex-wrap" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted }}>
            <b style={{ color: C.nikkei }}>日経平均</b>
            <span>{nkxSeries.length.toLocaleString()}件（{nkxSeries.length ? `${nkxSeries[0].date.toISOString().slice(0, 10)}〜${nkxSeries[nkxSeries.length - 1].date.toISOString().slice(0, 10)}` : "未取り込み"}）・起動時にStooqから自動取得</span>
            {onImportNkx && (
              <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded cursor-pointer" style={{ border: `1px solid ${C.borderSoft}`, color: C.textMuted }} title="Stooqでダウンロードした日経平均（^nkx）の日次CSVを取り込みます（1949年5月16日より前の行は使いません）">
                <Upload size={11} /> StooqのCSVを取り込む
                <input type="file" accept=".csv,text/csv,text/plain" style={{ display: "none" }} onChange={async (e) => {
                  const f = e.target.files?.[0]; e.target.value = "";
                  if (!f) return;
                  const rows = parseStooqDaily(await f.text());
                  if (!rows.length) { setUpdateError(true); setUpdateMsg("日経平均のCSVを読み取れませんでした（Date・Close列のあるStooqの日次CSVを選んでください）"); return; }
                  onImportNkx(rows);
                  setUpdateError(false); setUpdateMsg(`日経平均：${rows.length.toLocaleString()}件を読み込みました（最終日 ${rows[rows.length - 1].date.toISOString().slice(0, 10)}）`);
                }} />
              </label>
            )}
          </div>

          <div className="flex gap-2 mb-5">
            {tabBtn(instrument, setInstrument, "sp500", "本系列（VOO換算・自動）")}
            {tabBtn(instrument, setInstrument, "voo", "VOO")}
            {tabBtn(instrument, setInstrument, "qqq", "QQQ")}
            {tabBtn(instrument, setInstrument, "gold", "GOLD（XAUUSD）")}
            {tabBtn(instrument, setInstrument, "soxl", "SOXL")}
          </div>

          {instrument === "sp500" ? (
            <>
              {/* SP500指数の手動入力（CSV取り込み・直接入力・初期化）は終了。VOOの自動取得で更新される合成シリーズの状況と、バックアップの情報を表示する */}
              <div className="rounded p-3 mb-4 text-sm leading-relaxed" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted }}>
                <div className="font-semibold mb-1" style={{ color: C.text }}>SP500の手動入力は終了しました（VOOの自動取得で更新）</div>
                <div>DDチャート・年比較・トラックレコードなどに使う「本系列（VOO）」は、VOO換算の合成シリーズです：接続点より前＝これまで手動入力したSP500指数×補正係数、接続点以降＝自動取得のVOO終値。騰落率・ドローダウン率は換算前と同じです。</div>
                {synthetic?.mode === "spliced" ? (
                  <div className="mono text-xs mt-2" style={{ color: C.textDim }}>接続点 {synthetic.junctionDate}・補正係数 {synthetic.factor.toFixed(6)}（VOO÷SP500指数）・SP500換算 {synthetic.sp500Count.toLocaleString()}件＋VOO {synthetic.vooCount.toLocaleString()}件</div>
                ) : (
                  <div className="text-xs mt-2" style={{ color: C.amber }}>{synthetic?.mode === "voo-only" ? "SP500の手動データとVOOの重複日が無いため、VOOのデータのみで計算しています。" : "VOOのデータが未取り込みのため、手動データのSP500指数のまま計算しています。"}</div>
                )}
              </div>
              <div>
                <p className="text-sm mb-1 leading-relaxed" style={{ color: C.textMuted }}>下の「データ出力」で書き出したCSV（Date,VOO,QQQ,GOLD。旧形式のDate,SP500,VOO,QQQ,GOLDも可）を取り込むと、VOO・QQQ・GOLDの列を復元できます（SP500列は取り込みません）。</p>
                <label className="inline-flex items-center gap-2 text-xs px-3 py-2 rounded mt-1" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted, cursor: "pointer" }}>
                  <Upload size={13} /> データ出力CSVを選択
                  <input type="file" accept=".csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain,application/octet-stream" onChange={handleFile} style={{ display: "none" }} />
                </label>
                {fileName && <div className="text-xs mt-2" style={{ color: C.textDim }}>選択中: {fileName}</div>}
                {fileMsg && <div className="text-xs mt-2" style={{ color: C.teal }}>{fileMsg}</div>}
              </div>
              <div className="mt-8 pt-4 flex items-center gap-2 text-xs" style={{ borderTop: `1px solid ${C.borderSoft}`, color: C.textDim }}>
                <Database size={13} />
                <span>SP500手動データ（バックアップとして保持・ロールバック用）：{rawSeries.length.toLocaleString()}件・最終日 {rawSeries[rawSeries.length - 1]?.date?.toLocaleDateString("ja-JP")}　（{source === "seed" ? "初期バンドルデータ" : "取り込み済みデータ"}）</span>
              </div>
            </>
          ) : (
            <InstrumentPanel
              instrument={instrument}
              vooQqqSeries={vooQqqSeries}
              fileName={instrument === "voo" ? vooImportFileName : instrument === "gold" ? goldImportFileName : instrument === "soxl" ? soxlImportFileName : qqqImportFileName}
              fileMsg={instrument === "voo" ? vooImportMsg : instrument === "gold" ? goldImportMsg : instrument === "soxl" ? soxlImportMsg : qqqImportMsg}
              onFileChange={instrument === "voo" ? handleVooImportFile : instrument === "gold" ? handleGoldImportFile : instrument === "soxl" ? handleSoxlImportFile : handleQqqImportFile}
              manualDate={instrManualDate}
              setManualDate={setInstrManualDate}
              manualPrice={instrManualPrice}
              setManualPrice={setInstrManualPrice}
              onAddManual={handleAddInstrManual}
              onResetField={() => onResetVooQqqField(instrument)}
            />
          )}
        </>
      ) : (
        <div>
          {!preview ? (
            <>
              <p className="text-sm mb-1 leading-relaxed" style={{ color: C.textMuted }}>楽天証券の口座管理画面から残高CSV（Shift-JIS）をダウンロードして選択してください。</p>
              <p className="text-xs mb-4 leading-relaxed" style={{ color: C.textDim }}>「銘柄」「口座」「評価額」を含む表形式に対応。カテゴリー・A〜Eランク・為替は名称から自動推定するので、次の画面で内容を確認・修正してから反映します。</p>
              <div className="flex items-end gap-3 mb-2">
                <div>
                  <label className="text-[10px] block mb-1" style={{ color: C.textDim }}>このCSVの口座主{ownerAutoDetected && <span style={{ color: C.teal }}>（ファイル名から自動判定）</span>}</label>
                  <select value={previewOwner} onChange={(e) => { setPreviewOwner(e.target.value); setOwnerAutoDetected(false); }} className="text-xs px-2 py-1.5 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text }}>
                    {RAKUTEN_OWNERS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <label className="inline-flex items-center gap-2 text-xs px-3 py-2 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted, cursor: "pointer" }}>
                  <Upload size={13} /> 楽天証券CSVを選択
                  <input type="file" accept=".csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain,application/octet-stream" onChange={handleRakutenFile} style={{ display: "none" }} />
                </label>
              </div>
              {rakutenFileName && <div className="text-xs mt-2" style={{ color: C.textDim }}>選択中: {rakutenFileName}{previewAsOf ? <span style={{ color: C.teal }}>（データ日付: {fmtDateSlash(previewAsOf)}・ファイル名から自動判定）</span> : <span style={{ color: C.textDim }}>（ファイル名から日付を検出できませんでした）</span>}</div>}
              {rakutenMsg && <div className="text-xs mt-2" style={{ color: C.teal }}>{rakutenMsg}</div>}

              <div className="mt-8 pt-4 flex items-center justify-between" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
                <div className="flex items-center gap-2 text-xs" style={{ color: C.textDim }}>
                  <Database size={13} />
                  <span>現在のデータ: {holdings.length.toLocaleString()}件　（{holdingsSource === "seed" ? "初期データ" : "取り込み済みデータ"}）</span>
                </div>
                <button onClick={onResetHoldings} className="text-xs px-2 py-1 rounded" style={{ color: C.textMuted, background: "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>初期データにリセット</button>
              </div>

              <div className="mt-4 pt-4" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
                <button onClick={() => setShowCategoryRankSettings((v) => !v)} className="text-xs flex items-center gap-1.5 mb-1" style={{ color: C.textMuted, background: "transparent", border: "none", cursor: "pointer" }}>
                  {showCategoryRankSettings ? "▲" : "▼"} カテゴリー別ランク設定
                </button>
                <p className="text-[10px] mb-3 leading-relaxed" style={{ color: C.textDim }}>カテゴリーごとのデフォルトA〜Eランクです。銘柄のカテゴリーを変更すると、ここで設定したランクが自動で割り当てられます（個別銘柄ごとにさらに手動で上書き可能）。</p>
                {showCategoryRankSettings && (
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1.5">
                    {CATEGORIES.map((cat) => (
                      <div key={cat} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate" style={{ color: C.textMuted }}>{cat}</span>
                        <select
                          value={categoryDefaultRanks[cat] ?? "D"}
                          onChange={(e) => onCategoryDefaultRankChange && onCategoryDefaultRankChange(cat, e.target.value)}
                          className="text-xs rounded"
                          style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "1px 4px" }}
                        >
                          {CATS.map((c) => (<option key={c} value={c}>{c}</option>))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </>
          ) : (
            <>
              <p className="text-sm mb-1" style={{ color: C.textMuted }}>取り込み内容を確認してください。カテゴリー・ランクは自動推定です。誤りがあればここで修正できます。</p>
              <p className="text-xs mb-1" style={{ color: previewAsOf ? C.teal : C.textDim }}>データ日付: {previewAsOf ? fmtDateSlash(previewAsOf) : "ファイル名から検出できませんでした"}</p>
              <p className="text-xs mb-1 leading-relaxed" style={{ color: C.textDim }}><b style={{ color: C.textMuted }}>更新</b>：口座主「{previewOwner}」の保有データをこのCSVの内容に同期します（重複銘柄は新データで上書き、新規銘柄は追加、CSVに無くなった銘柄＝売却済み等は削除。他の口座主のデータは変更されません）。／<b style={{ color: C.textMuted }}>初期化</b>：既存の保有資産データと分類の記憶を全て削除し、このCSVの内容だけで作り直します。</p>
              <p className="text-xs mb-3" style={{ color: C.textDim }}>ここでの修正は銘柄名ごとに記憶され、次回以降の取り込みでは自動的に同じ分類が適用されます（毎回直す必要はありません）。</p>
              <div className="flex gap-2 mb-4">
                <button onClick={confirmUpdate} className="text-xs px-4 py-1.5 rounded" style={{ background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>更新（この口座主のデータをCSVに同期）</button>
                <button onClick={confirmResetImport} className="text-xs px-4 py-1.5 rounded" style={{ background: C.rust, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>初期化（全削除して読み込み）</button>
                <button onClick={() => setPreview(null)} className="text-xs px-4 py-1.5 rounded" style={{ color: C.textMuted, background: "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>キャンセル</button>
              </div>
              <div className="overflow-y-auto" style={{ maxHeight: 380 }}>
                <table className="w-full text-xs mono">
                  <thead><tr style={{ color: C.textDim }}><th className="text-left font-normal py-1">銘柄</th><th className="text-left font-normal">口座</th><th className="text-left font-normal">カテゴリー</th><th className="text-left font-normal">為替</th><th className="text-left font-normal">ランク</th><th className="text-right font-normal">評価額</th><th className="text-left font-normal">分割候補</th></tr></thead>
                  <tbody>
                    {preview.map((r, i) => (
                      <tr key={i} style={{ borderTop: `1px solid ${C.borderSoft}`, background: r.splitCandidate ? `${C.amber}14` : "transparent" }}>
                        <td className="py-1" style={{ color: C.text }}>{r.name}</td>
                        <td style={{ color: C.textMuted }}>{r.account}</td>
                        <td><select value={r.category} onChange={(e) => updatePreviewRow(i, "category", e.target.value)} className="text-xs rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text }}>{CATEGORIES.map((c) => (<option key={c} value={c}>{c}</option>))}</select></td>
                        <td><select value={fxExposureOf(r)} onChange={(e) => updatePreviewRow(i, "fxManual", e.target.value)} className="text-xs rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text }}><option value="円">円</option><option value="ドル">ドル</option></select></td>
                        <td><select value={r.rank} onChange={(e) => updatePreviewRow(i, "rank", e.target.value)} className="text-xs rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text }}>{CATS.map((c) => (<option key={c} value={c}>{c}</option>))}</select></td>
                        <td className="text-right" style={{ color: C.text }}>¥{r.amount.toLocaleString()}</td>
                        <td>
                          {r.splitCandidate && (
                            <div className="flex items-center gap-1">
                              <span style={{ color: C.amber, fontSize: 10 }}>ゴールド+</span>
                              <select id={`split-pair-${i}`} defaultValue={r.suggestedPairCategory} className="text-xs rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text }}>{CATEGORIES.filter((c) => c !== "ゴールド").map((c) => (<option key={c} value={c}>{c}</option>))}</select>
                              <button onClick={() => splitPreviewRow(i, document.getElementById(`split-pair-${i}`).value)} className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: C.amber, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>分割する</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex gap-2 mt-4">
                <button onClick={confirmUpdate} className="text-xs px-4 py-1.5 rounded" style={{ background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>更新（この口座主のデータをCSVに同期）</button>
                <button onClick={confirmResetImport} className="text-xs px-4 py-1.5 rounded" style={{ background: C.rust, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>初期化（全削除して読み込み）</button>
                <button onClick={() => setPreview(null)} className="text-xs px-4 py-1.5 rounded" style={{ color: C.textMuted, background: "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>キャンセル</button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="mt-3 text-[10px] leading-relaxed" style={{ color: C.textDim }}>
        入力したデータはブラウザの IndexedDB（このデバイス・ブラウザ専用の永続ストレージ）に保存されます。次回起動時も同じデータから始まります。別のデバイス・ブラウザとは共有されません（PC⇄スマホ同期は今後の Cloudflare Worker 連携で対応予定）。
      </div>
    </FullScreenModal>
  );
}

/* ---------------- 詳細サマリー出力（AI相談用） ---------------- */
const LIFECYCLE_DEFAULT = { spouseWorking: true, phase: 1, annualWithdrawal: 4800000, returnTargetYears: 5, returnTargetMultiple: 2 };
// 固定ポジション（売却候補から常に除外する銘柄）の自動登録ルール。銘柄コードは保有銘柄データ側で変わりうるため
// 銘柄名の部分一致で判定する（オリエンタルランドは株主優待目的、ライト工業・コマツハウスはペット名義のため
// いずれも売却しない方針が確認済み）。保有銘柄データに一致する銘柄が現れた時点でfixedPositionsへ自動登録する。
const FIXED_POSITION_AUTO_RULES = [
  { pattern: /オリエンタルランド/, reason: "株主優待目的のため保有継続（売却しない）" },
  { pattern: /ライト工業/, reason: "ペット名義のため保有継続（売却しない）" },
  { pattern: /コマツハウス/, reason: "ペット名義のため保有継続（売却しない）" },
];
// 指数・テーマファンドの主要銘柄組入比率（目安値。実際の構成比・時期により異なる）。実質エクスポージャーの概算に使用。
const INDEX_COMPOSITION = {
  "FANG+": { TSLA: 0.10, NVDA: 0.10, MSFT: 0.10, AAPL: 0.10, AMZN: 0.10, GOOGL: 0.10, META: 0.10, NFLX: 0.10, AVGO: 0.10, CRWD: 0.10 },
  "SP500": { NVDA: 0.07, MSFT: 0.06, AAPL: 0.06, AMZN: 0.04, META: 0.03, GOOGL: 0.02, TSLA: 0.02, AVGO: 0.02 },
  "Nasdaq": { NVDA: 0.09, MSFT: 0.08, AAPL: 0.08, AMZN: 0.06, META: 0.05, GOOGL: 0.04, TSLA: 0.03, AVGO: 0.04 },
};
const EXPOSURE_TICKERS = ["TSLA", "NVDA", "MSFT", "AAPL", "AMZN", "GOOGL", "META", "NFLX", "AVGO", "CRWD"];
// 個別銘柄の直接保有と、指数・テーマファンド経由の間接保有を合算し、実質エクスポージャー（概算）を銘柄別に算出する。
function computeRealExposure(holdings) {
  const total = holdingsTotal(holdings) || 1;
  const acc = {};
  const add = (ticker, key, amount) => { acc[ticker] = acc[ticker] || { direct: 0, viaIndex: 0 }; acc[ticker][key] += amount; };
  for (const h of holdings) {
    const nameUpper = toHalfWidth(h.name).toUpperCase();
    for (const t of EXPOSURE_TICKERS) { if (nameUpper.includes(t)) add(t, "direct", h.amount); }
    const weights = h.name.includes("FANG+") ? INDEX_COMPOSITION["FANG+"] : INDEX_COMPOSITION[h.category];
    if (weights) { for (const t of EXPOSURE_TICKERS) { if (weights[t]) add(t, "viaIndex", h.amount * weights[t]); } }
  }
  return Object.entries(acc)
    .map(([ticker, v]) => ({ ticker, direct: Math.round(v.direct), viaIndex: Math.round(v.viaIndex), total: Math.round(v.direct + v.viaIndex), pct: Number((((v.direct + v.viaIndex) / total) * 100).toFixed(2)) }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);
}
// 直近の値動き（リターン・レンジ・ボラティリティ・移動平均・YTD/1年リターン）を価格系列から算出する。
function computeRecentStats(FULL) {
  const n = FULL.length;
  if (n < 2) return null;
  const last = FULL[n - 1];
  const dailyReturns = (arr) => arr.slice(1).map((p, i) => Number((((p.price / arr[i].price) - 1) * 100).toFixed(2)));
  const last10Returns = dailyReturns(FULL.slice(Math.max(0, n - 11))).slice(-10);
  const last20 = FULL.slice(Math.max(0, n - 20));
  const high20 = Math.max(...last20.map((p) => p.price));
  const low20 = Math.min(...last20.map((p) => p.price));
  const stdev = (arr) => { if (!arr.length) return null; const mean = arr.reduce((s, v) => s + v, 0) / arr.length; return Math.sqrt(arr.reduce((s, v) => s + (v - mean) ** 2, 0) / arr.length); };
  const vol20 = stdev(dailyReturns(FULL.slice(Math.max(0, n - 21))));
  const volFull = stdev(dailyReturns(FULL));
  const volRatio = (vol20 !== null && volFull) ? vol20 / volFull : null;
  const volLabel = volRatio === null ? "算出不可" : volRatio >= 1.5 ? "平常より高い" : volRatio <= 0.67 ? "平常より低い" : "平常水準";
  const ma = (k) => { const arr = FULL.slice(Math.max(0, n - k)); return arr.reduce((s, p) => s + p.price, 0) / arr.length; };
  const ma20 = n >= 5 ? ma(20) : null;
  const ma50 = n >= 5 ? ma(50) : null;
  const year = last.date.getFullYear();
  const ytdStart = FULL.find((p) => p.date.getFullYear() === year) ?? FULL[0];
  const ytdReturn = Number((((last.price / ytdStart.price) - 1) * 100).toFixed(1));
  const oneYearAgo = new Date(last.date); oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  const oneYearPoint = [...FULL].reverse().find((p) => p.date <= oneYearAgo) ?? FULL[0];
  const oneYearReturn = Number((((last.price / oneYearPoint.price) - 1) * 100).toFixed(1));
  return {
    last10Returns, high20: Number(high20.toFixed(2)), low20: Number(low20.toFixed(2)),
    vol20: vol20 !== null ? Number(vol20.toFixed(2)) : null, volRatio: volRatio !== null ? Number(volRatio.toFixed(2)) : null, volLabel,
    ma20: ma20 !== null ? Number(ma20.toFixed(2)) : null, ma50: ma50 !== null ? Number(ma50.toFixed(2)) : null,
    ma20Diff: ma20 ? Number((((last.price / ma20) - 1) * 100).toFixed(1)) : null,
    ma50Diff: ma50 ? Number((((last.price / ma50) - 1) * 100).toFixed(1)) : null,
    ytdReturn, oneYearReturn,
  };
}
// 前回サマリー生成時点の保有スナップショットと今回を比較し、売却・購入・大幅増減（5%超）した銘柄を差分として抽出する。
// 同じ銘柄名が複数口座主（楽天(shin)/楽天(saki)/moomoo）にまたがって保有されている場合、スナップショットのholdings配列には
// 口座主ごとに別レコードとして複数件入っている。`new Map(array.map(...))`は同名キーを合算せず後勝ちで
// 上書きしてしまうため、必ずcurMapと同じ「同名は合算する」ロジックで両方構築すること（片方だけ合算すると、
// 実際には資産が動いていなくても「前回は片方の口座主分のみ」対「今回は世帯合計」という食い違いが生じ、
// 数秒しか経っていないのに2倍・3倍のような不自然な差分が出てしまう＝今回発覚した不具合の直接原因）。
function computeHoldingsDiff(prevSnapshot, holdings) {
  if (!prevSnapshot || !prevSnapshot.holdings) return null;
  const prevMap = new Map();
  for (const h of prevSnapshot.holdings) prevMap.set(h.name, (prevMap.get(h.name) || 0) + h.amount);
  const curMap = new Map();
  for (const h of holdings) curMap.set(h.name, (curMap.get(h.name) || 0) + h.amount);
  const sold = [], bought = [], changed = [];
  for (const [name, amount] of prevMap) if (!curMap.has(name)) sold.push({ name, amount });
  for (const [name, amount] of curMap) {
    if (!prevMap.has(name)) bought.push({ name, amount });
    else {
      const prevAmount = prevMap.get(name);
      if (Math.abs(amount - prevAmount) / Math.max(prevAmount, 1) > 0.05) changed.push({ name, from: prevAmount, to: amount, diff: amount - prevAmount });
    }
  }
  return { prevDate: prevSnapshot.generatedAt, sold, bought, changed };
}
// 乖離±この幅（pt）以内のクラスは「ほぼ目標達成」とみなし売買対象から除外する（誤差・端数のノイズ吸収用）。
const DD3_REBALANCE_DIFF_THRESHOLD_PT = 1;
// 汎用リバランス提案：指定したtarget（A〜E目標モデル行、任意の節目を渡せる）に対する「現在の評価額 - 目標額」
// （diff_value）を求め、超過している各クラスからはその超過分そのものを、不足している各クラスへはその不足分
// そのものを目標に（＝乖離幅にそのまま比例して）売却・買付を配分する。乖離±1pt以内のクラスは対象外とする。
// 固定ポジション（fixedPositions）は売却候補から除外し、各クラス内の銘柄選定は金額降順のまま（既存踏襲）。
// 「現金」については、有効な現金系チェックポイント（direction:min）があれば、その不足額を上限にAクラスの
// 売却を抑えて現金を残す（Aクラス自体が超過中のみ・Aを現在の水準よりさらに超過させることはない）。
// targetにDD-3%行を渡せば「DD-3%到達時点を想定したプレビュー」（現在の実際のDDに関わらず算出）になり、
// effectiveModelRow（現在のDD到達段階の行）を渡せば「今まさに適用されるべき目標との比較」になる。
// どちらの用途で使うかは呼び出し側がtargetの選び方で決める（呼び出し側のコメント参照）。
function computeRebalancePlan(holdings, currentHoldingPct, fixedPositions, checkpoints, target) {
  const total = holdingsTotal(holdings);
  const deTargetPct = target.D + target.E;
  const deCurrentPct = currentHoldingPct.D + currentHoldingPct.E;

  const diffPct = Object.fromEntries(CATS.map((c) => [c, Number((currentHoldingPct[c] - target[c]).toFixed(2))]));
  const diffValue = Object.fromEntries(CATS.map((c) => [c, (diffPct[c] / 100) * total]));
  const excessCats = CATS.filter((c) => diffPct[c] > DD3_REBALANCE_DIFF_THRESHOLD_PT);
  const deficitCats = CATS.filter((c) => diffPct[c] < -DD3_REBALANCE_DIFF_THRESHOLD_PT);

  if (total <= 0 || excessCats.length === 0) return { needed: false, target, total, deTargetPct, deCurrentPct, diffPct, diffValue };

  // Aクラス自体が超過している場合に限り、現金系チェックポイント（不足方向）の不足額を、Aの超過分を上限に
  // 「売らずに現金として残す」枠として確保する（＝Aの実売却額をその分だけ減らす。買い増しではない）。
  let cashTopUp = 0;
  if (excessCats.includes("A")) {
    const cashCheckpoint = (checkpoints || []).find((cp) => cp.enabled && cp.direction === "min" && cp.targetType === "category" && (cp.targetValues || []).includes("現金"));
    if (cashCheckpoint) {
      const evaluated = evaluateCheckpoint(cashCheckpoint, holdings, total);
      cashTopUp = Math.min(evaluated?.overByValue ?? 0, Math.round(diffValue.A));
    }
  }

  const sellGoalByCat = Object.fromEntries(excessCats.map((c) => [c, Math.max(0, Math.round(diffValue[c]) - (c === "A" ? cashTopUp : 0))]));
  const picks = [];
  const sellByCat = Object.fromEntries(CATS.map((c) => [c, 0]));
  for (const cat of excessCats) {
    let remaining = sellGoalByCat[cat];
    if (remaining <= 0) continue;
    const candidates = holdings.filter((h) => h.rank === cat && fixedPositions[h.name] === undefined).slice().sort((a, b) => b.amount - a.amount);
    for (const h of candidates) {
      if (remaining <= 0) break;
      const sellAmount = Math.min(h.amount, remaining);
      picks.push({ name: h.name, rank: h.rank, amount: h.amount, sellAmount });
      sellByCat[cat] += sellAmount;
      remaining -= sellAmount;
    }
  }
  const sellGoal = Object.values(sellGoalByCat).reduce((s, v) => s + v, 0);
  const sellTotal = Object.values(sellByCat).reduce((s, v) => s + v, 0);
  const shortfall = Math.max(0, sellGoal - sellTotal);

  const sp500Candidate = holdings.filter((h) => h.category === "SP500").reduce((best, h) => (!best || h.amount > best.amount ? h : best), null);
  // 買付側：不足している各クラスへ不足額そのものを配分するのが目標だが、原資（実際に売却できた額）が
  // 不足する場合は全クラスに同じ比率を掛けて按分する（特定クラスだけ達成度が偏らないようにするため）。
  const buyGoalByCat = Object.fromEntries(deficitCats.map((c) => [c, Math.round(-diffValue[c])]));
  const buyGoalTotal = Object.values(buyGoalByCat).reduce((s, v) => s + v, 0);
  const buyScale = buyGoalTotal > 0 ? Math.min(1, sellTotal / buyGoalTotal) : 0;
  const buyByCat = Object.fromEntries(deficitCats.map((c) => [c, Math.round(buyGoalByCat[c] * buyScale)]));
  const buyExampleByCat = Object.fromEntries(deficitCats.map((c) => {
    if (c === "C") return [c, sp500Candidate];
    return [c, holdings.filter((h) => h.rank === c).reduce((best, h) => (!best || h.amount > best.amount ? h : best), null)];
  }));
  const buyPicks = deficitCats.map((c) => ({ cat: c, amount: buyByCat[c], example: buyExampleByCat[c]?.name ?? null }));
  const buyTotal = Object.values(buyByCat).reduce((s, v) => s + v, 0);

  const currentAmount = Object.fromEntries(CATS.map((c) => [c, (currentHoldingPct[c] / 100) * total]));
  const newAmount = Object.fromEntries(CATS.map((c) => [c, currentAmount[c] - (sellByCat[c] || 0) + (buyByCat[c] || 0)]));
  // 達成度：この提案の実行で「現状→目標」のギャップ（gapBefore）がどれだけ縮まるか（gapAfter）を割合で示す。
  // 全クラスで同じロジック（乖離そのものを目標に按分）を適用しているため、原資不足によるクラス間の
  // 達成度の差は「保有量・原資の制約」によるものであり、優先順位による恣意的な差ではない。
  const projection = CATS.map((cat) => {
    const curPct = currentHoldingPct[cat];
    const newPct = (newAmount[cat] / total) * 100;
    const tgtPct = target[cat];
    const gapBefore = curPct - tgtPct;
    const gapAfter = newPct - tgtPct;
    const achievement = Math.abs(gapBefore) < DD3_REBALANCE_DIFF_THRESHOLD_PT ? 100 : Math.max(0, Math.min(100, (1 - Math.abs(gapAfter) / Math.abs(gapBefore)) * 100));
    return { cat, curPct, newPct, tgtPct, achievement };
  });

  return { needed: true, target, total, deTargetPct, deCurrentPct, diffPct, diffValue, sellGoal, sellTotal, shortfall, picks, buyPicks, buyTotal, cashTopUp, projection };
}
function buildDD3RebalanceLines(plan, amt) {
  const L = [];
  L.push("【DD-3%リバランス提案】");
  if (!plan.needed) {
    L.push(`現在の配分はDD-3%到達時モデルの目標との乖離が全クラスで±${DD3_REBALANCE_DIFF_THRESHOLD_PT}pt以内のため、追加の売却提案はありません。`);
    return L;
  }
  L.push(`売却対象: 目標比${DD3_REBALANCE_DIFF_THRESHOLD_PT}pt超で超過している各クラスから、超過分に比例して合計${amt(plan.sellTotal)}を売却（世帯全体の${((plan.sellTotal / plan.total) * 100).toFixed(1)}%）`);
  if (plan.shortfall > 0) L.push(`※ 超過クラスの保有合計だけでは目標額${amt(plan.sellGoal)}に${amt(plan.shortfall)}不足しています（保有分を全て売却する前提の金額です）。`);
  if (plan.cashTopUp > 0) L.push(`※ Aクラスのうち${amt(plan.cashTopUp)}は現金チェックポイントの目標維持のため売却せず温存します（Aクラスを現状よりさらに超過させることはありません）。`);
  L.push("売却銘柄候補（クラス別・超過幅の大きいクラスほど多く売却）:");
  if (!plan.picks.length) L.push("  （固定ポジション以外に超過クラスの保有がありません）");
  for (const p of plan.picks) L.push(`  * ${p.name} ${amt(p.amount)}（${p.rank}クラス） → 売却推奨額 ${amt(p.sellAmount)}`);
  L.push("");
  L.push("買付提案（不足幅に比例して配分）:");
  if (!plan.buyPicks.length && plan.cashTopUp <= 0) L.push("  （不足しているクラスがありません）");
  for (const b of plan.buyPicks) L.push(`  * ${b.cat}クラス: ${amt(b.amount)} 買付推奨${b.example ? `（例）${b.example} へ追加` : "（該当クラスの既存保有なし・新規検討）"}`);
  if (plan.cashTopUp > 0) L.push(`  * 現金（Aクラス内）: ${amt(plan.cashTopUp)} を売却せず現金のまま温存`);
  L.push("");
  L.push("実行後のポートフォリオ（予想）:");
  for (const p of plan.projection) L.push(`  * ${p.cat}: ${p.curPct.toFixed(1)}% → ${p.newPct.toFixed(1)}%（目標${p.tgtPct}%・達成度${p.achievement.toFixed(0)}%）`);
  return L;
}
// 保有銘柄詳細（楽天証券CSVの内容をテキスト化）：口座主ごとの明細テーブル・ランク別/カテゴリー別サマリー。
// 銘柄コードはCSVに含まれる場合のみ銘柄名の先頭に付与済み（parseRakutenCSV参照）のため、別列には分けていない。
// 前日比はCSVから取得できないため「—」表示（Rakuten CSVに前日比列が含まれれば対応可能）。
function buildHoldingsDetailLines(holdings, amt) {
  const total = holdingsTotal(holdings);
  const L = [];
  L.push("【保有銘柄詳細（楽天証券CSVデータ）】");
  L.push("");
  const owners = [...new Set(holdings.map((h) => h.owner))];
  for (const owner of owners) {
    const rows = [...holdings.filter((h) => h.owner === owner)].sort((a, b) => b.amount - a.amount);
    const subtotal = rows.reduce((s, h) => s + h.amount, 0);
    L.push(`■ ${owner}口座の保有銘柄`);
    L.push("銘柄名 | カテゴリー | ランク | 口座種別 | 評価額 | 構成比 | 前日比");
    for (const h of rows) L.push(`${h.name} | ${h.category} | ${h.rank} | ${h.account} | ${amt(h.amount)} | ${((h.amount / (total || 1)) * 100).toFixed(1)}% | —`);
    L.push(`小計: ${amt(subtotal)}（世帯全体に占める割合: ${((subtotal / (total || 1)) * 100).toFixed(1)}%）`);
    L.push("");
  }
  L.push("※前日比は現在のCSV取り込み内容に含まれないため「—」表示です。");
  L.push("");
  L.push("■ ランク別保有銘柄サマリー");
  for (const cat of CATS) {
    const rows = holdings.filter((h) => h.rank === cat);
    L.push(`${cat}: ${rows.length}件 ${amt(rows.reduce((s, h) => s + h.amount, 0))}`);
  }
  L.push("");
  L.push("■ カテゴリー別保有銘柄サマリー");
  for (const g of sortGroupedForView(groupByField(holdings, "category"), "category")) {
    const count = holdings.filter((h) => h.category === g.name).length;
    L.push(`${g.name}: ${count}件 ${amt(g.value)}`);
  }
  return L;
}
function fmtDateTimeJST(date) {
  try {
    const parts = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date);
    const get = (t) => parts.find((p) => p.type === t)?.value;
    return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")} JST`;
  } catch (e) { return date.toISOString(); }
}
// 保有資産の明細（全銘柄）：銘柄名・口座・評価額・構成比・リスククラス。そのままAIに渡して分析できるよう、Markdownの表にする。
// 並びはリスククラス（A→E）ごと、同じクラスの中は評価額の大きい順。クラスごとの小計と、口座ごとのデータ日付も添える。
function holdingsDetailLines(ctx) {
  const { holdings, detailHoldings, holdingsDates = {}, rankLabels = {}, fixedPositions = {}, hideAmounts } = ctx;
  const list = (detailHoldings && detailHoldings.length ? detailHoldings : holdings).filter((h) => Number.isFinite(h.amount) && h.amount !== 0);
  const total = list.reduce((s, h) => s + h.amount, 0) || 1;
  const order = ["A", "B", "C", "D", "E"];
  const clsOf = (h) => (order.includes(h.rank) ? h.rank : "他");
  const sorted = [...list].sort((a, b) => (order.indexOf(clsOf(a)) + 1 || 9) - (order.indexOf(clsOf(b)) + 1 || 9) || b.amount - a.amount);
  const yenFull = (v) => `${Math.round(v).toLocaleString()}円`;
  const pct = (v) => `${((v / total) * 100).toFixed(1)}%`;
  const cell = (v) => String(v ?? "—").replace(/\|/g, "／").trim() || "—";
  const L = [];
  L.push(`■ 保有資産の明細（全${sorted.length}件${hideAmounts ? "" : `・合計 ${yenFull(total)}`}）`);
  const dates = Object.entries(holdingsDates).filter(([, v]) => v).sort(([a], [b]) => a.localeCompare(b));
  if (dates.length) L.push(`データ日付（口座ごとの最新の取り込み）: ${dates.map(([k, v]) => `${ownerDisplayLabel(k)} ${fmtDateSlash(v)}`).join("、")}`);
  const labels = order.filter((c) => rankLabels[c]).map((c) => `${c}=${rankLabels[c]}`);
  if (labels.length) L.push(`リスククラスの中身: ${labels.join(" / ")}`);
  L.push("");
  L.push(`| リスククラス | 銘柄 | 口座 | 区分 | カテゴリー | 通貨 | ${hideAmounts ? "" : "評価額 | "}構成比 |`);
  L.push(`|---|---|---|---|---|---|${hideAmounts ? "" : "---:|"}---:|`);
  for (const h of sorted) {
    const name = `${cell(h.name)}${fixedPositions[h.name] !== undefined ? "（固定）" : ""}`;
    L.push(`| ${clsOf(h)} | ${name} | ${cell(h.owner ? ownerDisplayLabel(h.owner) : "楽天証券")} | ${cell(h.account)} | ${cell(h.category)} | ${cell(fxExposureOf(h))} | ${hideAmounts ? "" : `${yenFull(h.amount)} | `}${pct(h.amount)} |`);
  }
  L.push("");
  const sub = [...order, "他"].map((c) => [c, sorted.filter((h) => clsOf(h) === c).reduce((s, h) => s + h.amount, 0)]).filter(([, v]) => v);
  L.push(`クラス別小計: ${sub.map(([c, v]) => `${c} ${hideAmounts ? "" : `${yenFull(v)}（`}${pct(v)}${hideAmounts ? "" : "）"}`).join(" / ")}`);
  return L;
}

function buildSummaryMarkdown(ctx) {
  const { d, holdings, currentHoldingPct, effectiveModelRow, blocks, rankLabels, lifecycle, fixedPositions, checkpoints, recentStats, exposure, diff, consultQuestion, hideAmounts, generatedAt, crashFrequency, scope } = ctx;
  const includeAsset = scope !== "sp500";
  const includeSp500 = scope !== "asset";
  const scopeLabel = scope === "asset" ? "資産状況" : scope === "sp500" ? "SP500情報" : "資産状況＋SP500情報";
  const total = holdingsTotal(holdings);
  const cashHoldings = holdings.filter((h) => h.category === "現金");
  const cash = cashHoldings.reduce((s, h) => s + h.amount, 0);
  const cashByCcy = groupByField(cashHoldings, "currency");
  const cashJPY = cashByCcy.find((c) => c.name === "円")?.value ?? 0;
  const cashForeign = cashByCcy.find((c) => c.name === "ドル")?.value ?? 0;
  const cashYears = lifecycle.annualWithdrawal > 0 ? (cash / lifecycle.annualWithdrawal).toFixed(1) : "—";
  const yen = (v) => `${Math.round(v / 10000).toLocaleString()}万円`;
  const amt = (v) => hideAmounts ? `${((v / (total || 1)) * 100).toFixed(1)}%` : yen(v);

  const L = [];
  L.push(`【DD戦略ダッシュボード 詳細サマリー（${scopeLabel}）】`);
  L.push(`生成: ${fmtDateTimeJST(generatedAt)} / データ最終日: ${fmtYMD(d.last.date)}（米国時間）`);
  if (includeAsset) {
    L.push(`世帯総資産: ${amt(total)}（うち現金${amt(cash)}）`);
    L.push(`ライフステージ: ${lifecycle.spouseWorking ? "配偶者就労中" : "配偶者非就労"}（フェーズ${lifecycle.phase}）/ 取り崩し年${amt(lifecycle.annualWithdrawal)}`);
  }
  L.push("");

  if (includeSp500) {
    const openDayChg = dayChangePct(d);
    const openDdCat = ddCategoryInfo(d.currentDD, crashFrequency);
    const openRecent7 = recentNTradingDays(d.FULL, 7);
    L.push("■ 冒頭スライド用（前日比・DD確率・直近7営業日）");
    L.push(buildOpeningSlideNarration(openDayChg, d.currentDD, openDdCat));
    L.push(`直近7営業日: ${openRecent7.map((pt) => `${fmtYMD(pt.date)} $${pt.price.toFixed(2)}（DD${pt.dd.toFixed(1)}%）`).join(" / ")}`);
    L.push("");
    L.push("■ VOO 状況");
    L.push(`現在値 $${d.currentPrice.toFixed(2)} / ATH $${d.currentATH.toFixed(2)}（${fmtYMD(d.athDate)}） / DD ${d.currentDD.toFixed(1)}%`);
    L.push(`モード: ${d.mode}${d.isDrawdown ? `（DD開始＝ATH翌日から${d.daysSinceATH}営業日経過）` : ""}`);
    const sa = d.speedAlert;
    if (sa.level === "normal") L.push("DD加速度: 待機中（DD3%未到達）");
    else if (sa.level === "pending5") L.push(`DD加速度: DD3%到達（${sa.d3Date ? fmtYMD(sa.d3Date) : "—"}）後${sa.daysSinceDD3}営業日経過、DD5%未達${sa.hint ? `（${sa.hint}）` : ""}`);
    else if (sa.level === "confirmed5") L.push(`DD加速度: DD3%到達${sa.d3Date ? fmtYMD(sa.d3Date) : "—"} / DD5%到達${sa.d5Date ? fmtYMD(sa.d5Date) : "—"} / 3→5%速度${sa.speed35}営業日 → 警戒度「${sa.warnLabel}」（この先DD15%到達確率${sa.deepProb["-15"] ?? "—"}%）`);
    else if (sa.level === "deep8") L.push(`DD加速度: 警戒度「${sa.warnLabel}」（3→8%速度${sa.speed38 ?? "—"}営業日・${sa.speed38Category ?? "—"}）`);
    L.push("");
    L.push("【直近の値動き】");
    if (recentStats) {
      L.push(`直近10営業日リターン: ${recentStats.last10Returns.map((r) => (r >= 0 ? `+${r}` : `${r}`)).join(", ")}%`);
      L.push(`直近20営業日レンジ: $${recentStats.low20}〜$${recentStats.high20}`);
      L.push(`20日ボラティリティ: ${recentStats.vol20 ?? "—"}%（${recentStats.volLabel}）`);
      L.push(`MA20 $${recentStats.ma20 ?? "—"}（現在値比${recentStats.ma20Diff !== null ? (recentStats.ma20Diff >= 0 ? "+" : "") + recentStats.ma20Diff + "%" : "—"}） / MA50 $${recentStats.ma50 ?? "—"}（現在値比${recentStats.ma50Diff !== null ? (recentStats.ma50Diff >= 0 ? "+" : "") + recentStats.ma50Diff + "%" : "—"}）`);
      L.push(`YTD ${recentStats.ytdReturn >= 0 ? "+" : ""}${recentStats.ytdReturn}% / 直近1年 ${recentStats.oneYearReturn >= 0 ? "+" : ""}${recentStats.oneYearReturn}%`);
    } else {
      L.push("データ不足のため算出できません。");
    }
    L.push("");
    L.push("【トラックレコード要約】");
    L.push(`読み込み済みトラックレコード: 約${d.trackRecord.totalYears.toFixed(0)}年・DD3%到達${d.trackRecord.n}局面（DD3%は年${d.trackRecord.ddFreqPerYear !== null ? d.trackRecord.ddFreqPerYear.toFixed(1) : "—"}回のペース）`);
    L.push("");

    if (crashFrequency && crashFrequency.length) {
      L.push("■ 暴落発生確率（SP500実績ベース、下落エピソードが各節目を超えた頻度から算出）");
      L.push("節目 | 発生回数 | 平均間隔 | 前回発生 | 今後1年以内の確率 | 前年平均騰落率 | 前年プラス率");
      for (const r of crashFrequency) {
        L.push(`DD${r.threshold}%超 | ${r.count}件${r.lowSample ? "（参考値）" : ""} | ${r.avgIntervalYears != null ? `${r.avgIntervalYears}年に1度` : "—"} | ${r.lastOccurrence ? `${r.lastOccurrence.year}年（${r.yearsSinceLast}年経過）` : "発生なし"} | ${r.nextYearProbability != null ? `${r.nextYearProbability}%` : "—"} | ${r.priorYearAvg != null ? `${r.priorYearAvg > 0 ? "+" : ""}${r.priorYearAvg}%` : "—"} | ${r.priorYearPositiveShare != null ? `${r.priorYearPositiveShare}%` : "—"}`);
      }
      L.push("過去の発生年（節目別）:");
      for (const r of crashFrequency) L.push(`  DD${r.threshold}%超: ${r.occurrences.length ? r.occurrences.map((o) => o.year).join(", ") : "該当なし"}`);
      L.push("");
    }

    L.push("■ 過去のDD局面一覧（読み込み済み全期間・DD3%以上・全件）");
    if (!d.episodes.length) L.push("該当局面なし");
    for (const ep of d.episodes) {
      L.push(`${fmtYMD(ep.athDate)} ATH$${ep.athPrice.toFixed(2)} → 底値${fmtYMD(ep.troughDate)} $${ep.troughPrice.toFixed(2)}（DD${ep.troughDD.toFixed(1)}%） → ${ep.isOngoing ? "未回復（進行中）" : `回復${fmtYMD(ep.recoveryDate)} $${ep.recoveryPrice.toFixed(2)}`}`);
    }
    L.push("");
  }

  if (includeAsset) {
    L.push(`■ A〜E リスク分類（モデル: ${effectiveModelRow.label}）`);
    for (const cat of CATS) {
      const cur = currentHoldingPct[cat];
      const tgt = effectiveModelRow[cat];
      const diffPt = Number((cur - tgt).toFixed(1));
      L.push(`${cat}（${rankLabels[cat]}）: 現状${cur.toFixed(1)}%（目標${tgt}%）${diffPt >= 0 ? "+" : ""}${diffPt}pt`);
    }
    L.push(`ブロック: A+B ${blocks.AB.cur.toFixed(1)}%（目標${blocks.AB.tgt}%） / C ${blocks.Cb.cur.toFixed(1)}%（目標${blocks.Cb.tgt}%） / D+E ${blocks.DE.cur.toFixed(1)}%（目標${blocks.DE.tgt}%）`);
    L.push("");
    L.push("■ DD戦略モデル：全節目（+15%〜DD-50%）のA〜E目標配分と現状比較（DD-5〜DD-30%は効率カーブに基づく動的配分）");
    L.push("節目 | A | B | C | D | E （各セルは 現状%→目標%(差pt) ）");
    for (const row of d.trackRecord.dynamicModelRows) {
      const cells = CATS.map((cat) => { const cur = currentHoldingPct[cat]; const diffPt = Number((cur - row[cat]).toFixed(1)); return `${cat} ${cur.toFixed(1)}→${row[cat]}(${diffPt >= 0 ? "+" : ""}${diffPt})`; });
      L.push(`${row.label}${row.label === effectiveModelRow.label ? "（現在地）" : ""}: ${cells.join(" / ")}`);
    }
    L.push("");

    const fixedNames = Object.keys(fixedPositions);
    if (fixedNames.length) {
      L.push("【固定ポジション（調整対象外）】");
      for (const name of fixedNames) {
        const amount = holdings.filter((h) => h.name === name).reduce((s, h) => s + h.amount, 0);
        L.push(`${name}: ${amt(amount)}${fixedPositions[name] ? `（${fixedPositions[name]}）` : ""}`);
      }
    }
    L.push("");

    const dd3Plan = computeRebalancePlan(holdings, currentHoldingPct, fixedPositions, checkpoints, MODEL_ROWS.find((r) => r.label === "DD-3%"));
    L.push(d.currentDD <= -3 ? "⚠ 現在DD-3%以下です。以下は今すぐ実行を検討できる提案です。" : "（現在DD-3%未到達のため、以下はDD-3%到達時点を想定したシミュレーションです）");
    for (const line of buildDD3RebalanceLines(dd3Plan, amt)) L.push(line);
    L.push("");

    for (const line of holdingsDetailLines(ctx)) L.push(line);
    if (diff) {
      L.push("");
      L.push(`【前回サマリー（${fmtDateTimeJST(new Date(diff.prevDate))}）からの変更点】`);
      if (!diff.sold.length && !diff.bought.length && !diff.changed.length) L.push("変更なし");
      for (const s of diff.sold) L.push(`売却: ${s.name}（${amt(s.amount)}）`);
      for (const b of diff.bought) L.push(`購入: ${b.name}（${amt(b.amount)}）`);
      for (const c of diff.changed) L.push(`変更: ${c.name} ${amt(c.from)}→${amt(c.to)}`);
    } else {
      L.push("");
      L.push("（前回サマリーの記録がないため、変更点は次回から表示されます）");
    }
    if (exposure.length) {
      L.push("");
      L.push("【実質エクスポージャー（概算・指数組入比率は目安値）】");
      for (const e of exposure.slice(0, 8)) L.push(`${e.ticker}: 実質${amt(e.total)}（直接${amt(e.direct)} + 指数経由${amt(e.viaIndex)}、世帯${e.pct}%）`);
    }
    L.push("");

    L.push("■ カテゴリー / 通貨");
    const catGroups = sortGroupedForView(groupByField(holdings, "category"), "category");
    L.push(catGroups.map((g) => `${g.name} ${((g.value / (total || 1)) * 100).toFixed(1)}%`).join(" / "));
    const ccyGroups = groupByField(holdings, "fxExposure");
    L.push(ccyGroups.map((g) => `${g.name} ${((g.value / (total || 1)) * 100).toFixed(1)}%`).join(" / "));
    L.push("");

    L.push("■ 現金・取り崩し・ライフステージ");
    L.push(`現金: ${amt(cash)}（円${amt(cashJPY)} / 外貨${amt(cashForeign)}）= 生活費${cashYears}年分`);
    L.push(`年間取り崩し額: ${amt(lifecycle.annualWithdrawal)}`);
    L.push(`${lifecycle.spouseWorking ? "配偶者就労中" : "配偶者非就労"} / フェーズ${lifecycle.phase}（${lifecycle.phase === 1 ? "攻めOK" : "守り厚く"}）`);
    L.push("");

    L.push("■ リターン目標");
    const requiredCagr = lifecycle.returnTargetYears > 0 ? (Math.pow(lifecycle.returnTargetMultiple, 1 / lifecycle.returnTargetYears) - 1) * 100 : null;
    L.push(`目標: ${lifecycle.returnTargetYears}年で${lifecycle.returnTargetMultiple}倍（必要CAGR ${requiredCagr !== null ? requiredCagr.toFixed(1) : "—"}%）`);
    L.push("");

    L.push("■ 相談したいこと");
    L.push(consultQuestion?.trim() || "（空欄）");
    L.push("");

    for (const line of buildHoldingsDetailLines(holdings, amt)) L.push(line);
    L.push("");
  }
  L.push("---");
  L.push("※本サマリーは判断補助であり投資助言ではありません。過去確率・トラックレコードは傾向であり将来を保証しません。最終判断はご自身で行ってください。");
  return L.join("\n");
}
// dシェイプ（computeAllの戻り値）から、AI向けJSON出力用の基礎統計＋全履歴トラックレコードを抜き出す（SP500/VOO/QQQで共通利用）。
function summarizeSeriesForJSON(dObj) {
  if (!dObj) return null;
  return {
    price: dObj.currentPrice, ath: dObj.currentATH, ath_date: fmtYMD(dObj.athDate), dd_pct: dObj.currentDD, mode: dObj.mode,
    data_last_date: dObj.last.date.toISOString().slice(0, 10), data_points: dObj.FULL.length, data_first_date: dObj.FULL[0].date.toISOString().slice(0, 10),
    acceleration: { level: dObj.speedAlert.level, warn_label: dObj.speedAlert.warnLabel ?? null, speed_3to5: dObj.speedAlert.speed35 ?? null, d3_date: dObj.speedAlert.d3Date ? fmtYMD(dObj.speedAlert.d3Date) : null, d5_date: dObj.speedAlert.d5Date ? fmtYMD(dObj.speedAlert.d5Date) : null },
    track_record_full: dObj.trackRecord,
    dd_episodes: dObj.episodes.map((ep) => ({ ath_date: fmtYMD(ep.athDate), ath_price: ep.athPrice, trough_date: fmtYMD(ep.troughDate), trough_price: ep.troughPrice, trough_dd_pct: ep.troughDD, recovery_date: ep.recoveryDate ? fmtYMD(ep.recoveryDate) : null, recovery_price: ep.recoveryPrice, is_ongoing: ep.isOngoing })),
  };
}
function buildSummaryJSON(ctx) {
  const { d, dVoo, dQqq, holdings, currentHoldingPct, effectiveModelRow, blocks, rankLabels, lifecycle, fixedPositions, checkpoints, recentStats, exposure, diff, consultQuestion, hideAmounts, generatedAt, crashFrequency, scope } = ctx;
  const includeAsset = scope !== "sp500";
  const includeSp500 = scope !== "asset";
  const total = holdingsTotal(holdings);
  const cashHoldings = holdings.filter((h) => h.category === "現金");
  const cash = cashHoldings.reduce((s, h) => s + h.amount, 0);
  const cashByCcy = groupByField(cashHoldings, "currency");
  const val = (v) => hideAmounts ? null : Math.round(v);
  // バックテスト用の生の日次価格系列（[日付, 終値]の配列。長期データを取り込むほど件数が増える＝これが本サマリーの主目的）。
  const seriesToPairs = (dObj) => dObj.FULL.map((p) => [p.date.toISOString().slice(0, 10), p.price]);

  const sp500Part = !includeSp500 ? {} : (() => {
    const openDayChg = dayChangePct(d);
    const openDdCat = ddCategoryInfo(d.currentDD, crashFrequency);
    const openRecent7 = recentNTradingDays(d.FULL, 7);
    return {
      // 動画・ショート動画制作で、最初のスライド（冒頭の一言）として使う想定の要約。
      opening_slide: {
        day_change_pct: openDayChg !== null ? Number(openDayChg.toFixed(2)) : null,
        dd_pct: d.currentDD,
        dd_category: openDdCat.label,
        dd_category_threshold_pct: openDdCat.thresholdPct,
        dd_category_avg_interval_years: openDdCat.avgIntervalYears,
        narration: buildOpeningSlideNarration(openDayChg, d.currentDD, openDdCat),
        chart_instruction: "直近7営業日のチャートを動的折れ線グラフで表示する",
        recent_7_trading_days: openRecent7.map((pt) => ({ date: pt.date.toISOString().slice(0, 10), price: pt.price, dd_pct: pt.dd })),
      },
      sp500: { ...summarizeSeriesForJSON(d), recent: recentStats },
      crash_risk: {
        note: "SP500の下落エピソードが各節目（5%刻み、-10%〜-45%）を超えた頻度・直近の発生年・今後1年以内の発生確率の目安（ポアソン過程近似）。前年の傾向は各発生年の前年（暦年）騰落率の集計。過去の実績は将来を保証しません。",
        thresholds: (crashFrequency || []).map((r) => ({
          threshold_pct: r.threshold,
          occurrence_count: r.count,
          coverage_years: r.coverageYears,
          avg_interval_years: r.avgIntervalYears,
          last_occurrence_year: r.lastOccurrence?.year ?? null,
          last_occurrence_date: r.lastOccurrence?.date ? r.lastOccurrence.date.toISOString().slice(0, 10) : null,
          years_since_last: r.yearsSinceLast,
          next_year_probability_pct: r.nextYearProbability,
          prior_year_avg_return_pct: r.priorYearAvg,
          prior_year_positive_share_pct: r.priorYearPositiveShare,
          low_sample: r.lowSample,
          occurrences: r.occurrences.map((o) => ({ year: o.year, date: o.date ? o.date.toISOString().slice(0, 10) : null, episode_min_dd_pct: Number(o.min_dd.toFixed(1)) })),
        })),
      },
      voo: dVoo ? summarizeSeriesForJSON(dVoo) : null,
      qqq: dQqq ? summarizeSeriesForJSON(dQqq) : null,
      price_series: {
        note: "各配列は[日付, 終値]の全履歴（読み込み済み全期間）。バックテスト・独自分析にそのまま使用可能。",
        sp500: seriesToPairs(d),
        voo: dVoo ? seriesToPairs(dVoo) : null,
        qqq: dQqq ? seriesToPairs(dQqq) : null,
      },
    };
  })();

  const assetPart = !includeAsset ? {} : {
    household_total: val(total),
    lifecycle: { spouse_working: lifecycle.spouseWorking, phase: lifecycle.phase, annual_withdrawal: val(lifecycle.annualWithdrawal) },
    dd_strategy: {
      note: "DD戦略：VOOがATHから-3%以上下落する節目ごとにA〜E配分をこのモデルに沿って調整する。値は目標構成比(%)。DD-5〜DD-30%はDD到達水準別フォワードリターン効率カーブに基づき、読み込み済みトラックレコードから動的に再配分される（allocation_model_staticは比較用の固定モデル）。",
      milestones_pct: MILESTONES,
      allocation_model: d.trackRecord.dynamicModelRows,
      allocation_model_static: MODEL_ROWS,
      current_model_row: effectiveModelRow.label,
      checkpoints: (checkpoints || []).filter((cp) => cp.enabled).map((cp) => ({ label: cp.label, target_type: cp.targetType, target_values: cp.targetValues, direction: cp.direction, threshold_pct: cp.thresholdPct, evaluation: evaluateCheckpoint(cp, holdings, total)?.text ?? null })),
    },
    allocation: Object.fromEntries(CATS.map((cat) => [cat, { value: val((currentHoldingPct[cat] / 100) * total), pct: currentHoldingPct[cat], model_pct: effectiveModelRow[cat], diff_pt: Number((currentHoldingPct[cat] - effectiveModelRow[cat]).toFixed(1)), categories: rankLabels[cat] }])),
    allocation_vs_all_milestones: d.trackRecord.dynamicModelRows.map((row) => ({ milestone: row.label, is_current: row.label === effectiveModelRow.label, cats: Object.fromEntries(CATS.map((cat) => [cat, { current_pct: currentHoldingPct[cat], target_pct: row[cat], diff_pt: Number((currentHoldingPct[cat] - row[cat]).toFixed(1)) }])) })),
    blocks: { AB: blocks.AB, C: blocks.Cb, DE: blocks.DE },
    fixed_positions: Object.entries(fixedPositions).map(([name, reason]) => {
      const matches = holdings.filter((h) => h.name === name);
      return { name, rank: matches[0]?.rank ?? null, reason, holding_value: val(matches.reduce((s, h) => s + h.amount, 0)) };
    }),
    dd3_rebalance_plan: (() => {
      // needed / currently_actionable の意味づけ：
      //   ・needed：DD-3%到達時点を想定した固定ターゲット（dd3Plan）、または「今まさに適用されるべき
      //     現在のDD到達段階の目標」（currentPlan＝effectiveModelRow基準）のいずれかで、乖離が
      //     diff_threshold_ptを超えるクラスが1つでもあればtrue。「いつか対応が要りそうか」の先読み指標。
      //   ・currently_actionable：今すぐ実行すべきかどうか。(a)実際にDD-3%以下へ到達している、または
      //     (b)実際の到達有無に関わらず現在のDD到達段階（ATH等）の目標からの乖離自体が閾値を超えている、
      //     のいずれかで独立にtrueになる（ATH更新モード中でも配分が大きく崩れていれば是正が必要なため）。
      //   ・両者が異なるケース：例えばDD-3%到達時の目標（dd3Plan）だと乖離が出るが、現在のDD到達段階の
      //     目標（currentPlan）には十分収まっており、かつ実際のDDも-3%に届いていない場合、
      //     needed:true（将来DD-3%に届けば対応が要る）・currently_actionable:false（今は何もしなくてよい）
      //     となる。currently_actionable:trueの場合、提示するプラン内容はdd3Planではなく必ずcurrentPlan
      //     （今の段階の目標に対する是正内容）を使う。DD-3%以下に到達済みの場合はeffectiveModelRowが
      //     自動的にDD-3%以下の行になるため、currentPlanがその状況も正しく反映する。
      const dd3Plan = computeRebalancePlan(holdings, currentHoldingPct, fixedPositions, checkpoints, MODEL_ROWS.find((r) => r.label === "DD-3%"));
      const currentPlan = computeRebalancePlan(holdings, currentHoldingPct, fixedPositions, checkpoints, effectiveModelRow);
      const currentlyActionable = d.currentDD <= -3 || currentPlan.needed;
      const needed = dd3Plan.needed || currentPlan.needed;
      if (!needed) return { needed: false, currently_actionable: false, de_current_pct: dd3Plan.deCurrentPct, de_target_pct: dd3Plan.deTargetPct };
      const plan = currentlyActionable ? currentPlan : dd3Plan;
      return {
        needed: true, currently_actionable: currentlyActionable,
        active_target_model: currentlyActionable ? effectiveModelRow.label : dd3Plan.target.label,
        diff_threshold_pt: DD3_REBALANCE_DIFF_THRESHOLD_PT,
        diff_by_class: Object.fromEntries(CATS.map((c) => [c, { diff_pt: plan.diffPct[c], diff_value: val(plan.diffValue[c]) }])),
        sell_total: val(plan.sellTotal), sell_goal: val(plan.sellGoal), shortfall: val(plan.shortfall),
        sell_candidates: plan.picks.map((p) => ({ name: p.name, rank: p.rank, holding_value: val(p.amount), sell_amount: val(p.sellAmount) })),
        buy_total: val(plan.buyTotal), buy_by_class: plan.buyPicks.map((b) => ({ cat: b.cat, amount: val(b.amount), example: b.example })),
        cash_top_up: val(plan.cashTopUp),
        projection: plan.projection.map((p) => ({ cat: p.cat, current_pct: p.curPct, new_pct: Number(p.newPct.toFixed(1)), target_pct: p.tgtPct, achievement_pct: Number(p.achievement.toFixed(0)) })),
      };
    })(),
    holdings_as_of: ctx.holdingsDates ?? {},
    holdings: ((list) => { const t = list.reduce((a, h) => a + h.amount, 0) || 1; return list.map((h) => ({ name: h.name, account: h.account, owner: h.owner, category: h.category, currency: fxExposureOf(h), rank: h.rank, value: val(h.amount), pct_of_total: Number(((h.amount / t) * 100).toFixed(1)), day_change_pct: null, fixed: fixedPositions[h.name] !== undefined })); })(ctx.detailHoldings && ctx.detailHoldings.length ? ctx.detailHoldings : holdings),
    rank_summary: Object.fromEntries(CATS.map((cat) => [cat, { count: holdings.filter((h) => h.rank === cat).length, value: val(holdings.filter((h) => h.rank === cat).reduce((s, h) => s + h.amount, 0)) }])),
    category_summary: Object.fromEntries(sortGroupedForView(groupByField(holdings, "category"), "category").map((g) => [g.name, { count: holdings.filter((h) => h.category === g.name).length, value: val(g.value) }])),
    changes_since_last: diff ? { prev_generated_at: diff.prevDate, sold: diff.sold.map((s) => ({ name: s.name, value: val(s.amount) })), bought: diff.bought.map((b) => ({ name: b.name, value: val(b.amount) })), changed: diff.changed.map((c) => ({ name: c.name, from: val(c.from), to: val(c.to) })) } : null,
    real_exposure: exposure.map((e) => ({ ticker: e.ticker, direct: val(e.direct), via_index: val(e.viaIndex), total: val(e.total), pct: e.pct })),
    categories: Object.fromEntries(sortGroupedForView(groupByField(holdings, "category"), "category").map((g) => [g.name, Number(((g.value / (total || 1)) * 100).toFixed(1))])),
    currency: Object.fromEntries(groupByField(holdings, "fxExposure").map((g) => [g.name, Number(((g.value / (total || 1)) * 100).toFixed(1))])),
    cash: { total: val(cash), jpy: val(cashByCcy.find((c) => c.name === "円")?.value ?? 0), foreign: val(cashByCcy.find((c) => c.name === "ドル")?.value ?? 0), years_buffer: lifecycle.annualWithdrawal > 0 ? Number((cash / lifecycle.annualWithdrawal).toFixed(1)) : null },
    return_target: { years: lifecycle.returnTargetYears, multiple: lifecycle.returnTargetMultiple, required_cagr_pct: lifecycle.returnTargetYears > 0 ? Number(((Math.pow(lifecycle.returnTargetMultiple, 1 / lifecycle.returnTargetYears) - 1) * 100).toFixed(1)) : null },
    user_question: consultQuestion?.trim() || "",
  };

  return {
    scope,
    generated_at: generatedAt.toISOString(),
    data_last_date: d.last.date.toISOString().slice(0, 10),
    amounts_hidden: hideAmounts,
    ...assetPart,
    ...sp500Part,
    disclaimer: "本サマリーは判断補助であり投資助言ではありません。過去確率・トラックレコードは将来を保証しません。最終判断はご自身で行ってください。",
  };
}

/* ---------------- 長尺用S&P500分析データ出力 ---------------- */
// YouTube長尺動画制作用の分析データセット。既存の「詳細サマリー」出力（buildSummaryJSON/buildSummaryMarkdown/
// SummaryModalContent）は一切変更せず、全て新規追加の関数・コンポーネントとして実装する。
// 「SP500」は実際にはVOOのデータから作っているため、評価額（ドル）は一切出力しない。price/$の値はJSON・台本の
// どちらにも含めず、騰落率(%)・日数・回数・年・確率のみで表現する。

// 直近日からyears年前に最も近い（それ以前で最も新しい）営業日のレコードを返す（データが足りなければnull）。
function priceYearsAgo(FULL, years) {
  const last = FULL[FULL.length - 1];
  const target = new Date(last.date);
  target.setFullYear(target.getFullYear() - years);
  return [...FULL].reverse().find((p) => p.date <= target) ?? null;
}
// 複数期間（月・年）の直近日比騰落率(%)をまとめて返す。computeRecentStatsのoneYearReturnと同じ考え方の汎用版。
function computeRollingReturns(FULL) {
  const n = FULL.length;
  if (n < 2) return null;
  const last = FULL[n - 1];
  const byMonths = (m) => {
    const target = new Date(last.date);
    target.setMonth(target.getMonth() - m);
    const point = [...FULL].reverse().find((p) => p.date <= target);
    return point ? Number((((last.price / point.price) - 1) * 100).toFixed(1)) : null;
  };
  const byYears = (y) => {
    const point = priceYearsAgo(FULL, y);
    return point ? Number((((last.price / point.price) - 1) * 100).toFixed(1)) : null;
  };
  return {
    "1m": byMonths(1), "3m": byMonths(3), "6m": byMonths(6),
    "1y": byYears(1), "3y": byYears(3), "5y": byYears(5), "10y": byYears(10), "20y": byYears(20),
    since_data_start: Number((((last.price / FULL[0].price) - 1) * 100).toFixed(1)),
  };
}
// 今年のYTD%を、過去の確定年（同じ通算日時点）のYTD%と比較する（buildYearSeries/completeYearsを再利用）。
function computeYtdVsPast(FULL) {
  const last = FULL[FULL.length - 1];
  const year = last.date.getFullYear();
  const series = buildYearSeries(FULL.map((p) => ({ date: p.date, price: p.price })));
  const curPts = series.get(year);
  if (!curPts || !curPts.length) return null;
  const curDoy = curPts[curPts.length - 1].doy;
  const currentYtdPct = Number((curPts[curPts.length - 1].index - 100).toFixed(1));
  const years = completeYears(series, year);
  const sampleYears = years.map((y) => {
    const pts = series.get(y);
    let v = pts[0].index;
    for (const p of pts) { if (p.doy > curDoy) break; v = p.index; }
    return { year: y, ytd_pct_at_same_point: Number((v - 100).toFixed(1)) };
  });
  const better = sampleYears.filter((s) => currentYtdPct > s.ytd_pct_at_same_point).length;
  return {
    current_ytd_pct: currentYtdPct,
    better_than_pct_of_years: sampleYears.length ? Number((better / sampleYears.length * 100).toFixed(1)) : null,
    sample_years: sampleYears,
  };
}
// 今日時点での年末までの見通し（既存lib/yearForecast.tsの7指標加重予測をそのまま変換）。
function computeOutlookFromToday(FULL) {
  const last = FULL[FULL.length - 1];
  const year = last.date.getFullYear(), month = last.date.getMonth() + 1;
  const forecast = computeYearForecast(FULL, year, month);
  return {
    year: forecast.year, as_of_month: forecast.asOfMonth,
    blended_forecast_pct: forecast.blendedForecastPct !== null ? Number(forecast.blendedForecastPct.toFixed(1)) : null,
    blended_probability_pct: forecast.blendedProbability !== null ? Number((forecast.blendedProbability * 100).toFixed(1)) : null,
    factors: forecast.factors.map((f) => ({
      key: f.key, label: f.label,
      forecast_pct: f.result ? Number(f.result.forecastPct.toFixed(1)) : null,
      probability_pct: f.result ? Number((f.result.probability * 100).toFixed(1)) : null,
      weight_pct: Number((f.weight * 100).toFixed(1)),
      sample_n: f.result ? f.result.refYears.length : 0,
      ref_years: f.result ? f.result.refYears.map((r) => ({ year: r.year, return_pct: Number(r.return.toFixed(1)) })) : [],
    })),
  };
}
// 米大統領サイクル情報（lib/yearCompare.ts・lib/yearEvents.ts・lib/yearForecast.tsを再利用）。
function computeUsElectionCycleInfo(FULL) {
  const last = FULL[FULL.length - 1];
  const year = last.date.getFullYear();
  const termYear = presidentialTermYear(year);
  const termLabel = termYear === 4 ? "大統領選挙年（任期4年目）" : termYear === 2 ? "中間選挙年（任期2年目）" : termYear === 1 ? "大統領任期1年目" : "大統領任期3年目";
  const returns = buildAnnualReturns(FULL);
  const cycle = presidentialCycleAverage(returns, year);
  return {
    term_year: termYear, label: termLabel, president_info: presidentFor(year),
    cycle_avg_return_pct: cycle ? Number(cycle.forecastPct.toFixed(1)) : null,
    cycle_positive_share_pct: cycle ? Number((cycle.probability * 100).toFixed(1)) : null,
    cycle_sample_years: cycle ? cycle.refYears.map((r) => r.year) : [],
  };
}
// 月次の季節性（同じ大統領サイクル区分の過去年の月別平均リターン。lib/yearForecast.tsを再利用）。
function computeMonthlySeasonalityInfo(FULL) {
  const last = FULL[FULL.length - 1];
  const year = last.date.getFullYear(), month = last.date.getMonth() + 1;
  const pattern = seasonalMonthlyAverages(FULL, year, month);
  return (pattern || []).map((p) => ({ month: p.month, avg_return_pct: Number(p.avgReturnPct.toFixed(1)), n: p.n }));
}
// 全期間のATH更新回数の統計（年平均・更新ペース。lib/yearCompare.tsのcomputeYearStatsを再利用、価格は含まない）。
function computeAthStats(FULL) {
  const last = FULL[FULL.length - 1];
  const year = last.date.getFullYear();
  const series = buildYearSeries(FULL.map((p) => ({ date: p.date, price: p.price })));
  const years = completeYears(series, year);
  if (!years.length) return null;
  const statsMap = computeYearStats(FULL, years);
  const rows = years.map((y) => statsMap.get(y)).filter(Boolean);
  if (!rows.length) return null;
  const totalCount = rows.reduce((s, r) => s + r.athCount, 0);
  const totalDays = (FULL[FULL.length - 1].date - FULL[0].date) / 86400000;
  return {
    total_count: totalCount, years_covered: rows.length,
    avg_per_year: Number((totalCount / rows.length).toFixed(1)),
    avg_days_between: totalCount > 0 ? Number((totalDays / totalCount).toFixed(0)) : null,
  };
}
// 深度バケット別のATHからの日数統計（lib/bottomScore.tsのbuildStatsTable.depthStatsを再利用、価格は含まない）。
function computeAthGaps(FULL) {
  const prices = FULL.map((p) => p.price);
  const dates = FULL.map((p) => p.date);
  const stats = buildStatsTable(prices, dates);
  return stats.depthStats.map((b) => ({ depth_bucket: b.label, n: b.n, avg_duration_days: b.avgDurationDays, clean_recovery_rate_pct: b.cleanRecoveryRate, low_sample: b.lowSample }));
}
// 過去のDD局面一覧を、価格($)を一切含めない形に変換する（既存d.episodes＝findDDEpisodesの戻り値を再利用）。
function summarizeDrawdownEpisodesNoPrice(episodes) {
  return episodes.map((ep) => ({
    ath_date: fmtYMD(ep.athDate), trough_date: fmtYMD(ep.troughDate), trough_dd_pct: ep.troughDD,
    decline_duration_days: ep.troughIdx - ep.athIdx,
    recovery_date: ep.isOngoing ? null : fmtYMD(ep.recoveryDate),
    recovery_duration_days: ep.isOngoing ? null : ep.recoveryIdx - ep.troughIdx,
    is_ongoing: ep.isOngoing,
  }));
}
// 暴落閾値到達後のN年後リターン(%)。既存crashFrequencyの発生日（価格を含まない）から、FULLの価格を使って算出する。
function computeAfterCrashReturns(FULL, crashFrequency) {
  if (!crashFrequency || !crashFrequency.length) return [];
  const byTime = new Map(FULL.map((p, i) => [p.date.getTime(), i]));
  const returnAfter = (startIdx, years) => {
    const target = new Date(FULL[startIdx].date);
    target.setFullYear(target.getFullYear() + years);
    let idx = -1;
    for (let k = startIdx; k < FULL.length; k++) { if (FULL[k].date >= target) { idx = k; break; } }
    return idx === -1 ? null : Number((((FULL[idx].price / FULL[startIdx].price) - 1) * 100).toFixed(1));
  };
  const avg = (xs) => xs.length ? Number((xs.reduce((s, v) => s + v, 0) / xs.length).toFixed(1)) : null;
  return crashFrequency.map((row) => {
    const rets1 = [], rets3 = [], rets5 = [];
    for (const occ of row.occurrences) {
      if (!occ.date) continue;
      const idx = byTime.get(occ.date.getTime());
      if (idx === undefined) continue;
      const r1 = returnAfter(idx, 1), r3 = returnAfter(idx, 3), r5 = returnAfter(idx, 5);
      if (r1 !== null) rets1.push(r1);
      if (r3 !== null) rets3.push(r3);
      if (r5 !== null) rets5.push(r5);
    }
    return { threshold_pct: row.threshold, n: row.occurrences.length, avg_return_1y_pct: avg(rets1), avg_return_3y_pct: avg(rets3), avg_return_5y_pct: avg(rets5) };
  });
}
// 全期間の日次騰落率分布（上昇/下落日の割合・分布バケット）。価格($)ではなく騰落率(%)のみを使う。
function computeDailyReturnDistribution(FULL) {
  const n = FULL.length;
  if (n < 2) return null;
  const rets = [];
  for (let i = 1; i < n; i++) rets.push((FULL[i].price / FULL[i - 1].price - 1) * 100);
  const up = rets.filter((r) => r > 0).length, down = rets.filter((r) => r < 0).length;
  const avgRet = rets.reduce((s, v) => s + v, 0) / rets.length;
  const bucketDefs = [
    { label: "+2%超", test: (r) => r > 2 },
    { label: "+1〜2%", test: (r) => r > 1 && r <= 2 },
    { label: "0〜+1%", test: (r) => r > 0 && r <= 1 },
    { label: "-1〜0%", test: (r) => r <= 0 && r > -1 },
    { label: "-2〜-1%", test: (r) => r <= -1 && r > -2 },
    { label: "-2%超の下落", test: (r) => r <= -2 },
  ];
  const buckets = bucketDefs.map((b) => ({ label: b.label, share_pct: Number((rets.filter(b.test).length / rets.length * 100).toFixed(1)) }));
  return { n: rets.length, up_days_pct: Number((up / rets.length * 100).toFixed(1)), down_days_pct: Number((down / rets.length * 100).toFixed(1)), avg_daily_return_pct: Number(avgRet.toFixed(3)), buckets };
}

// 長尺用S&P500分析データのJSON本体。既存のsummarizeSeriesForJSON等とは独立し、価格($)を一切含めない。
// 現状分析パネル（フェーズ別ロジック）の$フリー部分を長尺用に転用：buildPhase1/2/3Analysis・buildDd3EntryAnalysis
// （既存関数は無変更。現状分析パネル本体で使われる¥入りのbuildDynamicAllocationItem/buildRebalanceItemは呼ばない）。
function computeCurrentPhaseAnalysis(d) {
  const items = [], notes = [];
  if (d.currentDD <= -5) buildPhase3Analysis(d, items, notes);
  else if (d.currentDD <= -3) buildPhase2Analysis(d, items, notes);
  else buildPhase1Analysis(d, items, notes);
  buildDd3EntryAnalysis(d, items, notes);
  return { items: items.map((it) => it.text), notes: notes.filter(Boolean) };
}
// 底値判定（lib/bottomScore.tsのcomputeMddHoldProbability、既存のbottomメモ化値をそのまま利用）を
// 長尺用の$フリーな形に変換する。applicable===falseの場合（最高値圏など判定対象外）はreasonのみ返す。
function computeBottomScoreInfo(bottom) {
  const hold = bottom?.hold;
  if (!hold || !hold.applicable) return { applicable: false, reason: hold?.reason ?? "算出不可" };
  const s = hold.state, t = hold.tier;
  return {
    applicable: true,
    current_mdd_pct: Number(s.mdd.toFixed(1)), latest_dd_pct: Number(s.latest_dd.toFixed(1)),
    recovery_ratio_pct: Number((Math.max(0, Math.min(1, s.recovery_ratio)) * 100).toFixed(1)),
    days_since_trough: s.days_since_trough,
    tier_label: t.label, tier_n: t.n, tier_low_sample: t.lowSample,
    p_hold_pct: t.pHold, p_break_pct: t.pBreak,
    median_days_to_ath: hold.medianDaysToAth, median_days_to_break: hold.medianDaysToBreak,
    break_distribution: hold.breakDistribution.filter((b) => b.count > 0),
  };
}
function computeLongformAnalysisJSON(ctx) {
  const { d, crashFrequency, generatedAt, bottom, instrumentLabel = "SP500" } = ctx;
  const FULL = d.FULL;
  const last = FULL[FULL.length - 1];
  const recent = computeRecentStats(FULL);
  const outlook = computeOutlookFromToday(FULL);
  const ec = computeUsElectionCycleInfo(FULL);
  const seasonality = computeMonthlySeasonalityInfo(FULL);
  const factors = outlook.factors.map((f) => {
    if (f.key === "cycle") return { ...f, detail: { president_info: ec.president_info, sample_years: ec.cycle_sample_years } };
    if (f.key === "seasonality") return { ...f, detail: { months: seasonality } };
    return f;
  });
  const afterCrash = computeAfterCrashReturns(FULL, crashFrequency);
  const crashAnalysis = (crashFrequency || []).map((r, i) => {
    const a = afterCrash[i];
    return {
      threshold_pct: r.threshold, occurrence_count: r.count, coverage_years: r.coverageYears, avg_interval_years: r.avgIntervalYears,
      last_occurrence_year: r.lastOccurrence?.year ?? null, years_since_last: r.yearsSinceLast, next_year_probability_pct: r.nextYearProbability,
      prior_year_avg_return_pct: r.priorYearAvg, prior_year_positive_share_pct: r.priorYearPositiveShare, low_sample: r.lowSample,
      occurrence_years: r.occurrences.map((o) => o.year),
      after_1y_avg_return_pct: a?.avg_return_1y_pct ?? null, after_3y_avg_return_pct: a?.avg_return_3y_pct ?? null, after_5y_avg_return_pct: a?.avg_return_5y_pct ?? null,
    };
  });
  return {
    generated_at: generatedAt.toISOString(),
    instrument_label: instrumentLabel,
    data_last_date: last.date.toISOString().slice(0, 10),
    current_state: {
      dd_pct: d.currentDD, mode: d.mode, days_since_ath: d.daysSinceATH ?? null,
      ytd_return_pct: recent?.ytdReturn ?? null, one_year_return_pct: recent?.oneYearReturn ?? null,
      election_cycle_term_year: ec.term_year, election_cycle_label: ec.label,
      phase_analysis: computeCurrentPhaseAnalysis(d),
    },
    bottom_score: computeBottomScoreInfo(bottom),
    rolling_returns: computeRollingReturns(FULL),
    ytd_vs_past: computeYtdVsPast(FULL),
    outlook_from_today: { year: outlook.year, as_of_month: outlook.as_of_month, blended_forecast_pct: outlook.blended_forecast_pct, blended_probability_pct: outlook.blended_probability_pct, factors },
    ath_count: computeAthStats(FULL),
    ath_gaps: computeAthGaps(FULL),
    drawdown_episodes: summarizeDrawdownEpisodesNoPrice(d.episodes),
    crash_analysis: crashAnalysis,
    daily_distribution: computeDailyReturnDistribution(FULL),
    disclaimer: "本データは判断補助であり投資助言ではありません。過去確率・統計は傾向であり将来を保証しません。",
  };
}
// 長尺用S&P500分析データの台本ドラフト（Markdown）。上と同じ値を文章化する。
function buildLongformAnalysisMarkdown(ctx) {
  const data = computeLongformAnalysisJSON(ctx);
  const pct = (v, digits = 1) => (v === null || v === undefined ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed ? v.toFixed(digits) : v}%`);
  const L = [];
  L.push(`【${ctx.instrumentLabel ?? "SP500"} 長尺分析データ】基準日：${fmtYMD(ctx.d.last.date)}（米国時間）`);
  L.push(`生成: ${fmtDateTimeJST(ctx.generatedAt)}`);
  L.push("");
  L.push("■ 1. 現在の状況");
  L.push(`DD ${pct(data.current_state.dd_pct)} / モード: ${data.current_state.mode} / YTD ${pct(data.current_state.ytd_return_pct)} / 直近1年 ${pct(data.current_state.one_year_return_pct)} / ${data.current_state.election_cycle_label}`);
  const phase = data.current_state.phase_analysis;
  for (const t of phase.items) L.push(`  - ${t}`);
  for (const n of phase.notes) L.push(`  （注：${n}）`);
  L.push("");
  L.push("■ 2. 底値判定（現在の下落が底値として確定する確率）");
  const bs = data.bottom_score;
  if (!bs.applicable) {
    L.push(bs.reason);
  } else {
    L.push(`現在のMDD ${bs.current_mdd_pct}%・直近DD ${bs.latest_dd_pct}%・戻し${bs.recovery_ratio_pct}%・底値から${bs.days_since_trough}日`);
    L.push(`該当する過去ケース「${bs.tier_label}」（n=${bs.tier_n}${bs.tier_low_sample ? "・参考値" : ""}）：底値を維持してATH更新に至った割合 ${bs.p_hold_pct ?? "—"}% ／ さらに底割れした割合 ${bs.p_break_pct ?? "—"}%`);
    if (bs.median_days_to_ath != null) L.push(`底値を維持したケースのATH到達までの中央日数：${bs.median_days_to_ath}日`);
    if (bs.median_days_to_break != null) L.push(`底割れしたケースの再下落確定までの中央日数：${bs.median_days_to_break}日`);
    const brk = bs.break_distribution.filter((b) => b.count > 0);
    if (brk.length) L.push(`底割れした場合の最終到達深度の内訳：${brk.map((b) => `${b.label} ${b.count}件`).join(" / ")}`);
  }
  L.push("");
  L.push("■ 3. ローリングリターン・YTDの立ち位置");
  if (data.rolling_returns) {
    const r = data.rolling_returns;
    L.push(`1ヶ月 ${pct(r["1m"])} / 3ヶ月 ${pct(r["3m"])} / 6ヶ月 ${pct(r["6m"])} / 1年 ${pct(r["1y"])} / 3年 ${pct(r["3y"])} / 5年 ${pct(r["5y"])} / 10年 ${pct(r["10y"])} / 20年 ${pct(r["20y"])}`);
  }
  if (data.ytd_vs_past) {
    L.push(`今年のYTD ${pct(data.ytd_vs_past.current_ytd_pct)}（同じ時点の過去確定年${data.ytd_vs_past.sample_years.length}年中、${data.ytd_vs_past.better_than_pct_of_years}%の年を上回るペース）`);
  }
  L.push("");
  L.push("■ 4. 今日から年末までの見通し（複数指標の加重合成）");
  const o = data.outlook_from_today;
  L.push(`総合予測: ${pct(o.blended_forecast_pct)}（上昇確率 ${o.blended_probability_pct ?? "—"}%）`);
  for (const f of o.factors) {
    L.push(`  - ${f.label}: ${pct(f.forecast_pct)}（上昇確率${f.probability_pct ?? "—"}%・重み${f.weight_pct}%・n=${f.sample_n}）`);
    if (f.ref_years && f.ref_years.length) {
      L.push(`    根拠（参照年の騰落率）: ${f.ref_years.map((r) => `${r.year}：${pct(r.return_pct)}`).join(" / ")}`);
    }
    if (f.key === "cycle" && f.detail) {
      L.push(`    ${data.current_state.election_cycle_label}${f.detail.president_info ? `（${f.detail.president_info}）` : ""}・対象年: ${f.detail.sample_years.join(", ") || "—"}`);
    }
    if (f.key === "seasonality" && f.detail?.months?.length) {
      L.push(`    月別内訳: ${f.detail.months.map((m) => `${m.month}月${pct(m.avg_return_pct)}(n=${m.n})`).join(" / ")}`);
    }
  }
  L.push("");
  L.push("■ 5. 過去のDD局面・ATH更新ペース");
  if (data.ath_count) L.push(`ATH更新: 全期間${data.ath_count.total_count}回（年平均${data.ath_count.avg_per_year}回・平均${data.ath_count.avg_days_between}日に1度）`);
  L.push("深度バケット別の下落日数・クリーン回復率:");
  for (const b of data.ath_gaps) L.push(`  ${b.depth_bucket}: n=${b.n}${b.low_sample ? "（参考値）" : ""} / 平均下落日数${b.avg_duration_days ?? "—"}日 / クリーン回復率${b.clean_recovery_rate_pct ?? "—"}%`);
  L.push(`DD局面件数（全履歴）: ${data.drawdown_episodes.length}件`);
  L.push("");
  L.push("■ 6. 暴落発生確率と発生後のリターン");
  L.push("節目 | 発生回数 | 平均間隔 | 前回発生 | 今後1年以内の確率 | 前年平均騰落率 | 前年プラス率 | 発生後1年 | 発生後3年 | 発生後5年");
  for (const r of data.crash_analysis) {
    L.push(`DD${r.threshold_pct}%超 | ${r.occurrence_count}件${r.low_sample ? "（参考値）" : ""} | ${r.avg_interval_years != null ? `${r.avg_interval_years}年に1度` : "—"} | ${r.last_occurrence_year ? `${r.last_occurrence_year}年（${r.years_since_last}年経過）` : "発生なし"} | ${r.next_year_probability_pct != null ? `${r.next_year_probability_pct}%` : "—"} | ${pct(r.prior_year_avg_return_pct)} | ${r.prior_year_positive_share_pct ?? "—"}% | ${pct(r.after_1y_avg_return_pct)} | ${pct(r.after_3y_avg_return_pct)} | ${pct(r.after_5y_avg_return_pct)}`);
  }
  L.push("");
  L.push("■ 7. 日次リターン分布");
  if (data.daily_distribution) {
    const dd = data.daily_distribution;
    L.push(`上昇日 ${dd.up_days_pct}% / 下落日 ${dd.down_days_pct}% / 平均日次リターン ${pct(dd.avg_daily_return_pct, 3)}`);
    for (const b of dd.buckets) L.push(`  ${b.label}: ${b.share_pct}%`);
  }
  L.push("");
  L.push("---");
  L.push(data.disclaimer);
  return L.join("\n");
}
// 動画生成パネルの各種スライダー（速さ・高さ・不透明度・音量）を「ロック」すると、
// 次回このダッシュボードを開いたときも同じ値で再開できるようにする（localStorageに保存）。
const VIDEO_SLIDER_LOCK_KEY = "video-slider-locks-v1";
function loadSliderLocks() {
  try { const v = JSON.parse(localStorage.getItem(VIDEO_SLIDER_LOCK_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; }
}
function saveSliderLocks(m) {
  try { localStorage.setItem(VIDEO_SLIDER_LOCK_KEY, JSON.stringify(m)); } catch (e) { /* 保存できなくても動作は続ける */ }
}
function sliderInitValue(key, fallback) {
  const locks = loadSliderLocks();
  return locks[key]?.locked && typeof locks[key]?.value === "number" ? locks[key].value : fallback;
}
// スライダーの隣に置く、小さな鍵アイコンのロック切り替えボタン
function SliderLockButton({ locked, onClick, title }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? (locked ? "ロック中（次回もこの値で始まります）" : "クリックでロック（次回もこの値で始まります）")}
      className="inline-flex items-center justify-center rounded"
      style={{ width: 20, height: 20, background: locked ? `${C.teal}22` : "transparent", border: `1px solid ${locked ? C.teal : C.borderSoft}`, color: locked ? C.teal : C.textMuted, cursor: "pointer", flexShrink: 0 }}
    >
      {locked ? <Lock size={11} /> : <Unlock size={11} />}
    </button>
  );
}
// 再生時間の表示（例：2:34）
function formatVideoTime(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}
// 長尺用S&P500分析データ出力モーダル。資産情報には触れず、SP500専用のデータのみを扱う。
function LongformAnalysisModalContent({ d, crashFrequency, bottom, instrumentLabel = "SP500" }) {
  const generatedAt = useState(() => new Date())[0];
  const [format, setFormat] = useState("md");
  // 動的チャート（画面録画用）：既存の「年比較」機能（YearComparePanel）をそのまま2インスタンス使う。
  // メインダッシュボードのyearCompare状態とは独立（このモーダルを開くたびに既定のプリセットに戻る）。
  const cycleInfo = useMemo(() => {
    const year = d.FULL[d.FULL.length - 1].date.getFullYear();
    const t = presidentialTermYear(year);
    const presetKey = t === 4 ? "election" : t === 2 ? "midterm" : t === 1 ? "term1" : "term3";
    const label = t === 4 ? "大統領選挙年" : t === 2 ? "中間選挙年" : `任期${t}年目`;
    return { year, termYear: t, presetKey, label };
  }, [d.FULL]);
  const [recent10State, setRecent10State] = useState(() => ({ ...YEAR_COMPARE_INITIAL, preset: "recent10" }));
  const [cycleCompareState, setCycleCompareState] = useState(() => ({ ...YEAR_COMPARE_INITIAL, preset: cycleInfo.presetKey }));
  const ctx = useMemo(() => ({ d, crashFrequency, generatedAt, bottom, instrumentLabel }), [d, crashFrequency, generatedAt, bottom, instrumentLabel]);
  const jsonOutput = useMemo(() => { try { return computeLongformAnalysisJSON(ctx); } catch (e) { return null; } }, [ctx]);
  const mdOutput = useMemo(() => {
    try { return buildLongformAnalysisMarkdown(ctx); }
    catch (e) { return `【生成エラー】データの生成に失敗しました。お手数ですが下記のエラー内容と共にご連絡ください。\n\n${e?.stack || e?.message || String(e)}`; }
  }, [ctx]);
  const jsonText = jsonOutput ? JSON.stringify(jsonOutput, null, 2) : "【生成エラー】データの生成に失敗しました。";
  const output = format === "md" ? mdOutput : jsonText;

  // アップロード先（長尺動画生成ツール）はMarkdownのみを使うため、プレビュー中の形式を1ファイルだけ保存する
  // （JSONはChatGPT等への手動貼り付け用に表示のみ残し、自動ダウンロードはしない）。
  const handleDownload = () => {
    const stamp = d.last.date.toISOString().slice(0, 10).replace(/-/g, "");
    const ext = format === "md" ? "md" : "json";
    const mime = format === "md" ? "text/markdown;charset=utf-8;" : "application/json;charset=utf-8;";
    const blob = new Blob([output], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${instrumentLabel.toLowerCase()}_analysis_${stamp}.${ext}`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col">
      <p className="text-xs mb-3 leading-relaxed" style={{ color: C.textDim }}>
        長尺動画制作用の{instrumentLabel}分析データです。評価額・ドル表記は一切含めず、騰落率(%)・日数・回数・年・確率のみで構成しています。上のタブでMarkdown（台本ドラフト）／JSON（構造化データ）を切り替えてプレビューでき、「ダウンロード」でプレビュー中の形式を1ファイル保存します（アップロード先ツールでは通常Markdownのみ使用）。
      </p>
      <div className="mb-4">
        <div className="text-[11px] font-semibold mb-1" style={{ color: C.textMuted }}>■ 動的チャート（画面録画用）</div>
        <div className="mb-3">
          <div className="text-[11px] mb-1" style={{ color: C.textDim }}>過去10年との比較</div>
          <div style={{ height: 300 }}><YearComparePanel FULL={d.FULL} fontSize={10} state={recent10State} setState={setRecent10State} /></div>
        </div>
        <div>
          <div className="text-[11px] mb-1" style={{ color: C.textDim }}>{cycleInfo.year}年は大統領任期{cycleInfo.termYear}年目（{cycleInfo.label}）。同区分の過去の年との比較</div>
          <div style={{ height: 300 }}><YearComparePanel FULL={d.FULL} fontSize={10} state={cycleCompareState} setState={setCycleCompareState} /></div>
        </div>
      </div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <div className="flex gap-0.5">
          {[{ k: "md", l: "台本ドラフト（Markdown）" }, { k: "json", l: "JSON" }].map((t) => (
            <button key={t.k} onClick={() => setFormat(t.k)} className="text-[11px] px-2 py-1 rounded" style={{ color: format === t.k ? C.bg : C.textMuted, background: format === t.k ? C.teal : "transparent", fontWeight: format === t.k ? 700 : 400, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>{t.l}</button>
          ))}
        </div>
        <button onClick={handleDownload} className="text-xs px-3 py-1 rounded flex items-center gap-1.5 ml-auto" style={{ background: C.panel2, color: C.textMuted, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}><Download size={12} />{format === "md" ? "台本ドラフト（MD）をダウンロード" : "JSONをダウンロード"}</button>
      </div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px]" style={{ color: C.textDim }}>プレビュー（{format === "md" ? "Markdown" : "JSON"}）・{output.length.toLocaleString()}文字・クリックで全選択</span>
      </div>
      <textarea readOnly value={output} onClick={(e) => e.target.select()} className="w-full mono text-[11px] rounded p-2" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, height: 380, resize: "vertical" }} />
      <div className="text-[10px] mt-3 leading-relaxed" style={{ color: C.textDim }}>投資助言ではなく判断補助です。過去確率・統計は傾向であり将来を保証しません。</div>
    </div>
  );
}

/* ---------------- 動画用ティッカー分析（SP500以外の個別株・ETFをYouTube動画生成ツール用に分析・出力） ---------------- */
// SP500専用の「長尺用データ出力」（LongformAnalysisModalContent）を、任意ティッカーでも使えるようにする薄いラッパー。
// 取り込んだ価格系列からcomputeAll・底値判定統計をその場で計算し、あとは既存のLongformAnalysisModalContentに
// instrumentLabelを渡してそのまま再利用する（MD/JSON生成・プレビュー・ダウンロード・動的チャートは完全に共通ロジック）。
// 進行確率・速度別統計はSP500のtrackRecordを借用する（QQQ/GOLDパネルと同じ考え方。単独銘柄の短い履歴では
// サンプルが不十分なため）。取り込んだデータはIndexedDB（video_tickersキー）にティッカーごとに保存される。
const VIDEO_TICKERS_STORAGE_KEY = "video_tickers";
const VIDEO_TICKER_MIN_POINTS = 30; // 分析に最低限必要な件数（これ未満はガードして計算しない）
function TickerVideoModalContent({ trackRecord }) {
  const [tickers, setTickers] = useState({}); // { SYMBOL: [{date:"YYYY-MM-DD", price}] }
  const [loaded, setLoaded] = useState(false);
  const [newSymbol, setNewSymbol] = useState("");
  const [selected, setSelected] = useState("");
  const [fileMsg, setFileMsg] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const res = await storage.get(VIDEO_TICKERS_STORAGE_KEY);
        if (res && res.value) {
          const parsed = JSON.parse(res.value);
          setTickers(parsed);
          const keys = Object.keys(parsed);
          if (keys.length) setSelected(keys[0]);
        }
      } catch (e) { /* no saved video tickers yet */ }
      setLoaded(true);
    })();
  }, []);

  const persist = (next) => {
    setTickers(next);
    storage.set(VIDEO_TICKERS_STORAGE_KEY, JSON.stringify(next)).catch(() => { /* storage unavailable */ });
  };
  const handleAddSymbol = () => {
    const sym = newSymbol.trim().toUpperCase();
    if (!sym || tickers[sym]) return;
    persist({ ...tickers, [sym]: [] });
    setSelected(sym);
    setNewSymbol("");
  };
  const handleDeleteSymbol = (sym) => {
    const next = { ...tickers };
    delete next[sym];
    persist(next);
    if (selected === sym) setSelected(Object.keys(next)[0] ?? "");
  };
  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const parsed = parseStooqCSV(String(ev.target.result));
      if (!parsed.length) { setFileMsg("CSVを読み取れませんでした（Date/Close列を確認してください）"); return; }
      persist({ ...tickers, [selected]: parsed.map((p) => ({ date: p.date.toISOString().slice(0, 10), price: p.price })) });
      setFileMsg(`${parsed.length.toLocaleString()}件取り込みました（${fmtYMD(parsed[0].date)}〜${fmtYMD(parsed[parsed.length - 1].date)}）`);
    };
    reader.readAsText(file);
  };

  const series = selected && tickers[selected] ? tickers[selected] : [];
  const tickerD = useMemo(() => {
    if (series.length < VIDEO_TICKER_MIN_POINTS) return null;
    try { return computeAll(series.map((p) => ({ date: parseDateOnly(p.date), price: p.price })), trackRecord); }
    catch (e) { return null; }
  }, [series, trackRecord]);
  const tickerBottom = useMemo(() => {
    if (!tickerD) return null;
    const prices = tickerD.FULL.map((p) => p.price), dates = tickerD.FULL.map((p) => p.date);
    const stats = buildStatsTable(prices, dates);
    return { stats, hold: computeMddHoldProbability(prices, stats) };
  }, [tickerD]);

  return (
    <div className="flex flex-col">
      <p className="text-xs mb-3 leading-relaxed" style={{ color: C.textDim }}>
        SP500以外の個別株・ETF（例：SOXL）を動画化する場合に使います。Stooqの日次CSVを取り込むと、「長尺用データ出力」と同じ分析（騰落率・暴落発生確率・底値判定等、評価額・ドル表記は含みません）をその銘柄で生成できます。進行確率・速度別統計はSP500の長期実績を流用します（単独銘柄の短い履歴だけではサンプルが不足するため）。
      </p>
      <div className="flex items-end gap-2 mb-3 flex-wrap">
        <div>
          <label className="text-[10px] block mb-1" style={{ color: C.textDim }}>銘柄コードを追加（例：SOXL）</label>
          <input type="text" value={newSymbol} onChange={(e) => setNewSymbol(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleAddSymbol(); }} className="text-xs px-2 py-1.5 rounded mono" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, width: 120 }} placeholder="SOXL" />
        </div>
        <button onClick={handleAddSymbol} className="text-xs px-3 py-1.5 rounded" style={{ background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>追加</button>
        {Object.keys(tickers).length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap ml-2">
            {Object.keys(tickers).map((sym) => (
              <button key={sym} onClick={() => setSelected(sym)} className="text-[11px] pl-2 pr-1.5 py-1 rounded flex items-center gap-1" style={{ color: selected === sym ? C.bg : C.textMuted, background: selected === sym ? C.teal : "transparent", fontWeight: selected === sym ? 700 : 400, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
                {sym}（{tickers[sym].length.toLocaleString()}件）
                <X size={11} onClick={(e) => { e.stopPropagation(); handleDeleteSymbol(sym); }} />
              </button>
            ))}
          </div>
        )}
      </div>
      {selected && (
        <div className="mb-4 pb-4" style={{ borderBottom: `1px solid ${C.borderSoft}` }}>
          <label className="inline-flex items-center gap-2 text-xs px-3 py-2 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted, cursor: "pointer" }}>
            <Upload size={13} /> {selected} のStooq CSVを選択
            <input type="file" accept=".csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain,application/octet-stream" onChange={handleFile} style={{ display: "none" }} />
          </label>
          <div className="text-xs mt-2" style={{ color: C.textDim }}>取得元: https://stooq.com/q/d/l/?s={selected.toLowerCase()}.us&i=d</div>
          {fileMsg && <div className="text-xs mt-2" style={{ color: C.teal }}>{fileMsg}</div>}
        </div>
      )}
      {!selected && loaded && <div className="text-xs" style={{ color: C.textDim }}>上で銘柄コードを追加してください。</div>}
      {selected && series.length > 0 && series.length < VIDEO_TICKER_MIN_POINTS && (
        <div className="text-xs" style={{ color: C.amber }}>データが{series.length}件のみです（最低{VIDEO_TICKER_MIN_POINTS}件程度必要）。CSVを取り込んでください。</div>
      )}
      {selected && tickerD && tickerBottom && (
        <LongformAnalysisModalContent d={tickerD} crashFrequency={tickerBottom.stats.crashFrequency} bottom={tickerBottom} instrumentLabel={selected} />
      )}
    </div>
  );
}

/* ---------------- legends ---------------- */
function ClickLegend({ items, hidden, onToggle }) {
  return (<div className="flex items-center gap-3 px-1 flex-wrap">{items.map((it) => (<button key={it.key} onClick={() => onToggle(it.key)} className="flex items-center gap-1.5 text-[11px]" style={{ opacity: hidden[it.key] ? 0.35 : 1, background: "transparent", border: "none", cursor: "pointer" }}><span style={{ width: 10, height: 10, borderRadius: 2, background: it.color }} /><span style={{ color: C.textMuted, textDecoration: hidden[it.key] ? "line-through" : "none" }}>{it.label}</span></button>))}</div>);
}

// Clipboard APIやexecCommandが「成功」を返しても、実際には書き込まれていない／古い内容のままというケースが
// ブラウザ・拡張機能によっては起こりうるため、clipboard-read権限が既に付与されている場合に限り書き込み内容を
// 読み戻して画面表示と一致するか検証する（未許可の場合は新たな許可プロンプトを出さずスキップし、成功を信頼する）。
async function verifyClipboardWrite(expected) {
  try {
    if (!navigator.permissions?.query || !navigator.clipboard?.readText) return null;
    const status = await navigator.permissions.query({ name: "clipboard-read" });
    if (status.state !== "granted") return null;
    const actual = await navigator.clipboard.readText();
    return actual.replace(/\r\n/g, "\n") === expected.replace(/\r\n/g, "\n");
  } catch (e) { return null; }
}
/* ---------------- 詳細サマリー出力モーダル ---------------- */
function SummaryModalContent({ d, dVoo, dQqq, holdings, detailHoldings = null, holdingsDates = {}, currentHoldingPct, effectiveModelRow, blocks, rankLabels, lifecycle, onLifecycleChange, fixedPositions, onFixedPositionChange, checkpoints, prevSnapshot, onSaveSnapshot, crashFrequency }) {
  const [format, setFormat] = useState("json");
  const [scope, setScope] = useState("all");
  const [hideAmounts, setHideAmounts] = useState(false);
  const [consultQuestion, setConsultQuestion] = useState("");
  const [copied, setCopied] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const generatedAt = useState(() => new Date())[0];

  const recentStats = useMemo(() => computeRecentStats(d.FULL), [d.FULL]);
  const exposure = useMemo(() => computeRealExposure(holdings), [holdings]);
  const diff = useMemo(() => computeHoldingsDiff(prevSnapshot, holdings), [prevSnapshot, holdings]);
  const uniqueNames = useMemo(() => [...new Set(holdings.map((h) => h.name))], [holdings]);
  // 「固定ポジション」の一括選択：条件に合う保有銘柄名（未選択のもののみ）をまとめてチェック状態にする。既にチェック済みの理由欄は上書きしない。
  const bulkSelectFixedPositions = (predicate) => {
    const names = new Set(holdings.filter(predicate).map((h) => h.name));
    names.forEach((name) => { if (fixedPositions[name] === undefined) onFixedPositionChange(name, true, ""); });
  };

  // このサマリーを閉じた時点の保有内容を「次回比較用」のスナップショットとして保存する（開いている間は前回分との差分を表示し続ける）。
  useEffect(() => () => onSaveSnapshot(holdings, generatedAt), []); // eslint-disable-line react-hooks/exhaustive-deps

  const ctx = useMemo(() => ({ d, dVoo, dQqq, holdings, detailHoldings, holdingsDates, currentHoldingPct, effectiveModelRow, blocks, rankLabels, lifecycle, fixedPositions, checkpoints, recentStats, exposure, diff, consultQuestion, hideAmounts, generatedAt, crashFrequency, scope }),
    [d, dVoo, dQqq, holdings, detailHoldings, holdingsDates, currentHoldingPct, effectiveModelRow, blocks, rankLabels, lifecycle, fixedPositions, checkpoints, recentStats, exposure, diff, consultQuestion, hideAmounts, generatedAt, crashFrequency, scope]);
  // 出力生成中に例外が起きても空文字/undefinedのままコピーされてしまわないよう、失敗時はエラー内容そのものを出力する。
  const output = useMemo(() => {
    try { return format === "md" ? buildSummaryMarkdown(ctx) : JSON.stringify(buildSummaryJSON(ctx), null, 2); }
    catch (e) { return `【生成エラー】サマリーの生成に失敗しました。お手数ですが下記のエラー内容と共にご連絡ください。\n\n${e?.stack || e?.message || String(e)}`; }
  }, [format, ctx]);
  const textareaRef = useRef(null);
  const [copyError, setCopyError] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(output);
      if ((await verifyClipboardWrite(output)) === false) throw new Error("clipboard content mismatch after writeText");
      setCopied(true); setCopyError(false);
      setTimeout(() => setCopied(false), 2000);
      return;
    } catch (e) { /* Clipboard API不可・権限拒否・検証失敗等 → 下のexecCommandフォールバックへ */ }
    try {
      const ta = textareaRef.current;
      if (!ta) throw new Error("textarea not mounted");
      ta.focus(); ta.select();
      const ok = document.execCommand("copy");
      if (!ok) throw new Error("execCommand returned false");
      if ((await verifyClipboardWrite(output)) === false) throw new Error("clipboard content mismatch after execCommand");
      setCopied(true); setCopyError(false);
      setTimeout(() => setCopied(false), 2000);
    } catch (e2) {
      setCopyError(true);
      setTimeout(() => setCopyError(false), 4000);
    }
  };
  // コピー先チャットが長文貼り付けを添付ファイル化する際に中身が空になる不具合の回避策として、
  // クリップボード経由ではなく実ファイルとして直接ダウンロード・手動アップロードできるようにする。
  const handleDownload = () => {
    const ext = format === "md" ? "md" : "json";
    const mime = format === "md" ? "text/markdown;charset=utf-8;" : "application/json;charset=utf-8;";
    const blob = new Blob([output], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = generatedAt.toISOString().slice(0, 19).replace(/[:T]/g, "").replace(/-/g, "");
    a.href = url;
    a.download = `dd_dashboard_summary_${scope}_${stamp}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const inputStyle = { background: C.panel, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "3px 6px" };

  return (
    <div className="flex flex-col">
      <p className="text-xs mb-3 leading-relaxed" style={{ color: C.textDim }}>
        {scope === "asset" && "保有資産・A〜E配分・リバランス提案・ライフステージ等、世帯の資産状況のみを書き出します（VOO/QQQ/SP500の市場データは含みません）。"}
        {scope === "sp500" && "VOO/QQQ/SP500の日次価格系列（バックテスト用の全履歴）・DD戦略モデル・過去の全DD局面・暴落発生確率など、資産状況を含まない市場データのみを書き出します。動画制作・外部分析など、資産情報を含めずに市場データだけを渡したい場合にご利用ください。"}
        {scope === "all" && "ポートフォリオ・VOO/QQQの日次価格系列（バックテスト用の全履歴）・DD戦略モデル（全節目のA〜E目標配分と現状差異）・過去の全DD局面など、AIによる投資判断・分析に必要な情報をできる限り詳細に書き出します。"}
        {" "}人が読みやすい必要はないため、JSON形式が最も網羅的です。そのままチャットに貼り付けて相談できます。
      </p>
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <div className="flex gap-0.5">
          {[{ k: "all", l: "資産状況＋SP500（全体）" }, { k: "asset", l: "資産状況のみ" }, { k: "sp500", l: "SP500情報のみ" }].map((t) => (
            <button key={t.k} onClick={() => setScope(t.k)} className="text-[11px] px-2 py-1 rounded" style={{ color: scope === t.k ? C.bg : C.textMuted, background: scope === t.k ? C.amber : "transparent", fontWeight: scope === t.k ? 700 : 400, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>{t.l}</button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <div className="flex gap-0.5">
          {[{ k: "md", l: "人間可読（Markdown）" }, { k: "json", l: "JSON" }].map((t) => (
            <button key={t.k} onClick={() => setFormat(t.k)} className="text-[11px] px-2 py-1 rounded" style={{ color: format === t.k ? C.bg : C.textMuted, background: format === t.k ? C.teal : "transparent", fontWeight: format === t.k ? 700 : 400, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>{t.l}</button>
          ))}
        </div>
        {scope !== "sp500" && (
          <label className="flex items-center gap-1.5 text-xs" style={{ color: C.textMuted, cursor: "pointer" }}>
            <input type="checkbox" checked={hideAmounts} onChange={(e) => setHideAmounts(e.target.checked)} />金額を非表示（%のみ）
          </label>
        )}
        {scope !== "sp500" && (
          <button onClick={() => setShowSettings((s) => !s)} className="text-xs underline ml-auto" style={{ color: C.textDim, background: "transparent", border: "none", cursor: "pointer" }}>{showSettings ? "設定を閉じる" : "ライフステージ・固定ポジション設定"}</button>
        )}
      </div>

      {scope !== "sp500" && showSettings && (
        <div className="rounded p-3 mb-3" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
          <div className="flex flex-wrap items-center gap-4 mb-3">
            <label className="flex items-center gap-1.5 text-xs" style={{ color: C.textMuted, cursor: "pointer" }}>
              <input type="checkbox" checked={lifecycle.spouseWorking} onChange={(e) => onLifecycleChange("spouseWorking", e.target.checked)} />配偶者就労中
            </label>
            <div className="flex items-center gap-1.5">
              <label className="text-[10px]" style={{ color: C.textDim }}>フェーズ</label>
              <select value={lifecycle.phase} onChange={(e) => onLifecycleChange("phase", Number(e.target.value))} className="text-xs rounded" style={inputStyle}>
                <option value={1}>1（攻めOK）</option>
                <option value={2}>2（守り厚く）</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <label className="text-[10px]" style={{ color: C.textDim }}>年間取り崩し額</label>
              <input type="number" min="0" step="10000" value={lifecycle.annualWithdrawal} onChange={(e) => onLifecycleChange("annualWithdrawal", Number(e.target.value) || 0)} className="text-xs rounded" style={{ ...inputStyle, width: 100 }} />
              <span className="text-[10px]" style={{ color: C.textDim }}>円</span>
            </div>
            <div className="flex items-center gap-1.5">
              <label className="text-[10px]" style={{ color: C.textDim }}>目標</label>
              <input type="number" min="1" step="1" value={lifecycle.returnTargetYears} onChange={(e) => onLifecycleChange("returnTargetYears", Number(e.target.value) || 1)} className="text-xs rounded" style={{ ...inputStyle, width: 44 }} />
              <span className="text-[10px]" style={{ color: C.textDim }}>年で</span>
              <input type="number" min="1" step="0.1" value={lifecycle.returnTargetMultiple} onChange={(e) => onLifecycleChange("returnTargetMultiple", Number(e.target.value) || 1)} className="text-xs rounded" style={{ ...inputStyle, width: 44 }} />
              <span className="text-[10px]" style={{ color: C.textDim }}>倍</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <label className="text-[10px]" style={{ color: C.textDim }}>固定ポジション（売らない前提の保有・調整対象外としてサマリーに明示）</label>
            <div className="flex items-center gap-1.5">
              <span className="text-[9px]" style={{ color: C.textDim }}>一括選択：</span>
              {[
                ...OWNER_OPTIONS.map((o) => ({ label: `${o}口座`, pred: (h) => h.owner === o })),
                { label: "NISA口座", pred: (h) => h.account.includes("NISA") },
                { label: "特定口座", pred: (h) => h.account === "特定" },
              ].map(({ label, pred }) => (
                <button key={label} onClick={() => bulkSelectFixedPositions(pred)} className="text-[10px] px-2 py-0.5 rounded" style={{ color: C.textMuted, background: "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>{label}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1 p-2 rounded" style={{ background: C.panel, border: `1px solid ${C.borderSoft}`, maxHeight: 160, overflowY: "auto" }}>
            {uniqueNames.map((name) => {
              const checked = fixedPositions[name] !== undefined;
              return (
                <div key={name} className="flex items-center gap-2 text-[11px]">
                  <label className="flex items-center gap-1.5 shrink-0" style={{ color: C.textMuted, cursor: "pointer", width: 220 }}>
                    <input type="checkbox" checked={checked} onChange={(e) => onFixedPositionChange(name, e.target.checked, fixedPositions[name] ?? "")} />
                    <span className="truncate">{name}</span>
                  </label>
                  {checked && (
                    <input type="text" placeholder="理由（例：株主優待目的）" value={fixedPositions[name]} onChange={(e) => onFixedPositionChange(name, true, e.target.value)} className="text-[11px] rounded flex-1" style={inputStyle} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {scope !== "sp500" && (
        <div className="mb-3">
          <label className="text-[10px] block mb-1" style={{ color: C.textDim }}>相談したいこと（任意・空欄でも可）</label>
          <textarea value={consultQuestion} onChange={(e) => setConsultQuestion(e.target.value)} rows={2} className="w-full text-xs rounded p-2" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text }} placeholder="例：Cクラスの不足をどう埋めるべきか" />
        </div>
      )}

      {scope !== "sp500" && d.currentDD <= -3 && (
        <div className="text-xs mb-3 px-3 py-2 rounded" style={{ background: C.rustSoft, border: `1px solid ${C.rust}`, color: C.rust, fontWeight: 700 }}>
          ⚠ 現在DD{d.currentDD.toFixed(1)}%（DD-3%以下）です。出力内の【DD-3%リバランス提案】は今すぐ実行を検討できる内容です。
        </div>
      )}

      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px]" style={{ color: C.textDim }}>出力（{format === "md" ? "Markdown" : "JSON"}・{scope === "asset" ? "資産状況のみ" : scope === "sp500" ? "SP500情報のみ" : "資産状況＋SP500"}）・{output.length.toLocaleString()}文字・クリックで全選択</span>
        <div className="flex items-center gap-1.5">
          <button onClick={handleDownload} className="text-xs px-3 py-1 rounded flex items-center gap-1.5" style={{ background: C.panel2, color: C.textMuted, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}><Download size={12} />ダウンロード</button>
          <button onClick={handleCopy} className="text-xs px-3 py-1 rounded flex items-center gap-1.5" style={{ background: copied ? C.teal : copyError ? C.rustSoft : C.panel2, color: copied ? C.bg : copyError ? C.rust : C.textMuted, border: `1px solid ${copyError ? C.rust : C.borderSoft}`, fontWeight: copied || copyError ? 700 : 400, cursor: "pointer" }}><Copy size={12} />{copied ? "コピーしました" : copyError ? "コピー失敗（下の欄を選択してCtrl+C）" : "コピー"}</button>
        </div>
      </div>
      <textarea ref={textareaRef} readOnly value={output} onClick={(e) => e.target.select()} className="w-full mono text-[11px] rounded p-2" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, height: 380, resize: "vertical" }} />
      <div className="text-[10px] mt-3 leading-relaxed" style={{ color: C.textDim }}>投資助言ではなく判断補助です。過去確率・トラックレコードは傾向であり将来を保証しません。最終判断はご自身で行ってください。貼り付け先チャットで内容が空扱いになる場合は「ダウンロード」でファイル保存し、ファイル添付でお試しください。</div>
    </div>
  );
}

/* ---------------- mobile layout (smartphone width, <768px専用の6ページ構成) ---------------- */
// 各ページはPC向けの既存コンポーネント（ATHProgressBlock/PortfolioPie等）を再利用しつつ、
// スマホ向けにカード型で縦積み表示する専用JSXを持つ。PC向けPanel/StatusPanel等のコンポーネント自体は変更しない。
// SP500/VOO/QQQの3指数分を、スクロールなしで1画面に収まるようそれぞれ均等割り（flex-1）のカードで表示する。
// 各カードは上段に「評価額（金額・大きく強調）」と「最高値比DD%（金額同様に大きく強調）」を横並びで、
// 下段に「ATH金額」と「次の節目までの残り%・その節目の評価額」を1行にまとめて、金額と%の両方を一目で読み取れるようにする。
// VOO・QQQの2枚構成（SP500はVOO換算に統合済み）。1枚あたりの高さに余裕があるため、数値を大きめに表示する。
// PC版の「現在のステータス」と同じく、各銘柄にRSI(14)トリガーの状態も出す（タップでRSIトリガーの画面を開く）。
// VOO・QQQ・日経平均の3銘柄が1画面に収まるよう、1銘柄を「評価額・最高値比」「ATH・次の節目」「RSI」の詰めた3段で表示する
function MobileAthPage({ d, dVoo, dQqq, dNkx = null, rsiTrigger = null, onOpenRsiTrigger = null }) {
  const tickers = [{ key: "voo", label: "VOO", data: dVoo }, { key: "qqq", label: "QQQ", data: dQqq }, ...(dNkx ? [{ key: "nkx", label: "日経平均", data: dNkx }] : [])]; // SP500はVOO換算に統合済みのため行を廃止
  return (
    <div className="p-2 flex flex-col gap-2 h-full overflow-y-auto">
      {tickers.map(({ key, label, data }) => {
        const chg = data ? dayChangePct(data) : null;
        const updated = data ? isUpdatedToday(data) : false; // 翌取引日の開場（9:30 ET）を過ぎても次の終値が無ければ未更新（文字のグレーアウトで示す）
        const atAth = data ? data.currentDD >= 0 : false; // 最新値がATH（ATH更新中）。PCのステータス欄と同じく強調する（当日未更新ならやや薄く）
        const athDim = atAth && !updated ? 0.6 : 1;
        return (
          <div key={label} className="rounded-lg px-3 py-1.5 flex-1 min-h-0 flex flex-col justify-center gap-1" style={{ background: C.panel, border: `1px solid ${atAth ? C.rust : C.border}` }}>
            {data ? (
              <>
                <div className="flex items-baseline justify-between mono">
                  <span className="flex items-baseline gap-2 min-w-0">
                    <span className="text-sm font-bold" style={{ color: C.textMuted, fontFamily: "inherit" }}>{label}</span>
                    {chg !== null && <span className="text-[11px]" style={{ color: updated ? (chg >= 0 ? C.teal : C.rust) : C.textDim }}>前日比 {chg >= 0 ? "+" : ""}{chg.toFixed(1)}%</span>}
                  </span>
                  <span className="text-[10px]" style={{ color: C.textDim }}>最高値比</span>
                </div>
                <div className="flex items-end justify-between gap-2 mono">
                  <div className="text-2xl font-bold leading-none truncate" style={{ color: updated ? C.text : C.textDim }}>{money(data.currentPrice, data.currency)}</div>
                  <div className="text-2xl font-bold leading-none shrink-0" style={{ color: data.currentDD >= 0 ? C.teal : C.rust }}>{data.currentDD.toFixed(1)}%</div>
                </div>
                <div className="mono pt-1 text-[11px] leading-snug" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
                  <div style={{ color: atAth ? C.teal : C.textDim, fontWeight: atAth ? 700 : 400, opacity: athDim }}>ATH {money(data.currentATH, data.currency)}（{fmtYMD(data.athDate)}）</div>
                  {data.nextMilestone !== null && (
                    <div style={{ color: C.textDim }}>DD{data.nextMilestone}%まで {data.distanceToNextMilestone.toFixed(1)}%　<b className="text-base" style={{ color: C.rust }}>{money(data.nextMilestonePrice, data.currency)}</b></div>
                  )}
                </div>
                {rsiTrigger && rsiTrigger[key] && (
                  <button onClick={onOpenRsiTrigger || undefined} className="pt-1 text-left w-full flex items-start gap-2" title="タップでRSIトリガーの詳細" style={{ background: "transparent", border: "none", borderTop: `1px solid ${C.borderSoft}`, cursor: onOpenRsiTrigger ? "pointer" : "default" }}>
                    <span className="flex items-center gap-1 shrink-0 pt-0.5"><Activity size={11} style={{ color: C.violet }} /><span className="text-[10px] font-bold" style={{ color: C.violet }}>RSI</span></span>
                    <div className="min-w-0 flex-1"><RsiStatusRow rsi={data?.last?.rsi ?? null} st={statusFor(data?.FULL, rsiTrigger[key], rsiTrigger.base, todayUtcDate())} s={rsiTrigger[key]} /></div>
                  </button>
                )}
              </>
            ) : (<div className="text-xs" style={{ color: C.textDim }}><b style={{ color: C.textMuted }}>{label}</b>　データ未取り込み</div>)}
          </div>
        );
      })}
    </div>
  );
}
// 加速度センサー（VOO・QQQ）を下に追加したため、ページ全体を縦スクロールにする。
// 経過日数・DD加速度アラートはPC上部パネルと同じくVOO/QQQを上下2段で常時表示する（切替トグルは使わない）。
// onOpenSpeedAlert(instrument)でタップした銘柄の詳細ページを開く。
function MobileSpeedPage({ dVoo, dQqq, dNkx = null, onOpenSpeedAlert, vooSeries = null, qqqSeries = null }) {
  const tickers = [{ key: "voo", label: "VOO", data: dVoo }, { key: "qqq", label: "QQQ", data: dQqq }, ...(dNkx ? [{ key: "nkx", label: "日経", data: dNkx }] : [])];
  const divider = <div style={{ borderTop: `1px dashed ${C.borderSoft}` }} />;
  return (
    <div className="p-3 flex flex-col gap-2.5 h-full overflow-y-auto">
      <div className="rounded-lg p-3 shrink-0" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
        <div className="flex items-center gap-1.5 mb-2"><Clock size={13} style={{ color: C.textDim }} /><span className="text-xs" style={{ color: C.textDim }}>経過日数</span></div>
        <div className="flex flex-col gap-2.5">
          {tickers.map(({ key, label, data }, i) => (
            <Fragment key={key}>
              {i > 0 && divider}
              <MobileElapsedBlock label={label} dInstrument={data} />
            </Fragment>
          ))}
        </div>
      </div>
      <div className="rounded-lg p-3 shrink-0" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
        <div className="flex items-center gap-1.5 mb-2"><Zap size={13} style={{ color: C.textDim }} /><span className="text-xs" style={{ color: C.textDim }}>DD加速度アラート</span></div>
        <div className="flex flex-col gap-2.5">
          {tickers.map(({ key, label, data }, i) => (
            <Fragment key={key}>
              {i > 0 && divider}
              <MobileSpeedAlertBlock label={label} dInstrument={data} onOpen={() => onOpenSpeedAlert(key)} />
            </Fragment>
          ))}
        </div>
      </div>
      <div className="rounded-lg p-3 shrink-0" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
        <AccelSensorSection vooSeries={vooSeries} qqqSeries={qqqSeries} compact />
      </div>
    </div>
  );
}
// スマホ「経過日数」カードの1銘柄分：DD開始からの日数（ATHProgressBlock）＋平常期間の指標。
function MobileElapsedBlock({ label, dInstrument }) {
  return (
    <div className="min-w-0">
      <div className="text-sm font-bold mono mb-1" style={{ color: C.textMuted }}>{label}</div>
      <ATHProgressBlock dInstrument={dInstrument} />
      {dInstrument && <div className="text-[10px] mono mt-1 truncate" style={{ color: C.textDim }}><CalmStretchText calm={computeCalmStretch(dInstrument)} /></div>}
    </div>
  );
}
// スマホ「DD加速度アラート」カードの1銘柄分。タップでその銘柄の詳細・バックテストを開く。
function MobileSpeedAlertBlock({ label, dInstrument, onOpen }) {
  const sa = dInstrument?.speedAlert;
  return (
    <button onClick={sa ? onOpen : undefined} disabled={!sa} className="text-left w-full min-w-0" style={{ background: "transparent", border: "none", padding: 0, cursor: sa ? "pointer" : "default", opacity: sa ? 1 : 0.5 }}>
      <div className="flex items-center gap-1.5 mb-1">
        <span className="text-sm font-bold mono" style={{ color: C.textMuted }}>{label}</span>
        {sa && <Zap size={12} style={{ color: speedAlertAccent(sa) }} />}
        {sa && <ChevronRight size={13} style={{ color: C.textDim, marginLeft: "auto" }} />}
      </div>
      {!sa && <div className="text-xs" style={{ color: C.textDim }}>データ未取り込み</div>}
      {sa?.level === "normal" && (<>
        <div className="text-sm mb-0.5" style={{ color: C.textMuted }}>待機中（現在ATH圏、DD{sa.currentDD.toFixed(1)}%）</div>
        <div className="text-[11px]" style={{ color: C.textDim }}>次にDD3%到達したら速度を自動計測します</div>
      </>)}
      {sa?.level === "pending5" && (<>
        <div className="text-sm mb-0.5" style={{ color: C.textMuted }}>DD3%到達後{sa.daysSinceDD3}営業日経過、DD5%未達</div>
        <div className="mono text-sm" style={{ color: C.amber }}>{sa.hint ?? "速度計測中"}</div>
      </>)}
      {sa?.level === "confirmed5" && (<>
        <div className="mono text-lg font-bold" style={{ color: speedAlertAccent(sa) }}>{sa.warnLabel}</div>
        <div className="text-sm" style={{ color: C.textMuted }}>3→5%の速度：{sa.speed35}営業日</div>
      </>)}
      {sa?.level === "deep8" && (<>
        <div className="mono text-lg font-bold" style={{ color: speedAlertAccent(sa) }}>{sa.warnLabel}</div>
        <div className="text-sm" style={{ color: C.textMuted }}>{sa.speed38Category ?? "3→8%速度：計測不可"}</div>
      </>)}
      {sa && <div className="text-[10px] mt-1 underline" style={{ color: C.textDim }}>タップで{label}の詳細・バックテストを表示</div>}
    </button>
  );
}
// スマホ縦画面の「チャート」タブ。PCの評価額/DDパネルと同じ構成（通常／暴落／年比較のタブ、VOO・QQQ・GOLDの切替、凡例・DD印・期間、チャート本体）を
// 縦画面のまま1画面に収める（ページ自体はスクロールさせず、チャートが残りの高さを使う）。期間統計は折りたたみ可能。
// チャート本体のタップでonZoom（横向き全画面の拡大表示。開いているタブを引き継ぐ）を開く。拡大表示側では従来どおりBrush・年比較の一覧表などが使える。
function MobileChartPage({ chartTab, setChartTab, chartSources, onToggleChartSource, sourceViews, chartData, rangeDays, d, dQqq, qqqChartData, qqqRangeDays, qqqPeriodStats, goldView, hidden, toggle, period, setPeriod, periodStats, historicalCrashes, selectedCrash, onSelectCrash, comparisonData, hiddenCrash, toggleCrash, crashLegendItems, yearCompare, setYearCompare, onZoom, onOpenCrash }) {
  const [statsOpen, setStatsOpen] = useState(true);
  const chartSource = chartSourceMode(chartSources);
  const tab = chartTab; // 通常/暴落/年比較は選択銘柄によらず切り替えられる（暴落・年比較はVOO基準。銘柄の選択は通常表示に戻ったときに使う）
  const isQqq = chartSource === "qqq", isGold = chartSource === "gold" || chartSource === "nkx", isMulti = chartSource === "multi";
  const altView = chartSource === "nkx" ? sourceViews?.nkx ?? null : goldView; // GOLD・日経は同じ形の view で扱う
  const altLabel = chartSource === "nkx" ? "日経平均" : "GOLD";
  const activeD = isQqq ? dQqq : isGold ? altView?.d : d;
  const activeStats = isQqq ? qqqPeriodStats : isGold ? altView?.periodStats : periodStats;
  const unavailable = (isQqq && !dQqq) || (isGold && !altView);
  const zoomHint = <div className="text-[9px] text-center shrink-0 pt-1" style={{ color: C.textDim }}>チャートをタップで拡大表示（横向き）</div>;
  return (
    <div className="p-2 h-full flex flex-col min-h-0">
      <div className="rounded-lg flex-1 min-h-0 flex flex-col px-2 pt-2 pb-1.5" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
        <div className="flex items-center justify-between gap-2 shrink-0 mb-1.5">
          <div className="flex gap-0.5">{[{ k: "normal", l: "通常" }, { k: "crash", l: "暴落" }, { k: "year", l: "年比較" }].map((t) => (<button key={t.k} onClick={() => setChartTab(t.k)} className="text-[11px] px-2 py-1 rounded" style={{ color: tab === t.k ? C.bg : C.textMuted, background: tab === t.k ? C.amber : "transparent", fontWeight: tab === t.k ? 700 : 400, border: `1px solid ${tab === t.k ? C.amber : C.borderSoft}`, cursor: "pointer" }}>{t.l}</button>))}</div>
          {tab === "normal" && <ChartSourceToggle value={chartSources} onToggle={onToggleChartSource} qqqAvailable={!!dQqq} goldAvailable={!!goldView} nkxAvailable={!!sourceViews?.nkx} size="md" />}
        </div>
        {tab === "normal" ? (
          <>
            <div className="flex items-center gap-1.5 flex-wrap shrink-0 mb-1">
              {isMulti ? <ClickLegend items={multiLegendItems(chartSources, sourceViews)} hidden={hidden} onToggle={toggle} />
                : <ClickLegend items={[{ key: "price", label: "評価額", color: SERIES_COLORS[chartSource] ?? SERIES_COLORS.sp500 }, { key: "dd", label: "DD%", color: C.rust }, { key: "rsi", label: "RSI(14)", color: C.violet }]} hidden={hidden} onToggle={toggle} />}
              <DDMarkerToggle hidden={hidden} toggle={toggle} size="md" />
              <PeriodSelect value={period} onChange={setPeriod} size="md" />
              <button onClick={() => setStatsOpen((v) => !v)} className="text-[10px] ml-auto flex items-center gap-0.5" style={{ color: C.textDim, background: "transparent", border: "none", cursor: "pointer" }}>期間統計<ChevronRight size={11} style={{ transform: statsOpen ? "rotate(90deg)" : "none" }} /></button>
            </div>
            {statsOpen && !unavailable && (isMulti ? <MultiPeriodStatsBar keys={chartSources} views={sourceViews} wrap /> : <PeriodStatsBar periodStats={activeStats} wrap />)}
            <div className="flex-1 min-h-0 cursor-zoom-in -mx-1.5" onClick={onZoom}>
              {unavailable ? (
                <div className="h-full flex items-center justify-center text-xs text-center px-4" style={{ color: C.textDim }}>{isGold ? altLabel : "QQQ"}のトラックレコードが未取り込みです。データ入力・出力画面から{isGold ? altLabel : "QQQ"}のCSVを取り込んでください。</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%" key={`${period}-${chartSources.join("+")}`}>
                  {isMulti
                    ? <MultiPriceChartBody keys={chartSources} views={sourceViews} hidden={hidden} fontSize={9} compact />
                    : <EvalDDChartBody chartData={isQqq ? qqqChartData : isGold ? altView.chartData : chartData} rangeDays={isQqq ? qqqRangeDays : isGold ? altView.rangeDays : rangeDays} d={activeD} hidden={hidden} periodStats={activeStats} showSpyListing={!isGold} fontSize={9} compact seriesKey={chartSource} />}
                </ResponsiveContainer>
              )}
            </div>
            {zoomHint}
          </>
        ) : tab === "crash" ? (
          <>
            <div className="flex items-center gap-1.5 shrink-0 mb-1">
              {historicalCrashes.length > 0 && (
                <select value={selectedCrash?.id ?? ""} onChange={(e) => onSelectCrash(e.target.value)} className="mono text-[11px] rounded px-1.5 py-1 min-w-0 flex-1" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, cursor: "pointer" }}>
                  {historicalCrashes.map((c) => (<option key={c.id} value={c.id}>{crashButtonLabel(c)}</option>))}
                </select>
              )}
              {selectedCrash && <button onClick={() => onOpenCrash(selectedCrash)} className="text-[11px] px-2 py-1 rounded shrink-0" style={{ color: C.bg, background: C.teal, fontWeight: 700, border: "none", cursor: "pointer" }}>詳細比較</button>}
            </div>
            <div className="shrink-0 mb-1"><ClickLegend items={crashLegendItems} hidden={hiddenCrash} onToggle={toggleCrash} /></div>
            <div className="flex-1 min-h-0 cursor-zoom-in" onClick={onZoom}>
              <ResponsiveContainer width="100%" height="100%">
                <CrashCompareChartBody comparisonData={comparisonData} selectedCrash={selectedCrash} hiddenCrash={hiddenCrash} fontSize={9} margin={{ top: 8, right: 8, left: -8, bottom: 4 }} />
              </ResponsiveContainer>
            </div>
            {zoomHint}
          </>
        ) : (
          <>
            <div className="flex-1 min-h-0 flex flex-col -mx-2">
              <YearComparePanel FULL={d.FULL} qqqFULL={dQqq?.FULL ?? []} nkxFULL={sourceViews?.nkx?.d?.FULL ?? []} fontSize={9} state={yearCompare} setState={setYearCompare} onChartTap={onZoom} />
            </div>
            <div className="text-[9px] text-center shrink-0 pt-1" style={{ color: C.textDim }}>チャートをタップで拡大表示（パフォーマンス一覧つき）</div>
          </>
        )}
      </div>
    </div>
  );
}
// ポートフォリオ構成の表示種別ボタン（ラベルは短縮表記、正式名はtitleで補足）
const PIE_VIEW_TABS = [{ k: "category", l: "CAT", title: "カテゴリー別" }, { k: "currency", l: "為替", title: "為替別" }, { k: "rank", l: "クラス", title: "A〜Eクラス別" }, { k: "owner", l: "口座", title: "口座別" }];
function MobilePortfolioPage({ pieView, setPieView, holdings, onOpen, onOpenRealHoldingsRanking, dateLabel, ownerDates, fxRates = null }) {
  return (
    <div className="p-3 flex flex-col gap-2 h-full">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex gap-1 flex-wrap">
          {PIE_VIEW_TABS.map((t) => (
            <button key={t.k} onClick={() => setPieView(t.k)} title={t.title} className="text-[11px] px-2 py-1 rounded whitespace-nowrap" style={{ color: pieView === t.k ? C.bg : C.textMuted, background: pieView === t.k ? C.teal : C.panel2, fontWeight: pieView === t.k ? 700 : 400, border: "none", cursor: "pointer" }}>{t.l}</button>
          ))}
          <button onClick={onOpenRealHoldingsRanking} title="実質保有銘柄ランキング" className="text-[11px] px-2 py-1 rounded whitespace-nowrap" style={{ color: C.textMuted, background: C.panel2, border: "none", cursor: "pointer" }}>Rkg</button>
        </div>
        {dateLabel && <span className="text-[9px] whitespace-nowrap" style={{ color: C.textDim }}>{dateLabel} 時点</span>}
      </div>
      {/* 円グラフを上・凡例を下に積む縦積みレイアウト（layout="column"）にすることで、狭い画面幅でも凡例と重ならずに円グラフ自体を大きく表示できる。
          高さはvh固定ではなくflex-1で残り領域いっぱいに使うことで、タブ行を含めたページ全体が必ず1画面（スクロールなし）に収まる。 */}
      <div className="rounded-lg flex-1 min-h-0" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
        <PortfolioPie view={pieView} holdings={holdings} onOpen={onOpen} layout="column" ownerDates={ownerDates} fxRates={fxRates} />
      </div>
    </div>
  );
}
// 横棒グラフは表示せず、各項目（A〜E）の乖離は数値のみで表示する。
function MobileDiffPage({ modelOverride, setModelOverride, d, currentHoldingPct, currentHoldingAmount, effectiveModelRow, rankLabels, blocks, onOpenRank, onOpenDDTable, dateLabel }) {
  return (
    <div className="p-3 flex flex-col gap-2 h-full">
      <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
        <select value={modelOverride ?? ""} onChange={(e) => setModelOverride(e.target.value || null)} className="text-[11px] rounded px-2 py-1.5 flex-1" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.borderSoft}` }}>
          <option value="">自動（{d.modelRow.label}）</option>
          {MODEL_ROWS.map((r) => (<option key={r.label} value={r.label}>{r.label}</option>))}
        </select>
        <button onClick={onOpenDDTable} title="DD毎の配分表を表示" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, borderRadius: 6, padding: 6, cursor: "pointer" }}><Info size={14} style={{ color: C.textDim }} /></button>
      </div>
      {dateLabel && <div className="text-[9px] shrink-0" style={{ color: C.textDim }}>{dateLabel} 時点</div>}
      {/* A〜Eの5項目をflex-1で残り領域に均等割りすることで、画面の小さい端末でも下部の合計ブロックまで含めて1画面に収まる */}
      <div className="flex-1 min-h-0 flex flex-col gap-1.5">
        {CATS.map((cat) => {
          const cur = currentHoldingPct[cat], tgt = effectiveModelRow[cat];
          const diff = Number((cur - tgt).toFixed(1));
          const emphasize = Math.abs(diff) >= 4;
          return (
            <button key={cat} onClick={() => onOpenRank(cat)} className="rounded-lg px-3 flex-1 min-h-0 flex flex-col justify-center text-left w-full" style={{ background: C.panel, border: `1px solid ${C.border}`, cursor: "pointer" }}>
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-1.5 min-w-0"><span className="text-sm font-bold shrink-0" style={{ color: rankColor(cat) }}>{cat}</span><span className="text-[11px] truncate" style={{ color: C.textDim }}>{rankLabels[cat]}</span></div>
                <ChevronRight size={13} style={{ color: C.textDim, flexShrink: 0 }} />
              </div>
              <div className="mono text-xs mt-1">
                <div className="whitespace-nowrap" style={{ color: C.textDim }}>¥{Math.round(currentHoldingAmount[cat]).toLocaleString()}</div>
                <div className="flex items-center gap-3 mt-0.5">
                  <span style={{ color: C.textMuted }}>実績 {cur.toFixed(1)}%</span>
                  <span style={{ color: C.textDim }}>モデル {tgt.toFixed(1)}%</span>
                  <span className="font-semibold px-1.5 py-0.5 rounded ml-auto" style={{ color: emphasize ? C.rust : C.textMuted, background: emphasize ? C.rustSoft : "transparent" }}>{diff > 0 ? "+" : ""}{diff}pt</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-3 gap-1.5 shrink-0">
        {[{ label: "A+B", ...blocks.AB }, { label: "C", ...blocks.Cb }, { label: "D+E", ...blocks.DE }].map((b) => {
          const diff = Number((b.cur - b.tgt).toFixed(1));
          return (
            <div key={b.label} className="rounded px-2 py-1.5 text-center" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
              <div className="text-[10px]" style={{ color: C.textDim }}>{b.label}</div>
              <div className="mono text-xs font-semibold">{Number(b.cur.toFixed(1))}%</div>
              <div className="mono text-[10px]" style={{ color: Math.abs(diff) >= 4 ? C.rust : C.textMuted }}>{diff > 0 ? "+" : ""}{diff}pt</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
// 現状分析の箇条書き。各項目の末尾に根拠データの画面へのリンクを付け、見出し横のⓘで前提条件（notes）をポップアップ表示する。
function AnalysisNotesButton({ notes, size = 11 }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("touchstart", close); };
  }, [open]);
  if (!notes.length) return null;
  return (
    <span ref={ref} className="relative inline-flex">
      <button onClick={() => setOpen((v) => !v)} title="現状分析の前提条件" className="inline-flex items-center" style={{ background: "transparent", border: "none", cursor: "pointer", padding: 0, color: open ? C.text : C.textDim }}><Info size={size} /></button>
      {open && (
        <div className="absolute z-50 rounded-md p-2.5 text-[11px] leading-relaxed" style={{ top: "calc(100% + 4px)", left: 0, width: 280, maxWidth: "80vw", background: C.panel2, border: `1px solid ${C.border}`, color: C.textMuted, boxShadow: "0 6px 20px rgba(0,0,0,0.45)" }}>
          <div className="text-[10px] mb-1" style={{ color: C.textDim }}>前提条件</div>
          <ul className="list-disc pl-3.5 flex flex-col gap-1">{notes.map((n, i) => (<li key={i}>{n}</li>))}</ul>
        </div>
      )}
    </span>
  );
}
function AnalysisHeading({ analysis, className = "text-[10px]" }) {
  return <div className={`${className} mb-0.5 flex items-center gap-1`} style={{ color: C.textDim }}>現状分析<AnalysisNotesButton notes={analysis.notes} /></div>;
}
function AnalysisList({ analysis, onNavigate, className = "text-[11px] leading-tight" }) {
  return (
    <ul className={`${className} list-disc pl-3.5 flex flex-col gap-0.5`} style={{ color: C.text }}>
      {analysis.items.map((item, i) => (
        <li key={i}>
          {item.text}
          {item.link && <button onClick={() => onNavigate(item.link.modal)} className="ml-1 underline whitespace-nowrap" style={{ color: C.teal, background: "transparent", border: "none", cursor: "pointer", padding: 0, fontSize: "0.9em" }}>→ {item.link.label}</button>}
        </li>
      ))}
    </ul>
  );
}
function MobileAnalysisPage({ analysis, onNavigate, checkpointResults, onOpenCheckpointSettings, analogResult, onOpenAnalogFinder }) {
  return (
    <div className="p-3 flex flex-col gap-3 h-full">
      <div className="rounded-lg p-3 shrink-0" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
        <AnalysisHeading analysis={analysis} className="text-[11px] mb-1" />
        <AnalysisList analysis={analysis} onNavigate={onNavigate} className="text-[13px] leading-relaxed" />
      </div>
      {/* チェックポイントの件数はユーザー設定次第で増減するため、この枠だけ内部スクロールにして、
          現状分析・免責事項は常に1画面内でスクロールなしに見えるようにする */}
      <div className="rounded-lg p-3 flex-1 min-h-0 flex flex-col" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
        <div className="flex items-center justify-between mb-1.5 shrink-0">
          <span className="text-[11px]" style={{ color: C.textDim }}>チェックポイント</span>
          <button onClick={onOpenCheckpointSettings} className="text-[10px] underline" style={{ color: C.textDim, background: "transparent", border: "none", cursor: "pointer" }}>新設・変更</button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          {checkpointResults.length > 0 ? (
            <ul className="text-[12px] leading-relaxed list-disc pl-4" style={{ color: C.textMuted }}>
              {checkpointResults.map((r, i) => (<li key={i} style={{ color: r.ok ? C.textMuted : C.rust }}>{r.text}</li>))}
            </ul>
          ) : (
            <div className="text-[12px] leading-relaxed" style={{ color: C.textDim }}>チェックポイントが設定されていません。「新設・変更」から設定できます。</div>
          )}
        </div>
      </div>
      <div className="rounded-lg p-3 shrink-0" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px]" style={{ color: C.textDim }}>類似局面サーチ</span>
          <button onClick={onOpenAnalogFinder} className="text-[10px] underline" style={{ color: C.textDim, background: "transparent", border: "none", cursor: "pointer" }}>詳細を見る</button>
        </div>
        <div className="text-[12px] leading-relaxed" style={{ color: C.textMuted }}>{analogSummaryText(analogResult)}</div>
      </div>
      <div className="flex gap-1.5 text-[11px] leading-relaxed shrink-0" style={{ color: C.textDim }}><Info size={12} style={{ flexShrink: 0, marginTop: 1 }} /><span>投資助言ではなく可視化・判断補助です。過去確率は将来を保証しません。</span></div>
    </div>
  );
}
/* ---------------- 底値判定（MDD確定確率） ---------------- */
// 底値＝DD-3%を越えた局面の、その時点までのMDD。そのMDDを割らずにATHを更新する確率を、
// 読み込まれている全期間の価格系列から都度算出する（lib/bottomScore.ts）。
function holdProbColor(p) { if (p >= 80) return C.teal; if (p >= 60) return lerpColor(C.teal, C.amber, 0.5); if (p >= 40) return C.amber; return C.rust; }
function LowSampleBadge({ n }) {
  if (n >= LOW_SAMPLE_N) return null;
  return <span className="text-[9px] px-1 rounded ml-1 whitespace-nowrap" style={{ color: C.amber, border: `1px solid ${C.amber}66` }}>参考値（サンプル少）</span>;
}
function HoldProbGauge({ p, size = 150 }) {
  const r = size / 2 - 10, cx = size / 2, cy = size / 2 + 2, sw = 10;
  const pt = (v) => { const a = Math.PI * (1 - v / 100); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
  const arc = (from, to) => { const [x0, y0] = pt(from), [x1, y1] = pt(to); return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`; };
  const color = holdProbColor(p);
  return (
    <svg width={size} height={size / 2 + 8} viewBox={`0 0 ${size} ${size / 2 + 8}`} role="img" aria-label={`底値確定確率 ${p}%`}>
      {/* 残り（底割れ確率）の部分は底割れと同じ色で埋め、その上に底値確定分を重ねる */}
      <path d={arc(0, 100)} stroke={p < 100 ? C.rust : C.panel2} strokeWidth={sw} fill="none" strokeLinecap="round" />
      {p > 0 && <path d={arc(0, Math.min(p, 100))} stroke={color} strokeWidth={sw} fill="none" strokeLinecap="round" />}
      <text x={cx} y={cy - 8} textAnchor="middle" fontSize={size / 5.5} fontWeight={700} fill={C.text} className="mono">{p.toFixed(1)}%</text>
    </svg>
  );
}
// 半円ゲージ直下に、底値確定（緑）／底割れ（赤）の割合と件数を1行で示す。
function HoldSplitLine({ tier, large = false }) {
  return (
    <div className={`mono ${large ? "text-[12px]" : "text-[11px]"} text-center whitespace-nowrap`} title={`n=${tier.n}`}>
      <span style={{ color: C.teal, fontWeight: 700 }}>底値確定 {tier.pHold}%</span><span style={{ color: C.textMuted }}>（{tier.held}件）</span>
      <span style={{ color: C.textDim }}> / </span>
      <span style={{ color: C.rust, fontWeight: 700 }}>底割れ {tier.pBreak}%</span><span style={{ color: C.textMuted }}>（{tier.broke}件）</span>
    </div>
  );
}
function fmtIdxDate(FULL, idx) { return FULL[idx] ? fmtYMD(FULL[idx].date) : "—"; }
function bottomLabel(FULL, state) { return `${fmtIdxDate(FULL, state.trough_idx)}（${state.mdd.toFixed(2)}%）`; }
// ---------------- 底値判定の総合判定（lib/bottomEnsemble.ts） ----------------
// 全ての要素（深さ・戻し・RSI・移動平均・ボラティリティ・だまし上げ 等）を、サンプル数と過去の的中度で重み付けして総合する。
// 過去の的中度：過去の各DDの途中の時点で、その時点までのデータだけで判定し直した結果の答え合わせ（ブラウザに保存して毎日1回だけ計算）。
// DDごとの記録：ダッシュボードが出した毎日の判定をDDごとにブラウザに保存し、結果が出たら答え合わせして以降の重み・補正に反映する。
const BOTTOM_BT_KEY = "bottom-backtest-v1:", BOTTOM_MEM_KEY = "bottom-memory-v1:";
function useBottomEnsemble(base, FULL, instKey, canRecord) {
  const prices = useMemo(() => (FULL || []).map((p) => p.price), [FULL]);
  const dates = useMemo(() => (FULL || []).map((p) => p.date), [FULL]);
  const sig = `${instKey}|${prices.length}|${dates.length ? ensDateKey(dates[dates.length - 1]) : ""}|${prices.length ? prices[prices.length - 1] : ""}|${ENSEMBLE_VERSION}`;
  const [btPoints, setBtPoints] = useState(null);
  const [btProg, setBtProg] = useState(null); // { done, total }＝検証の計算中
  const [mem, setMem] = useState(null);
  useEffect(() => {
    let alive = true; setMem(null);
    storage.get(BOTTOM_MEM_KEY + instKey).then((r) => { if (!alive) return; try { setMem(r ? JSON.parse(r.value) || {} : {}); } catch (e) { setMem({}); } });
    return () => { alive = false; };
  }, [instKey]);
  useEffect(() => {
    if (!base || prices.length < 600) return;
    let alive = true;
    (async () => {
      setBtPoints(null);
      let pts = null;
      try { const c = await storage.get(BOTTOM_BT_KEY + instKey); const v = c ? JSON.parse(c.value) : null; if (v && v.sig === sig && Array.isArray(v.points)) pts = v.points; } catch (e) { pts = null; }
      if (!pts) {
        const eps = backtestEpisodes(prices);
        pts = [];
        for (let i = 0; i < eps.length; i++) {
          if (!alive) return;
          setBtProg({ done: i, total: eps.length });
          await new Promise((r) => setTimeout(r, 0)); // 画面を止めないよう、DD1つずつ区切って計算する
          pts.push(...backtestEpisode(prices, eps[i]));
        }
        storage.set(BOTTOM_BT_KEY + instKey, JSON.stringify({ sig, points: pts })).catch(() => {});
      }
      if (!alive) return;
      setBtProg(null); setBtPoints(pts);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, !!base]);
  const bt = useMemo(() => (btPoints ? summarizeBacktest(btPoints.map((p) => ({ ...p })), mem ? memoryPoints(prices, dates, mem) : []) : null), [btPoints, mem, prices, dates]);
  const judgment = useMemo(() => (base?.hold?.applicable ? judge(prices, base.stats, { reliability: bt?.reliability, calibration: bt?.calibration }) : null), [base, prices, bt]);
  // 今日の判定をDDごとに記録する（重み・補正が出そろってから。同じ日は置き換え）
  useEffect(() => {
    if (!canRecord || !mem || !bt || !judgment?.ensemble) return;
    const rec = memoryRecordOf(prices, dates, judgment);
    if (!rec) return;
    const prev = (mem[rec.preAth] || []).find((r) => r.date === rec.date);
    if (prev && prev.pHold === rec.pHold) return;
    const next = addMemory(mem, rec);
    setMem(next);
    storage.set(BOTTOM_MEM_KEY + instKey, JSON.stringify(next)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [judgment, mem, bt, canRecord]);
  return useMemo(() => (base ? { ...base, ens: judgment?.ensemble ?? null, ensTiers: judgment?.tiers ?? null, bt, btProg, mem, prices, dates, instKey } : base), [base, judgment, bt, btProg, mem, prices, dates, instKey]);
}
const pct1 = (v) => (v == null ? "—" : `${Math.round(v * 10) / 10}%`);
// 総合判定の内訳の行（判定に使っていない参考の要素も末尾に足す）
function ensembleFactorRows(h, ens) {
  if (!h?.applicable || !ens) return [];
  const rows = ens.rows.map((r) => ({ ...r, info: false }));
  if (h.rsi70 && !h.rsi70.crossed) {
    const o = h.rsi70.overall;
    rows.push({ key: "rsi70-wait", factor: "底値後のRSI70超え", now: `まだ（底値後の最高 ${h.rsi70.maxRsiSinceTrough ?? "—"}）`, label: `参考：同じ深さ以上の局面で、RSI70を超えたあと底値を割った割合（判定には未使用）`, n: o.n, pHold: o.pBreak == null ? null : Math.round((100 - o.pBreak) * 10) / 10, pBreak: o.pBreak, held: o.held, broke: o.broke, info: true, lowSample: o.n < LOW_SAMPLE_N });
  }
  if (h.nextLevelProgression) {
    const x = h.nextLevelProgression;
    rows.push({ key: "pace", factor: "下落の速さ", now: `${x.daysElapsed}日で${x.from}%（${PACE_TIER_LABEL[x.paceTier]}）`, label: `参考：次の節目${x.to}%まで下がった割合（判定には未使用）`, n: x.n, pHold: null, pBreak: x.p, held: null, broke: null, info: true, lowSample: x.lowSample });
  }
  return rows;
}
const skillText = (s) => (s == null ? "—" : `${s >= 0 ? "+" : ""}${Math.round(s * 1000) / 10}%`);
function EnsembleSplitLine({ ens, large = false }) {
  return (
    <div className={`mono ${large ? "text-[12px]" : "text-[11px]"} text-center whitespace-nowrap`}>
      <span style={{ color: C.teal, fontWeight: 700 }}>底値確定 {ens.pHold}%</span>
      <span style={{ color: C.textDim }}> / </span>
      <span style={{ color: C.rust, fontWeight: 700 }}>底割れ {ens.pBreak}%</span>
      <span style={{ color: C.textMuted }}>（{ens.rows.length}要素を総合）</span>
    </div>
  );
}
// 今回のDDの毎日の底値判定：その日までのデータだけで判定し直した確率（線）と、その日にダッシュボードが記録した判定（点）
function BottomDailyChart({ bottom, FULL }) {
  const h = bottom.hold;
  const prices = bottom.prices, dates = bottom.dates;
  const pre = h.applicable ? h.state.pre_ath_idx : -1, last = prices ? prices.length - 1 : -1;
  const athP = pre >= 0 ? prices[pre] : 0;
  const from = useMemo(() => { if (pre < 0) return -1; for (let k = pre + 1; k <= last; k++) if ((prices[k] / athP - 1) * 100 <= -3) return k; return -1; }, [pre, last, prices, athP]);
  const [daily, setDaily] = useState({});
  const [prog, setProg] = useState(null);
  const relSig = bottom.bt ? `${bottom.bt.overall.n}|${bottom.bt.calibration?.m ?? 0}` : "none";
  useEffect(() => {
    if (from < 0) return;
    let alive = true;
    (async () => {
      const acc = {};
      for (let k = from; k <= last; k += 10) {
        if (!alive) return;
        setProg({ done: k - from, total: last - from + 1 });
        await new Promise((r) => setTimeout(r, 0));
        dailyJudgments(prices, bottom.stats, k, Math.min(last, k + 9), { reliability: bottom.bt?.reliability, calibration: bottom.bt?.calibration }).forEach((x) => { acc[x.idx] = x.pHold; });
      }
      if (!alive) return;
      setDaily(acc); setProg(null);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, last, bottom.instKey, relSig]);
  if (!h.applicable || pre < 0) return null;
  const recs = new Map(((bottom.mem || {})[ensDateKey(dates[pre])] || []).map((r) => [r.date, r.pHold]));
  const data = [];
  for (let k = pre; k <= last; k++) {
    data.push({ k, date: fmtYMD(FULL[k].date), dd: Math.round((prices[k] / athP - 1) * 10000) / 100, p: daily[k] ?? null, rec: recs.get(ensDateKey(dates[k])) ?? null });
  }
  const minDd = Math.min(...data.map((x) => x.dd), -5);
  const nRec = data.filter((x) => x.rec != null).length;
  return (
    <div>
      <div style={{ width: "100%", height: 260 }}>
        <ResponsiveContainer>
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
            <XAxis dataKey="date" tick={{ fill: C.textMuted, fontSize: 10 }} minTickGap={40} />
            <YAxis yAxisId="dd" tick={{ fill: C.textMuted, fontSize: 10 }} unit="%" width={44} domain={[Math.floor(minDd), 0]} />
            <YAxis yAxisId="p" orientation="right" tick={{ fill: C.teal, fontSize: 10 }} unit="%" width={40} domain={[0, 100]} />
            <Tooltip contentStyle={{ background: C.panel2, border: `1px solid ${C.border}`, fontSize: 11 }} formatter={(v, name) => (v == null ? ["—", name] : [`${v}%`, name])} />
            <ReferenceLine yAxisId="p" y={50} stroke={C.textDim} strokeDasharray="4 4" />
            <Area yAxisId="dd" type="monotone" dataKey="dd" name="DD（直前ATHから）" stroke={C.rust} fill={`${C.rust}33`} isAnimationActive={false} dot={false} />
            <Line yAxisId="p" type="monotone" dataKey="p" name="底値確定の確率（その日までのデータで判定）" stroke={C.teal} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
            <Line yAxisId="p" type="monotone" dataKey="rec" name="その日に記録した判定" stroke="none" dot={{ r: 3, fill: C.amber, stroke: C.amber }} isAnimationActive={false} />
            <ReferenceDot yAxisId="dd" x={fmtYMD(FULL[h.state.trough_idx].date)} y={Math.round(h.state.mdd * 100) / 100} r={4} fill={C.rust} stroke={C.white} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="text-[10px] leading-relaxed" style={{ color: C.textDim }}>
        赤：直前ATH（{fmtIdxDate(FULL, pre)}）からのDD・赤い点が今の底値（{fmtIdxDate(FULL, h.state.trough_idx)}・{h.state.mdd.toFixed(2)}%）。緑の線：その日までのデータだけで判定し直した「その時点の底値が確定する確率」（今の重み・補正で計算）。
        橙の点：その日にダッシュボードが記録した判定（{nRec}日分。ダッシュボードを開いた日に記録します）。{prog ? `　計算中… ${Math.round((prog.done / Math.max(1, prog.total)) * 100)}%` : ""}
      </div>
    </div>
  );
}
// 判定の精度：過去のDDの答え合わせ（その時点までのデータだけで判定）と、DDごとに記録した毎日の判定の答え合わせ
function BottomAccuracySection({ bottom, FULL }) {
  const bt = bottom.bt;
  const th = "text-left font-normal py-1 px-2", td = "py-1 px-2";
  if (!bt) return <div className="text-[11px]" style={{ color: C.textDim }}>{bottom.btProg ? `過去のDDで判定の精度を検証しています… ${bottom.btProg.done}/${bottom.btProg.total}（初回とデータ更新の日だけ。計算が終わると重みに反映します）` : "検証の準備中です"}</div>;
  const epById = new Map((bottom.stats?.episodes || []).map((e) => [e.pre_ath_idx, e]));
  const memSum = bottom.mem && bottom.prices ? memorySummary(bottom.prices, bottom.dates, bottom.mem) : [];
  const o = bt.overall;
  return (
    <div className="flex flex-col gap-3">
      <div className="text-[11px] leading-relaxed" style={{ color: C.textMuted }}>
        過去{bt.episodes.length}回のDD（-5%以上・回復済み）の途中{o.n}時点で、<b style={{ color: C.text }}>その時点までのデータだけ</b>を使って総合判定し、後から答え合わせしました。
        確率50%以上＝底値確定、50%未満＝底割れと見たときの<b style={{ color: C.teal }}>的中率 {Math.round(o.hitRate * 1000) / 10}%</b>（{o.hits}/{o.n}）。
        外れ方（ブライア・スコア、小さいほど良い）は総合 {o.brier.toFixed(3)}／基準の要素だけ {o.brierBase.toFixed(3)}。
        {bt.calibration ? `過去の判定の偏りは補正済み（${bt.calibration.b > 1.05 ? "控えめに出がちだった確率を強める" : bt.calibration.b < 0.95 ? "強気・弱気に出すぎていた確率を弱める" : "ほぼ偏りなし"}）。` : ""}
      </div>
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
        <div>
          <div className="text-[11px] mb-1" style={{ color: C.textDim }}>判定の確率帯ごとの実際（確率どおりに当たっているか）</div>
          <table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className={th}>判定</th><th className={th}>時点数</th><th className={th}>平均の判定</th><th className={th}>実際に底値確定</th></tr></thead>
            <tbody>{bt.bins.map((b) => (
              <tr key={b.lo} style={{ borderTop: `1px solid ${C.borderSoft}`, color: C.textMuted }}><td className={td}>{Math.round(b.lo * 100)}〜{Math.round(b.hi * 100)}%</td><td className={td}>{b.n}</td><td className={td}>{b.n ? `${Math.round(b.avgP * 100)}%` : "—"}</td><td className={td} style={{ color: b.n ? C.teal : undefined }}>{b.n ? `${Math.round(b.rate * 100)}%` : "—"}</td></tr>
            ))}</tbody></table>
        </div>
        <div>
          <div className="text-[11px] mb-1" style={{ color: C.textDim }}>DDごとの記録（ダッシュボードが出した毎日の判定の答え合わせ）</div>
          {memSum.length === 0 ? <div className="text-[11px]" style={{ color: C.textDim }}>まだ記録はありません。DD中にダッシュボードを開いた日の判定を、DDごとに記録していきます。</div> : (
            <table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className={th}>DD開始（直前ATH）</th><th className={th}>記録</th><th className={th}>平均の判定</th><th className={th}>結果が出た判定</th><th className={th}>的中</th></tr></thead>
              <tbody>{memSum.map((m) => (
                <tr key={m.preAth} style={{ borderTop: `1px solid ${C.borderSoft}`, color: C.textMuted }}>
                  <td className={td}>{m.preAth.replace(/-/g, "/")}</td><td className={td}>{m.n}日（{m.first.date.slice(5).replace("-", "/")}〜{m.last.date.slice(5).replace("-", "/")}）</td>
                  <td className={td}>{Math.round(m.avgP)}%</td><td className={td}>{m.decided ? `${m.decided}件（底値確定${m.held}）` : "まだ（DD継続中）"}</td>
                  <td className={td} style={{ color: m.decided ? C.teal : undefined }}>{m.decided ? `${Math.round((m.hits / m.decided) * 100)}%` : "—"}</td>
                </tr>
              ))}</tbody></table>
          )}
        </div>
      </div>
      <div>
        <div className="text-[11px] mb-1" style={{ color: C.textDim }}>過去のDDごとの答え合わせ（新しい順。各DDの途中{BT_POINTS_PER_EP}時点）</div>
        <div className="overflow-auto" style={{ maxHeight: 260 }}><table className="w-full text-xs mono"><thead style={{ position: "sticky", top: 0, background: C.panel }}><tr style={{ color: C.textDim }}><th className={th}>直前ATH</th><th className={th}>底値日</th><th className={th}>最終MDD</th><th className={th}>平均の判定</th><th className={th}>実際に底値確定</th><th className={th}>的中</th></tr></thead>
          <tbody>{[...bt.episodes].reverse().map((x) => { const e = epById.get(x.ep); return (
            <tr key={x.ep} style={{ borderTop: `1px solid ${C.borderSoft}`, color: C.textMuted }}>
              <td className={td}>{fmtIdxDate(FULL, x.ep)}</td><td className={td}>{e ? fmtIdxDate(FULL, e.trough_idx) : "—"}</td>
              <td className={td} style={{ color: e ? depthColor(e.min_dd) : undefined }}>{e ? `${e.min_dd.toFixed(1)}%` : "—"}</td>
              <td className={td}>{Math.round(x.avgP * 100)}%</td><td className={td}>{Math.round(x.heldRate * 100)}%</td>
              <td className={td} style={{ color: x.n && x.hits / x.n >= 0.6 ? C.teal : x.n && x.hits / x.n < 0.4 ? C.rust : undefined }}>{x.hits}/{x.n}</td>
            </tr>
          ); })}</tbody></table></div>
      </div>
    </div>
  );
}

function BottomScorePanelBody({ bottom, FULL, instrumentLabel = "VOO", onOpen, large = false, qqqGapStats = null, currentQqqDD = null }) {
  const h = bottom.hold;
  const qqqGapInfo = deriveQqqGapInfo(h, instrumentLabel, qqqGapStats, currentQqqDD);
  return (
    <div className="h-full flex flex-col p-2.5 gap-1.5 cursor-pointer" onClick={onOpen} title="クリックで詳細（条件別の確率・過去事例・統計テーブル）">
      {h.applicable ? (
        <div className="flex flex-col items-center justify-center gap-2 flex-1 min-h-0">
          <div className="flex flex-col items-center gap-0.5">
            <HoldProbGauge p={bottom.ens?.pHold ?? h.tier.pHold ?? 0} size={large ? 190 : 150} />
            {bottom.ens ? <EnsembleSplitLine ens={bottom.ens} large={large} /> : <HoldSplitLine tier={h.tier} large={large} />}
          </div>
          <div className="text-[10px] text-center leading-snug" style={{ color: C.textDim }}>{bottom.ens ? <>{bottom.ens.rows.length}個の要素を総合（重み最大：{bottom.ens.rows.find((r) => r.key === bottom.ens.topKey)?.factor ?? "—"}）{bottom.btProg ? `・過去の精度を検証中 ${bottom.btProg.done}/${bottom.btProg.total}` : bottom.bt ? `・過去の的中率 ${Math.round(bottom.bt.overall.hitRate * 100)}%` : ""}</> : <>条件：{h.tier.label}（n={h.tier.n}）<LowSampleBadge n={h.tier.n} /></>}</div>
          {h.rsiAtTrough != null && <div className="text-[10px] text-center leading-snug" style={{ color: C.textDim }}>RSI(14)：最新 <span style={{ color: rsiColor(h.rsiNow) }}>{h.rsiNow ?? "—"}</span>・底値の日 <span style={{ color: rsiColor(h.rsiAtTrough) }}>{h.rsiAtTrough}</span>・30割れ {h.rsiBreaks > 0 ? `${h.rsiBreaks}回目` : "なし"}</div>}
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-[11px] text-center px-3" style={{ color: C.textDim }}>{h.reason}</div>
      )}
      {qqqGapInfo && (
        <div className="text-[10px] text-center leading-snug" style={{ color: qqqGapInfo.kind === "live" ? (qqqGapInfo.alert ? C.rust : C.textDim) : C.amber }}>
          {qqqGapInfo.kind === "live"
            ? <>QQQとのDDギャップ {qqqGapInfo.currentGap}pt（同程度の深さの過去平均 {qqqGapInfo.bucket.avgGapAtTrough}pt）{qqqGapInfo.alert ? " ⚠ 乖離大" : ""}</>
            : <>QQQは自身のATHから{qqqGapInfo.currentQqqDD.toFixed(1)}%（SP500解消時点でQQQ未回復だった過去ケース {qqqGapInfo.pctStillDownAtResolve}%）</>}
        </div>
      )}
      <div className="text-[9px] leading-tight" style={{ color: C.textDim }}>{instrumentLabel}（換算込み）{bottom.stats.n.toLocaleString()}営業日の実績から都度算出。投資助言ではありません。</div>
    </div>
  );
}
// 節目回復統計：下落局面でDDの節目（5%刻み）を何段階回復したか（例：-25%→3段階回復で-10%）をVOO/QQQ全履歴
// から集計したもの（lib/bottomScore.ts computeRecoveryMatrix）。折れ線グラフ＋別表の両方で提示する
// （ユーザー指定）。底値確定確率の判定（computeMddHoldProbability）にも判定tierとして組み込まれている。
const RECOVERY_LEVELS = PROGRESSION_LEVELS.slice(1); // -10%〜-45%（-5%には回復元となる更に浅い節目が無いため除外）
const RECOVERY_MAX_STEPS = RECOVERY_LEVELS.length; // -45%は最大8段階（-10%は最大1段階）
function recoveryLevelColor(level) {
  const idx = RECOVERY_LEVELS.indexOf(level), t = idx / (RECOVERY_LEVELS.length - 1);
  return t <= 0.5 ? lerpColor(C.teal, C.amber, t / 0.5) : lerpColor(C.amber, C.rust, (t - 0.5) / 0.5);
}
// グラフの点（節目×回復段階数）をクリックすると、その節目・段階の発生回数・底値回数・確率を下に表示する。
function RecoveryMatrixChart({ matrix }) {
  const [selected, setSelected] = useState(null); // { fromLevel, steps }
  const data = useMemo(() => {
    const rows = [];
    for (let s = 1; s <= RECOVERY_MAX_STEPS; s++) {
      const row = { steps: s };
      for (const lvl of RECOVERY_LEVELS) {
        const cell = matrix.find((c) => c.fromLevel === lvl && c.steps === s);
        if (cell) row[`level_${lvl}`] = cell.p;
      }
      rows.push(row);
    }
    return rows;
  }, [matrix]);
  const selectedCell = selected ? matrix.find((c) => c.fromLevel === selected.fromLevel && c.steps === selected.steps) : null;
  const makeDot = (lvl) => (props) => {
    const { cx, cy, payload } = props;
    if (payload[`level_${lvl}`] == null) return null;
    const isSel = selected && selected.fromLevel === lvl && selected.steps === payload.steps;
    return (
      <circle key={`${lvl}-${payload.steps}`} cx={cx} cy={cy} r={isSel ? 6 : 4} fill={recoveryLevelColor(lvl)}
        stroke={isSel ? C.white : "none"} strokeWidth={isSel ? 2 : 0} style={{ cursor: "pointer" }}
        onClick={() => setSelected({ fromLevel: lvl, steps: payload.steps })} />
    );
  };
  return (
    <div className="flex flex-col gap-2">
      <div style={{ width: "100%", height: 260 }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
            <XAxis dataKey="steps" tick={{ fill: C.textMuted, fontSize: 11 }} label={{ value: "回復段階数", position: "insideBottom", offset: -4, fill: C.textDim, fontSize: 11 }} />
            <YAxis tick={{ fill: C.textMuted, fontSize: 11 }} unit="%" width={44} />
            <Tooltip contentStyle={{ background: C.panel2, border: `1px solid ${C.border}` }} labelFormatter={(v) => `${v}段階回復`} formatter={(v, name) => [`${v}%`, `節目${name}%`]} />
            {RECOVERY_LEVELS.map((lvl) => (
              <Line key={lvl} type="monotone" dataKey={`level_${lvl}`} name={`${lvl}`} stroke={recoveryLevelColor(lvl)} strokeWidth={1.5} dot={makeDot(lvl)} activeDot={false} connectNulls={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="text-[11px] mono text-center" style={{ color: C.textMuted }}>
        {selectedCell ? (
          <span>
            節目 <span style={{ color: recoveryLevelColor(selectedCell.fromLevel), fontWeight: 700 }}>{selectedCell.fromLevel}%</span>→{selectedCell.steps}段階（{selectedCell.toLevel}%）：
            発生回数 <b>{selectedCell.occurrences}</b>件／底値回数 <b style={{ color: C.teal }}>{selectedCell.bottomHeld}</b>件／確率 <b>{selectedCell.p ?? "—"}%</b>
            <LowSampleBadge n={selectedCell.occurrences} />
          </span>
        ) : (<span style={{ color: C.textDim }}>グラフの点をクリックすると、その節目・段階の発生回数・底値回数・確率が表示されます</span>)}
      </div>
    </div>
  );
}
function RecoveryMatrixTable({ matrix }) {
  const th = "text-left font-normal py-1 px-2", td = "py-1 px-2";
  return (
    <div className="overflow-x-auto"><table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}>
      <th className={th}>節目</th>
      {Array.from({ length: RECOVERY_MAX_STEPS }, (_, i) => i + 1).map((s) => <th key={s} className={th}>{s}段階</th>)}
    </tr></thead>
      <tbody>{RECOVERY_LEVELS.map((lvl) => (
        <tr key={lvl} style={{ borderTop: `1px solid ${C.borderSoft}` }}>
          <td className={td} style={{ color: recoveryLevelColor(lvl) }}>{lvl}%</td>
          {Array.from({ length: RECOVERY_MAX_STEPS }, (_, i) => i + 1).map((s) => {
            const cell = matrix.find((c) => c.fromLevel === lvl && c.steps === s);
            if (!cell) return <td key={s} className={td} style={{ color: C.textDim }}>—</td>;
            return (<td key={s} className={td} style={{ color: cell.lowSample ? C.textDim : C.text }}>{cell.p === null ? "—" : `${cell.p}%`}<span className="text-[9px] ml-0.5" style={{ color: C.textDim }}>{cell.occurrences}</span></td>);
          })}
        </tr>
      ))}</tbody></table></div>
  );
}
// 底値判定の内訳：いま判定に使っている全ての要素ごとに、今回の値・過去の同じ条件での結果（底値確定→ATH／底割れ）・総合判定での重み・
// 過去の的中度（基準の要素と比べてどれだけ当たったか）を並べる。判定に使わない参考の要素（下落の速さ・RSI70未到達）も末尾に出す。
// compact：ダッシュボードの小さな枠用（要素・確定率・重みだけ）
function BottomFactorTable({ h, ens, compact = false, onOpen }) {
  const rows = ensembleFactorRows(h, ens);
  if (!rows.length) return <div className="text-[11px] py-3 text-center" style={{ color: C.textDim }}>{h?.reason || "判定対象外です"}</div>;
  const used = rows.filter((r) => !r.info);
  const maxW = Math.max(...used.map((r) => r.weight), 0.0001);
  const pct = (v) => (v == null ? "—" : `${v}%`);
  const bar = (r) => (
    <div className="flex items-center gap-1 min-w-0">
      <div className="flex-1 h-1.5 rounded overflow-hidden flex" style={{ background: C.panel2, minWidth: 40 }}>
        {r.pHold != null && <div style={{ width: `${r.pHold}%`, background: r.info ? C.textDim : C.teal }} />}
        {r.pBreak != null && <div style={{ width: `${r.pBreak}%`, background: r.info ? C.borderSoft : C.rust }} />}
      </div>
    </div>
  );
  const wBar = (r) => (r.info ? null : (
    <div className="flex items-center gap-1">
      <div className="h-1.5 rounded" style={{ width: 46, background: C.panel2 }}><div className="h-1.5 rounded" style={{ width: `${(r.weight / maxW) * 100}%`, background: C.violet ?? C.teal }} /></div>
      <span className="mono text-[10px]" style={{ color: C.textMuted }}>{Math.round(r.weight * 100)}%</span>
      <span className="text-[10px]" style={{ color: r.lift > 0.05 ? C.teal : r.lift < -0.05 ? C.rust : C.textDim }} title="基準の確率より上げる（↑）／下げる（↓）">{r.lift > 0.05 ? "↑" : r.lift < -0.05 ? "↓" : "→"}</span>
    </div>
  ));
  const top = used.reduce((a, r) => (!a || r.weight > a.weight ? r : a), null);
  if (compact) return (
    <div className="h-full flex flex-col gap-1 p-2 cursor-pointer" onClick={onOpen} title="クリックで詳細（要素ごとの過去の結果・重み・的中度・今回のDDの毎日の判定）">
      <div className="text-[10px]" style={{ color: C.textDim }}><b style={{ color: C.text }}>{used.length}個</b>の要素を総合：<span style={{ color: C.teal, fontWeight: 700 }}>底値確定 {ens.pHold}%</span>（重み最大：{top?.factor}）</div>
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col gap-1">
        {rows.map((r) => (
          <div key={r.key} className="rounded px-1.5 py-1" style={{ background: C.panel2, opacity: r.info ? 0.7 : 1 }}>
            <div className="flex items-center justify-between gap-1 text-[10px]">
              <span className="truncate" style={{ color: C.text }}>{r.factor}{r.info ? "（参考）" : ""}</span>
              <span className="mono shrink-0" style={{ color: r.info ? C.textDim : C.teal }}>{r.key === "pace" ? `下落 ${pct(r.pBreak)}` : `確定 ${pct(r.pHold)}`}<span style={{ color: C.textDim }}>（{r.n}）</span>{!r.info && <span style={{ color: C.textMuted }}>・重み{Math.round(r.weight * 100)}%</span>}</span>
            </div>
            <div className="text-[9px] truncate" style={{ color: C.textMuted }}>今回：{r.now}</div>
            {bar(r)}
          </div>
        ))}
      </div>
    </div>
  );
  const th = "text-left font-normal py-1 px-2", td = "py-1 px-2";
  return (
    <div>
      <div className="text-[11px] mb-2 leading-relaxed" style={{ color: C.textMuted }}>
        いま<b style={{ color: C.text }}>{used.length}個</b>の要素を<b style={{ color: C.text }}>総合して</b>判定しています（総合：<span style={{ color: C.teal, fontWeight: 700 }}>底値確定 {ens.pHold}%</span>）。
        各要素の確率は、サンプルが少ないほど基準（深さ（前後の区分も含む）・戻し＝{Math.round(ens.p0 * 100)}%）に寄せてから、サンプル数と過去の的中度で重み付けして平均し、{ens.calibrated ? "過去の判定の偏りを補正しています。" : "過去の判定の検証が終わると、的中度での重み付けと偏りの補正も加わります。"}
        過去の的中度＝過去のDDの途中で、その時点までのデータだけで判定したとき、基準の要素より当たった（＋）／外れた（−）度合い。
      </div>
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr style={{ color: C.textDim }}>
        <th className={th}>判定要素</th><th className={th}>今回</th><th className={th}>過去の同じ条件</th><th className={th}>n</th><th className={th}>底値確定→ATH</th><th className={th}>底割れ</th><th className={th}>重み</th><th className={th}>過去の的中度</th><th className={th} style={{ width: 110 }} />
      </tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.key} style={{ borderTop: `1px solid ${C.borderSoft}`, color: C.textMuted, background: r === top ? `${C.teal}10` : undefined, opacity: r.info ? 0.75 : 1 }}>
            <td className={td} style={{ whiteSpace: "nowrap", color: r.info ? undefined : C.text }}>{r.factor}{r.info ? "（参考）" : ""}</td>
            <td className={td} style={{ color: C.text }}>{r.now}</td>
            <td className={td} style={{ fontSize: 10 }}>{r.label}</td>
            <td className={`${td} mono`}>{r.n}<LowSampleBadge n={r.n} /></td>
            <td className={`${td} mono`} style={{ color: r.info ? undefined : C.teal }}>{r.key === "pace" ? "—" : `${pct(r.pHold)}${r.held != null ? `（${r.held}）` : ""}`}</td>
            <td className={`${td} mono`} style={{ color: r.info ? undefined : C.rust }}>{r.key === "pace" ? `下落 ${pct(r.pBreak)}` : `${pct(r.pBreak)}${r.broke != null ? `（${r.broke}）` : ""}`}</td>
            <td className={td}>{wBar(r)}</td>
            <td className={`${td} mono`} style={{ color: r.skill == null ? C.textDim : r.skill >= 0 ? C.teal : C.rust }}>{r.info ? "" : skillText(r.skill)}</td>
            <td className={td}>{bar(r)}</td>
          </tr>
        ))}</tbody></table></div>
    </div>
  );
}
// 「採用条件に当てはまった過去事例」テーブルの列ごとの並べ替えキー（底値判定サンプル1件＝HoldSample）。
// BottomScoreModalContentはVOO・QQQ両方で同じコンポーネントを使うため、ここに実装するだけで両方に反映される。
const BOTTOM_CASE_SORT_COLS = {
  preAth: { label: "直前ATH", get: (s) => s.pre_ath_idx },
  troughDate: { label: "底値日", get: (s) => s.trough_idx },
  mdd: { label: "その時点のMDD", get: (s) => s.mdd },
  recovery: { label: "その時点の戻し率", get: (s) => s.recovery ?? -1 },
  result: { label: "結果", get: (s) => (s.held ? 1 : 0) },
  days: { label: "日数", get: (s) => (s.held ? s.days_to_ath : s.days_to_break) },
  finalMdd: { label: "局面の最終MDD", get: (s) => s.final_mdd },
  rsi: { label: "底値の日のRSI", get: (s, h) => h?.rsi?.[s.trough_idx] ?? -1 },
  rsiBreaks: { label: "RSI30割れ", get: (s, h) => sampleRsiBreaks(s, h) },
};
// 過去事例の、DD開始（直前ATHの翌日）からその時点までにRSIが30を割った回数
const sampleRsiBreaks = (s, h) => (h?.rsiBreakCum ? countRsiBreaks(h.rsiBreakCum, s.pre_ath_idx + 1, s.sample_idx) : -1);
// RSI(14)の値の色（30以下＝売られすぎ：teal、70以上＝買われすぎ：rust）
const rsiColor = (v) => (v == null ? C.textDim : v <= 30 ? C.teal : v >= 70 ? C.rust : C.text);
function BottomScoreModalContent({ bottom, FULL, instrumentLabel = "VOO", qqqGapStats = null, currentQqqDD = null }) {
  const { stats, hold: h } = bottom;
  const th = "text-left font-normal py-1 px-2", td = "py-1 px-2";
  const pctCell = (p) => (p === null ? "—" : `${p}%`);
  const sectionTitle = (t, sub) => (<div className="text-xs mb-2" style={{ color: C.textDim }}>{t}{sub && <span className="ml-1">{sub}</span>}</div>);
  // 既定は底値日の新しい順（従来の [...samples].reverse() と同じ並び）。ヘッダークリックで列・昇降順を切り替える。
  const [caseSort, setCaseSort] = useState({ key: "troughDate", dir: "desc" });
  const toggleCaseSort = (key) => setCaseSort((prev) => (prev.key === key ? { key, dir: prev.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  // 過去事例を見る要素（既定＝総合判定で重みが最も大きい要素）
  const ens = bottom.ens;
  const [caseKey, setCaseKey] = useState(null);
  const caseRow = ens ? (ens.rows.find((r) => r.key === caseKey) ?? ens.rows.find((r) => r.key === ens.topKey) ?? null) : null;
  const caseTier = caseRow ? { label: caseRow.label, n: caseRow.n, held: caseRow.held, broke: caseRow.broke, samples: caseRow.samples } : (h.applicable ? h.tier : null);
  const sortedCases = useMemo(() => {
    if (!h.applicable || !caseTier) return [];
    const getter = BOTTOM_CASE_SORT_COLS[caseSort.key].get;
    const sign = caseSort.dir === "asc" ? 1 : -1;
    return [...caseTier.samples].sort((a, b) => sign * (getter(a, h) - getter(b, h)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [h, caseSort, caseTier?.samples]);
  const med = (xs) => { const v = [...xs].sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
  const caseSortTh = (key) => {
    const col = BOTTOM_CASE_SORT_COLS[key];
    const active = caseSort.key === key;
    return (
      <th key={key} className={`${th} cursor-pointer select-none`} onClick={() => toggleCaseSort(key)} title="クリックで並べ替え" style={{ color: active ? C.text : C.textDim }}>
        {col.label}{active ? (caseSort.dir === "desc" ? " ▼" : " ▲") : ""}
      </th>
    );
  };
  return (
    <div className="flex flex-col gap-7">
      {h.applicable ? (
        <>
          <div className="grid gap-6" style={{ gridTemplateColumns: "minmax(0,300px) minmax(0,1fr)" }}>
            <div className="flex flex-col items-center gap-1"><HoldProbGauge p={ens?.pHold ?? h.tier.pHold ?? 0} size={220} />{ens ? <EnsembleSplitLine ens={ens} /> : <HoldSplitLine tier={h.tier} />}<span className="text-[10px] text-center" style={{ color: C.textDim }}>この底値を割らずにATHを更新する確率（全ての要素を総合）</span></div>
            <div className="flex flex-col gap-3 min-w-0">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                {[
                  ["直前ATH", fmtIdxDate(FULL, h.state.pre_ath_idx)],
                  ["最新DD", `${h.state.latest_dd.toFixed(2)}%`],
                  ["底値からの反発", `+${h.state.bounce_from_low_pct.toFixed(2)}%`],
                  ["下落幅の戻し率", `${(h.state.recovery_ratio * 100).toFixed(1)}%`],
                  ["底値からの経過", `${h.state.days_since_trough}営業日（ATHから${h.state.days_since_ath}営業日）`],
                  ["RSI(14)", `最新 ${h.rsiNow ?? "—"}・底値の日 ${h.rsiAtTrough ?? "—"}${h.rsiBand ? `（${h.rsiBand.label}）` : ""}`],
                  ["RSI30割れ", h.rsiBreaks > 0 ? `DD開始後${h.rsiBreaks}回目${h.rsiNow != null && h.rsiNow < 30 ? "（いま30割れ中）" : "（いまは30以上）"}` : "DD開始後まだ30を割っていない"],
                  h.nextLevelProgression && ["下落速度", `開始から${h.nextLevelProgression.daysElapsed}営業日で${h.nextLevelProgression.from}%到達（過去の中央値${h.nextLevelProgression.cutMedian ?? "—"}日・${PACE_TIER_LABEL[h.nextLevelProgression.paceTier]}）`],
                  h.recoveryPaceInfo && ["回復速度", `底値から${h.recoveryPaceInfo.daysElapsed}営業日で節目${h.recoveryPaceInfo.fromLevel}%から回復中（過去の中央値${h.recoveryPaceInfo.cutMedian ?? "—"}日・${PACE_TIER_LABEL[h.recoveryPaceInfo.paceTier]}）`],
                ].filter(Boolean).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2" style={{ borderBottom: `1px solid ${C.borderSoft}` }}><span style={{ color: C.textMuted }}>{k}</span><span className="mono">{v}</span></div>
                ))}
              </div>
              <div className="text-[11px] leading-relaxed" style={{ color: C.textMuted }}>
                {ens ? <>{ens.rows.length}個の要素を総合した判定です。重みが最も大きい要素「{caseRow?.factor}」の条件（{caseRow?.label}）では、</> : <>採用条件「{h.tier.label}」では、</>}
                過去{caseTier.n}件のうち{caseTier.held}件がその底値を割らずにATHを更新しました（ATH更新まで中央値{med(caseTier.samples.filter((x) => x.held).map((x) => x.days_to_ath)) ?? "—"}営業日）。
                {caseTier.broke > 0 ? `${caseTier.broke}件は底値を割りました（割るまで中央値${med(caseTier.samples.filter((x) => !x.held).map((x) => x.days_to_break))}営業日）。` : "底値を割ったケースはありません。"}
              </div>
              {h.nextLevelProgression && (
                <div className="text-[11px] leading-relaxed" style={{ color: C.textMuted }}>
                  下落速度（開始から{h.nextLevelProgression.daysElapsed}営業日で{h.nextLevelProgression.from}%到達、過去の中央値{h.nextLevelProgression.cutMedian ?? "—"}日のため「{PACE_TIER_LABEL[h.nextLevelProgression.paceTier]}」）で見ると、次の節目（{h.nextLevelProgression.to}%）への到達確率は過去{h.nextLevelProgression.n}件中{pctCell(h.nextLevelProgression.p)}でした<LowSampleBadge n={h.nextLevelProgression.n} />。
                </div>
              )}
            </div>
          </div>

          <div>
            {sectionTitle("判定の内訳：要素ごとの過去の結果・重み・的中度と今回", "（全ての要素を総合して判定）")}
            <BottomFactorTable h={h} ens={ens} />
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className="text-xs" style={{ color: C.textDim }}>採用条件に当てはまった過去事例</span>
              {ens && (
                <select value={caseRow?.key ?? ""} onChange={(e) => setCaseKey(e.target.value)} className="text-[11px] px-1 py-0.5 rounded" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.borderSoft}` }} title="過去事例を見る要素">
                  {ens.rows.map((r) => <option key={r.key} value={r.key}>{r.factor}（{r.n}件・重み{Math.round(r.weight * 100)}%{r.key === ens.topKey ? "・最大" : ""}）</option>)}
                </select>
              )}
              <span className="text-xs" style={{ color: C.textDim }}>（見出しクリックで並べ替え・{caseTier.n}件）</span>
            </div>
            <div className="overflow-auto" style={{ maxHeight: 320 }}><table className="w-full text-xs mono"><thead style={{ position: "sticky", top: 0, zIndex: 1, background: C.panel }}><tr style={{ color: C.textDim }}>
              {caseSortTh("preAth")}{caseSortTh("troughDate")}{caseSortTh("mdd")}{caseSortTh("recovery")}{caseSortTh("rsi")}{caseSortTh("rsiBreaks")}{caseSortTh("result")}{caseSortTh("days")}{caseSortTh("finalMdd")}
            </tr>
              {/* 今回の状況（過去事例と同じ並び。スクロールしても見出しの下に残る） */}
              <tr style={{ background: `${C.amber}1f`, borderTop: `1px solid ${C.amber}`, borderBottom: `1px solid ${C.amber}` }} title="今回の状況（過去事例と同じ並び）">
                <td className={td} style={{ color: C.amber, fontWeight: 700 }}>今回 {fmtIdxDate(FULL, h.state.pre_ath_idx)}</td>
                <td className={td}>{fmtIdxDate(FULL, h.state.trough_idx)}</td>
                <td className={td}>{h.state.mdd.toFixed(2)}%</td>
                <td className={td}>{(Math.max(0, Math.min(1, h.state.recovery_ratio)) * 100).toFixed(0)}%</td>
                <td className={td} style={{ color: rsiColor(h.rsiAtTrough) }}>{h.rsiAtTrough ?? "—"}</td>
                <td className={td}>{h.rsiBreaks > 0 ? `${h.rsiBreaks}回目` : "なし"}</td>
                <td className={td} style={{ color: C.amber }}>判定中（総合 底値確定{ens?.pHold ?? h.tier.pHold ?? "—"}%）</td>
                <td className={td}>底値から{h.state.days_since_trough}日</td>
                <td className={td} style={{ color: depthColor(h.state.latest_dd) }}>最新DD {h.state.latest_dd.toFixed(1)}%</td>
              </tr>
            </thead>
              <tbody>{sortedCases.map((s) => (
                <tr key={`${s.trough_idx}-${s.sample_idx}`} style={{ borderTop: `1px solid ${C.borderSoft}` }}>
                  <td className={td}>{fmtIdxDate(FULL, s.pre_ath_idx)}</td><td className={td}>{fmtIdxDate(FULL, s.trough_idx)}</td><td className={td}>{s.mdd.toFixed(2)}%</td>
                  <td className={td}>{s.recovery != null ? `${(s.recovery * 100).toFixed(0)}%` : "—"}</td>
                  <td className={td} style={{ color: rsiColor(h.rsi?.[s.trough_idx]) }}>{h.rsi?.[s.trough_idx] ?? "—"}</td>
                  <td className={td}>{(() => { const n = sampleRsiBreaks(s, h); return n < 0 ? "—" : n === 0 ? "なし" : `${n}回目`; })()}</td>
                  <td className={td} style={{ color: s.held ? C.teal : C.rust }}>{s.held ? "底値確定→ATH更新" : "底割れ"}</td>
                  <td className={td}>{s.held ? `${s.days_to_ath}日でATH` : `${s.days_to_break}日で割れ`}</td>
                  <td className={td} style={{ color: depthColor(s.final_mdd) }}>{s.final_mdd.toFixed(1)}%</td>
                </tr>
              ))}</tbody></table></div>
          </div>

          <div>
            {sectionTitle("今回のDDの毎日の底値判定", "（DD-3%に届いた日から今日まで）")}
            <BottomDailyChart bottom={bottom} FULL={FULL} />
          </div>
        </>
      ) : (<div className="text-xs py-6 text-center" style={{ color: C.textDim }}>{h.reason}</div>)}

      {bottom.prices && (
        <div>
          {sectionTitle("判定の精度：後からの答え合わせ", "（過去のDDでの検証と、DDごとに記録した毎日の判定。結果は以降の重み・補正に反映）")}
          <BottomAccuracySection bottom={bottom} FULL={FULL} />
        </div>
      )}

      <div>
        {sectionTitle("参考：深度バケット別 基礎統計", "（解消済みエピソードのみ）")}
        <div className="overflow-x-auto"><table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className={th}>最大DD</th><th className={th}>n</th><th className={th}>平均下落日数</th><th className={th}>平均だまし上げ</th><th className={th}>クリーン回復率</th></tr></thead>
          <tbody>{stats.depthStats.map((b) => (
            <tr key={b.key} style={{ borderTop: `1px solid ${C.borderSoft}`, color: C.textMuted }}>
              <td className={td}>{b.label}</td><td className={td}>{b.n}<LowSampleBadge n={b.n} /></td><td className={td}>{b.avgDurationDays ?? "—"}日</td><td className={td}>{b.avgFakeRallyCount ?? "—"}回</td><td className={td}>{pctCell(b.cleanRecoveryRate)}（{b.cleanCount}/{b.n}）</td>
            </tr>
          ))}</tbody></table></div>
      </div>

      {qqqGapStats && instrumentLabel === "VOO" && (() => {
        const info = deriveQqqGapInfo(h, instrumentLabel, qqqGapStats, currentQqqDD);
        return (
          <div>
            {sectionTitle("参考：QQQとのDDギャップ", "（SP500の各局面で、QQQ自身のATH基準DDがどれだけ乖離したか）")}
            {info && (
              <div className="text-xs mb-2" style={{ color: info.kind === "live" ? (info.alert ? C.rust : C.textMuted) : C.amber }}>
                {info.kind === "live"
                  ? <>現在のギャップ：{info.currentGap}pt（同程度の深さ「{info.bucket.label}」の過去平均：{info.bucket.avgGapAtTrough}pt、n={info.bucket.n}）{info.alert ? "　⚠ 過去平均より乖離が大きくなっています" : ""}</>
                  : <>現在QQQは自身のATHから{info.currentQqqDD.toFixed(1)}%の状態です。過去、SP500が新高値を回復した時点でQQQも-3%以上未回復だったケースは{info.pctStillDownAtResolve}%あります。</>}
              </div>
            )}
            <div className="overflow-x-auto"><table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className={th}>最大DD</th><th className={th}>n</th><th className={th}>底値時点GAP平均</th><th className={th}>SP500解消時QQQ未回復率</th></tr></thead>
              <tbody>{qqqGapStats.byBucket.map((b) => (
                <tr key={b.key} style={{ borderTop: `1px solid ${C.borderSoft}`, color: C.textMuted }}>
                  <td className={td}>{b.label}</td><td className={td}>{b.n}<LowSampleBadge n={b.n} /></td><td className={td}>{b.avgGapAtTrough}pt</td><td className={td}>{b.pctStillDownAtResolve !== null ? `${b.pctStillDownAtResolve}%` : "—"}</td>
                </tr>
              ))}</tbody></table></div>
          </div>
        );
      })()}

      <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <div>
          {sectionTitle("参考：節目間 進行確率", "（同一下落局面内）")}
          <table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className={th}>節目</th><th className={th}>進行確率</th><th className={th}>到達/n</th></tr></thead>
            <tbody>{stats.levelProgression.map((r) => (
              <tr key={r.from} style={{ borderTop: `1px solid ${C.borderSoft}` }}><td className={td}>{r.from}%→{r.to}%</td><td className={td}>{pctCell(r.p)}</td><td className={td}>{r.progressed}/{r.reached}<LowSampleBadge n={r.reached} /></td></tr>
            ))}</tbody></table>
        </div>
        <div>
          {sectionTitle("参考：節目間 所要日数", "（初到達日の差・営業日）")}
          <table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className={th}>区間</th><th className={th}>中央値</th><th className={th}>平均</th><th className={th}>25-75%</th><th className={th}>n</th></tr></thead>
            <tbody>{stats.transitionDays.map((t) => (
              <tr key={`${t.from}${t.to}`} style={{ borderTop: `1px solid ${C.borderSoft}` }}><td className={td}>{t.from}%→{t.to}%</td><td className={td}>{t.median ?? "—"}</td><td className={td}>{t.mean ?? "—"}</td><td className={td}>{t.p25 ?? "—"}〜{t.p75 ?? "—"}</td><td className={td}>{t.n}<LowSampleBadge n={t.n} /></td></tr>
            ))}</tbody></table>
        </div>
        <div>
          {sectionTitle("参考：下落速度別 進行確率", "（節目到達までの速さ別。p25以下＝速い、p75以上＝遅い）")}
          <table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className={th}>節目</th><th className={th}>速度</th><th className={th}>進行確率</th><th className={th}>到達/n</th></tr></thead>
            <tbody>{stats.descentPaceProgression.map((r) => {
              const isCurrent = h.nextLevelProgression && r.from === h.nextLevelProgression.from && r.to === h.nextLevelProgression.to && r.paceTier === h.nextLevelProgression.paceTier;
              return (
                <tr key={`${r.from}${r.to}${r.paceTier}`} style={{ borderTop: `1px solid ${C.borderSoft}`, color: isCurrent ? C.text : C.textMuted }}>
                  <td className={td}>{isCurrent ? "▶ " : ""}{r.from}%→{r.to}%</td><td className={td}>{PACE_TIER_LABEL[r.paceTier]}</td>
                  <td className={td} style={{ color: isCurrent ? C.teal : undefined }}>{pctCell(r.p)}</td><td className={td}>{r.progressed}/{r.reached}<LowSampleBadge n={r.reached} /></td>
                </tr>
              );
            })}</tbody></table>
        </div>
      </div>

      <div>
        {sectionTitle("参考：反発確認テーブル", "（DD到達価格を基準に、基準割れ前に各上昇幅へ到達した確率。セル内はn）")}
        <div className="overflow-x-auto"><table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className={th}>アンカー</th>{stats.reboundTable[0]?.rungs.map((r) => <th key={r.up} className={th}>+{r.up}%</th>)}</tr></thead>
          <tbody>{stats.reboundTable.map((row) => (
            <tr key={row.anchor} style={{ borderTop: `1px solid ${C.borderSoft}` }}>
              <td className={td}>{row.anchor}%<span className="text-[10px] ml-1" style={{ color: C.textDim }}>(n={row.nAnchor})</span><LowSampleBadge n={row.nAnchor} /></td>
              {row.rungs.map((r) => <td key={r.up} className={td} style={{ color: r.lowSample ? C.textDim : C.text }}>{pctCell(r.p)}<span className="text-[9px] ml-0.5" style={{ color: C.textDim }}>{r.n}</span></td>)}
            </tr>
          ))}</tbody></table></div>
      </div>

      <div>
        {sectionTitle("参考：節目回復統計", "（DDの節目を5%刻みで何段階回復したか。底値確定確率の判定にも使用）")}
        <RecoveryMatrixChart matrix={stats.recoveryMatrix} />
        <div className="mt-3"><RecoveryMatrixTable matrix={stats.recoveryMatrix} /></div>
        {h.recoveryPaceInfo && (() => {
          const cells = stats.recoveryMatrixByPace.filter((c) => c.fromLevel === h.recoveryPaceInfo.fromLevel && c.steps === h.recoveryPaceInfo.steps);
          if (!cells.length) return null;
          return (
            <div className="mt-3">
              <div className="text-[11px] mb-1" style={{ color: C.textDim }}>現在の節目（{h.recoveryPaceInfo.fromLevel}%・{h.recoveryPaceInfo.steps}段階回復）を、そこへの到達の速さでさらに分けると（条件付き確率。上表のpは発生全件を分母にした値のため数値の意味が異なります）：</div>
              <table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}><th className={th}>速度</th><th className={th}>到達件数</th><th className={th}>底値確定</th><th className={th}>確率</th></tr></thead>
                <tbody>{cells.map((c) => (
                  <tr key={c.paceTier} style={{ borderTop: `1px solid ${C.borderSoft}`, color: c.paceTier === h.recoveryPaceInfo.paceTier ? C.text : C.textMuted }}>
                    <td className={td}>{c.paceTier === h.recoveryPaceInfo.paceTier ? "▶ " : ""}{PACE_TIER_LABEL[c.paceTier]}</td><td className={td}>{c.occurrences}<LowSampleBadge n={c.occurrences} /></td><td className={td}>{c.bottomHeld}</td>
                    <td className={td} style={{ color: c.paceTier === h.recoveryPaceInfo.paceTier ? C.teal : undefined }}>{pctCell(c.p)}</td>
                  </tr>
                ))}</tbody></table>
            </div>
          );
        })()}
      </div>

      <div className="text-[11px] leading-relaxed" style={{ color: C.textDim }}>
        底値＝DD-3%を越えた下落局面の、その時点までのMDD。過去の解消済み局面を日次でたどり、「MDDが同じ深度帯」「底値から同じ割合以上戻している」「底値から同じ日数以上経過」した時点を底値ごとに1件として集計し、その底値を終値で割る前にATHを更新したかで判定しています。統計はすべて、{instrumentLabel}（上場前は{instrumentLabel === "QQQ" ? "NDX指数をQQQ" : "SP500指数をVOO"}換算）の日次終値（{stats.n.toLocaleString()}営業日）から毎回再計算しており、日次終値を追加すると自動的に反映されます。n&lt;{LOW_SAMPLE_N}は参考値です。過去の統計は将来を保証しません。
      </div>
    </div>
  );
}
/* ---------------- 年騰落率予測（直近10年平均・前年類似年の翌年平均・大統領サイクル平均・大統領サイクル別季節性（月次）・当年月末時点類似年・類似年の残り期間実績平均） ---------------- */
// 7つの実績統計（lib/yearForecast.ts）から年末までの騰落率を予想する。各指標の重みは、過去の確定年でその指標が
// 方向（上昇/下落）をどれだけ当てていたか（符号一致率）に基づく加重平均であり、単純平均ではない。投資助言ではない。
// このほか、QQQ・SP500の年間騰落率の相関係数・ベータ等（lib/yearForecast.tsのcomputeQqqSpxCorrelation）を
// 参考統計として表示する（こちらは7指標の加重平均予測には組み込まれない）。
const FORECAST_FACTOR_COLOR = { recent10: C.teal, similarPrior: C.amber, cycle: C.violet, seasonality: C.blue, monthEnd: C.rust, monthEndRemaining: C.gold, ddState: C.gray };
// 予測値（%、年初＝100基準の指数）を、現在のVOO実価格から逆算した基準価格に当てはめて概算のVOO価格（$）に変換する。
// 来年の予測は「今年の年末予測＝100」基準になるため、来年側のカードにはbasePriceとして今年の年末概算価格
// （thisYearEndApproxPrice）を渡す。
function approxVooPrice(basePrice, forecastPct) { return basePrice == null || forecastPct == null ? null : basePrice * (100 + forecastPct) / 100; }
function fmtApproxVoo(price) { return price == null ? "" : `（約$${Math.round(price).toLocaleString()}）`; }
function YearForecastChart({ history, forecastPath, height = 160, fontSize = 10 }) {
  const chartData = useMemo(() => {
    const rows = (history ?? []).map((p) => ({ x: p.date.getTime(), actual: p.price }));
    if (rows.length && forecastPath?.length) {
      // 過去10年の実績（実線）から、今年末までの予測＋来年末までの予測（大統領サイクル別季節性を反映した折れ線、点線）へ繋ぐ。
      const last = rows[rows.length - 1];
      rows[rows.length - 1] = { ...last, forecast: last.actual };
      for (const { x, price } of forecastPath) rows.push({ x, forecast: price });
    }
    return rows;
  }, [history, forecastPath]);
  if (!chartData.length) return null;
  const rangeDays = chartData.length > 1 ? Math.round((chartData[chartData.length - 1].x - chartData[0].x) / 86400000) : 0;
  const ForecastTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    const row = payload[0]?.payload;
    return (
      <div className="text-[10px] rounded px-2 py-1" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
        <div style={{ color: C.textDim }}>{fmtYMD(new Date(label))}</div>
        {row.actual != null && <div style={{ color: C.teal }}>実績：${Math.round(row.actual).toLocaleString()}</div>}
        {row.forecast != null && <div style={{ color: C.amber }}>予測：${Math.round(row.forecast).toLocaleString()}</div>}
      </div>
    );
  };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={C.borderSoft} vertical={false} />
        <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(v) => fmtAxisDate(new Date(v), rangeDays)} tick={{ fill: C.textDim, fontSize }} axisLine={{ stroke: C.border }} tickLine={false} />
        <YAxis domain={["auto", "auto"]} tick={{ fill: C.textDim, fontSize }} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => `$${Math.round(v).toLocaleString()}`} />
        <Tooltip content={<ForecastTooltip />} />
        <Line type="linear" dataKey="actual" stroke={C.teal} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line type="linear" dataKey="forecast" stroke={C.amber} strokeWidth={2} strokeDasharray="4 3" dot={false} connectNulls isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
function YearForecastPanelBody({ forecast, forecastYear, history, forecastPath, basePrice, onOpen, large = false }) {
  if (!forecast || forecast.blendedForecastPct == null) {
    return <div className="h-full flex items-center justify-center text-[11px] text-center px-3" style={{ color: C.textDim }}>データが不足しているため予測できません。</div>;
  }
  const v = forecast.blendedForecastPct;
  return (
    <div className="h-full flex flex-col p-2.5 gap-1.5 cursor-pointer" onClick={onOpen} title="クリックで詳細（7指標の予測値・確率・根拠、予測軌跡）">
      <div className="flex items-baseline justify-between">
        <div className="text-[11px]" style={{ color: C.textMuted }}>{forecastYear}年 年末想定（総合）</div>
        <div className="flex items-baseline gap-1">
          <div className="mono font-bold" style={{ color: pctColor(v), fontSize: large ? 22 : 18 }}>{v > 0 ? "+" : ""}{v.toFixed(1)}%</div>
          {basePrice != null && <div className="text-[10px] mono" style={{ color: C.textDim }}>{fmtApproxVoo(approxVooPrice(basePrice, v))}</div>}
        </div>
      </div>
      <div className="flex-1 min-h-0"><YearForecastChart history={history} forecastPath={forecastPath} height={large ? 220 : 130} /></div>
      <div className="text-[9px] leading-tight" style={{ color: C.textDim }}>実線＝過去10年の実績、点線＝今年末までの予測＋来年末までの予測（大統領サイクル別季節性を反映した折れ線）。投資助言ではありません。</div>
    </div>
  );
}
function YearForecastTrajectoryChart({ trajectory, yearPoints, forecastYear, forwardPath, height = 180, fontSize = 10 }) {
  const data = useMemo(() => {
    const rows = (trajectory ?? []).map(({ month, blendedForecastPct }) => {
      const inRange = (yearPoints ?? []).filter((p) => Number(p.date.slice(5, 7)) <= month);
      const actual = inRange.length ? Number((inRange[inRange.length - 1].index - 100).toFixed(2)) : null;
      return { x: Date.UTC(forecastYear, month, 0), forecast: blendedForecastPct != null ? Number(blendedForecastPct.toFixed(2)) : null, actual, isRetro: true };
    });
    // 今年の残り月（季節性に基づく折れ線予測）＋来年全体（来年末までの季節パス）を、同じforecastの続きとして繋げる。
    for (const { x, forecastPct } of forwardPath ?? []) rows.push({ x, forecast: Number(forecastPct.toFixed(2)), actual: null, isRetro: false });
    return rows;
  }, [trajectory, yearPoints, forecastYear, forwardPath]);
  if (!data.length) return null;
  const rangeDays = data.length > 1 ? Math.round((data[data.length - 1].x - data[0].x) / 86400000) : 0;
  const TrajTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    const row = payload[0]?.payload;
    return (
      <div className="text-[10px] rounded px-2 py-1" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
        <div style={{ color: C.textDim }}>{fmtYMD(new Date(label))}</div>
        {row.forecast != null && <div style={{ color: C.amber }}>{row.isRetro ? "その時点の総合予測" : "季節性に基づく予測"}：{row.forecast > 0 ? "+" : ""}{row.forecast}%</div>}
        {row.actual != null && <div style={{ color: C.teal }}>その時点の実績YTD：{row.actual > 0 ? "+" : ""}{row.actual}%</div>}
      </div>
    );
  };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={C.borderSoft} vertical={false} />
        <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(v) => fmtAxisDate(new Date(v), rangeDays)} tick={{ fill: C.textDim, fontSize }} axisLine={{ stroke: C.border }} tickLine={false} />
        <YAxis tick={{ fill: C.textDim, fontSize }} axisLine={false} tickLine={false} width={34} tickFormatter={(v) => `${v}%`} />
        <Tooltip content={<TrajTooltip />} />
        <Line type="linear" dataKey="actual" name="実績YTD" stroke={C.teal} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
        <Line type="linear" dataKey="forecast" name="その時点の総合予測" stroke={C.amber} strokeWidth={2} strokeDasharray="4 3" dot={(props) => (props.payload?.isRetro ? <circle key={props.key} cx={props.cx} cy={props.cy} r={2} fill={C.amber} /> : <circle key={props.key} r={0} />)} isAnimationActive={false} connectNulls />
      </LineChart>
    </ResponsiveContainer>
  );
}
function YearForecastFactorCard({ f, basePrice }) {
  const color = FORECAST_FACTOR_COLOR[f.key] ?? C.text;
  return (
    <div className="rounded-lg p-3" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
      <div className="flex items-center justify-between mb-1.5">
        <div className="text-[12px] font-bold" style={{ color }}>{f.label}</div>
        <div className="text-[10px] mono" style={{ color: C.textDim }}>重み {Math.round(f.weight * 100)}%</div>
      </div>
      {f.result ? (
        <>
          <div className="flex items-baseline gap-3 mb-1.5 flex-wrap">
            <div className="mono font-bold text-lg" style={{ color: pctColor(f.result.forecastPct) }}>{f.result.forecastPct > 0 ? "+" : ""}{f.result.forecastPct.toFixed(1)}%</div>
            {basePrice != null && <div className="text-[11px] mono" style={{ color: C.textDim }}>{fmtApproxVoo(approxVooPrice(basePrice, f.result.forecastPct))}</div>}
            <div className="text-[11px]" style={{ color: C.textMuted }}>確率（参照年のうち上昇した割合）{Math.round(f.result.probability * 100)}%（{f.result.refYears.filter((r) => r.return > 0).length}/{f.result.refYears.length}年）</div>
          </div>
          <div className="text-[10px] mb-1.5" style={{ color: C.textDim }}>過去の予測精度（符号一致率・この重みの根拠）：{f.accuracy.n > 0 ? `${Math.round(f.accuracy.hitRate * 100)}%（過去${f.accuracy.n}年で検証）` : "検証不可"}</div>
          <div className="text-[9px] mb-1" style={{ color: C.textDim }}>根拠（参照年の騰落率）</div>
          <div className="flex flex-wrap gap-1">
            {f.result.refYears.map((r) => (
              <span key={r.year} className="text-[9px] mono px-1 rounded" style={{ color: r.return >= 0 ? C.teal : C.rust, background: C.panel, border: `1px solid ${C.borderSoft}` }}>{r.year}：{r.return > 0 ? "+" : ""}{r.return.toFixed(1)}%</span>
            ))}
          </div>
        </>
      ) : (<div className="text-[11px]" style={{ color: C.textDim }}>十分な過去データが無く算出できません。</div>)}
    </div>
  );
}
// QQQ・SP500の相関参考統計（computeQqqSpxCorrelation）の表示カード。年騰落率予測の加重平均モデルには含まれない、
// あくまで参考データであることをカード内にも明記する。
function QqqCorrelationCard({ stats }) {
  if (!stats) {
    return (
      <div className="rounded-lg p-3 text-[11px]" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textDim }}>
        QQQデータ未取り込み、または十分な実績年数（5年以上）が無いため算出できません。
      </div>
    );
  }
  return (
    <div className="rounded-lg p-3" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
      <div className="flex items-start gap-5 flex-wrap mb-2">
        <div>
          <div className="text-[10px] mb-0.5" style={{ color: C.textDim }}>相関係数</div>
          <div className="mono font-bold text-lg">{stats.correlation == null ? "—" : stats.correlation.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-[10px] mb-0.5" style={{ color: C.textDim }}>ベータ（SP500の動きに対するQQQの増幅率）</div>
          <div className="mono font-bold text-lg">{stats.beta == null ? "—" : `${stats.beta.toFixed(2)}倍`}</div>
        </div>
        <div>
          <div className="text-[10px] mb-0.5" style={{ color: C.textDim }}>SP500上昇年のQQQ平均</div>
          <div className="mono font-bold text-lg" style={{ color: pctColor(stats.avgQqqWhenSpxUp) }}>{stats.avgQqqWhenSpxUp == null ? "—" : `${stats.avgQqqWhenSpxUp > 0 ? "+" : ""}${stats.avgQqqWhenSpxUp.toFixed(1)}%`}</div>
        </div>
        <div>
          <div className="text-[10px] mb-0.5" style={{ color: C.textDim }}>SP500下落年のQQQ平均</div>
          <div className="mono font-bold text-lg" style={{ color: pctColor(stats.avgQqqWhenSpxDown) }}>{stats.avgQqqWhenSpxDown == null ? "—" : `${stats.avgQqqWhenSpxDown > 0 ? "+" : ""}${stats.avgQqqWhenSpxDown.toFixed(1)}%`}</div>
        </div>
        <div>
          <div className="text-[10px] mb-0.5" style={{ color: C.textDim }}>方向一致率（SP500上昇年のうちQQQも上昇）</div>
          <div className="mono font-bold text-lg">{stats.upShareQqqAlsoUp == null ? "—" : `${Math.round(stats.upShareQqqAlsoUp * 100)}%`}</div>
        </div>
      </div>
      <div className="text-[9px] mb-1" style={{ color: C.textDim }}>年別の騰落率（SP500／QQQ、n={stats.n}年）</div>
      <div className="flex flex-wrap gap-1">
        {stats.years.map((y) => (
          <span key={y.year} className="text-[9px] mono px-1 rounded" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}` }}>
            {y.year}：<span style={{ color: y.spxReturn >= 0 ? C.teal : C.rust }}>{y.spxReturn > 0 ? "+" : ""}{y.spxReturn.toFixed(1)}%</span>
            {" / "}
            <span style={{ color: y.qqqReturn >= 0 ? C.violet : C.rust }}>{y.qqqReturn > 0 ? "+" : ""}{y.qqqReturn.toFixed(1)}%</span>
          </span>
        ))}
      </div>
      <div className="text-[9px] mt-1.5" style={{ color: C.textDim }}>参考統計であり、上記の年騰落率予測（加重平均）には組み込まれていません。過去の実績は将来を保証しません。</div>
    </div>
  );
}
// 暴落発生確率：下落エピソードのMDDが閾値（5%刻み、-10%〜-45%）に達した頻度から、今後1年以内に少なくとも1回
// 発生する確率の目安をVOO実績から算出したもの（lib/bottomScore.ts computeCrashFrequency）。年末予測モーダルで、
// 7指標の加重平均（騰落率そのものの予測）とは別の「参考統計」として、ヘッドラインのすぐ下に表示する
// （加重平均の計算には組み込まない）。色はrecoveryLevelColorと同じteal→amber→rustのグラデーション（浅い閾値ほど
// 発生確率が高いことが多いため、暴落比較・節目回復統計と視覚的に一貫させる）。
function crashRiskColor(idx, total) {
  const t = idx / Math.max(1, total - 1);
  return t <= 0.5 ? lerpColor(C.teal, C.amber, t / 0.5) : lerpColor(C.amber, C.rust, (t - 0.5) / 0.5);
}
function CrashRiskTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="text-[11px] rounded px-2 py-1.5 leading-relaxed" style={{ background: C.panel2, border: `1px solid ${C.border}` }}>
      <div className="font-bold mb-1" style={{ color: crashRiskColor(r.idx, r.total) }}>DD{r.threshold}%超</div>
      <div>今後1年以内の発生確率：<b>{r.nextYearProbability ?? "—"}%</b></div>
      <div>発生回数：{r.count}件{r.lowSample ? "（参考値・サンプル少）" : ""}</div>
      <div>平均間隔：{r.avgIntervalYears != null ? `${r.avgIntervalYears}年に1度` : "—"}</div>
      <div>前回発生：{r.lastOccurrence ? `${r.lastOccurrence.year}年（${r.yearsSinceLast}年経過）` : "発生なし"}</div>
      <div>前年の傾向：{r.priorYearAvg != null ? `平均${r.priorYearAvg > 0 ? "+" : ""}${r.priorYearAvg}%・プラスの年${r.priorYearPositiveShare}%` : "—"}</div>
    </div>
  );
}
function CrashRiskChart({ rows }) {
  const data = rows.map((r, i) => ({ ...r, idx: i, total: rows.length, label: `${r.threshold}%` }));
  return (
    <div style={{ width: "100%", height: 220 }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
          <XAxis dataKey="label" tick={{ fill: C.textMuted, fontSize: 11 }} />
          <YAxis tick={{ fill: C.textMuted, fontSize: 11 }} unit="%" width={44} />
          <Tooltip content={<CrashRiskTooltip />} cursor={{ fill: C.borderSoft, opacity: 0.3 }} />
          <Bar dataKey="nextYearProbability" isAnimationActive={false}>
            {data.map((r, i) => (<Cell key={r.threshold} fill={crashRiskColor(i, data.length)} />))}
          </Bar>
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
function CrashRiskTable({ rows }) {
  const th = "text-left font-normal py-1 px-2", td = "py-1 px-2";
  return (
    <div className="overflow-x-auto"><table className="w-full text-xs mono"><thead><tr style={{ color: C.textDim }}>
      <th className={th}>節目</th><th className={th}>発生回数</th><th className={th}>平均間隔</th><th className={th}>前回発生</th><th className={th}>今後1年以内</th><th className={th}>前年平均</th><th className={th}>前年プラス率</th>
    </tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.threshold} style={{ borderTop: `1px solid ${C.borderSoft}` }}>
          <td className={td} style={{ color: crashRiskColor(i, rows.length) }}>{r.threshold}%</td>
          <td className={td}>{r.count}件{r.lowSample && <span className="text-[9px] ml-0.5" style={{ color: C.textDim }}>参考値</span>}</td>
          <td className={td}>{r.avgIntervalYears != null ? `${r.avgIntervalYears}年に1度` : "—"}</td>
          <td className={td}>{r.lastOccurrence ? `${r.lastOccurrence.year}年（${r.yearsSinceLast}年経過）` : "—"}</td>
          <td className={td} style={{ color: C.text }}>{r.nextYearProbability != null ? `${r.nextYearProbability}%` : "—"}</td>
          <td className={td} style={{ color: r.priorYearAvg == null ? C.textDim : pctColor(r.priorYearAvg) }}>{r.priorYearAvg != null ? `${r.priorYearAvg > 0 ? "+" : ""}${r.priorYearAvg}%` : "—"}</td>
          <td className={td}>{r.priorYearPositiveShare != null ? `${r.priorYearPositiveShare}%` : "—"}</td>
        </tr>
      ))}</tbody></table></div>
  );
}
function YearForecastModalContent({ forecast, trajectory, yearPoints, forecastYear, forwardPath, nextYearForecast, thisYearStartPrice, thisYearEndApproxPrice, history, forecastPath, qqqCorrelation, crashFrequency }) {
  if (!forecast) return <div className="text-xs py-6 text-center" style={{ color: C.textDim }}>データが不足しています。</div>;
  const v = forecast.blendedForecastPct;
  const nv = nextYearForecast?.blendedForecastPct;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-8 flex-wrap">
        <div>
          <div className="text-[11px]" style={{ color: C.textMuted }}>{forecast.year}年 年末想定騰落率（総合・加重平均）</div>
          <div className="flex items-baseline gap-2">
            <div className="mono font-bold text-3xl" style={{ color: pctColor(v) }}>{v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`}</div>
            {v != null && thisYearStartPrice != null && <div className="text-[13px] mono" style={{ color: C.textDim }}>{fmtApproxVoo(approxVooPrice(thisYearStartPrice, v))}</div>}
          </div>
        </div>
        <div>
          <div className="text-[11px]" style={{ color: C.textMuted }}>上昇確率（総合・加重平均）</div>
          <div className="mono font-bold text-xl">{forecast.blendedProbability == null ? "—" : `${Math.round(forecast.blendedProbability * 100)}%`}</div>
        </div>
        <div className="text-[11px] leading-relaxed max-w-md" style={{ color: C.textDim }}>7指標を、各指標の過去の予測精度（符号一致率）で重み付けして統合した値です。単純平均ではありません。</div>
      </div>

      <div>
        <div className="text-xs mb-2" style={{ color: C.textDim }}>過去10年の実績＋今年末までの予測＋来年末までの予測（点線）</div>
        <YearForecastChart history={history} forecastPath={forecastPath} height={260} fontSize={11} />
      </div>

      {crashFrequency && crashFrequency.length > 0 && (
        <div>
          <div className="text-xs mb-1" style={{ color: C.textDim }}>暴落発生確率（VOO実績ベース、過去の発生頻度から算出）</div>
          <div className="text-[10px] mb-2 leading-relaxed" style={{ color: C.textDim }}>今後1年以内に各節目を超える下落が発生する確率の目安（年あたり発生率からのポアソン過程近似）。上記の総合予測（7指標の加重平均）には組み込まれていない参考統計です。過去の実績は将来を保証しません。</div>
          <CrashRiskChart rows={crashFrequency} />
          <div className="mt-3"><CrashRiskTable rows={crashFrequency} /></div>
        </div>
      )}

      <div>
        <div className="text-xs mb-2" style={{ color: C.textDim }}>7つの予測要素（それぞれの予測値・確率・根拠）</div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          {forecast.factors.map((f) => <YearForecastFactorCard key={f.key} f={f} basePrice={thisYearStartPrice} />)}
        </div>
      </div>

      <div>
        <div className="text-xs mb-2" style={{ color: C.textDim }}>QQQとSP500の相関（参考統計。上記の予測要素・加重平均には含まれません）</div>
        <QqqCorrelationCard stats={qqqCorrelation} />
      </div>

      <div>
        <div className="text-xs mb-2" style={{ color: C.textDim }}>予測の軌跡（今年の各月末時点で、その時点までのデータだけを使って算出していたら総合予測はいくつだったか。今年の残り〜来年末までは季節性に基づく予測）</div>
        <YearForecastTrajectoryChart trajectory={trajectory} yearPoints={yearPoints} forecastYear={forecastYear} forwardPath={forwardPath} height={200} />
      </div>

      {nextYearForecast && (
        <div>
          <div className="flex items-baseline gap-3 mb-1 flex-wrap">
            <div className="text-xs" style={{ color: C.textDim }}>来年（{nextYearForecast.year}年）の予測</div>
            <div className="mono font-bold text-xl" style={{ color: pctColor(nv) }}>{nv == null ? "—" : `${nv > 0 ? "+" : ""}${nv.toFixed(1)}%`}</div>
            {nv != null && thisYearEndApproxPrice != null && <div className="text-[12px] mono" style={{ color: C.textDim }}>{fmtApproxVoo(approxVooPrice(thisYearEndApproxPrice, nv))}</div>}
            <div className="text-[11px]" style={{ color: C.textMuted }}>上昇確率 {nextYearForecast.blendedProbability == null ? "—" : `${Math.round(nextYearForecast.blendedProbability * 100)}%`}</div>
          </div>
          <div className="text-[10px] mb-2" style={{ color: C.textDim }}>
            {nextYearForecast.basedOnForecastYear}年の年末予測（{nextYearForecast.basedOnForecastPct > 0 ? "+" : ""}{nextYearForecast.basedOnForecastPct.toFixed(1)}%）を実績の代わりに使い、直近10年平均・前年類似年の翌年平均を算出しています（当年月末時点類似年・類似年の残り期間実績平均は、来年がまだ始まっていないため対象外の4指標構成）。予測の予測となるため、今年の予測より不確実性が大きくなります。
          </div>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
            {nextYearForecast.factors.map((f) => <YearForecastFactorCard key={f.key} f={f} basePrice={thisYearEndApproxPrice} />)}
          </div>
        </div>
      )}

      <div className="text-[11px] leading-relaxed" style={{ color: C.textDim }}>
        この予測は、直近10年平均・前年類似年の翌年平均・大統領サイクル平均・大統領サイクル別季節性（月次）・当年月末時点類似年・類似年の残り期間実績平均・当年DD局面類似年、という7つの実績統計（VOO・上場前はSP500指数換算）から機械的に算出した参考値であり、投資助言ではありません。各指標の重みは、その指標が過去の確定年で方向（上昇／下落）をどれだけ当てていたか（符号一致率）に基づく加重平均で、単純平均ではありません。いずれの指標も予測対象の年より前のデータだけを使っており、将来の情報は使っていません（ルックアヘッド無し）。過去の実績は将来を保証しません。QQQとSP500の相関統計は参考データであり、この加重平均予測には組み込まれていません。
      </div>
    </div>
  );
}

function MobileBottomScorePage({ bottom, FULL, instrumentLabel = "VOO", bottomInstrument, setBottomInstrument, qqqAvailable = false, onOpen, onOpenForecast, forecast, forecastYear, history, forecastPath, basePrice, tab, setTab, qqqGapStats = null, currentQqqDD = null }) {
  return (
    <div className="p-3 h-full">
      <div className="rounded-lg h-full flex flex-col" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
        <div className="px-3 pt-2 shrink-0 flex items-center justify-between gap-2">
          <div className="flex items-center gap-0.5">
            {[["score", "底値判定"], ["factors", "内訳"], ["forecast", "年間予測"]].map(([k, l]) => (<button key={k} onClick={() => setTab(k)} className="text-[11px] px-2 py-1 rounded whitespace-nowrap" style={{ color: tab === k ? C.bg : C.textMuted, background: tab === k ? C.teal : "transparent", fontWeight: tab === k ? 700 : 400 }}>{l}</button>))}
          </div>
          {tab !== "forecast"
            ? <div className="flex items-center gap-0.5">
                {[["voo", "VOO"], ["qqq", "QQQ"]].map(([k, l]) => (<button key={k} disabled={k === "qqq" && !qqqAvailable} onClick={() => setBottomInstrument(k)} className="text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap" style={{ color: bottomInstrument === k ? C.bg : C.textMuted, background: bottomInstrument === k ? C.violet : "transparent", fontWeight: bottomInstrument === k ? 700 : 400, opacity: k === "qqq" && !qqqAvailable ? 0.35 : 1, border: "none" }}>{l}</button>))}
              </div>
            : <span className="text-[10px] whitespace-nowrap" style={{ color: C.textDim }}>詳細 ›</span>}
        </div>
        {tab === "factors"
          ? <div className="flex-1 min-h-0"><BottomFactorTable h={bottom.hold} ens={bottom.ens} compact onOpen={onOpen} /></div>
          : tab === "score"
          ? <div className="flex-1 min-h-0"><BottomScorePanelBody bottom={bottom} FULL={FULL} instrumentLabel={instrumentLabel} onOpen={onOpen} large qqqGapStats={qqqGapStats} currentQqqDD={currentQqqDD} /></div>
          : <div className="flex-1 min-h-0"><YearForecastPanelBody forecast={forecast} forecastYear={forecastYear} history={history} forecastPath={forecastPath} basePrice={basePrice} onOpen={onOpenForecast} large /></div>}
      </div>
    </div>
  );
}
// 7ページをスクロールスナップの横並びで持ち、スワイプ／下部タブバーのタップの両方でページ送りできる。
function MobilePager({ activeIndex, onChange, pages }) {
  const scrollerRef = useRef(null);
  const scrollSettleTimer = useRef(null);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const target = activeIndex * el.clientWidth;
    if (Math.abs(el.scrollLeft - target) > 2) el.scrollTo({ left: target, behavior: "smooth" });
  }, [activeIndex]);
  // スクロール中（スワイプ操作中・プログラム的なsmooth scrollのアニメーション中）は毎フレームscrollイベントが発火し、
  // 中間地点のscrollLeftから誤ったページ番号を都度onChangeしてしまうと、上のuseEffectのscrollToと競合して
  // 目的のページへスクロールしきる前に元のページへ引き戻されてしまう（タブタップでページが切り替わらない不具合の原因）。
  // そのためスクロールが完全に静止してから（一定時間イベントが来なくなってから）最終的なページ番号のみ確定させる。
  function handleScroll(e) {
    const el = e.currentTarget;
    if (scrollSettleTimer.current) clearTimeout(scrollSettleTimer.current);
    scrollSettleTimer.current = setTimeout(() => {
      if (!el.clientWidth) return;
      const idx = Math.round(el.scrollLeft / el.clientWidth);
      if (idx !== activeIndex) onChange(idx);
    }, 120);
  }
  useEffect(() => () => { if (scrollSettleTimer.current) clearTimeout(scrollSettleTimer.current); }, []);
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div ref={scrollerRef} onScroll={handleScroll} className="flex-1 min-h-0 flex overflow-x-auto" style={{ scrollSnapType: "x mandatory", WebkitOverflowScrolling: "touch" }}>
        {pages.map((page) => (
          <div key={page.key} className="w-full h-full shrink-0 overflow-y-auto" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
            {page.content}
          </div>
        ))}
      </div>
      <div className="shrink-0 flex" style={{ background: C.panel2, borderTop: `1px solid ${C.border}` }}>
        {pages.map((page, i) => {
          const Icon = page.icon;
          const active = i === activeIndex;
          return (
            <button key={page.key} onClick={() => onChange(i)} className="flex-1 flex flex-col items-center gap-0.5 py-2" style={{ background: "transparent", border: "none", cursor: "pointer", color: active ? C.teal : C.textDim }}>
              <Icon size={16} />
              <span className="text-[9px] leading-none">{page.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
// 評価額チャートの「拡大」時に開く全画面モーダル。CSSで常に横向き（landscape）表示に固定し、
// 対応端末ではあわせてScreen Orientation APIでの実回転ロックも試みる（非対応環境ではCSS回転のみで代替）。
function MobileChartZoomModal({ onClose, chartData, rangeDays, d, hidden, toggle, period, setPeriod, periodStats, historicalCrashes, selectedCrash, onSelectCrash, comparisonData, hiddenCrash, toggleCrash, crashLegendItems, dQqq, qqqChartData, qqqRangeDays, qqqPeriodStats, goldView = null, sourceViews, chartSources, onToggleChartSource, yearCompare = null, setYearCompare = null, initialTab = null, isRealDevice = true }) {
  useEffect(() => {
    if (!isRealDevice) return; // PC上でのスマホ表示プレビュー中は、実機用の全画面化・画面回転ロックを行わない（PC自体が全画面化されてしまうため）
    (async () => {
      try {
        if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
        if (screen.orientation && screen.orientation.lock) await screen.orientation.lock("landscape");
      } catch (e) { /* 未対応・拒否時はCSSの強制横向き回転（.force-landscape-inner）にフォールバック */ }
    })();
    return () => {
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* noop */ }
      try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* noop */ }
    };
  }, [isRealDevice]);
  return (
    <div className={isRealDevice ? "force-landscape" : ""} style={{ position: "fixed", inset: 0, zIndex: 60, background: C.bg, overflow: "hidden" }}>
      <div className={isRealDevice ? "force-landscape-inner" : ""} style={isRealDevice ? undefined : { width: "100%", height: "100%" }}>
        <div className="w-full h-full flex flex-col" style={{ padding: 10, color: C.text, fontFamily: "'Zen Kaku Gothic New',sans-serif" }}>
          <div className="flex items-center justify-between mb-1.5 shrink-0">
            <span className="text-xs font-semibold">{chartSourceTitle(chartSourceMode(chartSources))}</span>
            <button onClick={onClose} className="flex items-center gap-1 text-xs px-2 py-1 rounded" style={{ color: C.textMuted, background: "transparent", border: "none", cursor: "pointer" }}><X size={13} /> 閉じる</button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <DDChartModalContent chartData={chartData} rangeDays={rangeDays} d={d} hidden={hidden} toggle={toggle} period={period} setPeriod={setPeriod} periodStats={periodStats} historicalCrashes={historicalCrashes} selectedCrash={selectedCrash} onSelectCrash={onSelectCrash} comparisonData={comparisonData} hiddenCrash={hiddenCrash} toggleCrash={toggleCrash} crashLegendItems={crashLegendItems} dQqq={dQqq} qqqChartData={qqqChartData} qqqRangeDays={qqqRangeDays} qqqPeriodStats={qqqPeriodStats} goldView={goldView} sourceViews={sourceViews} chartSources={chartSources} onToggleChartSource={onToggleChartSource} yearCompare={yearCompare} setYearCompare={setYearCompare} initialTab={initialTab} fontSize={13} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 投資収支Excel（月末集計）アップロード・分析 ----------------
   既存のSP500/QQQトラックレコードCSVアップロードとは完全に独立したデータソース（統合しない）。
   パース処理自体は lib/investmentPerformance.ts に分離（行番号ではなくA列のラベルで検索する）。 */
function lastValidPoint(series, field) {
  for (let i = series.length - 1; i >= 0; i--) if (series[i][field] != null) return series[i];
  return null;
}
// データ入力「投資収支Excel（自動更新・出力）」：楽天証券CSV・各社スクショから自動で入った月の値の確認、CSV・スクショで取れない項目の手入力、
// 数式・書式つきのExcelの出力。ひな形は実績パフォーマンスからアップロードした最後のExcel（lib/investmentAuto.ts）。
const AUTO_SOURCES = [
  ["rakuten:shin", "楽天（私）CSV"], ["rakuten:saki", "楽天（妻）CSV"], ["moomoo", "moomoo"], ["ideco", "iDeCo"], ["daiwa", "大和コネクト"], ["coincheck", "Coincheck"], ["manual", "手入力"],
];
const MANUAL_KEYS = ["bank.shin", "bank.saki", "coin.cost", "fire.withdrawal"];
function nextMonthEnd(iso) {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7));
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return new Date(Date.UTC(ny, nm, 0)).toISOString().slice(0, 10);
}
function InvestmentAutoPanel({ baseMeta, inputs, data, message, onSaveManual, onRemoveMonth, onExport, onRebuild }) {
  const months = Object.values(inputs || {}).sort((a, b) => b.date.localeCompare(a.date));
  const defaultMonth = months[0]?.date ?? (baseMeta?.lastDate ? nextMonthEnd(baseMeta.lastDate) : null);
  const [manualMonth, setManualMonth] = useState(defaultMonth);
  const [manual, setManual] = useState({});
  const [busy, setBusy] = useState(false);
  const yen = (v) => (v == null ? "—" : `¥${Math.round(v).toLocaleString()}`);
  const fieldName = (k) => INPUT_FIELDS.find((f) => f.key === k)?.name ?? k;
  const monthOptions = [...new Set([defaultMonth, ...(baseMeta?.lastDate ? [baseMeta.lastDate, nextMonthEnd(baseMeta.lastDate)] : []), ...months.map((m) => m.date)].filter(Boolean))].sort().reverse();
  const box = { background: C.panel2, border: `1px solid ${C.borderSoft}` };
  const btn = { background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1 };
  const run = async (fn) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  return (
    <div className="text-sm flex flex-col gap-4">
      <p className="text-xs leading-relaxed" style={{ color: C.textMuted }}>
        「保有資産データ」で楽天証券の残高CSV（私・妻）を、「証券会社スクショ取込」でmoomoo・iDeCo・大和コネクト証券・Coincheckのスクショを登録すると、その月（取得日が月初5日までなら前月末）の列に値が入り、
        投資収支Excelと実績パフォーマンスが自動で更新されます。取れない項目（楽天銀行の現金・Coincheckの投資額・FIREの取り崩し等）は前月の値を引き継ぎます。
      </p>
      <div className="rounded px-3 py-2 text-xs" style={box}>
        <div className="font-semibold mb-1">ひな形（最後にアップロードした投資収支Excel）</div>
        {baseMeta ? (
          <div style={{ color: C.textMuted }}>{baseMeta.fileName}（最後の月 {baseMeta.lastDate ? fmtDateSlash(baseMeta.lastDate) : "—"}・{new Date(baseMeta.uploadedAt).toLocaleDateString("ja-JP")}に保存）。この後の月の列を、前月の列の数式・書式ごと書き足します。</div>
        ) : (
          <div style={{ color: C.amber }}>まだありません。実績パフォーマンスの「投資収支Excelを一度アップロード」（または「ひな形のExcelを差し替え」）から、今お使いの投資収支Excelを一度アップロードしてください（この端末に保存され、以降はCSV・スクショから自動で更新します）。</div>
        )}
      </div>
      <div className="flex gap-2 flex-wrap items-center">
        <button onClick={() => run(onExport)} disabled={busy || !baseMeta} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded" style={btn}><Download size={13} /> 投資収支Excelを出力（数式・書式つき）</button>
        <button onClick={() => run(onRebuild)} disabled={busy || !baseMeta} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded" style={{ ...box, color: C.textMuted, cursor: "pointer" }}><RefreshCw size={13} /> 作り直す</button>
        {data?.autoUpdate && <span className="text-[10px]" style={{ color: C.textDim }}>最終更新 {new Date(data.autoUpdate.builtAt).toLocaleString("ja-JP")}（データ最終日 {fmtDateSlash(lastValidPoint(data.series ?? [], "totalAssets")?.date ?? data.autoUpdate.baseLastDate)}）</span>}
      </div>
      {message && <div className="text-xs" style={{ color: /失敗|できません|ありません/.test(message) ? C.rust : C.teal }}>{message}</div>}

      <div>
        <div className="text-xs font-semibold mb-1.5">自動で入った月</div>
        {months.length ? months.map((m) => (
          <div key={m.date} className="rounded px-3 py-2 mb-2 text-xs" style={box}>
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <b className="mono">{fmtDateSlash(m.date)}</b>
              {baseMeta?.lastDate && m.date <= baseMeta.lastDate && <span className="text-[10px]" style={{ color: C.textDim }}>（ひな形の月：アップロードしたExcelの値を優先）</span>}
              {AUTO_SOURCES.map(([k, label]) => {
                const src = m.sources?.[k];
                if (k === "manual" && !src) return null;
                return <span key={k} className="text-[10px] px-1.5 py-0.5 rounded" title={src ? `取得日 ${src.asOf ?? "—"}・登録 ${new Date(src.at).toLocaleString("ja-JP")}` : "未取込（前月の値を引き継ぎ）"} style={{ background: src ? `${C.teal}22` : "transparent", color: src ? C.teal : C.textDim, border: `1px solid ${src ? `${C.teal}66` : C.borderSoft}` }}>{src ? "✓" : "—"} {label}</span>;
              })}
              <button onClick={() => { if (confirm(`${fmtDateSlash(m.date)}の自動入力を消します（ひな形の値・前月の値に戻ります）。よろしいですか？`)) onRemoveMonth(m.date); }} className="ml-auto text-[10px] px-1.5 py-0.5 rounded" style={{ color: C.rust, background: "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>この月の入力を消す</button>
            </div>
            <div className="mono text-[10px] leading-relaxed" style={{ color: C.textMuted }}>
              {Object.entries(m.values || {}).map(([k, v]) => <span key={k} className="whitespace-nowrap" style={{ marginRight: 12, display: "inline-block" }}>{fieldName(k)} {/usdJpy|divUsd/.test(k) ? v : yen(v)}</span>)}
            </div>
          </div>
        )) : <div className="text-xs" style={{ color: C.textDim }}>まだありません。楽天証券CSV・スクショを登録すると、ここに月ごとに表示されます。</div>}
      </div>

      <div className="rounded px-3 py-2 text-xs" style={box}>
        <div className="font-semibold mb-1.5">CSV・スクショで取れない項目（空欄＝前月の値を引き継ぐ）</div>
        <div className="flex items-center gap-2 mb-2 flex-wrap">
          <span style={{ color: C.textMuted }}>対象の月</span>
          <select value={manualMonth ?? ""} onChange={(e) => setManualMonth(e.target.value)} className="mono rounded px-1.5 py-0.5" style={{ background: C.panel, color: C.text, border: `1px solid ${C.borderSoft}` }}>
            {monthOptions.map((d) => <option key={d} value={d}>{fmtDateSlash(d)}</option>)}
          </select>
        </div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
          {MANUAL_KEYS.map((k) => {
            const cur = inputs?.[manualMonth]?.values?.[k];
            return (
              <label key={k} className="flex flex-col gap-0.5">
                <span className="text-[10px]" style={{ color: C.textMuted }}>{fieldName(k)}{cur != null && <span style={{ color: C.teal }}>（入力済み {yen(cur)}）</span>}</span>
                <input type="number" value={manual[k] ?? ""} placeholder={k === "fire.withdrawal" ? "例：-400000" : "前月の値を引き継ぐ"} onChange={(e) => setManual((prev) => ({ ...prev, [k]: e.target.value }))}
                  className="mono rounded px-2 py-1" style={{ background: C.panel, color: C.text, border: `1px solid ${C.borderSoft}` }} />
              </label>
            );
          })}
        </div>
        <button disabled={!manualMonth || !Object.values(manual).some((v) => v !== "" && v != null)} onClick={() => {
          const values = {}; for (const [k, v] of Object.entries(manual)) if (v !== "" && v != null && Number.isFinite(Number(v))) values[k] = Number(v);
          onSaveManual(manualMonth, values); setManual({});
        }} className="mt-2 text-xs px-3 py-1.5 rounded" style={btn}>この月に保存</button>
      </div>
    </div>
  );
}
function InvestmentUploadModalContent({ existing, onSave, onClose }) {
  const [fileName, setFileName] = useState(null);
  const [preview, setPreview] = useState(null);
  const [readError, setReadError] = useState(null);
  const [rawFile, setRawFile] = useState(null); // 自動更新のひな形として保存する元のファイル

  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    setReadError(null);
    setPreview(null);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        setRawFile({ buffer: ev.target.result, fileName: file.name });
        setPreview(await parseInvestmentExcel(ev.target.result, file.name));
      } catch (err) {
        setReadError(`Excelファイルの読み込みに失敗しました：${err?.message ?? err}`);
      }
    };
    reader.onerror = () => setReadError("ファイルの読み込みに失敗しました。");
    reader.readAsArrayBuffer(file);
  };

  const yen = (v) => (v == null ? "—" : `¥${Math.round(v).toLocaleString()}`);
  const latestTotal = preview ? lastValidPoint(preview.series, "totalAssets") : null;
  const latestPrincipal = preview ? lastValidPoint(preview.series, "principal") : null;
  const existingLatestDate = existing?.series?.length ? existing.series[existing.series.length - 1].date : null;
  const isOlder = latestTotal && existingLatestDate && latestTotal.date < existingLatestDate;

  return (
    <div className="text-sm">
      <p className="mb-3" style={{ color: C.textMuted, lineHeight: 1.7 }}>
        <b style={{ color: C.text }}>ふだんはアップロード不要です。</b>実績パフォーマンスは、「保有資産データ」の楽天証券CSV・「証券会社スクショ取込」の各社スクショを取り込むと自動で更新されます（取り込んでいない口座は、直近に取り込んだ値を引き継ぎます）。
        ここでのアップロードは、自動更新のひな形になる投資収支Excel（.xlsx）をこの端末に置くとき（初回・別の端末・Excelを手で直したとき）だけ使います。アップロードしたExcelの内容で実績パフォーマンスを置き換え、以降の月はCSV・スクショの取り込みでExcelに書き足していきます。
      </p>
      <label className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded cursor-pointer" style={{ background: C.teal, color: C.bg, fontWeight: 700 }}>
        <Upload size={13} /> Excelファイルを選択
        <input type="file" accept=".xlsx" className="hidden" onChange={handleFile} />
      </label>
      {fileName && <div className="mt-2 text-xs" style={{ color: C.textDim }}>選択中: {fileName}</div>}
      {readError && <div className="mt-3 text-xs rounded px-3 py-2" style={{ color: C.rust, background: C.rustSoft }}>{readError}</div>}

      {preview && (
        <div className="mt-4">
          {preview.errors.length > 0 && (
            <div className="mb-3 rounded px-3 py-2 text-xs" style={{ color: C.amber, background: "rgba(217,162,75,0.12)", border: `1px solid ${C.amber}44` }}>
              <div className="font-semibold mb-1">以下のデータが見つからなかった、または確認が必要です：</div>
              {preview.errors.map((e, i) => <div key={i}>・{e}</div>)}
            </div>
          )}
          {isOlder && (
            <div className="mb-3 rounded px-3 py-2 text-xs" style={{ color: C.rust, background: C.rustSoft }}>
              ※アップロードしたファイルの最新日付（{fmtDateSlash(latestTotal.date)}）が、保存済みデータの最新日付（{fmtDateSlash(existingLatestDate)}）より古いようです。古いファイルの可能性がありますが、内容を確認の上そのまま保存することもできます。
            </div>
          )}
          <div className="text-xs mb-1.5" style={{ color: C.textDim }}>プレビュー（{preview.series.length}件の日付データを検出）</div>
          <div className="grid grid-cols-2 gap-2 mono text-xs">
            <div>最新データ日: <b>{latestTotal ? fmtDateSlash(latestTotal.date) : "—"}</b></div>
            <div>総資産: <b>{yen(latestTotal?.totalAssets)}</b></div>
            <div>元本: <b>{yen(latestPrincipal?.principal)}</b></div>
            {preview.totalMetrics ? (
              <>
                <div>年率リターン（TWR）: <b>{formatPct(preview.totalMetrics.summary.annualTwr, 2)}</b></div>
                <div>年率リターン（XIRR）: <b>{formatPct(preview.totalMetrics.summary.annualXirr, 2)}</b></div>
                <div>累積リターン（TWR）: <b>{formatPct(preview.totalMetrics.summary.cumulativeTwr, 1, true)}</b></div>
                <div>トータル損益: <b>{yen(preview.totalMetrics.summary.totalPnl)}</b></div>
              </>
            ) : (
              <div className="col-span-2 rounded px-2 py-1" style={{ color: C.amber, background: "rgba(217,162,75,0.12)" }}>{LEGACY_METRICS_NOTE}</div>
            )}
          </div>
          <button onClick={() => { onSave(preview, rawFile); onClose(); }} className="mt-4 text-xs px-3 py-1.5 rounded" style={{ background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>この内容で保存する</button>
        </div>
      )}
    </div>
  );
}
const INVESTMENT_ACCOUNT_COLORS = { "楽天証券（私＋妻）": C.teal, "moomoo証券": C.blue, "大和コネクト証券": C.violet, "Coin Check": C.amber, "iDeCo": "#7FA37A" };
// 「日付」列か「H2計／年計」等の集計列かを、値がYYYY-MM-DD形式かどうかで判定する。
function isFireDateCol(v) { return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v); }
// ④口座別内訳の前月比・前年末比：増減額と増減率（比較時点の評価額＝現在額−増減額に対する%）。増加は緑系、減少は赤系。
// 金額（右揃え）と（%）（左揃え）を別々のグリッドセルにして、金額の桁数が違っても「（」の位置が縦に揃うようにする。
function AccountChangeCell({ change, value, yen, cellStyle }) {
  if (change == null) return (<><span className="mono" style={{ ...cellStyle, color: C.textDim, textAlign: "right" }}>—</span><span style={cellStyle} /></>);
  const base = value - change;
  const pct = base > 0 ? (change / base) * 100 : null;
  const color = change > 0 ? C.teal : change < 0 ? C.rust : C.textMuted;
  return (
    <>
      <span className="mono whitespace-nowrap" style={{ ...cellStyle, textAlign: "right", fontVariantNumeric: "tabular-nums", color }}>{change > 0 ? "+" : change < 0 ? "-" : "±"}{yen(Math.abs(change))}</span>
      {/* 比較時点の残高が0（今年から集計した口座の前年末など）は率を出せないため「-」 */}
      <span className="mono whitespace-nowrap text-[10px]" style={{ ...cellStyle, fontVariantNumeric: "tabular-nums", color, paddingRight: 10 }}>{pct != null ? `(${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)` : "(-)"}</span>
    </>
  );
}
// ④口座別内訳・⑦大和コネクト証券の銘柄別：名前・評価額・前月比・前年末比の表と合計行。
// 列：名前｜評価額｜前月比の金額｜（%）｜前年末比の金額｜（%）。各列は最長の値の幅に揃え、金額は右揃え＋等幅数字。
// showYearEnd=false のときは前年末比の列を出さない（口座開設初年など）。showShare のときは評価額の右に全体に占めるシェア（%）を出す。
function ChangeTable({ rows, yen, showYearEnd = true, showShare = false }) {
  const sumOf = (key) => { const vs = rows.map((r) => r[key]).filter((v) => v != null); return vs.length ? vs.reduce((s, v) => s + v, 0) : null; };
  const total = rows.reduce((s, r) => s + r.value, 0);
  const head = { color: C.textDim, textAlign: "right" };
  const top = { borderTop: `1px solid ${C.borderSoft}`, paddingTop: 4 };
  return (
    <div className="text-xs" style={{ maxWidth: "100%", overflowX: "auto", overflowY: "hidden", paddingBottom: 2, display: "grid", gridTemplateColumns: `max-content max-content ${showShare ? "max-content " : ""}${showYearEnd ? "max-content max-content max-content max-content" : "max-content max-content"}`, columnGap: 6, rowGap: 4, alignItems: "center" }}>
      <span />
      <span className="text-[10px]" style={{ ...head, paddingLeft: 10 }}>評価額</span>
      {showShare && <span className="text-[10px]" style={{ ...head, paddingRight: 10 }}>シェア</span>}
      <span className="text-[10px]" style={{ ...head, gridColumn: "span 2", textAlign: "center", paddingLeft: 10 }}>前月比</span>
      {showYearEnd && <span className="text-[10px]" style={{ ...head, gridColumn: "span 2", textAlign: "center", paddingLeft: 10 }}>前年末比</span>}
      {rows.map((r) => (
        <Fragment key={r.key}>
          <span className="flex items-center gap-1.5 whitespace-nowrap" style={{ paddingRight: 10 }} title={r.title ?? r.label}><span style={{ width: 8, height: 8, borderRadius: 2, background: r.color, display: "inline-block", flexShrink: 0 }} /><span className="truncate" style={{ maxWidth: 260 }}>{r.label}</span></span>
          <span className="mono whitespace-nowrap" style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", paddingRight: 10 }}>{yen(r.value)}</span>
          {showShare && <span className="mono whitespace-nowrap" style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", paddingRight: 10, color: C.textMuted }}>{total > 0 ? `${((r.value / total) * 100).toFixed(1)}%` : "—"}</span>}
          <AccountChangeCell change={r.monthChange} value={r.value} yen={yen} />
          {showYearEnd && <AccountChangeCell change={r.yearEndChange} value={r.value} yen={yen} />}
        </Fragment>
      ))}
      {/* 合計行：評価額・前月比・前年末比をそれぞれ合算（値の無い行は除く） */}
      <span className="font-semibold" style={{ ...top, paddingLeft: 14 }}>合計</span>
      <span className="mono whitespace-nowrap font-semibold" style={{ ...top, textAlign: "right", fontVariantNumeric: "tabular-nums", paddingRight: 10 }}>{yen(total)}</span>
      {showShare && <span className="mono whitespace-nowrap" style={{ ...top, textAlign: "right", fontVariantNumeric: "tabular-nums", paddingRight: 10, color: C.textMuted }}>100.0%</span>}
      <AccountChangeCell change={sumOf("monthChange")} value={total} yen={yen} cellStyle={top} />
      {showYearEnd && <AccountChangeCell change={sumOf("yearEndChange")} value={total} yen={yen} cellStyle={top} />}
    </div>
  );
}
// ⑤FIREトライアル用ツールチップ：月次列ではその月の総資産・当月パフォーマンス・取り崩し・超過収益をまとめて
// 表示する（超過収益はグラフ上に系列として描画しないため、Rechartsの既定payloadではなく元データから直接参照
// する）。半期計・年計の集計列（isSummaryCol）では、内訳を持たないため超過収益合計のみを表示する。
// FIREトライアルの時点の値（グラフの上・凡例の上に出す。グラフに重ならないように）。カーソルを合わせた月、無ければ最新の月。
function FireTrialInfoPanel({ p, yen, hovering }) {
  const box = { background: C.panel2, border: `1px solid ${C.borderSoft}`, borderRadius: 4, padding: "6px 10px", fontSize: 11, minHeight: 50 };
  if (!p) return <div style={box} />;
  const signed = (v) => (v == null ? "—" : `${v >= 0 ? "+" : "-"}${yen(Math.abs(v))}`);
  const pct = (v) => (v == null || !Number.isFinite(v) ? "" : `（${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%）`);
  const col = (v) => (v == null ? C.textMuted : v >= 0 ? C.teal : C.rust);
  const head = <span className="mono" style={{ color: C.textMuted, marginRight: 10 }}>{isFireDateCol(p.date) ? fmtDateSlash(p.date) : p.date}{!hovering && <span className="text-[10px]" style={{ color: C.textDim, marginLeft: 6 }}>最新（グラフにカーソルを合わせるとその月を表示）</span>}</span>;
  if (p.isSummaryCol) {
    return <div style={box} className="flex items-center flex-wrap gap-x-4">{head}<span>超過収益合計: <b style={{ color: col(p.summaryExcessReturn) }}>{signed(p.summaryExcessReturn)}</b></span></div>;
  }
  const gap = p.totalAssets != null && p.spFullInvest != null ? p.totalAssets - p.spFullInvest : null;
  return (
    <div style={box} className="mono">
      <div className="flex items-baseline flex-wrap gap-x-4 gap-y-0.5">
        {head}
        <span>総資産: <b>{yen(p.totalAssets)}</b></span>
        <span>前月比: <b style={{ color: col(p.monthChange) }}>{signed(p.monthChange)}</b><span style={{ color: col(p.monthChange) }}>{pct(p.monthChangePct)}</span></span>
        <span>年初比: <b style={{ color: col(p.ytdChange) }}>{signed(p.ytdChange)}</b><span style={{ color: col(p.ytdChange) }}>{pct(p.ytdChangePct)}</span></span>
      </div>
      <div className="flex items-baseline flex-wrap gap-x-4 gap-y-0.5 mt-0.5" style={{ color: C.textMuted }}>
        {p.spFullInvest != null && <span>VOOフルインベストメント: <b style={{ color: C.text }}>{yen(p.spFullInvest)}</b>{gap != null && <span style={{ color: col(gap) }}>（実績{signed(gap)}）</span>}</span>}
        {p.spBase != null && <span style={{ color: C.textDim }}>起点（前月末の総資産−当月の取り崩し）: {yen(p.spBase)}</span>}
        <span>当月パフォーマンス: <b style={{ color: col(p.monthPerformance) }}>{yen(p.monthPerformance)}</b></span>
        <span>取り崩し: <b style={{ color: C.text }}>{yen(p.withdrawal)}</b></span>
        <span>超過収益: <b style={{ color: col(p.excessReturn) }}>{yen(p.excessReturn)}</b></span>
      </div>
    </div>
  );
}
// H2計・年計の金額ラベル。棒と重ならないよう0の線の反対側に置く：プラス（上向きの棒）は棒の下、マイナス（下向きの棒）は棒の上。
// 値がnull（月次列）の場合は何も描画しない。
// stackId共有下ではRechartsのlabel描画に渡るvalueがスタック全体の累積値になってしまうため、propsのvalueは
// 使わず、indexで元データ配列（data.summaryExcessReturn）を直接参照する（月次列ではnullなので確実にスキップできる）。
function FireSummaryBarLabel({ x, y, width, height, index, data, yen }) {
  const value = data?.[index]?.summaryExcessReturn;
  if (value == null) return null;
  const isPos = value >= 0;
  // Rechartsの棒は y が上端・y+height が下端。プラスの棒は下端が0の線、マイナスの棒は上端が0の線
  const top = Math.min(y, y + height), bottom = Math.max(y, y + height);
  const labelY = isPos ? bottom + 12 : top - 6;
  return (
    <text x={x + width / 2} y={labelY} textAnchor="middle" fontSize={10} fontFamily="monospace" fill={isPos ? C.teal : C.rust} fontWeight={700}>
      {isPos ? "+" : "-"}{yen(Math.abs(value))}
    </text>
  );
}
// FIREトライアルチャートで折れ線（左軸）と棒グラフ（右軸）の描画帯が交差しないよう、各軸のdomainを実データより
// 広めに取り、[bandStart, bandEnd]（0=チャート下端, 1=上端）の帯の中だけに実データが収まるよう調整する。
// ⑥将来の計画・実績：投資収支xlsxの「計 画」セクション（年・年齢・総資産（年末）＝計画）と「総資産（時点/年末）」＝実績。
// 金額は大きくなるため、1億円以上は「x.x億」、それ未満は「x万」で表記する。
const fmtOkuMan = (v) => (v == null ? "—" : v === 0 ? "0" : Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(1)}億` : `${Math.round(v / 1e4).toLocaleString()}万`);
// 横軸：年の下に年齢を「（）」で併記する（例：2030 / (55)）
function PlanYearTick({ x, y, payload, ageByYear }) {
  const age = ageByYear.get(payload.value);
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={0} dy={10} textAnchor="middle" fontSize={9} fill={C.textDim} fontFamily="monospace">{payload.value}</text>
      {age != null && <text x={0} y={0} dy={21} textAnchor="middle" fontSize={9} fill={C.textDim} fontFamily="monospace">({age})</text>}
    </g>
  );
}
function PlanTooltipContent({ active, payload, yen }) {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0].payload;
  const diff = p.plan != null && p.actual != null ? p.actual - p.plan : null;
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 11, padding: 8, borderRadius: 4 }}>
      <div className="mono" style={{ marginBottom: 4, color: C.textMuted }}>{p.year}年{p.age != null ? `（${p.age}歳）` : ""}</div>
      <div className="flex items-center gap-1.5"><span style={{ width: 10, height: 2, background: C.amber, display: "inline-block" }} />計画: <b className="mono">{yen(p.plan)}</b></div>
      {p.actual != null && <div className="flex items-center gap-1.5"><span style={{ width: 10, height: 2, background: C.teal, display: "inline-block" }} />実績: <b className="mono">{yen(p.actual)}</b></div>}
      {diff != null && <div className="mono" style={{ color: C.textMuted }}>差: <b style={{ color: diff >= 0 ? C.teal : C.rust }}>{diff >= 0 ? "+" : "-"}{yen(Math.abs(diff))}</b>（達成率 {((p.actual / p.plan) * 100).toFixed(1)}%）</div>}
    </div>
  );
}
function PlanVsActualSection({ planSeries, yen }) {
  const points = useMemo(() => (planSeries ?? []).filter((p) => p.plan != null || p.actual != null), [planSeries]);
  const ageByYear = useMemo(() => new Map(points.map((p) => [p.year, p.age])), [points]);
  const lastActual = useMemo(() => [...points].reverse().find((p) => p.actual != null) ?? null, [points]);
  // 目盛り：最初の年と5の倍数の年（54年分を全部並べると重なるため）
  const ticks = useMemo(() => points.filter((p, i) => i === 0 || p.year % 5 === 0).map((p) => p.year), [points]);
  const first = points[0], last = points[points.length - 1];
  const diff = lastActual?.plan != null ? lastActual.actual - lastActual.plan : null;
  return (
    <div>
      <div className="text-xs font-semibold mb-2">将来の計画・実績{first && last ? `（${first.year}〜${last.year}年）` : ""}</div>
      {points.length ? (
        <>
          <div className="flex items-center gap-3 mb-1 flex-wrap text-[10px]" style={{ color: C.textMuted }}>
            <span className="flex items-center gap-1"><span style={{ width: 10, height: 2, background: C.teal, display: "inline-block" }} />実績（総資産・時点/年末）</span>
            <span className="flex items-center gap-1"><span style={{ width: 10, height: 0, borderTop: `2px dashed ${C.amber}`, display: "inline-block" }} />計画（総資産・年末）</span>
          </div>
          <div style={{ width: "100%", height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
                <XAxis dataKey="year" type="number" domain={[first.year, last.year]} ticks={ticks} height={30} tick={(props) => <PlanYearTick {...props} ageByYear={ageByYear} />} />
                <YAxis tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={fmtOkuMan} width={48} />
                <Tooltip content={(props) => <PlanTooltipContent {...props} yen={yen} />} cursor={{ stroke: C.textDim, strokeWidth: 1 }} />
                {lastActual && <ReferenceLine x={lastActual.year} stroke={C.textDim} strokeDasharray="2 3" label={{ value: "直近実績", position: "insideTopLeft", fill: C.textDim, fontSize: 9 }} />}
                <Line type="monotone" dataKey="plan" name="計画" stroke={C.amber} strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls />
                {/* 実績はnull（未入力の年）で線が途切れる＝入力済みの年まで描画する */}
                <Line type="monotone" dataKey="actual" name="実績" stroke={C.teal} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: C.panel, strokeWidth: 2 }} isAnimationActive={false} connectNulls={false} />
                {lastActual && <ReferenceDot x={lastActual.year} y={lastActual.actual} r={4} fill={C.teal} stroke={C.panel} strokeWidth={2} />}
              </LineChart>
            </ResponsiveContainer>
          </div>
          {lastActual && (
            <div className="mono text-xs mt-2" style={{ color: C.textMuted }}>
              直近実績（{lastActual.year}年{lastActual.age != null ? `・${lastActual.age}歳` : ""}）: 実績 <b style={{ color: C.text }}>{yen(lastActual.actual)}</b>
              {lastActual.plan != null && <> ／ 計画 <b style={{ color: C.text }}>{yen(lastActual.plan)}</b>（差 <b style={{ color: diff >= 0 ? C.teal : C.rust }}>{diff >= 0 ? "+" : "-"}{yen(Math.abs(diff))}</b>・達成率 {((lastActual.actual / lastActual.plan) * 100).toFixed(1)}%）</>}
            </div>
          )}
          <div className="text-[10px] mt-1" style={{ color: C.textDim }}>※横軸は年（下段の括弧内は年齢）。計画は投資収支xlsxの「総資産（年末）」、実績は「総資産（時点/年末）」を入力済みの年まで表示しています。</div>
        </>
      ) : <div className="text-xs" style={{ color: C.textDim }}>{planSeries ? "計画・実績のデータがありません。" : "計画・実績のデータがありません。投資収支xlsxを再アップロードすると表示されます（この機能の追加前に取り込んだデータには含まれていません）。"}</div>}
    </div>
  );
}

// ⑦保有銘柄のチャート（大和コネクト証券）：①評価額の積み上げ（口座開設から）②値動き（騰落率・最大5年）をタブで切り替える。
// 値動きはStooqの日足で代用（投資信託は連動する指数。lib/holdingProxies.ts）。取得した日足はこの端末に1日1回だけ保存し直す。
const PROXY_CACHE_KEY = "holding_proxy_cache_v1";
const PERF_RANGES = [{ key: 1, label: "1年" }, { key: 3, label: "3年" }, { key: 5, label: "5年" }];
function useHoldingProxySeries(names) {
  const [state, setState] = useState({ loading: false, error: "", series: {}, used: {} });
  const namesKey = names.join("|");
  useEffect(() => {
    if (!names.length) return;
    let live = true;
    const today = localYMD();
    const start = (() => { const d = new Date(); d.setFullYear(d.getFullYear() - 5); d.setDate(d.getDate() - 20); return localYMD(d); })();
    let cache = null;
    try { cache = JSON.parse(localStorage.getItem(PROXY_CACHE_KEY) || "null"); } catch { cache = null; }
    if (!cache || cache.fetchedOn !== today || cache.start > start) cache = { fetchedOn: today, start, raw: {} };
    const raw = cache.raw;
    const fetchSym = async (sym) => {
      if (raw[sym]) return raw[sym];
      const r = await fetch(`${STOOQ_HISTORY_API_URL}?s=${encodeURIComponent(sym)}&start_date=${start}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      raw[sym] = Array.isArray(j.values) ? j.values : [];
      return raw[sym];
    };
    (async () => {
      setState((s) => ({ ...s, loading: true, error: "" }));
      const series = {}, used = {};
      let failed = 0;
      for (const name of names) {
        const px = proxyForHolding(name);
        if (!px) continue;
        for (const src of px.sources) {
          try {
            const vals = await fetchSym(src.symbol);
            if (vals.length < 20) continue;
            const fx = src.fx ? await fetchSym("usdjpy") : null;
            const built = buildProxySeries(vals, src, fx);
            if (built.length < 20) continue;
            series[name] = built; used[name] = `${src.label}${src.fx ? "・円換算" : ""}${(src.lev ?? 1) > 1 ? `・日々の値動き×${src.lev}` : ""}`;
            break;
          } catch { failed++; }
        }
      }
      try { localStorage.setItem(PROXY_CACHE_KEY, JSON.stringify(cache)); } catch { /* 容量不足などは無視 */ }
      if (live) setState({ loading: false, error: failed && !Object.keys(series).length ? "値動きのデータを取得できませんでした（Cloudflare Workerを更新したか確認してください）" : "", series, used });
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namesKey]);
  return state;
}
export function HoldingsChartPanel({ snapshots, totals, colorOf, currentNames, yen, purchases = [] }) {
  const [tab, setTab] = useState("stack");
  const [years, setYears] = useState(5);
  const allNames = useMemo(() => [...new Set([...currentNames, ...snapshots.flatMap((s) => Object.keys(s.items))])].sort(), [currentNames, snapshots]);
  const px = useHoldingProxySeries(allNames);
  const color = (n, i) => colorOf.get(n) ?? HOLDING_PALETTE[(i + 3) % HOLDING_PALETTE.length];
  const stack = useMemo(() => stackedHoldingRows(snapshots, totals, (n) => px.series[n] ?? null, BEGINNER_TRIAL.start, purchases), [snapshots, totals, px.series, purchases]);
  const firstShot = stack.rows.find((r) => !r.estimated)?.date ?? null;
  const perfStart = useMemo(() => { const d = new Date(); d.setFullYear(d.getFullYear() - years); return localYMD(d); }, [years]);
  const perfNames = currentNames.filter((n) => px.series[n]);
  const perf = useMemo(() => {
    const rows = performanceRows(Object.fromEntries(perfNames.map((n) => [n, px.series[n]])), perfStart);
    // 日足は多いので、3年以上は各週の最後の日だけに間引く
    if (years < 3) return rows;
    const weekOf = (d) => { const t = new Date(`${d}T00:00:00`); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return localYMD(t); };
    return rows.filter((r, i) => i === rows.length - 1 || weekOf(String(rows[i + 1].date)) !== weekOf(String(r.date)));
  }, [perfNames.join("|"), px.series, perfStart, years]); // eslint-disable-line react-hooks/exhaustive-deps
  const tabBtn = (on) => ({ background: on ? C.teal : "transparent", color: on ? C.bg : C.textMuted, border: `1px solid ${on ? C.teal : C.borderSoft}`, borderRadius: 6, padding: "2px 10px", fontSize: 11, cursor: "pointer", fontWeight: on ? 700 : 400 });
  return (
    <div className="mt-4">
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <span className="text-xs" style={{ color: C.textMuted }}>保有銘柄のチャート</span>
        <button style={tabBtn(tab === "stack")} onClick={() => setTab("stack")}>評価額の推移（積み上げ）</button>
        <button style={tabBtn(tab === "perf")} onClick={() => setTab("perf")}>値動き（騰落率）</button>
        {tab === "perf" && <span className="flex items-center gap-1 ml-2">{PERF_RANGES.map((r) => <button key={r.key} style={tabBtn(years === r.key)} onClick={() => setYears(r.key)}>{r.label}</button>)}</span>}
        {px.loading && <span className="text-[10px]" style={{ color: C.textDim }}>値動きのデータを取得中…</span>}
      </div>
      {px.error && <div className="text-[10px] mb-1" style={{ color: C.amber }}>{px.error}</div>}
      {tab === "stack" ? (
        stack.rows.length ? (
          <>
            <div style={{ width: "100%", height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={stack.rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
                  <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={fmtYm} />
                  <YAxis tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={fmtOkuMan} width={48} />
                  <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 11 }}
                    labelFormatter={(v, p) => `${fmtDateSlash(v)}${p?.[0]?.payload?.estimated ? "（推計）" : "（スクショ）"}　合計 ${yen(p?.[0]?.payload?.total)}`}
                    formatter={(v, n) => [yen(v), n]} itemSorter={(it) => -(it.value ?? 0)} />
                  {firstShot && stack.rows.some((r) => r.estimated && r.date < firstShot) && <ReferenceLine x={firstShot} stroke={C.textMuted} strokeDasharray="2 3" label={{ value: "ここからスクショの実績", position: "insideTopRight", fill: C.textMuted, fontSize: 9 }} />}
                  {stack.names.map((n, i) => <Area key={n} type="monotone" dataKey={n} name={n} stackId="1" stroke={color(n, i)} fill={color(n, i)} fillOpacity={0.55} isAnimationActive={false} />)}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="text-[10px] mt-1" style={{ color: C.textDim }}>※スクショを取り込んだ日（と2026/1/10の最初の買い付け）は実際の銘柄別評価額です。それ以外の月は、近いスクショの銘柄構成（とその後の毎月の買い付け）を各銘柄の値動き（下の代用データ）で動かし、合計を投資収支xlsxのその月の評価額に合わせた推計です。毎月スクショを取り込むと、その月から実績に置き換わります。</div>
          </>
        ) : <div className="text-xs" style={{ color: C.textDim }}>スクショの取り込みがまだありません。</div>
      ) : (
        perf.length ? (
          <>
            <div style={{ width: "100%", height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={perf} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
                  <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={fmtYm} minTickGap={24} />
                  <YAxis tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={(v) => `${v > 0 ? "+" : ""}${Math.round(v)}%`} width={48} />
                  <ReferenceLine y={0} stroke={C.textMuted} />
                  <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 11 }} labelFormatter={(v) => fmtDateSlash(v)}
                    formatter={(v, n) => [`${v > 0 ? "+" : ""}${Number(v).toFixed(1)}%`, n]} itemSorter={(it) => -(it.value ?? 0)} />
                  {perfNames.map((n, i) => <Line key={n} type="monotone" dataKey={n} name={n} stroke={color(n, i)} strokeWidth={1.6} dot={false} isAnimationActive={false} connectNulls />)}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="text-[10px] mt-1 leading-relaxed" style={{ color: C.textDim }}>
              ※{years}年前を0%とした値動きです（データが{years}年分無い銘柄は、データのある最初の日を0%にしています）。投資信託は基準価額の代わりに連動する指数で描いています（信託報酬・配当の扱い・為替の時刻の違いで実際とは少しずれます）。
              <div className="mt-0.5">{perfNames.map((n) => `${n}：${px.used[n]}`).join("／")}</div>
              {currentNames.some((n) => !px.series[n]) && !px.loading && <div className="mt-0.5" style={{ color: C.amber }}>値動きのデータが無い銘柄：{currentNames.filter((n) => !px.series[n]).join("、")}</div>}
            </div>
          </>
        ) : <div className="text-xs" style={{ color: C.textDim }}>{px.loading ? "値動きのデータを取得中です…" : "値動きのデータがありません。"}</div>
      )}
    </div>
  );
}

// ⑦初心者トライアル：大和コネクト証券で2026年1月に開始した積立投資（初期40万円・毎月5万円・6/12月は+20万円）。目標は評価額1,000万円。
const BEGINNER_TRIAL = { start: "2026-01-01", goal: 10_000_000, brokerKey: "daiwa", owner: "大和コネクト証券", accountLabel: "大和コネクト証券" };
// 銘柄の色：名前順で固定（評価額の順位が変わっても色が入れ替わらないように）
const HOLDING_PALETTE = [C.teal, C.blue, C.violet, C.amber, "#7FA37A", "#BE7A63", "#C77FB0", "#4FA0A6", "#A3A24B", C.rust];
const fmtYm = (iso) => { const [y, m] = String(iso).split("-").map(Number); return `${y}/${m}`; };
function BeginnerTrialSection({ data, holdings, holdingsAsOf, brokerHoldingHistory, brokerSummaries, yen }) {
  // 現在の保有銘柄（大和コネクト証券のスクショ取込）
  const daiwaHoldings = useMemo(() => holdings.filter((h) => h.broker === BEGINNER_TRIAL.brokerKey && h.amount > 0), [holdings]);
  const shotSummary = brokerSummaries[BEGINNER_TRIAL.brokerKey] ?? null;
  const asOf = shotSummary?.asOf || holdingsAsOf[BEGINNER_TRIAL.owner] || (shotSummary ? localYMD(new Date(shotSummary.importedAt)) : localYMD());
  // スクショ側の値：評価額＝保有銘柄の合計（円グラフと同じ）、元本＝評価額−評価損益（画面に評価損益が無ければ取得金額、どちらも無ければnull）
  const shot = useMemo(() => {
    if (!daiwaHoldings.length) return null;
    const value = daiwaHoldings.reduce((s, h) => s + h.amount, 0);
    const principal = shotSummary?.unrealizedPl != null ? value - shotSummary.unrealizedPl : (shotSummary?.costBasis ?? null);
    return { asOf, importedAt: shotSummary?.importedAt ?? "", value, principal };
  }, [daiwaHoldings, shotSummary, asOf]);
  // 推移：Excelの「大和コネクト証券」セクションの元本・資産評価額（古いデータは評価額だけ口座別内訳から補う）に、
  // スクショの方が新しい時点ならその値を当月分として反映（lib/investmentPerformance の resolveBeginnerTrial）
  const resolved = useMemo(() => {
    const src = data.beginnerTrial?.length
      ? data.beginnerTrial
      : (data.accountSeries ?? []).map((p) => ({ date: p.date, principal: null, value: p.accounts[BEGINNER_TRIAL.accountLabel] ?? null }));
    const excel = src.filter((p) => p.date >= BEGINNER_TRIAL.start && (p.principal != null || p.value != null));
    return resolveBeginnerTrial(excel, data.parsedAt ?? null, shot);
  }, [data, shot]);
  const points = resolved.points;
  const latest = resolved.latest;
  const latestPrincipal = latest?.principal ?? [...points].reverse().find((p) => p.principal != null)?.principal ?? null;
  const rate = latest?.value != null ? (latest.value / BEGINNER_TRIAL.goal) * 100 : null;
  // 縦軸：元本・評価額の実データに合わせて自動。目標1,000万円は近づいたときだけ表示
  const axis = useMemo(() => trialAxis(points.flatMap((p) => [p.value, p.principal]).filter((v) => v != null), BEGINNER_TRIAL.goal), [points]);
  const sourceLabel = latest ? `${fmtDateSlash(latest.date)} 時点・${latest.source === "screenshot" ? "スクショ取込" : "投資収支xlsx"}` : "";
  const showYearEnd = Number(asOf.slice(0, 4)) >= 2027;
  // 銘柄別評価額の取り込み履歴＋最初の買い付け（2026/1/10・ブログのスクショから転記。lib/beginnerTrialSeed.ts）
  const daiwaSnapshots = useMemo(() => withInitialSnapshot(brokerHoldingHistory?.[BEGINNER_TRIAL.brokerKey] ?? []), [brokerHoldingHistory]);
  // 買い付けの記録：これまでの分（lib/beginnerTrialSeed.ts）＋動画作成（週次レポート）で購入画面のスクショから読み取った分（trial_purchases）
  const [storedPurchases, setStoredPurchases] = useState([]);
  useEffect(() => { storage.get("trial_purchases").then((r) => setStoredPurchases(r?.value ? JSON.parse(r.value) : [])).catch(() => {}); }, []);
  const daiwaPurchases = useMemo(() => purchasesMatched(daiwaSnapshots, storedPurchases), [daiwaSnapshots, storedPurchases]);
  // 積み上げグラフの月ごとの合計：投資収支xlsxの評価額＋口座画面の内訳が分かっている時点（同じ日ならそちらを優先）
  const daiwaTotals = useMemo(() => {
    const cps = checkpointsMatched(daiwaSnapshots);
    return [...points.filter((p) => !cps.some((c) => c.date === p.date)).map((p) => ({ date: p.date, value: p.value })), ...cps].sort((a, b) => a.date.localeCompare(b.date));
  }, [points, daiwaSnapshots]);
  const holdingColorOf = useMemo(() => new Map([...daiwaHoldings].map((h) => h.name).sort().map((n, i) => [n, HOLDING_PALETTE[i % HOLDING_PALETTE.length]])), [daiwaHoldings]);
  const holdingRows = useMemo(() => {
    const changes = holdingChanges(brokerHoldingHistory, BEGINNER_TRIAL.brokerKey, asOf, daiwaHoldings);
    const colorOf = holdingColorOf;
    return [...daiwaHoldings].sort((a, b) => b.amount - a.amount).map((h) => ({ key: h.id ?? h.name, label: h.name, color: colorOf.get(h.name), value: h.amount, ...changes[h.name] }));
  }, [daiwaHoldings, brokerHoldingHistory, asOf, holdingColorOf]);

  return (
    <div>
      <div className="text-xs font-semibold mb-2">初心者トライアル（大和コネクト証券・2026年1月〜）</div>
      <div className="text-[10px] mb-2" style={{ color: C.textDim }}>初期投資40万円・毎月5万円の積立（6月・12月はボーナスで各+20万円）／目標：評価額1,000万円</div>
      {points.length ? (
        <>
          <div className="text-[10px] mb-1" style={{ color: C.textDim }}>最新値：{sourceLabel}{resolved.principalCarriedFrom ? `（元本は${fmtDateSlash(resolved.principalCarriedFrom)}時点の投資収支xlsxの値）` : ""}</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mono text-xs mb-2">
            <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>評価額<div className="text-sm font-bold">{yen(latest?.value)}</div></div>
            <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>元本<div className="text-sm font-bold">{yen(latestPrincipal)}</div></div>
            <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>評価損益<div className="text-sm font-bold" style={{ color: latest?.value != null && latestPrincipal != null ? (latest.value - latestPrincipal >= 0 ? C.teal : C.rust) : C.text }}>{latest?.value != null && latestPrincipal != null ? `${latest.value - latestPrincipal >= 0 ? "+" : "-"}${yen(Math.abs(latest.value - latestPrincipal))}` : "—"}</div></div>
            <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>
              目標達成率（評価額÷1,000万円）
              <div className="text-sm font-bold">{rate != null ? `${rate.toFixed(1)}%` : "—"}</div>
              <div className="h-1.5 rounded-full mt-1" style={{ background: C.borderSoft }}><div className="h-1.5 rounded-full" style={{ width: `${Math.min(100, rate ?? 0)}%`, background: C.teal }} /></div>
            </div>
          </div>
          <div className="flex items-center gap-3 mb-1 flex-wrap text-[10px]" style={{ color: C.textMuted }}>
            <span className="flex items-center gap-1"><span style={{ width: 10, height: 2, background: C.teal, display: "inline-block" }} />評価額</span>
            <span className="flex items-center gap-1"><span style={{ width: 10, height: 0, borderTop: `2px dashed ${C.amber}`, display: "inline-block" }} />元本</span>
            {axis.showGoal && <span className="flex items-center gap-1"><span style={{ width: 10, height: 0, borderTop: `1px dotted ${C.textMuted}`, display: "inline-block" }} />目標 1,000万円</span>}
          </div>
          <div style={{ width: "100%", height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
                <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={fmtYm} />
                <YAxis domain={axis.domain} ticks={axis.ticks} tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={fmtOkuMan} width={48} />
                <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 11 }} labelFormatter={(v) => fmtDateSlash(v)} formatter={(v, n) => [yen(v), n]} />
                {axis.showGoal && <ReferenceLine y={BEGINNER_TRIAL.goal} stroke={C.textMuted} strokeDasharray="2 3" label={{ value: `目標 1,000万円（達成率 ${rate != null ? rate.toFixed(1) : "—"}%）`, position: "insideTopLeft", fill: C.textMuted, fontSize: 10 }} />}
                <Line type="monotone" dataKey="principal" name="元本" stroke={C.amber} strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls />
                <Line type="monotone" dataKey="value" name="評価額" stroke={C.teal} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: C.panel, strokeWidth: 2 }} isAnimationActive={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="text-[10px] mt-1" style={{ color: C.textDim }}>※縦軸は元本・評価額の範囲に合わせて自動で調整します。目標1,000万円のラインは評価額が近づくと表示されます。投資収支xlsxより新しい時点の大和コネクト証券のスクショを登録すると、その値を最新値（当月分）として表示します。</div>
          {!data.beginnerTrial && <div className="text-[10px] mt-1" style={{ color: C.amber }}>※元本の推移は、投資収支xlsxを再アップロードすると表示されます（この機能の追加前に取り込んだデータには含まれていません）。</div>}
        </>
      ) : <div className="text-xs" style={{ color: C.textDim }}>2026年1月以降の大和コネクト証券のデータがありません。</div>}

      <div className="text-xs mt-4 mb-2" style={{ color: C.textMuted }}>大和コネクト証券の保有銘柄（{fmtDateSlash(asOf)} 時点・スクショ取込）</div>
      {holdingRows.length ? (
        <>
          <div className="flex items-center gap-4 flex-wrap">
            <div style={{ width: 140, height: 140 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={holdingRows} dataKey="value" nameKey="label" innerRadius="55%" outerRadius="88%" paddingAngle={2} stroke={C.panel} strokeWidth={2} isAnimationActive={false}>{holdingRows.map((r) => <Cell key={r.key} fill={r.color} />)}</Pie><Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 12 }} itemStyle={{ color: C.text }} labelStyle={{ color: C.textMuted }} formatter={(v, n) => [yen(v), n]} /></PieChart>
              </ResponsiveContainer>
            </div>
            <ChangeTable rows={holdingRows} yen={yen} showYearEnd={showYearEnd} showShare />
          </div>
          <div className="text-[10px] mt-2" style={{ color: C.textDim }}>※銘柄ごとの前月比は、前の月に取り込んだスクショとの差です（前の月の取り込みが無い場合は「—」）。前年末比は口座開設初年のため2027年から表示します。</div>
        </>
      ) : <div className="text-xs" style={{ color: C.textDim }}>大和コネクト証券の保有銘柄がまだ登録されていません。「データ入力」→「証券会社スクショ取込」で大和コネクト証券のスクショを取り込むと表示されます。</div>}
      {holdingRows.length > 0 && <HoldingsChartPanel snapshots={daiwaSnapshots} purchases={daiwaPurchases} totals={daiwaTotals} colorOf={holdingColorOf} currentNames={holdingRows.map((r) => r.label)} yen={yen} />}
    </div>
  );
}

function computeBandDomain(dataMin, dataMax, bandStart, bandEnd) {
  let range = dataMax - dataMin;
  if (!(range > 0)) range = Math.max(Math.abs(dataMax), Math.abs(dataMin), 1) * 0.2 || 1;
  const span = range / (bandEnd - bandStart);
  const domainMin = dataMin - bandStart * span;
  const domainMax = domainMin + span;
  return [domainMin, domainMax];
}
// 投資収支Excelのパフォーマンス指標（「TOTAL指標」シートが正本。lib/totalMetrics.ts）。
const TWR_HELP = "TWR＝入金・出金のタイミングと金額の影響を取り除いた、運用そのものの成績。指数やファンドとの比較に使う";
const XIRR_HELP = "XIRR＝入金額・日付を考慮した、実際に投じたお金の年率リターン。資金が大きい時期の成績が効く";
const LEGACY_METRICS_NOTE = "旧形式のため、追加投資の影響を除去した指標（TWR/XIRR）は算出されません";
// 指標名の横のⓘ。クリック（タップ）でヘルプ文を吹き出し表示する（スマホでも読めるようホバーではなくクリック）。
function HelpTip({ text }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("touchstart", close); };
  }, [open]);
  return (
    <span ref={ref} className="relative inline-flex align-middle">
      <button type="button" onClick={() => setOpen((v) => !v)} title={text} className="inline-flex" style={{ background: "transparent", border: "none", cursor: "pointer", padding: 0, color: open ? C.text : C.textDim }}><Info size={11} /></button>
      {open && <span className="absolute z-50 rounded-md p-2 text-[11px] leading-relaxed" style={{ top: "calc(100% + 4px)", left: 0, width: 260, maxWidth: "70vw", background: C.panel2, border: `1px solid ${C.border}`, color: C.textMuted, boxShadow: "0 6px 20px rgba(0,0,0,0.45)", whiteSpace: "normal", fontFamily: "inherit" }}>{text}</span>}
    </span>
  );
}
const tmYen = (v) => (v == null || !Number.isFinite(v) ? "—" : `¥${Math.round(v).toLocaleString()}`);
const pctColor = (v) => (v == null || !Number.isFinite(v) ? C.textMuted : v >= 0 ? C.teal : C.rust);
// ① サマリー（TOTAL指標シートあり）：主指標TWR・副指標XIRRを並べ、累積TWR・総資産・元本・トータル損益、参考指標を添える。
function TotalMetricsCards({ tm }) {
  const s = tm.summary;
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[10px]" style={{ color: C.textDim }}>基準日 {s.latestDate ? fmtDateSlash(s.latestDate) : "—"}・運用期間 {s.periodYears != null && Number.isFinite(s.periodYears) ? `${s.periodYears.toFixed(2)}年` : "—"}（TOTAL指標シート）</div>
      <div className="grid grid-cols-2 gap-2 mono">
        <div className="rounded px-3 py-2" style={{ background: C.panel2, border: `1px solid ${C.teal}55` }}>
          <div className="text-[11px] flex items-center gap-1" style={{ color: C.textMuted }}>年率リターン（TWR）<span className="text-[9px] px-1 rounded" style={{ color: C.bg, background: C.teal }}>主指標</span><HelpTip text={TWR_HELP} /></div>
          <div className="text-xl font-bold" style={{ color: pctColor(s.annualTwr) }}>{formatPct(s.annualTwr, 2)}</div>
          <div className="text-[10px]" style={{ color: C.textDim }}>運用成績そのもの</div>
        </div>
        <div className="rounded px-3 py-2" style={{ background: C.panel2 }}>
          <div className="text-[11px] flex items-center gap-1" style={{ color: C.textMuted }}>年率リターン（XIRR）<span className="text-[9px] px-1 rounded" style={{ color: C.textMuted, border: `1px solid ${C.borderSoft}` }}>副指標</span><HelpTip text={XIRR_HELP} /></div>
          <div className="text-xl font-bold" style={{ color: pctColor(s.annualXirr) }}>{formatPct(s.annualXirr, 2)}</div>
          <div className="text-[10px]" style={{ color: C.textDim }}>お金の実際の増え方</div>
        </div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mono text-xs">
        <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}><span className="flex items-center gap-1">累積リターン（TWR）<HelpTip text={TWR_HELP} /></span><div className="text-sm font-bold" style={{ color: pctColor(s.cumulativeTwr) }}>{formatPct(s.cumulativeTwr, 1, true)}</div></div>
        <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>総資産<div className="text-sm font-bold">{tmYen(s.totalAssets)}</div></div>
        <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>元本（累計純入金）<div className="text-sm font-bold">{tmYen(s.principal)}</div></div>
        <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>トータル損益<div className="text-sm font-bold" style={{ color: pctColor(s.totalPnl) }}>{tmYen(s.totalPnl)}</div></div>
      </div>
      <div className="text-[10px] leading-relaxed" style={{ color: C.textDim }}>
        参考：年率リターン（修正ディーツ）{formatPct(s.annualModifiedDietz, 2)}
        ／単純損益率 {formatPct(s.simpleReturn, 1, true)}（損益÷元本。入金のタイミングを考慮しないため、成績の比較には非推奨）
      </div>
    </div>
  );
}
// 暦年別リターン（TWR）の表。年 → 元本投入 → 年間リターン（TWR）→ 年間損益 → VOO（比較用）。
// 元本投入＝TOTAL指標の累計純入金の年末時点の前年差、VOO＝VOO換算系列（旧SP500データ統合済み）の暦年TWR。
// 最新年のVOOはポートフォリオの最新日（YTD）までで揃える。
function CalendarYearTable({ tm, benchmark = [], startYear = null, endYear = null }) {
  const years = useMemo(() => (tm?.calendarYears ?? []).filter((y) => (startYear == null || y.year >= startYear) && (endYear == null || y.year <= endYear)), [tm, startYear, endYear]);
  const yearList = useMemo(() => (years ?? []).map((y) => y.year), [years]);
  const deposits = useMemo(() => calendarYearPrincipalChanges(tm?.series ?? [], yearList), [tm, yearList]);
  const endIso = tm?.summary?.latestDate ?? tm?.series?.[tm.series.length - 1]?.date ?? null;
  const vooTwr = useMemo(() => calendarYearPriceTwr(benchmark, yearList, endIso), [benchmark, yearList, endIso]);
  const mdd = useMemo(() => calendarYearTwrMdd(tm?.series ?? [], yearList), [tm, yearList]);
  if (!years?.length) return <div className="text-xs" style={{ color: C.textDim }}>暦年別リターンのデータがありません。</div>;
  const th = "text-right font-normal py-1 pl-1 sm:pl-2 align-bottom leading-tight";
  return (
    <div className="overflow-x-auto">
      <table className="mono text-[10px] sm:text-xs w-full" style={{ borderCollapse: "collapse", maxWidth: 760 }}>
        <thead><tr style={{ color: C.textDim, borderBottom: `1px solid ${C.borderSoft}` }}>
          <th className="text-left font-normal py-1 align-bottom">年</th>
          <th className={th}><span className="whitespace-nowrap">総資産</span><wbr /><span className="whitespace-nowrap">（年末）</span></th>
          <th className={th}>元本投入</th>
          <th className={th}><span className="whitespace-nowrap">年間リターン</span><wbr /><span className="whitespace-nowrap">（TWR）</span></th>
          <th className={th}>年間損益</th>
          <th className={th}>年MDD</th>
          <th className={th} style={{ borderLeft: `1px solid ${C.borderSoft}` }}>VOO<br /><span className="text-[9px] whitespace-nowrap">比較用</span></th>
        </tr></thead>
        <tbody>
          {years.map((y) => {
            const dep = deposits.get(y.year);
            const voo = vooTwr.get(y.year);
            const yearMdd = mdd.get(y.year);
            return (
              <tr key={y.year} style={{ borderBottom: `1px solid ${C.borderSoft}` }}>
                <td className="py-1 whitespace-nowrap">{y.year}{y.note && /YTD/i.test(y.note) && <span className="ml-1 text-[9px]" style={{ color: C.textDim }}>YTD</span>}</td>
                <td className="py-1 pl-1 sm:pl-2 text-right whitespace-nowrap">{tmYen(y.yearEndAssets)}</td>
                <td className="py-1 pl-1 sm:pl-2 text-right whitespace-nowrap" style={{ color: dep == null || Math.round(dep) === 0 ? C.textDim : pctColor(dep) }}>{dep == null || Math.round(dep) === 0 ? "—" : tmYen(dep)}</td>
                <td className="py-1 pl-1 sm:pl-2 text-right font-bold whitespace-nowrap" style={{ color: pctColor(y.twr) }}>{formatPct(y.twr, 1, true)}</td>
                <td className="py-1 pl-1 sm:pl-2 text-right whitespace-nowrap" style={{ color: pctColor(y.pnl) }}>{tmYen(y.pnl)}</td>
                <td className="py-1 pl-1 sm:pl-2 text-right whitespace-nowrap" style={{ color: pctColor(yearMdd) }}>{formatPct(yearMdd, 1)}</td>
                <td className="py-1 pl-1 sm:pl-2 text-right whitespace-nowrap" style={{ color: pctColor(voo), borderLeft: `1px solid ${C.borderSoft}` }}>{formatPct(voo, 1, true)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
// 総資産・元本（累計純入金）の推移（左軸）と、TWR指数（開始=1.0、右軸）。TWR指数は入金の影響を除いた運用成績の基準線。
function TotalMetricsChart({ series, twrLabel = "TWR指数（開始=1.0・右軸）" }) {
  const data = series.filter((p) => p.totalAssets != null || p.principal != null);
  if (!data.length) return <div className="text-xs" style={{ color: C.textDim }}>時系列のデータがありません。</div>;
  // 凡例（③ベンチマーク比較と同じ線見本の形式）。TWR指数は点線・右軸。
  const legend = [
    { label: "総資産", color: C.teal, style: { height: 2, background: C.teal } },
    { label: "元本（累計純入金）", color: C.amber, style: { height: 2, background: C.amber } },
    { label: twrLabel, color: C.violet, style: { borderTop: `2px dashed ${C.violet}` } },
  ];
  return (
    <>
    <div className="flex items-center gap-3 mb-1 flex-wrap text-[10px]" style={{ color: C.textMuted }}>
      {legend.map((l) => (<span key={l.label} className="flex items-center gap-1"><span style={{ width: 14, display: "inline-block", ...l.style }} />{l.label}</span>))}
    </div>
    <div style={{ width: "100%", height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
          <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={(v) => fmtDateSlash(v)} minTickGap={40} />
          <YAxis yAxisId="yen" tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={(v) => `${Math.round(v / 10000).toLocaleString()}万`} width={56} />
          <YAxis yAxisId="twr" orientation="right" tick={{ fontSize: 9, fill: C.violet }} tickFormatter={(v) => v.toFixed(1)} width={36} />
          <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 11 }} labelFormatter={(v) => fmtDateSlash(v)} formatter={(v, n) => [n === "TWR指数" ? Number(v).toFixed(4) : tmYen(v), n]} />
          <Line yAxisId="yen" type="monotone" dataKey="totalAssets" name="総資産" stroke={C.teal} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
          <Line yAxisId="yen" type="stepAfter" dataKey="principal" name="元本（累計純入金）" stroke={C.amber} strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
          <Line yAxisId="twr" type="monotone" dataKey="twrIndex" name="TWR指数" stroke={C.violet} strokeWidth={1.3} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
    </>
  );
}
// ⑧トレード損益ランキング：楽天証券の取引履歴CSV（日本株・米国株・投資信託）を取り込み、銘柄ごとの実現損益を上位・下位で表示する（lib/tradeHistory.ts）。
// 取り込みは差分のみ（保存済みと同じ取引はスキップ）。損益は移動平均法、信用は返済時の決済損益、入庫・出庫は損益対象外。
const TRADE_KIND_COLOR = { JP: C.rust, US: C.blue, INVST: C.violet };
function TradeRankingSection({ history, onSave, onReset }) {
  const trades = history?.trades ?? [];
  const [importMsgs, setImportMsgs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [periodType, setPeriodType] = useState("all");
  const [periodValue, setPeriodValue] = useState("");
  const [kind, setKind] = useState("all");
  const [tradeType, setTradeType] = useState("all");
  const events = useMemo(() => computeRealizedEvents(trades), [trades]);
  const opts = useMemo(() => periodOptions(events), [events]);
  const valueOptions = periodType === "year" ? opts.years : periodType === "month" ? opts.months : [];
  const effectiveValue = valueOptions.includes(periodValue) ? periodValue : valueOptions[0] ?? "";
  const period = periodType === "all" || !effectiveValue ? { type: "all" } : { type: periodType, value: effectiveValue };
  const rows = useMemo(() => aggregateRanking(events, trades, { period, kind, tradeType }), [events, trades, period.type, period.value, kind, tradeType]);
  const { top, bottom } = useMemo(() => splitRanking(rows, 10), [rows]);
  const total = rows.reduce((sum, r) => sum + r.pnl, 0);
  const counts = useMemo(() => { const c = { JP: 0, US: 0, INVST: 0 }; for (const t of trades) c[t.kind]++; return c; }, [trades]);
  const dateRange = trades.length ? [trades.reduce((m, t) => (t.date < m ? t.date : m), trades[0].date), trades.reduce((m, t) => (t.date > m ? t.date : m), trades[0].date)] : null;

  const handleFiles = async (e) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    let current = trades;
    const msgs = [];
    for (const file of files) {
      try {
        const res = parseTradeCsv(decodeCp932(await file.arrayBuffer()));
        if (res.error) { msgs.push({ ok: false, text: `${file.name}：${res.error}` }); continue; }
        const m = mergeTrades(current, res.trades);
        current = m.trades;
        msgs.push({ ok: true, text: `${TRADE_KIND_LABEL[res.kind]}（${file.name}）：${m.added.toLocaleString()}件の取引を新規追加しました（重複${m.skipped.toLocaleString()}件はスキップ）${res.unknownRows ? `。売買の種類を判別できない${res.unknownRows}行は集計対象外` : ""}` });
      } catch (err) {
        msgs.push({ ok: false, text: `${file.name}：読み込みに失敗しました（${err?.message ?? err}）` });
      }
    }
    if (current !== trades) onSave({ ...(history ?? emptyTradeHistory()), trades: current, updatedAt: new Date().toISOString() });
    setImportMsgs(msgs);
    setBusy(false);
  };

  const yenSigned = (v) => `${v < 0 ? "-" : v > 0 ? "+" : ""}¥${Math.abs(Math.round(v)).toLocaleString()}`;
  const sel = { background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, padding: "2px 6px", cursor: "pointer" };
  const RankTable = ({ title, list, color }) => (
    <div className="min-w-0">
      <div className="text-[11px] mb-1 font-semibold" style={{ color }}>{title}</div>
      {list.length ? (
        <table className="mono text-[11px] w-full" style={{ borderCollapse: "collapse" }}>
          <thead><tr style={{ color: C.textDim, borderBottom: `1px solid ${C.borderSoft}` }}><th className="text-left font-normal py-1 w-6">#</th><th className="text-left font-normal py-1">銘柄</th><th className="text-left font-normal py-1">種別</th><th className="text-right font-normal py-1">実現損益</th><th className="text-right font-normal py-1">取引</th></tr></thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={`${r.kind}|${r.symbol}`} style={{ borderBottom: `1px solid ${C.borderSoft}` }}>
                <td className="py-1" style={{ color: C.textDim }}>{i + 1}</td>
                <td className="py-1 pr-2" style={{ maxWidth: 220 }}>
                  <div className="truncate" title={r.kind === "INVST" ? r.name : `${r.symbol} ${r.name}`}>{r.kind !== "INVST" && <b className="mr-1">{r.symbol}</b>}{r.name}{r.unknownBasis && <span title="取得価額が分からない株（買付履歴の無い入庫分など）の売却を含みます" style={{ color: C.amber }}> ※</span>}</div>
                </td>
                <td className="py-1"><span className="text-[9px] px-1 rounded" style={{ color: TRADE_KIND_COLOR[r.kind], border: `1px solid ${TRADE_KIND_COLOR[r.kind]}66` }}>{TRADE_KIND_LABEL[r.kind]}</span></td>
                <td className="py-1 text-right font-bold" style={{ color: r.pnl >= 0 ? C.teal : C.rust }}>{yenSigned(r.pnl)}</td>
                <td className="py-1 text-right" style={{ color: C.textMuted }}>{r.tradeCount}件</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <div className="text-[11px]" style={{ color: C.textDim }}>該当する銘柄がありません。</div>}
    </div>
  );

  return (
    <div>
      <div className="text-xs font-semibold mb-2">トレード損益ランキング（楽天証券の取引履歴）</div>
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <label className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded cursor-pointer" style={{ background: C.teal, color: C.bg, fontWeight: 700, opacity: busy ? 0.6 : 1 }}>
          <Upload size={13} /> 取引履歴CSVを選択（日本株・米国株・投資信託、複数可）
          <input type="file" accept=".csv,text/csv" multiple className="hidden" onChange={handleFiles} disabled={busy} />
        </label>
        {trades.length > 0 && (
          <span className="text-[10px]" style={{ color: C.textDim }}>
            保存済み：日本株{counts.JP.toLocaleString()}件・米国株{counts.US.toLocaleString()}件・投資信託{counts.INVST.toLocaleString()}件{dateRange && `（${fmtDateSlash(dateRange[0])}〜${fmtDateSlash(dateRange[1])}）`}
            <button onClick={() => { if (window.confirm("取り込んだ取引履歴をすべて削除しますか？")) { onReset(); setImportMsgs([]); } }} className="ml-2 underline" style={{ color: C.rust, background: "transparent", border: "none", cursor: "pointer" }}>削除</button>
          </span>
        )}
      </div>
      {importMsgs.length > 0 && (
        <div className="rounded px-3 py-2 mb-2 text-xs" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
          {importMsgs.map((m, i) => <div key={i} style={{ color: m.ok ? C.teal : C.rust }}>・{m.text}</div>)}
        </div>
      )}
      {!trades.length ? (
        <div className="text-xs" style={{ color: C.textDim }}>楽天証券の「取引履歴」からダウンロードしたCSV（tradehistory(JP)／(US)／(INVST)）を選択してください。2回目以降は新しい取引だけが追加されます。</div>
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap mb-2 text-[11px]" style={{ color: C.textMuted }}>
            <span>期間</span>
            <select value={periodType} onChange={(e) => setPeriodType(e.target.value)} className="rounded mono" style={sel}><option value="all">全期間</option><option value="year">年単位</option><option value="month">月単位</option></select>
            {periodType !== "all" && (
              <select value={effectiveValue} onChange={(e) => setPeriodValue(e.target.value)} className="rounded mono" style={sel}>
                {valueOptions.map((v) => <option key={v} value={v}>{periodType === "year" ? `${v}年` : `${v.slice(0, 4)}年${Number(v.slice(5))}月`}</option>)}
              </select>
            )}
            <span className="ml-2">商品</span>
            <select value={kind} onChange={(e) => setKind(e.target.value)} className="rounded" style={sel}><option value="all">全て</option><option value="JP">日本株</option><option value="US">米国株</option><option value="INVST">投資信託</option></select>
            <span className="ml-2">取引</span>
            <select value={tradeType} onChange={(e) => setTradeType(e.target.value)} className="rounded" style={sel}><option value="all">全て</option><option value="cash">現物</option><option value="margin">信用</option></select>
          </div>
          <div className="mono text-xs mb-2" style={{ color: C.textMuted }}>
            実現損益の合計：<b style={{ color: total >= 0 ? C.teal : C.rust }}>{yenSigned(total)}</b>（{rows.length}銘柄・利益{rows.filter((r) => r.pnl > 0).length}・損失{rows.filter((r) => r.pnl < 0).length}）
          </div>
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
            <RankTable title="損益の良かった銘柄（上位10）" list={top} color={C.teal} />
            <RankTable title="損益の悪かった銘柄（下位10）" list={bottom} color={C.rust} />
          </div>
          <div className="text-[10px] mt-2 space-y-0.5" style={{ color: C.textDim }}>
            <div>※実現損益は銘柄ごとに移動平均法（特定口座の総平均法に準ずる方法）で算出し、売却・返済の約定日の期間に計上しています。手数料・税金等を含む受渡金額ベース、米国株は取引時の為替レートで円換算しています。</div>
            <div>※信用取引は返済時の決済損益（金利・諸費用差引後）、投資信託の再投資は追加購入として平均取得単価に含めています。入庫・出庫（口座間の振替・株式分割/併合）は損益の対象外です。</div>
            <div>※取引件数は期間内の買付・売却・信用新規/返済・現引の件数です。「※」は取得価額が分からない株（買付履歴の無い入庫分など）の売却を含む銘柄です。</div>
          </div>
        </>
      )}
    </div>
  );
}
// ---- 実績パフォーマンス：リスククラス（A〜E）の推移（月ごとの積み上げ棒グラフ） ----
// 月ごとの値は lib/riskClassHistory.ts：記録（ダッシュボードを開いたときにその月のA〜E評価額を保存）があればそれを、
// 無い過去の月は投資収支Excelの口座別評価額（月末）をいまの口座ごとのクラスの内訳で分けた推定値を使う（薄い色で表示）。
const RISK_CLASS_FIXED_RANK = Object.fromEntries(VIRTUAL_ACCOUNT_CONFIG.map((c) => [c.label, c.rank]));
function RiskClassHistoryTooltip({ active, payload, mode, yen }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded px-2 py-1.5 text-[11px]" style={{ background: C.panel, border: `1px solid ${C.border}`, color: C.text }}>
      <div className="font-semibold mb-0.5">{p.month.replace("-", "/")}　<span style={{ color: p.est ? C.amber : p.src === "csv" ? C.blue : C.teal }}>{p.est ? "推定" : p.src === "csv" ? "楽天CSVから追加" : "記録"}</span></div>
      {[...RISK_CLASSES].reverse().map((c) => (
        <div key={c} className="flex items-center gap-1.5 mono">
          <span style={{ width: 8, height: 8, background: rankColor(c), display: "inline-block" }} />
          <span style={{ width: 12 }}>{c}</span>
          <span style={{ width: 44, textAlign: "right" }}>{p.pct[c].toFixed(1)}%</span>
          <span style={{ color: C.textMuted }}>{yen(p.amt[c])}</span>
        </div>
      ))}
      <div className="mono mt-0.5" style={{ color: C.textMuted }}>合計 {yen(p.total)}</div>
    </div>
  );
}
// 金額の縦軸：1億円を必ず入れて、きりのよい目盛り（1億円を含む）にする
function riskClassAmountTicks(maxTotal) {
  const top = Math.max(1e8, maxTotal || 0) * 1.05;
  const step = top <= 1.6e8 ? 2.5e7 : top <= 3.2e8 ? 5e7 : 1e8;
  const ticks = [];
  for (let v = 0; v <= top + step * 0.01; v += step) ticks.push(v);
  if (ticks[ticks.length - 1] < top) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}
const fmtRiskAxis = (v) => (v >= 1e8 ? `${+(v / 1e8).toFixed(2)}億` : `${Math.round(v / 10000).toLocaleString()}万`);
function RiskClassHistorySection({ data, holdings, brokerHoldingHistory, recorded, onSaveRecorded, categoryDefaultRanks = {}, overrides = {}, range, yen }) {
  const [mode, setMode] = useState("pct"); // pct＝構成比（%）／amount＝金額
  const startMonth = displayStartMonth(recorded);
  // [過去の月末の楽天CSV] 楽天証券はCSV（いつもの取り込みと同じ分類：カテゴリー別ランク設定→銘柄ごとの修正）、
  // 楽天証券以外はいまの値（投資収支Excelの最新の月末＝直近の月末の値。スクショ取込の口座はその取込の値）で、その月の記録を作る。保有データは変えない
  const [pastMsg, setPastMsg] = useState(null);
  const othersNow = useMemo(() => {
    const replaced = aggregateLabelsReplacedByBrokers(holdings);
    const virt = buildVirtualHoldingsFromInvestmentPerformance(data).filter((h) => !replaced.has(h.name));
    return amountsByClass([...holdings, ...virt].filter((h) => excelAccountOf(h.owner) !== RAKUTEN_ACCOUNT));
  }, [holdings, data]);
  const importPastCsv = async (files) => {
    const byMonth = new Map(), ng = [];
    for (const f of files) {
      try {
        const date = detectDateFromFileName(f.name), owner = detectOwnerFromFileName(f.name);
        const month = date ? monthOfAsOf(date) : null;
        if (!month) { ng.push(`${f.name}（ファイル名に日付（例：20261031）がありません）`); continue; }
        if (!owner) { ng.push(`${f.name}（ファイル名に口座主（shin／saki）がありません）`); continue; }
        const rows = expandGoldPlusSplits(parseRakutenCSV(decodeShiftJIS(await f.arrayBuffer()))).map((r) => ({ ...r, rank: categoryDefaultRanks[r.category] ?? r.rank })).map((r) => (overrides[r.name] ? { ...r, ...overrides[r.name] } : r));
        if (!rows.length) { ng.push(`${f.name}（銘柄・評価額の列が見つかりません）`); continue; }
        const e = byMonth.get(month) ?? { owners: new Map() };
        e.owners.set(owner, amountsByClass(rows));
        byMonth.set(month, e);
      } catch (err) { ng.push(`${f.name}（読めませんでした）`); }
    }
    let next = recorded;
    const ok = [];
    for (const [month, e] of [...byMonth.entries()].sort()) {
      const rak = { A: 0, B: 0, C: 0, D: 0, E: 0 };
      for (const v of e.owners.values()) for (const c of RISK_CLASSES) rak[c] += v[c];
      const r = addPastMonth(next, month, rak, othersNow, new Date().toISOString());
      if (!r) { ng.push(`${month}（A〜Eの評価額がありません）`); continue; }
      next = r;
      const missing = RAKUTEN_OWNERS.filter((o) => !e.owners.has(o)).map(ownerDisplayLabel);
      ok.push(`${month.replace("-", "/")}（${[...e.owners.keys()].map(ownerDisplayLabel).join("・")}${missing.length ? `。${missing.join("・")}のCSVが無いため含みません` : ""}）`);
    }
    if (ok.length) await onSaveRecorded?.(next);
    setPastMsg({ ok, ng });
  };
  const rows = useMemo(() => {
    const rankByName = new Map(holdings.map((h) => [h.name, h.rank]));
    const snaps = Object.entries(brokerHoldingHistory || {}).flatMap(([key, list]) => {
      const b = brokerByKey(key);
      return b && Array.isArray(list) ? list.map((sn) => ({ account: excelAccountOf(b.owner), date: sn.date, items: sn.items })) : [];
    });
    return monthlyClassRows({ accountSeries: data?.accountSeries ?? [], mixes: classMixByAccount(holdings), fixedRank: RISK_CLASS_FIXED_RANK, monthMixes: snapshotMixes(snaps, (n) => rankByName.get(n)), recorded, othersMix: toShares(othersNow) });
  }, [data, holdings, brokerHoldingHistory, recorded, othersNow]);
  const shown = useMemo(() => rows.filter((r) => r.month >= startMonth && (!range?.start || r.month >= `${range.start}-01`) && (!range?.end || r.month <= `${range.end}-12`)), [rows, range, startMonth]);
  const chartData = useMemo(() => shown.map((r) => {
    const pct = toPercentRow(r);
    return { month: r.month, src: r.source, est: r.source === "estimated", total: r.total, pct, amt: r.values, ...(mode === "pct" ? pct : r.values) };
  }), [shown, mode]);
  const nEst = shown.filter((r) => r.source === "estimated").length;
  const csvMonths = shown.filter((r) => r.source === "csv").map((r) => r.month.replace("-", "/"));
  // 以前の版で追加した月（楽天証券の分を別に持っていない）は、合計をExcelにそろえられないので、もう一度追加してもらう
  const oldCsvMonths = Object.entries(recorded || {}).filter(([, r]) => r?.src === "csv" && !r.rakuten).map(([m]) => m.replace("-", "/")).sort();
  const amountTicks = useMemo(() => riskClassAmountTicks(Math.max(0, ...shown.map((r) => r.total))), [shown]);
  return (
    <div>
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <div className="text-xs font-semibold">リスククラス（A〜E）の推移（{startMonth.replace("-", "年").replace(/年0?/, "年")}月末から・毎月の月末の値）</div>
        <div className="ml-auto flex rounded overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
          {[["pct", "構成比"], ["amount", "金額"]].map(([k, l]) => (
            <button key={k} onClick={() => setMode(k)} className="text-[10px] px-2 py-0.5" style={{ background: mode === k ? C.teal : "transparent", color: mode === k ? C.bg : C.textMuted, border: "none", cursor: "pointer" }}>{l}</button>
          ))}
        </div>
      </div>
      {chartData.length ? (
        <>
          <div className="flex items-center gap-3 mb-1 flex-wrap text-[10px]" style={{ color: C.textMuted }}>
            {RISK_CLASSES.map((c) => <span key={c} className="flex items-center gap-1"><span style={{ width: 8, height: 8, background: rankColor(c), display: "inline-block" }} />{c}</span>)}
            {nEst > 0 && <span className="flex items-center gap-1"><span style={{ width: 8, height: 8, background: rankColor("C"), opacity: 0.6, display: "inline-block" }} />薄い色＝推定</span>}
          </div>
          <div style={{ width: "100%", height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={(v) => `${v.slice(2, 4)}/${v.slice(5, 7)}`} minTickGap={8} />
                <YAxis tick={{ fontSize: 9, fill: C.textDim }} domain={mode === "pct" ? [0, 100] : [0, amountTicks[amountTicks.length - 1]]} ticks={mode === "pct" ? [0, 25, 50, 75, 100] : amountTicks} tickFormatter={(v) => (mode === "pct" ? `${v}%` : fmtRiskAxis(v))} width={mode === "pct" ? 34 : 52} allowDataOverflow />
                {/* 1億円の目安線（金額のときは必ず縦軸に1億円を入れる） */}
                {mode === "amount" && <ReferenceLine y={1e8} stroke={C.amber} strokeWidth={1.2} strokeDasharray="5 3" ifOverflow="extendDomain" label={{ value: "1億円", position: "insideTopLeft", fill: C.amber, fontSize: 10 }} />}
                <Tooltip content={<RiskClassHistoryTooltip mode={mode} yen={yen} />} cursor={{ fill: "rgba(255,255,255,0.05)" }} />
                {RISK_CLASSES.map((c) => (
                  <Bar key={c} dataKey={c} name={c} stackId="rc" fill={rankColor(c)} maxBarSize={44} isAnimationActive={false}>
                    {chartData.map((p, i) => <Cell key={i} fillOpacity={p.est ? 0.6 : 1} />)}
                  </Bar>
                ))}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="text-[10px] mt-1 space-y-0.5" style={{ color: C.textDim }}>
            <div>※濃い色の月は、記録したその月のA〜E評価額です（A〜E配分乖離と同じ合算済みの保有データ）。月末の残高のCSV等を取り込むと、その月の値が月末の値に更新されます（月初3日以内の日付の取り込みは前月末の値として記録）。</div>
            {csvMonths.length > 0 && <div>※{csvMonths.join("・")}は、過去の月末の楽天CSVから追加した月です。楽天証券はCSVのA〜E、楽天証券以外は「その月の口座合計（投資収支Excel）−楽天証券」を直近の楽天証券以外のA〜Eの配分で分けています（月の合計はExcelの口座合計と一致）。</div>}
            {nEst > 0 && <div>※薄い色の月（{nEst}か月）は、記録が無いため推定です。投資収支Excelの口座別評価額（月末）を、いまの口座ごとのA〜Eの内訳で分けています。</div>}
          </div>
        </>
      ) : <div className="text-xs" style={{ color: C.textDim }}>表示できる月がありません（投資収支Excelの口座別評価額か、保有データの取り込みが必要です）。</div>}
      <div className="mt-2 flex items-center gap-2 flex-wrap">
        <label className="text-[10px] px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer" style={{ color: C.teal, border: `1px solid ${C.teal}66` }} title="過去の月末の楽天証券の残高CSV（例：assetbalance(all)_20261031_shin.csv と _saki.csv）から、その月の棒を追加します。楽天証券以外の口座は、いまの値（直近の月末の値）を使います。保有データは変わりません">
          <Upload size={10} /> 過去の月末の楽天CSVで月を追加（私・妻の2ファイル）
          <input type="file" accept=".csv,text/csv" multiple style={{ display: "none" }} onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ""; if (fs.length) importPastCsv(fs); }} />
        </label>
        {oldCsvMonths.length > 0 && !pastMsg && <span className="text-[10px]" style={{ color: C.amber }}>{oldCsvMonths.join("・")}は以前の方法で追加した月です。同じCSVをもう一度追加すると、合計が投資収支Excelの口座合計とそろいます（全部の月のファイルをまとめて選べます）</span>}
        {pastMsg && (
          <span className="text-[10px]" style={{ lineHeight: 1.6 }}>
            {pastMsg.ok.length > 0 && <span style={{ color: C.teal }}>追加しました：{pastMsg.ok.join("、")}　</span>}
            {pastMsg.ng.length > 0 && <span style={{ color: C.rust }}>追加できませんでした：{pastMsg.ng.join("、")}</span>}
          </span>
        )}
      </div>
    </div>
  );
}

// 実績パフォーマンスの自動更新の状況：いちばん新しい月に、どの口座を取り込んだか／取り込んでいない口座はいつの値を引き継いでいるか
function InvestmentAutoStatus({ auto, data, onOpenUpload, onReset }) {
  const baseMeta = auto?.baseMeta ?? null;
  const months = Object.values(auto?.inputs || {}).filter((m) => m?.date).sort((a, b) => a.date.localeCompare(b.date));
  const latest = months[months.length - 1] ?? null;
  const dataLast = lastValidPoint(data?.series ?? [], "totalAssets")?.date ?? null;
  const builtAt = data?.autoUpdate?.builtAt ? new Date(data.autoUpdate.builtAt).toLocaleString("ja-JP") : null;
  const lastOf = (k) => { for (let i = months.length - 1; i >= 0; i--) { const src = months[i].sources?.[k]; if (src) return { month: months[i].date, asOf: src.asOf }; } return null; };
  const smallBtn = { background: C.panel2, color: C.textMuted, border: `1px solid ${C.borderSoft}`, cursor: "pointer" };
  return (
    <div className="rounded px-3 py-2 text-xs flex flex-col gap-1.5" style={{ background: C.panel2, border: `1px solid ${baseMeta ? C.borderSoft : C.amber + "66"}` }}>
      <div className="flex items-center gap-2 flex-wrap">
        <RefreshCw size={12} style={{ color: baseMeta ? C.teal : C.amber }} />
        <b>自動更新</b>
        <span style={{ color: C.textMuted }}>楽天証券のCSV・各社のスクショを取り込むと、この画面が自動で更新されます</span>
        <div className="ml-auto flex gap-2">
          <button onClick={onOpenUpload} className="text-[10px] px-2 py-0.5 rounded" style={smallBtn} title="自動更新のひな形になる投資収支Excelを差し替えます（ふだんは不要）">ひな形のExcelを差し替え</button>
          {onReset && <button onClick={onReset} className="text-[10px] px-2 py-0.5 rounded" style={{ ...smallBtn, color: C.rust }}>削除</button>}
        </div>
      </div>
      {!baseMeta ? (
        <div style={{ color: C.amber, lineHeight: 1.6 }}>
          この端末に自動更新のひな形（投資収支Excel）がまだありません。いまお使いの投資収支Excelを一度だけアップロードしてください。以降はCSV・スクショの取り込みだけで、月ごとの列が自動で書き足されます。
          <button onClick={onOpenUpload} className="ml-2 text-[11px] px-2 py-0.5 rounded" style={{ background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>投資収支Excelを一度アップロード</button>
        </div>
      ) : (
        <>
          <div style={{ color: C.textDim }}>
            データ最終日 <b className="mono" style={{ color: C.text }}>{dataLast ? fmtDateSlash(dataLast) : "—"}</b>
            {builtAt && <>　最終更新 {builtAt}</>}
          </div>
          {auto?.message && /失敗|できません/.test(auto.message) && <div style={{ color: C.rust }}>{auto.message}</div>}
          {latest ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span style={{ color: C.textDim }}>{fmtDateSlash(latest.date)}の列：</span>
              {AUTO_SOURCES.filter(([k]) => k !== "manual").map(([k, label]) => {
                const src = latest.sources?.[k];
                if (src) return <span key={k} className="text-[10px] px-1.5 py-0.5 rounded" title={`取得日 ${src.asOf ?? "—"}`} style={{ background: `${C.teal}22`, color: C.teal, border: `1px solid ${C.teal}55` }}>{label} 取込済{src.asOf ? `（${fmtDateSlash(src.asOf)}）` : ""}</span>;
                const prev = lastOf(k);
                const from = prev ? (prev.asOf ? fmtDateSlash(prev.asOf) : `${fmtDateSlash(prev.month)}の列`) : baseMeta.lastDate ? `${fmtDateSlash(baseMeta.lastDate)}（ひな形）` : "ひな形";
                return <span key={k} className="text-[10px] px-1.5 py-0.5 rounded" title="この月はまだ取り込んでいないため、直近に取り込んだ値を引き継いでいます" style={{ background: `${C.amber}18`, color: C.amber, border: `1px solid ${C.amber}44` }}>{label} 直近の値（{from}）</span>;
              })}
            </div>
          ) : <div style={{ color: C.textDim }}>まだCSV・スクショの取り込みがありません（ひな形の{baseMeta.lastDate ? fmtDateSlash(baseMeta.lastDate) : "最後の月"}までを表示しています）。</div>}
        </>
      )}
    </div>
  );
}

function InvestmentPerformanceModalContent({ data, d, dQqq, holdings = [], holdingsAsOf = {}, brokerHoldingHistory = {}, brokerSummaries = {}, riskClassHistory = null, auto = null, onSaveRiskClassHistory, categoryDefaultRanks = {}, overrides = {}, onOpenUpload, onReset, tradeHistory = null, onSaveTradeHistory, onResetTradeHistory }) {
  const yen = (v) => (v == null ? "—" : `¥${Math.round(v).toLocaleString()}`);
  const allSeries = data?.series ?? [];
  // [表示期間] グラフ・表の開始年／終了年（ブラウザに覚えておく）。起点は開始年の前年末（その年の成績も見えるように）
  const RANGE_KEY = "investment-performance-range-v1";
  const [range, setRange] = useState({ start: null, end: null });
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(RANGE_KEY) || "null"); if (v && typeof v === "object") setRange({ start: v.start ?? null, end: v.end ?? null }); } catch (e) { /* 無視 */ } }, []);
  const updateRange = (next) => { setRange(next); try { localStorage.setItem(RANGE_KEY, JSON.stringify(next)); } catch (e) { /* 無視 */ } };
  const yearOptions = useMemo(() => {
    const ys = allSeries.filter((p) => p.totalAssets != null).map((p) => Number(p.date.slice(0, 4)));
    if (!ys.length) return [];
    const out = []; for (let y = Math.min(...ys); y <= Math.max(...ys); y++) out.push(y); return out;
  }, [allSeries]);
  const win = useMemo(() => performanceWindow(allSeries.filter((p) => p.totalAssets != null).map((p) => p.date), range.start, range.end), [allSeries, range]);
  const series = useMemo(() => (win.isFull ? allSeries : allSeries.filter((p) => win.includes(p.date))), [allSeries, win]);
  const tmView = useMemo(() => {
    const tm = data?.totalMetrics;
    if (!tm?.series || win.isFull) return tm?.series ?? [];
    return rebaseTwrIndex(tm.series.filter((p) => win.includes(p.date)), win.baseDate);
  }, [data, win]);
  const tmPeriod = useMemo(() => (win.isFull ? null : periodTwr(data?.totalMetrics?.series ?? [], win.baseDate, win.endDate)), [data, win]);
  const vooPeriod = useMemo(() => (tmPeriod ? computeBenchmarkCAGR(d.FULL, parseDateOnly(tmPeriod.from), parseDateOnly(tmPeriod.to)) : null), [tmPeriod, d.FULL]);
  const latestTotalAssets = lastValidPoint(series, "totalAssets");
  const startDateIso = series[0]?.date, endDateIso = (latestTotalAssets ?? series[series.length - 1])?.date;
  const ownDD = useMemo(() => (series.length ? computeOwnAssetDrawdown(series) : null), [series]);
  const spCAGR = useMemo(() => (startDateIso && endDateIso ? computeBenchmarkCAGR(d.FULL, parseDateOnly(startDateIso), parseDateOnly(endDateIso)) : null), [d.FULL, startDateIso, endDateIso]);
  const qqqCAGR = useMemo(() => (dQqq && startDateIso && endDateIso ? computeBenchmarkCAGR(dQqq.FULL, parseDateOnly(startDateIso), parseDateOnly(endDateIso)) : null), [dQqq, startDateIso, endDateIso]);
  // ③拠出額・タイミングを揃えたSP500/QQQ積立シミュレーション（総資産の絶対額をそのまま指数と比較しても
  // 意味がないため、実際の元本増分を都度その指数へ新規投資したとみなして評価額を再現する）。
  const simInit = win.isFull ? null : (series[0]?.totalAssets ?? null); // 期間の途中から比べるときは、起点の総資産から始める
  const spSim = useMemo(() => (series.length ? simulateDcaBenchmark(series, d.FULL, simInit) : null), [series, d.FULL, simInit]);
  const qqqSim = useMemo(() => (dQqq && series.length ? simulateDcaBenchmark(series, dQqq.FULL, simInit) : null), [dQqq, series, simInit]);
  const [showQqqSim, setShowQqqSim] = useState(true);
  const benchmarkChartData = useMemo(() => {
    const spMap = new Map((spSim?.points ?? []).map((p) => [p.date, p.simulatedValue]));
    const qqqMap = new Map((qqqSim?.points ?? []).map((p) => [p.date, p.simulatedValue]));
    return series.map((p) => ({ date: p.date, actual: p.totalAssets, spSim: spMap.get(p.date) ?? null, qqqSim: qqqMap.get(p.date) ?? null }));
  }, [series, spSim, qqqSim]);

  // ⑤FIREトライアル：楽天証券口座のみを対象に、追加投資なしで毎月定額取り崩しをしながら
  // 純粋な運用パフォーマンスだけでSP500に勝てるかを検証する。表示は2026年1月以降のみ。
  const monthlySeriesAll = data?.monthlySeries ?? [];
  const fireMonthly = useMemo(() => monthlySeriesAll.filter((p) =>
    p.date >= "2026-01-01" && (p.prevMonthTotal != null || p.monthPerformance != null || p.withdrawal != null || p.excessReturn != null)
  ), [monthlySeriesAll]);
  // VOOフルインベストメント比較（実績と同じ取り崩し条件）：各月の起点＝「総資産（前月末/月初）」−「取り崩し」（6・12月はボーナス込み）
  // をその月にSP500で運用した場合の月末評価額。月末評価額は同じ時点の実績＝翌月の列の「総資産（前月末/月初）」と並べて比較する。
  // 最初の月（1月）の起点には前年末の総資産が要るので、FIREトライアルの最初の列の1つ前の列から渡す
  const fireSpFullInvestSim = useMemo(() => {
    if (!fireMonthly.length) return null;
    const i0 = monthlySeriesAll.indexOf(fireMonthly[0]);
    return simulateMonthlyRebasedBenchmark(d.FULL, monthlySeriesAll.slice(Math.max(0, i0 - 1)).filter((p) => p.date <= fireMonthly[fireMonthly.length - 1].date));
  }, [fireMonthly, monthlySeriesAll, d.FULL]);
  const fireChartData = useMemo(() => {
    const spMap = new Map((fireSpFullInvestSim ?? []).map((p) => [p.date, p]));
    // 前月比・年初比：前の列（前月末）・前年の最後の列（前年末）の総資産と比べる（FIREトライアルより前の列も使う）
    const withTotal = monthlySeriesAll.filter((x) => x.prevMonthTotal != null);
    return fireMonthly.map((p) => {
      const perf = p.monthPerformance;
      const prevPt = [...withTotal].reverse().find((x) => x.date < p.date);
      const yearPt = [...withTotal].reverse().find((x) => x.date < `${p.date.slice(0, 4)}-01-01`);
      const cur = p.prevMonthTotal;
      const monthChange = cur != null && prevPt ? cur - prevPt.prevMonthTotal : null;
      const ytdChange = cur != null && yearPt ? cur - yearPt.prevMonthTotal : null;
      return {
        monthChange, monthChangePct: monthChange != null && prevPt.prevMonthTotal ? monthChange / prevPt.prevMonthTotal : null,
        ytdChange, ytdChangePct: ytdChange != null && yearPt.prevMonthTotal ? ytdChange / yearPt.prevMonthTotal : null,
        date: p.date, totalAssets: p.prevMonthTotal, monthPerformance: perf,
        withdrawal: p.withdrawal, // ツールチップ表示用（Excelどおりの符号）。グラフには描画しない
        excessReturn: p.excessReturn, spFullInvest: spMap.get(p.date)?.simulatedValue ?? null, spBase: spMap.get(p.date)?.base ?? null,
      };
    });
  }, [fireMonthly, fireSpFullInvestSim, monthlySeriesAll]);
  // 左軸（総資産の折れ線）はチャート上部の帯、右軸（当月パフォーマンス・半期計・年計の棒）は下部の帯にだけ実データが
  // 収まるよう、それぞれのdomainを実データ範囲より広く取る。これにより折れ線と棒グラフの描画帯が交差しなくなる。
  const fireLeftDomain = useMemo(() => {
    const vals = fireChartData.flatMap((p) => [p.totalAssets, p.spFullInvest]).filter((v) => v != null);
    if (!vals.length) return [0, 1];
    return computeBandDomain(Math.min(...vals), Math.max(...vals), 0.5, 0.98);
  }, [fireChartData]);
  // 半期・年間の超過収益合計：新たな計算式は追加せず、既存の月次excessReturn（当月パフォーマンス－取り崩し。
  // ボーナス加算分も含め既に算出済みの値）をデータ最終月ベースで期間集計するだけ。データ最終月が1〜6月なら
  // その年のH1（1〜6月）、7〜12月ならH2（7〜12月）を対象とし、いずれもその年・その半期のうち実績データが
  // ある月だけを合算する（未来の月は存在しないため自動的に含まれない）。年は最終月の年をそのまま使うため、
  // 年が変わっても（2027年以降になっても）ハードコードなしで自動的に追従する。
  const fireLatestSummary = useMemo(() => {
    if (!fireChartData.length) return null;
    const last = fireChartData[fireChartData.length - 1];
    const year = last.date.slice(0, 4);
    const month = Number(last.date.slice(5, 7));
    const isH1 = month <= 6;
    const halfStart = `${year}-${isH1 ? "01" : "07"}-01`;
    const yearStart = `${year}-01-01`;
    const sumExcess = (fromDate) => fireChartData
      .filter((p) => p.date >= fromDate && p.date <= last.date && p.excessReturn != null)
      .reduce((s, p) => s + p.excessReturn, 0);
    return {
      halfLabel: isH1 ? "H1（1〜6月）" : "H2（7〜12月）", halfShortLabel: isH1 ? "H1計" : "H2計", halfTotal: sumExcess(halfStart),
      yearLabel: `${year}年1月〜`, yearTotal: sumExcess(yearStart),
    };
  }, [fireChartData]);
  // 月次の時系列軸の右側に、半期計・年計を独立した「サマリー列」として追加する。総資産・SP500フルインベスト
  // メント・当月パフォーマンス・取り崩しはこの2列には存在しない（null）ため、月次の折れ線・棒の描画内容には
  // 一切影響しない。超過収益の合計だけをsummaryExcessReturnとして持たせ、専用のBarで描画する。
  const fireChartDataWithSummary = useMemo(() => {
    if (!fireLatestSummary) return fireChartData;
    const summaryRow = (label, value) => ({
      date: label, isSummaryCol: true, totalAssets: null, spFullInvest: null,
      monthPerformance: null, withdrawal: null, spBase: null,
      excessReturn: null, summaryExcessReturn: value,
    });
    return [...fireChartData, summaryRow(fireLatestSummary.halfShortLabel, fireLatestSummary.halfTotal), summaryRow("年計", fireLatestSummary.yearTotal)];
  }, [fireChartData, fireLatestSummary]);
  // 時点の値の表示：カーソルを合わせた列（無ければ総資産のある最新の月）
  const [fireHoverIdx, setFireHoverIdx] = useState(null);
  const fireLatestIdx = useMemo(() => { for (let i = fireChartData.length - 1; i >= 0; i--) if (fireChartData[i].totalAssets != null) return i; return fireChartData.length - 1; }, [fireChartData]);
  const fireInfoPoint = fireChartDataWithSummary[fireHoverIdx ?? fireLatestIdx] ?? null;
  const fireRightDomain = useMemo(() => {
    let posMax = 0, negMin = 0;
    for (const p of fireChartData) {
      const perf = p.monthPerformance;
      if (perf == null) continue;
      if (perf < 0) negMin = Math.min(negMin, perf); else posMax = Math.max(posMax, perf);
    }
    if (fireLatestSummary) {
      for (const v of [fireLatestSummary.halfTotal, fireLatestSummary.yearTotal]) {
        if (v == null) continue;
        if (v >= 0) posMax = Math.max(posMax, v); else negMin = Math.min(negMin, v);
      }
    }
    return computeBandDomain(negMin, posMax, 0.08, 0.42);
  }, [fireChartData, fireLatestSummary]);

  if (!data || !series.length) {
    return (
      <div className="text-sm" style={{ color: C.textMuted }}>
        まだ実績パフォーマンスのデータがありません。自動更新のひな形として、いまお使いの投資収支Excelを一度だけアップロードしてください（以降は楽天証券CSV・各社スクショの取り込みで自動更新されます）。
        <button onClick={onOpenUpload} className="ml-2 text-xs px-3 py-1.5 rounded" style={{ background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>投資収支Excelを一度アップロード</button>
        <div className="mt-6"><TradeRankingSection history={tradeHistory} onSave={onSaveTradeHistory} onReset={onResetTradeHistory} /></div>
      </div>
    );
  }
  const latestPrincipal = lastValidPoint(series, "principal");
  const latestRealizedReturn = lastValidPoint(series, "realizedReturn");
  const latestRealizedYield = lastValidPoint(series, "realizedYield");
  const latestTotalReturn = lastValidPoint(series, "totalReturn");
  const latestTotalYield = lastValidPoint(series, "totalYield");

  const accountLatest = [...data.accountSeries].reverse().find((p) => Object.values(p.accounts).some((v) => v != null));
  const accountPieData = accountLatest ? Object.entries(accountLatest.accounts).filter(([, v]) => v != null && v > 0).map(([name, value]) => ({ name, value })) : [];

  return (
    <div className="text-sm" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <InvestmentAutoStatus auto={auto} data={data} onOpenUpload={onOpenUpload} onReset={onReset} />

      {data.errors.length > 0 && (
        <div className="rounded px-3 py-2 text-xs" style={{ color: C.amber, background: "rgba(217,162,75,0.12)", border: `1px solid ${C.amber}44` }}>
          {data.errors.map((e, i) => <div key={i}>・{e}</div>)}
        </div>
      )}

      {yearOptions.length > 1 && (
        <div className="flex items-center gap-2 flex-wrap text-xs rounded px-3 py-2" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
          <span style={{ color: C.textMuted }}>グラフの期間</span>
          <select value={win.startYear ?? ""} onChange={(e) => { const s = Number(e.target.value); updateRange({ start: s, end: range.end != null && range.end < s ? s : range.end }); }}
            className="mono rounded px-1.5 py-0.5" style={{ background: C.panel, color: C.text, border: `1px solid ${C.borderSoft}` }}>
            {yearOptions.map((y) => <option key={y} value={y}>{y}年</option>)}
          </select>
          <span style={{ color: C.textDim }}>〜</span>
          <select value={win.endYear ?? ""} onChange={(e) => { const v = Number(e.target.value); updateRange({ start: range.start != null && range.start > v ? v : range.start, end: v }); }}
            className="mono rounded px-1.5 py-0.5" style={{ background: C.panel, color: C.text, border: `1px solid ${C.borderSoft}` }}>
            {yearOptions.map((y) => <option key={y} value={y}>{y}年{y === yearOptions[yearOptions.length - 1] ? "（最新）" : ""}</option>)}
          </select>
          {[["全期間", null], ["直近5年", 4], ["直近3年", 2], ["今年", 0]].map(([label, back]) => {
            const last = yearOptions[yearOptions.length - 1];
            const s = back == null ? null : Math.max(yearOptions[0], last - back);
            const active = back == null ? win.isFull : (win.startYear === s && win.endYear === last && !win.isFull);
            return <button key={label} onClick={() => updateRange({ start: s, end: null })} className="px-2 py-0.5 rounded" style={{ background: active ? C.teal : C.panel, color: active ? C.bg : C.textMuted, border: `1px solid ${active ? C.teal : C.borderSoft}`, cursor: "pointer", fontWeight: active ? 700 : 400 }}>{label}</button>;
          })}
          {!win.isFull && win.baseDate && <span className="text-[10px]" style={{ color: C.textDim }}>起点 {fmtDateSlash(win.baseDate)}（={win.startYear}年の前年末）〜 {fmtDateSlash(win.endDate)}／サマリーのグラフ・暦年別リターン・自己資産の最大DD・ベンチマーク比較に反映</span>}
        </div>
      )}

      <div>
        <div className="text-xs font-semibold mb-2">サマリー</div>
        {data.totalMetrics ? (
          <div className="flex flex-col gap-4">
            <TotalMetricsCards tm={data.totalMetrics} />
            <div>
              <div className="text-[11px] mb-1.5" style={{ color: C.textMuted }}>総資産・元本（累計純入金）・TWR指数の推移</div>
              <TotalMetricsChart series={tmView} twrLabel={win.isFull ? "TWR指数（開始=1.0・右軸）" : `TWR指数（${fmtDateSlash(win.baseDate)}=1.0・右軸）`} />
              {tmPeriod && (
                <div className="mono text-[11px] mt-1.5" style={{ color: C.textMuted }}>
                  選んだ期間（{fmtDateSlash(tmPeriod.from)}〜{fmtDateSlash(tmPeriod.to)}）：累積リターン（TWR） <b style={{ color: pctColor(tmPeriod.cumulative) }}>{formatPct(tmPeriod.cumulative, 1, true)}</b>
                  {tmPeriod.annual != null && <> ／ 年率 <b style={{ color: pctColor(tmPeriod.annual) }}>{formatPct(tmPeriod.annual, 2)}</b></>}
                  {vooPeriod != null && <> ／ VOO 年率 <b>{vooPeriod}%</b>（同じ期間の価格）</>}
                </div>
              )}
            </div>
            <div>
              <div className="text-[11px] mb-1.5 flex items-center gap-1" style={{ color: C.textMuted }}>暦年別リターン（TWR）<HelpTip text={TWR_HELP} /></div>
              <CalendarYearTable tm={data.totalMetrics} benchmark={d?.FULL} startYear={win.isFull ? null : win.startYear} endYear={win.isFull ? null : win.endYear} />
            </div>
          </div>
        ) : (
          <>
            {/* 旧形式（TOTAL指標シートなし）：従来どおりSheet1の値を表示し、TWR/XIRRが無い旨を注意する */}
            <div className="rounded px-3 py-2 mb-2 text-xs" style={{ color: C.amber, background: "rgba(217,162,75,0.12)", border: `1px solid ${C.amber}44` }}>
              {LEGACY_METRICS_NOTE}{data.totalMetrics === undefined && "（このデータは指標の読み込み対応前に保存されたものです。再アップロードするとTWR/XIRRが表示されます）"}
            </div>
            <div className="grid grid-cols-3 gap-2 mono text-xs">
              <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>総資産<div className="text-sm font-bold">{yen(latestTotalAssets?.totalAssets)}</div></div>
              <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>元本<div className="text-sm font-bold">{yen(latestPrincipal?.principal)}</div></div>
              <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>実現リターン<div className="text-sm font-bold">{yen(latestRealizedReturn?.realizedReturn)}</div></div>
              <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>実現利回り（年）<div className="text-sm font-bold">{latestRealizedYield?.realizedYield != null ? `${latestRealizedYield.realizedYield}%` : "—"}</div></div>
              <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>トータルリターン<div className="text-sm font-bold">{yen(latestTotalReturn?.totalReturn)}</div></div>
              <div className="rounded px-2 py-1.5" style={{ background: C.panel2 }}>トータル利回り（年）<div className="text-sm font-bold">{latestTotalYield?.totalYield != null ? `${latestTotalYield.totalYield}%` : "—"}</div></div>
            </div>
          </>
        )}
      </div>

      <div>
        <div className="text-xs font-semibold mb-2">自己資産の最大DD分析{!win.isFull && `（${fmtDateSlash(win.baseDate)} 〜 ${fmtDateSlash(win.endDate)}）`}</div>
        {ownDD ? (
          <div className="mono text-xs" style={{ color: C.textMuted }}>
            現在DD: <b style={{ color: depthColor(ownDD.currentDD) }}>{ownDD.currentDD.toFixed(1)}%</b>（直近ATH {yen(ownDD.currentATH)}・{fmtDateSlash(ownDD.currentATHDate)}）
            ／ 過去最大DD: <b style={{ color: C.rust }}>{ownDD.maxDD.toFixed(1)}%</b>（{fmtDateSlash(ownDD.maxDDDate)}）
          </div>
        ) : <div className="text-xs" style={{ color: C.textDim }}>算出に必要な総資産データがありません。</div>}
      </div>

      <div>
        <div className="text-xs font-semibold mb-2">ベンチマーク比較（{fmtDateSlash(startDateIso)} 〜 {fmtDateSlash(endDateIso)}）</div>
        {spSim && spSim.points.length ? (
          <>
            <div className="flex items-center gap-3 mb-1 flex-wrap text-[10px]" style={{ color: C.textMuted }}>
              <span className="flex items-center gap-1"><span style={{ width: 10, height: 2, background: C.teal, display: "inline-block" }} />実績（総資産）</span>
              <span className="flex items-center gap-1"><span style={{ width: 10, height: 2, background: C.amber, display: "inline-block" }} />VOO積立シミュレーション</span>
              {qqqSim && (
                <button onClick={() => setShowQqqSim((v) => !v)} className="flex items-center gap-1" style={{ opacity: showQqqSim ? 1 : 0.4, background: "transparent", border: "none", cursor: "pointer", color: C.textMuted, padding: 0 }}>
                  <span style={{ width: 10, height: 2, background: C.blue, display: "inline-block" }} />QQQ積立シミュレーション{showQqqSim ? "" : "（非表示）"}
                </button>
              )}
            </div>
            <div style={{ width: "100%", height: 240 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={benchmarkChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
                  <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={(v) => fmtDateSlash(v)} />
                  <YAxis tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={(v) => `${Math.round(v / 10000)}万`} />
                  <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 11 }} labelFormatter={(v) => fmtDateSlash(v)} formatter={(v, n) => [yen(v), n]} />
                  <Line type="monotone" dataKey="actual" name="実績（総資産）" stroke={C.teal} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
                  <Line type="monotone" dataKey="spSim" name="VOO積立シミュレーション" stroke={C.amber} strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls />
                  {qqqSim && showQqqSim && <Line type="monotone" dataKey="qqqSim" name="QQQ積立シミュレーション" stroke={C.blue} strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls />}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : <div className="text-xs" style={{ color: C.textDim }}>グラフ表示に必要なデータ（元本・VOO価格）がありません。</div>}
        <div className="mono text-xs mt-2" style={{ color: C.textMuted }}>
          {data.totalMetrics
            ? <>自己 年率リターン（TWR）<HelpTip text={TWR_HELP} />: <b>{formatPct(tmPeriod ? tmPeriod.annual : data.totalMetrics.summary.annualTwr, 2)}</b></>
            : <>自己トータル利回り（年）: <b>{latestTotalYield?.totalYield != null ? `${latestTotalYield.totalYield}%` : "算出不可"}</b></>}
          ／ VOO CAGR: <b>{spCAGR != null ? `${spCAGR}%` : "算出不可"}</b>
          ／ QQQ CAGR: <b>{qqqCAGR != null ? `${qqqCAGR}%` : "算出不可（QQQ未取り込み）"}</b>
        </div>
        <div className="text-[10px] mt-1" style={{ color: C.textDim }}>
          ※折れ線は、実際の元本増分を都度その時点でVOO{qqqSim ? "・QQQ" : ""}へ新規投資したとみなす積立シミュレーションです。拠出額・タイミングを揃えているため、総資産の絶対額をそのまま指数と比べるより公正な比較になりますが、実際の運用（個別銘柄選択・為替・手数料等）とは異なる点にご留意ください。
          {spSim?.truncated && <> ※VOO価格データが{spSim.coverageStartDate ? fmtDateSlash(spSim.coverageStartDate) : "一部期間"}までしか遡れないため、シミュレーションはその範囲のみで行っています。</>}
        </div>
      </div>

      <div>
        <div className="text-xs font-semibold mb-2">口座別内訳（{accountLatest ? fmtDateSlash(accountLatest.date) : "—"} 時点）</div>
        {accountPieData.length ? (
          <div className="flex items-center gap-4 flex-wrap">
            <div style={{ width: 140, height: 140 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={accountPieData} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="88%" paddingAngle={2} stroke={C.panel} strokeWidth={2} isAnimationActive={false}>{accountPieData.map((p, i) => <Cell key={i} fill={INVESTMENT_ACCOUNT_COLORS[p.name] ?? C.textDim} />)}</Pie><Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 12 }} itemStyle={{ color: C.text }} labelStyle={{ color: C.textMuted }} formatter={(v, n) => [yen(v), n]} /></PieChart>
              </ResponsiveContainer>
            </div>
            {/* 前月比・前年末比はExcelの「前月比」「前年末比」列、無ければ口座別の時系列から算出（前年末に値が無い口座は0円との差） */}
            <ChangeTable yen={yen} rows={accountPieData.map((p) => ({ key: p.name, label: p.name, color: INVESTMENT_ACCOUNT_COLORS[p.name] ?? C.textDim, value: p.value, ...accountChanges(data, p.name) }))} />
          </div>
        ) : <div className="text-xs" style={{ color: C.textDim }}>口座別データがありません。</div>}
      </div>

      <RiskClassHistorySection data={data} holdings={holdings} brokerHoldingHistory={brokerHoldingHistory} recorded={riskClassHistory} onSaveRecorded={onSaveRiskClassHistory} categoryDefaultRanks={categoryDefaultRanks} overrides={overrides} range={range} yen={yen} />

      <div>
        <div className="text-xs font-semibold mb-2">FIREトライアル</div>
        {fireChartData.length ? (
          <>
            <div className="mb-1.5"><FireTrialInfoPanel p={fireInfoPoint} yen={yen} hovering={fireHoverIdx != null} /></div>
            <div className="flex items-center gap-3 mb-1 flex-wrap text-[10px]" style={{ color: C.textMuted }}>
              <span className="flex items-center gap-1"><span style={{ width: 10, height: 2, background: C.teal, display: "inline-block" }} />FIREトライアル総資産（実績・左軸）</span>
              <span className="flex items-center gap-1"><span style={{ width: 10, height: 2, background: C.amber, display: "inline-block" }} />VOOフルインベストメント（比較・左軸）</span>
              <span className="flex items-center gap-1"><span style={{ width: 8, height: 8, background: C.teal, display: "inline-block" }} /><span style={{ width: 8, height: 8, background: C.rustDeep, display: "inline-block", marginLeft: -2 }} />当月パフォーマンス（右軸・マイナスは赤）</span>
              <span className="flex items-center gap-1"><span style={{ width: 8, height: 8, background: C.tealDeep, display: "inline-block" }} />半期計・年計（超過収益）</span>
            </div>
            <div style={{ width: "100%", height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={fireChartDataWithSummary} onMouseMove={(st) => { if (st && st.activeTooltipIndex != null) setFireHoverIdx(Number(st.activeTooltipIndex)); }} onMouseLeave={() => setFireHoverIdx(null)}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.borderSoft} />
                  {/* 月次（YYYY-MM-DD）に続けてH2計・年計の集計列を並べる。集計列は日付ではないためtickFormatter側で判定する。 */}
                  <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={(v) => (isFireDateCol(v) ? fmtDateSlash(v) : v)} interval={0} />
                  {/* 左軸（総資産の折れ線）はdomainを上部の帯だけに、右軸（当月パフォーマンス・取り崩しの棒）はdomainを
                      下部の帯だけに収まるよう広げてあるため、折れ線と棒グラフの描画帯が交差しない。 */}
                  <YAxis yAxisId="left" domain={fireLeftDomain} tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={(v) => `${Math.round(v / 10000)}万`} />
                  <YAxis yAxisId="right" orientation="right" domain={fireRightDomain} tick={{ fontSize: 9, fill: C.textDim }} tickFormatter={(v) => `${Math.round(v / 10000)}万`} />
                  {/* 時点の値はグラフの上（凡例の上）に出すので、グラフ上のポップアップは出さない（縦の線だけ出す） */}
                  <Tooltip content={() => null} cursor={{ stroke: C.textMuted, strokeWidth: 1 }} />
                  <ReferenceLine yAxisId="right" y={0} stroke="#ffffff" strokeWidth={1} />
                  {/* 棒は当月パフォーマンスのみ（取り崩しは棒では表示せず、ツールチップに金額を出す） */}
                  <Bar yAxisId="right" dataKey="monthPerformance" name="当月パフォーマンス" stackId="fire" fill={C.teal} isAnimationActive={false}>
                    {fireChartDataWithSummary.map((p, i) => <Cell key={i} fill={(p.monthPerformance ?? 0) < 0 ? C.rustDeep : C.teal} />)}
                  </Bar>
                  {/* 半期計・年計：月次列ではnullのため何も描画されず、この2列にのみ超過収益合計の棒が立つ。同じstackIdに
                      乗せることで、月次の3分割棒と同じ幅・同じゼロラインから伸びる棒として描画される。プラス/マイナスで
                      色（teal系/rust系の深い色＝月次の色とは明度を変えて「集計値」と分かるようにする）を切り替え、
                      値のラベルを棒の外側（プラスは上・マイナスは下）に直接添える。 */}
                  <Bar yAxisId="right" dataKey="summaryExcessReturn" name="半期計・年計（超過収益）" stackId="fire" isAnimationActive={false} label={(props) => <FireSummaryBarLabel {...props} yen={yen} data={fireChartDataWithSummary} />}>
                    {fireChartDataWithSummary.map((p, i) => <Cell key={i} fill={(p.summaryExcessReturn ?? 0) >= 0 ? C.tealDeep : C.rustDeep} />)}
                  </Bar>
                  <Line yAxisId="left" type="linear" dataKey="totalAssets" name="FIREトライアル総資産（実績）" stroke={C.teal} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
                  <Line yAxisId="left" type="linear" dataKey="spFullInvest" name="VOOフルインベストメント（比較）" stroke={C.amber} strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="text-[10px] mt-2 space-y-0.5" style={{ color: C.textDim }}>
              <div>※FIREトライアルの総資産とは楽天証券口座のみを対象としています。</div>
              <div>※取り崩しは毎月40万円です（グラフには表示せず、グラフの上の欄に金額を表示しています）。</div>
              <div>※VOOフルインベストメントは、各月の起点を「前月末の総資産−当月の取り崩し（6・12月はボーナス込み）」とし、前月末にVOOへ全額投資した場合のその月末の評価額です。同じ月末の実績と並べて表示しています（実績がまだ無い月は表示しません）。</div>
              <div>※ボーナスは6月と12月に、超過収益（月次パフォーマンス－取り崩し40万円）の直近6カ月合計の10％を計上しています。</div>
            </div>
          </>
        ) : <div className="text-xs" style={{ color: C.textDim }}>2026年1月以降のFIREトライアルのデータがありません。</div>}
      </div>

      <PlanVsActualSection planSeries={data.planSeries} yen={yen} />

      <BeginnerTrialSection data={data} holdings={holdings} holdingsAsOf={holdingsAsOf} brokerHoldingHistory={brokerHoldingHistory} brokerSummaries={brokerSummaries} yen={yen} />

      <TradeRankingSection history={tradeHistory} onSave={onSaveTradeHistory} onReset={onResetTradeHistory} />
    </div>
  );
}

// デプロイ済みの最新ビルドIDとこのページのビルドIDを比べる（next.config.ts が version.json を書き出す）。
const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID || "";
async function checkForNewBuild() {
  if (!BUILD_ID) return false;
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return false;
    const j = await res.json();
    return Boolean(j?.buildId) && j.buildId !== BUILD_ID;
  } catch (e) { return false; }
}

/* ---------------- main ---------------- */
export default function DDDashboard() {
  // 起動のショートカットで新しいダッシュボード画面を開いたら、古いダッシュボード画面は閉じる（閉じられないときは「古い画面」と表示）
  const [staleWindow, setStaleWindow] = useState(false);
  useEffect(() => setupLaunchSingleton(() => setStaleWindow(true)), []);
  const [rawSeries, setRawSeries] = useState(SEED_SERIES);
  const [dataSource, setDataSource] = useState("seed");
  const [holdings, setHoldings] = useState(HOLDINGS_DEFAULT);
  const [holdingsSource, setHoldingsSource] = useState("seed");
  const [holdingsAsOf, setHoldingsAsOf] = useState({}); // 口座主ごとの最新CSVデータ日付（YYYY-MM-DD）。楽天証券CSVのファイル名から検出。
  const [riskClassHistory, setRiskClassHistory] = useState(null);
  const handleSaveRiskClassHistory = async (next) => {
    setRiskClassHistory(next);
    try { await storage.set("risk_class_history", JSON.stringify(next || {})); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }; // 月ごとのA〜E評価額の記録（実績パフォーマンス「リスククラスの推移」。lib/riskClassHistory.ts）
  const [brokerHoldingHistory, setBrokerHoldingHistory] = useState({}); // 取り込みごとの銘柄別評価額（⑦の前月比・前年末比用）。{ [broker.key]: [{ date, items }] }
  const [brokerSummaries, setBrokerSummaries] = useState({}); // 証券会社スクショ取込の口座サマリー（iDeCoの評価損益・運用利回り・リスクなど）。{ [broker.key]: BrokerSummary }
  const [overrides, setOverrides] = useState({});
  const [categoryDefaultRanks, setCategoryDefaultRanks] = useState(CATEGORY_DEFAULT_RANK);
  const [checkpoints, setCheckpoints] = useState(DEFAULT_CHECKPOINTS);
  const [period, setPeriod] = useState("1Y");
  const [hidden, setHidden] = useState({ rsi: true }); // RSIは凡例の「RSI(14)」を押したときだけ表示する（既定は非表示）
  const [hiddenCrash, setHiddenCrash] = useState({});
  const [pieView, setPieView] = useState("rank");
  const [bottomPanelTab, setBottomPanelTab] = useState("score"); // 底値判定パネルの表示切替："score"=VOO底値判定 / "forecast"=年騰落率予測（PC・スマホ共通）
  const [modelOverride, setModelOverride] = useState(null); // null = 自動（現在の評価額に応じて選択）
  const [chartTab, setChartTab] = useState("normal");
  // 評価額/DDチャートの対象（"sp500"＝VOO・"qqq"・"gold"の配列、複数選択可）。1つなら評価額/DD%チャート、複数なら評価額のみの比較チャート。
  const [chartSources, setChartSources] = useState(["sp500"]);
  const chartSource = chartSourceMode(chartSources); // "sp500" | "qqq" | "gold" | "multi"
  const toggleChartSource = (key) => setChartSources((prev) => toggleChartSourceList(prev, key));
  // 年比較の選択状態（評価額/DD・プリセット・入力年・非表示にした年）。通常表示と拡大表示で共有し、拡大時にそのまま引き継ぐ
  const [yearCompare, setYearCompare] = useState(YEAR_COMPARE_INITIAL);
  const [selectedCrashId, setSelectedCrashId] = useState(null); // 「過去の暴落との比較」の選択。null中は自動選択（現在のDD推移に最も類似したイベント）に従う
  const [crashAutoFollow, setCrashAutoFollow] = useState(true); // trueの間は経過日数が進むたび自動で最類似イベントに追従。ユーザーが手動選択したらfalseにして固定する
  const [modal, setModal] = useState(null);
  const isMobileAuto = useIsMobile();
  // null=画面幅から自動判定、"mobile"/"pc"=ボタンでの手動固定。端末ごとに好みが分かれるためlocalStorageに保存する。
  const [viewOverride, setViewOverride] = useState(() => {
    try { return localStorage.getItem("dd_view_mode"); } catch (e) { return null; }
  });
  const isMobile = viewOverride ? viewOverride === "mobile" : isMobileAuto;
  // PC（実際は幅の広い画面）上で手動でスマホ表示に切り替えている状態＝実機ではないプレビュー。
  // この場合のみ、画面幅いっぱいに広げず中央にスマホ相当サイズの枠で表示する。実機（isMobileAuto）では従来通り全画面表示のまま。
  const isPreviewFrame = isMobile && !isMobileAuto;
  function toggleViewMode() {
    const next = isMobile ? "pc" : "mobile";
    setViewOverride(next);
    try { localStorage.setItem("dd_view_mode", next); } catch (e) { /* storage unavailable */ }
  }
  const [mobilePage, setMobilePage] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [lifecycle, setLifecycle] = useState(LIFECYCLE_DEFAULT);
  // VOO・QQQ専用 RSIトリガー＆撤退実日数管理の設定（買い・売りRSI、撤退実日数、保有ポジション、基準投入額）。端末間で同期する
  const [rsiTrigger, setRsiTrigger] = useState(DEFAULT_RSI_TRIGGER_SETTINGS);
  // 日経平均：バンドル（1949/5/16〜）より後に追加取得した日次終値（IndexedDB "nikkei_price_history"、端末間で同期）
  const [nkxStored, setNkxStored] = useState([]);
  const [fixedPositions, setFixedPositions] = useState({}); // { [銘柄名]: 理由(空文字可) }
  const [prevSnapshot, setPrevSnapshot] = useState(null); // 詳細サマリー出力の前回スナップショット（差分表示用）
  const [vooQqqSeries, setVooQqqSeries] = useState([]); // 「データ更新」で取得したVOO/QQQ終値（S&P500のDD計算には使わない、CSV出力専用の補助データ）
  const [speedAlertInstrument, setSpeedAlertInstrument] = useState("voo"); // DD加速度アラート詳細モーダルをVOO/QQQどちらの銘柄で開くか（PC上部パネル・スマホの行タップで設定）
  const [bottomScoreInstrument, setBottomScoreInstrument] = useState("voo"); // VOO底値判定パネル・モーダルをVOO/QQQどちらの銘柄で見るか
  const [tradeHistory, setTradeHistory] = useState(null); // 楽天証券の取引履歴CSVから取り込んだ取引（実績パフォーマンス⑧。lib/tradeHistory.ts）
  const [investmentPerformance, setInvestmentPerformance] = useState(null);
  // 投資収支Excelの自動更新：月ごとの入力（楽天CSV・スクショ・手入力。同期する）と、ひな形（最後にアップロードしたExcel。この端末だけに保存）
  const [monthInputs, setMonthInputs] = useState({});
  const monthInputsRef = useRef({});
  const [investmentBaseMeta, setInvestmentBaseMeta] = useState(null); // { fileName, uploadedAt, lastDate }
  const [investmentAutoMsg, setInvestmentAutoMsg] = useState(""); // 投資収支Excelのパース結果（既存のSP500/QQQトラックレコードとは独立したデータソース）
  const [lastSyncedLabel, setLastSyncedLabel] = useState(() => getLastSyncedAt());
  const [syncError, setSyncError] = useState(false);
  const [syncing, setSyncing] = useState(false);
  function setSyncOk(ok) { setLastSyncedLabel(getLastSyncedAt()); setSyncError(!ok); }
  async function handleManualSync() {
    setSyncing(true);
    const pulled = await pullSyncAndApply();
    if (pulled) { window.location.reload(); return; }
    const pushed = await pushSyncNow();
    setSyncOk(pushed);
    setSyncing(false);
  }

  useEffect(() => {
    (async () => {
      // 他端末で更新されたデータがあれば、既存キーのIndexedDB読み込みより先に反映しておく。
      await pullSyncAndApply();
      try {
        const res = await storage.get("voo_price_history");
        // SP500手動入力の終了に伴うロールバック用バックアップ（初回のみ、手動データの写しを別キーに保存。以後は上書きしない）
        if (res && res.value && !(await storage.get("sp500_manual_backup"))) await storage.set("sp500_manual_backup", res.value);
        if (res && res.value) {
          const parsed = JSON.parse(res.value).map((p) => ({ date: parseDateOnly(p.date), price: p.price }));
          if (parsed.length) { setRawSeries(parsed); setDataSource("imported"); }
        }
      } catch (e) { /* no saved data yet — keep bundled seed */ }
      let storedVooQqq = [];
      try {
        // IndexedDBキー名は歴史的経緯で"spy_voo_price_history"のまま（実体はVOO/QQQ/GOLD（XAUUSD）の終値）。
        // 旧レコードのspyフィールドは読み捨てる（SPYは廃止・QQQに置き換え）。
        const resVooQqq = await storage.get("spy_voo_price_history");
        if (resVooQqq && resVooQqq.value) {
          const parsedVooQqq = JSON.parse(resVooQqq.value).map((p) => ({ date: parseDateOnly(p.date), voo: p.voo, qqq: p.qqq, gold: p.gold, goldSrc: p.goldSrc, soxl: p.soxl, soxlSrc: p.soxlSrc }));
          if (parsedVooQqq.length) setVooQqqSeries(parsedVooQqq);
          storedVooQqq = parsedVooQqq;
        }
      } catch (e) { /* no saved voo/qqq data yet */ }
      // VOO/QQQの終値はIndexedDBが端末ごとに独立しているため、手動更新に頼ると端末間で表示が食い違う。
      // ページ読み込みのたびにWorkerから当日終値を自動取得してマージし、どの端末で開いても同じ最新値になるようにする。
      try {
        const resLive = await fetch(STOCK_PRICES_API_URL);
        if (resLive.ok) {
          const live = await resLive.json();
          if (live && live.date && typeof live.voo === "number" && typeof live.qqq === "number") {
            handleAppendVooQqq({ date: parseDateOnly(live.date), voo: live.voo, qqq: live.qqq, ...(typeof live.soxl === "number" ? { soxl: live.soxl } : {}) });
          }
          // ゴールド（XAU/USD）の最新値も同じ応答に含まれる（取得できなかった場合は省略される）
          if (live && live.goldDate && typeof live.gold === "number") handleApplyApiGold([{ date: parseDateOnly(live.goldDate), price: live.gold }]);
        }
      } catch (e) { /* 自動取得失敗（稼働時間外など）— 保存済みデータのまま表示を続行 */ }
      // ゴールドの過去分：未登録なら全期間（2008年〜）、登録済みなら最終日の10日前から毎回APIで取り直し、
      // API登録分を確定した終値で上書きする（起動時の値はその日の取引中の値のことがあるため）。
      // 初回だけは、以前に残った取引中の値を直すため、API登録分を全部取り直す（GOLD_REFETCH_KEY）。
      // CSV/直接入力で登録済みの日は上書きしない（handleApplyApiGold）。
      try {
        const GOLD_REFETCH_KEY = "gold-api-refetch-v1";
        let full = false;
        try { full = localStorage.getItem(GOLD_REFETCH_KEY) !== "done"; } catch (e) { /* 使えないときは直近だけ */ }
        const need = goldHistoryFetchStart(storedVooQqq, new Date(), { full });
        const resGold = await fetch(`${GOLD_HISTORY_API_URL}${need.startDate ? `?start_date=${need.startDate}` : ""}`);
        if (resGold.ok) {
          const j = await resGold.json();
          if (Array.isArray(j.values) && j.values.length) {
            handleApplyApiGold(j.values.map((v) => ({ date: parseDateOnly(v.date), price: v.close })));
            try { localStorage.setItem(GOLD_REFETCH_KEY, "done"); } catch (e) { /* 無視 */ }
          }
        }
      } catch (e) { /* 取得失敗時は保存済みデータのまま（次回起動時に再試行） */ }
      // 日経平均：保存済みの追加分を読み込み、最終日の翌日以降をWorker（Stooq）から取得して足す（毎朝起動時に最新の終値まで）
      try {
        let stored = [];
        const resNkx = await storage.get("nikkei_price_history");
        if (resNkx && resNkx.value) stored = JSON.parse(resNkx.value).map((p) => ({ date: parseDateOnly(p.date), price: p.price }));
        if (stored.length) setNkxStored(stored);
        const start = nkxNextStart(mergeNkx(NKX_BUNDLE_SERIES.slice(-5), stored));
        if (start <= new Date().toISOString().slice(0, 10)) {
          const resN = await fetch(`${NIKKEI_HISTORY_API_URL}?start_date=${start}`);
          if (resN.ok) {
            const j = await resN.json();
            if (Array.isArray(j.values) && j.values.length) handleApplyNkx(j.values.map((v) => ({ date: parseDateOnly(v.date), price: v.close })), stored);
          }
        }
      } catch (e) { /* 取得失敗時は保存済みデータのまま（次回起動時に再試行） */ }
      try {
        const res2 = await storage.get("portfolio_holdings");
        if (res2 && res2.value) {
          const raw2 = JSON.parse(res2.value);
          const hadMissingId = raw2.some((h) => !h.id);
          const withIds = raw2.map((h) => (h.id ? h : { ...h, id: genId() })); // 旧バージョンで保存されたデータにidを補完
          // 口座主の旧値（shin/saki・moomoo証券）を 楽天(shin)/楽天(saki)/moomoo に移行する
          const { list: parsed2, changed: ownerMigrated } = migrateHoldingsOwners(withIds);
          if (parsed2.length) { setHoldings(parsed2); setHoldingsSource("imported"); if (hadMissingId || ownerMigrated) persistHoldings(parsed2); }
        }
      } catch (e) { /* no saved holdings yet — keep default */ }
      try {
        const resAsOf = await storage.get("holdings_as_of");
        if (resAsOf && resAsOf.value) {
          const { map, changed } = migrateAsOfKeys(JSON.parse(resAsOf.value));
          setHoldingsAsOf(map);
          if (changed) persistHoldingsAsOf(map);
        }
      } catch (e) { /* no saved holdings-as-of dates yet */ }
      try {
        const resHh = await storage.get("broker_holding_history");
        if (resHh && resHh.value) setBrokerHoldingHistory(JSON.parse(resHh.value));
      } catch (e) { /* no saved holding history yet */ }
      try {
        const resBs = await storage.get("broker_summaries");
        if (resBs && resBs.value) setBrokerSummaries(JSON.parse(resBs.value));
      } catch (e) { /* no saved broker summaries yet */ }
      try {
        const res3 = await storage.get("classification_overrides");
        if (res3 && res3.value) setOverrides(JSON.parse(res3.value));
      } catch (e) { /* no saved overrides yet */ }
      try {
        const res4 = await storage.get("category_default_ranks");
        if (res4 && res4.value) setCategoryDefaultRanks((prev) => ({ ...prev, ...JSON.parse(res4.value) }));
      } catch (e) { /* no saved category default ranks yet — keep built-in defaults */ }
      try {
        const res5 = await storage.get("portfolio_checkpoints");
        if (res5 && res5.value) setCheckpoints(JSON.parse(res5.value));
      } catch (e) { /* no saved checkpoints yet — keep built-in default */ }
      try {
        const resRsi = await storage.get("rsi_trigger_settings");
        if (resRsi && resRsi.value) setRsiTrigger(normalizeRsiTriggerSettings(JSON.parse(resRsi.value)));
      } catch (e) { /* no saved RSI trigger settings yet — keep defaults */ }
      try {
        const res6 = await storage.get("lifecycle_settings");
        if (res6 && res6.value) setLifecycle((prev) => ({ ...prev, ...JSON.parse(res6.value) }));
      } catch (e) { /* no saved lifecycle settings yet — keep built-in default */ }
      try {
        const res7 = await storage.get("fixed_positions");
        if (res7 && res7.value) setFixedPositions(JSON.parse(res7.value));
      } catch (e) { /* no saved fixed positions yet */ }
      try {
        const res8 = await storage.get("summary_prev_snapshot");
        if (res8 && res8.value) setPrevSnapshot(JSON.parse(res8.value));
      } catch (e) { /* no saved summary snapshot yet */ }
      try {
        const res9 = await storage.get("investment_performance_data");
        if (res9 && res9.value) setInvestmentPerformance(JSON.parse(res9.value));
      } catch (e) { /* no saved investment performance data yet */ }
      try {
        const resMi = await storage.get("investment_month_inputs");
        if (resMi && resMi.value) { const v = JSON.parse(resMi.value); monthInputsRef.current = v; setMonthInputs(v); }
        const resB = await storage.get("investment_excel_base");
        if (resB && resB.value) { const { b64, ...meta } = JSON.parse(resB.value); setInvestmentBaseMeta(meta); }
      } catch (e) { /* 自動更新のデータはまだ無い */ }
      try {
        const resRc = await storage.get("risk_class_history");
        if (resRc && resRc.value) setRiskClassHistory(JSON.parse(resRc.value));
      } catch (e) { /* まだ記録が無い */ }
      try {
        const res10 = await storage.get("trade_history");
        if (res10 && res10.value) setTradeHistory(JSON.parse(res10.value));
      } catch (e) { /* no saved trade history yet */ }
      setHydrated(true);
    })();
  }, []);

  // 画面フォーカス復帰時、他端末での更新をチェックする。サーバーの方が新しければIndexedDBへ反映しリロードして表示に反映する。
  // スマホのホーム画面アプリ（standalone）はバックグラウンドから復帰しても focus が来ないことがあるため visibilitychange でも確認する。
  // あわせて新しいバージョンがデプロイされていないかも確認する（復帰した古いページのコードで取り込むと、更新日など新しい項目が保存されない）。
  useEffect(() => {
    function onFocus() {
      pullSyncAndApply().then((pulled) => {
        if (pulled) window.location.reload();
        else setLastSyncedLabel(getLastSyncedAt());
      });
      checkForNewBuild().then((isNew) => { if (isNew) setPendingReload(true); });
    }
    function onVisible() { if (document.visibilityState === "visible") onFocus(); }
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    // 送信時のマージで他端末の更新を取り込んだら、表示に反映するため再読み込みする
    onSyncMergedFromRemote(() => setPendingReload(true));
    return () => { window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onVisible); onSyncMergedFromRemote(null); };
  }, []);
  // 再読み込みは、モーダル（取り込みのプレビュー・登録結果など）を閉じてから行う
  const [pendingReload, setPendingReload] = useState(false);
  useEffect(() => { if (pendingReload && !modal) window.location.reload(); }, [pendingReload, modal]);

  async function persist(series) {
    try { await storage.set("voo_price_history", JSON.stringify(series.map((p) => ({ date: p.date.toISOString().slice(0, 10), price: p.price })))); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  async function persistVooQqq(series) {
    try { await storage.set("spy_voo_price_history", JSON.stringify(series.map((p) => ({ date: p.date.toISOString().slice(0, 10), voo: p.voo, qqq: p.qqq, gold: p.gold, goldSrc: p.goldSrc, soxl: p.soxl, soxlSrc: p.soxlSrc })))); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  function handleAppendVooQqq(entry) {
    setVooQqqSeries((prev) => {
      const map = new Map(prev.map((p) => [p.date.toISOString().slice(0, 10), p]));
      const key = entry.date.toISOString().slice(0, 10);
      map.set(key, { ...map.get(key), ...entry }); // 同じ日付の他フィールド（CSV取り込み済みのGOLD等）は残す
      const merged = Array.from(map.values()).sort((a, b) => a.date - b.date);
      persistVooQqq(merged);
      return merged;
    });
  }
  // CSV一括取り込み：kindは"qqq"|"voo"|"gold"。同じ日付の既存レコードには該当フィールドのみ上書きで合成する。
  // goldはユーザー登録値（CSV/直接入力）として扱い、API自動取得値より優先する（lib/priceSeries.ts）。
  function handleImportVooQqq(kind, parsedRows) {
    setVooQqqSeries((prev) => {
      const merged = importUserPrices(prev, kind, parsedRows);
      persistVooQqq(merged);
      return merged;
    });
  }
  // Twelve Data APIで自動取得したゴールド終値（[{ date, price }]）を反映する。CSV/直接入力で登録済みの日は上書きしない。
  function handleApplyApiGold(rows) {
    setVooQqqSeries((prev) => {
      const { series, changed } = applyApiGold(prev, rows);
      if (changed) persistVooQqq(series);
      return series;
    });
  }
  // Twelve Data APIで自動取得したSOXL終値（[{ date, price }]）を反映する。CSV/直接入力で登録済みの日は上書きしない（handleApplyApiGoldと同じ仕組み）。
  function handleApplyApiSoxl(rows) {
    setVooQqqSeries((prev) => {
      const { series, changed } = applyApiSoxl(prev, rows);
      if (changed) persistVooQqq(series);
      return series;
    });
  }
  // kind（"qqq"|"voo"|"gold"）のデータのみ削除する。全フィールドが消えた日付のレコードは配列から除去する。
  function handleResetVooQqqField(kind) {
    setVooQqqSeries((prev) => {
      const next = resetPriceField(prev, kind);
      persistVooQqq(next);
      return next;
    });
  }
  // 投資収支Excelの解析結果を保存する（生のExcelファイルは保存せず、パース後の構造化データのみ）。
  // 毎月最新版を丸ごとアップロードし直す運用のため、常に既存データを置き換える（差分マージはしない）。
  function handleSaveInvestmentPerformance(data, rawFile = null) {
    if (rawFile?.buffer) saveInvestmentBase(rawFile.buffer, rawFile.fileName, data);
    setInvestmentPerformance(data);
    storage.set("investment_performance_data", JSON.stringify(data)).then(() => scheduleSyncPush(setSyncOk)).catch(() => { /* storage unavailable */ });
  }
  // ---- 投資収支Excelの自動更新 ----
  // ひな形：アップロードされたExcelそのもの（base64）。この端末だけに保存（同期しない）。ひな形の最後の月以前の自動入力は不要になるので消す。
  async function saveInvestmentBase(buffer, fileName, parsed) {
    try {
      const u8 = new Uint8Array(buffer);
      let bin = ""; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      const lastDate = (await templateLastDate(u8)) ?? lastValidPoint(parsed?.series ?? [], "totalAssets")?.date ?? null;
      const meta = { fileName, uploadedAt: new Date().toISOString(), lastDate };
      await storage.set("investment_excel_base", JSON.stringify({ ...meta, b64: btoa(bin) }));
      setInvestmentBaseMeta(meta);
      if (lastDate) {
        const next = Object.fromEntries(Object.entries(monthInputsRef.current || {}).filter(([d]) => d > lastDate));
        monthInputsRef.current = next; setMonthInputs(next);
        storage.set("investment_month_inputs", JSON.stringify(next)).then(() => scheduleSyncPush(setSyncOk)).catch(() => {});
      }
    } catch (e) { setInvestmentAutoMsg(`ひな形のExcelを保存できませんでした：${e?.message || e}`); }
  }
  async function loadInvestmentBase() {
    const r = await storage.get("investment_excel_base");
    if (!r?.value) return null;
    const o = JSON.parse(r.value);
    const bin = atob(o.b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return { meta: { fileName: o.fileName, uploadedAt: o.uploadedAt, lastDate: o.lastDate }, bytes: u8 };
  }
  const investmentInputsSig = (inputs) => JSON.stringify(Object.values(inputs || {}).sort((a, b) => a.date.localeCompare(b.date)).map((m) => [m.date, m.values]));
  // ひな形＋月ごとの入力から投資収支Excelを作り直し、実績パフォーマンスのデータを更新する（Excelのbytesも返す）
  async function rebuildInvestment(inputs = monthInputsRef.current, { save = true } = {}) {
    const base = await loadInvestmentBase();
    if (!base) return null;
    const r = await buildInvestmentWorkbook(base.bytes, inputs || {});
    const buf = r.bytes.buffer.slice(r.bytes.byteOffset, r.bytes.byteOffset + r.bytes.byteLength);
    const data = await parseInvestmentExcel(buf, base.meta.fileName);
    data.autoUpdate = { baseFile: base.meta.fileName, baseLastDate: base.meta.lastDate, added: r.added, updated: r.updated, builtAt: new Date().toISOString(), sig: investmentInputsSig(inputs) };
    if (save) handleSaveInvestmentPerformance(data);
    return { ...r, data, base };
  }
  // 取り込み（楽天CSV・スクショ・手入力）の値を、その月（月初5日までは前月末）の入力として覚え、Excelを作り直す
  async function recordInvestmentInput(asOf, values, source, monthEnd = null) {
    const month = monthEnd || monthColumnFor(asOf || localYMD());
    if (!month || !values || !Object.keys(values).length) return;
    const next = mergeMonthInput(monthInputsRef.current, month, values, source, asOf || null);
    monthInputsRef.current = next; setMonthInputs(next);
    try { await storage.set("investment_month_inputs", JSON.stringify(next)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  function removeInvestmentMonth(month) {
    const next = { ...monthInputsRef.current }; delete next[month];
    monthInputsRef.current = next; setMonthInputs(next);
    storage.set("investment_month_inputs", JSON.stringify(next)).then(() => scheduleSyncPush(setSyncOk)).catch(() => {});
  }
  // 入力が変わったら（同期で他の端末の取り込みが届いた場合も）、ひな形のある端末で作り直す
  useEffect(() => {
    if (!hydrated || !investmentBaseMeta) return;
    const sig = investmentInputsSig(monthInputs);
    if (investmentPerformance?.autoUpdate?.sig === sig) return;
    const t = setTimeout(() => {
      rebuildInvestment(monthInputs)
        .then((r) => { if (r) setInvestmentAutoMsg(`投資収支を自動更新しました（${[...r.added.map((d) => `${fmtDateSlash(d)}の列を追加`), ...r.updated.map((d) => `${fmtDateSlash(d)}の列を更新`), ...(r.xirrExpanded ? ["XIRR計算シートを全入金分に拡張"] : [])].join("・") || "ひな形のまま"}）`); })
        .catch((e) => setInvestmentAutoMsg(`投資収支の自動更新に失敗しました：${e?.message || e}`));
    }, 400);
    return () => clearTimeout(t);
  }, [hydrated, investmentBaseMeta, monthInputs]); // eslint-disable-line react-hooks/exhaustive-deps
  async function exportInvestmentExcel() {
    const r = await rebuildInvestment(monthInputsRef.current, { save: false });
    if (!r) { setInvestmentAutoMsg("ひな形のExcelがありません。実績パフォーマンスから投資収支Excelを一度アップロードしてください。"); return; }
    const last = r.lastDate || localYMD();
    const name = `${last.replace(/-/g, "")}_投資収支表_TOTAL.xlsx`;
    const blob = new Blob([r.bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setInvestmentAutoMsg(`${name} を出力しました。`);
  }
  function handleSaveTradeHistory(next) {
    setTradeHistory(next);
    storage.set("trade_history", JSON.stringify(next)).then(() => scheduleSyncPush(setSyncOk)).catch(() => { /* storage unavailable */ });
  }
  function handleResetTradeHistory() {
    setTradeHistory(null);
    storage.delete("trade_history").then(() => scheduleSyncPush(setSyncOk)).catch(() => { /* storage unavailable */ });
  }
  function handleResetInvestmentPerformance() {
    setInvestmentPerformance(null);
    storage.delete("investment_performance_data").then(() => scheduleSyncPush(setSyncOk)).catch(() => { /* storage unavailable */ });
  }
  async function persistHoldings(list) {
    try { await storage.set("portfolio_holdings", JSON.stringify(list)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  async function persistBrokerHoldingHistory(map) {
    try { await storage.set("broker_holding_history", JSON.stringify(map)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  async function persistBrokerSummaries(map) {
    try { await storage.set("broker_summaries", JSON.stringify(map)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  async function persistHoldingsAsOf(map) {
    try { await storage.set("holdings_as_of", JSON.stringify(map)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  async function persistOverrides(map) {
    try { await storage.set("classification_overrides", JSON.stringify(map)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  async function persistCategoryDefaultRanks(map) {
    try { await storage.set("category_default_ranks", JSON.stringify(map)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  function handleCategoryDefaultRankChange(category, rank) {
    setCategoryDefaultRanks((prev) => {
      const next = { ...prev, [category]: rank };
      persistCategoryDefaultRanks(next);
      return next;
    });
  }
  async function persistCheckpoints(list) {
    try { await storage.set("portfolio_checkpoints", JSON.stringify(list)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  function handleCheckpointChange(index, field, value) {
    setCheckpoints((prev) => {
      const next = prev.map((cp, i) => (i === index ? { ...cp, [field]: value } : cp));
      persistCheckpoints(next);
      return next;
    });
  }
  // 日経平均の終値（[{date, price}]）を追加・上書きして保存する（API取得・CSV取り込みの共通処理）。base を渡すと、その保存済み分に足す
  function handleApplyNkx(rows, base = null) {
    const apply = (prev) => {
      const merged = mergeNkx(NKX_BUNDLE_SERIES.slice(-1), [...(base ?? prev), ...rows]);
      const next = nkxStoredRows(merged).map((r) => ({ date: parseDateOnly(r.date), price: r.price }));
      storage.set("nikkei_price_history", JSON.stringify(next.map((p) => ({ date: p.date.toISOString().slice(0, 10), price: p.price })))).then(() => scheduleSyncPush(setSyncOk)).catch(() => { /* storage unavailable */ });
      return next;
    };
    setNkxStored((prev) => apply(prev));
  }
  function handleRsiTriggerChange(next) {
    setRsiTrigger(next);
    storage.set("rsi_trigger_settings", JSON.stringify(next)).then(() => scheduleSyncPush(setSyncOk)).catch(() => { /* storage unavailable */ });
  }
  async function persistLifecycle(next) {
    try { await storage.set("lifecycle_settings", JSON.stringify(next)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  function handleLifecycleChange(field, value) {
    setLifecycle((prev) => { const next = { ...prev, [field]: value }; persistLifecycle(next); return next; });
  }
  async function persistFixedPositions(next) {
    try { await storage.set("fixed_positions", JSON.stringify(next)); scheduleSyncPush(setSyncOk); } catch (e) { /* storage unavailable */ }
  }
  function handleFixedPositionChange(name, checked, reason) {
    setFixedPositions((prev) => {
      const next = { ...prev };
      if (checked) next[name] = reason ?? "";
      else delete next[name];
      persistFixedPositions(next);
      return next;
    });
  }
  // 固定ポジションの自動登録：保有銘柄データの中からFIXED_POSITION_AUTO_RULESに一致する銘柄を名称で検索し、
  // まだ固定登録されていなければ自動でfixedPositionsへ追加する（手動チェックし忘れによる売却候補混入を防ぐ）。
  useEffect(() => {
    if (!hydrated || !holdings.length) return;
    const additions = {};
    for (const h of holdings) {
      if (fixedPositions[h.name] !== undefined) continue;
      const rule = FIXED_POSITION_AUTO_RULES.find((r) => r.pattern.test(h.name));
      if (rule) additions[h.name] = rule.reason;
    }
    if (Object.keys(additions).length) {
      setFixedPositions((prev) => {
        const next = { ...prev, ...additions };
        persistFixedPositions(next);
        return next;
      });
    }
  }, [hydrated, holdings, fixedPositions]);
  // 詳細サマリー出力モーダルを閉じた時点の保有内容を「次回比較用」として保存する（次回サマリーの差分表示の基準になる）。
  function handleSaveSnapshot(snapshotHoldings, generatedAt) {
    const snapshot = { generatedAt: generatedAt.toISOString(), holdings: snapshotHoldings.map((h) => ({ name: h.name, amount: h.amount })) };
    setPrevSnapshot(snapshot);
    storage.set("summary_prev_snapshot", JSON.stringify(snapshot)).then(() => scheduleSyncPush(setSyncOk)).catch(() => { /* storage unavailable */ });
  }
  function handleReplace(parsed) { setRawSeries(parsed); setDataSource("imported"); persist(parsed); }
  function handleAppend(entry) {
    setRawSeries((prev) => {
      const map = new Map(prev.map((p) => [p.date.toISOString().slice(0, 10), p]));
      map.set(entry.date.toISOString().slice(0, 10), entry);
      const merged = Array.from(map.values()).sort((a, b) => a.date - b.date);
      persist(merged);
      return merged;
    });
    setDataSource("imported");
  }
  function handleReset() { setRawSeries(SEED_SERIES); setDataSource("seed"); storage.delete("voo_price_history").then(() => scheduleSyncPush(setSyncOk)).catch(() => {}); }
  // 「更新」：この口座主の保有データを新CSVの内容に完全同期する（重複銘柄は新データで上書き、新規銘柄は追加、
  // CSVに含まれなくなった銘柄＝売却済み等は削除）。他の口座主のデータ・分類の記憶（overrides）は影響を受けない。
  // asOf: 取り込んだCSVのファイル名から検出したデータ日付（YYYY-MM-DD）。検出できた場合のみその口座主の最新更新日として記憶する。
  function handleUpdateHoldings(owner, previewRows, asOf, csvSummary = null) {
    recordRakutenSummary(owner, asOf, csvSummary);
    setHoldings((prev) => {
      const incoming = previewRows.map((r) => ({ ...r, owner, id: r.id ?? genId() }));
      const kept = prev.filter((h) => h.owner !== owner);
      const merged = [...kept, ...incoming];
      persistHoldings(merged);
      return merged;
    });
    setHoldingsSource("imported");
    setOverrides((prev) => {
      const next = { ...prev };
      for (const r of previewRows) next[r.name] = { category: r.category, rank: r.rank, currency: r.currency, ...(r.fxManual ? { fxManual: r.fxManual } : {}) };
      persistOverrides(next);
      return next;
    });
    // 更新日：ファイル名から検出したCSVのデータ日付。検出できなければ取込日
    const date = asOf || localYMD();
    setHoldingsAsOf((prev) => { const next = { ...prev, [owner]: date }; persistHoldingsAsOf(next); return next; });
  }
  // 証券会社スクショ取込の「登録」：その証券会社の既存エントリ（前回の個別銘柄＋合算1件）をすべて削除して、新しい個別銘柄に置き換える。
  // summary（buildBrokerSummary）があれば口座サマリーとして保存する。口座主の更新日（凡例・「◯◯時点」表示）は画面の基準日、無ければ登録日。
  function handleRegisterBrokerHoldings(broker, incoming, summary) {
    setHoldings((prev) => {
      const merged = replaceBrokerHoldings(prev, broker, incoming);
      persistHoldings(merged);
      return merged;
    });
    setHoldingsSource("imported");
    if (summary) setBrokerSummaries((prev) => { const next = { ...prev, [broker.key]: summary }; persistBrokerSummaries(next); return next; });
    // 投資収支Excelの自動更新（moomoo・iDeCo・大和コネクト証券・Coincheckの評価額・評価損益）
    if (summary) recordInvestmentInput(summary.asOf || localYMD(), brokerInputs(broker.key, summary), broker.key);
    // 口座の更新日：画面に基準日があればその日付、無ければ登録日
    const date = summary?.asOf || localYMD();
    setHoldingsAsOf((prev) => { const next = { ...prev, [broker.owner]: date }; persistHoldingsAsOf(next); return next; });
    // 銘柄ごとの評価額を履歴に残す（次回以降の取り込みで前月比・前年末比を出すため）
    setBrokerHoldingHistory((prev) => { const next = appendHoldingSnapshot(prev, broker.key, date, incoming); persistBrokerHoldingHistory(next); return next; });
  }
  // 「初期化」：既存の保有資産データ・分類の記憶（overrides）を全て消去し、このCSVの内容のみで作り直す。
  // 楽天証券の残高CSVの■資産合計欄 → 投資収支Excelの楽天（私／妻）の列
  function recordRakutenSummary(owner, asOf, csvSummary) {
    if (!csvSummary) return;
    const who = owner === "楽天(shin)" ? "shin" : owner === "楽天(saki)" ? "saki" : null;
    if (who) recordInvestmentInput(asOf || localYMD(), rakutenInputs(who, csvSummary), `rakuten:${who}`);
  }
  function handleResetAndImportHoldings(owner, previewRows, asOf, csvSummary = null) {
    recordRakutenSummary(owner, asOf, csvSummary);
    const incoming = previewRows.map((r) => ({ ...r, owner, id: r.id ?? genId() }));
    setHoldings(incoming);
    persistHoldings(incoming);
    setHoldingsSource("imported");
    const next = {};
    for (const r of previewRows) next[r.name] = { category: r.category, rank: r.rank, currency: r.currency, ...(r.fxManual ? { fxManual: r.fxManual } : {}) };
    setOverrides(next);
    persistOverrides(next);
    const nextAsOf = { [owner]: asOf || localYMD() };
    setHoldingsAsOf(nextAsOf);
    persistHoldingsAsOf(nextAsOf);
  }
  function handleResetHoldings() { setHoldings(HOLDINGS_DEFAULT); setHoldingsSource("seed"); setHoldingsAsOf({}); storage.delete("portfolio_holdings").catch(() => {}); storage.delete("holdings_as_of").catch(() => {}); setBrokerSummaries({}); storage.delete("broker_summaries").catch(() => {}); setBrokerHoldingHistory({}); storage.delete("broker_holding_history").catch(() => {}); scheduleSyncPush(setSyncOk); }
  // カテゴリー/ランクは銘柄名ごとに（同じ銘柄が複数口座・口座主にあっても揃うよう）まとめて更新し、overridesにも記憶する。
  // 口座主は行固有の情報なので、その行だけを更新する。
  function handleHoldingFieldEdit(id, field, value) {
    const target = holdings.find((h) => h.id === id);
    if (!target) return;
    // カテゴリーを変更した場合、ランクは「カテゴリー別ランク設定」のデフォルト値を自動で割り当てる（個別にさらに手動上書き可）。
    const autoRank = field === "category" ? (categoryDefaultRanks[value] ?? CATEGORY_DEFAULT_RANK[value] ?? "D") : null;
    setHoldings((prev) => {
      const next = field === "owner"
        ? prev.map((h) => (h.id === id ? { ...h, owner: value } : h))
        : prev.map((h) => (h.name === target.name ? { ...h, [field]: value, ...(field === "category" ? { rank: autoRank } : {}) } : h));
      persistHoldings(next);
      return next;
    });
    if (field === "category" || field === "rank" || field === "currency" || field === "fxManual") {
      setOverrides((prev) => {
        const prior = prev[target.name] || { category: target.category, rank: target.rank, currency: target.currency };
        const next = { ...prev, [target.name]: { ...prior, [field]: value, ...(field === "category" ? { rank: autoRank } : {}) } };
        persistOverrides(next);
        return next;
      });
    }
  }
  // 銘柄を削除する。ゴールドプラス系などの分割銘柄（同じ元銘柄名・同じ口座主で、末尾の（カテゴリー）表記だけが異なる対の行）は
  // 片方だけ消すと合計評価額が半分になってしまうため、対になる行があれば両方まとめて消すかどうかを確認する。
  function handleDeleteHolding(id) {
    const target = holdings.find((h) => h.id === id);
    if (!target) return;
    const base = baseHoldingName(target.name);
    const sibling = base !== target.name
      ? holdings.find((h) => h.id !== id && h.owner === target.owner && baseHoldingName(h.name) === base && h.name !== target.name)
      : null;
    if (sibling) {
      const ok = window.confirm(`「${base}」はゴールドプラス系などの分割銘柄です。対になるもう一方の行（${sibling.category}・¥${sibling.amount.toLocaleString()}）も一緒に削除しますか？\n\nOK：2行とも削除　／　キャンセル：削除しない（片方だけの削除は行いません）`);
      if (!ok) return;
      setHoldings((prev) => {
        const next = prev.filter((h) => h.id !== id && h.id !== sibling.id);
        persistHoldings(next);
        return next;
      });
    } else {
      const ok = window.confirm(`「${target.name}」（¥${target.amount.toLocaleString()}）を削除しますか？`);
      if (!ok) return;
      setHoldings((prev) => {
        const next = prev.filter((h) => h.id !== id);
        persistHoldings(next);
        return next;
      });
    }
  }

  // 計算用：保存済みの終値に、同梱の終値（保存済みの値が無い日・項目だけ）を補ったもの（保存はしない）
  const vooQqqFilled = useMemo(() => fillMissingCloses(vooQqqSeries, BUNDLED_CLOSE_ROWS), [vooQqqSeries]);
  const vooCalcSeries = useMemo(() => seriesFromVooQqq(vooQqqFilled, "voo"), [vooQqqFilled]);
  const qqqCalcSeries = useMemo(() => seriesFromVooQqq(vooQqqFilled, "qqq"), [vooQqqFilled]);
  const soxlCalcSeries = useMemo(() => seriesFromVooQqq(vooQqqFilled, "soxl"), [vooQqqFilled]);
  // SP500本系列（DDチャート・年比較・トラックレコード等の全機能の入力）＝ VOO換算の合成シリーズ（lib/sp500Synthetic.ts）。
  // SP500指数の手動入力は終了し、これまでの手動データ（rawSeries＝IndexedDB "voo_price_history"）はバックアップ兼「接続点より前の履歴」として使う。
  // 接続点（SP500とVOOの両方がある最も新しい日）より前＝SP500指数×補正係数、以降＝自動取得のVOO終値。初期バンドルデータ（seed）は接続に使わない。
  const sp500Synthetic = useMemo(() => buildVooEquivalentSeries(dataSource === "seed" ? [] : rawSeries, vooCalcSeries), [rawSeries, vooCalcSeries, dataSource]);
  const sp500Series = sp500Synthetic.series.length ? sp500Synthetic.series : rawSeries;
  // QQQ本系列（DD戦略シミュレーション・CSV出力で使用）＝ QQQ換算の合成シリーズ（lib/qqqSynthetic.ts）。
  // QQQ ETF上場（1999/3/10）より前＝Nasdaq-100指数（バンドル済みNDX_PRE_QQQ_SERIES、出所Stooq）×補正係数、以降＝自動取得のQQQ終値。
  const qqqSynthetic = useMemo(() => buildQqqEquivalentSeries(NDX_PRE_QQQ_SERIES, qqqCalcSeries), [qqqCalcSeries]);
  const qqqSeries = qqqSynthetic.series.length ? qqqSynthetic.series : qqqCalcSeries;
  // SOXL本系列（長尺動画生成で使用）＝ 上場前（lib/soxlPreListingData.ts、SOXXから3倍＋補正値で合成済み）＋ 上場後の実データの合成シリーズ（lib/soxlSynthetic.ts）。
  const soxlSynthetic = useMemo(() => buildSoxlEquivalentSeries(SOXL_PRE_LISTING_SERIES, soxlCalcSeries), [soxlCalcSeries]);
  const soxlSeries = soxlSynthetic.series.length ? soxlSynthetic.series : soxlCalcSeries;
  const d = useMemo(() => computeAll(sp500Series), [sp500Series]);
  const goldSeries = useMemo(() => seriesFromVooQqq(vooQqqSeries, "gold"), [vooQqqSeries]); // ゴールド（XAUUSD）終値。暴落比較の重ね描き用（未取り込みなら空配列）
  // VOO/QQQ自身の実績は期間が短いため、進行確率・速度別確率などのトラックレコード統計は最も長い実績があるSP500（d.trackRecord）を使う。
  // 現在のDD%・経過日数・速度計測（DD3→5%等）はVOO/QQQ自身の評価額の動きをそのまま使う（DD加速度アラートはVOO/QQQのユーザー選択に応じて切り替える仕様）。
  const dVoo = useMemo(() => (vooCalcSeries.length ? computeAll(vooCalcSeries, d.trackRecord) : null), [vooCalcSeries, d.trackRecord]);
  // QQQ側は上場前補正込みのqqqSeries（1985年〜）を使う。ATH・現在DD%等「現在値」はQQQ上場後の実データが変わらない限り
  // 不変（1985〜1999年の補正値が現在の最高値を更新することはないため）だが、QQQ増幅率の中央値（qqqAmplification、
  // 動的配分モデルの入力）は対象エピソードが増える分、より多くの実績に基づいて算出されるようになる。
  // DD加速度アラート用のトラックレコード（節目間の進行確率・速度別バックテスト等）はQQQ自身の拡張履歴（qqqSeries、
  // 上場前補正込みで1985年〜）から独自に算出する（VOOの画面と同じ仕様：各銘柄自身の長期履歴から都度算出）。
  // 動的配分モデル（買い増し額の抑制等）はd.trackRecord（SP500）のみを参照しており、dQqq.trackRecordは表示専用のため、
  // ここを変更してもモデルの計算結果には影響しない。
  const dQqq = useMemo(() => (qqqSeries.length ? computeAll(qqqSeries) : null), [qqqSeries]);
  // SOXLは3倍レバレッジ・半導体セクター集中のため、QQQ版と同じく自身の拡張履歴（soxlSeries）から独自にtrackRecordを算出する
  // （SP500のtrackRecordを借用するとボラティリティの違いにより「下落の頻度」等の統計が実態と大きくずれるため）。
  const dSoxl = useMemo(() => (soxlSeries.length ? computeAll(soxlSeries) : null), [soxlSeries]);
  // 底値判定：SP500全履歴から統計テーブルと「現在のMDDが底値として確定しATH更新に至る確率」をキャッシュせず都度算出する。
  // rawSeriesが更新（日次終値の追加・CSV再取り込み）されるたびにd.FULLが作り直されるため、自動的に再計算される。
  const bottom = useMemo(() => {
    const prices = d.FULL.map((p) => p.price), dates = d.FULL.map((p) => p.date);
    const stats = buildStatsTable(prices, dates);
    return { stats, hold: computeMddHoldProbability(prices, stats) };
  }, [d.FULL]);
  // 底値判定のQQQ版：VOO版（bottom）と全く同じロジック（lib/bottomScore.ts、価格配列のみに依存する汎用関数）を
  // dQqq.FULL（QQQ、上場前はNDX指数をQQQ換算した拡張履歴）に適用するだけ。QQQ未取込（dQqq=null）ならnull。
  const bottomQqq = useMemo(() => {
    if (!dQqq) return null;
    const prices = dQqq.FULL.map((p) => p.price), dates = dQqq.FULL.map((p) => p.date);
    const stats = buildStatsTable(prices, dates);
    return { stats, hold: computeMddHoldProbability(prices, stats) };
  }, [dQqq]);
  // 底値判定のSOXL版（長尺動画「長尺動画作成（SOXL）」用）。bottom/bottomQqqと全く同じロジックをdSoxl.FULLに適用するだけ。
  const bottomSoxl = useMemo(() => {
    if (!dSoxl) return null;
    const prices = dSoxl.FULL.map((p) => p.price), dates = dSoxl.FULL.map((p) => p.date);
    const stats = buildStatsTable(prices, dates);
    return { stats, hold: computeMddHoldProbability(prices, stats) };
  }, [dSoxl]);
  // [Stage E-2] 解説動画作成（ExplainerStudio）の「株式情報」モードが使う、S&P500・SOXLのデータカタログを
  // storage（共有IndexedDB、lib/storage.ts）へ書き出す。長尺動画作成のUIは廃止したが、データの土台
  // （computeLongformAnalysisJSON・buildVideoLongformが作るcatalog/scalarCatalog）はそのまま再利用し、
  // モーダルを開かなくても、データ更新のたびに自動的に最新化する（ExplainerStudio側は読み取るだけ）。
  useEffect(() => {
    // 保存データの読み込み（hydrated）前や、同梱の仮データ（seed）のままの状態で書き出すと、動画側が仮データ
    // （例：1995〜2029年の合成系列）で台本を作ってしまうため、実データが揃ってから書き出す。
    if (!hydrated || dataSource === "seed") return;
    try {
      const jsonOutput = computeLongformAnalysisJSON({ d, crashFrequency: bottom.stats.crashFrequency, generatedAt: new Date(), bottom, instrumentLabel: "SP500" });
      const video = buildVideoLongform(jsonOutput, d, SP500_KANA, DEFAULT_CONTENT_SECTIONS, [], "S&P500");
      const asOf = d.FULL.length ? d.FULL[d.FULL.length - 1].date.toISOString().slice(0, 10) : null;
      // [動画連携] 加速度センサー（lib/accelSensor.ts）をSP500本系列（d.FULL、70年の合成シリーズ）に適用し、
      // 画面表示（AccelSensorCardはVOO単独の2010年〜を対象）とは別に、70年分の標本でExplainerStudio用に書き出す。
      const accel = summarizeAccelForVideo(d.FULL);
      // [動画連携][Stage E-11] 最高値更新ペース（lib/accelSensor.ts）も同じSP500本系列（d.FULL）から算出して書き出す。
      const athPace = summarizeAthPaceForVideo(d.FULL);
      // [動画連携][Stage E-12] 保有期間別ローリングリターン（lib/rollingReturn.ts）も同じSP500本系列から算出して書き出す。
      const rollingReturns = summarizeRollingReturnsForVideo(d.FULL);
      // [動画連携][Stage E-13] 1日の騰落率の区分別「その後」（下落日）も同じSP500本系列から算出して書き出す。
      const dailyMoveDown = summarizeDailyMoveBucketsForVideo(d.FULL);
      // [動画連携][Stage E-14] 類似局面サーチ（lib/analogFinder.ts）も同じSP500本系列から算出して書き出す。
      const analogFinder = findHistoricalAnalogs(d.FULL);
      storage.set("stock-catalog:SP500", JSON.stringify({ asOf, instrumentLabel: "S&P500", catalog: video.catalog, scalarCatalog: video.scalarCatalog, finalReach: video.longMd.finalReach, accel, athPace, rollingReturns, dailyMoveDown, analogFinder })).catch(() => { /* storage unavailable */ });
    } catch (e) { /* 失敗してもダッシュボード本体の動作には影響させない */ }
  }, [d, bottom, hydrated, dataSource]);
  useEffect(() => {
    if (!hydrated || !dSoxl || !bottomSoxl) return; // 読み込み前は上場前の合成データだけになるため書き出さない
    try {
      const jsonOutput = computeLongformAnalysisJSON({ d: dSoxl, crashFrequency: bottomSoxl.stats.crashFrequency, generatedAt: new Date(), bottom: bottomSoxl, instrumentLabel: "SOXL" });
      const video = buildVideoLongform(jsonOutput, dSoxl, "えすおーえっくすえる", DEFAULT_CONTENT_SECTIONS, [], "SOXL");
      const asOf = dSoxl.FULL.length ? dSoxl.FULL[dSoxl.FULL.length - 1].date.toISOString().slice(0, 10) : null;
      // [動画連携] SP500と同じパターンでSOXL本系列にも加速度センサーを適用して書き出す（今後の銘柄追加もこの形を踏襲）。
      const accel = summarizeAccelForVideo(dSoxl.FULL);
      const athPace = summarizeAthPaceForVideo(dSoxl.FULL);
      const rollingReturns = summarizeRollingReturnsForVideo(dSoxl.FULL);
      const dailyMoveDown = summarizeDailyMoveBucketsForVideo(dSoxl.FULL);
      const analogFinder = findHistoricalAnalogs(dSoxl.FULL);
      storage.set("stock-catalog:SOXL", JSON.stringify({ asOf, instrumentLabel: "SOXL", catalog: video.catalog, scalarCatalog: video.scalarCatalog, finalReach: video.longMd.finalReach, accel, athPace, rollingReturns, dailyMoveDown, analogFinder })).catch(() => { /* storage unavailable */ });
    } catch (e) { /* 失敗してもダッシュボード本体の動作には影響させない */ }
  }, [dSoxl, bottomSoxl, hydrated]);
  // [グラフ作成ページ] /chart-studio/ 用：VOO・QQQ・SOXL・GOLDの生の日次終値（{date,close}[]）をそのまま
  // 共有storageへ書き出す。stock-catalog:*（長尺動画用に年単位へ加工済みのカタログ）とは別に、生データを渡す
  // ことで、グラフ作成ページ側が任意の期間（1週間〜最長）・複数年セットを自由に組み立てられるようにする。
  useEffect(() => {
    if (!hydrated || dataSource === "seed") return; // 仮データ（seed）を書き出さない（stock-catalogと同じ理由）
    try {
      storage.set("price-series:VOO", JSON.stringify({ label: "S&P500(VOO)", points: dailyPointsFromFull(d.FULL) })).catch(() => { /* storage unavailable */ });
    } catch (e) { /* 失敗してもダッシュボード本体の動作には影響させない */ }
  }, [d.FULL, hydrated, dataSource]);
  useEffect(() => {
    if (!hydrated || !dQqq) return;
    try {
      storage.set("price-series:QQQ", JSON.stringify({ label: "NQ100(QQQ)", points: dailyPointsFromFull(dQqq.FULL) })).catch(() => { /* storage unavailable */ });
    } catch (e) { /* 失敗してもダッシュボード本体の動作には影響させない */ }
  }, [dQqq, hydrated]);
  useEffect(() => {
    if (!hydrated || !dSoxl) return;
    try {
      storage.set("price-series:SOXL", JSON.stringify({ label: "SOXL", points: dailyPointsFromFull(dSoxl.FULL) })).catch(() => { /* storage unavailable */ });
    } catch (e) { /* 失敗してもダッシュボード本体の動作には影響させない */ }
  }, [dSoxl, hydrated]);
  useEffect(() => {
    if (!hydrated || !goldSeries.length) return;
    try {
      storage.set("price-series:GOLD", JSON.stringify({ label: "GOLD", points: dailyPointsFromFull(goldSeries) })).catch(() => { /* storage unavailable */ });
    } catch (e) { /* 失敗してもダッシュボード本体の動作には影響させない */ }
  }, [goldSeries, hydrated]);
  // VOO底値判定パネル・モーダルで実際に表示する側（QQQ未取込時はVOOに自動フォールバック）。
  const activeBottomInstrument = bottomScoreInstrument === "qqq" && bottomQqq ? "qqq" : "voo";
  const activeBottomBase = activeBottomInstrument === "qqq" ? bottomQqq : bottom;
  const activeBottomFull = activeBottomInstrument === "qqq" ? dQqq.FULL : d.FULL;
  const activeBottomLabel = activeBottomInstrument === "qqq" ? "QQQ" : "VOO";
  // 全ての要素を総合した底値判定（過去の的中度での重み付け・補正、DDごとの毎日の判定の記録）。lib/bottomEnsemble.ts
  const activeBottom = useBottomEnsemble(activeBottomBase, activeBottomFull, activeBottomLabel, hydrated && dataSource !== "seed");
  // 年騰落率予測：底値判定と同じくSP500全履歴（d.FULL）を使う（lib/yearForecast.ts）。直近10年平均・前年類似年の
  // 翌年平均・大統領サイクル平均・当年月末時点類似年、の4指標を、各指標の過去の予測精度（符号一致率）で重み付けして
  // 統合する。rawSeriesが更新されるたびにd.FULLが作り直されるため、自動的に再計算される。
  const forecastYearSeries = useMemo(() => buildYearSeries(d.FULL.map((p) => ({ date: p.date, price: p.price }))), [d.FULL]);
  const forecastYear = useMemo(() => Math.max(...forecastYearSeries.keys()), [forecastYearSeries]);
  const forecastYearPoints = useMemo(() => forecastYearSeries.get(forecastYear) ?? [], [forecastYearSeries, forecastYear]);
  const forecastLatestMonth = useMemo(() => (forecastYearPoints.length ? Number(forecastYearPoints[forecastYearPoints.length - 1].date.slice(5, 7)) : 1), [forecastYearPoints]);
  const yearForecast = useMemo(() => computeYearForecast(d.FULL, forecastYear, forecastLatestMonth), [d.FULL, forecastYear, forecastLatestMonth]);
  const yearForecastTrajectoryData = useMemo(() => yearForecastTrajectory(d.FULL, forecastYear, forecastLatestMonth), [d.FULL, forecastYear, forecastLatestMonth]);
  // 大統領サイクル別季節性（月次）の形を保ちつつ終点を総合予測値に一致させた、年末までの折れ線プロジェクション（ダッシュボードのチャート用）。
  const yearForecastProjectionPath = useMemo(() => yearEndProjectionPath(d.FULL, forecastYear, forecastLatestMonth, yearForecast?.blendedForecastPct ?? null), [d.FULL, forecastYear, forecastLatestMonth, yearForecast]);
  // 今年の年末予測を実績の代わりに使って算出する、来年の予測（拡大画面のみで表示）。
  const nextYearForecast = useMemo(() => computeNextYearForecast(d.FULL, forecastYear, forecastLatestMonth), [d.FULL, forecastYear, forecastLatestMonth]);
  // QQQ・SP500の年間騰落率の相関係数・ベータ（参考統計。年騰落率予測の7指標の加重平均には組み込まない）。
  // 進行中の今年（forecastYear）は実績未確定のため候補から除外する。
  const qqqSpxCorrelation = useMemo(() => (dQqq ? computeQqqSpxCorrelation(d.FULL, dQqq.FULL, forecastYear) : null), [d.FULL, dQqq, forecastYear]);
  // 予測値（年初＝100基準の指数、%）からVOOの概算価格（$）を逆算するための基準価格。現在のVOO実価格（d.currentPrice）と
  // 当年の現在YTD指数（forecastYearPointsの最終値）から、年初時点の基準価格を逆算する。来年の予測は「今年の年末予測＝100」
  // 基準になるため、来年側の概算価格はthisYearStartPriceではなくthisYearEndApproxPriceを使う。
  const thisYearStartPrice = useMemo(() => {
    const lastIndex = forecastYearPoints.length ? forecastYearPoints[forecastYearPoints.length - 1].index : null;
    return lastIndex ? d.currentPrice / (lastIndex / 100) : null;
  }, [forecastYearPoints, d.currentPrice]);
  const thisYearEndApproxPrice = useMemo(() => approxVooPrice(thisYearStartPrice, yearForecast?.blendedForecastPct ?? null), [thisYearStartPrice, yearForecast]);
  // ダッシュボードのチャート用：過去10年の実績（既存のsliceForPeriod、ピーク/トラフ保持の間引き込みをそのまま再利用）。
  const yearForecastHistory = useMemo(() => sliceForPeriod(d.FULL, d.last, "10Y"), [d.FULL, d.last]);
  // 来年単体の季節パス（起点=100）。asOfMonth=0で渡すことで、来年がまだ始まっていない前提の通年パスになる
  // （yearEndProjectionPathはlib変更不要でこのユースケースに対応できる）。
  const nextYearProjectionPath = useMemo(() => yearEndProjectionPath(d.FULL, forecastYear + 1, 0, nextYearForecast?.blendedForecastPct ?? null), [d.FULL, forecastYear, nextYearForecast]);
  // 今年の残り（yearForecastProjectionPath）＋来年全体（nextYearProjectionPath）を、実際の暦日（epoch ms）とVOOの概算$価格に
  // 変換して1本につなげた、チャート表示用の予測区間（点線）。
  const yearForecastChartPath = useMemo(() => {
    if (thisYearStartPrice == null) return null;
    const path = [];
    for (const { doy, indexValue } of yearForecastProjectionPath ?? []) {
      path.push({ x: Date.UTC(forecastYear, 0, 1) + (doy - 1) * 86400000, price: (thisYearStartPrice * indexValue) / 100 });
    }
    if (thisYearEndApproxPrice != null) {
      for (const { doy, indexValue } of nextYearProjectionPath ?? []) {
        path.push({ x: Date.UTC(forecastYear + 1, 0, 1) + (doy - 1) * 86400000, price: (thisYearEndApproxPrice * indexValue) / 100 });
      }
    }
    return path;
  }, [yearForecastProjectionPath, nextYearProjectionPath, thisYearStartPrice, thisYearEndApproxPrice, forecastYear]);
  // 「予測の軌跡」チャート（過去の各月末時点の予測値の推移）に続ける、来年末までの季節性予測区間（%基準）。
  // 今年の残りはyearForecastProjectionPathのindexValue - 100（今年年初=100基準のまま）。来年はnextYearProjectionPathが
  // 「来年年初（＝今年の年末予測）=100」基準なので、yearForecast.blendedForecastPctを使って今年年初からの累積%に変換し、
  // 軌跡チャートの「総合予測」系列とグラフ上で連続するようにする。
  const yearForecastTrajectoryForwardPath = useMemo(() => {
    const path = [];
    for (const { doy, indexValue } of yearForecastProjectionPath ?? []) {
      path.push({ x: Date.UTC(forecastYear, 0, 1) + (doy - 1) * 86400000, forecastPct: indexValue - 100 });
    }
    const basePct = yearForecast?.blendedForecastPct;
    if (basePct != null) {
      for (const { doy, indexValue } of nextYearProjectionPath ?? []) {
        const cumPct = ((1 + basePct / 100) * (indexValue / 100) - 1) * 100;
        path.push({ x: Date.UTC(forecastYear + 1, 0, 1) + (doy - 1) * 86400000, forecastPct: cumPct });
      }
    }
    return path;
  }, [yearForecastProjectionPath, nextYearProjectionPath, yearForecast, forecastYear]);
  const chartData = useMemo(() => sliceForPeriod(d.FULL, d.last, period), [d.FULL, d.last, period]);
  const rangeDays = useMemo(() => { const f = chartData[0].date, l = chartData[chartData.length - 1].date; return Math.round((l - f) / 86400000); }, [chartData]);
  const periodRange = useMemo(() => periodDateRange(d.FULL, d.last, period), [d.FULL, d.last, period]);
  const periodStats = useMemo(() => computePeriodStats(periodRange, d.episodes), [periodRange, d.episodes]);
  // 評価額/DDチャートのQQQソース用（SP500と同じロジックをQQQのトラックレコードに適用）。QQQ未取り込み時はnull。
  const qqqChartData = useMemo(() => (dQqq ? sliceForPeriod(dQqq.FULL, dQqq.last, period) : null), [dQqq, period]);
  const qqqRangeDays = useMemo(() => { if (!qqqChartData) return 0; const f = qqqChartData[0].date, l = qqqChartData[qqqChartData.length - 1].date; return Math.round((l - f) / 86400000); }, [qqqChartData]);
  const qqqPeriodRange = useMemo(() => (dQqq ? periodDateRange(dQqq.FULL, dQqq.last, period) : null), [dQqq, period]);
  const qqqPeriodStats = useMemo(() => (qqqPeriodRange ? computePeriodStats(qqqPeriodRange, dQqq.episodes) : null), [qqqPeriodRange, dQqq]);
  // 評価額/DDチャートのGOLD（XAUUSD）ソース用（SP500・QQQと同じロジックをゴールドの終値に適用）。GOLD未取り込み時はnull。
  const dGold = useMemo(() => (goldSeries.length ? computeAll(goldSeries, d.trackRecord) : null), [goldSeries, d.trackRecord]);
  // 日経平均（1949/5/16〜の日次）。トラックレコード（節目間の進行確率等）は日経自身の長期履歴から算出する。表記は円・東京市場の時間で未更新判定
  const nkxSeries = useMemo(() => mergeNkx(NKX_BUNDLE_SERIES, nkxStored), [nkxStored]);
  const dNkx = useMemo(() => (nkxSeries.length ? computeAll(nkxSeries, undefined, { currency: "JPY", market: "JP" }) : null), [nkxSeries]);
  const nkxView = useMemo(() => {
    if (!dNkx) return null;
    const cd = sliceForPeriod(dNkx.FULL, dNkx.last, period);
    return { d: dNkx, chartData: cd, rangeDays: Math.round((cd[cd.length - 1].date - cd[0].date) / 86400000), periodStats: computePeriodStats(periodDateRange(dNkx.FULL, dNkx.last, period), dNkx.episodes) };
  }, [dNkx, period]);
  const goldView = useMemo(() => {
    if (!dGold) return null;
    const goldChartData = sliceForPeriod(dGold.FULL, dGold.last, period);
    const f = goldChartData[0].date, l = goldChartData[goldChartData.length - 1].date;
    return { d: dGold, chartData: goldChartData, rangeDays: Math.round((l - f) / 86400000), periodStats: computePeriodStats(periodDateRange(dGold.FULL, dGold.last, period), dGold.episodes) };
  }, [dGold, period]);
  // ④QQQ早期警戒モディファイア用：QQQ/SP500の増幅率の中央値（読み込み済みSP500エピソード×QQQ実データから動的算出）。
  const qqqAmplification = useMemo(() => (dQqq ? computeQqqAmplificationStats(d.episodes, dQqq.FULL) : null), [d.episodes, dQqq]);
  // VOO底値判定パネル・モーダルの参考情報（QQQとのDDギャップ）用。動的配分モデルのqqqAmplification（比率・買い増し額の抑制）とは別の指標（pt差・深さバケット別）。
  const qqqGapStats = useMemo(() => (dQqq ? computeQqqGapStats(d.episodes, dQqq.FULL) : null), [d.episodes, dQqq]);
  // 複数選択の比較チャート用：銘柄ごとの { d, chartData, periodStats }（未取り込みの銘柄はnull）。
  const sourceViews = useMemo(() => ({
    sp500: { d, chartData, periodStats },
    qqq: dQqq ? { d: dQqq, chartData: qqqChartData, periodStats: qqqPeriodStats } : null,
    gold: goldView,
    nkx: nkxView,
  }), [d, chartData, periodStats, dQqq, qqqChartData, qqqPeriodStats, goldView, nkxView]);
  // 類似度判定の候補：SP500の全期間データ（d.FULL）からATH比-3%以上の下落局面をすべて検出する。
  // 進行中（ATH未回復）の局面も含めて検出する。類似度判定（rankCrashesBySimilarity）では進行中を除外する。
  const crashPool = useMemo(() => buildHistoricalCrashes(d.FULL, SIMILARITY_MIN_DD, { includeOngoing: true }), [d.FULL]);
  // 現在のDD%推移（経過日数分）に最も類似した過去の局面を判定する。経過日数が進むたび（d.currentEpisodeCurve/d.daysSinceATHの更新時）に再計算される。
  const rankedSimilarCrashes = useMemo(() => rankCrashesBySimilarity(d.currentEpisodeCurve, d.daysSinceATH, crashPool), [d.currentEpisodeCurve, d.daysSinceATH, crashPool]);
  const autoSimilarCrashId = rankedSimilarCrashes[0]?.crash.id ?? null;
  // プルダウンに並べる一覧：-10%以上の暴落すべて＋AUTO_EPISODE_LIST_FROM以降の-3%以上の局面すべて（進行中を含む）＋現状に類似した上位の局面（浅い押し目を含む）。
  const historicalCrashes = useMemo(() => {
    const similarIds = new Set(rankedSimilarCrashes.slice(0, SIMILAR_IN_DROPDOWN).map((r) => r.crash.id));
    return crashPool.filter((c) => c.maxDD <= CRASH_DETECT_MIN_DD || c.start >= AUTO_EPISODE_LIST_FROM || similarIds.has(c.id));
  }, [crashPool, rankedSimilarCrashes]);
  // ユーザーが手動選択（crashAutoFollow=false）していない間は、最類似イベントに自動追従する。手動選択後は次にページを開き直すまで固定。
  useEffect(() => {
    if (crashAutoFollow && autoSimilarCrashId) setSelectedCrashId(autoSimilarCrashId);
  }, [crashAutoFollow, autoSimilarCrashId]);
  const handleSelectCrash = (id) => { setCrashAutoFollow(false); setSelectedCrashId(id); };
  // データ未読込等でidが見つからない場合は先頭にフォールバック。
  const selectedCrash = useMemo(() => crashPool.find((c) => c.id === selectedCrashId) ?? historicalCrashes[0] ?? null, [crashPool, historicalCrashes, selectedCrashId]);
  // 選択中の過去局面（SP500）と同じ期間のNasdaq（QQQ）のDD%推移。QQQデータ開始前の局面ではnull。
  const selectedQqqCrashCurve = useMemo(() => buildQqqCrashCurve(selectedCrash, dQqq?.FULL), [selectedCrash, dQqq]);
  // 同じ期間のゴールド（XAUUSD）の騰落率。ゴールド未取り込み・データ開始前の局面ではnull。
  const selectedGoldCrashCurve = useMemo(() => buildGoldCrashCurve(selectedCrash, goldSeries), [selectedCrash, goldSeries]);
  const comparisonData = useMemo(() => buildComparisonData(d.currentEpisodeCurve, selectedCrash ? [selectedCrash] : [], selectedQqqCrashCurve, selectedGoldCrashCurve), [d.currentEpisodeCurve, selectedCrash, selectedQqqCrashCurve, selectedGoldCrashCurve]);
  const toggle = (k) => setHidden((p) => ({ ...p, [k]: !p[k] }));
  const toggleCrash = (k) => setHiddenCrash((p) => ({ ...p, [k]: !p[k] }));

  // 保有資産データの最終更新日（口座主ごとに検出したCSVのデータ日付）を表示用の文字列にまとめる。
  // 全員分の日付が同じなら1つだけ、異なれば最古〜最新の期間を表示する。1件も検出できていなければnull。
  const holdingsDateLabel = useMemo(() => {
    const owners = [...new Set(holdings.map((h) => h.owner))];
    const entries = owners.map((o) => [o, holdingsAsOf[o]]).filter(([, v]) => v);
    if (!entries.length) return null;
    const uniqueDates = [...new Set(entries.map(([, v]) => v))];
    if (uniqueDates.length === 1) return fmtDateSlash(uniqueDates[0]);
    uniqueDates.sort();
    return `${fmtDateSlash(uniqueDates[0])}〜${fmtDateSlash(uniqueDates[uniqueDates.length - 1])}`; // 口座ごとの日付は「口座」凡例に表示
  }, [holdings, holdingsAsOf]);
  const holdingsDateSuffix = holdingsDateLabel ? <span className="font-normal" style={{ color: C.textDim }}>（{holdingsDateLabel} 時点）</span> : null;
  // 投資収支Excel（実績パフォーマンス）由来のmoomoo証券・Coin Check・iDeCo・大和コネクト証券の評価額を、
  // 楽天証券のholdings配列とは独立に保持したまま、A〜E配分乖離・ポートフォリオ構成の表示用にのみ合算する。
  // holdings自体（楽天証券CSV由来・編集/削除対象）とinvestmentPerformance（投資収支Excel由来）は互いに
  // 影響を与えない：どちらかが更新されても、もう片方の値は再計算されずそのまま使われる。
  // 証券会社スクショ取込で個別銘柄を登録済みの口座（例：moomoo証券）は、投資収支Excel由来の合算額を重複計上しないよう除外する。
  const brokerReplacedLabels = useMemo(() => aggregateLabelsReplacedByBrokers(holdings), [holdings]);
  const virtualHoldingsAll = useMemo(() => buildVirtualHoldingsFromInvestmentPerformance(investmentPerformance), [investmentPerformance]);
  const virtualHoldings = useMemo(() => virtualHoldingsAll.filter((h) => !brokerReplacedLabels.has(h.name)), [virtualHoldingsAll, brokerReplacedLabels]);
  const virtualAggregateLabels = useMemo(() => new Set(virtualHoldingsAll.map((h) => h.name)), [virtualHoldingsAll]);
  const combinedHoldings = useMemo(() => [...holdings, ...virtualHoldings], [holdings, virtualHoldings]);
  // [リスククラスの推移] 今月のA〜E評価額（A〜E配分乖離と同じ合算済みの保有データ）を記録する。値が変わったときだけ保存（月の最後の値が残る）
  useEffect(() => {
    if (!hydrated || holdingsSource === "seed") return;
    // 何月の値か：取り込みの基準日（楽天CSV・スクショ取込・投資収支Excelの口座）のうち最も新しい日の月
    const month = dataMonth([...Object.values(holdingsAsOf || {}), ...Object.values(virtualAccountDates(investmentPerformance))], localYMD(new Date()));
    if (month < RISK_CLASS_START_MONTH) return;
    const next = recordMonth(riskClassHistory, month, amountsByClass(combinedHoldings), new Date().toISOString());
    if (!next) return;
    setRiskClassHistory(next);
    storage.set("risk_class_history", JSON.stringify(next)).then(() => scheduleSyncPush(setSyncOk)).catch(() => { /* storage unavailable */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, holdingsSource, combinedHoldings, riskClassHistory, holdingsAsOf, investmentPerformance]);
  const fxRates = useMemo(() => latestUsdJpyRates(investmentPerformance?.series), [investmentPerformance]); // 為替タブの影響額に使う投資収支Excelの月末ドル円
  // 口座別の凡例に表示する口座ごとの最終更新日（YYYY-MM-DD）。
  // ・楽天CSV・スクショ取込で登録した口座：holdings_as_of。記録が無い取込（更新日の保存に対応する前のバージョンで取り込んだ分）は、
  //   口座サマリー（broker_summaries）の基準日・取込日時で補う。両方あれば新しい方。
  // ・投資収支Excel由来の口座：その口座の値が入っている最後の列の日付。ただしスクショ取込で置き換えた口座には使わない（取込日ではないため）。
  const ownerUpdatedDates = useMemo(() => {
    const out = virtualAccountDates(investmentPerformance);
    for (const label of brokerReplacedLabels) delete out[label];
    const later = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
    for (const s of Object.values(brokerSummaries)) {
      const b = brokerByKey(s.broker);
      if (b) out[b.owner] = later(out[b.owner], s.asOf || localYMD(new Date(s.importedAt)));
    }
    for (const [owner, d] of Object.entries(holdingsAsOf)) out[owner] = later(out[owner], d);
    return out;
  }, [investmentPerformance, brokerReplacedLabels, brokerSummaries, holdingsAsOf]);
  const currentHoldingPct = useMemo(() => currentHoldingPctFromHoldings(combinedHoldings), [combinedHoldings]);
  const currentHoldingAmount = useMemo(() => currentHoldingAmountFromHoldings(combinedHoldings), [combinedHoldings]);
  const rankLabels = useMemo(() => rankCategoryLabels(combinedHoldings), [combinedHoldings]);
  const effectiveModelRow = modelOverride ? (d.trackRecord.dynamicModelRows.find((r) => r.label === modelOverride) ?? d.modelRow) : d.modelRow;
  const blocks = useMemo(() => {
    const AB = { cur: currentHoldingPct.A + currentHoldingPct.B, tgt: effectiveModelRow.A + effectiveModelRow.B };
    const Cb = { cur: currentHoldingPct.C, tgt: effectiveModelRow.C };
    const DE = { cur: currentHoldingPct.D + currentHoldingPct.E, tgt: effectiveModelRow.D + effectiveModelRow.E };
    return { AB, Cb, DE };
  }, [currentHoldingPct, effectiveModelRow]);

  // 暴落比較の凡例：類似暴落（SP500）・SP500（現在）・同じ期間のNasdaq（QQQ）・同じ期間のGOLD（騰落率）。既定はすべて表示で、凡例クリックで個別に表示/非表示を切り替える。
  const crashLegendItems = selectedCrash ? [
    { key: selectedCrash.id, label: crashDisplayName(selectedCrash), color: C.rust },
    { key: "current", label: "VOO（現在）", color: C.teal },
    ...(selectedQqqCrashCurve ? [{ key: "qqq", label: "Nasdaq（QQQ・同期間）", color: C.violet }] : []),
    ...(selectedGoldCrashCurve ? [{ key: "gold", label: "GOLD（同期間・右軸$）", color: C.gold }] : []),
  ] : [];
  const analysis = useMemo(() => buildAnalysis(d, currentHoldingPct, holdingsTotal(combinedHoldings), dQqq, qqqAmplification), [d, currentHoldingPct, combinedHoldings, dQqq, qqqAmplification]);
  // [Stage E-14] 類似局面サーチ（lib/analogFinder.ts）：SP500本系列（d.FULL）から、直近の複数チェックポイント
  // （1・10・30・90・180・252日前の騰落率）が現在と±0.5pt以内で一致する過去日を絞り込み、その後の値動きを重ねる。
  const analogResult = useMemo(() => findHistoricalAnalogs(d.FULL), [d.FULL]);
  const checkpointResults = useMemo(() => {
    const total = holdingsTotal(holdings);
    return checkpoints.map((cp) => evaluateCheckpoint(cp, holdings, total)).filter(Boolean);
  }, [checkpoints, holdings]);

  if (!hydrated) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100dvh", background: C.bg, color: C.textDim, fontFamily: "monospace", fontSize: 13 }}>
        読み込み中…
      </div>
    );
  }

  const appShell = (
    <div
      className={isPreviewFrame ? "flex flex-col" : "w-full flex flex-col"}
      style={{ background: C.bg, color: C.text, height: isPreviewFrame ? "100%" : "100dvh", width: isPreviewFrame ? "100%" : undefined, overflow: "hidden", fontFamily: "'Zen Kaku Gothic New','Hiragino Kaku Gothic ProN',sans-serif" }}
    >
      {staleWindow && (
        <div className="fixed inset-0 flex items-center justify-center p-6" style={{ zIndex: 9999, background: "rgba(5,8,16,0.92)" }}>
          <div className="rounded-lg p-5 max-w-md text-center flex flex-col gap-3" style={{ background: C.panel, border: `1px solid ${C.amber}`, color: C.text }}>
            <div className="text-sm font-bold" style={{ color: C.amber }}>この画面は古い画面です</div>
            <div className="text-xs leading-relaxed" style={{ color: C.textMuted }}>起動のショートカットで新しいダッシュボード画面を開いたため、この画面は使われなくなりました。このタブ（ウィンドウ）は閉じてください。</div>
            <div className="flex gap-2 justify-center">
              <button onClick={() => window.close()} className="text-xs px-3 py-1.5 rounded" style={{ background: C.amber, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }}>この画面を閉じる</button>
              <button onClick={() => setStaleWindow(false)} className="text-xs px-3 py-1.5 rounded" style={{ background: "transparent", color: C.textMuted, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>このまま使う</button>
            </div>
          </div>
        </div>
      )}
      <style>{`
        .mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }
        .force-landscape-inner { position: absolute; top: 50%; left: 50%; }
        @media (orientation: portrait) { .force-landscape-inner { width: 100vh; height: 100vw; transform: translate(-50%, -50%) rotate(90deg); } }
        @media (orientation: landscape) { .force-landscape-inner { width: 100vw; height: 100vh; transform: translate(-50%, -50%); } }
      `}</style>

      {modal?.type === "rsiTrigger" && <FullScreenModal title="RSIトリガー＆撤退実日数管理（VOO・QQQ・日経平均）" onClose={() => setModal(null)}><RsiTriggerPanel settings={rsiTrigger} onChange={handleRsiTriggerChange} dVoo={dVoo} dVooLong={d} dQqq={dQqq} dNkx={dNkx} /></FullScreenModal>}
      {modal?.type === "speedAlert" && (speedAlertInstrument === "qqq" ? dQqq : speedAlertInstrument === "nkx" ? dNkx : dVoo) && <FullScreenModal title={`DD加速度アラート（速度・経過日数の法則・${speedAlertInstrument === "nkx" ? "日経平均" : speedAlertInstrument.toUpperCase()}基準）`} onClose={() => setModal(null)}><SpeedAlertModalContent d={speedAlertInstrument === "qqq" ? dQqq : speedAlertInstrument === "nkx" ? dNkx : dVoo} instrumentLabel={speedAlertInstrument === "nkx" ? "日経平均" : speedAlertInstrument.toUpperCase()} vooSeries={vooCalcSeries} qqqSeries={qqqCalcSeries} isMobile={isMobile} /></FullScreenModal>}
      {modal?.type === "portfolio" && <FullScreenModal title={<>ポートフォリオ構成表{holdingsDateSuffix}</>} onClose={() => setModal(null)}><PortfolioTableContent view={pieView} holdings={holdings} brokerSummaries={brokerSummaries} ownerDates={ownerUpdatedDates} onEditHolding={handleHoldingFieldEdit} onDeleteHolding={handleDeleteHolding} /></FullScreenModal>}
      {modal?.type === "ddTable" && <FullScreenModal title="DD毎のA〜E配分表" onClose={() => setModal(null)}><DDTableContent modelRow={d.modelRow} modelRows={d.trackRecord.dynamicModelRows} holdings={holdings} actualHoldings={combinedHoldings} currentDD={d.currentDD} asOfLabel={holdingsDateLabel} lastSyncedLabel={lastSyncedLabel} /></FullScreenModal>}
      {modal?.type === "modelDebug" && <FullScreenModal title="動的配分モデル デバッグビュー" onClose={() => setModal(null)}><ModelDebugContent d={d} dQqq={dQqq} qqqAmplification={qqqAmplification} /></FullScreenModal>}
      {modal?.type === "investmentUpload" && <FullScreenModal title="投資収支Excel（自動更新のひな形）のアップロード" onClose={() => setModal(null)}><InvestmentUploadModalContent existing={investmentPerformance} onSave={handleSaveInvestmentPerformance} onClose={() => setModal(null)} /></FullScreenModal>}
      {modal?.type === "investmentPerformance" && <FullScreenModal title="実績パフォーマンス" onClose={() => setModal(null)}><InvestmentPerformanceModalContent tradeHistory={tradeHistory} onSaveTradeHistory={handleSaveTradeHistory} onResetTradeHistory={handleResetTradeHistory} data={investmentPerformance} d={d} dQqq={dQqq} holdings={holdings} holdingsAsOf={holdingsAsOf} brokerHoldingHistory={brokerHoldingHistory} brokerSummaries={brokerSummaries} riskClassHistory={riskClassHistory} auto={{ baseMeta: investmentBaseMeta, inputs: monthInputs, message: investmentAutoMsg }} onSaveRiskClassHistory={handleSaveRiskClassHistory} categoryDefaultRanks={categoryDefaultRanks} overrides={overrides} onOpenUpload={() => setModal({ type: "investmentUpload" })} onReset={() => { if (window.confirm("投資収支データを削除しますか？")) { handleResetInvestmentPerformance(); setModal(null); } }} /></FullScreenModal>}
      {modal?.type === "rank" && <FullScreenModal title={`${modal.rank}ランクの保有銘柄`} onClose={() => setModal(null)}><RankHoldingsContent rank={modal.rank} holdings={holdings} onEditHolding={handleHoldingFieldEdit} onDeleteHolding={handleDeleteHolding} /></FullScreenModal>}
      {modal?.type === "crash" && <FullScreenModal title={`${crashDisplayName(modal.crash)}（${modal.crash.start} 〜）と現状の比較`} onClose={() => setModal(null)}><CrashModalContent crash={crashPool.find((c) => c.id === modal.crash.id) ?? modal.crash} daysSinceATH={d.daysSinceATH} currentDD={d.currentDD} currentEpisodeCurve={d.currentEpisodeCurve} qqqFull={dQqq?.FULL ?? null} goldFull={goldSeries} allCrashes={historicalCrashes} onJump={(c) => setModal({ type: "crash", crash: c })} /></FullScreenModal>}
      {modal?.type === "ddChart" && <FullScreenModal title={chartSourceTitle(chartSource)} onClose={() => setModal(null)}><DDChartModalContent initialTab={chartTab} chartData={chartData} rangeDays={rangeDays} d={d} hidden={hidden} toggle={toggle} period={period} setPeriod={setPeriod} periodStats={periodStats} historicalCrashes={historicalCrashes} selectedCrash={selectedCrash} onSelectCrash={handleSelectCrash} comparisonData={comparisonData} hiddenCrash={hiddenCrash} toggleCrash={toggleCrash} crashLegendItems={crashLegendItems} dQqq={dQqq} qqqChartData={qqqChartData} qqqRangeDays={qqqRangeDays} qqqPeriodStats={qqqPeriodStats} goldView={goldView} sourceViews={sourceViews} chartSources={chartSources} onToggleChartSource={toggleChartSource} yearCompare={yearCompare} setYearCompare={setYearCompare} /></FullScreenModal>}
      {modal?.type === "dataInput" && <DataInputModal onClose={() => setModal(null)} synthetic={sp500Synthetic} qqqSynthetic={qqqSynthetic} soxlSynthetic={soxlSynthetic} nkxSeries={nkxSeries} onImportNkx={(rows) => handleApplyNkx(rows)} rawSeries={rawSeries} onReplace={handleReplace} onAppend={handleAppend} onReset={handleReset} source={dataSource} holdings={holdings} onUpdateHoldings={handleUpdateHoldings} onResetAndImportHoldings={handleResetAndImportHoldings} onResetHoldings={handleResetHoldings} holdingsSource={holdingsSource} overrides={overrides} categoryDefaultRanks={categoryDefaultRanks} onCategoryDefaultRankChange={handleCategoryDefaultRankChange} vooQqqSeries={vooQqqSeries} onAppendVooQqq={handleAppendVooQqq} onImportVooQqq={handleImportVooQqq} onApplyApiGold={handleApplyApiGold} onApplyApiSoxl={handleApplyApiSoxl} onResetVooQqqField={handleResetVooQqqField} virtualAggregateLabels={virtualAggregateLabels} onRegisterBrokerHoldings={handleRegisterBrokerHoldings} brokerSummaries={brokerSummaries}
        investmentAuto={{ baseMeta: investmentBaseMeta, inputs: monthInputs, data: investmentPerformance, message: investmentAutoMsg, onSaveManual: (month, values) => recordInvestmentInput(null, values, "manual", month), onRemoveMonth: removeInvestmentMonth, onExport: exportInvestmentExcel, onRebuild: () => rebuildInvestment().then((r) => setInvestmentAutoMsg(r ? "作り直しました。" : "ひな形のExcelがありません。")).catch((e) => setInvestmentAutoMsg(`作り直せませんでした：${e?.message || e}`)) }} />}
      {modal?.type === "checkpointSettings" && <FullScreenModal title="チェックポイント設定" onClose={() => setModal(null)}><CheckpointSettingsContent checkpoints={checkpoints} onCheckpointChange={handleCheckpointChange} holdings={holdings} /></FullScreenModal>}
      {modal?.type === "analogFinder" && <FullScreenModal title="類似局面サーチ（過去の似た値動きとその後）" onClose={() => setModal(null)}><AnalogFinderPanel result={analogResult} instrumentLabel="S&P500" /></FullScreenModal>}
      {modal?.type === "bottomScore" && <FullScreenModal title={activeBottom.hold.applicable ? `${activeBottomLabel}底値判定：${bottomLabel(activeBottomFull, activeBottom.hold.state)} が底値として確定する確率（${activeBottomLabel}実績から都度算出）` : `${activeBottomLabel}底値判定（${activeBottomLabel}実績から都度算出）`} onClose={() => setModal(null)}><BottomScoreModalContent bottom={activeBottom} FULL={activeBottomFull} instrumentLabel={activeBottomLabel} qqqGapStats={qqqGapStats} currentQqqDD={dQqq?.currentDD ?? null} /></FullScreenModal>}
      {modal?.type === "yearForecast" && <FullScreenModal title={`${forecastYear}年 年騰落率予測${yearForecast?.blendedForecastPct != null ? `（総合：${yearForecast.blendedForecastPct > 0 ? "+" : ""}${yearForecast.blendedForecastPct.toFixed(1)}%）` : ""}`} onClose={() => setModal(null)}><YearForecastModalContent forecast={yearForecast} trajectory={yearForecastTrajectoryData} yearPoints={forecastYearPoints} forecastYear={forecastYear} forwardPath={yearForecastTrajectoryForwardPath} nextYearForecast={nextYearForecast} thisYearStartPrice={thisYearStartPrice} thisYearEndApproxPrice={thisYearEndApproxPrice} history={yearForecastHistory} forecastPath={yearForecastChartPath} qqqCorrelation={qqqSpxCorrelation} crashFrequency={bottom.stats.crashFrequency} /></FullScreenModal>}
      {modal?.type === "realHoldingsRanking" && <FullScreenModal title="実質保有銘柄ランキング" onClose={() => setModal(null)}><RealHoldingsRankingContent holdings={combinedHoldings} /></FullScreenModal>}
      {modal?.type === "summary" && <FullScreenModal title="詳細サマリー出力（AI相談用）" onClose={() => setModal(null)}><SummaryModalContent d={d} dVoo={dVoo} dQqq={dQqq} holdings={holdings} detailHoldings={combinedHoldings} holdingsDates={ownerUpdatedDates} currentHoldingPct={currentHoldingPct} effectiveModelRow={effectiveModelRow} blocks={blocks} rankLabels={rankLabels} lifecycle={lifecycle} onLifecycleChange={handleLifecycleChange} fixedPositions={fixedPositions} onFixedPositionChange={handleFixedPositionChange} checkpoints={checkpoints} prevSnapshot={prevSnapshot} onSaveSnapshot={handleSaveSnapshot} crashFrequency={bottom.stats.crashFrequency} /></FullScreenModal>}
      {modal?.type === "mobileChartZoom" && <MobileChartZoomModal onClose={() => setModal(null)} chartData={chartData} rangeDays={rangeDays} d={d} hidden={hidden} toggle={toggle} period={period} setPeriod={setPeriod} periodStats={periodStats} historicalCrashes={historicalCrashes} selectedCrash={selectedCrash} onSelectCrash={handleSelectCrash} comparisonData={comparisonData} hiddenCrash={hiddenCrash} toggleCrash={toggleCrash} crashLegendItems={crashLegendItems} dQqq={dQqq} qqqChartData={qqqChartData} qqqRangeDays={qqqRangeDays} qqqPeriodStats={qqqPeriodStats} goldView={goldView} sourceViews={sourceViews} chartSources={chartSources} onToggleChartSource={toggleChartSource} yearCompare={yearCompare} setYearCompare={setYearCompare} initialTab={chartTab} isRealDevice={isMobileAuto} />}

      {isMobile ? (
        // スマホ版はタイトルを短縮し、「PC表示に切替」を含む全ボタンをアイコンのみで1行にまとめる（PC版のレイアウトはこの分岐の外で従来通り維持）。
        // タップしやすさのため丸ボタンは30px角（幅374px以下の端末は28px）・アイコン16pxとし、横幅を確保するためタイトルは「DD戦略」と日付の2段にする。
        <div className="flex items-center justify-between px-2.5 py-2 shrink-0 gap-2 max-[374px]:px-2" style={{ borderBottom: `1px solid ${C.border}`, background: C.panel2 }}>
          <span className="flex flex-col min-w-0 leading-tight"><span className="text-[13px] font-bold tracking-wide truncate">DD戦略</span><span className="text-[11px] max-[374px]:text-[10px] mono truncate" style={{ color: C.textMuted }}>{usEasternYMD()}</span></span>
          <div className="flex items-center gap-[5px] max-[374px]:gap-1 shrink-0">
            <button onClick={toggleViewMode} title="PC表示に切り替え" className="flex items-center justify-center w-[30px] h-[30px] max-[374px]:w-7 max-[374px]:h-7 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
              <Monitor size={16} />
            </button>
            <button onClick={() => setModal({ type: "summary" })} title="詳細サマリー" className="flex items-center justify-center w-[30px] h-[30px] max-[374px]:w-7 max-[374px]:h-7 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
              <FileText size={16} />
            </button>
            <button onClick={() => setModal({ type: "dataInput" })} title="データ入力・出力" className="flex items-center justify-center w-[30px] h-[30px] max-[374px]:w-7 max-[374px]:h-7 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
              <Database size={16} />
            </button>
            <button onClick={() => setModal({ type: "investmentPerformance" })} title="実績パフォーマンス" className="flex items-center justify-center w-[30px] h-[30px] max-[374px]:w-7 max-[374px]:h-7 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
              <Wallet size={16} />
            </button>
            <button onClick={handleManualSync} title={`今すぐ同期${lastSyncedLabel ? `（最終同期 ${lastSyncedLabel}）` : ""}`} className="flex items-center justify-center w-[30px] h-[30px] max-[374px]:w-7 max-[374px]:h-7 rounded-full" style={{ color: syncError ? C.rust : C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
              <RefreshCw size={16} className={syncing ? "animate-spin" : undefined} />
            </button>
            <span className="flex items-center justify-center gap-1 text-[11px] font-semibold h-[30px] max-[374px]:h-7 px-2 max-[374px]:px-1.5 rounded-full whitespace-nowrap" style={{ color: depthColor(d.currentDD), background: `${depthColor(d.currentDD)}1a`, border: `1px solid ${depthColor(d.currentDD)}44` }}>{d.isDrawdown ? <TrendingDown size={14} /> : <TrendingUp size={14} />} {d.mode}</span>
          </div>
        </div>
      ) : (
      <div className="flex items-center px-4 py-1 shrink-0 gap-2 flex-nowrap overflow-hidden whitespace-nowrap" style={{ borderBottom: `1px solid ${C.border}`, background: C.panel2 }}>
        {/* タイトルの右に「スマホ表示に切替」〜「最高値更新モード」までを常に1行で並べる（折り返さない）。幅が足りない時はタイトルを省略表示にしてボタンは縮めない */}
          <span className="text-sm font-bold tracking-wide mr-1 min-w-0 truncate" title="DD戦略ダッシュボード　VOO(SP500)/QQQ(NQ100)">DD戦略ダッシュボード　VOO(SP500)/QQQ(NQ100)</span>
          <button onClick={toggleViewMode} title="スマホ表示／PC表示を切り替え" className="shrink-0 flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
            <Smartphone size={12} /> スマホ表示に切替
          </button>
          <button onClick={() => setModal({ type: "summary" })} title="詳細サマリー" className="shrink-0 flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
            <FileText size={12} /> 詳細サマリー
          </button>
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/explainer/`} target="_blank" rel="noopener noreferrer" title="ニュース・キーワード解説動画（長尺＋ショート）・別タブで開きます" className="shrink-0 flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer", textDecoration: "none" }}>
            <Clapperboard size={12} /> 解説動画作成
          </a>
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/chart-studio/`} target="_blank" rel="noopener noreferrer" title="動画用グラフ作成（期間・複数年セットを自由に組み合わせて比較）・別タブで開きます" className="shrink-0 flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer", textDecoration: "none" }}>
            <BarChart3 size={12} /> グラフ作成
          </a>
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/chart-video/`} target="_blank" rel="noopener noreferrer" title="ダッシュボードのグラフを動きのある動画にする（資産形成レポートなど・長尺＋ショート）・別タブで開きます" className="shrink-0 flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
            <Film size={12} /> グラフ動画
          </a>
          <button onClick={() => setModal({ type: "dataInput" })} title="データ入力・出力" className="shrink-0 flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
            <Database size={12} /> データ入力・出力
          </button>
          <button onClick={() => setModal({ type: "investmentPerformance" })} title="実績パフォーマンス" className="shrink-0 flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full" style={{ color: C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
            <Wallet size={12} /> 実績パフォーマンス
          </button>
          <button onClick={handleManualSync} title="今すぐ同期" className="shrink-0 flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full" style={{ color: syncError ? C.rust : C.textMuted, background: C.panel, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>
            <RefreshCw size={12} className={syncing ? "animate-spin" : undefined} /> {lastSyncedLabel ? `最終同期 ${lastSyncedLabel}` : "今すぐ同期"}
          </button>
          <span className="shrink-0 flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full" style={{ color: depthColor(d.currentDD), background: `${depthColor(d.currentDD)}1a`, border: `1px solid ${depthColor(d.currentDD)}44` }}>{d.isDrawdown ? <TrendingDown size={12} /> : <TrendingUp size={12} />} {d.mode}</span>
      </div>
      )}

      {isMobile ? (
        // スマホ版は文字・図が小さいという要望に合わせ、7ページ全体をCSS zoomで1.2倍表示する。
        // 各ページはoverflow-y-autoで自身の中身をスクロールできるため、拡大で高さが収まらなくなっても問題ない。
        <div className="flex-1 min-h-0 flex flex-col" style={{ zoom: 1.2 }}>
          <MobilePager
            activeIndex={mobilePage}
            onChange={setMobilePage}
            pages={[
              { key: "ath", label: "評価額/ATH", icon: TrendingUp, content: <MobileAthPage d={d} dVoo={dVoo} dQqq={dQqq} dNkx={dNkx} rsiTrigger={rsiTrigger} onOpenRsiTrigger={() => setModal({ type: "rsiTrigger" })} /> },
              { key: "speed", label: "経過日数", icon: Clock, content: <MobileSpeedPage dVoo={dVoo} dQqq={dQqq} dNkx={dNkx} vooSeries={vooCalcSeries} qqqSeries={qqqCalcSeries} onOpenSpeedAlert={(inst) => { setSpeedAlertInstrument(inst); setModal({ type: "speedAlert" }); }} /> },
              { key: "chart", label: "チャート", icon: Activity, content: <MobileChartPage chartTab={chartTab} setChartTab={setChartTab} chartSources={chartSources} onToggleChartSource={toggleChartSource} sourceViews={sourceViews} chartData={chartData} rangeDays={rangeDays} d={d} dQqq={dQqq} qqqChartData={qqqChartData} qqqRangeDays={qqqRangeDays} qqqPeriodStats={qqqPeriodStats} goldView={goldView} hidden={hidden} toggle={toggle} period={period} setPeriod={setPeriod} periodStats={periodStats} historicalCrashes={historicalCrashes} selectedCrash={selectedCrash} onSelectCrash={handleSelectCrash} comparisonData={comparisonData} hiddenCrash={hiddenCrash} toggleCrash={toggleCrash} crashLegendItems={crashLegendItems} yearCompare={yearCompare} setYearCompare={setYearCompare} onZoom={() => setModal({ type: "mobileChartZoom" })} onOpenCrash={(c) => setModal({ type: "crash", crash: c })} /> },
              { key: "portfolio", label: "構成", icon: Layers, content: <MobilePortfolioPage pieView={pieView} setPieView={setPieView} holdings={combinedHoldings} ownerDates={ownerUpdatedDates} fxRates={fxRates} onOpen={() => setModal({ type: "portfolio" })} onOpenRealHoldingsRanking={() => setModal({ type: "realHoldingsRanking" })} dateLabel={holdingsDateLabel} /> },
              { key: "diff", label: "配分乖離", icon: ListChecks, content: <MobileDiffPage modelOverride={modelOverride} setModelOverride={setModelOverride} d={d} currentHoldingPct={currentHoldingPct} currentHoldingAmount={currentHoldingAmount} effectiveModelRow={effectiveModelRow} rankLabels={rankLabels} blocks={blocks} onOpenRank={(rank) => setModal({ type: "rank", rank })} onOpenDDTable={() => setModal({ type: "ddTable" })} dateLabel={holdingsDateLabel} /> },
              { key: "bottom", label: "VOO底値判定", icon: Gauge, content: <MobileBottomScorePage bottom={activeBottom} FULL={activeBottomFull} instrumentLabel={activeBottomLabel} bottomInstrument={bottomScoreInstrument} setBottomInstrument={setBottomScoreInstrument} qqqAvailable={!!dQqq} onOpen={() => setModal({ type: "bottomScore" })} onOpenForecast={() => setModal({ type: "yearForecast" })} forecast={yearForecast} forecastYear={forecastYear} history={yearForecastHistory} forecastPath={yearForecastChartPath} basePrice={thisYearStartPrice} tab={bottomPanelTab} setTab={setBottomPanelTab} qqqGapStats={qqqGapStats} currentQqqDD={dQqq?.currentDD ?? null} /> },
              { key: "analysis", label: "現状分析", icon: Info, content: <MobileAnalysisPage analysis={analysis} onNavigate={setModal} checkpointResults={checkpointResults} onOpenCheckpointSettings={() => setModal({ type: "checkpointSettings" })} analogResult={analogResult} onOpenAnalogFinder={() => setModal({ type: "analogFinder" })} /> },
            ]}
          />
        </div>
      ) : (
      <div className="flex flex-1 min-h-0">
        <DepthGauge dd={d.currentDD} />

        <div className="flex-1 flex flex-col gap-0 p-2 min-w-0">
          <div style={{ height: dNkx ? 132 : 100, flexShrink: 0 }}><StatusPanel d={d} dVoo={dVoo} dQqq={dQqq} dNkx={dNkx} rsiTrigger={rsiTrigger} onOpenRsiTrigger={() => setModal({ type: "rsiTrigger" })} onOpenSpeedAlert={(inst) => { setSpeedAlertInstrument(inst); setModal({ type: "speedAlert" }); }} /></div>

          <div className="flex-1 flex flex-col" style={{ gap: 0, minHeight: 0 }}>
          {/* 上段（評価額/DDチャート・現状分析）を下段より大きく取る（2:1）。下段はA〜E配分乖離が収まる最小の高さを確保する */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: 4, flex: 2, minHeight: 0 }}>
            {/* top-left: chart */}
            <div style={{ minHeight: 0 }}>
              <Panel
                title={chartTab === "normal" ? chartSourceTitle(chartSource) : chartTab === "year" ? `年比較（${yearCompare?.source === "qqq" ? "QQQ" : yearCompare?.source === "nkx" ? "日経平均" : "VOO"}）` : "過去の暴落との比較（経過日数ベース）"}
                compactHeader
                action={
                  <div className="flex items-center gap-2">
                    <div className="flex gap-0.5 mr-1">{[{ k: "normal", l: "通常" }, { k: "crash", l: "暴落" }, { k: "year", l: "年比較" }].map((t) => (<button key={t.k} onClick={() => setChartTab(t.k)} className="text-[10px] px-1.5 py-0.5 rounded" style={{ color: chartTab === t.k ? C.bg : C.textMuted, background: chartTab === t.k ? C.amber : "transparent", fontWeight: chartTab === t.k ? 700 : 400 }}>{t.l}</button>))}</div>
                    {chartTab === "normal" ? (
                      <>
                        {chartSource === "multi" ? (
                          <ClickLegend items={multiLegendItems(chartSources, sourceViews)} hidden={hidden} onToggle={toggle} />
                        ) : (
                          <ClickLegend items={[{ key: "price", label: "評価額", color: SERIES_COLORS[chartSource] ?? SERIES_COLORS.sp500 }, { key: "dd", label: "DD%", color: C.rust }, { key: "rsi", label: "RSI(14)", color: C.violet }]} hidden={hidden} onToggle={toggle} />
                        )}
                        <DDMarkerToggle hidden={hidden} toggle={toggle} />
                        <PeriodSelect value={period} onChange={setPeriod} />
                        <ChartSourceToggle value={chartSources} onToggle={toggleChartSource} qqqAvailable={!!dQqq} goldAvailable={!!goldView} nkxAvailable={!!sourceViews?.nkx} />
                      </>
                    ) : chartTab === "crash" ? (<ClickLegend items={crashLegendItems} hidden={hiddenCrash} onToggle={toggleCrash} />) : (<button onClick={() => setModal({ type: "ddChart" })} className="text-[10px] underline" style={{ color: C.textDim, background: "transparent", border: "none", cursor: "pointer" }}>拡大表示</button>)}
                  </div>
                }
                className="h-full"
              >
                {chartTab === "normal" ? (
                  <div className="h-full flex flex-col cursor-zoom-in" title="クリックで拡大表示" onClick={() => setModal({ type: "ddChart" })}>
                    {chartSource === "multi" ? <MultiPeriodStatsBar keys={chartSources} views={sourceViews} /> : <PeriodStatsBar periodStats={chartSource === "qqq" ? qqqPeriodStats : chartSource === "gold" ? goldView?.periodStats : chartSource === "nkx" ? nkxView?.periodStats : periodStats} />}
                    <div className="flex-1 min-h-0">
                      {(chartSource === "qqq" && !dQqq) || (chartSource === "gold" && !goldView) || (chartSource === "nkx" && !nkxView) ? (
                        <div className="h-full flex items-center justify-center text-xs text-center px-4" style={{ color: C.textDim }}>{chartSource === "gold" ? "GOLD" : "QQQ"}のトラックレコードが未取り込みです。データ入力・出力画面から{chartSource === "gold" ? "GOLD" : "QQQ"}のCSVを取り込んでください。</div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%" key={`${period}-${chartSources.join("+")}`}>
                          {chartSource === "multi"
                            ? <MultiPriceChartBody keys={chartSources} views={sourceViews} hidden={hidden} />
                            : chartSource === "qqq"
                              ? <EvalDDChartBody chartData={qqqChartData} rangeDays={qqqRangeDays} d={dQqq} hidden={hidden} periodStats={qqqPeriodStats} seriesKey="qqq" />
                              : chartSource === "nkx"
                              ? <EvalDDChartBody chartData={nkxView.chartData} rangeDays={nkxView.rangeDays} d={dNkx} hidden={hidden} periodStats={nkxView.periodStats} showSpyListing={false} seriesKey="nkx" />
                              : chartSource === "gold"
                              ? <EvalDDChartBody chartData={goldView.chartData} rangeDays={goldView.rangeDays} d={dGold} hidden={hidden} periodStats={goldView.periodStats} showSpyListing={false} seriesKey="gold" />
                              : <EvalDDChartBody chartData={chartData} rangeDays={rangeDays} d={d} hidden={hidden} periodStats={periodStats} />}
                        </ResponsiveContainer>
                      )}
                    </div>
                  </div>
                ) : chartTab === "year" ? (
                  <YearComparePanel FULL={d.FULL} qqqFULL={dQqq?.FULL ?? []} nkxFULL={sourceViews?.nkx?.d?.FULL ?? []} state={yearCompare} setState={setYearCompare} />
                ) : (
                  <div className="h-full flex flex-col">
                    <div className="flex items-center gap-2 px-2 pt-1 pb-1.5 flex-wrap shrink-0">
                      {historicalCrashes.length > 0 && (
                        <select
                          value={selectedCrash?.id ?? ""}
                          onChange={(e) => handleSelectCrash(e.target.value)}
                          className="mono text-[11px] rounded px-2 py-1"
                          style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text, cursor: "pointer" }}
                        >
                          {historicalCrashes.map((c) => (<option key={c.id} value={c.id}>{crashButtonLabel(c)}</option>))}
                        </select>
                      )}
                      {selectedCrash && (
                        <button onClick={() => setModal({ type: "crash", crash: selectedCrash })} className="text-[11px] px-2.5 py-1 rounded" style={{ color: C.bg, background: C.teal, fontWeight: 700, border: "none", cursor: "pointer" }}>
                          拡大して詳細比較
                        </button>
                      )}
                      {selectedCrash && ((dQqq && !selectedQqqCrashCurve) || (goldSeries.length > 0 && !selectedGoldCrashCurve)) && <span className="text-[10px]" style={{ color: C.textDim }}>※この局面は{[dQqq && !selectedQqqCrashCurve && "QQQ", goldSeries.length > 0 && !selectedGoldCrashCurve && "GOLD"].filter(Boolean).join("・")}のデータ範囲外のため表示されません</span>}
                    </div>
                    <div className="flex-1 min-h-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={comparisonData} margin={{ top: 12, right: 20, left: 0, bottom: 0 }}>
                          <CartesianGrid stroke={C.borderSoft} vertical={false} />
                          <XAxis dataKey="day" tick={{ fill: C.textDim, fontSize: 10 }} axisLine={{ stroke: C.border }} tickLine={false} label={{ value: "経過日数（下落開始起点）", position: "insideBottom", offset: -2, fill: C.textDim, fontSize: 10 }} />
                          <YAxis domain={comparisonYDomain(comparisonData)} tick={{ fill: C.textDim, fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
              {comparisonData[0]?.gold !== undefined && !hiddenCrash.gold && <YAxis yAxisId="gold" orientation="right" domain={["auto", "auto"]} tick={{ fill: C.gold, fillOpacity: 0.75, fontSize: 10 }} tickFormatter={(v) => `$${Math.round(v).toLocaleString()}`} axisLine={false} tickLine={false} width={52} />}
                          <Tooltip contentStyle={{ background: C.panel, border: `1px solid ${C.border}`, fontSize: 12 }} formatter={goldTooltipFormatter} />
                          {selectedCrash && !hiddenCrash[selectedCrash.id] && <Line type="monotone" dataKey={selectedCrash.id} stroke={C.rust} strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls={false} name={crashDisplayName(selectedCrash)} />}
                          {!hiddenCrash.current && <Line type="monotone" dataKey="current" stroke={C.teal} strokeWidth={2.6} dot={false} isAnimationActive={false} connectNulls={false} name="VOO（現在）" />}
                          {comparisonData[0]?.qqq !== undefined && !hiddenCrash.qqq && <Line type="monotone" dataKey="qqq" stroke={C.violet} strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls={false} name="Nasdaq（QQQ・同期間）" />}
                          {comparisonData[0]?.gold !== undefined && !hiddenCrash.gold && <Line yAxisId="gold" type="monotone" dataKey="gold" stroke={C.gold} strokeOpacity={GOLD_LINE_OPACITY} strokeWidth={1.6} dot={false} isAnimationActive={false} connectNulls={false} name="GOLD（同期間・右軸$）" />}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </Panel>
            </div>

            {/* top-right: AI advice */}
            <div style={{ minHeight: 0 }}>
              <Panel title="現状分析（AI）" className="h-full" hideHeader>
                <div className="p-2.5 flex flex-col gap-1.5 overflow-y-auto h-full">
                  <div>
                    <AnalysisHeading analysis={analysis} />
                    <AnalysisList analysis={analysis} onNavigate={setModal} />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-[10px]" style={{ color: C.textDim }}>チェックポイント</span>
                      <button onClick={() => setModal({ type: "checkpointSettings" })} className="text-[9px] underline" style={{ color: C.textDim, background: "transparent", border: "none", cursor: "pointer" }}>新設・変更</button>
                    </div>
                    {checkpointResults.length > 0 ? (
                      <ul className="text-[11px] leading-tight list-disc pl-3" style={{ color: C.textMuted }}>
                        {checkpointResults.map((r, i) => (<li key={i} style={{ color: r.ok ? C.textMuted : C.rust }}>{r.text}</li>))}
                      </ul>
                    ) : (
                      <div className="text-[11px] leading-tight" style={{ color: C.textDim }}>チェックポイントが設定されていません。「新設・変更」から設定できます。</div>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-[10px]" style={{ color: C.textDim }}>類似局面サーチ</span>
                      <button onClick={() => setModal({ type: "analogFinder" })} className="text-[9px] underline" style={{ color: C.textDim, background: "transparent", border: "none", cursor: "pointer" }}>詳細を見る</button>
                    </div>
                    <div className="text-[11px] leading-tight" style={{ color: C.textMuted }}>{analogSummaryText(analogResult)}</div>
                  </div>
                  <div className="mt-auto flex gap-1.5 text-[10px] leading-tight" style={{ color: C.textDim }}><Info size={11} style={{ flexShrink: 0, marginTop: 1 }} /><span>投資助言ではなく可視化・判断補助です。過去確率は将来を保証しません。</span></div>
                </div>
              </Panel>
            </div>
          </div>

          {/* 下段：ポートフォリオ構成（凡例に口座ごとの更新日を出すため広め）・A〜E配分乖離・底値判定 */}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 0.78fr) minmax(0, 1.22fr) 330px", gap: 4, flex: 1, minHeight: 255 }}>
            {/* bottom-left: portfolio pie */}
            <div style={{ minHeight: 0 }}>
              <Panel title={<><span className="whitespace-nowrap">ポートフォリオ構成</span>{holdingsDateLabel && <span className="block text-[10px] font-normal" style={{ color: C.textDim }}>（{holdingsDateLabel} 時点）</span>}</>} action={<div className="flex items-center gap-0.5">{PIE_VIEW_TABS.map((t) => (<button key={t.k} onClick={() => setPieView(t.k)} title={t.title} className="text-[10px] px-1 py-0.5 rounded whitespace-nowrap" style={{ color: pieView === t.k ? C.bg : C.textMuted, background: pieView === t.k ? C.teal : "transparent", fontWeight: pieView === t.k ? 700 : 400 }}>{t.l}</button>))}<button onClick={() => setModal({ type: "realHoldingsRanking" })} title="実質保有銘柄ランキング（ETF・投信を構成銘柄まで分解して合算）" className="text-[10px] px-1 py-0.5 rounded whitespace-nowrap" style={{ color: C.textMuted, background: "transparent", border: "none", cursor: "pointer" }}>Rkg</button></div>} className="h-full">
                <PortfolioPie view={pieView} holdings={combinedHoldings} onOpen={() => setModal({ type: "portfolio" })} ownerDates={ownerUpdatedDates} fxRates={fxRates} />
              </Panel>
            </div>

            {/* bottom-right: A-E diff */}
            <div style={{ minHeight: 0 }}>
              <Panel title={<>A〜E 配分乖離{holdingsDateSuffix}</>} action={<div className="flex items-center gap-2">
                <select value={modelOverride ?? ""} onChange={(e) => setModelOverride(e.target.value || null)} className="text-[10px] rounded px-1 py-0.5" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.borderSoft}` }}>
                  <option value="">自動（{d.modelRow.label}）</option>
                  {MODEL_ROWS.map((r) => (<option key={r.label} value={r.label}>{r.label}</option>))}
                </select>
                <span className="flex items-center gap-1 text-[9px]" style={{ color: C.textMuted }}><span style={{ width: 8, height: 8, borderRadius: 2, background: C.textMuted, display: "inline-block" }} />実績<span style={{ width: 8, height: 8, borderRadius: 2, background: C.borderSoft, display: "inline-block", marginLeft: 4 }} />モデル</span><button onClick={() => setModal({ type: "ddTable" })} title="DD毎の配分表を表示" style={{ background: "transparent", border: "none", cursor: "pointer" }}><Info size={14} style={{ color: C.textDim }} /></button><button onClick={() => setModal({ type: "modelDebug" })} title="動的配分モデル デバッグビュー（バックテスト統計とポリシー定数の確認用）" style={{ background: "transparent", border: "none", cursor: "pointer" }}><Activity size={14} style={{ color: C.textDim }} /></button></div>} className="h-full">
                <div className="overflow-y-auto no-scrollbar h-full">
                  {CATS.map((cat) => (<DiffBar key={cat} cat={cat} current={currentHoldingPct[cat]} amount={currentHoldingAmount[cat]} target={effectiveModelRow[cat]} label={rankLabels[cat]} holdings={combinedHoldings} onClick={() => setModal({ type: "rank", rank: cat })} />))}
                  <div className="px-3 py-0.5 grid grid-cols-3 gap-1.5">
                    {[{ label: "A+B", ...blocks.AB }, { label: "C", ...blocks.Cb }, { label: "D+E", ...blocks.DE }].map((b) => { const diff = Number((b.cur - b.tgt).toFixed(1)); return (<div key={b.label} className="rounded px-2 py-0.5 text-center" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}><div className="text-[10px]" style={{ color: C.textDim }}>{b.label}</div><div className="mono text-xs font-semibold">{Number(b.cur.toFixed(1))}%</div><div className="mono text-[10px]" style={{ color: Math.abs(diff) >= 4 ? C.rust : C.textMuted }}>{diff > 0 ? "+" : ""}{diff}pt</div></div>); })}
                  </div>
                </div>
              </Panel>
            </div>

            {/* bottom-far-right: 底値判定スコア／年騰落率予測（タブ切替、同じ枠を共用） */}
            <div style={{ minHeight: 0 }}>
              <Panel
                title={bottomPanelTab !== "forecast" ? (activeBottom.hold.applicable ? <>{activeBottomLabel}底値判定 <span className="mono" style={{ color: depthColor(activeBottom.hold.state.mdd) }}>{bottomLabel(activeBottomFull, activeBottom.hold.state)}</span></> : `${activeBottomLabel}底値判定`) : `${forecastYear}年 年間予測`}
                action={<div className="flex items-center gap-1">
                  <div className="flex items-center gap-0.5">
                    {[["score", "底値判定"], ["factors", "内訳"], ["forecast", "年間予測"]].map(([k, l]) => (<button key={k} onClick={() => setBottomPanelTab(k)} className="text-[10px] px-1 py-0.5 rounded whitespace-nowrap" style={{ color: bottomPanelTab === k ? C.bg : C.textMuted, background: bottomPanelTab === k ? C.teal : "transparent", fontWeight: bottomPanelTab === k ? 700 : 400 }}>{l}</button>))}
                  </div>
                  {bottomPanelTab !== "forecast" && <div className="flex items-center gap-0.5">
                    {[["voo", "VOO"], ["qqq", "QQQ"]].map(([k, l]) => (<button key={k} disabled={k === "qqq" && !dQqq} onClick={() => setBottomScoreInstrument(k)} className="text-[10px] px-1 py-0.5 rounded whitespace-nowrap" style={{ color: bottomScoreInstrument === k ? C.bg : C.textMuted, background: bottomScoreInstrument === k ? C.violet : "transparent", fontWeight: bottomScoreInstrument === k ? 700 : 400, opacity: k === "qqq" && !dQqq ? 0.35 : 1, border: "none", cursor: k === "qqq" && !dQqq ? "default" : "pointer" }} title={k === "qqq" && !dQqq ? "QQQのトラックレコードが未取り込みです" : undefined}>{l}</button>))}
                  </div>}
                  <button onClick={() => setModal({ type: bottomPanelTab !== "forecast" ? "bottomScore" : "yearForecast" })} title={bottomPanelTab === "score" ? "条件別の確率・過去事例・統計テーブルを表示" : "4指標の予測値・確率・根拠、予測軌跡を表示"} style={{ background: "transparent", border: "none", cursor: "pointer" }}><Info size={14} style={{ color: C.textDim }} /></button>
                </div>}
                className="h-full"
              >
                {bottomPanelTab === "factors"
                  ? <BottomFactorTable h={activeBottom.hold} ens={activeBottom.ens} compact onOpen={() => setModal({ type: "bottomScore" })} />
                  : bottomPanelTab === "score"
                  ? <BottomScorePanelBody bottom={activeBottom} FULL={activeBottomFull} instrumentLabel={activeBottomLabel} onOpen={() => setModal({ type: "bottomScore" })} qqqGapStats={qqqGapStats} currentQqqDD={dQqq?.currentDD ?? null} />
                  : <YearForecastPanelBody forecast={yearForecast} forecastYear={forecastYear} history={yearForecastHistory} forecastPath={yearForecastChartPath} basePrice={thisYearStartPrice} onOpen={() => setModal({ type: "yearForecast" })} />}
              </Panel>
            </div>
          </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );

  if (isPreviewFrame) {
    // PC上でのスマホ表示プレビュー：実際のスマホ画面幅に近い枠に収め、PC画面の中央に配置する。
    // transform: translateZ(0) により、この枠がposition:fixedな子要素（各種フルスクリーンモーダル・チャート拡大表示）の
    // 基準（containing block）になるため、それらもPC画面全体ではなくこの枠内に収まって表示される。
    return (
      <div style={{ height: "100dvh", width: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: C.panel2, overflow: "hidden", fontFamily: "'Zen Kaku Gothic New','Hiragino Kaku Gothic ProN',sans-serif" }}>
        <div style={{ width: 390, height: "min(844px, 92dvh)", borderRadius: 40, border: "10px solid #05070c", boxShadow: "0 24px 64px rgba(0,0,0,0.55), inset 0 0 0 1px rgba(255,255,255,0.06)", overflow: "hidden", position: "relative", transform: "translateZ(0)" }}>
          {appShell}
        </div>
      </div>
    );
  }
  return appShell;
}
