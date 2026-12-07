import { test } from "node:test";
import assert from "node:assert/strict";
import { videoShortName, exportFolderName } from "./videoShortName.ts";

test("動画名称の略称：最初のまとまり・ラベル除去・長さの上限", () => {
  assert.equal(videoShortName("米エネルギー認可迅速化法が成立 推進派と慎重派の主張と論点を整理"), "米エネルギー認可迅速化法が成立");
  assert.equal(videoShortName("【速報解説】米11月雇用統計は6000人減 2024年8月と比べて読む"), "米11月雇用統計は6000人減");
  assert.equal(videoShortName("OpenAI年換算売上が社内見通し割れ、強気と弱気はどこで割れるか"), "OpenAI年換算売上が社内見通し割れ");
  assert.equal(Array.from(videoShortName("あいうえおかきくけこさしすせそたちつてとなにぬねの")).length, 20);
});

test("フォルダ名：full_／short_＋略称", () => {
  assert.equal(exportFolderName(false, "米エネルギー認可迅速化法が成立 推進派"), "full_米エネルギー認可迅速化法が成立");
  assert.equal(exportFolderName(true, "米エネルギー認可迅速化法が成立 推進派"), "short_米エネルギー認可迅速化法が成立");
  assert.equal(exportFolderName(true, ""), "short_解説動画");
});
