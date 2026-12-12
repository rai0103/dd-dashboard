// 読み方辞書：AIや音声合成が読み違える語（続報→ぞっぽう、新たな→あたらしい 等）の正しい読みを覚えておき、
// ①台本生成時にAIへ「この語はこの読み方」と指示、②生成後の読み上げ文（ひらがな）を補正、
// ③読み上げ文が無い・古いときにナレーション（漢字の文）を音声合成へ渡す前に読みへ置き換える、の3か所で使う。
// 制作者が読み上げ文を手で直すと、直した部分から辞書の項目を作って覚える（learnFromReadingEdit）。
// 保存先はローカルTTSサーバー（~/.dd-dashboard/reading-dict.json。夜間の自動生成でも同じ辞書を使う）と、
// 予備としてブラウザのlocalStorage。

export interface ReadingEntry {
  /** ナレーション（漢字の文）での書き方。空のときは読み上げ文の置き換え（wrong→reading）だけを行う */
  word: string;
  /** 正しい読み（ひらがな） */
  reading: string;
  /** 読み上げ文に出てきたら直す、間違った読み（ひらがな） */
  wrong: string[];
  /** 制作者が覚えさせた項目か（組み込みの項目はfalse） */
  user?: boolean;
  /**
   * 直した部分を前後の文字ごと覚えた置き換え（例：けーどろーだうんあい → けーでぃーでぃーあい）。
   * ほかの補正（DD→どろーだうん 等）のあとに最後に当てはめるので、制作者が直したとおりの読みになる
   */
  ctx?: { from: string; to: string }[];
  /** 英字の略称の読みを、AI（Web検索）で調べて自動で登録した項目（GAFAM＝がーふぁむ 等） */
  auto?: boolean;
  /** 登録した時刻（一覧で新しい順に並べる。以前に登録した項目には無い） */
  at?: number;
}

/** 組み込みの項目（制作者が同じ語を登録したら、そちらを優先する） */
export const BUILTIN_READINGS: ReadingEntry[] = [
  { word: '続報', reading: 'ぞくほう', wrong: ['ぞっぽう', 'ぞくぽう'] },
  { word: '新たな', reading: 'あらたな', wrong: ['あたらしいな', 'あたらしな', 'あたらしい'] },
  { word: '新たに', reading: 'あらたに', wrong: ['あたらしいに', 'あたらしく'] },
  { word: 'KDDI', reading: 'けーでぃーでぃーあい', wrong: ['けーどろーだうんあい', 'けいどろーだうんあい'] },
];

const LS_KEY = 'explainer-reading-dict-v1';
/** 辞書の項目数の上限（略称の自動登録で増えるため。サーバー側の保存も同じ上限） */
export const MAX_ENTRIES = 1500;
let userEntries: ReadingEntry[] = [];
const listeners = new Set<(list: ReadingEntry[]) => void>();

const kanaOnly = (s: string) => /^[ぁ-ゟー]+$/.test(s);

function cleanEntry(e: any): ReadingEntry | null {
  const word = String(e?.word ?? '').trim().slice(0, 20);
  const reading = String(e?.reading ?? '').trim().slice(0, 30);
  const wrong = (Array.isArray(e?.wrong) ? e.wrong : []).map((w: any) => String(w ?? '').trim().slice(0, 30)).filter((w: string) => w && kanaOnly(w) && w !== reading && !reading.includes(w)).slice(0, 30);
  // 正しい読みの一部になっている「間違った読み」（GPT＝じーぴーてぃー に対する じーぴーてぃ 等）は使わない。
  // 置き換えるたびに正しい読みの中の同じ文字も置き換わり、「じーぴーてぃーーーー」のように「ー」が増えていくため
  if (!reading || !kanaOnly(reading)) return null;
  const ctx = (Array.isArray(e?.ctx) ? e.ctx : []).map((c: any) => ({ from: String(c?.from ?? '').trim().slice(0, 40), to: String(c?.to ?? '').trim().slice(0, 40) }))
    .filter((c: { from: string; to: string }) => c.from && c.to && c.from !== c.to && kanaOnly(c.from) && kanaOnly(c.to)).slice(0, 10);
  if (!word && !wrong.length && !ctx.length) return null;
  const at = Number(e?.at);
  return { word, reading, wrong: Array.from(new Set(wrong)), user: true, ...(ctx.length ? { ctx } : {}), ...(e?.auto ? { auto: true } : {}), ...(Number.isFinite(at) && at > 0 ? { at } : {}) };
}

const keyOf = (e: ReadingEntry) => (e.word ? `w:${e.word}` : `k:${e.wrong.join('|')}`);

/** 組み込み＋制作者の項目（同じ語は制作者の項目を優先。組み込みの間違い読みは引き継ぐ） */
export function getReadingDict(): ReadingEntry[] {
  const map = new Map<string, ReadingEntry>();
  for (const e of BUILTIN_READINGS) map.set(keyOf(e), { ...e, user: false });
  for (const e of userEntries) {
    const prev = map.get(keyOf(e));
    map.set(keyOf(e), prev && !prev.user ? { ...e, wrong: Array.from(new Set([...e.wrong, ...prev.wrong])).filter((w) => w !== e.reading) } : e);
  }
  return Array.from(map.values());
}

export function getUserReadings(): ReadingEntry[] { return userEntries.slice(); }

export function setUserReadings(list: any[]): void {
  const out: ReadingEntry[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(list) ? list : []) {
    const e = cleanEntry(raw);
    if (!e || seen.has(keyOf(e))) continue;
    seen.add(keyOf(e)); out.push(e);
  }
  // 上限を超えたら、自動で登録した略称の古いものから外す（制作者が覚えさせた項目は残す）
  while (out.length > MAX_ENTRIES) {
    let i = -1;
    for (let k = out.length - 1; k >= 0; k--) if (out[k].auto) { i = k; break; }
    out.splice(i >= 0 ? i : out.length - 1, 1);
  }
  userEntries = out;
  listeners.forEach((f) => f(getUserReadings()));
}

export function onReadingDictChange(f: (list: ReadingEntry[]) => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** 項目を足す（同じ語・同じ間違い読みがあれば置き換える） */
export function upsertReading(e: ReadingEntry): ReadingEntry[] {
  const c = cleanEntry({ ...e, at: Date.now() }); // 登録した時刻（一覧で新しい順に並べる）
  if (!c) return getUserReadings();
  const old = userEntries.find((x) => keyOf(x) === keyOf(c) || (c.word && x.word === c.word));
  if (old?.ctx?.length) {
    // 同じ語の以前の前後つきの直しは残す（同じ「直す前」は新しい直しで置き換える）
    const merged = [...(c.ctx ?? []), ...old.ctx.filter((o) => !(c.ctx ?? []).some((n) => n.from === o.from))].slice(0, 10);
    c.ctx = merged;
  }
  const rest = userEntries.filter((x) => keyOf(x) !== keyOf(c) && !(c.word && x.word === c.word));
  setUserReadings([c, ...rest]);
  return getUserReadings();
}

/** この画面で忘れさせた項目（保存のときに、ほかの画面が足した項目と混ぜても戻さない） */
const removedKeys = new Set<string>();
export function removeReading(e: ReadingEntry): ReadingEntry[] {
  removedKeys.add(keyOf(e));
  setUserReadings(userEntries.filter((x) => keyOf(x) !== keyOf(e)));
  return getUserReadings();
}

/** AIへの指示文（台本生成のシステムプロンプトに足す）。項目が無ければ空文字 */
export function readingPromptLine(): string {
  const all = getReadingDict().filter((e) => e.word);
  // 制作者が覚えさせた項目を先に、自動で登録した略称はそのあと（多くなりすぎないよう件数を区切る）
  const list = [...all.filter((e) => !e.auto).slice(0, 150), ...all.filter((e) => e.auto).slice(0, 150)];
  if (!list.length) return '';
  return `【読み方の指定】次の語は、読み上げ文（reading）で必ずこの読み方のひらがなで書くこと（他の読み方にしない）：${list.map((e) => `${e.word}＝${e.reading}`).join('、')}`;
}

const allIndexes = (s: string, sub: string): number[] => {
  const out: number[] = [];
  if (!sub) return out;
  for (let i = s.indexOf(sub); i >= 0; i = s.indexOf(sub, i + sub.length)) out.push(i);
  return out;
};

const KANJI = /[一-龯々〆ヶ]/;
/**
 * ナレーションの中の語の位置のうち、その語が単独で使われているもの（前後の漢字とつながって長い熟語の一部になっていないもの）。
 * 例：「空」＝そら を覚えていても、「空白域」「空売り」の中の「空」には当てはめない（熟語では読み方が変わるため）。
 * 漢字2文字以上の語（市場＝しじょう 等）は熟語の中でも読みが変わりにくいので、「株式市場」の中でも当てはめる。
 */
function standalonePositions(narr: string, word: string): number[] {
  // 英字の語（KDDI 等）は、ほかの英字とつながっていない位置だけ
  if (/^[A-Za-zＡ-Ｚａ-ｚ]/.test(word) || /[A-Za-zＡ-Ｚａ-ｚ]$/.test(word)) {
    const L = /[A-Za-zＡ-Ｚａ-ｚ]/;
    return allIndexes(narr, word).filter((at) => !(L.test(word[0]) && at > 0 && L.test(narr[at - 1])) && !(L.test(word[word.length - 1]) && L.test(narr[at + word.length] || '')));
  }
  const all = allIndexes(narr, word);
  if ([...word].filter((c) => KANJI.test(c)).length >= 2) return all;
  return all.filter((at) => {
    if (KANJI.test(word[0]) && at > 0 && KANJI.test(narr[at - 1])) return false;
    if (KANJI.test(word[word.length - 1]) && KANJI.test(narr[at + word.length] || '')) return false;
    return true;
  });
}

/**
 * 読み上げ文（ひらがな）の補正。ナレーションに語が出てくる回数だけ、文中の位置が近い「間違った読み」を正しい読みに直す
 * （「新たな」と「新しい」が同じ文にあっても、「新しい」の読み「あたらしい」まで直さないため）。
 * 語が空の項目は、間違った読みをすべて直す（制作者が覚えさせた、ほかの語と紛れない読み）。
 * 長い語から先に当てはめ、長い語の正しい読み（例：空白域＝くうはくいき）になっている部分は、短い語（例：空＝そら）では書き換えない。
 * 語が長い熟語の一部として使われている位置（「空白域」の中の「空」）も対象にしない。
 */
export function applyReadingDict(reading: string, narration: string): string {
  let r = String(reading || '');
  const narr = String(narration || '');
  if (!r) return r;
  const dict = getReadingDict().slice().sort((a, b) => (b.word.length - a.word.length));
  for (const e of dict) {
    const wrongs = e.wrong.filter((w) => w && !e.reading.includes(w)).sort((a, b) => b.length - a.length);
    if (!wrongs.length) continue;
    if (!e.word) {
      for (const w of wrongs) r = replaceOutside(r, w, e.reading);
      continue;
    }
    const pos = standalonePositions(narr, e.word);
    if (!pos.length) continue;
    // ナレーションにある、この語を含む長い語の正しい読みの部分は守る
    // 正しい読みがすでにある部分（この語の読み）も守る
    const guard: { at: number; len: number }[] = allIndexes(r, e.reading).map((at) => ({ at, len: e.reading.length }));
    for (const o of dict) {
      if (o === e || o.word.length <= e.word.length || !o.word.includes(e.word) || !narr.includes(o.word)) continue;
      for (const at of allIndexes(r, o.reading)) guard.push({ at, len: o.reading.length });
    }
    // 候補：間違った読みの出現位置（長いものを先に取り、重なる短いものは除く）
    const cands: { at: number; len: number }[] = [];
    for (const w of wrongs) {
      for (const at of allIndexes(r, w)) {
        if (guard.some((g) => at < g.at + g.len && g.at < at + w.length)) continue;
        if (cands.some((c) => at < c.at + c.len && c.at < at + w.length)) continue;
        cands.push({ at, len: w.length });
      }
    }
    if (!cands.length) continue;
    const used = new Set<number>();
    const picks: { at: number; len: number }[] = [];
    // すでに正しい読みになっている所も候補に入れ、ナレーションのその語にいちばん近いのが正しい読みなら、そこは直さない
    // （同じ直しを2回当てはめたときに、別の所（国連の「こく」など）まで直してしまわないように）
    const okOcc = allIndexes(r, e.reading);
    const usedOk = new Set<number>();
    for (const p of pos) {
      const rel = p / Math.max(1, narr.length);
      let best = -1, bestD = Infinity, bestOk = -1, bestOkD = Infinity;
      cands.forEach((c, i) => {
        if (used.has(i)) return;
        const d = Math.abs(c.at / Math.max(1, r.length) - rel);
        if (d < bestD) { bestD = d; best = i; }
      });
      okOcc.forEach((at, i) => {
        if (usedOk.has(i)) return;
        const d = Math.abs(at / Math.max(1, r.length) - rel);
        if (d < bestOkD) { bestOkD = d; bestOk = i; }
      });
      if (bestOk >= 0 && bestOkD <= bestD) { usedOk.add(bestOk); continue; }
      if (best >= 0 && bestD <= 0.35) { used.add(best); picks.push(cands[best]); }
    }
    picks.sort((a, b) => b.at - a.at).forEach((c) => { r = r.slice(0, c.at) + e.reading + r.slice(c.at + c.len); });
  }
  // 最後に、制作者が前後の文字ごと直した読みを、そのとおりに当てはめる（語がナレーションにある場合。語の無い項目は常に）
  for (const e of dict) {
    if (!e.ctx?.length || (e.word && !narr.includes(e.word))) continue;
    // 2文字以下の短い「直す前」（例：せん→いっせん）は、文中のほかの語（にせん・せんきょ 等）まで変えてしまうので当てはめない
    for (const c of e.ctx.slice().sort((a, b) => b.from.length - a.from.length)) { if (c.from.length >= 3) r = replaceOutside(r, c.from, c.to); }
  }
  return collapseLongVowels(r);
}

/** 長音「ー」が続く（「てぃーーーー」）のを1つにする（読み上げ文で「ー」が2つ以上続くことはない） */
export const collapseLongVowels = (s: string): string => String(s || '').replace(/ー{2,}/g, 'ー');

/** from を to に置き換える。ただし、すでに to になっている部分の中にある from は置き換えない（同じ置き換えを何度しても増えない） */
function replaceOutside(r: string, from: string, to: string): string {
  if (!from || !r.includes(from)) return r;
  const keep = to.includes(from) ? allIndexes(r, to).map((at) => [at, at + to.length]) : [];
  let out = '', p = 0;
  for (const at of allIndexes(r, from)) {
    if (at < p) continue;
    if (keep.some(([a, b]) => at >= a && at + from.length <= b)) continue;
    out += r.slice(p, at) + to; p = at + from.length;
  }
  return out + r.slice(p);
}

/**
 * 読み上げ文の直しを、前後の文字ごと取り出す（直す前と後の共通の前後を除いた差分を、前後にpad文字ずつ広げる。句読点の手前まで）。
 * 例：けーどろーだうんあいの → けーでぃーでぃーあいの から { from: けーどろーだうんあい, to: けーでぃーでぃーあい }
 * 大きく書き換えた場合や、ひらがな以外を含む場合は null。
 */
export function readingEditContext(before: string, after: string, pad = 2): { from: string; to: string } | null {
  const a = String(before || ''), b = String(after || '');
  if (!a || !b || a === b) return null;
  let L = 0;
  while (L < a.length && L < b.length && a[L] === b[L]) L++;
  let R = 0;
  while (R < a.length - L && R < b.length - L && a[a.length - 1 - R] === b[b.length - 1 - R]) R++;
  let s = L, ea = a.length - R, eb = b.length - R;
  if (ea - s > 16 || eb - s > 16) return null;
  for (let k = 0; k < pad && s > 0 && !isPunct(a[s - 1]); k++) s--;
  for (let k = 0; k < pad && ea < a.length && !isPunct(a[ea]); k++) { ea++; eb++; }
  const from = a.slice(s, ea), to = b.slice(s, eb);
  if (!from || !to || from === to || !kanaOnly(from) || !kanaOnly(to)) return null;
  return { from, to };
}

/** ナレーション（漢字の文）を音声合成へそのまま渡すときに、辞書の語を読み（ひらがな）に置き換える */
export function applyReadingDictToText(text: string): string {
  let s = String(text || '');
  const list = getReadingDict().filter((e) => e.word).sort((a, b) => b.word.length - a.word.length);
  for (const e of list) {
    // 長い熟語の一部（「空白域」の中の「空」など）は置き換えない（音声合成が熟語として読む）
    const pos = standalonePositions(s, e.word);
    for (const at of pos.reverse()) s = s.slice(0, at) + e.reading + s.slice(at + e.word.length);
  }
  return s;
}

const isPunct = (c: string | undefined) => !c || /[、。，．\s]/.test(c);

/**
 * 読み上げ文を手で直したとき、直した部分から辞書の項目を推定する。
 * 直す前と後の共通の前後を除いた差分を、前後1文字ずつ（句読点の手前まで）広げて「間違った読み→正しい読み」とし、
 * ナレーションの同じあたりにある漢字の語（送りがな込み）を語の候補にする。推定できなければnull。
 */
export function learnFromReadingEdit(before: string, after: string, narration: string): ReadingEntry | null {
  const a = String(before || ''), b = String(after || '');
  if (!a || !b || a === b) return null;
  let L = 0;
  while (L < a.length && L < b.length && a[L] === b[L]) L++;
  let R = 0;
  while (R < a.length - L && R < b.length - L && a[a.length - 1 - R] === b[b.length - 1 - R]) R++;
  let s = L, ea = a.length - R, eb = b.length - R;
  if (ea - s > 12 || eb - s > 12) return null; // 大きく書き換えた場合は読み方の直しとみなさない
  // 前に1文字広げ（句読点は含めない）、4文字に満たなければ後ろにも広げる
  if (s > 0 && !isPunct(a[s - 1])) s--;
  for (let k = 0; k < 2 && Math.max(ea - s, eb - s) < 4; k++) {
    if (ea < a.length && !isPunct(a[ea])) { ea++; eb++; } else if (s > 0 && !isPunct(a[s - 1])) s--;
  }
  const wrong = a.slice(s, ea), right = b.slice(s, eb);
  if (!kanaOnly(wrong) || !kanaOnly(right) || wrong === right) return null;
  // 語の候補：ナレーション中の「漢字の並び＋送りがな」。送りがなは正しい読みの末尾と一致する分だけ含める
  const narr = String(narration || '');
  const rel = s / Math.max(1, a.length);
  let best = '', bestD = Infinity;
  const re = /[一-龯々〆ヶ]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(narr))) {
    const tail = narr.slice(m.index + m[0].length).match(/^[ぁ-ゖ]{0,3}/)?.[0] || '';
    let oku = '';
    for (let n = tail.length; n > 0; n--) if (right.endsWith(tail.slice(0, n))) { oku = tail.slice(0, n); break; }
    const d = Math.abs(m.index / Math.max(1, narr.length) - rel);
    if (d < bestD) { bestD = d; best = m[0] + oku; }
  }
  const word = bestD <= 0.3 && best.length <= 8 ? best : '';
  return { word, reading: right, wrong: [wrong], user: true };
}

// ---- 保存・読み込み ----
type BaseUrlFn = () => string;
let loading: Promise<ReadingEntry[]> | null = null;

/** 辞書を読み込む（TTSサーバー→だめならlocalStorage）。何度呼んでも1回だけ読み込む */
export function loadReadingDict(baseUrl: BaseUrlFn): Promise<ReadingEntry[]> {
  if (loading) return loading;
  loading = (async () => {
    let list: any[] | null = null;
    try {
      const res = await fetch(`${baseUrl()}/api/reading-dict`);
      if (res.ok) { const j = await res.json(); if (Array.isArray(j)) list = j; }
    } catch { /* サーバーが古い・止まっている */ }
    if (!list) { try { const v = JSON.parse(localStorage.getItem(LS_KEY) || '[]'); if (Array.isArray(v)) list = v; } catch { /* ignore */ } }
    else { try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch { /* ignore */ } }
    setUserReadings(list || []);
    return getUserReadings();
  })();
  return loading;
}

/** 辞書を保存する（TTSサーバーとlocalStorageの両方） */
export async function saveReadingDict(baseUrl: BaseUrlFn): Promise<boolean> {
  // ほかの画面（夜間の自動生成など）が自動で登録した略称は、この画面の一覧に無くても消さずに残す
  try {
    const res = await fetch(`${baseUrl()}/api/reading-dict`, { cache: 'no-store' });
    const cur = res.ok ? await res.json() : null;
    if (Array.isArray(cur)) {
      const have = new Set(userEntries.map((x) => keyOf(x)));
      const add = cur.map(cleanEntry).filter((x): x is ReadingEntry => !!x && !!x.auto && !have.has(keyOf(x)) && !removedKeys.has(keyOf(x)));
      if (add.length) setUserReadings([...userEntries, ...add]);
    }
  } catch { /* 読めなければ、この画面の一覧のまま保存する */ }
  const list = getUserReadings().map(({ word, reading, wrong, ctx, auto, at }) => ({ word, reading, wrong, ...(ctx?.length ? { ctx } : {}), ...(auto ? { auto: true } : {}), ...(at ? { at } : {}) }));
  try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch { /* ignore */ }
  try {
    const res = await fetch(`${baseUrl()}/api/reading-dict`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(list) });
    return res.ok;
  } catch { return false; }
}
