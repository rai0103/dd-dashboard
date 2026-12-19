// 実行: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { importUserPrices, applyApiGold, applyApiSoxl, resetPriceField, goldHistoryFetchStart, fillMissingCloses, type PriceRecord } from "./priceSeries.ts";
import { bundledCloseRows } from "./bundledCloses.ts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const goldOf = (series: PriceRecord[], s: string) => series.find((p) => p.date.toISOString().slice(0, 10) === s);

test("API取得値はCSV取り込み済みの日のゴールドを上書きしない", () => {
  const csv = importUserPrices([], "gold", [{ date: d("2026-10-01"), price: 4100 }, { date: d("2026-10-02"), price: 4120 }]);
  const { series, changed } = applyApiGold(csv, [{ date: d("2026-10-02"), price: 9999 }]);
  assert.equal(changed, false);
  assert.deepEqual(goldOf(series, "2026-10-02"), { date: d("2026-10-02"), gold: 4120 });
});

test("API取得値は直接入力（1日分）のゴールドも上書きしない", () => {
  const manual = importUserPrices([{ date: d("2026-10-05"), voo: 700 }], "gold", [{ date: d("2026-10-05"), price: 4150 }]);
  const { series } = applyApiGold(manual, [{ date: d("2026-10-05"), price: 4158.43 }]);
  assert.equal(goldOf(series, "2026-10-05")?.gold, 4150);
  assert.equal(goldOf(series, "2026-10-05")?.goldSrc, undefined);
});

test("API取得値は未登録の日を埋め、同じ日のVOO/QQQは残す", () => {
  const base: PriceRecord[] = [{ date: d("2026-10-02"), voo: 707.5, qqq: 749.6 }];
  const { series, changed } = applyApiGold(base, [{ date: d("2026-10-02"), price: 4141.5 }, { date: d("2026-09-30"), price: 4156.5 }]);
  assert.equal(changed, true);
  assert.deepEqual(goldOf(series, "2026-10-02"), { date: d("2026-10-02"), voo: 707.5, qqq: 749.6, gold: 4141.5, goldSrc: "api" });
  assert.deepEqual(series.map((p) => p.date.toISOString().slice(0, 10)), ["2026-09-30", "2026-10-02"]);
});

test("前回APIで登録した日は、後のAPI取得（取引中の値の更新）で上書きしてよい", () => {
  const first = applyApiGold([], [{ date: d("2026-10-05"), price: 4150 }]).series;
  const { series, changed } = applyApiGold(first, [{ date: d("2026-10-05"), price: 4160 }]);
  assert.equal(changed, true);
  assert.equal(goldOf(series, "2026-10-05")?.gold, 4160);
});

test("同じ値の再取得は変更なし扱い（保存・同期しない）", () => {
  const first = applyApiGold([], [{ date: d("2026-10-05"), price: 4150 }]).series;
  const res = applyApiGold(first, [{ date: d("2026-10-05"), price: 4150 }]);
  assert.equal(res.changed, false);
  assert.equal(res.series, first);
});

test("API登録済みの日にCSVを取り込むとCSVの値になり、以後のAPI取得では上書きされない", () => {
  const api = applyApiGold([], [{ date: d("2026-10-02"), price: 4141.5 }]).series;
  const csv = importUserPrices(api, "gold", [{ date: d("2026-10-02"), price: 4130 }]);
  assert.deepEqual(goldOf(csv, "2026-10-02"), { date: d("2026-10-02"), gold: 4130 });
  assert.equal(goldOf(applyApiGold(csv, [{ date: d("2026-10-02"), price: 4141.5 }]).series, "2026-10-02")?.gold, 4130);
});

test("VOO/QQQのCSV取り込みは同じ日のゴールドとその由来を残す", () => {
  const api = applyApiGold([], [{ date: d("2026-10-02"), price: 4141.5 }]).series;
  const next = importUserPrices(api, "voo", [{ date: d("2026-10-02"), price: 707.5 }]);
  assert.deepEqual(goldOf(next, "2026-10-02"), { date: d("2026-10-02"), gold: 4141.5, goldSrc: "api", voo: 707.5 });
});

test("ゴールドの初期化はAPI由来の印も消し、空になった日は除去する", () => {
  const series: PriceRecord[] = [{ date: d("2026-10-01"), gold: 4100, goldSrc: "api" }, { date: d("2026-10-02"), voo: 707.5, gold: 4120 }];
  assert.deepEqual(resetPriceField(series, "gold"), [{ date: d("2026-10-02"), voo: 707.5 }]);
});

test("SOXLもVOO/QQQ/GOLDと同じ経路で取り込み・初期化できる", () => {
  const csv = importUserPrices([{ date: d("2026-10-02"), voo: 707.5 }], "soxl", [{ date: d("2026-10-02"), price: 83.56 }]);
  assert.deepEqual(csv.find((p) => p.date.toISOString().slice(0, 10) === "2026-10-02"), { date: d("2026-10-02"), voo: 707.5, soxl: 83.56 });
  const reset = resetPriceField(csv, "soxl");
  assert.deepEqual(reset, [{ date: d("2026-10-02"), voo: 707.5 }]);
  const soxlOnly: PriceRecord[] = [{ date: d("2026-10-03"), soxl: 85 }];
  assert.deepEqual(resetPriceField(soxlOnly, "voo"), soxlOnly); // soxlのみのレコードは他フィールドの初期化で消えない
});

test("SOXL：API取得値はCSV取り込み済みの日を上書きしない（applyApiGoldと同じ優先順位）", () => {
  const csv = importUserPrices([], "soxl", [{ date: d("2026-10-01"), price: 82.1 }, { date: d("2026-10-02"), price: 83.56 }]);
  const { series, changed } = applyApiSoxl(csv, [{ date: d("2026-10-02"), price: 999 }]);
  assert.equal(changed, false);
  assert.deepEqual(series.find((p) => p.date.toISOString().slice(0, 10) === "2026-10-02"), { date: d("2026-10-02"), soxl: 83.56 });
});

test("SOXL：API取得値は未登録の日を埋め、同じ日のVOO/QQQは残す", () => {
  const base: PriceRecord[] = [{ date: d("2026-10-02"), voo: 707.5, qqq: 749.6 }];
  const { series, changed } = applyApiSoxl(base, [{ date: d("2026-10-02"), price: 83.56 }]);
  assert.equal(changed, true);
  assert.deepEqual(series.find((p) => p.date.toISOString().slice(0, 10) === "2026-10-02"), { date: d("2026-10-02"), voo: 707.5, qqq: 749.6, soxl: 83.56, soxlSrc: "api" });
});

test("SOXL：前回APIで登録した日は、後のAPI取得（取引中の値の更新）で上書きしてよい", () => {
  const first = applyApiSoxl([], [{ date: d("2026-10-05"), price: 83 }]).series;
  const { series, changed } = applyApiSoxl(first, [{ date: d("2026-10-05"), price: 84.2 }]);
  assert.equal(changed, true);
  assert.equal(series.find((p) => p.date.toISOString().slice(0, 10) === "2026-10-05")?.soxl, 84.2);
});

test("SOXL：API登録済みの日にCSVを取り込むとCSVの値になり、以後のAPI取得では上書きされない", () => {
  const api = applyApiSoxl([], [{ date: d("2026-10-02"), price: 83.56 }]).series;
  const csv = importUserPrices(api, "soxl", [{ date: d("2026-10-02"), price: 83.0 }]);
  assert.deepEqual(csv.find((p) => p.date.toISOString().slice(0, 10) === "2026-10-02"), { date: d("2026-10-02"), soxl: 83.0 });
  const after = applyApiSoxl(csv, [{ date: d("2026-10-02"), price: 83.56 }]).series;
  assert.equal(after.find((p) => p.date.toISOString().slice(0, 10) === "2026-10-02")?.soxl, 83.0);
});

test("SOXLの初期化はAPI由来の印も消し、空になった日は除去する", () => {
  const series: PriceRecord[] = [{ date: d("2026-10-01"), soxl: 83, soxlSrc: "api" }, { date: d("2026-10-02"), voo: 707.5, soxl: 84 }];
  assert.deepEqual(resetPriceField(series, "soxl"), [{ date: d("2026-10-02"), voo: 707.5 }]);
});

test("履歴の再取得：未登録なら全期間、登録済みなら最終日の10日前から毎回、fullなら最も古いAPI登録日から", () => {
  assert.deepEqual(goldHistoryFetchStart([{ date: d("2026-10-02"), voo: 1 }], d("2026-10-05")), { startDate: null });
  assert.deepEqual(goldHistoryFetchStart([{ date: d("2026-09-25"), gold: 1 }], d("2026-10-05")), { startDate: "2026-09-15" });
  assert.deepEqual(goldHistoryFetchStart([{ date: d("2026-10-02"), gold: 1 }], d("2026-10-05")), { startDate: "2026-09-22" });
  const s: PriceRecord[] = [{ date: d("2008-01-02"), gold: 856 }, { date: d("2009-01-01"), gold: 882, goldSrc: "api" }, { date: d("2026-12-16"), gold: 3703, goldSrc: "api" }];
  assert.deepEqual(goldHistoryFetchStart(s, d("2026-12-18"), { full: true }), { startDate: "2009-01-01" });
  assert.deepEqual(goldHistoryFetchStart(s, d("2026-12-18")), { startDate: "2026-12-06" });
});

test("取引中に取得した値（API登録）は、後の取得の確定した終値で上書きされる。CSVの値はそのまま", () => {
  let s = applyApiGold(importUserPrices([], "gold", [{ date: d("2026-12-15"), price: 3696.93 }]), [{ date: d("2026-12-16"), price: 3703.78 }]).series;
  s = applyApiGold(s, [{ date: d("2026-12-15"), price: 3705.83 }, { date: d("2026-12-16"), price: 3645.39 }]).series;
  assert.equal(goldOf(s, "2026-12-15")?.gold, 3696.93);
  assert.equal(goldOf(s, "2026-12-16")?.gold, 3645.39);
});

test("同梱の終値は、保存済みの系列に無い日・無い項目だけを補う（保存済みの値は変えない）", () => {
  const s: PriceRecord[] = [{ date: d("2026-12-15"), voo: 633.02, qqq: 626.53, soxl: 30.14, gold: 3705 }, { date: d("2026-12-17"), voo: 660.95, qqq: 667.39, soxl: 99 }];
  const out = fillMissingCloses(s, [{ date: d("2026-12-16"), voo: 639.83, qqq: 638.94, soxl: 35.96 }, { date: d("2026-12-17"), soxl: 45.1 }, { date: d("2026-12-15"), soxl: 1 }]);
  assert.deepEqual(goldOf(out, "2026-12-16"), { date: d("2026-12-16"), voo: 639.83, qqq: 638.94, soxl: 35.96 });
  assert.equal(goldOf(out, "2026-12-17")?.soxl, 99);
  assert.equal(goldOf(out, "2026-12-15")?.soxl, 30.14);
  assert.equal(goldOf(out, "2026-12-15")?.gold, 3705);
  // VOO・QQQの保存済みデータが無いときは補わない（SOXLは補う）
  const empty = fillMissingCloses([], [{ date: d("2026-12-16"), voo: 639.83, qqq: 638.94, soxl: 35.96 }]);
  assert.deepEqual(empty, [{ date: d("2026-12-16"), soxl: 35.96 }]);
});

test("同梱の終値：SOXLは上場日2010/3/11〜、VOO・QQQは抜けた日（12/16 等）", () => {
  const rows = bundledCloseRows();
  const soxl = rows.filter((r) => r.soxl != null);
  assert.equal(soxl.length, 4221);
  assert.equal(soxl[0].date.toISOString().slice(0, 10), "2010-03-11");
  assert.equal(soxl[soxl.length - 1].date.toISOString().slice(0, 10), "2026-12-18");
  const r16 = rows.find((r) => r.date.toISOString().slice(0, 10) === "2026-12-16");
  assert.deepEqual([r16?.voo, r16?.qqq, r16?.soxl], [639.83, 638.94, 35.96]);
});
