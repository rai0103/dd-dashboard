import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carryOverSceneAssets, recoverableBackgrounds } from './scriptModel.ts';

const base = (o: any = {}) => ({ id: 'x', title: 't', caption: 'c', narration: 'n', reading: 'r', visual: { kind: 'bullets', heading: 'h', items: [] }, chapter: 0, minSec: 4, ...o });

test('AIの書き直しで背景・画像・見せ方を引き継ぐ', () => {
  const cur = base({ id: 'sc-1', chapter: 2, imageId: null, bgImageId: 'img-bg', bgFit: { scale: 1.2, x: 0.1, y: 0 }, bgOpacity: 0.5, fixedKey: 'fixed:a' });
  const next = base({ id: 'new', chapter: 0, narration: '新しい', bgImageId: undefined });
  const out = carryOverSceneAssets(cur as any, next as any);
  assert.equal(out.id, 'sc-1'); assert.equal(out.chapter, 2); assert.equal(out.narration, '新しい');
  assert.equal(out.bgImageId, 'img-bg'); assert.deepEqual(out.bgFit, { scale: 1.2, x: 0.1, y: 0 }); assert.equal(out.bgOpacity, 0.5); assert.equal(out.fixedKey, 'fixed:a');
});

test('画像に差し替えた場面は画像の場面のまま（元の図解の種類も残す）', () => {
  const cur = base({ imageId: 'img-1', imageFit: { scale: 1, x: 0, y: 0 }, visual: { kind: 'image', heading: 'h', items: [], emphasis: '旧' }, preImage: { kind: 'bar', emphasis: 'e' } });
  const out = carryOverSceneAssets(cur as any, base({ visual: { kind: 'bar', heading: 'h2', items: [] } }) as any);
  assert.equal(out.visual.kind, 'image'); assert.equal(out.visual.emphasis, '旧'); assert.equal(out.imageId, 'img-1');
  assert.deepEqual(out.preImage, { kind: 'bar', emphasis: 'e' }); assert.deepEqual(out.imageFit, { scale: 1, x: 0, y: 0 });
});

test('背景の復元：加工した背景のファイル名から場面に戻す（一番新しいもの・背景がある場面はそのまま）', () => {
  const scenes = [{ id: 'sc-a1', bgImageId: null }, { id: 'sc-b2' }, { id: 'sc-c3', bgImageId: 'keep' }, { id: 'sc-d4' }];
  const images = [
    { id: 'i1', name: 'poly-bg-sc-a1-1795000000000.png' }, { id: 'i2', name: 'blur-bg-sc-a1-1795000009999.png' },
    { id: 'i3', name: 'poly-bg-sc-b2-1795000000001.png' }, { id: 'i4', name: 'poly-bg-sc-c3-1795000000002.png' }, { id: 'i5', name: 'photo.jpg' },
  ];
  assert.deepEqual(recoverableBackgrounds(scenes, images), [{ sceneId: 'sc-a1', imageId: 'i2' }, { sceneId: 'sc-b2', imageId: 'i3' }]);
});

test('背景の復元：AI生成の画像を加工した背景（ai-poly-bg-／ai-blur-bg-）も戻す', () => {
  const images = [{ id: 'j1', name: 'ai-blur-bg-sc-e5-1796000000000.png' }, { id: 'j2', name: 'ai-ref-sc-e5-1796000000001.png' }];
  assert.deepEqual(recoverableBackgrounds([{ id: 'sc-e5' }], images), [{ sceneId: 'sc-e5', imageId: 'j1' }]);
});
