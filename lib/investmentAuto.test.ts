// 投資収支Excelの自動更新（列の追加・数式の計算・楽天CSVの読み取り）。実行: node --test lib/investmentAuto.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { zip, unzip, textOf, bytesOf } from "./zipLite.ts";
import { shiftFormula, parseSheet, getCell, excelSerial } from "./xlsxSheet.ts";
import { evaluateFormula } from "./xlsxFormula.ts";
import { monthColumnFor, parseRakutenSummary, rakutenInputs, brokerInputs, mergeMonthInput, buildInvestmentWorkbook } from "./investmentAuto.ts";

test("月の判定：月初5日までは前月末、6日以降はその月の月末", () => {
  assert.equal(monthColumnFor("2026-12-01"), "2026-11-30");
  assert.equal(monthColumnFor("2026-12-05"), "2026-11-30");
  assert.equal(monthColumnFor("2026-12-06"), "2026-12-31");
  assert.equal(monthColumnFor("2027-01-03"), "2026-12-31");
  assert.equal(monthColumnFor("2024-02-20"), "2024-02-29");
  assert.equal(monthColumnFor(""), null);
});

test("数式の相対参照をずらす（$・他シート・範囲・関数名・文字列はそのまま）", () => {
  assert.equal(shiftFormula("BZ4-BY4+TOTAL指標!BZ19", 1), "CA4-BZ4+TOTAL指標!CA19");
  assert.equal(shiftFormula("SUMPRODUCT($B$5:BZ5,BZ$1-$B$12:BZ12)/(BZ$1-Sheet1!$A$1)", 1), "SUMPRODUCT($B$5:CA5,CA$1-$B$12:CA12)/(CA$1-Sheet1!$A$1)");
  assert.equal(shiftFormula('IF(A1="B2",LOG10(A1),0)', 1), 'IF(B1="B2",LOG10(B1),0)');
  assert.equal(shiftFormula("G50+A51", 0, 1), "G51+A52");
});

test("数式の計算：四則・比較・IF/MAX/SUMPRODUCT/INDEX/MATCH/XIRR", () => {
  const cells: Record<string, number> = { "S!A1": 10, "S!B1": 20, "S!C1": 30, "S!A2": 1, "S!B2": 2, "S!C2": 3, "T!A1": 5 };
  const get = (sheet: string, col: number, row: number) => cells[`${sheet}!${String.fromCharCode(64 + col)}${row}`] ?? null;
  const ev = (f: string) => evaluateFormula(f, { get, sheet: "S", col: 4, row: 1 });
  assert.equal(ev("A1+B1*2-T!A1"), 45);
  assert.equal(ev("IF(A1&lt;=B1,MAX(A1:C1),0)"), 30);
  assert.equal(ev("SUMPRODUCT(A1:C1,A2:C2)"), 140);
  assert.equal(ev("SUMPRODUCT(A2:C2,10-A2:C2)"), 1 * 9 + 2 * 8 + 3 * 7);
  assert.equal(ev("INDEX(A1:C1,2)+MATCH(25,A1:C1,1)"), 22);
  assert.equal(ev("ROUNDDOWN(-1234567*0.1,-4)"), -120000);
  assert.equal(ev("COLUMN()-1"), 3);
  assert.equal(ev("IFERROR(INDEX(A1:C1,9),7)"), 7);
  // XIRR：100を出して1年後に110 → 10%
  const x = evaluateFormula("XIRR(A1:B1,A2:B2)", { get: (_s, c, r) => (r === 1 ? (c === 1 ? -100 : 110) : c === 1 ? 45000 : 45365), sheet: "S", col: 3, row: 1 });
  assert.ok(Math.abs((x as number) - 0.1) < 1e-6);
});

test("ZIPの読み書き（往復で中身が変わらない）", async () => {
  const m = new Map([["a.txt", bytesOf("こんにちは")], ["b/c.xml", bytesOf("<x>" + "y".repeat(5000) + "</x>")]]);
  const back = await unzip(await zip(m));
  assert.equal(textOf(back.get("a.txt")!), "こんにちは");
  assert.equal(textOf(back.get("b/c.xml")!).length, 5007);
});

test("楽天証券の残高CSV：資産合計欄・預り金・楽天銀行・米国株の行からドル円", () => {
  const csv = [
    '"■資産合計欄"',
    '"","時価評価額[円]","前日比[円]","前日比[％]","前月比[円]","前月比[％]","評価損益[円]","評価損益[％]","","実現損益[円]","配当・分配金[円貨]","配当・分配金[外貨]"',
    '"資産合計","24,325,584","+222,371","+0.92","+2,694,548","+12.46","+6,113,855","-","","+1,463,668","244,887","153.06"',
    '"預り金合計","1,213,560","0","0.00","0","0.00","-","-","","","",""',
    '"楽天銀行普通預金残高","未取得"',
    '"種別","銘柄コード・ティッカー","銘柄","口座","保有数量","［単位］","平均取得価額","［単位］","現在値","［単位］","現在値(更新日)","(参考為替)","前日比","［単位］","時価評価額[円]","時価評価額[外貨]","評価損益[円]","評価損益[％]"',
    '"米国株式","VOO","バンガード・S&P 500 ETF","特定","27","株","687.0400","USD","707.2400","USD","","","0.0000","USD","3,047,065","19,095.48 USD","+109,376","+3.72"',
  ].join("\n");
  const s = parseRakutenSummary(csv)!;
  assert.deepEqual({ ...s }, { total: 24325584, pl: 6113855, monthChange: 2694548, realized: 1463668, divJpy: 244887, divUsd: 153.06, cash: 1213560, bank: null, usdJpy: 159.57 });
  assert.deepEqual(rakutenInputs("saki", s), { "saki.total": 24325584, "saki.pl": 6113855, "saki.plChange": 2694548, "saki.realized": 1463668, "saki.divJpy": 244887, "saki.divUsd": 153.06, "saki.cash": 1213560 });
  assert.deepEqual(brokerInputs("coincheck", { screenTotal: 1725830, totalValue: 1700000, unrealizedPl: null }), { "coin.value": 1725830 });
  assert.deepEqual(brokerInputs("ideco", { screenTotal: null, totalValue: 1740553, unrealizedPl: 214009 }), { "ideco.value": 1740553, "ideco.pl": 214009 });
  const m = mergeMonthInput(mergeMonthInput(null, "2026-11-30", { "ideco.value": 1 }, "ideco", "2026-12-01"), "2026-11-30", { "ideco.value": 2, "moomoo.value": 3 }, "moomoo", null);
  assert.deepEqual(m["2026-11-30"].values, { "ideco.value": 2, "moomoo.value": 3 });
});

// 最小のひな形：Sheet1（日付2列・楽天(私)の資産合計・評価損益・総資産=資産合計×2）と TOTAL指標（日付・前の列との日数）
async function tinyTemplate(): Promise<Uint8Array> {
  const ss = ["楽天証券(私）", "資産合計", "評価損益", "TOTAL", "総資産", "日付", "日数", "【最新時点サマリー】"];
  const c = (r: string, inner: string, attrs = "") => `<c r="${r}"${attrs}>${inner}</c>`;
  const s = (r: string, i: number) => c(r, `<v>${i}</v>`, ' t="s"');
  const n = (r: string, v: number) => c(r, `<v>${v}</v>`);
  const f = (r: string, ff: string, v: number) => c(r, `<f>${ff}</f><v>${v}</v>`);
  const sheet = (rows: string[]) => `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:C7"/><sheetData>${rows.join("")}</sheetData></worksheet>`;
  const d = excelSerial;
  const sheet1 = sheet([
    `<row r="1">${n("A1", d("2018-10-22"))}${n("B1", d("2026-10-31"))}${n("C1", d("2026-11-30"))}</row>`,
    `<row r="3">${s("A3", 0)}</row>`,
    `<row r="4">${s("A4", 1)}${n("B4", 100)}${n("C4", 110)}</row>`,
    `<row r="5">${s("A5", 2)}${n("B5", 10)}${n("C5", 12)}</row>`,
    `<row r="6">${s("A6", 3)}</row>`,
    `<row r="7">${s("A7", 4)}${f("B7", "B4*2", 200)}${f("C7", "C4*2", 220)}</row>`,
  ]);
  const sheet2 = sheet([
    `<row r="1">${s("A1", 5)}${f("B1", "Sheet1!B1", d("2026-10-31"))}${f("C1", "Sheet1!C1", d("2026-11-30"))}</row>`,
    `<row r="2">${s("A2", 6)}${f("C2", "C1-B1", 30)}</row>`,
    `<row r="3">${s("A3", 7)}</row>`,
  ]);
  const m = new Map<string, Uint8Array>([
    ["[Content_Types].xml", bytesOf('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')],
    ["xl/workbook.xml", bytesOf('<workbook xmlns:r="r"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/><sheet name="TOTAL指標" sheetId="2" r:id="rId2"/></sheets></workbook>')],
    ["xl/_rels/workbook.xml.rels", bytesOf('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>')],
    ["xl/sharedStrings.xml", bytesOf(`<sst>${ss.map((x) => `<si><t>${x}</t></si>`).join("")}</sst>`)],
    ["xl/worksheets/sheet1.xml", bytesOf(sheet1)],
    ["xl/worksheets/sheet2.xml", bytesOf(sheet2)],
  ]);
  return zip(m);
}

test("ひな形に月の列を足す：数式は相対参照をずらしてコピー、取れた項目だけ書き換え、他は前月の値を引き継ぐ。値も計算して書く", async () => {
  const tpl = await tinyTemplate();
  const r = await buildInvestmentWorkbook(tpl, { "2026-12-31": { date: "2026-12-31", values: { "shin.total": 130 }, sources: {} }, "2026-10-31": { date: "2026-10-31", values: { "shin.total": 1 }, sources: {} } });
  assert.deepEqual(r.added, ["2026-12-31"]);
  assert.deepEqual(r.skipped, ["2026-10-31"]);
  const e = await unzip(r.bytes);
  const s1 = parseSheet(textOf(e.get("xl/worksheets/sheet1.xml")!)), s2 = parseSheet(textOf(e.get("xl/worksheets/sheet2.xml")!));
  assert.equal(getCell(s1, 4, 1)?.v, String(excelSerial("2026-12-31")));
  assert.equal(getCell(s1, 4, 4)?.v, "130");
  assert.equal(getCell(s1, 4, 5)?.v, "12"); // 前月の値を引き継ぐ
  assert.equal(getCell(s1, 4, 7)?.f?.text, "D4*2");
  assert.equal(getCell(s1, 4, 7)?.v, "260");
  assert.equal(getCell(s2, 4, 1)?.f?.text, "Sheet1!D1");
  assert.equal(getCell(s2, 4, 2)?.v, "31");
  assert.match(textOf(e.get("xl/workbook.xml")!), /fullCalcOnLoad="1"/);
  // ひな形の最後の月と同じ月は、その列を書き換える
  const r2 = await buildInvestmentWorkbook(tpl, { "2026-11-30": { date: "2026-11-30", values: { "shin.total": 115 }, sources: {} } });
  assert.deepEqual(r2.updated, ["2026-11-30"]);
  const s1b = parseSheet(textOf((await unzip(r2.bytes)).get("xl/worksheets/sheet1.xml")!));
  assert.equal(getCell(s1b, 3, 4)?.v, "115");
  assert.equal(getCell(s1b, 3, 7)?.v, "230");
});

test("XIRR計算シート：入金の行が足りなければ作り直し、使わない行の日付は終点の日付にする", async () => {
  // 列3つ（入金3回）に対して行が2つしかないひな形
  const { zip: z, bytesOf: b } = await import("./zipLite.ts");
  const d = excelSerial;
  const c = (r: string, inner: string, attrs = "") => `<c r="${r}"${attrs}>${inner}</c>`;
  const n = (r: string, v: number) => c(r, `<v>${v}</v>`);
  const f = (r: string, ff: string) => c(r, `<f>${ff}</f>`);
  const s = (r: string, i: number) => c(r, `<v>${i}</v>`, ' t="s"');
  const ws = (rows: string[]) => `<worksheet><sheetData>${rows.join("")}</sheetData></worksheet>`;
  const dates = ["2020-01-31", "2020-12-31", "2021-12-31"];
  const sheet1 = ws([`<row r="1">${n("A1", d("2020-01-01"))}${dates.map((x, i) => n(`${String.fromCharCode(66 + i)}1`, d(x))).join("")}</row>`]);
  // TOTAL指標：1行目 日付、3行目 総資産、5行目 期間純入金、12行目 入金日、16行目 XIRR、20行目 サマリー見出し
  const total = ws([
    `<row r="1">${s("A1", 0)}${dates.map((x, i) => n(`${String.fromCharCode(66 + i)}1`, d(x))).join("")}</row>`,
    `<row r="3">${[100, 220, 400].map((v, i) => n(`${String.fromCharCode(66 + i)}3`, v)).join("")}</row>`,
    `<row r="5">${[100, 100, 100].map((v, i) => n(`${String.fromCharCode(66 + i)}5`, v)).join("")}</row>`,
    `<row r="12">${[d("2020-01-01"), d("2020-07-01"), d("2021-07-01")].map((v, i) => n(`${String.fromCharCode(66 + i)}12`, v)).join("")}</row>`,
    `<row r="16">${["B", "C", "D"].map((L) => f(`${L}16`, `XIRR計算!${L}12`)).join("")}</row>`,
    `<row r="20">${s("A20", 1)}</row>`,
  ]);
  const xirr = ws([
    `<row r="2">${["B", "C", "D"].map((L, i) => c(`${L}2`, `<f>TOTAL指標!${L}1</f><v>${d(dates[i])}</v>`)).join("")}</row>`,
    `<row r="3">${["B", "C", "D"].map((L, i) => c(`${L}3`, `<f>COLUMN()-1</f><v>${i + 1}</v>`)).join("")}</row>`,
    `<row r="5">${n("A5", 1)}${["B", "C", "D"].map((L) => f(`${L}5`, `IF($A5&lt;=${L}$3,-INDEX(TOTAL指標!$B$5:$BX$5,$A5),0)`)).join("")}</row>`,
    `<row r="6">${n("A6", 2)}${["B", "C", "D"].map((L) => f(`${L}6`, `IF($A6&lt;=${L}$3,-INDEX(TOTAL指標!$B$5:$BX$5,$A6),0)`)).join("")}</row>`,
    `<row r="7">${s("A7", 2)}${["B", "C", "D"].map((L) => f(`${L}7`, `INDEX(TOTAL指標!$B$3:$BX$3,${L}$3)`)).join("")}</row>`,
    `<row r="8">${s("A8", 3)}</row>`,
    `<row r="9">${n("A9", 1)}${["B", "C", "D"].map((L) => f(`${L}9`, `INDEX(TOTAL指標!$B$12:$BX$12,$A9)`)).join("")}</row>`,
    `<row r="10">${n("A10", 2)}${["B", "C", "D"].map((L) => f(`${L}10`, `INDEX(TOTAL指標!$B$12:$BX$12,$A10)`)).join("")}</row>`,
    `<row r="11">${s("A11", 4)}${["B", "C", "D"].map((L) => f(`${L}11`, `${L}2`)).join("")}</row>`,
    `<row r="12">${s("A12", 5)}${["B", "C", "D"].map((L) => f(`${L}12`, `IFERROR(XIRR(${L}5:${L}7,${L}9:${L}11,0.1),0)`)).join("")}</row>`,
  ]);
  const tpl = await z(new Map([
    ["xl/workbook.xml", b('<workbook><sheets><sheet name="Sheet1" r:id="rId1"/><sheet name="TOTAL指標" r:id="rId2"/><sheet name="XIRR計算" r:id="rId3"/></sheets></workbook>')],
    ["xl/_rels/workbook.xml.rels", b('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet3.xml"/></Relationships>')],
    ["xl/sharedStrings.xml", b("<sst><si><t>日付</t></si><si><t>【最新時点サマリー】</t></si><si><t>最終評価額</t></si><si><t>▼ 日付</t></si><si><t>最終評価日</t></si><si><t>年率XIRR（結果）</t></si></sst>")],
    ["xl/worksheets/sheet1.xml", b(sheet1)], ["xl/worksheets/sheet2.xml", b(total)], ["xl/worksheets/sheet3.xml", b(xirr)],
  ]));
  const r = await buildInvestmentWorkbook(tpl, {});
  assert.equal(r.xirrExpanded, true);
  const e = await unzip(r.bytes);
  const x = parseSheet(textOf(e.get("xl/worksheets/sheet3.xml")!)), t = parseSheet(textOf(e.get("xl/worksheets/sheet2.xml")!));
  // 240行に増え、結果の行（5+240=245行目が最終評価額、+3が日付見出し…）をTOTAL指標が参照する
  const resultRow = 5 + 240 + 3 + 1 + 240 + 3;
  assert.equal(getCell(t, 4, 16)?.f?.text, `XIRR計算!D${resultRow}`);
  assert.match(getCell(x, 4, 5)?.f?.text ?? "", /\$BXX\$5/);
  // 3列目（入金3回：2020/1/1・2020/7/1・2021/7/1に各100、2021/12/31に400）のXIRRが、全入金を使った値になる
  const v = Number(getCell(t, 4, 16)?.v);
  const flows = [[-100, d("2020-01-01")], [-100, d("2020-07-01")], [-100, d("2021-07-01")], [400, d("2021-12-31")]];
  const npv = (rate: number) => flows.reduce((s2, [a, dd]) => s2 + a / Math.pow(1 + rate, (dd - flows[0][1]) / 365), 0);
  assert.ok(Math.abs(npv(v)) < 1e-4, `XIRR=${v}`);
  // 2回目以降は作り直さない
  const r2 = await buildInvestmentWorkbook(r.bytes, {});
  assert.equal(r2.xirrExpanded, false);
});
