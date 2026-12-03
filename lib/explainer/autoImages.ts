// スライドへの画像の自動挿入：どの場面に画像を入れるか、AI生成とフリー素材のどちらにするかを決める（純粋な関数）。
// 実際の検索・採点・生成は components/ExplainerStudio.jsx の autoFillImages が行う。
// テスト：lib/explainer/autoImages.test.ts
import type { ExplainerScene } from './types.ts';

/** 画像にしない場面：タイトル・章の扉・まとめ・締め・参考資料と、数値の図解（実データのグラフ）・固定のデータ場面 */
const NO_IMAGE = new Set(['title', 'chapter', 'summary', 'cta', 'sources', 'number', 'bar', 'line', 'donut', 'yearCompare', 'fan', 'zoomLine', 'butterfly', 'ddHistory', 'timeline']);
/** 画像に向く順（0が最優先）。image（AIが画像向きとして作った場面）→ イメージ図 → それ以外の文字の図解 */
function tierOf(kind: string): number {
  if (kind === 'image') return 0;
  if (kind === 'illustration') return 1;
  return 2;
}
export function canHaveImage(sc: Pick<ExplainerScene, 'visual' | 'fixedKey'>): boolean {
  return !sc.fixedKey && !NO_IMAGE.has(sc.visual.kind);
}

/**
 * 画像を入れる場面の番号（並び順）を選ぶ。share（0〜1）は「画像を入れられる場面」に占める画像の割合。
 * すでに画像が付いている場面も割合に数え、足りない分だけ選ぶ。image→イメージ図→その他の順に選び、
 * その他の図解からは動画全体に散らばるように等間隔で選ぶ（画像が続きすぎないように）。
 */
export function pickImageScenes(scenes: Pick<ExplainerScene, 'visual' | 'fixedKey' | 'imageId'>[], share: number): number[] {
  const eligible = scenes.map((s, i) => ({ s, i })).filter((x) => canHaveImage(x.s));
  const want = Math.round(eligible.length * Math.max(0, Math.min(1, share)));
  const have = eligible.filter((x) => x.s.imageId).length;
  let need = want - have;
  if (need <= 0) return [];
  const free = eligible.filter((x) => !x.s.imageId);
  const picked: number[] = [];
  for (const tier of [0, 1]) {
    for (const x of free.filter((y) => tierOf(y.s.visual.kind) === tier)) { if (need <= 0) break; picked.push(x.i); need--; }
  }
  const rest = free.filter((y) => tierOf(y.s.visual.kind) === 2);
  if (need > 0 && rest.length) {
    const k = Math.min(need, rest.length);
    const step = rest.length / k;
    for (let j = 0; j < k; j++) picked.push(rest[Math.min(rest.length - 1, Math.floor(step * j + step / 2))].i);
  }
  return Array.from(new Set(picked)).sort((a, b) => a - b);
}

/**
 * 選んだ場面を、フリー素材とAI生成に分ける。aiShare（0〜1）＝AI生成の割合。写真素材で見つかりやすい場面
 * （freeFitが高い場面）からフリー素材に割り当て、残りをAI生成にする。
 */
export function splitFreeAi(indices: number[], freeFit: (i: number) => number, aiShare: number): { free: number[]; ai: number[] } {
  const aiN = Math.round(indices.length * Math.max(0, Math.min(1, aiShare)));
  const freeN = indices.length - aiN;
  const byFit = indices.slice().sort((a, b) => freeFit(b) - freeFit(a) || a - b);
  const free = byFit.slice(0, freeN).sort((a, b) => a - b);
  const ai = byFit.slice(freeN).sort((a, b) => a - b);
  return { free, ai };
}

/**
 * 「必ず使用」の画像のうち、AIが場面を決められなかったものを、空いている場面へ動画全体に散らして割り当てる。
 * free：画像を入れられる空き場面の番号（並び順）。count：割り当てる枚数。戻り値は選んだ場面の番号（count個以下）。
 */
export function spreadPick(free: number[], count: number): number[] {
  const k = Math.min(count, free.length);
  if (k <= 0) return [];
  const step = free.length / k;
  const out: number[] = [];
  for (let j = 0; j < k; j++) out.push(free[Math.min(free.length - 1, Math.floor(step * j + step / 2))]);
  return out;
}

/** 背景を敷かない場面：章の扉（段落）・参考資料と、画像に差し替えた場面・実データの固定場面 */
const NO_BG = new Set(['chapter', 'sources']);
export function canHaveBackground(sc: Pick<ExplainerScene, 'visual' | 'fixedKey' | 'imageId'>): boolean {
  return !sc.fixedKey && !NO_BG.has(sc.visual.kind) && sc.visual.kind !== 'image' && !sc.imageId;
}

/**
 * 背景（フリー素材の写真）を敷く場面の番号を選ぶ。share（0〜1）は、章の扉・参考資料を除いた全スライドに占める「背景ありスライド」の割合。
 * すでに背景のある場面も数え、足りない分だけ、画像のない場面から動画全体に散らばるように選ぶ。
 */
export function pickBackgroundScenes(scenes: Pick<ExplainerScene, 'visual' | 'fixedKey' | 'imageId' | 'bgImageId'>[], share: number): number[] {
  const base = scenes.filter((s) => !NO_BG.has(s.visual.kind));
  const want = Math.round(base.length * Math.max(0, Math.min(1, share)));
  const have = scenes.filter((s) => s.bgImageId).length;
  const free = scenes.map((s, i) => ({ s, i })).filter((x) => canHaveBackground(x.s) && !x.s.bgImageId).map((x) => x.i);
  return spreadPick(free, want - have);
}

/** 背景の写真を探す語：人物がいれば人物、いなければ地名・建物名・組織などからランダムに1つ */
export function chooseBackgroundSubject<T extends { kind: string }>(names: T[], random: () => number = Math.random): T | null {
  if (!names.length) return null;
  const person = names.find((n) => n.kind === 'person');
  if (person) return person;
  return names[Math.min(names.length - 1, Math.floor(random() * names.length))];
}
