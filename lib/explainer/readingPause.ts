// 読み上げの息継ぎ：音声合成に渡す読み上げ文（ひらがな）に、読点「、」を足して区切りを増やす。
// 句読点の無いひらがなが長く続くと、音声合成の抑揚・間が不自然になるため（字幕・ナレーションの原文は変えない）。
// 区切る位置は、ナレーション（漢字の文）で「助詞など（ひらがな）のあとに、漢字・カタカナ・数字・英字が続く」ところ。
// ナレーションのひらがなの部分は読み上げ文にもそのまま出てくるので、前から順に読み上げ文の中の位置を探して対応させる。
// 対応はまず kanaFix.ts の alignReading（ナレーションと読み上げ文の文字の対応）で取る。数字・日付の読み（「12月」＝じゅうにがつ）の
// 途中の「に」「が」「は」を助詞と取り違えないため（以前は前から順に探していたので、「じゅうに、がつ」のように区切ることがあった）。
// importは外部依存なしのため、`node --test` から直接実行できる。
import { alignReading } from './kanaFix.ts';

const PUNCT = /[、。，．！？!?\s「」『』（）()・…]/;
const HIRA = /[ぁ-ゖー]/;

/** 区切ってよい助詞・語尾（このひらがなで終わるところの後ろで区切る） */
const OK_END = ['では', 'には', 'とは', 'のは', 'のが', 'のを', 'ので', 'から', 'まで', 'けど', 'ながら', 'ため', 'として', 'について', 'によって', 'にとって', 'ており', 'ていて', 'して', 'って', 'は', 'が', 'を', 'に', 'で', 'も', 'へ', 'て', 'ば', 'と', 'や'];
/** 区切らない語尾（後ろの語を修飾する・つながりが強いもの） */
const NG_END = ['という', 'との', 'への', 'での', 'からの', 'までの'];

function breakable(run: string): boolean {
  if (['のは', 'のが', 'のを', 'ので'].some((e) => run.endsWith(e))) return true;
  if (NG_END.some((e) => run.endsWith(e)) || run.endsWith('の')) return false;
  return OK_END.some((e) => run.endsWith(e));
}

/**
 * ナレーションから、区切ってよい位置（読み上げ文の中の文字位置＝その文字の直後で区切る）を探す。
 * ナレーションの「ひらがなの並び」を前から順に読み上げ文の中で探し、そのあとに漢字などが続く並びの終わりを候補にする。
 * 漢字などの読みは1文字あたり1文字以上になるので、その分だけ先から探す（読みの途中の同じ字に誤って合わせないため）。
 */
export function pauseCandidates(reading: string, narration: string): number[] {
  return pauseCandidatesDetailed(reading, narration).map((c) => c.pos);
}
type Cand = { pos: number; run: string; nextText: string };
function pauseCandidatesDetailed(reading: string, narration: string): Cand[] {
  const aligned = alignedCandidates(reading, narration);
  if (aligned) return aligned;
  return greedyCandidates(reading, narration);
}
/** 文字の対応（alignReading）から候補を出す。対応が取れなければ null */
function alignedCandidates(reading: string, narration: string): Cand[] | null {
  const n = String(narration || ''), r = String(reading || '');
  if (!n || !r) return null;
  const al = alignReading(n, r);
  if (!al) return null;
  const { toks, spans } = al;
  const rr = Array.from(r);
  const out: Cand[] = [];
  let i = 0;
  while (i < toks.length) {
    if (toks[i].kind !== 'hira') { i++; continue; }
    // ひらがなの並び（長音「ー」もふくめる）
    let k = i, run = '';
    while (k < toks.length && (toks[k].kind === 'hira' || (toks[k].kind === 'long' && k > i))) { run += toks[k].text; k++; }
    const next = toks[k];
    const end = spans[k - 1][1];
    // 並びの最後の文字が読み上げ文の同じ文字に対応していて、そのあとに漢字・カタカナ・数字などが続くとき
    const lastOk = end > 0 && rr[end - 1] === run[run.length - 1];
    if (next && (next.kind === 'other' || next.kind === 'kata') && lastOk && breakable(run)) {
      let nextText = '';
      for (let x = k; x < toks.length && nextText.length < 3; x++) nextText += toks[x].text;
      out.push({ pos: end, run, nextText: nextText.slice(0, 3) });
    }
    i = k;
  }
  return out;
}
/** 対応が取れないとき：ナレーションのひらがなの並びを、前から順に読み上げ文の中で探す（数字のすぐあとの候補は使わない） */
function greedyCandidates(reading: string, narration: string): Cand[] {
  const out: Cand[] = [];
  const n = String(narration || '');
  const r = String(reading || '');
  let ptr = 0, i = 0;
  while (i < n.length) {
    // ひらがな以外（漢字・カタカナ・数字・英字・記号）の並び
    let j = i, nonLen = 0;
    while (j < n.length && !HIRA.test(n[j])) { if (!PUNCT.test(n[j])) nonLen++; j++; }
    if (j >= n.length) break;
    // ひらがなの並び
    let k = j;
    while (k < n.length && HIRA.test(n[k])) k++;
    const run = n.slice(j, k);
    const at = r.indexOf(run, ptr + nonLen);
    if (at < 0) break; // 読み上げ文がナレーションと違う（言い換え・数字の読みなど）。ここから先は合わせない
    ptr = at + run.length;
    const next = n[k];
    // 並びのあとに漢字・カタカナ・数字・英字が続き（句読点・文末ではない）、区切ってよい語尾なら候補
    // 直前が数字（日付・金額など）のときは、読みの長さが読めず位置を取り違えやすいので使わない
    const prevDigit = /[0-9０-９]/.test(n.slice(i, j));
    if (next && !PUNCT.test(next) && breakable(run) && !prevDigit) out.push({ pos: ptr, run, nextText: n.slice(k, k + 3) });
    i = k;
  }
  return out;
}

/** 原則として必ず区切る接続の助詞（「は（わ）」「が」「を」「に」「と」「で」「も」「へ」「から」「ので」「けど」） */
const ALWAYS_END = ['は', 'が', 'を', 'に', 'と', 'で', 'も', 'へ', 'から', 'ので', 'けど'];
/** 区切ると不自然になる続き方（「と思う」「に対して」など、助詞と後ろの語のつながりが強いもの） */
const KEEP_AFTER: Record<string, RegExp> = {
  'と': /^(思|考|言|呼|述|話|感|見ら|され|な[るり])/,
  'に': /^(対|関|基|沿|伴|向け|応じ|よ|わた|際|当た)/,
  'を': /^(通じ|めぐ|巡|含|除)/,
};
function alwaysBreak(c: Cand): boolean {
  const end = ALWAYS_END.find((e) => c.run.endsWith(e));
  if (!end) return false;
  const keep = KEEP_AFTER[end];
  return !(keep && keep.test(c.nextText));
}

/**
 * 読み上げ文に「、」を足す：
 *  ・接続の助詞（は・が・を・に・と・で・も・へ・から 等）のあとに漢字などが続くところは、原則として区切る（短すぎるまとまりは除く）
 *  ・それ以外の候補は、句読点で区切られたまとまりが maxLen 文字を超えるときだけ区切る
 * まとまりの頭からの長さが target 文字以上になった最初の候補で区切る（区切ったあとの残りが minRest 文字未満なら区切らない）。
 */
export function addTtsPauses(reading: string, narration: string, opts: { maxLen?: number; target?: number; minRest?: number } = {}): string {
  const { maxLen = 16, target = 7, minRest = 5 } = opts;
  const r = String(reading || '');
  if (!r) return r;
  const detail = pauseCandidatesDetailed(r, narration);
  if (!detail.length) return r;
  const cands = new Set(detail.map((c) => c.pos));
  const always = new Set(detail.filter(alwaysBreak).map((c) => c.pos));
  const segEndFrom = (from: number) => { let e = from; while (e < r.length && !PUNCT.test(r[e])) e++; return e; };
  let out = '';
  let segStart = 0, segEnd = segEndFrom(0);
  for (let p = 0; p < r.length; p++) {
    const c = r[p];
    out += c;
    if (PUNCT.test(c)) { segStart = p + 1; segEnd = segEndFrom(p + 1); continue; }
    const pos = p + 1; // この文字の直後
    if (!cands.has(pos)) continue;
    // 接続の助詞のあと：まとまりの頭から2文字以上・残りが3文字以上あれば、長さに関係なく区切る
    if (always.has(pos) && pos - segStart >= 2 && segEnd - pos >= 3) { out += '、'; segStart = pos; continue; }
    if (segEnd - segStart <= maxLen) continue;
    if (pos - segStart >= target && segEnd - pos >= minRest) { out += '、'; segStart = pos; }
  }
  return out;
}
