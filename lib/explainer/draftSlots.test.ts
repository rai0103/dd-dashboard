import { test } from "node:test";
import assert from "node:assert/strict";
import { slotsOf, scheduleFromSlots, slotSettings, removeKeywordFromSlot, normDays, daysLabel, runsOn, prefersToday } from "./draftSlots.ts";

const old = { enabled: true, count: 2, time: "03:30", keywords: [{ theme: "A", mode: "news" }], genres: ["jp-economy"], minutes: 8, images: { enabled: true } };

test("以前の形の予約：1つ目（朝・毎日）と、既定の昼（オフ・平日12:30・1本）", () => {
  const s = slotsOf(old);
  assert.equal(s.length, 2);
  assert.deepEqual([s[0].id, s[0].time, s[0].days.length, s[0].count, s[0].keywords.length], ["main", "03:30", 7, 2, 1]);
  assert.deepEqual([s[1].id, s[1].enabled, s[1].time, s[1].days, s[1].count], ["noon", false, "12:30", [1, 2, 3, 4, 5], 1]);
});

test("一覧から予約の形に戻す：ほかの項目（minutes・images）はそのまま、朝はいちばん上", () => {
  const s = slotsOf(old);
  s[1] = { ...s[1], enabled: true, keywords: [{ theme: "B", mode: "news" }] };
  const out = scheduleFromSlots(old, s);
  assert.equal(out.minutes, 8); assert.deepEqual(out.images, { enabled: true });
  assert.equal(out.time, "03:30"); assert.deepEqual(out.keywords, [{ theme: "A", mode: "news" }]);
  assert.equal(out.extra[0].id, "noon"); assert.equal(out.extra[0].enabled, true);
  assert.equal(slotSettings(out, "noon").keywords[0].theme, "B");
  assert.equal(slotSettings(out, null).id, "main");
});

test("作り終えたテーマは、その定期の作成の予約からだけ外す", () => {
  const s = slotsOf(old); s[1] = { ...s[1], keywords: [{ theme: "A", mode: "news" }] };
  const sch = scheduleFromSlots(old, s);
  const out = removeKeywordFromSlot(sch, "noon", "A");
  assert.equal(out.keywords.length, 1); assert.equal(out.extra[0].keywords.length, 0);
});

test("曜日", () => {
  assert.deepEqual(normDays([]), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(normDays([5, 1, 1, 9]), [1, 5]);
  assert.equal(daysLabel([1, 2, 3, 4, 5]), "平日"); assert.equal(daysLabel([0, 6]), "土日"); assert.equal(daysLabel([1, 3, 5]), "月・水・金");
  assert.equal(runsOn({ days: [1, 2, 3, 4, 5] }, new Date("2026-12-06T12:00:00")), false); // 日曜
  assert.equal(runsOn({ days: [1, 2, 3, 4, 5] }, new Date("2026-12-07T12:00:00")), true); // 月曜
  assert.equal(prefersToday({ time: "12:30" }), true); assert.equal(prefersToday({ time: "03:30" }), false);
});
