// 実行: node --test lib/bottomEnsemble.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildStatsTable, type HoldTier } from "./bottomScore.ts";
import {
  combineTiers, reliabilityFrom, reliabilityWeight, fitCalibration, sigmoid, logit, outcomeOf, addMemory, memorySummary, memoryPoints,
  backtestEpisodes, backtestEpisode, summarizeBacktest, judge, extraTiers, indicators, dailyJudgments, SHRINK_K,
} from "./bottomEnsemble.ts";

const tier = (key: string, n: number, held: number): HoldTier => ({ key, factor: key, now: "", label: key, cond: { mddUpper: -5, mddLower: -8, minRecovery: 0, minDaysSinceTrough: 0 }, n, held, broke: n - held, pHold: n ? (held / n) * 100 : null, pBreak: n ? ((n - held) / n) * 100 : null, lowSample: n < 15, samples: [] });

test("総合判定：全ての要素を重み付けして1つの確率にまとめる（基準＝いちばん広い条件）", () => {
  const e = combineTiers([tier("depthRecWide", 100, 60), tier("a", 40, 36), tier("b", 3, 0)]);
  // 基準は 61/102 ≒ 0.598
  assert.ok(Math.abs(e.p0 - 61 / 102) < 1e-9);
  // a は確定寄り（90%）、b はサンプルが少ないので基準に強く寄せる
  const a = e.rows.find((r) => r.key === "a")!, b = e.rows.find((r) => r.key === "b")!;
  assert.ok(Math.abs(a.pShrunk - (36 + SHRINK_K * e.p0) / (40 + SHRINK_K)) < 1e-9);
  assert.ok(b.pShrunk > 0.35 && b.pShrunk < e.p0);
  assert.ok(a.weight > b.weight);
  assert.ok(Math.abs(e.rows.reduce((s, r) => s + r.weight, 0) - 1) < 1e-9);
  assert.ok(e.pHold > e.p0 * 100 && e.pHold < a.pShrunk * 100);
  assert.equal(e.topKey, "depthRecWide");
  // サンプル0の要素は使わない
  assert.equal(combineTiers([tier("depthRecWide", 10, 5), tier("z", 0, 0)]).rows.length, 1);
});

test("過去の的中度：基準より当たる要素は重みが増え、外れる要素は減る", () => {
  const pts = Array.from({ length: 200 }, (_, i) => { const held = i % 2 === 0; return { p0: 0.5, preds: { good: held ? 0.8 : 0.2, bad: held ? 0.3 : 0.7 }, held }; });
  const rel = reliabilityFrom(pts);
  assert.ok(rel.good.skill > 0.5 && rel.bad.skill < 0);
  assert.ok(reliabilityWeight(rel.good) > 1.5 && reliabilityWeight(rel.bad) < 1);
  assert.equal(reliabilityWeight(undefined), 1);
  const base = combineTiers([tier("depthRecWide", 100, 50), tier("good", 50, 45), tier("bad", 50, 5)]);
  const withRel = combineTiers([tier("depthRecWide", 100, 50), tier("good", 50, 45), tier("bad", 50, 5)], { reliability: rel });
  assert.ok(withRel.pHold > base.pHold);
});

test("補正：控えめすぎる確率は強める（b>1）", () => {
  const pairs: { p: number; y: number }[] = [];
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 2000; i++) { const p = 0.2 + 0.6 * rnd(); const truth = sigmoid(2 * logit(p)); pairs.push({ p, y: rnd() < truth ? 1 : 0 }); }
  const c = fitCalibration(pairs);
  assert.ok(c.b > 1.5 && c.b <= 2, String(c.b));
  assert.ok(Math.abs(c.a) < 0.3);
});

test("記録した判定の答え合わせ・DDごとのまとめ", () => {
  const dates = ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05", "2026-01-06"];
  const prices = [100, 90, 92, 88, 95, 101];
  const rec = (date: string, troughPrice: number, pHold: number) => ({ date, preAth: "2026-01-01", trough: "", troughPrice, athPrice: 100, pHold, p0: 0.5, preds: { a: pHold / 100 }, ns: { a: 20 }, v: 1 });
  assert.equal(outcomeOf(prices, dates, rec("2026-01-03", 90, 70)), "broke"); // 88で90を割る
  assert.equal(outcomeOf(prices, dates, rec("2026-01-05", 88, 70)), "held"); // 101でATH
  assert.equal(outcomeOf(prices.slice(0, 5), dates.slice(0, 5), rec("2026-01-05", 88, 70)), "pending");
  let mem = addMemory({}, rec("2026-01-03", 90, 70));
  mem = addMemory(mem, rec("2026-01-05", 88, 80));
  mem = addMemory(mem, rec("2026-01-05", 88, 75)); // 同じ日は置き換え
  assert.equal(mem["2026-01-01"].length, 2);
  const sum = memorySummary(prices, dates, mem)[0];
  assert.equal(sum.decided, 2);
  assert.equal(sum.hits, 1); // 1/3の70%（底割れ）は外れ、1/5の75%（確定）は当たり
  assert.equal(memoryPoints(prices, dates, mem).length, 2);
});

const csv = join(import.meta.dirname, "..", "sample-data", "S&P500.csv");
test("SP500全履歴：その時点までのデータだけで判定し、後から答え合わせする", { skip: !existsSync(csv) }, () => {
  const text = readFileSync(csv, "utf8").replace(/^﻿/, "");
  const rows = text.trim().split(/\r?\n/).slice(1).map((l) => { const [d, p] = l.split(","); return { date: new Date(d.replace(/\//g, "-")), price: parseFloat(p) }; })
    .filter((r) => !isNaN(r.price) && !isNaN(r.date.getTime())).sort((a, b) => a.date.getTime() - b.date.getTime());
  const prices = rows.map((r) => r.price), dates = rows.map((r) => r.date);
  const eps = backtestEpisodes(prices);
  assert.ok(eps.length >= 40);
  assert.ok(eps.every((e) => e.min_dd <= -5 && e.resolve_idx !== null));
  // 新しい12回のDDで検証（時間短縮）
  const pts = eps.slice(-12).flatMap((e) => backtestEpisode(prices, e, 6));
  assert.ok(pts.length >= 50);
  // 判定時点は、そのDDの中（直前ATHより後・回復より前）
  for (const p of pts) { const e = eps.find((x) => x.pre_ath_idx === p.ep)!; assert.ok(p.idx > e.pre_ath_idx && p.idx < e.resolve_idx!); }
  const res = summarizeBacktest(pts);
  assert.ok(res.overall.n === pts.length);
  assert.ok(res.overall.hitRate > 0.55, String(res.overall.hitRate));
  assert.ok(Object.keys(res.reliability).length >= 8);
  // 2022年10月（DDの底付近）での総合判定：追加の要素が入り、確率は0〜100
  const cut = dates.findIndex((d) => d >= new Date("2022-10-20"));
  const pre = prices.slice(0, cut + 1);
  const st = buildStatsTable(pre, dates.slice(0, cut + 1));
  const j = judge(pre, st, { reliability: res.reliability, calibration: res.calibration });
  assert.ok(j.ensemble && j.ensemble.pHold >= 0 && j.ensemble.pHold <= 100);
  const keys = j.ensemble!.rows.map((r) => r.key);
  for (const k of ["depthRec", "ma200", "maTrend", "vol", "fakeRallies", "ddDuration", "descent", "momentum"]) assert.ok(keys.includes(k), k);
  // 追加の要素のサンプルは「深さ・戻し」のサンプルの一部
  if (j.hold.applicable) {
    const base = new Set(j.hold.tiers.find((t) => t.key === "depthRec")!.samples.map((s) => s.sample_idx));
    for (const t of extraTiers(pre, j.hold, indicators(pre))) assert.ok(t.samples.every((s) => base.has(s.sample_idx)), t.key!);
  }
  // 毎日の判定
  const dj = dailyJudgments(pre, st, cut - 5, cut);
  assert.equal(dj.length, 6);
  assert.ok(dj.every((x) => x.pHold == null || (x.pHold >= 0 && x.pHold <= 100)));
});
