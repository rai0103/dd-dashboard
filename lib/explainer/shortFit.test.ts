import { test } from "node:test";
import assert from "node:assert/strict";
import { shortDurations, shortRateFor, SHORT_SAFE_SEC, SHORT_MAX_RATE } from "./shortFit.ts";

test("ショートの場面の長さ：ナレーションの前後の間を詰める", () => {
  const { durs, total, speech } = shortDurations([8, null, 3], [5, 6, 5]);
  assert.deepEqual(durs.map((d) => Math.round(d * 100) / 100), [8.75, 4, 3.75]);
  assert.ok(Math.abs(total - 16.5) < 1e-9);
  assert.equal(speech, 11);
});

test("60秒を超えるときだけ声を速くする（上限あり）", () => {
  assert.equal(shortRateFor(50, 40, 1.2), null);
  const r = shortRateFor(70, 60, 1.0)!; // 話す60秒＋間10秒 → 話す時間を48秒に
  assert.ok(r > 1.2 && r < 1.35, String(r));
  const fixed = 10, speechAfter = 60 / r;
  assert.ok(fixed + speechAfter <= SHORT_SAFE_SEC);
  assert.equal(shortRateFor(300, 290, 1.5), SHORT_MAX_RATE); // 1.5×1.4＝2.1 → 上限1.9
  assert.equal(shortRateFor(95, 90, 1.0), 1.4); // 今の速さの1.4倍まで
});
