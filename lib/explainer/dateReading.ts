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

/** 今の読みが、日付の読みとして置き換えてよいものか（対応の取り違えで別の語を壊さないための確認） */
function looksLikeDateReading(cur: string, text: string): boolean {
  const m = DATE_RE.exec(toHalf(text))!;
  if (!cur) return false;
  if (m[3]) return /(か|にち|たち)$/.test(cur);
  if (m[2]) return /がつ$/.test(cur);
  return /ねん$/.test(cur);
}

/** 読み上げ文の日付の読みを、自然な読みに直す（ナレーションの日付だけのかたまりに当たる部分を置き換える） */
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
    const [a, b] = al.spans[i];
    const cur = r.slice(a, b).join('');
    if (cur === want || !looksLikeDateReading(cur, t.text)) return;
    reps.push({ a, b, s: want });
  });
  if (!reps.length) return reading;
  let out = '', p = 0;
  for (const x of reps) { out += r.slice(p, x.a).join('') + x.s; p = x.b; }
  return out + r.slice(p).join('');
}
