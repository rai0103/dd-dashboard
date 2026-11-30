// 実行: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { parseInvestmentExcel, latestUsdJpyRates, fxImpact } from "./investmentPerformance.ts";

test("月末ドル円：Sheet1の10行目を日付列ごとに読む（範囲外の値はnull）", async () => {
  const rows: unknown[][] = Array.from({ length: 12 }, () => []);
  rows[0] = ["", "2026/07/31", "2026/08/31", "2026/09/30"];
  rows[1] = ["総資産", 100, 110, 120];
  rows[9] = ["為替（月末）", 150.12, 1234, 148.5];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  const data = await parseInvestmentExcel(buf, "test.xlsx");
  assert.deepEqual(data.series.map((p) => [p.date, p.usdJpy]), [["2026-07-31", 150.12], ["2026-08-31", null], ["2026-09-30", 148.5]]);
  assert.ok(!data.errors.some((e) => e.includes("10行目")));
});

test("直近・前月末のレート（レートの無い月は飛ばす）と影響額", () => {
  const rates = latestUsdJpyRates([{ date: "2026-07-31", usdJpy: 150 }, { date: "2026-08-31", usdJpy: null }, { date: "2026-09-30", usdJpy: 148 }]);
  assert.deepEqual(rates, { latest: { date: "2026-09-30", rate: 148 }, prev: { date: "2026-07-31", rate: 150 } });
  const { perYen, month } = fxImpact(74_000_000, rates);
  assert.equal(perYen, 500_000); // 7400万円 ÷ 148円 ＝ 50万ドル → 1円で±50万円
  assert.equal(month, -1_000_000); // 150→148円（2円の円高）で −100万円
  assert.deepEqual(fxImpact(74_000_000, latestUsdJpyRates([])), { perYen: null, month: null });
  assert.deepEqual(fxImpact(74_000_000, latestUsdJpyRates([{ date: "2026-09-30", usdJpy: 148 }])), { perYen: 500_000, month: null });
});

test("取り込み時の確認：最新の列が前の列と同じ・TOTAL指標が古い・利回りが0", async () => {
  const { excelSanityWarnings } = await import("./investmentPerformance.ts");
  const s = (date: string, y: number) => ({ date, periodYears: 1, totalAssets: 100, principal: 50, realizedReturn: 1, realizedYield: y, totalReturn: 1, totalYield: y, usdJpy: 150 });
  const acc = (date: string, a: number) => ({ date, accounts: { A: a, B: 20 } });
  const tm: any = { summary: { latestDate: "2026-10-31" }, series: [], calendarYears: [] };
  const w = excelSanityWarnings([s("2026-09-30", 20), s("2026-10-31", 0), s("2026-11-30", 0)], [acc("2026-09-30", 9), acc("2026-10-31", 10), acc("2026-11-30", 10)], tm);
  assert.equal(w.length, 3);
  assert.match(w[0], /2026\/11\/30.*2026\/10\/31.*まったく同じ/);
  assert.match(w[1], /TOTAL指標.*2026\/10\/31/);
  assert.match(w[2], /2026\/10\/31・2026\/11\/30で0/);
  // 正常なら何も出さない
  assert.deepEqual(excelSanityWarnings([s("2026-10-31", 20), s("2026-11-30", 21)], [acc("2026-10-31", 10), acc("2026-11-30", 11)], { ...tm, summary: { latestDate: "2026-11-30" } }), []);
});

test("表示期間：開始年の前年末を起点にし、TWR指数を起点=1.0に置き直す", async () => {
  const { performanceWindow, rebaseTwrIndex, periodTwr } = await import("./investmentPerformance.ts");
  const dates = ["2018-12-31", "2019-12-31", "2020-06-30", "2020-12-31", "2021-12-31", "2022-12-31"];
  const w = performanceWindow(dates, 2021, null);
  assert.equal(w.baseDate, "2020-12-31"); assert.equal(w.endDate, "2022-12-31"); assert.equal(w.isFull, false);
  assert.deepEqual(dates.filter(w.includes), ["2020-12-31", "2021-12-31", "2022-12-31"]);
  const w2 = performanceWindow(dates, 2019, 2020);
  assert.equal(w2.baseDate, "2018-12-31"); assert.equal(w2.endDate, "2020-12-31");
  assert.ok(performanceWindow(dates, null, null).isFull);
  assert.equal(performanceWindow(dates, 2018, 2022).baseDate, "2018-12-31");
  const pts = [{ date: "2020-12-31", twrIndex: 2 }, { date: "2021-12-31", twrIndex: 3 }, { date: "2022-12-31", twrIndex: 4.5 }];
  assert.deepEqual(rebaseTwrIndex(pts, "2020-12-31").map((p) => p.twrIndex), [1, 1.5, 2.25]);
  const t = periodTwr(pts, "2020-12-31", "2022-12-31")!;
  assert.ok(Math.abs(t.cumulative - 1.25) < 1e-9); assert.ok(Math.abs(t.annual! - 0.5) < 1e-3);
});
