// 投資収支Excel（ユーザーが毎月月末に手動集計しているファイル）のアップロード・解析。
// 既存のSP500/QQQトラックレコードCSV機能とは完全に独立したデータソース（統合しない）。
//
// パース方針：シートの行番号はユーザーの将来の編集で変わりうるため、行番号にはハードコードで依存せず、
// A列（先頭列）のラベル文字列を都度検索して該当行を特定する。見つからないラベルはエラーとして収集し、
// 呼び出し側（アップロードUI）でユーザーにそのまま提示する（握りつぶさない）。
//
// xlsx（SheetJS）は月1回のアップロード時にしか使わない重いライブラリのため、静的importでは取り込まず、
// parseInvestmentExcel内で動的importする（通常のダッシュボード表示時のバンドルサイズに含めないため）。
import type * as XLSXType from "xlsx";
import { parseTotalMetricsSheet, TOTAL_METRICS_SHEET, type TotalMetrics } from "./totalMetrics.ts";

export interface InvestmentSeriesPoint {
  date: string; // YYYY-MM-DD
  periodYears: number | null;
  totalAssets: number | null;
  principal: number | null;
  realizedReturn: number | null;
  realizedYield: number | null; // %表記（例：8.5 = 8.5%）
  totalReturn: number | null;
  totalYield: number | null; // %表記
  usdJpy?: number | null; // 月末のドル円レート（Sheet1の10行目）。古いバージョンで解析・保存したデータには無い（再アップロードで追加される）
}
export interface InvestmentAccountPoint {
  date: string;
  accounts: Record<string, number | null>;
}
export interface InvestmentMonthlyPoint {
  date: string;
  prevMonthTotal: number | null;
  monthPerformance: number | null;
  withdrawal: number | null;
  excessReturn: number | null;
  bonusReserve: number | null;
}
// ⑥将来の計画・実績：「計 画」セクションの年ごとの総資産（計画）と、実績の総資産（時点/年末）。
export interface InvestmentPlanPoint {
  year: number;
  age: number | null;
  plan: number | null; // 総資産（年末）＝計画
  actual: number | null; // 総資産（時点/年末）＝実績。入力済みの列まで（最初の空欄以降はnull）
}
// ⑦初心者トライアル：「大和コネクト証券」セクションの「私（元本）」「資産評価額」の月次推移。
export interface BeginnerTrialPoint {
  date: string;
  principal: number | null;
  value: number | null;
}
export interface InvestmentPerformanceData {
  series: InvestmentSeriesPoint[];
  planSeries?: InvestmentPlanPoint[]; // 古いバージョンで解析・保存したデータには無い（再アップロードで追加される）
  beginnerTrial?: BeginnerTrialPoint[]; // ⑦初心者トライアル（大和コネクト証券の元本・資産評価額）。同上
  accountSeries: InvestmentAccountPoint[];
  accountRecentChange: Record<string, { monthChange: number | null; yearEndChange: number | null }>;
  monthlySeries: InvestmentMonthlyPoint[];
  // パフォーマンス指標の正本（「TOTAL指標」シート）。null＝旧形式のxlsx（シートが無い）、undefined＝この項目の追加前に解析・保存したデータ（再アップロードで追加される）。
  // Sheet1の53〜59行（TOTAL欄）の利回り・リターン（series.realizedYield/totalYield等）はパフォーマンス指標としては使わない。
  totalMetrics?: TotalMetrics | null;
  errors: string[];
  sourceFileName: string;
  parsedAt: string;
}

const ACCOUNT_LABELS = ["楽天証券（私＋妻）", "moomoo証券", "大和コネクト証券", "Coin Check", "iDeCo"];
const SHEET_NAME = "Sheet1";

// 全角スペース・タブ・連続する空白を正規化してから比較する（Excel側の些細な編集で解析が壊れるのを防ぐ）。
function normalizeLabel(s: unknown): string {
  return String(s ?? "").replace(/[　\t]+/g, " ").replace(/\s+/g, " ").trim();
}
function cellToString(cell: XLSXType.CellObject | undefined): string {
  if (!cell) return "";
  if (typeof cell.w === "string" && cell.w.trim() !== "") return cell.w;
  if (cell.v == null) return "";
  return String(cell.v);
}
// Excelのシリアル値・日付型セル・文字列（YYYY-MM-DD/YYYY/MM/DD/YYYY年MM月DD日等）のいずれでも日付に変換する。
function excelCellToDate(XLSX: typeof XLSXType, cell: XLSXType.CellObject | undefined): Date | null {
  if (!cell || cell.v == null || cell.v === "") return null;
  let d: Date | null = null;
  if (cell.t === "d") {
    d = cell.v instanceof Date ? cell.v : new Date(cell.v as any);
  } else if (cell.t === "n") {
    const parsed = XLSX.SSF.parse_date_code(cell.v as number);
    if (parsed) d = new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d));
  } else if (cell.t === "s") {
    const s = String(cell.v).trim();
    const m = s.match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/);
    if (m) d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  }
  if (!d || Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  if (y < 1990 || y > 2100) return null; // 集計列（前月比等）の数値を誤って日付と解釈しないための健全性チェック
  return d;
}
// 金額セル：カンマ区切り・通貨記号混じりでも頑健にパースする。
function parseNumericCell(cell: XLSXType.CellObject | undefined): number | null {
  if (!cell || cell.v == null || cell.v === "") return null;
  if (typeof cell.v === "number") return cell.v;
  const s = String(cell.v).replace(/[,¥$%\s]/g, "");
  if (s === "" || s === "-" || s === "—") return null;
  const n = parseFloat(s);
  return Number.isNaN(n) ? null : n;
}
// 利回りセル：Excelの%書式（生値が0.085等の小数）の場合は100倍してパーセント表記の数値に揃える。
// 書式情報は読み込みオプションによっては cell.z ではなく整形済みテキスト cell.w にのみ残る場合があるため、
// 実際に確認できたのはcell.w側だった（SheetJSでの読み込み・書き込みの往復で確認済み）ので両方を見る。
function parseYieldCell(cell: XLSXType.CellObject | undefined): number | null {
  const n = parseNumericCell(cell);
  if (n === null) return null;
  const isPercentFormat = (typeof cell?.z === "string" && cell.z.includes("%")) || (typeof cell?.w === "string" && cell.w.includes("%"));
  return isPercentFormat ? Number((n * 100).toFixed(2)) : n;
}
function ymd(d: Date): string { return d.toISOString().slice(0, 10); }

export async function parseInvestmentExcel(arrayBuffer: ArrayBuffer, fileName: string): Promise<InvestmentPerformanceData> {
  const XLSX = await import("xlsx"); // 月1回のアップロード時のみ読み込む重いライブラリ（通常表示時のバンドルには含めない）
  const errors: string[] = [];
  const wb = XLSX.read(arrayBuffer, { type: "array", cellDates: false, cellNF: true });
  const sheetName = wb.SheetNames.includes(SHEET_NAME) ? SHEET_NAME : wb.SheetNames[0];
  if (sheetName !== SHEET_NAME) errors.push(`シート「${SHEET_NAME}」が見つからなかったため、先頭のシート「${sheetName}」を使用しました。`);
  const sheet = wb.Sheets[sheetName];
  if (!sheet || !sheet["!ref"]) {
    errors.push("シートが空、またはデータが見つかりませんでした。");
    return { series: [], planSeries: [], beginnerTrial: [], accountSeries: [], accountRecentChange: {}, monthlySeries: [], totalMetrics: null, errors, sourceFileName: fileName, parsedAt: new Date().toISOString() };
  }
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const get = (r: number, c: number) => sheet[XLSX.utils.encode_cell({ r, c })];

  // ① 日付ヘッダー行（1行目=row0）：列1以降で、ヘッダーが日付として解釈できる列だけを時系列の列として採用する。
  //   「前月比」「前年末比」等の集計列はテキストヘッダーのため自然に除外される（列位置のハードコードはしない）。
  const dateCols: { col: number; date: Date }[] = [];
  for (let c = 1; c <= range.e.c; c++) {
    const d = excelCellToDate(XLSX, get(0, c));
    if (d) dateCols.push({ col: c, date: d });
  }
  if (!dateCols.length) errors.push("1行目に日付として解釈できる列が見つかりませんでした。");
  const lastDateCol = dateCols.length ? dateCols[dateCols.length - 1].col : 0;

  // 「前月比」「前年末比」列：日付列より後ろにある最初の該当ヘッダーを採用する（資産集計セクション専用の集計列）。
  let monthChangeCol: number | null = null, yearEndChangeCol: number | null = null;
  for (let c = lastDateCol + 1; c <= range.e.c; c++) {
    const label = normalizeLabel(cellToString(get(0, c)));
    if (monthChangeCol === null && label === "前月比") monthChangeCol = c;
    if (yearEndChangeCol === null && label === "前年末比") yearEndChangeCol = c;
  }

  // ② A列のラベル→行番号の対応表。
  const rowLabels = new Map<number, string>();
  for (let r = range.s.r; r <= range.e.r; r++) {
    const label = normalizeLabel(cellToString(get(r, 0)));
    if (label) rowLabels.set(r, label);
  }
  const findRows = (label: string): number[] => {
    const norm = normalizeLabel(label);
    const rows: number[] = [];
    for (const [r, l] of rowLabels) if (l === norm) rows.push(r);
    return rows.sort((a, b) => a - b);
  };
  // セクション区切り行（＝A列にラベルはあるが日付列に一切データが無い行）を検出し、任意の行が
  // どのセクションに属するかを判定する。特定のセクション名をハードコードせず汎用的な判定にすることで、
  // 将来シートにセクションが追加・変更されても壊れないようにする。
  const rowHasNoData = (row: number): boolean =>
    dateCols.every(({ col }) => { const c = get(row, col); return !c || c.v == null || c.v === ""; });
  const sectionHeaderRows = [...rowLabels.entries()]
    .filter(([r]) => rowHasNoData(r))
    .map(([r, label]) => ({ row: r, label }))
    .sort((a, b) => a.row - b.row);
  const sectionForRow = (row: number): string => {
    let sec = "（シート先頭・セクション不明）";
    for (const h of sectionHeaderRows) { if (h.row <= row) sec = h.label; else break; }
    return sec;
  };
  // sectionRangeを指定すると行範囲 [start, end) に絞り込んで検索する（同名ラベルが他セクションにもある場合の
  // 誤検出を防ぐ）。範囲内に見つからない場合はシート全体にフォールバックし、その旨をエラーに記録する。
  // 複数見つかった場合は、どのセクションに何件あったかをエラーメッセージに含める（診断用）。
  const findRow = (label: string, sectionRange: { start: number; end: number } | null = null): number | null => {
    const all = findRows(label);
    if (!all.length) { errors.push(`「${label}」の行が見つかりませんでした。`); return null; }
    const scoped = sectionRange ? all.filter((r) => r >= sectionRange.start && r < sectionRange.end) : all;
    const used = scoped.length ? scoped : all;
    if (sectionRange && !scoped.length) errors.push(`「${label}」が対象セクション内に見つからなかったため、シート全体から検索しました（${sectionForRow(used[0])}内の行を使用）。`);
    if (all.length > 1) {
      const others = all.filter((r) => r !== used[0]).map((r) => `${sectionForRow(r)}内(行${r + 1})`).join("、");
      errors.push(`「${label}」の行が複数見つかりました。${sectionForRow(used[0])}内(行${used[0] + 1})の行を使用し、${others}は対象外としました。`);
    }
    return used[0];
  };
  // 「利回（年）」は複数出現するため、直前の行のラベルで区別する。
  const findYieldRowAfter = (prevLabel: string, prevRow: number | null): number | null => {
    if (prevRow === null) return null;
    const candidates = findRows("利回（年）").filter((r) => r === prevRow + 1);
    if (!candidates.length) { errors.push(`「${prevLabel}」の直後にあるはずの「利回（年）」行が見つかりませんでした。`); return null; }
    return candidates[0];
  };
  // 口座名と同じ名前のセクション（例：「moomoo証券」という名前のセクション自体）が見つかった場合、
  // そのセクション内でA列のラベルが口座名と一致するかどうかに関わらず、日付列に最もデータが
  // 入っている行を「その口座の時系列データ行」とみなす。セクション内の実データ行のラベルが必ずしも
  // 口座名と同じとは限らない（例：TOTALセクションと同様に"総資産"等の内部ラベルを持つ場合がある）ため。
  // これは「資産評価額」の行が見つからない場合の最終フォールバックとしてのみ使う
  // （同じセクション内には「私（元本）」「評価損益」等、資産評価額以外の行も存在し、
  // 単純にデータが最も多い行を選ぶだけでは誤った行を拾うことがあるため）。
  const bestDataRowInRange = (start: number, end: number): number | null => {
    let best: number | null = null, bestCount = 0;
    for (let r = start; r < end; r++) {
      const count = dateCols.filter(({ col }) => { const c = get(r, col); return c && c.v != null && c.v !== ""; }).length;
      if (count > bestCount) { bestCount = count; best = r; }
    }
    return best;
  };
  const ASSET_VALUE_ROW_LABEL = "資産評価額";
  // 口座セクション内で「資産評価額」ラベルの行を明示的に探す。「私（元本）」「評価損益」等の
  // 似た行と混同しないよう、正規化後のラベル完全一致のみを対象とする。
  const findLabeledRowInRange = (label: string, start: number, end: number): number | null => {
    const norm = normalizeLabel(label);
    for (let r = start; r < end; r++) {
      const l = rowLabels.get(r);
      if (l && normalizeLabel(l) === norm) return r;
    }
    return null;
  };
  // 口座別内訳（資産集計）の行：口座名と同名のラベルが複数セクションに存在しうる
  // （例：口座ごとの明細セクションだけでなく、"TOTAL"セクション内の内訳行としても同じラベルが出現する）。
  // 実際のシートで確認された優先順位で選ぶ：
  //   ①その口座名と同じ名前のセクション自体があれば、その中の「資産評価額」ラベルの行
  //   ②同セクション内に「資産評価額」が無ければ、その中でデータが最も多い行（フォールバック）
  //   ③口座名ラベルに完全一致する行のうち、「資産集計」セクション内の行
  //   ④口座名ラベルに完全一致する行のうち、"TOTAL"セクション以外の行（TOTAL内の同名行は口座別の
  //     内訳表記であり時系列データ本体ではないため対象外）
  //   ⑤それでも無ければ先頭に見つかった行
  const findAccountRow = (label: string): number | null => {
    const norm = normalizeLabel(label);
    const ownSectionHeader = sectionHeaderRows.find((h) => normalizeLabel(h.label) === norm);
    if (ownSectionHeader) {
      const sectionEnd = sectionHeaderRows.find((h) => h.row > ownSectionHeader.row)?.row ?? range.e.r + 1;
      const assetValueRow = findLabeledRowInRange(ASSET_VALUE_ROW_LABEL, ownSectionHeader.row + 1, sectionEnd);
      if (assetValueRow !== null) return assetValueRow;
      errors.push(`「${label}」セクション（行${ownSectionHeader.row + 1}）内に「${ASSET_VALUE_ROW_LABEL}」の行が見つからなかったため、セクション内でデータが最も多い行を代わりに使用します。`);
      const best = bestDataRowInRange(ownSectionHeader.row + 1, sectionEnd);
      if (best !== null) return best;
      errors.push(`「${label}」という名前のセクション（行${ownSectionHeader.row + 1}）は見つかりましたが、その中にデータのある行が見つかりませんでした。別の行にフォールバックします。`);
    }
    const all = findRows(label);
    if (!all.length) { errors.push(`「${label}」の行が見つかりませんでした。`); return null; }
    // セクション見出し行自身（例：「moomoo証券」という名前のセクションの見出し行）は日付列にデータを
    // 持たないため、たとえ同名ラベルでもデータ行の候補からは除外する（そうしないと空のデータしか
    // 持たない見出し行を「口座名と同じセクション内の行」として誤って採用してしまう）。
    const withData = all.filter((r) => !rowHasNoData(r));
    const candidates = withData.length ? withData : all;
    const inAssetSummary = candidates.find((r) => normalizeLabel(sectionForRow(r)) === "資産集計");
    const outsideTotal = candidates.find((r) => normalizeLabel(sectionForRow(r)) !== "TOTAL");
    const chosen = inAssetSummary ?? outsideTotal ?? candidates[0];
    if (all.length > 1) {
      const others = all.filter((r) => r !== chosen).map((r) => `${sectionForRow(r)}内(行${r + 1})`).join("、");
      errors.push(`「${label}」の行が複数見つかりました。${sectionForRow(chosen)}内(行${chosen + 1})の行を使用し、${others}は対象外としました。`);
    }
    return chosen;
  };

  const extractRowSeries = (row: number | null, parse: (cell: XLSXType.CellObject | undefined) => number | null): (number | null)[] =>
    dateCols.map(({ col }) => (row === null ? null : parse(get(row, col))));

  const periodRow = findRow("期間（年）");
  const totalAssetsRow = findRow("総資産");
  const principalRow = findRow("元本");
  const realizedReturnRow = findRow("リターン（売却益+配当）");
  const realizedYieldRow = findYieldRowAfter("リターン（売却益+配当）", realizedReturnRow);
  const totalReturnRow = findRow("トータルリターン（リターン+評価益）");
  const totalYieldRow = findYieldRowAfter("トータルリターン（リターン+評価益）", totalReturnRow);

  const periodVals = extractRowSeries(periodRow, parseNumericCell);
  const totalAssetsVals = extractRowSeries(totalAssetsRow, parseNumericCell);
  const principalVals = extractRowSeries(principalRow, parseNumericCell);
  const realizedReturnVals = extractRowSeries(realizedReturnRow, parseNumericCell);
  const realizedYieldVals = extractRowSeries(realizedYieldRow, parseYieldCell);
  const totalReturnVals = extractRowSeries(totalReturnRow, parseNumericCell);
  const totalYieldVals = extractRowSeries(totalYieldRow, parseYieldCell);

  // 月末のドル円レート：Sheet1の10行目（row9）。ユーザー指定の固定行のため、他の行と違いラベルではなく行番号で読む。
  // ドル円としてありえない値（50〜300円の範囲外）は別の行を読んでいるとみなしてnullにする。
  const FX_RATE_ROW = 9;
  const usdJpyVals = extractRowSeries(FX_RATE_ROW, parseNumericCell).map((v) => (v != null && v >= 50 && v <= 300 ? v : null));
  if (dateCols.length && !usdJpyVals.some((v) => v != null)) errors.push("10行目に月末のドル円レート（50〜300円の数値）が見つかりませんでした（為替の影響額は表示されません）。");

  const series: InvestmentSeriesPoint[] = dateCols.map(({ date }, i) => ({
    date: ymd(date), periodYears: periodVals[i], totalAssets: totalAssetsVals[i], principal: principalVals[i],
    realizedReturn: realizedReturnVals[i], realizedYield: realizedYieldVals[i], totalReturn: totalReturnVals[i], totalYield: totalYieldVals[i],
    usdJpy: usdJpyVals[i],
  }));

  // FREトライアル（楽天証券のみ）セクション：直近月次パフォーマンス。
  const prevMonthTotalRow = findRow("総資産（前月末/月初）");
  const monthPerformanceRow = findRow("当月パフォーマンス（当月－前月）");
  const withdrawalRow = findRow("取り崩し（当月生活費/月初資金移動）");
  const excessReturnRow = findRow("超過収益（当月パフォーマンス‐取り崩し）");
  const bonusReserveRow = findRow("ボーナス（6・12月）原資");
  const prevMonthTotalVals = extractRowSeries(prevMonthTotalRow, parseNumericCell);
  const monthPerformanceVals = extractRowSeries(monthPerformanceRow, parseNumericCell);
  const withdrawalVals = extractRowSeries(withdrawalRow, parseNumericCell);
  const excessReturnVals = extractRowSeries(excessReturnRow, parseNumericCell);
  const bonusReserveVals = extractRowSeries(bonusReserveRow, parseNumericCell);
  const monthlySeries: InvestmentMonthlyPoint[] = dateCols.map(({ date }, i) => ({
    date: ymd(date), prevMonthTotal: prevMonthTotalVals[i], monthPerformance: monthPerformanceVals[i],
    withdrawal: withdrawalVals[i], excessReturn: excessReturnVals[i], bonusReserve: bonusReserveVals[i],
  }));

  // 口座別内訳：口座開設前の空欄は0円ではなくnull（データなし）として扱う。
  const accountRows: Record<string, number | null> = {};
  for (const label of ACCOUNT_LABELS) accountRows[label] = findAccountRow(label);
  const accountSeries: InvestmentAccountPoint[] = dateCols.map(({ date }, i) => ({
    date: ymd(date),
    accounts: Object.fromEntries(ACCOUNT_LABELS.map((label) => {
      const row = accountRows[label];
      return [label, row === null ? null : parseNumericCell(get(row, dateCols[i].col))];
    })),
  }));
  const accountRecentChange: Record<string, { monthChange: number | null; yearEndChange: number | null }> = {};
  for (const label of ACCOUNT_LABELS) {
    const row = accountRows[label];
    accountRecentChange[label] = {
      monthChange: row !== null && monthChangeCol !== null ? parseNumericCell(get(row, monthChangeCol)) : null,
      yearEndChange: row !== null && yearEndChangeCol !== null ? parseNumericCell(get(row, yearEndChangeCol)) : null,
    };
  }

  const planSeries = extractPlanSeries(range, get, rowLabels, errors);

  // ⑦初心者トライアル：「大和コネクト証券」セクション内の「私（元本）」「資産評価額」の行（他セクションの同名行と混同しないようセクション内に限定）
  const beginnerTrial: BeginnerTrialPoint[] = (() => {
    const label = "大和コネクト証券";
    const header = sectionHeaderRows.find((h) => normalizeLabel(h.label) === label);
    if (!header) { errors.push(`⑦初心者トライアル：「${label}」セクションが見つかりませんでした。`); return []; }
    const end = sectionHeaderRows.find((h) => h.row > header.row)?.row ?? range.e.r + 1;
    const principalRow = findLabeledRowInRange("私（元本）", header.row + 1, end);
    const valueRow = findLabeledRowInRange(ASSET_VALUE_ROW_LABEL, header.row + 1, end);
    if (principalRow === null) errors.push(`⑦初心者トライアル：「${label}」セクション内に「私（元本）」の行が見つかりませんでした。`);
    if (valueRow === null) errors.push(`⑦初心者トライアル：「${label}」セクション内に「資産評価額」の行が見つかりませんでした。`);
    const pv = extractRowSeries(principalRow, parseNumericCell), vv = extractRowSeries(valueRow, parseNumericCell);
    return dateCols.map(({ date }, i) => ({ date: ymd(date), principal: pv[i], value: vv[i] }));
  })();

  // パフォーマンス指標：「TOTAL指標」シートがあればその値を採用する（値はキャッシュ値を読む）。無ければ旧形式としてnull。
  let totalMetrics: TotalMetrics | null = null;
  const totalSheet = wb.Sheets[TOTAL_METRICS_SHEET];
  if (totalSheet && totalSheet["!ref"]) {
    const rows = XLSX.utils.sheet_to_json(totalSheet, { header: 1, raw: true, defval: null, blankrows: true }) as unknown[][];
    const parsed = parseTotalMetricsSheet(rows);
    totalMetrics = parsed.metrics;
    errors.push(...parsed.errors);
  } else if (wb.SheetNames.includes(TOTAL_METRICS_SHEET)) {
    errors.push(`シート「${TOTAL_METRICS_SHEET}」が空のため、パフォーマンス指標（TWR/XIRR）を読み込めませんでした。`);
  }

  errors.push(...excelSanityWarnings(series, accountSeries, totalMetrics));
  return { series, planSeries, beginnerTrial, accountSeries, accountRecentChange, monthlySeries, totalMetrics, errors, sourceFileName: fileName, parsedAt: new Date().toISOString() };
}

// ⑥将来の計画・実績：「計 画」行（年）・「年齢」行・「総資産（年末）」行（計画）・「総資産（時点/年末）」行（実績）を読む。
// 他の行と同じくA列のラベルで行を特定する（「計 画」の空白・全角/半角括弧の違いは無視）。年齢・総資産の行は「計 画」行より下で最初に
// 見つかった行を使う。ラベルが見つからない場合は、作成時点のシートの行番号（88・90・107・114行目）を使い、その旨をエラーに記録する。
const PLAN_ROWS = { year: { label: "計 画", row: 88 }, age: { label: "年齢", row: 90 }, plan: { label: "総資産（年末）", row: 107 }, actual: { label: "総資産（時点/年末）", row: 114 } };
const planKey = (s: string) => normalizeLabel(s).normalize("NFKC").replace(/\s/g, "");
function extractPlanSeries(range: XLSXType.Range, get: (r: number, c: number) => XLSXType.CellObject | undefined, rowLabels: Map<number, string>, errors: string[]): InvestmentPlanPoint[] {
  const findAfter = (label: string, after: number): number | null => {
    const key = planKey(label);
    const rows = [...rowLabels.entries()].filter(([r, l]) => r > after && planKey(l) === key).map(([r]) => r).sort((a, b) => a - b);
    return rows.length ? rows[0] : null;
  };
  const resolve = (k: keyof typeof PLAN_ROWS, after: number): number => {
    const { label, row } = PLAN_ROWS[k];
    const found = findAfter(label, after);
    if (found !== null) return found;
    errors.push(`⑥将来の計画・実績：「${label}」の行が見つからなかったため、${row}行目を使用しました。`);
    return row - 1;
  };
  const yearRow = resolve("year", -1);
  const ageRow = resolve("age", yearRow);
  const planRow = resolve("plan", yearRow);
  const actualRow = resolve("actual", yearRow);

  // 年の列：B列以降で、「計 画」行のセルが年（1990〜2200の整数。「2030年」等の文字列も可）の列
  const yearCols: { col: number; year: number }[] = [];
  for (let c = 1; c <= range.e.c; c++) {
    const cell = get(yearRow, c);
    if (!cell || cell.v == null || cell.v === "") continue;
    const m = String(cell.v).match(/^\s*(\d{4})/);
    const y = typeof cell.v === "number" ? Math.round(cell.v) : m ? Number(m[1]) : NaN;
    if (Number.isInteger(y) && y >= 1990 && y <= 2200) yearCols.push({ col: c, year: y });
  }
  if (!yearCols.length) { errors.push(`⑥将来の計画・実績：${yearRow + 1}行目に年が見つかりませんでした。`); return []; }

  // 実績は入力済みの列まで：最初に空欄になった列以降は表示しない
  let actualEnded = false;
  return yearCols.map(({ col, year }) => {
    const actual = actualEnded ? null : parseNumericCell(get(actualRow, col));
    if (actual === null) actualEnded = true;
    return { year, age: parseNumericCell(get(ageRow, col)), plan: parseNumericCell(get(planRow, col)), actual };
  });
}

// ---- 分析用の純粋関数 ----

// ②自己資産のDD分析：既存のSP500 DD計算（ATH追跡・DD%）と同じ方式を、総資産の時系列にそのまま適用する。
export function computeOwnAssetDrawdown(series: InvestmentSeriesPoint[]) {
  const points = series.filter((p) => p.totalAssets !== null) as (InvestmentSeriesPoint & { totalAssets: number })[];
  if (!points.length) return null;
  let ath = 0, athDate = points[0].date, maxDD = 0, maxDDDate = points[0].date;
  const FULL = points.map((p) => {
    if (p.totalAssets > ath) { ath = p.totalAssets; athDate = p.date; }
    const dd = ath > 0 ? Number((((p.totalAssets / ath) - 1) * 100).toFixed(2)) : 0;
    if (dd < maxDD) { maxDD = dd; maxDDDate = p.date; }
    return { date: p.date, totalAssets: p.totalAssets, ath, dd };
  });
  const last = FULL[FULL.length - 1];
  return { FULL, currentDD: last.dd, currentATH: last.ath, currentATHDate: athDate, maxDD, maxDDDate };
}

// ③ベンチマーク比較：市場トラックレコード（{date,price}のFULL配列）から、指定期間の価格ベースCAGR(%)を算出する。
// 追加投資により元本が段階的に増える投資家自身の利回りとの厳密な比較ではない点はUI側で必ず注記する。
function nearestPriceOnOrBefore(FULL: { date: Date; price: number }[], targetDate: Date): number | null {
  let best: number | null = null;
  for (const p of FULL) { if (p.date <= targetDate) best = p.price; else break; }
  return best;
}
export function computeBenchmarkCAGR(FULL: { date: Date; price: number }[], startDate: Date, endDate: Date): number | null {
  if (!FULL || !FULL.length) return null;
  const startPrice = nearestPriceOnOrBefore(FULL, startDate);
  const endPrice = nearestPriceOnOrBefore(FULL, endDate);
  const days = (endDate.getTime() - startDate.getTime()) / 86400000;
  if (startPrice === null || endPrice === null || startPrice <= 0 || days <= 0) return null;
  return Number(((Math.pow(endPrice / startPrice, 365.25 / days) - 1) * 100).toFixed(2));
}

function parseIsoDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export interface DcaBenchmarkResult {
  points: { date: string; simulatedValue: number | null }[];
  truncated: boolean; // 市場価格データが投資収支の開始日まで遡れず、一部期間を除外した場合true
  coverageStartDate: string | null; // 実際にシミュレーションを開始した日付
}
// ③ベンチマーク比較（グラフ用）：総資産の絶対額をそのまま指数と並べても、追加投資で元本が段階的に増える
// ため意味のある比較にならない。代わりに、投資収支Excelの「元本」の増分を「その日にSP500/QQQへ新規投資した
// 金額」とみなして口数を積み上げ、各データ日付時点の評価額を算出する「拠出額・タイミングを揃えた積立
// シミュレーション」を行い、実際の総資産推移と同じ円建て・同じ日付軸で比較できるようにする。
// 日付は不規則な間隔のため、各拠出・評価時点の価格は直近の取引日（対象日以前で最も新しい日）の価格を使う。
// 市場価格データが投資収支の開始日まで遡れない場合は、データが存在する範囲のみでシミュレーションし、
// truncated:trueで呼び出し側に伝える（UI側でその旨を明記する）。
// initialValue を渡すと、最初の時点の拠出額を「その時点の総資産」にする（期間の途中から比べるとき、実績と同じ額から始めるため）。
export function simulateDcaBenchmark(series: InvestmentSeriesPoint[], FULL: { date: Date; price: number }[], initialValue: number | null = null): DcaBenchmarkResult | null {
  const valid = series.filter((p) => p.principal !== null).map((p) => ({ date: parseIsoDate(p.date), principal: p.principal as number }));
  if (!valid.length || !FULL.length) return null;
  const truncated = FULL[0].date > valid[0].date;
  const simStart = truncated ? FULL[0].date : valid[0].date;
  const included = valid.filter((p) => p.date >= simStart);
  if (!included.length) return { points: [], truncated, coverageStartDate: null };
  let units = 0;
  const points: { date: string; simulatedValue: number | null }[] = [];
  for (let i = 0; i < included.length; i++) {
    const p = included[i];
    // 元本は通常減少しないが、万一減った場合はマイナス拠出（売却シミュレーション）とはせず0円拠出として扱う。
    const contribution = i === 0 ? (initialValue != null && initialValue > 0 ? initialValue : p.principal) : Math.max(0, p.principal - included[i - 1].principal);
    const price = nearestPriceOnOrBefore(FULL, p.date);
    if (price !== null && price > 0 && contribution > 0) units += contribution / price;
    points.push({ date: ymd(p.date), simulatedValue: price !== null ? Math.round(units * price) : null });
  }
  return { points, truncated, coverageStartDate: ymd(included[0].date) };
}

// FIREトライアル：表示開始月の前月末の総資産を初期投資元本として、その時点でSP500へ全額フルインベスト
// したと仮定した場合の各月時点（対象日）の評価額を計算する（積立ではなく一括投資のシミュレーション）。
// 価格データが対象日まで遡れない場合はnullを返す（呼び出し側でUI表示を制御する）。
export function simulateLumpSumBenchmark(
  FULL: { date: Date; price: number }[],
  startDate: Date,
  principal: number,
  targetDates: string[],
): { date: string; simulatedValue: number | null }[] | null {
  if (!FULL.length || !(principal > 0)) return null;
  const entryPrice = nearestPriceOnOrBefore(FULL, startDate);
  if (entryPrice === null || entryPrice <= 0) return null;
  const units = principal / entryPrice;
  return targetDates.map((dateStr) => {
    const price = nearestPriceOnOrBefore(FULL, parseIsoDate(dateStr));
    return { date: dateStr, simulatedValue: price !== null ? Math.round(units * price) : null };
  });
}

// ⑤FIREトライアルのSP500フルインベストメント比較（実績と同じ取り崩し条件）。
// Excelの各列の「総資産（前月末/月初）」は、その列の日付（1行目の月末日）時点の楽天証券の残高。
// 各月の起点＝「前の列の総資産（前月末）」−「その月の取り崩し（当月生活費/月初資金移動）」の絶対値（6・12月はボーナス込み）。
// この起点額を前月末にSP500へ全額投資したとみなし、その月の月末評価額を求め、同じ月末の実績（その月の列）と並べる。
// （以前は1か月遅れの列に置いていたため、実績とSP500の値動きが1か月ずれていた）
// monthly は月末日付（YYYY-MM-DD）の列順。比べる実績（その月の総資産）が無い月は返さない。
export interface MonthlyRebasedPoint {
  date: string; // 表示する列（その月）の日付
  simulatedValue: number | null; // SP500で運用した場合の月末評価額
  base: number; // 起点額（前月末の総資産−当月の取り崩し）
  month: string; // 運用した月の列の日付（dateと同じ）
}
export function simulateMonthlyRebasedBenchmark(
  FULL: { date: Date; price: number }[],
  monthly: { date: string; prevMonthTotal: number | null; withdrawal: number | null }[],
): MonthlyRebasedPoint[] {
  if (!FULL.length) return [];
  const out: MonthlyRebasedPoint[] = [];
  for (let i = 1; i < monthly.length; i++) {
    const prev = monthly[i - 1], m = monthly[i];
    if (prev.prevMonthTotal == null || m.prevMonthTotal == null) continue;
    const base = prev.prevMonthTotal - Math.abs(m.withdrawal ?? 0);
    const end = parseIsoDate(m.date);
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)); // 前月末
    const p0 = nearestPriceOnOrBefore(FULL, start), p1 = nearestPriceOnOrBefore(FULL, end);
    out.push({ date: m.date, month: m.date, base, simulatedValue: p0 && p1 ? Math.round((base * p1) / p0) : null });
  }
  return out;
}

// ④口座別内訳の前月比・前年末比。Excelに「前月比」「前年末比」列があればその値（accountRecentChange）を使い、無ければ口座別の時系列から算出する：
// 前月比＝最新値−その1つ前の列の値、前年末比＝最新値−前年の最後の列（例：2025-12-31）の値（前年末に値が無ければ0円）。値が無い列は飛ばす。
export function accountChanges(data: Pick<InvestmentPerformanceData, "accountSeries" | "accountRecentChange">, label: string): { monthChange: number | null; yearEndChange: number | null } {
  const fromExcel = data.accountRecentChange?.[label] ?? { monthChange: null, yearEndChange: null };
  const pts = (data.accountSeries ?? []).filter((p) => p.accounts[label] != null).map((p) => ({ date: p.date, v: p.accounts[label] as number }));
  const last = pts[pts.length - 1];
  let monthChange: number | null = null, yearEndChange: number | null = null;
  if (last) {
    const prev = pts[pts.length - 2];
    if (prev) monthChange = last.v - prev.v;
    // 前年末に値が無い口座（今年開設・今年から集計＝前年末残高0）は、前年末を0円として現在の評価額をそのまま前年末比とする。
    // 翌年以降は前年末の列に値があるため、他の口座と同じ計算になる。
    const prevYearEnd = [...pts].reverse().find((p) => p.date < `${last.date.slice(0, 4)}-01-01`);
    yearEndChange = last.v - (prevYearEnd?.v ?? 0);
  }
  return { monthChange: fromExcel.monthChange ?? monthChange, yearEndChange: fromExcel.yearEndChange ?? yearEndChange };
}

// ⑦初心者トライアル：Excel（投資収支xlsx）とスクショ取込（大和コネクト証券の保有銘柄）のどちらを最新値として使うか。
// 比べるのは「データの時点」：Excelは評価額が入っている最後の列の日付、スクショは取込の基準日（画面の日付、無ければ登録日）。
// 時点が新しい方を優先し、同じ日付なら更新（アップロード・登録）日時が新しい方。
// こうすることで、Excelを月初に更新した後に同じ月のスクショを登録すればスクショが優先され、翌月Excelに新しい月末の列が
// 追加されれば自動的にExcelが優先に戻る（Excelを同じ内容で再アップロードしただけでは、より新しい時点のスクショを上書きしない）。
// スクショを採用する場合は、その月の点を置き換え（無ければ追加）して、サマリーと折れ線グラフの両方に反映する。
export interface TrialScreenshot {
  asOf: string; // YYYY-MM-DD
  importedAt: string; // ISO日時
  value: number; // 保有銘柄の評価額合計
  principal: number | null; // 評価額−評価損益（画面に評価損益が無ければnull）
}
export interface ResolvedTrial {
  points: BeginnerTrialPoint[];
  latest: { date: string; value: number | null; principal: number | null; source: "excel" | "screenshot" } | null;
  principalCarriedFrom: string | null; // スクショに元本が無く、Excelの元本を引き継いだ場合はその日付
}
export function resolveBeginnerTrial(excelPoints: BeginnerTrialPoint[], excelUpdatedAt: string | null, shot: TrialScreenshot | null): ResolvedTrial {
  const points = excelPoints.map((p) => ({ ...p }));
  const excelLatest = [...points].reverse().find((p) => p.value != null) ?? null;
  const shotWins = !!shot && (!excelLatest || shot.asOf > excelLatest.date || (shot.asOf === excelLatest.date && shot.importedAt > (excelUpdatedAt ?? "")));
  if (!shot || !shotWins) {
    return { points, latest: excelLatest ? { date: excelLatest.date, value: excelLatest.value, principal: excelLatest.principal, source: "excel" } : null, principalCarriedFrom: null };
  }
  const lastPrincipal = [...points].reverse().find((p) => p.principal != null && p.date <= shot.asOf) ?? null;
  const principal = shot.principal ?? lastPrincipal?.principal ?? null;
  const carried = shot.principal == null && lastPrincipal ? lastPrincipal.date : null;
  const point = { date: shot.asOf, value: shot.value, principal };
  const sameMonth = points.findIndex((p) => p.date.slice(0, 7) === shot.asOf.slice(0, 7));
  if (sameMonth >= 0) points[sameMonth] = point;
  else { points.push(point); points.sort((a, b) => a.date.localeCompare(b.date)); }
  return { points, latest: { date: shot.asOf, value: shot.value, principal, source: "screenshot" }, principalCarriedFrom: carried };
}

// ⑦のグラフの縦軸：元本・評価額の実データの範囲に合わせた切りのよい目盛り。目標（1,000万円）は、データの上端から
// 表示範囲の1.25倍以内に近づいたときだけ軸に含めてラインを出す（離れている間は出さない）。
export function trialAxis(values: number[], goal: number): { domain: [number, number]; ticks: number[]; showGoal: boolean } {
  const vs = values.filter((v) => Number.isFinite(v));
  if (!vs.length) return { domain: [0, goal], ticks: [0, goal], showGoal: true };
  let lo = Math.min(...vs), hi = Math.max(...vs);
  const pad = Math.max((hi - lo) * 0.1, hi * 0.05, 1);
  lo = Math.max(0, lo - pad); hi = hi + pad;
  const showGoal = goal <= hi * 1.25;
  if (showGoal) hi = Math.max(hi, goal * 1.03);
  const raw = (hi - lo) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const start = Math.floor(lo / step) * step, end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = start; t <= end + step / 2; t += step) ticks.push(Math.round(t));
  return { domain: [start, end], ticks, showGoal };
}

// 投資収支Excelの月末ドル円レートのうち、直近（latest）とその前の月末（prev）。レートの無い月は飛ばす。
export function latestUsdJpyRates(series: Pick<InvestmentSeriesPoint, "date" | "usdJpy">[] | null | undefined):
  { latest: { date: string; rate: number } | null; prev: { date: string; rate: number } | null } {
  const pts = (series ?? []).filter((p) => p.usdJpy != null && Number.isFinite(p.usdJpy)).map((p) => ({ date: p.date, rate: p.usdJpy as number })).sort((a, b) => a.date.localeCompare(b.date));
  return { latest: pts[pts.length - 1] ?? null, prev: pts[pts.length - 2] ?? null };
}

// ドル資産（円換算額）の為替感応度の目安。ドル建て額＝ドル資産÷直近レート。
// perYen：ドル円が±1円動いた場合の影響額（＝ドル建て額）。month：直近1か月のレート変化（直近−前月末）による影響額（円安＋／円高−）。
export function fxImpact(usdAssetsJpy: number, rates: ReturnType<typeof latestUsdJpyRates>): { perYen: number | null; month: number | null } {
  if (!rates.latest || !(rates.latest.rate > 0) || !(usdAssetsJpy > 0)) return { perYen: null, month: null };
  const usd = usdAssetsJpy / rates.latest.rate;
  return { perYen: usd, month: rates.prev ? usd * (rates.latest.rate - rates.prev.rate) : null };
}

const slashDate = (d: string) => d.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, y, m, dd) => `${y}/${Number(m)}/${Number(dd)}`);
/**
 * 取り込んだExcelの「入力漏れ・数式のずれ」の確認（プレビューに注意として出す）。
 * ①最新の列の各口座の残高が前の列とまったく同じ（コピーした列の値がまだ書き換えられていない）
 * ②「TOTAL指標」シートの最新日が Sheet1 の最新日より前（TWR・XIRRなどが古い日付の値のまま）
 * ③これまで値のあった「利回（年）」が最新の列で0（数式が TOTAL指標 シートの空の列を参照している）
 */
export function excelSanityWarnings(series: InvestmentSeriesPoint[], accountSeries: InvestmentAccountPoint[], totalMetrics: TotalMetrics | null): string[] {
  const out: string[] = [];
  const pts = accountSeries.filter((p) => Object.values(p.accounts || {}).some((v) => v != null && v !== 0));
  if (pts.length >= 2) {
    const a = pts[pts.length - 2], b = pts[pts.length - 1];
    const keys = Object.keys(b.accounts).filter((k) => b.accounts[k] != null && b.accounts[k] !== 0);
    if (keys.length >= 2 && keys.every((k) => a.accounts[k] === b.accounts[k])) {
      out.push(`最新の列（${slashDate(b.date)}）の各口座の残高が、前の列（${slashDate(a.date)}）とまったく同じです。${slashDate(b.date)}の残高がまだ入力されていない可能性があります（このままでは総資産・損益が前月と同じ値で保存され、ダッシュボードの表示は変わりません）。`);
    }
  }
  const latest = series.length ? series[series.length - 1].date : null;
  const tmDate = totalMetrics?.summary?.latestDate ?? null;
  if (latest && tmDate && tmDate < latest) {
    out.push(`「${TOTAL_METRICS_SHEET}」シートの最新日（${slashDate(tmDate)}）が、Sheet1の最新日（${slashDate(latest)}）より前です。TWR・XIRR・トータル損益は${slashDate(tmDate)}時点の値になります（${TOTAL_METRICS_SHEET}シートに${slashDate(latest)}の列を追加してください）。`);
  }
  const hadYield = series.some((p) => (p.realizedYield ?? 0) !== 0 || (p.totalYield ?? 0) !== 0);
  const zeroTail: string[] = [];
  for (let i = series.length - 1; i >= 0; i--) {
    const p = series[i];
    if (p.totalAssets == null) continue;
    if (p.realizedYield === 0 && p.totalYield === 0) zeroTail.unshift(p.date); else break;
  }
  if (hadYield && zeroTail.length) {
    out.push(`Sheet1の「利回（年）」が${zeroTail.map(slashDate).join('・')}で0になっています。その列の数式が「${TOTAL_METRICS_SHEET}」シートの空の列を参照している可能性があります（同じ参照を使う「元本」「リターン（売却益+配当）」の値もずれます）。`);
  }
  return out;
}

// ---- 実績パフォーマンスの表示期間（開始年〜終了年） ----
export interface PerformanceWindow {
  /** 期間の起点（開始年の前年末に当たる、開始年より前の最後のデータ日。無ければ期間内の最初のデータ日） */
  baseDate: string | null;
  /** 期間の最後のデータ日 */
  endDate: string | null;
  /** 起点〜終了年末に入るか */
  includes: (date: string) => boolean;
  /** 全期間（開始年が最初の年・終了年が最後の年）か */
  isFull: boolean;
  /** 実際に使う開始年・終了年（データの範囲に収めたもの） */
  startYear: number | null;
  endYear: number | null;
}
/**
 * 表示期間を決める。開始年の成績も見えるよう、起点は「開始年の前年末（開始年より前の最後のデータ日）」にする。
 * 例：2021年から → 2020/12/31 を起点（=1.0）に、2021年以降を描く。
 */
export function performanceWindow(dates: string[], startYear: number | null, endYear: number | null): PerformanceWindow {
  const sorted = dates.filter(Boolean).slice().sort();
  if (!sorted.length) return { baseDate: null, endDate: null, includes: () => false, isFull: true, startYear: null, endYear: null };
  const firstYear = Number(sorted[0].slice(0, 4)), lastYear = Number(sorted[sorted.length - 1].slice(0, 4));
  const sy = startYear != null && startYear > firstYear ? Math.min(startYear, lastYear) : firstYear;
  const ey = endYear != null && endYear < lastYear ? Math.max(endYear, sy) : lastYear;
  const from = `${sy}-01-01`, to = `${ey}-12-31`;
  const before = sorted.filter((d) => d < from);
  const baseDate = before.length ? before[before.length - 1] : (sorted.find((d) => d >= from && d <= to) ?? null);
  const inRange = sorted.filter((d) => d >= (baseDate ?? from) && d <= to);
  return {
    baseDate,
    endDate: inRange.length ? inRange[inRange.length - 1] : null,
    includes: (d: string) => !!baseDate && d >= baseDate && d <= to,
    isFull: sy === firstYear && ey === lastYear,
    startYear: sy, endYear: ey,
  };
}
/** TWR指数を起点=1.0に置き直す（起点に値が無ければそのまま） */
export function rebaseTwrIndex<T extends { date: string; twrIndex: number | null }>(points: T[], baseDate: string | null): T[] {
  const base = (baseDate ? lastTwrOnOrBefore(points, baseDate)?.twrIndex : null) ?? points.find((p) => p.twrIndex != null)?.twrIndex ?? null;
  if (!base) return points;
  return points.map((p) => ({ ...p, twrIndex: p.twrIndex != null ? p.twrIndex / base : null }));
}
/** 期間のTWR（累積・年率）。起点と終点のTWR指数の比から求める */
// TWR指数のある、指定日以前で最後の点（TOTAL指標シートの最新日がSheet1より前のときなど、日付がずれていても使えるように）
function lastTwrOnOrBefore<T extends { date: string; twrIndex: number | null }>(points: T[], date: string): T | null {
  let out: T | null = null;
  for (const p of points) if (p.date <= date && p.twrIndex != null && (!out || p.date >= out.date)) out = p;
  return out;
}
export function periodTwr(points: { date: string; twrIndex: number | null }[], baseDate: string | null, endDate: string | null): { cumulative: number; annual: number | null; years: number; from: string; to: string } | null {
  if (!baseDate || !endDate) return null;
  const pa = lastTwrOnOrBefore(points, baseDate), pb = lastTwrOnOrBefore(points, endDate);
  const a = pa?.twrIndex, b = pb?.twrIndex;
  if (!pa || !pb || !a || !b || pb.date <= pa.date) return null;
  const years = (parseIsoDate(pb.date).getTime() - parseIsoDate(pa.date).getTime()) / (365.25 * 86400000);
  const cumulative = b / a - 1;
  return { cumulative, annual: years >= 0.5 ? Math.pow(b / a, 1 / years) - 1 : null, years, from: pa.date, to: pb.date };
}
