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

test("接続の助詞（は・を・に・と 等）のあとは、短い文でも原則として区切る", () => {
  assert.equal(addTtsPauses("はっぴょうはらいしゅうのかいごうでせいしきにきまります", "発表は来週の会合で正式に決まります"), "はっぴょうは、らいしゅうのかいごうで、せいしきに、きまります");
  assert.equal(addTtsPauses("にちぎんがきんりをひきあげた", "日銀が金利を引き上げた"), "にちぎんが、きんりを、ひきあげた");
  // 「と思う」「に対して」は区切らない
  assert.equal(addTtsPauses("じゅようはのびるとおもわれる", "需要は伸びると思われる"), "じゅようは、のびるとおもわれる");
  assert.equal(addTtsPauses("べいこくにたいしてはんぱつした", "米国に対して反発した"), "べいこくにたいして、はんぱつした".replace("、", ""));
  // 残りが短すぎる・頭が短すぎるところは区切らない
  assert.equal(addTtsPauses("あめがふる", "雨が降る"), "あめがふる");
});

test("日付の読みの途中の「に」「が」「は」では区切らない", () => {
  const out = addTtsPauses("にせんにじゅうろくねんじゅうにがつようかに、ぜいせいかいせいのたいこうがはっぴょうされました", "2026年12月8日に、税制改正の大綱が発表されました");
  assert.ok(!out.includes("じゅうに、がつ") && !out.includes("にせんに、"), out);
  assert.ok(out.includes("たいこうが、はっぴょう"), out);
  const out2 = addTtsPauses("じゅうにがつはつかはにちようびです", "12月20日は日曜日です");
  assert.equal(out2, "じゅうにがつはつかは、にちようびです");
});
