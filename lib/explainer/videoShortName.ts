// 書き出しフォルダ名（full_〜／short_〜）に付ける、動画名称の略称。
// アップロード前の動画が複数あっても混ざらないよう、長尺とショートで同じ略称を付ける。
// importは外部依存なしのため、`node --test` から直接実行できる。

/**
 * 動画タイトルの最初のまとまり（【ラベル】を除き、空白・句読点・記号で区切った最初の部分）を、最大 max 文字の略称にする。
 * 例：「米エネルギー認可迅速化法が成立 推進派と慎重派の主張と論点を整理」→「米エネルギー認可迅速化法が成立」
 */
export function videoShortName(title: string, max = 20): string {
  const t = String(title || '').normalize('NFKC').replace(/【[^】]*】|\[[^\]]*\]/g, ' ').replace(/[#＃]\S+/g, ' ').trim();
  const first = t.split(/[\s、。，．,!?！？｜|:：;；/／・〜~「」『』（）()]+/).filter((x) => x.length >= 2)[0] || t;
  return Array.from(first).slice(0, max).join('').trim();
}

/** 書き出しフォルダの名前（長尺＝full_略称、ショート＝short_略称） */
export const exportFolderName = (isShort: boolean, title: string, fallback = '解説動画'): string => `${isShort ? 'short' : 'full'}_${videoShortName(title) || fallback}`;
