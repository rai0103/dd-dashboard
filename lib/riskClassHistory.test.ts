import { test } from "node:test";
import assert from "node:assert/strict";
import { classMixByAccount, monthlyClassRows, recordMonth, snapshotMixes, excelAccountOf, toPercentRow } from "./riskClassHistory.ts";

const holdings = [
  { name: "VOO", rank: "C", amount: 600, owner: "楽天(shin)" },
  { name: "QQQ", rank: "D", amount: 300, owner: "楽天(saki)" },
  { name: "現金", rank: "A", amount: 100 },
  { name: "TSLA", rank: "D", amount: 50, owner: "moomoo" },
  { name: "SOXL", rank: "E", amount: 50, owner: "moomoo" },
  { name: "その他", rank: "X", amount: 999, owner: "楽天(shin)" },
];

test("口座主→投資収支Excelの口座名（不明は楽天証券）", () => {
  assert.equal(excelAccountOf("楽天(saki)"), "楽天証券（私＋妻）");
  assert.equal(excelAccountOf("moomoo"), "moomoo証券");
  assert.equal(excelAccountOf(undefined), "楽天証券（私＋妻）");
  assert.equal(excelAccountOf("Coin Check"), "Coin Check");
});

test("口座ごとの内訳（A〜E以外は数えない）", () => {
  const m = classMixByAccount(holdings);
  assert.deepEqual(m["楽天証券（私＋妻）"], { A: 0.1, B: 0, C: 0.6, D: 0.3, E: 0 });
  assert.deepEqual(m["moomoo証券"], { A: 0, B: 0, C: 0, D: 0.5, E: 0.5 });
});

test("推定：口座別評価額×内訳、内訳の無い口座は決めてあるクラス。記録した月は記録を優先", () => {
  const accountSeries = [
    { date: "2026-09-30", accounts: { "楽天証券（私＋妻）": 1000, "moomoo証券": 200, "iDeCo": 100, "Coin Check": null } },
    { date: "2026-10-31", accounts: { "楽天証券（私＋妻）": 2000, "moomoo証券": 0, "iDeCo": 100, "Coin Check": 50 } },
    { date: "2026-11-30", accounts: { "楽天証券（私＋妻）": 2000 } },
  ];
  const rows = monthlyClassRows({
    accountSeries, mixes: classMixByAccount(holdings), fixedRank: { "moomoo証券": "D", "iDeCo": "B", "Coin Check": "E" },
    recorded: { "2026-11": { A: 1, B: 2, C: 3, D: 4, E: 0, at: "x" }, "2026-12": { A: 10, B: 0, C: 30, D: 0, E: 0, at: "y" } },
  });
  assert.deepEqual(rows.map((r) => [r.month, r.source, Math.round(r.total)]), [["2026-09", "estimated", 1300], ["2026-10", "estimated", 2150], ["2026-11", "recorded", 10], ["2026-12", "recorded", 40]]);
  assert.deepEqual(rows[0].values, { A: 100, B: 100, C: 600, D: 300 + 100, E: 100 });
  assert.deepEqual(rows[1].values, { A: 200, B: 100, C: 1200, D: 600, E: 50 });
  assert.deepEqual(toPercentRow(rows[3]), { A: 25, B: 0, C: 75, D: 0, E: 0 });
});

test("スクショ取込の記録がある月は、その月の内訳を使う", () => {
  const mm = snapshotMixes([{ account: "moomoo証券", date: "2026-09-15", items: { TSLA: 100, SOXL: 300 } }, { account: "moomoo証券", date: "2026-09-28", items: { TSLA: 100 } }], (n) => ({ TSLA: "D", SOXL: "E" } as any)[n]);
  assert.deepEqual(mm["moomoo証券"]["2026-09"], { A: 0, B: 0, C: 0, D: 1, E: 0 });
  const rows = monthlyClassRows({ accountSeries: [{ date: "2026-09-30", accounts: { "moomoo証券": 200 } }], mixes: classMixByAccount(holdings), fixedRank: {}, monthMixes: mm });
  assert.deepEqual(rows[0].values, { A: 0, B: 0, C: 0, D: 200, E: 0 });
});

test("記録：値が変わらなければ保存しない、0円は保存しない", () => {
  const v = { A: 1.4, B: 2, C: 3, D: 4, E: 5 };
  const h1 = recordMonth(null, "2026-12", v, "t1");
  assert.deepEqual(h1, { "2026-12": { A: 1, B: 2, C: 3, D: 4, E: 5, at: "t1" } });
  assert.equal(recordMonth(h1, "2026-12", v, "t2"), null);
  assert.equal(recordMonth(h1, "2026-12", { A: 0, B: 0, C: 0, D: 0, E: 0 }, "t3"), null);
  assert.equal(recordMonth(h1, "2026-12", { ...v, E: 6 }, "t4")!["2026-12"].at, "t4");
});

test("記録する月＝保有データの基準日の月（月初3日以内は前月）。それより後の古い記録は消す", async () => {
  const { dataMonth, monthOfAsOf } = await import("./riskClassHistory.ts");
  assert.equal(monthOfAsOf("2026-12-01"), "2026-11");
  assert.equal(monthOfAsOf("2027-01-02"), "2026-12");
  assert.equal(monthOfAsOf("2026-12-26"), "2026-12");
  assert.equal(dataMonth(["2026-11-30", "2026-12-01", null], "2026-12-29"), "2026-11");
  assert.equal(dataMonth(["2026-11-30", "2026-12-26"], "2026-12-29"), "2026-12");
  assert.equal(dataMonth([], "2026-12-29"), "2026-12");
  const h = { "2026-12": { A: 9, B: 0, C: 0, D: 0, E: 0, at: "old" } };
  const v = { A: 9, B: 0, C: 0, D: 0, E: 0 };
  const n = recordMonth(h, "2026-11", v, "new")!;
  assert.deepEqual(Object.keys(n), ["2026-11"]);
});

test("過去の月末の楽天CSVから月を追加：楽天＋楽天以外（いまの値）、表示の最初の月も前へ", async () => {
  const { addPastMonth, displayStartMonth } = await import("./riskClassHistory.ts");
  assert.equal(displayStartMonth(null), "2026-11");
  const h = addPastMonth({ "2026-12": { A: 1, B: 0, C: 0, D: 0, E: 0, at: "x" } }, "2026-10", { A: 10, B: 0, C: 20, D: 0, E: 0 }, { A: 0, B: 5, C: 0, D: 0, E: 1 }, "t")!;
  assert.deepEqual(h["2026-10"], { A: 10, B: 5, C: 20, D: 0, E: 1, at: "t", src: "csv", rakuten: { A: 10, B: 0, C: 20, D: 0, E: 0 } });
  assert.equal(displayStartMonth(h), "2026-10");
  const rows = monthlyClassRows({ accountSeries: [], mixes: {}, fixedRank: {}, recorded: h });
  assert.deepEqual(rows.map((r) => [r.month, r.source]), [["2026-10", "csv"], ["2026-12", "recorded"]]);
  // その後の記録（12月）で、10月は消えない
  assert.ok(recordMonth(h, "2026-12", { A: 2, B: 0, C: 0, D: 0, E: 0 }, "u")!["2026-10"]);
});

test("楽天CSVから追加した月：楽天以外＝その月の口座合計−楽天を、直近の楽天以外の配分で分ける（合計がExcelと一致）", async () => {
  const { addPastMonth } = await import("./riskClassHistory.ts");
  const h = addPastMonth(null, "2026-10", { A: 100, B: 0, C: 300, D: 0, E: 0 }, { A: 0, B: 999, C: 0, D: 0, E: 0 }, "t")!;
  const accountSeries = [{ date: "2026-10-31", accounts: { "楽天証券（私＋妻）": 410, "moomoo証券": 50, "iDeCo": 40, "Coin Check": null } }];
  const rows = monthlyClassRows({ accountSeries, mixes: {}, fixedRank: {}, recorded: h, othersMix: { A: 0, B: 0.5, C: 0, D: 0.25, E: 0.25 } });
  assert.equal(rows[0].source, "csv");
  assert.equal(rows[0].total, 500);
  assert.deepEqual(rows[0].values, { A: 100, B: 50, C: 300, D: 25, E: 25 });
  // Excelにその月が無ければ、保存した値（予備）
  const rows2 = monthlyClassRows({ accountSeries: [], mixes: {}, fixedRank: {}, recorded: h, othersMix: { A: 0, B: 1, C: 0, D: 0, E: 0 } });
  assert.deepEqual(rows2[0].values, { A: 100, B: 999, C: 300, D: 0, E: 0 });
});
