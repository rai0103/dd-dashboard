import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyReadingDict, applyReadingDictToText, learnFromReadingEdit, readingPromptLine, setUserReadings, upsertReading, getReadingDict } from './readingDict.ts';

test('組み込みの読み方：続報→ぞくほう、新たな→あらたな（新しいの読みは直さない）', () => {
  setUserReadings([]);
  const narr = 'ドイツ銀行の続報です。新たな問題が見つかり、新しい対応が求められています。';
  const rd = 'どいつぎんこうの、ぞっぽうです。あたらしいもんだいが、みつかり、あたらしいたいおうが、もとめられています。';
  assert.equal(applyReadingDict(rd, narr), 'どいつぎんこうの、ぞくほうです。あらたなもんだいが、みつかり、あたらしいたいおうが、もとめられています。');
  assert.equal(applyReadingDictToText('新たな続報'), 'あらたなぞくほう');
});

test('ナレーションに語が無ければ読み上げ文は変えない', () => {
  setUserReadings([]);
  assert.equal(applyReadingDict('あたらしいせいさい', '新しい制裁'), 'あたらしいせいさい');
});

test('読み上げ文の直しから語と読みを推定する', () => {
  assert.deepEqual(learnFromReadingEdit('どいつぎんこうの、ぞっぽうです。', 'どいつぎんこうの、ぞくほうです。', 'ドイツ銀行の続報です。'), { word: '続報', reading: 'ぞくほう', wrong: ['ぞっぽう'], user: true });
  assert.deepEqual(learnFromReadingEdit('あたらしいせいさいを、はっぴょう。', 'あらたなせいさいを、はっぴょう。', '新たな制裁を発表。'), { word: '新たな', reading: 'あらたな', wrong: ['あたらしい'], user: true });
});

test('制作者が覚えさせた読みはプロンプトと補正に入る', () => {
  setUserReadings([]);
  upsertReading({ word: '市場', reading: 'しじょう', wrong: ['いちば'], user: true });
  assert.match(readingPromptLine(), /市場＝しじょう/);
  assert.equal(applyReadingDict('かぶしきいちばが', '株式市場が'), 'かぶしきしじょうが');
  assert.ok(getReadingDict().some((e) => e.word === '続報'));
  setUserReadings([]);
});

test('「空＝そら」を覚えていても「空白域」の「くう」は書き換えない（熟語の一部・長い語を優先）', () => {
  setUserReadings([{ word: '空白域', reading: 'くうはくいき', wrong: ['そらはくいき'] }, { word: '空', reading: 'そら', wrong: ['くう'] }]);
  assert.equal(applyReadingDict('ちずのくうはくいきが、ひろがります。', '地図の空白域が広がります。'), 'ちずのくうはくいきが、ひろがります。');
  assert.equal(applyReadingDict('ちずのそらはくいきが、ひろがります。', '地図の空白域が広がります。'), 'ちずのくうはくいきが、ひろがります。');
  // 単独の「空」は従来どおり直す
  assert.equal(applyReadingDict('くうをみあげる。', '空を見上げる。'), 'そらをみあげる。');
  // 同じ文に両方あっても、空白域の読みは守る
  assert.equal(applyReadingDict('くうのしたの、くうはくいき。', '空の下の、空白域。'), 'そらのしたの、くうはくいき。');
  // 熟語だけ（辞書に空白域が無くても）「空」は当てはめない
  setUserReadings([{ word: '空', reading: 'そら', wrong: ['くう'] }]);
  assert.equal(applyReadingDict('くうはくいき', '空白域'), 'くうはくいき');
  assert.equal(applyReadingDictToText('空白域と空売り、青い空'), '空白域と空売り、青いそら');
  setUserReadings([]);
});

test('KDDI：DD→どろーだうんの統一で「けーどろーだうんあい」にしない／直した読みは前後ごと覚えて最後に当てる', async () => {
  const { applyTermReadings } = await import('./scriptModel.ts');
  const { readingEditContext } = await import('./readingDict.ts');
  // 用語の統一：英字・ひらがなとも、ほかの英字とつながっていればそのまま
  assert.equal(applyTermReadings('KDDIの決算とDDは'), 'KDDIの決算とどろーだうんは');
  assert.equal(applyTermReadings('けーでぃーでぃーあいの、でぃーでぃーは'), 'けーでぃーでぃーあいの、どろーだうんは');
  assert.equal(applyTermReadings('MDDとATH'), 'まっくすどろーだうんとかこさいたかね');
  // 組み込み：KDDI＝けーでぃーでぃーあい
  setUserReadings([]);
  assert.equal(applyReadingDict('けーどろーだうんあいの、けっさん', 'KDDIの決算'), 'けーでぃーでぃーあいの、けっさん');
  assert.equal(applyReadingDictToText('KDDIとDD'), 'けーでぃーでぃーあいとDD');
  // 前後の文字ごとの直し
  const c = readingEditContext('けーどろーだうんあいの、けっさん', 'けーでぃーでぃーあいの、けっさん')!;
  assert.deepEqual(c, { from: 'けーどろーだうんあい', to: 'けーでぃーでぃーあい' });
  setUserReadings([{ word: 'ABCD', reading: 'えーびーしーでぃー', wrong: [], ctx: [{ from: 'えーびーどろーだうん', to: 'えーびーしーでぃー' }] }]);
  assert.equal(applyReadingDict('えーびーどろーだうんの、どろーだうんは', 'ABCDのDDは'), 'えーびーしーでぃーの、どろーだうんは');
  assert.equal(applyReadingDict('えーびーどろーだうん', 'ほかの文'), 'えーびーどろーだうん'); // 語がナレーションに無ければ当てない
  setUserReadings([]);
});

test("正しい読みの一部になっている間違った読みで「ー」が増えない（何度当てはめても同じ）", async () => {
  const m = await import("./readingDict.ts");
  m.setUserReadings([{ word: "GPT", reading: "じーぴーてぃー", wrong: ["じいぴーてぃー", "じーぴーてぃ"], auto: true }, { word: "IT", reading: "あいてぃー", wrong: ["あいてぃーーーー"] }]);
  const n = "対話型AIのチャットGPTを手がける米国のオープンAIなど";
  let r = "たいわがたえーあいのちゃっとじーぴーてぃーをてがける";
  for (let i = 0; i < 5; i++) r = m.applyReadingDict(r, n);
  assert.equal(r, "たいわがたえーあいのちゃっとじーぴーてぃーをてがける");
  // 以前に増えてしまった「ー」は1つに戻す
  assert.equal(m.applyReadingDict("ちゃっとじーぴーてぃーーーーーをてがける", n), "ちゃっとじーぴーてぃーをてがける");
  // 間違った読みは直す
  assert.equal(m.applyReadingDict("ちゃっとじいぴーてぃーを", n), "ちゃっとじーぴーてぃーを");
  // 正しい読みの一部になる間違った読みは辞書に入れない
  assert.deepEqual(m.getUserReadings().find((e) => e.word === "GPT")!.wrong, ["じいぴーてぃー"]);
  m.setUserReadings([]);
});
