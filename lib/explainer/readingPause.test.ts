import { test } from "node:test";
import assert from "node:assert/strict";
import { pauseCandidates, addTtsPauses } from "./readingPause.ts";

test("区切り候補：助詞のあとに漢字・数字などが続く位置（読みの途中の同じ字には合わせない）", () => {
  const narr = "発表は来週の会合で正式に決まります";
  const read = "はっぴょうはらいしゅうのかいごうでせいしきにきまります";
  const c = pauseCandidates(read, narr);
  // 「発表は」の「は」（はっぴょうはの後）、「会合で」の後、「正式に」の後。「来週の」は区切らない
  assert.deepEqual(c.map((x) => read.slice(0, x)), ["はっぴょうは", "はっぴょうはらいしゅうのかいごうで", "はっぴょうはらいしゅうのかいごうでせいしきに"]);
});

test("長いまとまりだけ「、」を足す（短い文・すでに区切られた文はそのまま）", () => {
  const narr = "トランプ氏は3,650億ドルと発言し、TSMCの公式説明は2,650億ドルで、両者の数字には1,000億ドルの差があります。";
  const read = "とらんぷしはさんぜんろっぴゃくごじゅうおくどるとはつげんし、てぃーえすえむしーのこうしきせつめいはにせんろっぴゃくごじゅうおくどるで、りょうしゃのすうじにはせんおくどるのさがあります。";
  const out = addTtsPauses(read, narr);
  assert.equal(out.replace(/、/g, ""), read.replace(/、/g, "")); // 文字は変えない（「、」を足すだけ）
  assert.ok(out.split("、").length > read.split("、").length, out);
  assert.ok(out.includes("せつめいは、にせん"), out);
  assert.equal(addTtsPauses("こんにちは。", "こんにちは。"), "こんにちは。");
  assert.equal(addTtsPauses("けいざいは、げんきです。", "経済は、元気です。"), "けいざいは、げんきです。");
});

test("読み上げ文がナレーションと合わないところから先は足さない", () => {
  const out = addTtsPauses("まったくべつのぶんしょうがずっとながくつづいていくばあいのれいです", "全然違う文章です");
  assert.equal(out, "まったくべつのぶんしょうがずっとながくつづいていくばあいのれいです");
});
