import { test } from "node:test";
import assert from "node:assert/strict";
import { numberKana, yearKana, monthKana, dayKana, dateKana, fixDateReadings } from "./dateReading.ts";

test("数・年・月・日の読み", () => {
  assert.equal(numberKana(2026), "にせんにじゅうろく");
  assert.equal(numberKana(1989), "せんきゅうひゃくはちじゅうきゅう");
  assert.equal(numberKana(3800), "さんぜんはっぴゃく");
  assert.equal(yearKana(2024), "にせんにじゅうよねん");
  assert.equal(yearKana(2027), "にせんにじゅうななねん");
  assert.equal(monthKana(4) + monthKana(7) + monthKana(9), "しがつしちがつくがつ");
  assert.equal(dayKana(1), "ついたち");
  assert.equal(dayKana(8), "ようか");
  assert.equal(dayKana(14), "じゅうよっか");
  assert.equal(dayKana(17), "じゅうしちにち");
  assert.equal(dayKana(19), "じゅうくにち");
  assert.equal(dayKana(20), "はつか");
  assert.equal(dayKana(24), "にじゅうよっか");
  assert.equal(dayKana(31), "さんじゅういちにち");
  assert.equal(dateKana("2026年12月8日"), "にせんにじゅうろくねんじゅうにがつようか");
  assert.equal(dateKana("１２月２０日"), "じゅうにがつはつか");
  assert.equal(dateKana("発表"), null);
  assert.equal(dateKana("13月"), null);
});

test("読み上げ文の日付の読み違いを直す（ほかの部分は変えない）", () => {
  assert.equal(fixDateReadings("にせんにじゅうろくねんじゅうにがつはちにちにはっぴょうした", "2026年12月8日に発表した"), "にせんにじゅうろくねんじゅうにがつようかにはっぴょうした");
  assert.equal(fixDateReadings("よんがつついたちから、ぜいがかわります", "4月1日から、税が変わります"), "しがつついたちから、ぜいがかわります");
  // 正しい読みはそのまま
  assert.equal(fixDateReadings("じゅうにがつようかに、はっぴょう", "12月8日に、発表"), "じゅうにがつようかに、はっぴょう");
  // 日付の無い文は変えない
  assert.equal(fixDateReadings("きょうのにゅーす", "今日のニュース"), "きょうのにゅーす");
});
