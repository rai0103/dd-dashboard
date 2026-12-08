// 読み上げの息継ぎ：音声合成に渡す読み上げ文（ひらがな）に、読点「、」を足して区切りを増やす。
// 句読点の無いひらがなが長く続くと、音声合成の抑揚・間が不自然になるため（字幕・ナレーションの原文は変えない）。
// 区切る位置は、ナレーション（漢字の文）で「助詞など（ひらがな）のあとに、漢字・カタカナ・数字・英字が続く」ところ。
// ナレーションのひらがなの部分は読み上げ文にもそのまま出てくるので、前から順に読み上げ文の中の位置を探して対応させる。
// importは外部依存なしのため、`node --test` から直接実行できる。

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
  const out: number[] = [];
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
    if (next && !PUNCT.test(next) && breakable(run)) out.push(ptr);
    i = k;
  }
  return out;
}

/**
 * 読み上げ文の、句読点で区切られたまとまりが maxLen 文字を超えるとき、候補の位置に「、」を足す。
 * まとまりの頭からの長さが target 文字以上になった最初の候補で区切る（区切ったあとの残りが minRest 文字未満なら区切らない）。
 */
export function addTtsPauses(reading: string, narration: string, opts: { maxLen?: number; target?: number; minRest?: number } = {}): string {
  const { maxLen = 16, target = 7, minRest = 5 } = opts;
  const r = String(reading || '');
  if (!r) return r;
  const cands = new Set(pauseCandidates(r, narration));
  if (!cands.size) return r;
  const segEndFrom = (from: number) => { let e = from; while (e < r.length && !PUNCT.test(r[e])) e++; return e; };
  let out = '';
  let segStart = 0, segEnd = segEndFrom(0);
  for (let p = 0; p < r.length; p++) {
    const c = r[p];
    out += c;
    if (PUNCT.test(c)) { segStart = p + 1; segEnd = segEndFrom(p + 1); continue; }
    const pos = p + 1; // この文字の直後
    if (!cands.has(pos) || segEnd - segStart <= maxLen) continue;
    if (pos - segStart >= target && segEnd - pos >= minRest) { out += '、'; segStart = pos; }
  }
  return out;
}
