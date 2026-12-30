// [動画パック] note記事（「Note投資」チャットが作るスライド＋ナレーション）を、そのまま解説動画の台本にする。
// パックの形式（video.json v1。Projectの dd-dashboard/note-video-pack-prompt.md と同じ）：
//   { version:1, title, description, tags[], thumbnailText,
//     slides:[{ file:"slides/01.png", chapter, narration }], short:{ file:"short/01.png", narration }, dict:[{ word, reading }] }
//   short は1枚なら上の形、2〜3枚なら配列 [{ file:"short/01.png", narration }, { file:"short/02.png", narration }, …]（最大3枚。表示する順）
// スライドは1920×1080（ショートは1080×1920）のPNG。1枚＝1場面にして、画面いっぱいに出し、ナレーションを読み上げる（字幕付き）。
// パックは指定のフォルダ（Googleドライブ等）に置いたzip（video_pack_*.zip）か、展開したフォルダ（中にvideo.json）から読む。
// zipの展開は外部ライブラリを使わず、ブラウザ標準のDecompressionStream（deflate-raw）で行う。
import type { ChapterPlan, ExplainerProject, ExplainerScene, VisualSpec } from './types';

export interface PackSlide { file: string; chapter: string; narration: string }
export interface VideoPack {
  version: 1;
  title: string;
  description: string;
  tags: string[];
  thumbnailText: string;
  slides: PackSlide[];
  /** ショートのスライド（1〜3枚。無ければ空） */
  shorts: { file: string; narration: string }[];
  dict: { word: string; reading: string }[];
}

// ---------------- zip（必要な分だけの読み取り） ----------------
const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const DS = (globalThis as any).DecompressionStream;
  if (typeof DS !== 'function') throw new Error('このブラウザはzipの展開に対応していません（Chrome・Edgeの最新版で開いてください）');
  const stream = new Blob([data as any]).stream().pipeThrough(new DS('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** zipを読み、ファイル名（フォルダ区切りは/）→中身 にする。フォルダの項目は含めない */
export async function readZip(buf: ArrayBuffer | Uint8Array): Promise<Map<string, Uint8Array>> {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  // 末尾の「中央ディレクトリの終わり」を探す（コメントが付いていても見つかるよう、後ろから最大64KB+22バイト）
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) { if (u32(b, i) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('zipファイルとして読めません');
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const out = new Map<string, Uint8Array>();
  for (let k = 0; k < count; k++) {
    if (u32(b, p) !== 0x02014b50) throw new Error('zipの目次が壊れています');
    const flags = u16(b, p + 8), method = u16(b, p + 10);
    const csize = u32(b, p + 20);
    const nlen = u16(b, p + 28), xlen = u16(b, p + 30), clen = u16(b, p + 32);
    const local = u32(b, p + 42);
    const nameBytes = b.subarray(p + 46, p + 46 + nlen);
    // 名前は、UTF-8の印（flags bit11）が無くてもUTF-8として読む（Windowsの標準のzipでもASCIIのファイル名なら同じ）
    const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'utf-8').decode(nameBytes).replace(/\\/g, '/');
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    if (u32(b, local) !== 0x04034b50) throw new Error(`zipの中の ${name} が読めません`);
    const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
    const raw = b.subarray(start, start + csize);
    if (method === 0) out.set(name, raw.slice());
    else if (method === 8) out.set(name, await inflateRaw(raw));
    else throw new Error(`zipの圧縮方式（${method}）に対応していません：${name}`);
  }
  return out;
}

/** zipの中身を、video.json のあるフォルダからの相対パスにそろえる（zipの中に1段フォルダがあっても読めるように） */
export function rootAtVideoJson(files: Map<string, Uint8Array>): Map<string, Uint8Array> {
  const key = Array.from(files.keys()).filter((k) => /(^|\/)video\.json$/i.test(k)).sort((a, b) => a.length - b.length)[0];
  if (!key) throw new Error('パックの中に video.json がありません');
  const prefix = key.slice(0, key.length - 'video.json'.length);
  const out = new Map<string, Uint8Array>();
  files.forEach((v, k) => { if (k.startsWith(prefix) && !/(^|\/)__MACOSX\//.test(k)) out.set(k.slice(prefix.length), v); });
  return out;
}

// ---------------- video.json の確認 ----------------
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const normPath = (s: string) => s.replace(/\\/g, '/').replace(/^\.?\//, '');

export const MAX_SHORT_SLIDES = 3;

/** video.json を確認して整える。直せない誤りはエラー（理由を並べる） */
export function parseVideoPack(raw: any): VideoPack {
  const errs: string[] = [];
  if (!raw || typeof raw !== 'object') throw new Error('video.json の中身がありません');
  if (raw.version !== 1) errs.push(`version が 1 ではありません（${JSON.stringify(raw.version)}）`);
  const title = str(raw.title);
  if (!title) errs.push('title（動画の題名）がありません');
  const slides: PackSlide[] = [];
  if (!Array.isArray(raw.slides) || !raw.slides.length) errs.push('slides（スライドの並び）がありません');
  else raw.slides.forEach((s: any, i: number) => {
    const file = normPath(str(s?.file)), narration = str(s?.narration);
    if (!file) errs.push(`slides[${i + 1}] に file がありません`);
    if (!narration) errs.push(`slides[${i + 1}] に narration（読み上げ文）がありません`);
    slides.push({ file, chapter: str(s?.chapter), narration });
  });
  // ショート：1枚ならオブジェクト、2〜3枚なら配列（shorts と書いてあっても読む）
  const rawShort = raw.short ?? raw.shorts;
  const shortList: any[] = Array.isArray(rawShort) ? rawShort : rawShort && typeof rawShort === 'object' ? [rawShort] : [];
  if (shortList.length > MAX_SHORT_SLIDES) errs.push(`short のスライドは${MAX_SHORT_SLIDES}枚までです（${shortList.length}枚あります）`);
  const shorts: VideoPack['shorts'] = [];
  shortList.slice(0, MAX_SHORT_SLIDES).forEach((x: any, i: number) => {
    const file = normPath(str(x?.file)), narration = str(x?.narration);
    if (file && narration) shorts.push({ file, narration });
    else if (file || narration) errs.push(`short${shortList.length > 1 ? `[${i + 1}]` : ''} は file と narration の両方が必要です`);
  });
  if (errs.length) throw new Error(`video.json の形式が違います：\n・${errs.join('\n・')}`);
  const tags = (Array.isArray(raw.tags) ? raw.tags : []).map((t: unknown) => str(t).replace(/^#/, '')).filter(Boolean);
  const dict = (Array.isArray(raw.dict) ? raw.dict : []).map((d: any) => ({ word: str(d?.word), reading: str(d?.reading) })).filter((d: { word: string; reading: string }) => d.word && d.reading);
  return { version: 1, title, description: str(raw.description), tags, thumbnailText: str(raw.thumbnailText), slides, shorts, dict };
}

/** パックに書かれた画像が、そろっているか（無いファイル名を返す） */
export function missingFiles(pack: VideoPack, has: (path: string) => boolean): string[] {
  const need = [...pack.slides.map((s) => s.file), ...pack.shorts.map((s) => s.file)];
  return need.filter((f) => !has(f));
}

// ---------------- 読み方 ----------------
/** カタカナをひらがなにする（読み方辞書はひらがなだけを受け付けるため） */
export function toHiragana(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60)).replace(/[\s・]/g, '');
}
/** 読み方辞書に足す項目（ひらがなにできない読みと、語と読みが同じもの（ナスダック→なすだっく）は除く） */
export function dictEntries(pack: VideoPack): { word: string; reading: string; wrong: string[]; user: true }[] {
  return pack.dict
    .map((d) => ({ word: d.word, reading: toHiragana(d.reading), wrong: [] as string[], user: true as const }))
    .filter((d) => /^[ぁ-ゟー]+$/.test(d.reading) && toHiragana(d.word) !== d.reading);
}

// ---------------- 台本（解説動画のプロジェクト）にする ----------------
const slideVisual = (heading: string): VisualSpec => ({ kind: 'slide', heading, subheading: '', items: [], unit: '', source: '', emphasis: '', imagePrompt: '' });

/** 章の名前を、出てきた順に章の番号にする（連続する同じ名前は1つの章。空なら前の章に含める） */
export function chapterIndexes(slides: { chapter: string }[]): { titles: string[]; idx: number[] } {
  const titles: string[] = [];
  const idx: number[] = [];
  let prev: string | null = null;
  slides.forEach((s, i) => {
    const name = s.chapter || (i === 0 ? 'はじめに' : prev ?? '');
    if (name !== prev) { titles.push(name); prev = name; }
    idx.push(titles.length - 1);
  });
  return { titles, idx };
}

/**
 * パックと、保存した画像のid（スライドの順・ショート）から、解説動画のプロジェクトを作る。
 * 読み上げ文（reading）は空にして、ナレーションに読み方辞書を当てたものを読み上げる（パックの文は読み上げ前提で書かれているため）
 */
export function buildPackProject(pack: VideoPack, imageIds: { slides: string[]; shorts: string[]; thumb?: string | null }, now = Date.now()): ExplainerProject {
  const { titles, idx } = chapterIndexes(pack.slides);
  const sid = `${now.toString(36)}`;
  const longScenes: ExplainerScene[] = pack.slides.map((s, i) => ({
    id: `np-${sid}-${i + 1}`,
    title: `${String(i + 1).padStart(2, '0')} ${s.chapter || titles[idx[i]] || 'スライド'}`.trim(),
    caption: '',
    narration: s.narration,
    reading: '',
    visual: slideVisual(s.chapter),
    chapter: idx[i],
    minSec: 3,
    imageId: imageIds.slides[i] ?? null,
  }));
  if (imageIds.thumb) longScenes.unshift(thumbScene(imageIds.thumb, sid));
  const shortScenes: ExplainerScene[] = pack.shorts.map((x, i) => ({
    id: `np-${sid}-short${i + 1}`, title: pack.shorts.length > 1 ? `ショート${i + 1}` : 'ショート', caption: '', narration: x.narration, reading: '',
    visual: slideVisual(''), chapter: 0, minSec: 3, imageId: imageIds.shorts[i] ?? null,
  }));
  const chapters: ChapterPlan[] = titles.map((t, i) => ({ title: t, reading: '', role: i === 0 ? 'intro' : i === titles.length - 1 ? 'outro' : 'body', goal: '', keyPoints: '', sceneCount: idx.filter((x) => x === i).length }));
  return {
    version: 1,
    topic: pack.title,
    mode: 'sp500',
    audience: 'general',
    targetMinutes: Math.max(1, Math.round(pack.slides.reduce((a, s) => a + s.narration.length, 0) / 300)),
    videoTitle: pack.title,
    kicker: 'note解説',
    chapters,
    longScenes,
    shortScenes,
    youtube: {
      title: pack.title,
      description: pack.description,
      tags: pack.tags,
      thumbnailText: pack.thumbnailText,
      shortTitle: pack.title,
      shortDescription: pack.description.split('\n')[0] || pack.title,
    },
    sources: [],
    createdAt: now,
    // 動画パックから作った台本の印（概要欄に章の時刻を入れる・人物を出さない）
    avatar: false,
    notePack: true,
    ...(imageIds.thumb ? { thumbImageId: imageIds.thumb } : {}),
  } as ExplainerProject;
}

// ---------------- 最初のサムネの場面 ----------------
export const THUMB_SCENE_KEY = 'notepack:thumb';
/** 動画の最初に出すサムネの場面（ナレーションなしで3秒。字幕・帯は出さない） */
export function thumbScene(imageId: string, sid = Date.now().toString(36)): ExplainerScene {
  return { id: `np-${sid}-thumb`, title: '00 サムネ', caption: '', narration: '', reading: '', visual: slideVisual(''), chapter: 0, minSec: 3, imageId, fixedKey: THUMB_SCENE_KEY };
}
/** 動画パックの台本の、完成したサムネ（thumbImageId）と最初のサムネの場面をそろえる（差し替え・外したときに使う） */
export function withThumbImage<T extends ExplainerProject>(p: T, imageId: string | null): T {
  const rest = (p.longScenes || []).filter((s) => s.fixedKey !== THUMB_SCENE_KEY);
  const longScenes = p.notePack && imageId ? [thumbScene(imageId), ...rest] : rest;
  return { ...p, thumbImageId: imageId, longScenes };
}

// ---------------- 概要欄の章（チャプター） ----------------
export function formatStamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * 章の始まりの時刻の一覧（YouTubeのチャプターの書き方：最初は0:00、3つ以上、それぞれ10秒以上）。
 * starts：場面ごとの開始秒（無ければdursを足して求める）。条件を満たさなければ空
 */
export function chapterStamps(scenes: { chapter: number }[], titles: string[], durs: number[], starts?: number[]): string[] {
  const st = starts && starts.length === scenes.length ? starts : durs.reduce<number[]>((a, d, i) => { a.push(i ? a[i - 1] + (durs[i - 1] || 0) : 0); return a; }, []);
  const total = durs.reduce((a, d) => a + (d || 0), 0);
  const marks: { t: number; title: string }[] = [];
  scenes.forEach((sc, i) => {
    if (i > 0 && scenes[i - 1].chapter === sc.chapter) return;
    const title = titles[sc.chapter] || '';
    if (!title) return;
    marks.push({ t: i === 0 ? 0 : st[i], title });
  });
  if (marks.length) marks[0].t = 0;
  // 10秒に満たない章は、次の章とまとめる（前の章の題名を残す）
  const kept: { t: number; title: string }[] = [];
  marks.forEach((m, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].t : total;
    if (kept.length && end - m.t < 10) return;
    if (kept.length && m.t - kept[kept.length - 1].t < 10) return;
    kept.push(m);
  });
  if (kept.length < 3) return [];
  return kept.map((m) => `${formatStamp(m.t)} ${m.title}`);
}

/** 概要欄の本文のあとに、章の一覧を入れる（本文の1段落目のすぐ後ろ） */
export function withChapterStamps(description: string, stamps: string[]): string {
  if (!stamps.length) return description;
  const block = ['■ 目次', ...stamps].join('\n');
  const parts = description.split(/\n{2,}/);
  return [parts[0], block, ...parts.slice(1)].filter((x) => x !== '').join('\n\n');
}

// ---------------- フォルダから探す ----------------
export interface PackEntry { name: string; kind: 'zip' | 'dir'; modified: number; handle: any; /** 自動で選んだサムネの画像（フォルダの中のファイル） */ thumb?: FileItem | null }
export interface FileItem { name: string; modified: number; handle?: any }

const IMAGE_RE = /\.(jpe?g|png|webp)$/i;
/** パックの名前の中心部分（video_pack_cuba.zip → cuba） */
export const packBaseName = (name: string) => name.replace(/\.zip$/i, '').replace(/^video[_-]?pack[_-]?/i, '').toLowerCase();

/**
 * パックに合うサムネの画像を、同じフォルダの画像から選ぶ。
 * ①パックの名前で始まる画像（video_pack_cuba_thumb.jpg・cuba.png 等）
 * ②Geminiで作った画像（Gemini_Generated_Image_…）のうち、ひとつ前のパックより後・ひとつ後のパックより前に保存したもので、パックの保存時刻にいちばん近いもの
 */
export function pickThumbFor(pack: { name: string; modified: number }, packs: { name: string; modified: number }[], images: FileItem[]): FileItem | null {
  const imgs = images.filter((f) => IMAGE_RE.test(f.name));
  const base = packBaseName(pack.name);
  const named = imgs.filter((f) => { const n = f.name.toLowerCase(); return n.startsWith(pack.name.replace(/\.zip$/i, '').toLowerCase()) || (base.length >= 3 && n.startsWith(base)); });
  if (named.length) return named.sort((a, b) => b.modified - a.modified)[0];
  const others = packs.filter((p) => p.name !== pack.name);
  const prev = Math.max(-Infinity, ...others.filter((p) => p.modified <= pack.modified).map((p) => p.modified));
  const next = Math.min(Infinity, ...others.filter((p) => p.modified > pack.modified).map((p) => p.modified));
  const gem = imgs.filter((f) => /^gemini/i.test(f.name) && f.modified > prev && f.modified < next);
  if (!gem.length) return null;
  // 同じ近さなら、パックより後に保存したもの（記事を作ってからサムネを作る流れ）を選ぶ
  return gem.sort((a, b) => Math.abs(a.modified - pack.modified) - Math.abs(b.modified - pack.modified) || b.modified - a.modified)[0];
}

/**
 * パックの中に入っているサムネの名前。優先順：title_thumbnail.*（完成したタイトル画像）／thumbnail.*・thumb.*／
 * 名前に thumbnail を含むもの（下書き用の thumbnail_canvas などは除く）／Gemini_…
 */
export function thumbInPack(files: Map<string, Uint8Array>): string | null {
  const keys = Array.from(files.keys()).filter((k) => !k.includes('/') && IMAGE_RE.test(k)).sort();
  return keys.find((k) => /^title[_-]?thumb(nail)?\./i.test(k))
    ?? keys.find((k) => /^thumb(nail)?\./i.test(k))
    ?? keys.find((k) => /thumb/i.test(k) && !/canvas|template|draft|base/i.test(k))
    ?? keys.find((k) => /^gemini/i.test(k))
    ?? null;
}

/** フォルダの中のパック（video_pack_*.zip などのzip、またはvideo.jsonのあるフォルダ）を新しい順に並べ、それぞれに合うサムネの画像を選ぶ */
export async function scanPackFolder(dir: any): Promise<PackEntry[]> {
  const out: PackEntry[] = [];
  const images: FileItem[] = [];
  for await (const [name, h] of dir.entries()) {
    try {
      if (h.kind === 'file' && IMAGE_RE.test(name)) {
        images.push({ name, modified: (await h.getFile()).lastModified, handle: h });
      } else if (h.kind === 'file' && /\.zip$/i.test(name)) {
        const f = await h.getFile();
        out.push({ name, kind: 'zip', modified: f.lastModified, handle: h });
      } else if (h.kind === 'directory') {
        const vj = await h.getFileHandle('video.json').catch(() => null);
        if (vj) out.push({ name, kind: 'dir', modified: (await vj.getFile()).lastModified, handle: h });
      }
    } catch { /* 読めない項目は飛ばす */ }
  }
  out.forEach((e) => { e.thumb = pickThumbFor(e, out, images); });
  return out.sort((a, b) => b.modified - a.modified);
}

async function readDirFiles(dir: any, prefix = '', out = new Map<string, Uint8Array>(), depth = 0): Promise<Map<string, Uint8Array>> {
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'file') {
      if (!/\.(json|png|jpe?g|webp)$/i.test(name)) continue;
      out.set(prefix + name, new Uint8Array(await (await h.getFile()).arrayBuffer()));
    } else if (h.kind === 'directory' && depth < 2) await readDirFiles(h, `${prefix}${name}/`, out, depth + 1);
  }
  return out;
}

export interface LoadedPack { pack: VideoPack; files: Map<string, Uint8Array>; /** サムネの画像（パックの中、または同じフォルダ） */ thumb?: { name: string; bytes: Uint8Array } | null }

/** パック（zipの中身、またはフォルダの中身）を読み、video.json を確認する */
export async function loadPackFiles(files0: Map<string, Uint8Array>): Promise<LoadedPack> {
  const files = rootAtVideoJson(files0);
  const json = files.get('video.json');
  let raw: any;
  try { raw = JSON.parse(new TextDecoder('utf-8').decode(json).replace(/^\uFEFF/, '')); } catch { throw new Error('video.json がJSONとして読めません'); }
  const pack = parseVideoPack(raw);
  const lower = new Map(Array.from(files.keys()).map((k) => [k.toLowerCase(), k]));
  const resolve = (p: string) => (files.has(p) ? p : lower.get(p.toLowerCase()) ?? null);
  const miss = missingFiles(pack, (p) => !!resolve(p));
  if (miss.length) throw new Error(`パックの中に次の画像がありません：${miss.join('、')}`);
  // 大文字・小文字の違いを吸収した名前にそろえる
  pack.slides = pack.slides.map((s) => ({ ...s, file: resolve(s.file)! }));
  pack.shorts = pack.shorts.map((x) => ({ ...x, file: resolve(x.file)! }));
  const t = thumbInPack(files);
  return { pack, files, thumb: t ? { name: t, bytes: files.get(t)! } : null };
}

export async function loadPackEntry(e: PackEntry): Promise<LoadedPack> {
  const lp = e.kind === 'zip' ? await loadPackFiles(await readZip(await (await e.handle.getFile()).arrayBuffer())) : await loadPackFiles(await readDirFiles(e.handle));
  // パックの中にサムネが無ければ、同じフォルダで選んだ画像を使う
  if (!lp.thumb && e.thumb?.handle) {
    try { lp.thumb = { name: e.thumb.name, bytes: new Uint8Array(await (await e.thumb.handle.getFile()).arrayBuffer()) }; } catch { /* 読めなければサムネなし */ }
  }
  return lp;
}

/**
 * 完成したサムネの画像（Gemini等）を、YouTubeのサムネの大きさ（1280×720・JPEG）にする。
 * 縦横比が違えば中央を切り抜く（画面いっぱいに置く）。YouTubeの上限（2MB）に収まるよう画質を下げていく
 */
export async function finishedThumbBlob(img: HTMLImageElement, W = 1280, H = 720): Promise<Blob | null> {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!iw || !ih) return null;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  if (!x) return null;
  const s = Math.max(W / iw, H / ih);
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
  for (const q of [0.92, 0.85, 0.75, 0.6]) {
    const b: Blob | null = await new Promise((res) => c.toBlob(res, 'image/jpeg', q));
    if (b && b.size <= 1.9 * 1024 * 1024) return b;
  }
  return null;
}

export const mimeOf = (name: string) => (/\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.webp$/i.test(name) ? 'image/webp' : 'image/png');
