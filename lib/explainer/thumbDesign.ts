// 長尺動画のサムネ（YouTubeのサムネイル画像）の構成。動画の中には出さず、書き出し・「サムネ保存」の画像にだけ使う。
// 構成：文字（行ごとに色・大きさ・帯）＋画面構成のパターン（文字下・画像上／文字左・画像右 等）＋画像の分け方（1画面・左右2分割 等）
//       ＋画像（動画で使っているフリー素材・AI生成の画像、図表＝図解の場面）。
// 描画（drawThumbDesign）はCanvasだけを使い、画像の読み込みは呼び出し側が渡す（getSource）。

export type ThumbLayout = 'textBottom' | 'textTop' | 'textLeft' | 'textRight' | 'overlay';
export type ThumbImageMode = 'single' | 'splitH' | 'splitV';
export type ThumbColor = 'yellow' | 'white' | 'red' | 'teal' | 'orange' | 'blue';
export type ThumbSize = 'XL' | 'L' | 'M' | 'S';
/** 左上の帯の色 */
export type BadgeColor = 'red' | 'white' | 'black' | 'teal' | 'yellow' | 'orange' | 'blue';
export const BADGE_COLORS: { key: BadgeColor; label: string; bg: string; fg: string }[] = [
  { key: 'red', label: '赤', bg: '#E0262B', fg: '#ffffff' },
  { key: 'white', label: '白', bg: '#ffffff', fg: '#0b1222' },
  { key: 'black', label: '黒', bg: '#0b1222', fg: '#ffffff' },
  { key: 'teal', label: '緑', bg: '#16a085', fg: '#ffffff' },
  { key: 'yellow', label: '黄', bg: '#FFE14D', fg: '#0b1222' },
  { key: 'orange', label: '橙', bg: '#FF8A1F', fg: '#ffffff' },
  { key: 'blue', label: '青', bg: '#2F80ED', fg: '#ffffff' },
];
/** 文字の側の背景：transparent＝選んだ画像を背景にも広げて透かす／white＝白／black＝黒 */
export type ThumbBg = 'transparent' | 'white' | 'black';
export const BACKGROUNDS: { key: ThumbBg; label: string }[] = [
  { key: 'transparent', label: '透過（画像を背景に）' },
  { key: 'white', label: '白' },
  { key: 'black', label: '黒' },
];
export interface ThumbLine { text: string; color: ThumbColor; size: ThumbSize; box?: boolean }
/** 画像の指定：img:<画像のid>（写真・AI生成など）／scene:<場面のid>（図解・図表をそのまま描く） */
export type ThumbSourceKey = string;
export interface ThumbDesign {
  v: 1;
  lines: ThumbLine[];
  layout: ThumbLayout;
  imageMode: ThumbImageMode;
  sources: ThumbSourceKey[];
  /** 左上の帯の文字（空なら出さない）と帯の色 */
  badge: string;
  badgeColor: BadgeColor;
  /** 文字の大きさの倍率（0.8〜1.8）。大きくすると、文字の枠を画像の側まで広げる */
  textScale: number;
  /** 画像を暗くする強さ（0〜0.8）。文字を読みやすくする */
  darken: number;
  /** 画像の拡大（1〜2）。画像の真ん中を大きく見せる */
  zoom: number;
  /** 文字の側の背景（透過・白・黒） */
  bg: ThumbBg;
  /** AIのおすすめで作った構成か */
  ai?: boolean;
}

export const THUMB_W = 1280, THUMB_H = 720;

export const LAYOUTS: { key: ThumbLayout; label: string }[] = [
  { key: 'textBottom', label: '文字下・画像上' },
  { key: 'textTop', label: '文字上・画像下' },
  { key: 'textLeft', label: '文字左・画像右' },
  { key: 'textRight', label: '文字右・画像左' },
  { key: 'overlay', label: '画像全面・文字を重ねる' },
];
export const IMAGE_MODES: { key: ThumbImageMode; label: string; slots: number }[] = [
  { key: 'single', label: '1画面', slots: 1 },
  { key: 'splitH', label: '左右2分割', slots: 2 },
  { key: 'splitV', label: '上下2分割', slots: 2 },
];
export const COLORS: { key: ThumbColor; label: string; css: string }[] = [
  { key: 'yellow', label: '黄', css: '#FFE14D' },
  { key: 'white', label: '白', css: '#FFFFFF' },
  { key: 'red', label: '赤', css: '#FF3B3B' },
  { key: 'orange', label: '橙', css: '#FF9A2E' },
  { key: 'teal', label: '緑', css: '#45E0C4' },
  { key: 'blue', label: '青', css: '#5AB0FF' },
];
export const SIZES: { key: ThumbSize; label: string; scale: number }[] = [
  { key: 'XL', label: '特大', scale: 1.3 },
  { key: 'L', label: '大', scale: 1 },
  { key: 'M', label: '中', scale: 0.72 },
  { key: 'S', label: '小', scale: 0.5 },
];

const LAYOUT_KEYS = LAYOUTS.map((x) => x.key);
const MODE_KEYS = IMAGE_MODES.map((x) => x.key);
const COLOR_KEYS = COLORS.map((x) => x.key);
const SIZE_KEYS = SIZES.map((x) => x.key);
export const slotsOfMode = (m: ThumbImageMode): number => IMAGE_MODES.find((x) => x.key === m)?.slots ?? 1;
export const colorCss = (c: ThumbColor): string => COLORS.find((x) => x.key === c)?.css ?? '#FFFFFF';

/** 保存されている値・AIの答えを、使える形にそろえる */
export function normalizeThumb(raw: any): ThumbDesign {
  const lines: ThumbLine[] = (Array.isArray(raw?.lines) ? raw.lines : [])
    .map((l: any) => ({
      text: String(l?.text ?? '').replace(/\s+$/g, '').slice(0, 30),
      color: COLOR_KEYS.includes(l?.color) ? l.color : 'white',
      size: SIZE_KEYS.includes(l?.size) ? l.size : 'L',
      ...(l?.box ? { box: true } : {}),
    }))
    .filter((l: ThumbLine) => l.text.trim())
    .slice(0, 6);
  const layout: ThumbLayout = LAYOUT_KEYS.includes(raw?.layout) ? raw.layout : 'textLeft';
  const imageMode: ThumbImageMode = MODE_KEYS.includes(raw?.imageMode) ? raw.imageMode : 'single';
  const sources = (Array.isArray(raw?.sources) ? raw.sources : []).map(String).filter((s: string) => /^(img|scene):.+/.test(s)).slice(0, 2);
  const num = (v: any, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  return {
    v: 1, lines, layout, imageMode, sources,
    badge: String(raw?.badge ?? '').trim().slice(0, 12),
    badgeColor: BADGE_COLORS.some((b) => b.key === raw?.badgeColor) ? raw.badgeColor : 'red',
    textScale: num(raw?.textScale, 0.8, 1.8, 1),
    darken: num(raw?.darken, 0, 0.8, 0.25),
    zoom: num(raw?.zoom, 1, 2, 1),
    bg: (['transparent', 'white', 'black'] as const).includes(raw?.bg) ? raw.bg : 'black',
    ...(raw?.ai ? { ai: true } : {}),
  };
}

// ---- 文字の行の編集（1行1行：文字｜色｜大きさ｜帯） ----
const COLOR_WORD: Record<string, ThumbColor> = { 黄: 'yellow', 白: 'white', 赤: 'red', 橙: 'orange', 緑: 'teal', 青: 'blue' };
const SIZE_WORD: Record<string, ThumbSize> = { 特大: 'XL', 大: 'L', 中: 'M', 小: 'S' };
export function linesToText(lines: ThumbLine[]): string {
  return lines.map((l) => [l.text, COLORS.find((c) => c.key === l.color)?.label ?? '白', SIZES.find((s) => s.key === l.size)?.label ?? '大', ...(l.box ? ['帯'] : [])].join('｜')).join('\n');
}
export function textToLines(text: string): ThumbLine[] {
  return String(text || '').split(/\r?\n/).map((row) => {
    const parts = row.split(/[|｜]/).map((x) => x.trim());
    const t = parts[0] || '';
    let color: ThumbColor = 'white', size: ThumbSize = 'L', box = false;
    for (const p of parts.slice(1)) {
      if (COLOR_WORD[p]) color = COLOR_WORD[p];
      else if (SIZE_WORD[p]) size = SIZE_WORD[p];
      else if (p === '帯') box = true;
    }
    return { text: t, color, size, ...(box ? { box: true } : {}) };
  }).filter((l) => l.text).slice(0, 6);
}

// ---- 画面の割り付け ----
export interface Rect { x: number; y: number; w: number; h: number }
export interface ThumbRects { text: Rect; image: Rect; slots: Rect[]; align: 'left' | 'center'; fade: 'top' | 'bottom' | 'left' | 'right' | 'all' }
export function thumbRects(layout: ThumbLayout, mode: ThumbImageMode, W = THUMB_W, H = THUMB_H): ThumbRects {
  const pad = Math.round(W * 0.035);
  let image: Rect, text: Rect, align: 'left' | 'center' = 'center', fade: ThumbRects['fade'] = 'all';
  switch (layout) {
    case 'textBottom': image = { x: 0, y: 0, w: W, h: H * 0.64 }; text = { x: pad, y: H * 0.56, w: W - pad * 2, h: H * 0.44 - pad * 0.6 }; fade = 'bottom'; break;
    case 'textTop': image = { x: 0, y: H * 0.36, w: W, h: H * 0.64 }; text = { x: pad, y: pad * 0.6 + H * 0.06, w: W - pad * 2, h: H * 0.38 }; fade = 'top'; break;
    case 'textLeft': image = { x: W * 0.44, y: 0, w: W * 0.56, h: H }; text = { x: pad, y: H * 0.14, w: W * 0.56 - pad, h: H * 0.8 }; align = 'left'; fade = 'left'; break;
    case 'textRight': image = { x: 0, y: 0, w: W * 0.56, h: H }; text = { x: W * 0.44 + pad * 0.5, y: H * 0.14, w: W * 0.56 - pad * 1.5, h: H * 0.8 }; align = 'left'; fade = 'right'; break;
    default: image = { x: 0, y: 0, w: W, h: H }; text = { x: pad, y: H * 0.2, w: W - pad * 2, h: H * 0.72 }; fade = 'all';
  }
  const g = 0; // 2分割の画像はすき間・線なしで並べる
  const slots = mode === 'splitH'
    ? [{ x: image.x, y: image.y, w: image.w / 2 - g, h: image.h }, { x: image.x + image.w / 2 + g, y: image.y, w: image.w / 2 - g, h: image.h }]
    : mode === 'splitV'
      ? [{ x: image.x, y: image.y, w: image.w, h: image.h / 2 - g }, { x: image.x, y: image.y + image.h / 2 + g, w: image.w, h: image.h / 2 - g }]
      : [image];
  return { text, image, slots, align, fade };
}

// ---- 文字の大きさ合わせ ----
type Ctx = CanvasRenderingContext2D;
export type MeasureFn = (s: string, px: number) => number;
/** 枠に収まるいちばん大きな基準の文字の大きさ（大＝1倍・中・小は割合）。行の幅・行の高さの合計の両方を見る */
export function fitTextSize(lines: ThumbLine[], box: Rect, measure: MeasureFn, max = 150, min = 18): number {
  if (!lines.length) return max;
  const scale = (l: ThumbLine) => SIZES.find((s) => s.key === l.size)?.scale ?? 1;
  for (let base = max; base > min; base -= 2) {
    const lh = (l: ThumbLine) => base * scale(l) * (l.box ? 1.32 : 1.16);
    const total = lines.reduce((a, l) => a + lh(l), 0);
    if (total > box.h) continue;
    const okW = lines.every((l) => measure(l.text, base * scale(l)) + (l.box ? base * scale(l) * 0.5 : 0) + base * scale(l) * 0.12 <= box.w);
    if (okW) return base;
  }
  return min;
}

export const THUMB_FONT = '"Zen Kaku Gothic New", "Yu Gothic", "Meiryo", "Hiragino Sans", sans-serif';
const setFont = (c: Ctx, px: number) => { c.font = `900 ${px}px ${THUMB_FONT}`; };

function coverDraw(c: Ctx, img: CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }, r: Rect, zoom: number) {
  const iw = (img as any).naturalWidth || (img as any).videoWidth || (img as any).width || 1;
  const ih = (img as any).naturalHeight || (img as any).videoHeight || (img as any).height || 1;
  const s = Math.max(r.w / iw, r.h / ih) * zoom;
  const dw = iw * s, dh = ih * s;
  c.save();
  c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
  c.drawImage(img as CanvasImageSource, r.x + (r.w - dw) / 2, r.y + (r.h - dh) / 2, dw, dh);
  c.restore();
}

export interface ThumbDrawEnv {
  /** 画像の指定（img:… / scene:…）から、描ける画像（img・canvas）を返す。無ければ null */
  getSource: (key: ThumbSourceKey) => CanvasImageSource | null;
}

/** サムネを描く（c は THUMB_W×THUMB_H の座標で描けるように変換しておく） */
export function drawThumbDesign(c: Ctx, d: ThumbDesign, env: ThumbDrawEnv, W = THUMB_W, H = THUMB_H): void {
  const R = thumbRects(d.layout, d.imageMode, W, H);
  const n = slotsOfMode(d.imageMode);
  const srcOf = (i: number) => { const key = d.sources[i] ?? d.sources[0]; return key ? env.getSource(key) : null; };
  // 地：黒（紺〜黒のグラデーション）／白／透過（選んだ画像を画面全体に広げ、ぼかして敷く）
  if (d.bg === 'white') { c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); }
  else {
    const g0 = c.createLinearGradient(0, 0, W, H);
    g0.addColorStop(0, '#0b1530'); g0.addColorStop(1, '#04070f');
    c.fillStyle = g0; c.fillRect(0, 0, W, H);
  }
  if (d.bg === 'transparent') {
    const full = thumbRects('overlay', d.imageMode, W, H).slots; // 画面全体を同じ分け方で
    for (let i = 0; i < n; i++) {
      const img = srcOf(i);
      if (!img) continue;
      c.save();
      try { (c as any).filter = 'blur(10px)'; } catch (e) { /* ぼかせない環境ではそのまま */ }
      coverDraw(c, img as any, { x: full[i].x - 20, y: full[i].y - 20, w: full[i].w + 40, h: full[i].h + 40 }, d.zoom);
      c.restore();
    }
  }
  // 画像
  for (let i = 0; i < n; i++) {
    const img = srcOf(i);
    const r = R.slots[i];
    if (img) coverDraw(c, img as any, r, d.zoom);
    else {
      c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(r.x, r.y, r.w, r.h);
    }
  }
  // 画像を暗くする（全体）
  if (d.darken > 0) { c.fillStyle = `rgba(0,0,0,${d.darken})`; c.fillRect(R.image.x, R.image.y, R.image.w, R.image.h); }
  // 文字の側へ向けて暗くなるグラデーション（文字を読みやすく、画像との境目をなじませる）
  // 背景の色へなじませる（白は白へ、透過は画像が透けて見えるよう半分の濃さまで）
  const rgb = d.bg === 'white' ? '255,255,255' : '3,6,14';
  const amax = d.bg === 'transparent' ? 0.55 : 1;
  const fadeGrad = (x0: number, y0: number, x1: number, y1: number, a0: number, a1: number) => {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(${rgb},${a0 * amax})`); g.addColorStop(1, `rgba(${rgb},${a1 * amax})`);
    return g;
  };
  if (R.fade === 'bottom') { c.fillStyle = fadeGrad(0, H * 0.4, 0, H * 0.66, 0, 1); c.fillRect(0, H * 0.4, W, H * 0.6); }
  else if (R.fade === 'top') { c.fillStyle = fadeGrad(0, H * 0.6, 0, H * 0.34, 0, 1); c.fillRect(0, 0, W, H * 0.6); }
  else if (R.fade === 'left') { c.fillStyle = fadeGrad(W * 0.62, 0, W * 0.42, 0, 0, 1); c.fillRect(0, 0, W * 0.62, H); }
  else if (R.fade === 'right') { c.fillStyle = fadeGrad(W * 0.38, 0, W * 0.58, 0, 0, 1); c.fillRect(W * 0.38, 0, W * 0.62, H); }
  else { const g = c.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, W * 0.7); g.addColorStop(0, `rgba(${rgb},${0.35 * amax})`); g.addColorStop(1, `rgba(${rgb},${0.75 * amax})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }

  // 文字（倍率を上げると、文字の枠を画像の側まで広げて大きく描く）
  const measure: MeasureFn = (s, px) => { setFont(c, px); return c.measureText(s).width; };
  const TB = textBox(R.text, d.layout, d.textScale ?? 1, W, H);
  const unit = Math.min(W, H) / THUMB_H; // 縦型（ショート）でも同じ見た目になるよう、短い辺に合わせて大きさを変える
  const base = fitTextSize(d.lines, TB, measure, Math.round((d.layout === 'overlay' ? 170 : 150) * (d.textScale ?? 1) * unit));
  const scale = (l: ThumbLine) => SIZES.find((s) => s.key === l.size)?.scale ?? 1;
  const heights = d.lines.map((l) => base * scale(l) * (l.box ? 1.32 : 1.16));
  const total = heights.reduce((a, b) => a + b, 0);
  let y = TB.y + Math.max(0, (TB.h - total) / 2);
  d.lines.forEach((l, i) => {
    const px = Math.round(base * scale(l));
    setFont(c, px);
    const w = c.measureText(l.text).width;
    const lh = heights[i];
    const x = R.align === 'left' ? TB.x + (l.box ? px * 0.25 : 0) : TB.x + (TB.w - w) / 2;
    const baseY = y + lh / 2 + px * 0.36;
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    if (l.box) {
      // 帯：色の帯に白い文字（白の帯なら黒い文字）
      const bx = x - px * 0.25, bw = w + px * 0.5, bh = px * 1.22, by = y + (lh - bh) / 2;
      c.save(); c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 12; c.shadowOffsetY = 4;
      c.fillStyle = colorCss(l.color); c.fillRect(bx, by, bw, bh);
      c.restore();
      c.fillStyle = l.color === 'white' || l.color === 'yellow' ? '#0b1222' : '#ffffff';
      c.fillText(l.text, x, baseY);
    } else {
      c.save();
      c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = px * 0.12; c.shadowOffsetY = px * 0.04;
      c.lineWidth = Math.max(6, px * 0.2); c.strokeStyle = '#05080f'; c.strokeText(l.text, x, baseY);
      c.restore();
      c.fillStyle = colorCss(l.color); c.fillText(l.text, x, baseY);
    }
    y += lh;
  });

  // 左上の帯（ラベル）
  if (d.badge) {
    const px = Math.round(Math.min(W, H) * 0.052);
    setFont(c, px);
    const bw = c.measureText(d.badge).width + px * 1.1, bh = px * 1.5;
    const bx = d.layout === 'textRight' ? W - bw - W * 0.025 : W * 0.025, by = H * 0.035;
    const bc = BADGE_COLORS.find((b) => b.key === d.badgeColor) ?? BADGE_COLORS[0];
    c.save(); c.shadowColor = 'rgba(0,0,0,0.45)'; c.shadowBlur = 8; c.shadowOffsetY = 2;
    c.fillStyle = bc.bg; c.beginPath();
    const r = bh / 2;
    c.moveTo(bx + r, by); c.arcTo(bx + bw, by, bx + bw, by + bh, r); c.arcTo(bx + bw, by + bh, bx, by + bh, r); c.arcTo(bx, by + bh, bx, by, r); c.arcTo(bx, by, bx + bw, by, r); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = bc.fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(d.badge, bx + bw / 2, by + bh / 2 + px * 0.04);
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  }
}

/** 文字の枠：倍率に合わせて、画像の側（文字上なら下、文字左なら右 等）へ広げる */
export function textBox(t: Rect, layout: ThumbLayout, scale: number, W = THUMB_W, H = THUMB_H): Rect {
  if (scale <= 1) return t;
  const pad = Math.round(W * 0.035);
  switch (layout) {
    case 'textTop': return { ...t, h: Math.min(H - t.y - pad, t.h * scale) };
    case 'textBottom': { const h = Math.min(t.y + t.h - pad, t.h * scale); return { ...t, y: t.y + t.h - h, h }; }
    case 'textLeft': { const w = Math.min(W - t.x - pad, t.w * scale), h = Math.min(H - pad * 2, t.h * Math.sqrt(scale)); return { x: t.x, y: (H - h) / 2 + pad * 0.3, w, h }; }
    case 'textRight': { const w = Math.min(t.x + t.w - pad, t.w * scale), h = Math.min(H - pad * 2, t.h * Math.sqrt(scale)); return { x: t.x + t.w - w, y: (H - h) / 2 + pad * 0.3, w, h }; }
    default: { const h = Math.min(H - pad * 2, t.h * scale); return { ...t, y: Math.max(pad, t.y + (t.h - h) / 2), h }; }
  }
}

/**
 * ショート（縦型 1080×1920）のサムネの構成：長尺のサムネの構成（無ければタイトルから）をもとに、縦に合う形へ直す。
 * 文字左・文字右は文字上に、左右2分割は上下2分割にする。画像が選ばれていなければ、動画の写真（無ければ図表）を入れる
 */
export function shortThumbFrom(base: ThumbDesign | null, o: { title: string; kicker?: string; sources: { key: string; kind: 'photo' | 'ai' | 'chart' }[] }): ThumbDesign | null {
  const b = base ?? fallbackThumb({ thumbnailText: o.title, title: o.title, kicker: o.kicker, sources: o.sources });
  const photo = o.sources.find((s) => s.kind !== 'chart') ?? o.sources[0];
  const sources = b.sources.length ? b.sources : photo ? [photo.key] : [];
  if (!sources.length) return null; // 入れる画像が無い
  const layout: ThumbLayout = b.layout === 'textBottom' || b.layout === 'overlay' ? b.layout : 'textTop';
  const imageMode: ThumbImageMode = b.imageMode === 'single' || sources.length < 2 ? 'single' : 'splitV';
  return normalizeThumb({ ...b, layout, imageMode, sources });
}
export const SHORT_THUMB = { w: 1080, h: 1920 };

/** AIが使えないときのおすすめ：サムネの文字（またはタイトル）を2〜3行に分け、写真があれば文字左・画像右にする */
export function fallbackThumb(o: { thumbnailText?: string; title: string; kicker?: string; sources: { key: string; kind: 'photo' | 'ai' | 'chart' }[] }): ThumbDesign {
  const raw = String(o.thumbnailText || o.title || '').replace(/[【】]/g, ' ').trim();
  const parts = raw.split(/[\s　、,｜|！!？?]+/).filter(Boolean);
  const lines: ThumbLine[] = [];
  let cur = '';
  for (const p of parts) {
    if ((cur + p).length > 9 && cur) { lines.push({ text: cur, color: lines.length === 0 ? 'yellow' : 'white', size: lines.length === 0 ? 'L' : 'M' }); cur = p; }
    else cur += p;
  }
  if (cur) lines.push({ text: cur, color: lines.length === 0 ? 'yellow' : 'white', size: lines.length === 0 ? 'L' : 'M' });
  const photo = o.sources.find((s) => s.kind !== 'chart') ?? o.sources[0];
  return normalizeThumb({ lines: lines.slice(0, 4), layout: photo ? 'textLeft' : 'overlay', imageMode: 'single', sources: photo ? [photo.key] : [], badge: o.kicker || '', darken: 0.2, zoom: 1, bg: 'black' });
}
