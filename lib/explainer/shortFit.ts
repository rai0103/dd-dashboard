// ショート動画の長さを、YouTubeのショートとして扱われる長さに収める。
// YouTubeのショートは縦型で3分まで（それを超えると長尺の動画として扱われる）。以前に長尺として扱われたことがあるため、
// 余裕を持って「60秒未満」を目標にし、ナレーションの間を詰め、それでも長ければ声を速くする（今の速さの1.4倍まで）。
// それでも60秒を超えるときは、3分以内ならそのまま書き出す（YouTubeの規則ではショートとして扱われる）。
// どうしても3分に収まらないときは書き出さずに止める。importは外部依存なしのため、`node --test` から直接実行できる。

/** 目標：書き出したファイルが60秒未満（録画の前後の余白・約1秒を見込む） */
export const SHORT_SAFE_SEC = 58;
/** 上限：YouTubeのショートは3分まで（余白を見込む） */
export const SHORT_MAX_SEC = 178;
/** ショートで使う声の速さの上限（絶対値）と、今の速さから上げてよい倍率（聞き取れる速さに留める） */
export const SHORT_MAX_RATE = 1.9;
export const SHORT_MAX_SPEEDUP = 1.4;
const LEAD = 0.3, TAIL = 0.45;

/** ショートの場面ごとの長さ：ナレーションの前後の間を詰める（音声の無い場面は2〜4秒） */
export function shortDurations(narrSecs: (number | null)[], minSecs: number[]): { durs: number[]; total: number; speech: number } {
  const durs = narrSecs.map((d, i) => (d != null && d > 0 ? Math.max(1.6, LEAD + d + TAIL) : Math.max(2, Math.min(minSecs[i] || 3, 4))));
  return { durs, total: durs.reduce((a, b) => a + b, 0), speech: narrSecs.reduce<number>((a, d) => a + (d && d > 0 ? d : 0), 0) };
}

/** 目標の長さに収めるための声の速さ（今の速さで収まるなら null）。話す時間だけが速さに反比例して縮む */
export function shortRateFor(total: number, speech: number, rate: number, target = SHORT_SAFE_SEC): number | null {
  if (total <= target || speech <= 0) return null;
  const fixed = total - speech;
  const room = target - fixed;
  const cap = Math.min(SHORT_MAX_RATE, rate * SHORT_MAX_SPEEDUP);
  if (room <= 0) return Math.round(cap * 100) / 100;
  const r = rate * (speech / room) * 1.02;
  return Math.round(Math.min(cap, r) * 100) / 100;
}
