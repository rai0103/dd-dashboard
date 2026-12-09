import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeThumb, linesToText, textToLines, thumbRects, fitTextSize, fallbackThumb, THUMB_W, THUMB_H } from './thumbDesign.ts';

test('保存値・AIの答えをそろえる', () => {
  const d = normalizeThumb({ lines: [{ text: 'テカン株', color: 'yellow', size: 'L' }, { text: '', color: 'red' }, { text: 'x', color: 'purple', size: 'XXL', box: 1 }], layout: 'weird', imageMode: 'splitH', sources: ['img:a', 'scene:b', 'img:c', 'bad'], darken: 2, zoom: 0 });
  assert.equal(d.lines.length, 2);
  assert.deepEqual(d.lines[1], { text: 'x', color: 'white', size: 'L', box: true });
  assert.equal(d.layout, 'textLeft');
  assert.equal(d.imageMode, 'splitH');
  assert.deepEqual(d.sources, ['img:a', 'scene:b']);
  assert.equal(d.darken, 0.8);
  assert.equal(d.zoom, 1);
});

test('文字の行の編集（文字｜色｜大きさ｜帯）', () => {
  const lines = textToLines('テカン株が｜黄｜大\nほぼ倍増｜赤｜中｜帯\n\nAI創薬の期待');
  assert.deepEqual(lines, [
    { text: 'テカン株が', color: 'yellow', size: 'L' },
    { text: 'ほぼ倍増', color: 'red', size: 'M', box: true },
    { text: 'AI創薬の期待', color: 'white', size: 'L' },
  ]);
  assert.deepEqual(textToLines(linesToText(lines)), lines);
});

test('画面の割り付け：2分割は画像の枠を半分ずつにする', () => {
  const r = thumbRects('textLeft', 'splitH');
  assert.equal(r.slots.length, 2);
  assert.ok(r.slots[0].x + r.slots[0].w <= r.slots[1].x);
  assert.ok(Math.abs(r.slots[1].x + r.slots[1].w - THUMB_W) < 1);
  assert.equal(r.align, 'left');
  const b = thumbRects('textBottom', 'splitV');
  assert.ok(b.slots[1].y > b.slots[0].y);
  assert.ok(b.text.y + b.text.h <= THUMB_H);
  for (const L of ['textBottom', 'textTop', 'textLeft', 'textRight', 'overlay'] as const) {
    const t = thumbRects(L, 'single').text;
    assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.w <= THUMB_W && t.y + t.h <= THUMB_H, L);
  }
});

test('文字の大きさは幅と高さの両方に収める', () => {
  const measure = (s: string, px: number) => Array.from(s).length * px; // 全角1文字＝文字の大きさ
  const box = { x: 0, y: 0, w: 600, h: 400 };
  const base = fitTextSize([{ text: 'あいうえおかきく', color: 'white', size: 'L' }], box, measure);
  assert.ok(8.12 * base <= 600 && base >= 60, String(base));
  const tall = fitTextSize(Array.from({ length: 5 }, () => ({ text: 'あ', color: 'white' as const, size: 'L' as const })), box, measure);
  assert.ok(5 * tall * 1.16 <= 400, String(tall));
});

test('AIが使えないときのおすすめ', () => {
  const d = fallbackThumb({ thumbnailText: 'テカン株ほぼ倍増 AI創薬の期待と割高感', title: 't', kicker: '速報解説', sources: [{ key: 'scene:s1', kind: 'chart' }, { key: 'img:p1', kind: 'photo' }] });
  assert.equal(d.lines[0].color, 'yellow');
  assert.deepEqual(d.sources, ['img:p1']);
  assert.equal(d.layout, 'textLeft');
  assert.equal(d.badge, '速報解説');
  assert.equal(fallbackThumb({ title: 'タイトル', sources: [] }).layout, 'overlay');
});

test('文字の大きさの倍率：文字の枠を画像の側へ広げる・帯の色', async () => {
  const { textBox } = await import('./thumbDesign.ts');
  const top = thumbRects('textTop', 'splitH').text;
  const big = textBox(top, 'textTop', 1.6);
  assert.equal(big.y, top.y);
  assert.ok(big.h > top.h * 1.5 && big.y + big.h <= THUMB_H);
  const bottom = thumbRects('textBottom', 'single').text;
  const bb = textBox(bottom, 'textBottom', 1.5);
  assert.ok(Math.abs(bb.y + bb.h - (bottom.y + bottom.h)) < 1e-6 && bb.y < bottom.y);
  const left = thumbRects('textLeft', 'single').text;
  assert.ok(textBox(left, 'textLeft', 1.5).w > left.w);
  assert.deepEqual(textBox(top, 'textTop', 1), top);
  const d = normalizeThumb({ lines: [{ text: 'a', color: 'white', size: 'XL' }], badgeColor: 'teal', textScale: 3 });
  assert.equal(d.badgeColor, 'teal'); assert.equal(d.textScale, 1.8); assert.equal(d.lines[0].size, 'XL');
  assert.equal(normalizeThumb({ badgeColor: 'pink' }).badgeColor, 'red');
  assert.deepEqual(textToLines('合併｜赤｜特大'), [{ text: '合併', color: 'red', size: 'XL' }]);
});

test('ショートのサムネ：長尺の構成を縦型に直し、画像を入れる', async () => {
  const { shortThumbFrom } = await import('./thumbDesign.ts');
  const long = normalizeThumb({ lines: [{ text: 'テカン株', color: 'yellow', size: 'L' }], layout: 'textLeft', imageMode: 'splitH', sources: ['img:a', 'img:b'], badge: '速報解説', badgeColor: 'teal', bg: 'transparent' });
  const s = shortThumbFrom(long, { title: 't', sources: [] })!;
  assert.equal(s.layout, 'textTop'); assert.equal(s.imageMode, 'splitV');
  assert.deepEqual(s.sources, ['img:a', 'img:b']); assert.equal(s.badgeColor, 'teal'); assert.equal(s.bg, 'transparent');
  // 長尺の構成が無ければ、タイトルと動画の写真で作る
  const s2 = shortThumbFrom(null, { title: 'テカン株ほぼ倍増', kicker: '速報解説', sources: [{ key: 'scene:x', kind: 'chart' }, { key: 'img:p', kind: 'photo' }] })!;
  assert.deepEqual(s2.sources, ['img:p']); assert.equal(s2.layout, 'textTop'); assert.ok(s2.lines.length > 0);
  // 画像が1枚も無ければ作らない
  assert.equal(shortThumbFrom(null, { title: 't', sources: [] }), null);
});
