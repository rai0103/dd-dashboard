// 実行: node --test lib/explainer/kanaFix.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixHaForTts, katakanaDictWords } from "./kanaFix.ts";

test("fixHaForTts：漢字の読みの最後の「は」だけをカタカナにし、助詞の「は」はそのまま", () => {
  assert.equal(fixHaForTts("すいしんははこんごもせつめいをつづけます。", "推進派は今後も説明を続けます。"), "すいしんハはこんごもせつめいをつづけます。");
  assert.equal(fixHaForTts("あんぜんじゅうしははしんちょうです。", "安全重視派は慎重です。"), "あんぜんじゅうしハはしんちょうです。");
  assert.equal(fixHaForTts("すいしんはと、あんぜんじゅうしはが、たいりつしています。", "推進派と、安全重視派が、対立しています。"), "すいしんハと、あんぜんじゅうしハが、たいりつしています。");
  // 助詞の「は」・単語の中の「は」は変えない
  assert.equal(fixHaForTts("げんぱつとは、べつのあんぜんきじゅんです。", "原発とは、別の安全基準です。"), "げんぱつとは、べつのあんぜんきじゅんです。");
  assert.equal(fixHaForTts("じみんとうがりょうしょうしたほうあんは、なにをめざすのでしょうか。", "自民党が了承した法案は、何を目指すのでしょうか。"), "じみんとうがりょうしょうしたほうあんは、なにをめざすのでしょうか。");
  assert.equal(fixHaForTts("はけんしゃいんは、はじめてです。", "派遣社員は、初めてです。"), "はけんしゃいんは、はじめてです。");
  assert.equal(fixHaForTts("かれははなしました。", "彼は話しました。"), "かれははなしました。");
  assert.equal(fixHaForTts("すいしんははなしあいをもとめています。", "推進派は話し合いを求めています。"), "すいしんハはなしあいをもとめています。");
  assert.equal(fixHaForTts("にほんははっぴょうしました。", "日本は発表しました。"), "にほんははっぴょうしました。");
  assert.equal(fixHaForTts("ろうれいかはは、はやくなっています。", "老齢化派は、早くなっています。"), "ろうれいかハは、はやくなっています。");
  // 「は」が無ければそのまま
  assert.equal(fixHaForTts("きょうのにゅーすです。", "今日のニュースです。"), "きょうのにゅーすです。");
});

test("fixHaForTts：長い文・派のない文は変えない", () => {
  const n = "原発とは別の安全基準で、軽い原子核同士を合体させて膨大な熱を生む反応である核融合を育てる。自民党が了承した法案は、何を目指すのでしょうか。";
  const r = "げんぱつとは、べつのあんぜんきじゅんで、かるいげんしかくどうしをがったいさせてぼうだいなねつをうむはんのうであるかくゆうごうをそだてる。じみんとうがりょうしょうしたほうあんは、なにをめざすのでしょうか。";
  assert.equal(fixHaForTts(r, n), r);
  assert.equal(fixHaForTts("すいしんはのぎいんは、さんせいです。", "推進派の議員は、賛成です。"), "すいしんハのぎいんは、さんせいです。");
});

test("fixHaForTts：読み方辞書の語の読みの先頭・途中の「は」を「ハ」に（波及は＝はきゅうは が わきゅうわ と読まれないように）", () => {
  const dict = [{ word: "波及", reading: "はきゅう" }, { word: "推進派", reading: "すいしんは" }];
  assert.equal(fixHaForTts("けいざいへのはきゅうは、おおきいです。", "経済への波及は、大きいです。", dict), "けいざいへのハきゅうは、おおきいです。");
  assert.equal(fixHaForTts("はきゅうこうかはちいさい。", "波及効果は小さい。", dict), "ハきゅうこうかはちいさい。");
  // 辞書が無ければ今までどおり／ナレーションに無い語は変えない
  assert.equal(fixHaForTts("けいざいへのはきゅうは、おおきいです。", "経済への波及は、大きいです。"), "けいざいへのはきゅうは、おおきいです。");
  assert.equal(fixHaForTts("はきゅうは", "別の文", dict), "はきゅうは");
  // 語の最後の「は」は、今までの手直し（派は＝ハは）のまま
  assert.equal(fixHaForTts("すいしんははこんごも", "推進派は今後も", dict), "すいしんハはこんごも");
});

test("katakanaDictWords：辞書の語の読みをカタカナにする（ナレーションにある語・3文字以上だけ）", () => {
  const dict = [{ word: "提案", reading: "ていあん" }, { word: "国", reading: "くに" }, { word: "続報", reading: "ぞくほう" }];
  assert.equal(katakanaDictWords("しんせつを、ていあんしていて、くにが", "新設を提案していて、国が", dict), "しんせつを、テイアンしていて、くにが");
  assert.equal(katakanaDictWords("ていあんです", "別の文", dict), "ていあんです");
});

test("splitLongSentences：長い文は上限の手前の読点で句点に区切る（Googleの声で無音になるのを防ぐ）", async () => {
  const { splitLongSentences } = await import("./kanaFix.ts");
  const s = "まずは結論として移行年数と現在地を先にお見せし、前半で馬車から自動車への歴史、後半で事故95%減の実証データ、普及時期の予測、タクシー雇用の行方、そして人の運転が乗馬のように娯楽として残る可能性まで順に見ていきます。";
  const out = splitLongSentences(s, 70);
  for (const x of out.split(/(?<=[。！？])/)) assert.ok(Array.from(x).length <= 70, x);
  assert.equal(out.replace(/[。、]/g, ""), s.replace(/[。、]/g, ""));
  assert.equal(splitLongSentences("短い文です。次も短い。", 70), "短い文です。次も短い。");
  assert.equal(splitLongSentences("あ".repeat(80) + "。", 70), "あ".repeat(80) + "。"); // 読点が無ければそのまま
});
