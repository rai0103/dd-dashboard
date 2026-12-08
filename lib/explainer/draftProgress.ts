// 自動ドラフト（「すぐ作成」・定期の作成）の進み具合。status.step（「テーマ：段階」）から、1本分のおおよその進み（0〜100%）を出す。
// 段階の名前は ExplainerStudio.jsx（自動ドラフトの report・setGenProgress）と aiScript.ts（台本の作成）に合わせてある。
// importは外部依存なしのため、`node --test` から直接実行できる。

/** 段階（先頭一致）と、その段階に入った時点の進み（%）。k/n の付く段階は、次の段階の手前までを k/n で割り振る */
const STAGES: { re: RegExp; at: number; to?: number }[] = [
  { re: /^アバター：|^画像の自動挿入：/, at: 1 },
  { re: /^参考情報をWebで集めて/, at: 2 },
  { re: /^参考URLを読み込んで/, at: 7 },
  { re: /^台本を作っています/, at: 10 },
  { re: /^目次を作成中/, at: 12 },
  { re: /^用語の説明を整理中/, at: 17 },
  { re: /^章ごとの場面を作成中/, at: 20, to: 46 },
  { re: /^用語の説明を確認中/, at: 46 },
  { re: /^宣伝用ショートを作/, at: 50 },
  { re: /^参考資料と同じ言い回しを言い換え中…（長尺/, at: 54, to: 56 },
  { re: /^参考資料と同じ言い回しを言い換え中…（ショート/, at: 56, to: 57 },
  { re: /^略称の読み方を確認中/, at: 57 },
  { re: /^必ず使用する画像/, at: 58 },
  { re: /^画像に映すものを整理中/, at: 59 },
  { re: /^スライドの画像を用意中/, at: 62, to: 70 },
  { re: /^背景の写真を探す言葉を整理中/, at: 70 },
  { re: /^スライドの背景を用意中/, at: 72, to: 92 },
  { re: /^記憶した直しを反映中/, at: 92 },
  { re: /^ナレーション音声を作成中/, at: 93, to: 96 },
  { re: /^応答が止まったため/, at: 10 },
  { re: /^ドラフトを保存して/, at: 97 },
];

/** 「テーマ：段階」の段階の部分 */
export function stepPhase(step: string | undefined | null): string {
  const s = String(step || '');
  const i = s.indexOf('：');
  // テーマ（最大30文字）の後ろの「：」で分ける。先頭が段階そのもの（アバター：…）のときは分けない
  if (i > 0 && !/^(アバター|画像の自動挿入)$/.test(s.slice(0, i))) return s.slice(i + 1);
  return s;
}

/** 段階から、1本分のおおよその進み（0〜100）。分からない段階は null */
export function draftProgress(step: string | undefined | null): number | null {
  const ph = stepPhase(step);
  if (!ph) return null;
  const st = STAGES.find((x) => x.re.test(ph));
  if (!st) return null;
  if (st.to == null) return st.at;
  const m = ph.match(/（[^）]*?(\d+)\s*\/\s*(\d+)/);
  if (!m) return st.at;
  const k = Number(m[1]), n = Number(m[2]);
  if (!(n > 0)) return st.at;
  return Math.round(st.at + (st.to - st.at) * Math.max(0, Math.min(1, k / n)));
}

/** 経過時間の表示（例：3分20秒・1時間5分） */
export function fmtElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}分${s % 60 ? `${s % 60}秒` : ''}`;
  return `${Math.floor(m / 60)}時間${m % 60}分`;
}
