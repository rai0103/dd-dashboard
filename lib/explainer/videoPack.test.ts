import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readZip, loadPackFiles, parseVideoPack, buildPackProject, chapterIndexes, chapterStamps, withChapterStamps, formatStamp, dictEntries, toHiragana } from './videoPack.ts';

// 小さなzipを組み立てる（stored／deflate）
function makeZip(files: Record<string, string>, deflate = true): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [], centrals: Uint8Array[] = [];
  let off = 0;
  for (const [name, body] of Object.entries(files)) {
    const nb = enc.encode(name), raw = enc.encode(body);
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const lh = new Uint8Array(30 + nb.length); const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(6, 0x800, true); lv.setUint16(8, deflate ? 8 : 0, true);
    lv.setUint32(18, data.length, true); lv.setUint32(22, raw.length, true); lv.setUint16(26, nb.length, true); lh.set(nb, 30);
    const ch = new Uint8Array(46 + nb.length); const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(8, 0x800, true); cv.setUint16(10, deflate ? 8 : 0, true);
    cv.setUint32(20, data.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, nb.length, true); cv.setUint32(42, off, true); ch.set(nb, 46);
    locals.push(lh, data); centrals.push(ch); off += lh.length + data.length;
  }
  const cdSize = centrals.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, centrals.length, true); ev.setUint16(10, centrals.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, off, true);
  const all = [...locals, ...centrals, end]; const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

const vj = {
  version: 1, title: 'テスト動画', description: '1段落目\n続き\n\n2段落目', tags: ['#S&P500', '米国株'], thumbnailText: 'サムネ',
  slides: [
    { file: 'slides/01.png', chapter: 'はじめに', narration: 'こんにちは。' },
    { file: 'slides/02.png', chapter: '結論', narration: '結論です。' },
    { file: 'slides/03.png', chapter: '結論', narration: '続きです。' },
    { file: 'slides/04.png', chapter: 'まとめ', narration: 'まとめです。' },
  ],
  short: { file: 'short/01.png', narration: 'ショートです。' },
  dict: [{ word: 'S&P500', reading: 'エスアンドピーごひゃく' }, { word: 'ナスダック', reading: 'ナスダック' }, { word: '終値', reading: 'おわりね' }],
};

test('zipを読み、1段フォルダの中のvideo.jsonでもそろえて読める（stored・deflate）', async () => {
  for (const deflate of [true, false]) {
    const files: Record<string, string> = { 'pack/video.json': JSON.stringify(vj), 'pack/short/01.png': 'x' };
    vj.slides.forEach((s, i) => { files[`pack/${i === 0 ? s.file.toUpperCase() : s.file}`] = 'img'; }); // 大文字・小文字の違いは吸収する
    const z = await readZip(makeZip(files, deflate));
    assert.equal(new TextDecoder().decode(z.get('pack/video.json')), JSON.stringify(vj));
    const { pack, files: f } = await loadPackFiles(z);
    assert.equal(pack.slides.length, 4);
    assert.ok(f.has(pack.slides[0].file));
    assert.equal(pack.tags[0], 'S&P500');
  }
});

test('画像が足りないときは名前を挙げてエラー', async () => {
  const z = await readZip(makeZip({ 'video.json': JSON.stringify(vj), 'slides/01.png': 'a' }));
  await assert.rejects(loadPackFiles(z), /slides\/02\.png/);
});

test('video.jsonの誤りを並べる', () => {
  assert.throws(() => parseVideoPack({ version: 2, slides: [{ file: '', narration: '' }] }), /version[\s\S]*title[\s\S]*file[\s\S]*narration/);
});

test('章：同じ名前の連続は1つの章、場面に章番号', () => {
  const { titles, idx } = chapterIndexes(vj.slides);
  assert.deepEqual(titles, ['はじめに', '結論', 'まとめ']);
  assert.deepEqual(idx, [0, 1, 1, 2]);
});

test('台本：スライド1枚＝1場面、ショート1場面、人物なし', () => {
  const pack = parseVideoPack(vj);
  const p = buildPackProject(pack, { slides: ['a', 'b', 'c', 'd'], shorts: ['s'] }, 1000);
  assert.equal(p.longScenes.length, 4);
  assert.equal(p.longScenes[1].visual.kind, 'slide');
  assert.equal(p.longScenes[1].imageId, 'b');
  assert.equal(p.longScenes[2].chapter, 1);
  assert.equal(p.shortScenes[0].imageId, 's');
  assert.equal(p.avatar, false);
  assert.equal(p.notePack, true);
  assert.equal(p.youtube.title, 'テスト動画');
  assert.deepEqual(p.chapters.map((c) => c.title), ['はじめに', '結論', 'まとめ']);
});

test('読み方：カタカナはひらがなに、語と同じ読みは除く', () => {
  assert.equal(toHiragana('エスアンドピーごひゃく'), 'えすあんどぴーごひゃく');
  const d = dictEntries(parseVideoPack(vj));
  assert.deepEqual(d.map((x) => [x.word, x.reading]), [['S&P500', 'えすあんどぴーごひゃく'], ['終値', 'おわりね']]);
});

test('概要欄の章：0:00から、10秒未満の章はまとめ、3つ未満なら出さない', () => {
  const scenes = [{ chapter: 0 }, { chapter: 1 }, { chapter: 1 }, { chapter: 2 }, { chapter: 3 }];
  const titles = ['はじめに', '結論', '過去の例', 'まとめ'];
  assert.deepEqual(chapterStamps(scenes, titles, [20, 30, 40, 65, 15]), ['0:00 はじめに', '0:20 結論', '1:30 過去の例', '2:35 まとめ']);
  assert.deepEqual(chapterStamps(scenes, titles, [20, 30, 40, 5, 15]), ['0:00 はじめに', '0:20 結論', '1:35 まとめ']);
  assert.deepEqual(chapterStamps([{ chapter: 0 }, { chapter: 1 }], titles, [20, 20]), []);
  assert.equal(formatStamp(3725), '1:02:05');
  assert.equal(withChapterStamps('1段落目\n続き\n\n2段落目', ['0:00 a', '0:20 b', '0:40 c']), '1段落目\n続き\n\n■ 目次\n0:00 a\n0:20 b\n0:40 c\n\n2段落目');
});

test('サムネ：パックの名前の画像を優先、無ければ前後のパックの間に保存したGeminiの画像（パックの時刻に近いもの）', async () => {
  const { pickThumbFor, thumbInPack } = await import('./videoPack.ts');
  const packs = [{ name: 'video_pack_cuba.zip', modified: 1000 }, { name: 'video_pack_iran.zip', modified: 5000 }];
  const imgs = [
    { name: 'Gemini_Generated_Image_a.jpeg', modified: 1500 },
    { name: 'Gemini_Generated_Image_b.jpeg', modified: 5600 },
    { name: 'Gemini_Generated_Image_old.jpeg', modified: 500 },
    { name: 'memo.png', modified: 1100 },
  ];
  assert.equal(pickThumbFor(packs[0], packs, imgs)?.name, 'Gemini_Generated_Image_a.jpeg');
  assert.equal(pickThumbFor(packs[1], packs, imgs)?.name, 'Gemini_Generated_Image_b.jpeg');
  assert.equal(pickThumbFor(packs[0], packs, [...imgs, { name: 'video_pack_cuba_thumb.jpg', modified: 1 }])?.name, 'video_pack_cuba_thumb.jpg');
  assert.equal(pickThumbFor(packs[0], packs, [...imgs, { name: 'cuba.png', modified: 1 }])?.name, 'cuba.png');
  // パックが1つだけなら、前後の制限なし（いちばん近い時刻のGemini画像）
  assert.equal(pickThumbFor(packs[0], [packs[0]], imgs)?.name, 'Gemini_Generated_Image_a.jpeg');
  assert.equal(pickThumbFor(packs[0], packs, [{ name: 'memo.png', modified: 1100 }]), null);
  const m = new Map([['video.json', new Uint8Array()], ['thumbnail.jpg', new Uint8Array([1])], ['slides/01.png', new Uint8Array()]]);
  assert.equal(thumbInPack(m), 'thumbnail.jpg');
  // 動画パック（all in one）：title_thumbnail を使い、下書きの thumbnail_canvas は使わない
  const m2 = new Map([['video.json', new Uint8Array()], ['thumbnail_canvas.png', new Uint8Array([1])], ['title_thumbnail.png', new Uint8Array([1])], ['slides/01.png', new Uint8Array()]]);
  assert.equal(thumbInPack(m2), 'title_thumbnail.png');
  assert.equal(thumbInPack(new Map([['thumbnail_canvas.png', new Uint8Array([1])]])), null);
});

test('ショート：1枚（オブジェクト）でも2〜3枚（配列）でも読め、4枚以上はエラー', () => {
  const one = parseVideoPack(vj);
  assert.equal(one.shorts.length, 1);
  const three = parseVideoPack({ ...vj, short: [1, 2, 3].map((n) => ({ file: `short/0${n}.png`, narration: `ショート${n}です。` })) });
  assert.deepEqual(three.shorts.map((x) => x.file), ['short/01.png', 'short/02.png', 'short/03.png']);
  const p = buildPackProject(three, { slides: ['a', 'b', 'c', 'd'], shorts: ['x', 'y', 'z'] }, 1);
  assert.deepEqual(p.shortScenes.map((s) => [s.title, s.imageId, s.visual.kind]), [['ショート1', 'x', 'slide'], ['ショート2', 'y', 'slide'], ['ショート3', 'z', 'slide']]);
  assert.equal(parseVideoPack({ ...vj, short: undefined, shorts: [{ file: 'short/01.png', narration: 'a' }, { file: 'short/02.png', narration: 'b' }] }).shorts.length, 2);
  assert.equal(parseVideoPack({ ...vj, short: undefined }).shorts.length, 0);
  assert.throws(() => parseVideoPack({ ...vj, short: [1, 2, 3, 4].map((n) => ({ file: `short/0${n}.png`, narration: 'x' })) }), /3枚まで/);
});

test('最初のサムネの場面：サムネがあれば長尺の先頭に入れ、差し替え・外すと場面もそろう', async () => {
  const { withThumbImage, THUMB_SCENE_KEY } = await import('./videoPack.ts');
  const pack = parseVideoPack(vj);
  const p = buildPackProject(pack, { slides: ['a', 'b', 'c', 'd'], shorts: ['s'], thumb: 't' }, 1);
  assert.equal(p.longScenes.length, 5);
  assert.deepEqual([p.longScenes[0].fixedKey, p.longScenes[0].imageId, p.longScenes[0].narration, p.longScenes[0].chapter], [THUMB_SCENE_KEY, 't', '', 0]);
  assert.equal(p.shortScenes.length, 1); // ショートには入れない
  const q = withThumbImage(p, 'u');
  assert.equal(q.longScenes.length, 5); assert.equal(q.longScenes[0].imageId, 'u'); assert.equal(q.thumbImageId, 'u');
  const r = withThumbImage(q, null);
  assert.equal(r.longScenes.length, 4); assert.equal(r.longScenes[0].imageId, 'a'); assert.equal(r.thumbImageId, null);
  assert.equal(buildPackProject(pack, { slides: ['a', 'b', 'c', 'd'], shorts: [] }, 1).longScenes.length, 4);
  // 章の目次：サムネの場面は「はじめに」に含まれる
  const stamps = chapterStamps(p.longScenes, p.chapters.map((c) => c.title), [3, 20, 30, 40, 20]);
  assert.deepEqual(stamps, ['0:00 はじめに', '0:23 結論', '1:33 まとめ']);
});
