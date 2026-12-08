import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftProgress, stepPhase, fmtElapsed } from './draftProgress.ts';

test('テーマ付きの段階から段階だけを取り出す', () => {
  assert.equal(stepPhase('創薬AI提携でテカン株急騰：目次を作成中…'), '目次を作成中…');
  assert.equal(stepPhase('アバター：非表示（スライドを全画面）／画像の自動挿入：オン'), 'アバター：非表示（スライドを全画面）／画像の自動挿入：オン');
  assert.equal(stepPhase(''), '');
});

test('段階ごとの進み', () => {
  assert.equal(draftProgress('T：参考情報をWebで集めています'), 2);
  assert.equal(draftProgress('T：目次を作成中…'), 12);
  assert.equal(draftProgress('T：章ごとの場面を作成中…（0/7章）'), 20);
  assert.equal(draftProgress('T：章ごとの場面を作成中…（7/7章）'), 46);
  assert.equal(draftProgress('T：スライドの背景を用意中…（13/26）'), 82);
  assert.equal(draftProgress('T：ドラフトを保存しています'), 97);
  assert.equal(draftProgress('T：知らない段階'), null);
  assert.equal(draftProgress(null), null);
});

test('進みは段階の順に増える', () => {
  const steps = ['参考情報をWebで集めています', '参考URLを読み込んでいます', '台本を作っています', '目次を作成中…', '用語の説明を整理中…', '章ごとの場面を作成中…（3/7章）', '用語の説明を確認中…', '宣伝用ショートを作成中…',
    '参考資料と同じ言い回しを言い換え中…（長尺 1/1）', '略称の読み方を確認中…', '画像に映すものを整理中…', 'スライドの画像を用意中…（2/3）', '背景の写真を探す言葉を整理中…', 'スライドの背景を用意中…（5/26）', 'ドラフトを保存しています'];
  const ps = steps.map((s) => draftProgress(`T：${s}`));
  ps.forEach((p) => assert.notEqual(p, null));
  for (let i = 1; i < ps.length; i++) assert.ok(ps[i]! >= ps[i - 1]!, `${steps[i]} ${ps[i]} < ${ps[i - 1]}`);
});

test('経過時間', () => {
  assert.equal(fmtElapsed(5000), '5秒');
  assert.equal(fmtElapsed(200000), '3分20秒');
  assert.equal(fmtElapsed(120000), '2分');
  assert.equal(fmtElapsed(3900000), '1時間5分');
});
