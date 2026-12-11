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

test("年のあとに「、」がある読みでも、年を2回にしない", () => {
  const n = "会期末は2026年12月12日です。会期を延ばす国会の開かれる期間を延ばす会期延長が、1週間程度行われる公算が大きいとの見方があります。";
  const r = "かいきまつは、にせんにじゅうろくねん、じゅうにがつじゅうににちです。かいきをのばすこっかいのひらかれるきかんをのばすかいきえんちょうが、いっしゅうかんていどおこなわれるこうさんがおおきいとの、みかたがあります。";
  const out = fixDateReadings(r, n);
  assert.equal((out.match(/にせんにじゅうろくねん/g) || []).length, 1, out);
  assert.equal(out, r);
});

test("数が違う・範囲のときは直さない（読み方だけを直す）", async () => {
  const { kanaNumber, parseDateKana } = await import("./dateReading.ts");
  assert.equal(kanaNumber("にせんにじゅうろく"), 2026);
  assert.equal(kanaNumber("せんきゅうひゃくろくじゅうご"), 1965);
  assert.equal(kanaNumber("いっせん"), 1000);
  assert.equal(kanaNumber("じゅうく"), 19);
  assert.deepEqual(parseDateKana("じゅうにがつはちにち"), { m: 12, d: 8 });
  assert.deepEqual(parseDateKana("しがつついたち"), { m: 4, d: 1 });
  // 範囲
  assert.equal(fixDateReadings("じっしょうぷらんとはにせんにじゅうはちからにじゅうくねんにちゃっこうし", "実証プラントは2028〜29年に着工し"), "じっしょうぷらんとはにせんにじゅうはちからにじゅうくねんにちゃっこうし");
  assert.equal(fixDateReadings("さいしゅはにせんにじゅうろくねんじゅうがつからじゅういちがつです。", "採取は2026年10〜11月です。"), "さいしゅはにせんにじゅうろくねんじゅうがつからじゅういちがつです。");
  // 並んだ日付で、読み上げ文に「、」が多いときにずれて直さない
  const r = "はっぴょうは、にせんにじゅうろくねん、じゅうがつなのか、じゅういちがついつか、じゅうにがつなのか。";
  assert.equal(fixDateReadings(r, "発表は、2026年10月7日、11月5日、12月7日。"), r);
  // 同じ日付の読み方の違いは直す
  assert.equal(fixDateReadings("かいぎは、じゅうにがつはちにちに、ひらかれます", "会議は、12月8日に、開かれます"), "かいぎは、じゅうにがつようかに、ひらかれます");
});

test("「1日あたり」など日数の1日は直さない", () => {
  assert.equal(fixDateReadings("たんじゅんにわると、いちにちあたりは、やく", "単純に割ると、1日あたりは、約"), "たんじゅんにわると、いちにちあたりは、やく");
  assert.equal(fixDateReadings("じゅうにがついちにちから", "12月1日から"), "じゅうにがつついたちから");
});
