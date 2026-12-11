// 日付（年・月・日）の読み：音声合成に渡す読み上げ文の日付を、自然な読みに直す。
// 例：12月8日 → じゅうにがつようか／4月1日 → しがつついたち／2024年 → にせんにじゅうよねん／9月20日 → くがつはつか
// ナレーション（漢字かな交じり）と読み上げ文の対応（kanaFix.ts の alignReading）を取り、日付だけのかたまりの読みを置き換える。
// importは外部依存なしのため、`node --test` から直接実行できる。
import { alignReading } from './kanaFix.ts';

const DIGIT = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];

/** 整数（0〜9999）のひらがなの読み（2026 → にせんにじゅうろく） */
export function numberKana(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 9999) return '';
  if (n === 0) return 'ぜろ';
  const th = Math.floor(n / 1000), hu = Math.floor((n % 1000) / 100), te = Math.floor((n % 100) / 10), on = n % 10;
  let s = '';
  if (th) s += th === 1 ? 'せん' : th === 3 ? 'さんぜん' : th === 8 ? 'はっせん' : DIGIT[th] + 'せん';
  if (hu) s += hu === 1 ? 'ひゃく' : hu === 3 ? 'さんびゃく' : hu === 6 ? 'ろっぴゃく' : hu === 8 ? 'はっぴゃく' : DIGIT[hu] + 'ひゃく';
  if (te) s += (te === 1 ? '' : DIGIT[te]) + 'じゅう';
  if (on) s += DIGIT[on];
  return s;
}

/** 〇年（4で終わる年は「よねん」、7・9は「ななねん」「きゅうねん」） */
export function yearKana(y: number): string {
  const base = numberKana(y);
  if (!base) return '';
  return (y % 10 === 4 ? base.replace(/よん$/, 'よ') : base) + 'ねん';
}

const MONTH = ['', 'いち', 'に', 'さん', 'し', 'ご', 'ろく', 'しち', 'はち', 'く', 'じゅう', 'じゅういち', 'じゅうに'];
/** 〇月（4月＝しがつ、7月＝しちがつ、9月＝くがつ） */
export function monthKana(m: number): string { return m >= 1 && m <= 12 ? MONTH[m] + 'がつ' : ''; }

const DAY_SPECIAL: Record<number, string> = { 1: 'ついたち', 2: 'ふつか', 3: 'みっか', 4: 'よっか', 5: 'いつか', 6: 'むいか', 7: 'なのか', 8: 'ようか', 9: 'ここのか', 10: 'とおか', 14: 'じゅうよっか', 20: 'はつか', 24: 'にじゅうよっか' };
/** 〇日（1日＝ついたち、8日＝ようか、20日＝はつか、17日＝じゅうしちにち、19日＝じゅうくにち 等） */
export function dayKana(d: number): string {
  if (!(d >= 1 && d <= 31)) return '';
  if (DAY_SPECIAL[d]) return DAY_SPECIAL[d];
  const on = d % 10;
  const head = numberKana(d - on);
  return head + (on === 7 ? 'しち' : on === 9 ? 'く' : on === 4 ? 'よん' : DIGIT[on]) + 'にち';
}

const toHalf = (s: string) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
const DATE_RE = /^(?:(\d{1,4})年)?(?:(\d{1,2})月)?(?:(\d{1,2})日)?$/;

/** 日付だけの文字のかたまり（「2026年12月8日」「12月8日」「8日」「2026年」）の読み。日付でなければ null */
export function dateKana(text: string): string | null {
  const m = DATE_RE.exec(toHalf(text));
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  const y = m[1] ? yearKana(Number(m[1])) : '';
  const mo = m[2] ? monthKana(Number(m[2])) : '';
  const d = m[3] ? dayKana(Number(m[3])) : '';
  if ((m[1] && !y) || (m[2] && !mo) || (m[3] && !d)) return null;
  return y + mo + d;
}

/** ひらがなの数の読みを数に戻す（にせんにじゅうろく → 2026、いっせん → 1000）。読めなければ null */
export function kanaNumber(s: string): number | null {
  if (!s) return null;
  const DIG: [RegExp, number][] = [[/^(いち|いっ)/, 1], [/^に/, 2], [/^さん/, 3], [/^(よん|よ|し)/, 4], [/^ご/, 5], [/^(ろく|ろっ)/, 6], [/^(なな|しち)/, 7], [/^(はち|はっ)/, 8], [/^(きゅう|く)/, 9]];
  const UNIT: [RegExp, number][] = [[/^(せん|ぜん)/, 1000], [/^(ひゃく|びゃく|ぴゃく)/, 100], [/^(じゅう|じゅっ|じっ)/, 10]];
  let rest = s, total = 0, pending: number | null = null;
  while (rest) {
    const u = UNIT.find(([re]) => re.test(rest));
    if (u) { total += (pending ?? 1) * u[1]; pending = null; rest = rest.replace(u[0], ''); continue; }
    const d = DIG.find(([re]) => re.test(rest));
    if (d && pending == null) { pending = d[1]; rest = rest.replace(d[0], ''); continue; }
    return null;
  }
  return total + (pending ?? 0) || null;
}
const DAY_BY_KANA: Record<string, number> = Object.fromEntries(Object.entries(DAY_SPECIAL).map(([d, k]) => [k, Number(d)]));
/** 日付の読み（「にせんにじゅうろくねんじゅうにがつはちにち」等）を年・月・日の数に戻す。読めなければ null */
export function parseDateKana(cur: string): { y?: number; m?: number; d?: number } | null {
  const mt = /^(?:(.+?)ねん)?(?:(.+?)がつ)?(.*)$/.exec(cur);
  if (!mt) return null;
  const out: { y?: number; m?: number; d?: number } = {};
  if (mt[1]) { const y = kanaNumber(mt[1]); if (y == null) return null; out.y = y; }
  if (mt[2]) { const m = kanaNumber(mt[2]); if (m == null) return null; out.m = m; }
  if (mt[3]) {
    const dk = mt[3];
    if (DAY_BY_KANA[dk]) out.d = DAY_BY_KANA[dk];
    else { const m2 = /^(.+)にち$/.exec(dk); const d = m2 ? kanaNumber(m2[1]) : null; if (d == null) return null; out.d = d; }
  }
  return out;
}

/**
 * 今の読みを直してよいか：今の読みを年・月・日の数に戻し、ナレーションの日付と同じ数のときだけ直す（読み方だけを直す。例：はちにち→ようか）。
 * 数が違う・読めないとき（対応の取り違え。例：年のあとに「、」があって月日だけに当たった、「10〜11月」の範囲など）は直さない。
 * 以前は年・月・日の読みの形だけを見ていたため、年が2回になったり、範囲の「から」が消えたりした。
 */
function sameDate(cur: string, text: string): boolean {
  const m = DATE_RE.exec(toHalf(text))!;
  const p = parseDateKana(cur);
  if (!p) return false;
  const want = { y: m[1] ? Number(m[1]) : undefined, m: m[2] ? Number(m[2]) : undefined, d: m[3] ? Number(m[3]) : undefined };
  return p.y === want.y && p.m === want.m && p.d === want.d;
}
const PUNCT_R = /[、。，．,.！？!?「」『』（）()\s・…〜~ー-]/;

/** 読み上げ文の日付の読みを、自然な読みに直す（ナレーションの日付だけのかたまりに当たる部分を、同じ日付の読みのときだけ置き換える） */
export function fixDateReadings(reading: string, narration: string): string {
  if (!reading || !narration || !/\d|[０-９]/.test(narration) || !/[年月日]/.test(narration)) return reading;
  const al = alignReading(narration, reading);
  if (!al) return reading;
  const r = Array.from(reading);
  const reps: { a: number; b: number; s: string }[] = [];
  al.toks.forEach((t, i) => {
    if (t.kind !== 'other') return;
    const want = dateKana(t.text);
    if (!want) return;
    // 「1日」だけ（月が無い）は、日付（ついたち）か日数（いちにち：1日あたり 等）か分からないので直さない
    if (/^[1１]日$/.test(t.text)) return;
    // 範囲（2028〜29年・10〜11月）の一部は直さない
    const prev = al.toks[i - 1], next = al.toks[i + 1];
    if ((prev && /[〜~～\-－–—]/.test(prev.text)) || (next && /[〜~～\-－–—]/.test(next.text))) return;
    const [a, b] = al.spans[i];
    const cur = r.slice(a, b).join('');
    if (!cur || cur === want || !sameDate(cur, t.text)) return;
    // 前後の境目が、ナレーションの前後の文字と合っているか（ずれた対応で直さない）
    const okEdge = (tok: typeof prev, ch: string | undefined) => !tok || (tok.kind === 'hira' ? ch === tok.text : tok.kind === 'punct' ? (ch === undefined || PUNCT_R.test(ch)) : false);
    if (!okEdge(prev, r[a - 1]) || !okEdge(next, r[b])) return;
    reps.push({ a, b, s: want });
  });
  if (!reps.length) return reading;
  let out = '', p = 0;
  for (const x of reps) { out += r.slice(p, x.a).join('') + x.s; p = x.b; }
  return out + r.slice(p).join('');
}
