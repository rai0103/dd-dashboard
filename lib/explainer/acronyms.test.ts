import { test } from "node:test";
import assert from "node:assert/strict";
import { findAcronyms, spelledVariants, toReadingKana, parseAcronymReadings } from "./acronyms.ts";

test("略称を拾う：英大文字2文字以上・S&P・重複なし。英単語の一部やありふれたものは拾わない", () => {
  assert.deepEqual(
    findAcronyms(["トランプ大統領がBAAJAに署名。GAFAMやFRB、S&P500、iPhone、OK、AIの話。BAAJAは", "ＦＯＭＣの結果"]),
    ["BAAJA", "GAFAM", "FRB", "S&P", "AI", "FOMC"],
  );
});

test("1文字ずつ読んだ形：よく使う書き方を先に", () => {
  const v = spelledVariants("BAAJA");
  assert.equal(v[0], "びーえーえーじぇーえー");
  assert.ok(v.includes("びーえいえーじぇーえー"));
  assert.ok(v.length <= 24);
  assert.deepEqual(spelledVariants("S&P").slice(0, 1), ["えすあんどぴー"]);
});

test("読みはひらがなに直す（カタカナ可・漢字は不可）", () => {
  assert.equal(toReadingKana("ガーファム"), "がーふぁむ");
  assert.equal(toReadingKana("ばーじゃ"), "ばーじゃ");
  assert.equal(toReadingKana("米国"), "");
});

test("AIの答えを読む：頼んだ略称だけ", () => {
  const r = parseAcronymReadings("- BAAJA｜ばーじゃ\n**GAFAM**｜ガーファム（米IT大手5社）\nXYZ｜えっくす\n説明です", ["BAAJA", "GAFAM"]);
  assert.deepEqual(r, [{ term: "BAAJA", reading: "ばーじゃ" }, { term: "GAFAM", reading: "がーふぁむ" }]);
});
