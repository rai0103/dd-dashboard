// 英字の略称（GAFAM・BAAJA・FOMC 等）の読み方：ナレーションから略称を拾い、読み方辞書に無いものだけを
// AI（Web検索）で調べて辞書に登録する（登録済みの略称は次回以降調べない）。
// 辞書には「アルファベットを1文字ずつ読んだ形」を間違った読みとして入れておき、AIが作った読み上げ文が
// 1文字ずつ読み（例：びーえーえーじぇーえー）になっていても、一般的な読み（例：ばーじゃ）に直す。
// importは外部依存なしのため、`node --test` から直接実行できる。

/** アルファベット1文字の読み（よく使われる書き方を先に。読み上げ文に出てきたら直す候補にする） */
const LETTER: Record<string, string[]> = {
  A: ['えー', 'えい'], B: ['びー', 'びい'], C: ['しー', 'しい'], D: ['でぃー', 'でー'], E: ['いー', 'いい'], F: ['えふ'],
  G: ['じー', 'じい'], H: ['えいち', 'えっち'], I: ['あい'], J: ['じぇー', 'じぇい'], K: ['けー', 'けい'], L: ['える'],
  M: ['えむ'], N: ['えぬ'], O: ['おー', 'おう'], P: ['ぴー', 'ぴい'], Q: ['きゅー', 'きゅう'], R: ['あーる'], S: ['えす'],
  T: ['てぃー', 'てぃ'], U: ['ゆー', 'ゆう'], V: ['ぶい', 'ゔぃー'], W: ['だぶりゅー', 'だぶりゅ'], X: ['えっくす'], Y: ['わい'], Z: ['ぜっと', 'ぜっど'],
  '&': ['あんど'],
};

/** 調べなくてよい、ありふれた英字（単位・ローマ数字など） */
const SKIP = new Set(['OK', 'NG', 'VS', 'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'KM', 'KG', 'CM', 'MM', 'TV']);

/** ナレーションなどの文から、英大文字2〜10文字の略称（S&P のような & を含むものも）を拾う（重複なし・出てきた順） */
export function findAcronyms(texts: string[]): string[] {
  const out: string[] = [];
  const re = /(?<![A-Za-z0-9＆&])([A-Z](?:[A-Z]|&(?=[A-Z])){1,9})(?![A-Za-z])/g;
  for (const t of texts) {
    const s = String(t || '').normalize('NFKC');
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const w = m[1];
      if (SKIP.has(w) || out.includes(w)) continue;
      out.push(w);
    }
  }
  return out;
}

/** 略称をアルファベット1文字ずつ読んだ形（よくある書き方の組み合わせ。最大 max 通り） */
export function spelledVariants(term: string, max = 24): string[] {
  const parts = [...String(term || '').toUpperCase()].map((c) => LETTER[c]);
  if (!parts.length || parts.some((p) => !p)) return [];
  let acc: string[] = [''];
  for (const p of parts) {
    const next: string[] = [];
    // 1つ目（よく使う書き方）を優先して組み合わせる
    for (const v of p) for (const a of acc) { if (next.length < max) next.push(a + v); }
    acc = next;
  }
  return Array.from(new Set(acc)).filter((w) => w.length <= 30);
}

/** カタカナをひらがなに、読みとして使えない文字を除く（読みはひらがなと「ー」だけ） */
export function toReadingKana(s: string): string {
  const h = String(s || '').normalize('NFKC').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[・\s]/g, '');
  return /^[ぁ-ゟー]+$/.test(h) ? h : '';
}

/** AIの答え（1行に1件「略称｜読み」）を読む */
export function parseAcronymReadings(text: string, terms: string[]): { term: string; reading: string }[] {
  const want = new Set(terms);
  const out: { term: string; reading: string }[] = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const l = raw.replace(/\*\*/g, '').replace(/^\s*(?:[-・*•]|\d{1,2}[.．)）])\s*/, '').trim();
    const parts = l.split(/\s*[|｜=＝:：]\s*/).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const term = parts[0].normalize('NFKC').replace(/[「」『』"]/g, '');
    const reading = toReadingKana(parts[1].replace(/[（(].*$/, ''));
    if (!want.has(term) || !reading || out.some((x) => x.term === term)) continue;
    out.push({ term, reading });
  }
  return out;
}

/** ローカルAIサーバー（tts-server）で、略称の一般的な読みを調べる（Gemini・Google検索）。失敗したら例外 */
export async function lookupAcronymReadings(baseUrl: string, terms: string[], context = '', signal?: AbortSignal): Promise<{ term: string; reading: string }[]> {
  const res = await fetch(`${baseUrl}/api/acronym-readings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ terms, context }), signal });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(j?.message || j?.error || `HTTP ${res.status}`);
  return parseAcronymReadings(String(j?.text || ''), terms);
}
