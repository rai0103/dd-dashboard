// AIによる台本生成：①目次（章立て・YouTube情報・出典）→②章ごとの場面（並列）→③宣伝用ショート。
// 長い出力を1回で作らせると途中で切れやすく時間もかかるため、章ごとに分けて生成する。
// 参考資料（PDF・URL本文・テキスト）は毎回同じ先頭部分として渡し、プロンプトキャッシュで再利用する。
import { callTool } from './aiClient';
import { ICON_NAMES, VISUAL_KINDS, FIXED_ONLY_KINDS } from './types';
import { DD_CATEGORY_GUIDE } from '../ddCategory';
import { readingPromptLine, learnFromReadingEdit, type ReadingEntry } from './readingDict';
import { findProperNouns } from './properNouns';
import type { ChapterPlan, ExplainerProject, ExplainerScene, GlossTerm, SourceNote, StockCatalog, YoutubeMeta } from './types';
import { assembleLong, carryOverSceneAssets, normalizeScene, sanitizeReading, fixBannedWording, stripRefMarks, stripRefMarksReading, applyGlossary, glossPrefix } from './scriptModel';
import { resolveYearCompareItems, resolveCatalogKey } from './stockCatalog';

/**
 * ラベル（動画の冒頭・タイトルの【】に出す短い言葉）の候補。分数（○分で解説）は使わない（実際の長さは読み上げで変わるため）。
 * ニュースは、直近（今日〜2日以内）の出来事・発表を扱うなら「速報解説」、それ以外は「話題を解説」。
 */
export const KICKER_OPTIONS: Record<string, string[]> = {
  news: ['話題を解説', '速報解説'],
  keyword: ['用語を解説'],
  stock: ['株価を解説'],
  sp500: ['S&P500を解説'],
};
export function defaultKicker(mode: string): string { return (KICKER_OPTIONS[mode] ?? ['話題を解説'])[0]; }
/** AIが選んだラベルを候補に合わせる（候補に無ければ、その種類の既定のラベル） */
export function normalizeKicker(mode: string, kicker: string): string {
  const opts = KICKER_OPTIONS[mode] ?? [];
  const k = String(kicker || '').trim();
  return opts.includes(k) ? k : defaultKicker(mode);
}

export interface GenerateInput {
  topic: string;
  mode: 'news' | 'stock' | 'sp500' | 'keyword' | 'weekly';
  audience: 'beginner' | 'general' | 'advanced' | 'expert';
  targetMinutes: number;
  extraInstruction: string;
  /** referenceBlocks() の結果 */
  refBlocks: any[];
  today: string;
  /** 読み上げの速さ（声の「速さ」。長さの見積もりに使う。既定1.0） */
  speechRate?: number;
  /** AIで画像を自動生成して挿入する場合の目安枚数（長尺動画全体で、visual.kind=imageにする場面のおおよその数）。0/未指定なら従来通りAIの判断に任せる */
  imageTarget?: number;
  /** スライドに画像を入れる割合（0〜1。AI生成とフリー素材の合計）。指定があれば各章の visual.kind=image の目安数をこの割合から決める */
  imageShare?: number;
  /** [Stage E-4] mode==='stock' のときの実データカタログ。bar/line/donut/numberの数値はこの中のキーのみ使わせ、AIの創作値を禁止する */
  stockCatalog?: StockCatalog;
  /** [Stage E-5] 今回の生成で使う「切り口」（マンネリ防止）。未指定ならheader()は何も加えない。generateProject/generateShortが内部で自動選択する */
  sceneAngle?: string;
  /** [Stage E-7] 「必ず動画に含める」とマークした参考情報の説明（lib/explainer/references.tsのrequiredRefNotes）。
   *  指定があればheader()で名指しし、AIがその内容を省略しないよう強制する */
  requiredRefNotes?: string[];
  /** [Stage E-15] S&P500モード：ダッシュボードが保有する実データの期間の説明（例：1957年3月〜2026年11月（約70年・日次終値））。
   *  指定があればheader()で明示し、「数十年」等の曖昧な表現を禁止する */
  dataPeriodNote?: string;
  /** [Stage E-15] 保有データの年数（四捨五入）。動画タイトルに残った「数十年」をこの年数に置き換えるのに使う */
  dataYears?: number;
  /** [Stage E-15] アプリが本編に自動で挿入する、実データの固定章の説明（章タイトルと内容）。指定があれば、AIは
   *  導入・まとめ（と、データ章と重複しない読み解きの章）だけを作る */
  fixedBodyNote?: string;
  /** [Stage E-15] 固定章として挿入される場面の数（章の扉を含む）。AIが作る場面数の予算から差し引く */
  reservedScenes?: number;
  /** [Stage E-17] 制作者が以前の台本でナレーションを直した例（直す前→直した後）。同じ書き方で作らせる */
  learnedEdits?: LearnedEdit[];
}
/** [Stage E-17] 制作者がナレーションを直した記録（直す前＝自動生成された文、直した後＝制作者の文） */
export interface LearnedEdit { before: string; after: string }

/** 日本語ナレーションの1分あたりの文字数の目安（話速1.0） */
export const CHARS_PER_MIN = 300;
/** 章の扉1枚あたりの秒数（scriptModel の minSecFor('chapter') と同じ） */
const CHAPTER_CARD_SEC = 3.2;

/**
 * 目標の長さ（分）と読み上げの速さから、場面数と1場面あたりの文字数を決める。
 * 1場面の長さ ≒ 0.3秒 ＋ 読み上げ ＋ 0.8秒。章の扉（約4枚）と余裕（5%）を差し引いて、目標を超えないようにする。
 */
export function planBudget(targetMinutes: number, speechRate = 1, bodyChapters = 4) {
  const cps = (CHARS_PER_MIN / 60) * Math.max(0.6, Math.min(2, speechRate));
  const content = targetMinutes * 60 * 0.95 - bodyChapters * CHAPTER_CARD_SEC;
  const sceneSec = 13;
  const sceneTotal = Math.max(6, Math.round(content / sceneSec));
  const perScene = Math.max(35, Math.min(110, Math.round((sceneSec - 1.1) * cps)));
  return { sceneTotal, perScene, minChars: Math.round(perScene * 0.75), maxChars: Math.round(perScene * 1.1), totalChars: sceneTotal * perScene };
}

/** 目次の場面数の合計が予算を超えないよう、各章の場面数を比例で縮める（各章2場面以上） */
export function fitSceneCounts(chapters: ChapterPlan[], sceneTotal: number): ChapterPlan[] {
  const sum = chapters.reduce((a, c) => a + c.sceneCount, 0);
  if (sum <= sceneTotal) return chapters;
  const out = chapters.map((c) => ({ ...c, sceneCount: Math.max(2, Math.floor((c.sceneCount * sceneTotal) / sum)) }));
  let over = out.reduce((a, c) => a + c.sceneCount, 0) - sceneTotal;
  for (let i = out.length - 1; over > 0 && i >= 0; i = i === 0 ? out.length - 1 : i - 1) {
    if (out.every((c) => c.sceneCount <= 2)) break;
    if (out[i].sceneCount > 2) { out[i].sceneCount -= 1; over -= 1; }
  }
  return out;
}

const AUDIENCE: Record<GenerateInput['audience'], string> = {
  beginner: '予備知識のない初心者（中学生にもわかる言葉。専門用語は必ず言い換えてから使う）',
  general: '一般の社会人（ニュースは見るが専門家ではない）',
  advanced: 'ある程度詳しい視聴者（基本用語の説明は短く、背景・影響の分析を厚めに）',
  // [Stage E-10] 視聴者種別の中で最も専門的なレベル。基本用語の説明は省き、専門用語・数値をそのまま使い、
  // 前提条件・根拠・限界（データの出典や解釈の分かれ目）まで踏み込んだ分析を主軸にする
  expert: '実務家・専門家レベルの視聴者（基本用語の説明は省略し、専門用語や数値をそのまま使う。前提条件・根拠・解釈の分かれ目まで踏み込んで分析する）',
};

// systemは全呼び出しで同一にする（キャッシュが効くように、呼び出しごとの違いはuser本文に書く）
const SYSTEM_RULES = [
  'あなたは日本語のYouTube解説動画の構成作家です。ニュースや用語を、図解を多用してわかりやすく解説する台本を作ります。',
  '',
  '【内容の正確さ】',
  '- 事実・数値・日付は、渡された参考資料に書かれていることを最優先にする。参考資料にない最新の出来事を推測で書かない。',
  '- 一般常識として確立した基礎知識（用語の定義・仕組み）は補ってよいが、断定しにくいことは「〜とされています」「〜という見方があります」と表現する。',
  '- 意見が分かれる話題は、特定の立場に偏らず、主な見方を並べて紹介する。',
  '- バージョン番号（8.4.27 等）・日付・型番は量ではないので、数値の図解（number・bar・line・donut）にしない（points・timeline 等で表す）。unit は短く（%・兆円・万人・倍 など4文字以内）。',
  `- 株価や指数が最高値からどれだけ下がったか（ドローダウン、DD）を言葉で表すときは、呼び名を次に統一する（他の言い方に変えない）：${DD_CATEGORY_GUIDE}。`,
  '- 「ダッシュボード」という語は一般には意味が伝わりにくいため使わない。「過去の実績」「過去のデータ」のように言い換える。',
  '- 数値を使う図解（number・bar・line・donut）は、参考資料にある数値だけを使い、visual.source に資料の発行元・名称（例：総務省 情報通信白書）を必ず書く。資料に数値がなければ数値の図解は使わない。',
  '- 参考資料には「参考1」「参考2」…の番号が付いているが、これは制作用の整理番号。ナレーション・読み上げ文・テロップ・図解の文字・visual.source・sources のどこにも「参考1」「添付2」「資料3」「（参考1）」のような番号を書かない。出典を示すときは発行元や媒体の名前（例：「総務省の発表によると」「日本経済新聞の報道では」）で言う。',
  '',
  '【著作権・肖像権への配慮】',
  '- 参考資料にYouTube動画の字幕がある場合は、発言の要点だけを参考にし、話し言葉をそのまま使わない。発言者の意見は「〇〇の動画では〜と解説されています」のように出典を示して紹介する。',
  '- 参考資料の文章をそのまま写さない。必ず自分の言葉で言い換えて要約する（引用が必要な場合も1文の一部・短く）。',
  '- 実在の人物の顔・似顔絵、企業や団体のロゴ・商標、既存のキャラクター・作品・写真を描写・再現しない。人物は役割（例：経営者、消費者）として汎用アイコン（person・group）で表す。',
  '- imagePrompt は、ユーザーが画像生成AIで自作する場合の英語のプロンプト案。実在の人物・有名人・政治家の名前、ブランド名・ロゴ、既存作品やキャラクター、画像内の文字を含めない。汎用的・抽象的な情景にし、末尾に "no text, no logos, no real people" を付ける。',
  '',
  '【飽きさせない構成】',
  '- 1場面は1つの要点だけ。ナレーションは1場面あたり40〜95文字（読み上げ約8〜18秒）。',
  '- 同じ種類の図解（visual.kind）を連続させない。数値の図解・流れ図・比較・年表・イメージ図などを織り交ぜる。',
  '- 冒頭で視聴者の疑問や驚きを引き出し、各章の終わりは次への興味をつなぐ一言で締める。',
  '- 話し言葉の「です・ます」調。1文は短く。',
  '- 用語（経済・投資・会計の用語〈非GAAP・IFRS・EPS・PER・ガイダンス 等〉、業界の専門用語・略語〈SSD・HBM 等〉、サービス名・企業名・制度名・組織名など、視聴者が知らない可能性のある言葉）は、動画の中で初めて出てくるナレーションで、短い説明を用語の直前に添える（例：「企業が独自に本来の稼ぎを開示する非GAAP」「国際的な共通の会計基準であるIFRS」「低軌道衛星を使ったインターネット通信サービスのスターリンク」）。2回目以降は説明を付けず、用語だけ（例：「IFRS」）にする。',
  '',
  '【読み上げ文（reading）】',
  '- narration と同じ内容を、ひらがなだけで書く（漢字・カタカナ・英数字は使わない。長音「ー」は可）。句読点は「、」「。」のみ。',
  '- 数字・単位・英字略語も読み方どおりにひらがなで書く（例：3.5% → さんてんごぱーせんと、GDP → じーでぃーぴー、2026年 → にせんにじゅうろくねん）。',
  '- 読点「、」は多めに入れる：主語・目的語・場所や時（〜は・〜が・〜を・〜で・〜に）や、〜て・〜ので・〜から などの区切りごとに入れ、「、」「。」のない部分が15文字を超えないようにする（音声合成で長く続くと抑揚が不自然になるため。narration には足さなくてよい）。',
  '- 日付は自然な読みにする：12月8日＝じゅうにがつようか、4月1日＝しがつついたち、9月20日＝くがつはつか、7月14日＝しちがつじゅうよっか、2024年＝にせんにじゅうよねん（「はちにち」「よんがつ」などと読まない）。',
  '- 読み間違えやすい語に注意する：「最高値」は「さいたかね」（「さいこうね」ではない）。「下落」は「げらく」（「からく」ではない）。',
  '- 投資の略語は英字読みにしない：「MDD」は「まっくすどろーだうん」、「DD」は「どろーだうん」、「ATH」は「かこさいたかね」（過去最高値）、「最高値」は「さいたかね」と読む。ただし「KDDI（けーでぃーでぃーあい）」のように、ほかの英字とつながった社名・略語の一部は英字読みのまま。',
  '',
  '【図解（visual）の使い方】items の各項目は {label, value, text, icon}。使わない欄は空文字にする。',
  '- title：heading=動画タイトル、subheading=サブタイトル、emphasis=短いキャッチ、items=装飾用アイコン0〜3個',
  '- keyword：heading=用語、subheading=英語表記や正式名称、emphasis=ひとこと定義（25字以内）、items=関連語0〜3個',
  '- points：items 2〜4個（label=見出し12字以内、text=説明30字以内、icon）',
  '- number：items 1個（label=何の数字か、value=数値、text=比較・補足）、unit=単位、source必須',
  '- bar：items 2〜7個（label=項目、value=数値）、unit、source必須',
  '- line：items 3〜12個（label=時点、value=数値）、unit、source必須',
  '- donut：items 2〜5個（label、value=割合や構成比）、unit、source必須',
  '- timeline：items 3〜6個（label=時期、text=出来事20字以内、icon）',
  '- flow：items 3〜5個（label=段階8字以内、text=説明20字以内、icon）。原因→結果、手順の流れ',
  '- compare：items ちょうど2個（label=比べる対象、text=特徴を改行区切りで2〜4行、icon）',
  '- cycle：items 3〜5個（label、icon）。ぐるぐる回る関係',
  '- illustration：items 2〜5個（label=短い名前、icon）。1個目が中心。emphasis=情景を表す一言。抽象的なイメージ図',
  '- image：illustration と同じ指定に加え、imagePrompt を必ず書く（ユーザーが権利のある画像を追加する場面）',
  '- yearCompare：株式情報モードのみ使える。複数の年・期間の値動きを同じ年内日数で重ねて比較するグラフ。itemsは空のままで良く、代わりにvisualのseriesKeysに下記yearCompare.*のキーを2〜6個指定してください（例：今年と直近の数年、または今年と平均系列）',
  '- point：emphasis=強調したい一文25字以内、subheading=補足、items=アイコン0〜1個',
  '- qa：heading=視聴者が抱きそうな疑問、emphasis=答えの要点（短く）、subheading=補足',
  '- summary：items 3〜5個（label=まとめの一文）',
  '- cta：heading と emphasis で締めの呼びかけ（チャンネル登録・関連動画など）',
  `- 使えるアイコン：${ICON_NAMES.join(', ')}`,
  '',
  '【caption】画面下に出す短いテロップ（20字以内）。【title】構成リスト用の短い場面名（12字以内）。',
].join('\n');

/** [Stage E-4] StockCatalogのキー一覧を、AIに渡す「使えるdataKey」のテキストにする */
function stockCatalogKeyList(cat: StockCatalog): string {
  const lines: string[] = [];
  for (const [key, v] of Object.entries(cat.scalars)) lines.push(`scalars.${key}：${v.label}`);
  for (const [key, v] of Object.entries(cat.series)) lines.push(`series.${key}：${v.label}（月ごとの値の推移）`);
  // [Stage E-9] yearCompare.* はseriesKeys（複数指定可）専用のキー一覧。series.* のseriesKey（1個のみ）とは別物
  if (cat.yearCompare) for (const [key, v] of Object.entries(cat.yearCompare.series)) lines.push(`yearCompare.${key}：${v.label}`);
  return lines.join('\n');
}

function system(inp?: GenerateInput) {
  const blocks: { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }[] = [{ type: 'text', text: SYSTEM_RULES }];
  if (inp?.mode === 'stock' && inp.stockCatalog && (Object.keys(inp.stockCatalog.scalars).length || Object.keys(inp.stockCatalog.series).length)) {
    const cat = inp.stockCatalog;
    blocks.push({
      type: 'text',
      text: [
        `【株価データ】これは${cat.instrumentLabel}（${cat.asOf || '直近'}時点）の実際のデータです。`,
        '- bar・donut・numberの図解で数値を使う場合は、各itemのdataKeyに下記のscalars.*のキーを1つ指定してください（value・labelは仮の内容で構いません。実際の値・ラベルはdataKeyから自動的に差し替わります）。',
        '- line（折れ線）で実データの推移を見せる場合は、visualのseriesKeyに下記series.*のキーを1つ指定してください（itemsはダミーで構いません。実際の点はseriesKeyから自動的に生成されます）。',
        '- yearCompare（年比較グラフ）で複数年・複数期間の値動きを重ねて見せる場合は、visualのseriesKeysに下記yearCompare.*のキーを2〜6個指定してください（itemsはダミーで構いません。「今年」を強調表示したい場合はcurYearで終わるキーを含めてください）。',
        '- dataKey・seriesKey・seriesKeysに指定するキーは、下記【使えるキー一覧】に書かれた文字列（scalars./series./yearCompare.の接頭辞を除いた部分）を一字一句そのまま使ってください。銘柄名::が付いたキー（例：S&P500::curYear）は、銘柄名::の部分を省略せずそのまま含めてください（省略すると解決できず図解が表示されません）。',
        '- 下記のキーに無い数値を、数値の図解（bar・line・donut・number・yearCompare）で新たに作成することは禁止です（points・timeline等、数値を使わない図解であれば自由な内容にできます）。',
        '【使えるキー一覧】',
        stockCatalogKeyList(cat),
      ].join('\n'),
      cache_control: { type: 'ephemeral' },
    });
  } else {
    blocks[0].cache_control = { type: 'ephemeral' };
  }
  // 読み方辞書（制作者が直した読みを含む）。内容が変わってもキャッシュを壊さないよう、キャッシュ対象の後ろに足す
  const rd = readingPromptLine();
  if (rd) blocks.push({ type: 'text', text: rd });
  return blocks;
}

/**
 * [Stage E-4] 株式情報モード：AIの生データ（normalizeScene前）のうち、line.seriesKey／bar・donut・numberの
 * items[].dataKey を実データで解決する。解決できなければ値を空文字にするだけで、以降の処理
 * （normalizeVisual→既存の「数値が足りなければpointsへ自動降格」フォールバック、lib/explainer/scriptModel.ts）
 * に委ねる＝レンダラー側・既存の降格ロジックは一切変更しない。
 */
export function applyStockDataKeysToScene(raw: any, catalog: StockCatalog | undefined): any {
  if (!catalog || !raw || typeof raw !== 'object' || !raw.visual) return raw;
  const v = raw.visual;
  if (v.kind === 'line') {
    const key = typeof v.seriesKey === 'string' ? v.seriesKey.replace(/^series\./, '') : '';
    // [Stage E-10] resolveCatalogKeyで「銘柄名::」接頭辞の省略も救済する（複数銘柄統合時にAIが接頭辞を
    // 落として指定しても、候補が一意なら解決できるようにする。曖昧な場合は解決せず安全側に倒す）
    const resolvedKey = key ? resolveCatalogKey(key, catalog.series) : undefined;
    const entry = resolvedKey ? catalog.series[resolvedKey] : undefined;
    if (entry && entry.points.length >= 3) {
      const icon = Array.isArray(v.items) && v.items[0]?.icon ? v.items[0].icon : 'chart';
      const items = entry.points.map((p) => ({ label: p.label, value: String(Math.round(p.value * 10) / 10), text: '', icon }));
      return { ...raw, visual: { ...v, items, heading: v.heading || entry.label } };
    }
    return { ...raw, visual: { ...v, items: Array.isArray(v.items) ? v.items.map((it: any) => ({ ...it, value: '' })) : [] } };
  }
  if (v.kind === 'bar' || v.kind === 'donut' || v.kind === 'number') {
    if (!Array.isArray(v.items)) return raw;
    const items = v.items.map((it: any) => {
      const dk = typeof it?.dataKey === 'string' ? it.dataKey.replace(/^scalars\./, '') : '';
      const resolvedKey = dk ? resolveCatalogKey(dk, catalog.scalars) : undefined;
      const e = resolvedKey ? catalog.scalars[resolvedKey] : undefined;
      return e ? { ...it, label: e.label, value: String(Math.round(e.value * 10) / 10) } : { ...it, value: '' };
    });
    return { ...raw, visual: { ...v, items } };
  }
  // [Stage E-9] yearCompare：visual.seriesKeysに挙げられたyearCompare.*のキー（2〜8個）を実データの
  // 複数系列（items、系列ごとにseriesKeyでグループ化）に差し替える。正規化側（normalizeVisual）の
  // グループ化チェックで、有効な系列が2つ未満ならpointsへ降格する（でっち上げ防止の最終防衛線）
  if (v.kind === 'yearCompare') {
    const keys = Array.isArray(v.seriesKeys) ? v.seriesKeys.map((k: any) => String(k).replace(/^yearCompare\./, '')) : [];
    const items = resolveYearCompareItems(keys, catalog.yearCompare);
    return { ...raw, visual: { ...v, items } };
  }
  return raw;
}

const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    label: { type: 'string' }, value: { type: 'string' }, text: { type: 'string' },
    icon: { type: 'string', enum: [...ICON_NAMES] },
    // [Stage E-4] 株式情報モードのみ使う。'scalars.xxx' か 'series.xxx' の形で指定すると、value/labelが実データに差し替わる
    dataKey: { type: 'string' },
  },
  required: ['label', 'value', 'text', 'icon'],
};
const VISUAL_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: VISUAL_KINDS.filter((k) => !FIXED_ONLY_KINDS.includes(k)) },
    heading: { type: 'string' }, subheading: { type: 'string' },
    items: { type: 'array', items: ITEM_SCHEMA },
    unit: { type: 'string' }, source: { type: 'string' }, emphasis: { type: 'string' }, imagePrompt: { type: 'string' },
    // [Stage E-4] 株式情報モードのline（折れ線）のみ使う。'series.xxx' の形で1つ指定すると、itemsが実データの点列に差し替わる
    seriesKey: { type: 'string' },
    // [Stage E-9] 株式情報モードのyearCompareのみ使う。'yearCompare.xxx' の形で2〜6個指定すると、itemsが実データの複数系列に差し替わる
    seriesKeys: { type: 'array', items: { type: 'string' } },
  },
  required: ['kind', 'heading', 'subheading', 'items', 'unit', 'source', 'emphasis', 'imagePrompt'],
};
const SCENE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: '構成リスト用の短い場面名（12字以内）' },
    caption: { type: 'string', description: '画面下のテロップ（20字以内）' },
    narration: { type: 'string', description: 'ナレーション（です・ます調、40〜95文字）' },
    reading: { type: 'string', description: 'narrationをひらがなのみで書いた読み上げ文' },
    visual: VISUAL_SCHEMA,
  },
  required: ['title', 'caption', 'narration', 'reading', 'visual'],
};
const SCENES_SCHEMA = { type: 'object', properties: { scenes: { type: 'array', items: SCENE_SCHEMA } }, required: ['scenes'] };
// 週次レポート：アイコンを並べたテンプレの図解（要点カード・流れ図・比較など）は使わず、グラフと写真だけで構成する
export const WEEKLY_KINDS = ['title', 'bar', 'line', 'donut', 'number', 'image', 'cta'] as const;
const WEEKLY_SCENES_SCHEMA = {
  ...SCENES_SCHEMA,
  properties: { scenes: { type: 'array', items: { ...SCENE_SCHEMA, properties: { ...SCENE_SCHEMA.properties, visual: { ...VISUAL_SCHEMA, properties: { ...VISUAL_SCHEMA.properties, kind: { type: 'string', enum: [...WEEKLY_KINDS] } } } } } } },
};
const scenesSchemaFor = (inp: GenerateInput) => (inp.mode === 'weekly' ? WEEKLY_SCENES_SCHEMA : SCENES_SCHEMA);
const WEEKLY_KIND_NOTE = '- 【週次レポートの図解】visual.kind は title・bar・line・donut・number・image・cta だけを使う（points・flow・compare・timeline・illustration・keyword・summary・qa・point・cycle は使わない）。数値のある場面はグラフ（bar・line・donut・number）、数値の無い場面は image（imagePrompt を必ず書く）にする。';
/** 週次レポートで使わない図解が返ってきたら、数値が2つ以上あれば棒グラフ、無ければ画像の場面にする */
export function weeklyKindGuard(sc: ExplainerScene): ExplainerScene {
  const k = sc.visual.kind;
  if (sc.fixedKey || (WEEKLY_KINDS as readonly string[]).includes(k) || k === 'chapter' || k === 'sources') return sc; // 実データの固定場面はそのまま
  const nums = sc.visual.items.filter((it) => /\d/.test(String(it.value || ''))).length;
  if (nums >= 2) return { ...sc, visual: { ...sc.visual, kind: 'bar' } };
  const prompt = sc.visual.imagePrompt || `${sc.visual.heading || sc.title}, editorial photo style, no text, no logos, no real people`;
  return { ...sc, visual: { ...sc.visual, kind: 'image', imagePrompt: prompt, emphasis: sc.visual.emphasis || sc.caption } };
}
const guardFor = (inp: GenerateInput) => (sc: ExplainerScene) => (inp.mode === 'weekly' ? weeklyKindGuard(sc) : sc);

// [Stage E-5] マンネリ防止：モードごとに毎回ランダムで選ぶ「切り口」候補。同じテーマ・同じ日付でも、
// 生成するたびに違う構成になることを狙う（完全な一致防止ではなく、構成作家への「お題」を変える軽量な対策）。
const SCENE_ANGLES: Record<GenerateInput['mode'], string[]> = {
  news: [
    '背景にある歴史や経緯を丁寧にたどる構成',
    '複数の立場・意見の対立を軸にした構成',
    '専門用語を一つずつ丁寧に解きほぐす構成',
    '今後の影響・将来の展開を中心にした構成',
    '具体的な数字・統計を軸に説得力を持たせる構成',
    '似たような過去の出来事との比較を交えた構成',
  ],
  stock: [
    '直近の値動きの大きさに注目する構成',
    '年初来のトレンドを中心にした構成',
    '他の指数・銘柄との比較を交えた構成',
    '過去の似た局面との比較を軸にした構成',
    '長期的な資産形成の観点を中心にした構成',
    'リスク（下落シナリオ）に焦点を当てた構成',
  ],
  sp500: [
    '直近の下落局面を起点に、過去の似た局面との比較を軸にした構成',
    'DD（ドローダウン）の加速度センサーの観点から、下落の深まり方に注目する構成',
    '1日の大きな下落そのものに注目し、その後の値動きの確率を中心にした構成',
    '保有データの全期間という長期の視点で、下落と回復の繰り返しを俯瞰する構成',
    '直近のニュース・値動きから入り、保有データの全期間の実績で裏付ける構成',
    'リスク（さらなる下落シナリオ）とその後の回復実績を対比させる構成',
  ],
  keyword: [
    '身近な具体例から入る構成',
    '歴史的な由来・語源から掘り下げる構成',
    '似た用語との違いを比較する構成',
    'よくある誤解を正すことを軸にした構成',
    '実務での使われ方・具体的な活用例を中心にした構成',
    '初心者が最初に疑問に思う点から始める構成',
  ],
  weekly: [
    '今週いちばん効いた値動きから入り、トピックスにつなげる構成',
    'トピックスへの本音の雑感を中心にした構成',
    '目標1億円までの道のりと今週の出来事を重ねる構成',
  ],
};
function pickAngle(mode: GenerateInput['mode']): string {
  const list = SCENE_ANGLES[mode] ?? SCENE_ANGLES.news;
  return list[Math.floor(Math.random() * list.length)];
}

export function header(inp: GenerateInput): string {
  const kind = inp.mode === 'news' ? 'ニュース' : inp.mode === 'stock' ? '株式情報' : inp.mode === 'sp500' ? 'S&P500（最新データ分析）' : inp.mode === 'weekly' ? '週次レポート（語り手自身の口座の報告と、今週のトピックスへの雑感）' : 'キーワード（用語）';
  return [
    `【テーマ（${kind}）】${inp.topic}`,
    `【想定視聴者】${AUDIENCE[inp.audience]}`,
    `【制作日】${inp.today}`,
    // ニュースは「今」の話題として組み立てる（過去の出来事を新しいニュースのように扱わない）
    inp.mode === 'news' ? `【話題の鮮度】制作日（${inp.today}）時点の話題として構成する。導入で「なぜ今この話題か」（直近の動きとその日付）を示す。参考資料の中心の出来事が制作日より1週間以上前のものなら、新しい出来事のように扱わず（動画タイトル・サムネイル文言・kickerも含む）、過去の経緯として位置づけ、その後の展開・今の状況・今後の見通しとのつながりを必ず章として説明する。日付には年を付ける。` : '',
    inp.refBlocks.length ? '【参考資料】このメッセージ冒頭のドキュメントを参照してください。' : '【参考資料】なし（一般に確立した知識の範囲で解説し、最新の数値・出来事には触れない）',
    inp.dataPeriodNote ? `【保有データの期間】${inp.dataPeriodNote}。動画タイトル・章タイトル・ナレーションでは「数十年」「長年」のような曖昧な言い方をせず、この期間（過去◯年）を具体的に書く。` : '',
    inp.learnedEdits && inp.learnedEdits.length
      ? `【制作者が以前の台本で直した箇所（同じ書き方にそろえる）】\n${inp.learnedEdits.slice(-8).map((e) => `・自動：${e.before.slice(0, 160)}\n　直後：${e.after.slice(0, 160)}`).join('\n')}\n言い回し・用語・説明の仕方・語順は「直後」の書き方にそろえてください（数値・日付は今回のデータを使い、例の数値は使わないこと）。`
      : '',
    inp.fixedBodyNote ? `【アプリが自動で挿入する本編のデータ章】\n${inp.fixedBodyNote}\nこれらの章の場面（グラフと数値の解説）はアプリが実データから作るので、あなたは作らない。導入では、これらの章で何が分かるかを予告し、まとめではこれらの章の内容を振り返る。` : '',
    inp.extraInstruction.trim() ? `【制作者からの追加の指示】${inp.extraInstruction.trim()}` : '',
    // [Stage E-5] マンネリ防止：今回選ばれた切り口を主軸にするよう明示する
    inp.sceneAngle ? `【今回の切り口】${inp.sceneAngle}（毎回変えています。前回と似た構成にならないよう、この切り口を主軸に章立てを考えてください）` : '',
    // [Stage E-7] 「必ず動画に含める」とマークされた参考情報を名指しし、省略を禁止する
    inp.requiredRefNotes && inp.requiredRefNotes.length
      ? `【必ず扱う参考情報】次の資料は、動画の中で必ず具体的に触れてください（存在を無視したり省略したりせず、該当する数値・固有名詞・出来事を実際に使うこと）：\n${inp.requiredRefNotes.map((s) => `・${s}`).join('\n')}`
      : '',
  ].filter(Boolean).join('\n');
}

/** [Stage E-15] 章タイトルの先頭に付いた制作用語（「つかみ：」「導入：」等）を取り除く。画面上部に表示されるため */
export function stripProductionWords(title: string): string {
  const t = title.replace(/^\s*(つかみ|ツカミ|導入|イントロ|オープニング|intro)\s*[：:・｜|\-－—]\s*/i, '').trim();
  if (/^(つかみ|ツカミ|導入|イントロ|オープニング|intro)$/i.test(t)) return 'はじめに';
  return t || title;
}

export interface Outline {
  videoTitle: string;
  kicker: string;
  chapters: ChapterPlan[];
  youtube: YoutubeMeta;
  sources: SourceNote[];
  /** 動画に出てくる用語と、初出で添える短い説明（無い場合は空・未指定） */
  glossary?: GlossTerm[];
}

export async function generateOutline(inp: GenerateInput, signal?: AbortSignal): Promise<Outline> {
  const budget = planBudget(inp.targetMinutes, inp.speechRate ?? 1);
  const { minChars, maxChars } = budget;
  // [Stage E-15] アプリが挿入する固定のデータ章の場面数を差し引いた分だけをAIに作らせる
  const sceneTotal = Math.max(4, budget.sceneTotal - Math.max(0, Math.round(inp.reservedScenes || 0)));
  const totalChars = sceneTotal * budget.perScene;
  const fixedBody = !!inp.fixedBodyNote;
  const task = [
    header(inp),
    '',
    `${inp.targetMinutes}分以内（ナレーション合計 約${totalChars}文字、場面は合計${sceneTotal}個以内、1場面${minChars}〜${maxChars}文字）の長尺解説動画の「目次」を作ってください。長さは必ず目標以内に収める（要点を絞る）。`,
    fixedBody
      ? `- 本編の中心はアプリが挿入するデータ章なので、あなたが作る role=body の章は0〜1章だけ（データ章の結果を総合して読み解く・注意点。データ章と同じ内容を繰り返さない）。各章の sceneCount の合計は${sceneTotal}以下にする。`
      : `- 本編の章は${inp.targetMinutes <= 5 ? '3〜4' : '3〜6'}章。各章の sceneCount の合計は${sceneTotal}以下にする。`,
    `- kicker は次から1つ選ぶ（分数は入れない）：${(KICKER_OPTIONS[inp.mode] ?? ['話題を解説']).join('／')}。${inp.mode === 'news' ? `ニュースは、今日（${inp.today}）〜2日以内に起きた出来事・発表を扱うなら「速報解説」、それ以外は「話題を解説」。` : ''}`,
    fixedBody
      ? '- chapters は、最初に role=intro（動画タイトル＋この動画でわかること、場面2個）、必要なら role=body を1章、最後に role=outro（まとめ＋締め、場面2〜3個）。'
      : '- chapters は、最初に role=intro（つかみ＋この動画でわかること、場面2〜3個）、次に role=body の本編を3〜6章、最後に role=outro（まとめ＋締め、場面2〜3個）。',
    '- chapters[].title は動画の画面上部にそのまま表示される視聴者向けの見出し。「つかみ」「導入」「イントロ」などの制作用語を入れない。',
    inp.mode === 'weekly'
      ? '- 本編は、制作者の指示にある「今週のトピックス」を1つ1章ずつ（何が起きたか → 裏付けの事実・数字 → 語り手の本音の雑感）。トピックスが無ければ今週の相場の振り返りを1〜2章。'
      : inp.mode === 'news'
      ? '- 本編の流れの例：何が起きたか → 背景・そもそもの仕組み → なぜ重要か（影響） → 今後の注目点。'
      : '- 本編の流れの例：ひとことで言うと → 仕組み・具体例 → 似た用語との違い・よくある誤解 → 身近な影響・使われ方。',
    '- 各章の sceneCount の合計が、場面の目安数に近くなるようにする。goal は章で伝えること、keyPoints は章で扱う要点（他の章と重複させない）。',
    '- chapters[].reading は章タイトルのひらがな読み。',
    '- youtube.title は検索されやすく誇張のないタイトル（40字以内）。thumbnailText はサムネ用の短い文字（12字以内）。tags は概要欄末尾のハッシュタグにそのまま使うので、関連する単語を10個（テーマ・固有名詞・分野などを組み合わせて重複なく）。shortTitle・shortDescription は宣伝用ショート動画用（本編へ誘導）。description は本編の概要（3〜5行、目次付き）。',
    '- sources は実際に使う参考資料（資料名と、発行元・日付などの補足）。参考資料がなければ空配列。「参考1」等の番号は書かない。',
  ].join('\n');
  const r = await callTool<any>({
    system: system(inp),
    content: [...inp.refBlocks, { type: 'text', text: task }],
    toolName: 'plan_explainer_video',
    toolDescription: '解説動画の目次（章立て）・YouTube用の情報・出典をまとめる。',
    inputSchema: {
      type: 'object',
      properties: {
        videoTitle: { type: 'string' },
        kicker: { type: 'string', description: '冒頭に出す短いラベル（指示された候補から1つ。分数は入れない）' },
        chapters: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' }, reading: { type: 'string' },
              role: { type: 'string', enum: ['intro', 'body', 'outro'] },
              goal: { type: 'string' }, keyPoints: { type: 'string' }, sceneCount: { type: 'integer' },
            },
            required: ['title', 'reading', 'role', 'goal', 'keyPoints', 'sceneCount'],
          },
        },
        youtube: {
          type: 'object',
          properties: {
            title: { type: 'string' }, description: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' }, description: '概要欄末尾に付けるハッシュタグ用キーワード。10個。' },
            thumbnailText: { type: 'string' }, shortTitle: { type: 'string' }, shortDescription: { type: 'string' },
          },
          required: ['title', 'description', 'tags', 'thumbnailText', 'shortTitle', 'shortDescription'],
        },
        sources: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' } }, required: ['title', 'detail'] } },
      },
      required: ['videoTitle', 'kicker', 'chapters', 'youtube', 'sources'],
    },
    maxTokens: 16000,
    signal,
  });
  let chapters: ChapterPlan[] = (Array.isArray(r?.chapters) ? r.chapters : []).map((c: any) => ({
    title: stripProductionWords(fixBannedWording(String(c?.title || ''))).slice(0, 40), reading: stripProductionWords(fixBannedWording(String(c?.reading || ''))),
    role: c?.role === 'intro' || c?.role === 'outro' ? c.role : 'body',
    goal: String(c?.goal || ''), keyPoints: String(c?.keyPoints || ''),
    sceneCount: Math.max(2, Math.min(10, Math.round(Number(c?.sceneCount) || 4))),
  })).filter((c: ChapterPlan) => c.title);
  if (!chapters.length) throw new Error('目次を作れませんでした。もう一度お試しください。');
  chapters = fitSceneCounts(chapters.slice(0, 9), sceneTotal);
  const y = r?.youtube || {};
  const fixYears = (t: string) => (inp.dataYears ? t.replace(/数十年/g, `${inp.dataYears}年`) : t);
  return {
    videoTitle: fixYears(String(r?.videoTitle || inp.topic)),
    kicker: normalizeKicker(inp.mode, String(r?.kicker || '')),
    chapters,
    youtube: {
      title: fixYears(String(y.title || r?.videoTitle || inp.topic)), description: fixYears(String(y.description || '')),
      tags: Array.isArray(y.tags) ? y.tags.map(String).slice(0, 12) : [],
      thumbnailText: String(y.thumbnailText || ''), shortTitle: String(y.shortTitle || ''), shortDescription: String(y.shortDescription || ''),
    },
    sources: (Array.isArray(r?.sources) ? r.sources : []).map((s: any) => ({ title: stripRefMarks(String(s?.title || '')), detail: stripRefMarks(String(s?.detail || '')) })).filter((s: SourceNote) => s.title),
  };
}

const GLOSS_RULES = [
  '対象：経済・投資・会計の用語（例：非GAAP、IFRS、EPS、PER、ガイダンス、自社株買い、フリーキャッシュフロー）、業界の専門用語・略語（例：SSD、HBM、ハイパースケーラー、AIデータセンター）、サービス名・企業名・制度名・組織名など。視聴者のレベルに関係なく、経済・投資・会計の用語と業界の専門用語・略語は必ず含める（ごく一般的な語〈株価・売上・利益 等〉は除く）。',
  '- term=用語（ナレーションでの表記と完全に同じ文字列）、termReading=そのひらがな読み',
  '- gloss=初めて出てきたときに用語の直前に付ける短い説明（12〜28字）。「gloss＋term」でそのまま自然な日本語になる形にする（連体修飾。例：gloss=企業が独自に本来の稼ぎを開示する → 「企業が独自に本来の稼ぎを開示する非GAAP」、gloss=国際的な共通の会計基準である → 「国際的な共通の会計基準であるIFRS」、gloss=データを高速に読み書きする記憶装置の → 「データを高速に読み書きする記憶装置のSSD」）。説明に用語そのものを含めない。',
  '- glossReading=glossのひらがな読み',
].join('\n');

/**
 * 用語集（用語・読み・初出で添える短い説明・初めて出てくる章）。目次とは別の小さな呼び出しにする
 * （目次と一緒に作らせると出力が長くなり、参考資料が多いときに途中で切れるため）。失敗しても台本づくりは止めない。
 */
export async function generateGlossary(inp: GenerateInput, o: Outline, signal?: AbortSignal): Promise<GlossTerm[]> {
  const task = [
    header(inp),
    '',
    `動画タイトル：${o.videoTitle}`,
    '【全体の目次】',
    outlineText(o),
    '',
    'この動画に出てくる、説明が必要な用語を最大15個挙げてください。',
    GLOSS_RULES,
    '- chapter=その用語が初めて出てくる章の番号（目次の番号。1始まり）',
  ].join('\n');
  try {
    const r = await callTool<any>({
      system: system(inp),
      content: [...inp.refBlocks, { type: 'text', text: task }],
      toolName: 'list_glossary',
      toolDescription: '動画に出てくる用語と、初めて出てきたときに添える短い説明をまとめる。',
      inputSchema: {
        type: 'object',
        properties: {
          glossary: {
            type: 'array',
            items: {
              type: 'object',
              properties: { term: { type: 'string' }, termReading: { type: 'string' }, gloss: { type: 'string' }, glossReading: { type: 'string' }, chapter: { type: 'integer' } },
              required: ['term', 'termReading', 'gloss', 'glossReading', 'chapter'],
            },
          },
        },
        required: ['glossary'],
      },
      maxTokens: 4000,
      signal,
    });
    return (Array.isArray(r?.glossary) ? r.glossary : []).map((g: any) => ({
      term: String(g?.term || '').trim(), termReading: String(g?.termReading || '').trim(),
      gloss: String(g?.gloss || '').trim().replace(/の$/, ''), glossReading: String(g?.glossReading || '').trim().replace(/の$/, ''),
      chapter: Math.max(1, Math.min(o.chapters.length, Math.round(Number(g?.chapter) || 1))),
    })).filter((g: GlossTerm) => g.term.length >= 2 && g.gloss && !g.gloss.includes(g.term)).slice(0, 15);
  } catch (e: any) {
    if (e?.code === 'ABORTED') throw e;
    return [];
  }
}

/**
 * 出来上がったナレーションを読み、まだ用語集に無い「説明が必要な用語」を拾う（目次の段階では出てこなかった用語のため）。
 * 返した用語は applyGlossary で、初めて出てくる箇所に説明を差し込む。失敗しても台本づくりは止めない。
 */
export async function glossaryFromScenes(inp: GenerateInput, scenes: ExplainerScene[], known: GlossTerm[], signal?: AbortSignal): Promise<GlossTerm[]> {
  const text = scenes.filter((s) => !s.fixedKey && s.visual.kind !== 'chapter' && s.visual.kind !== 'sources').map((s) => `・${s.narration}`).join('\n').slice(0, 14000);
  if (!text) return [];
  const task = [
    `動画のテーマ：${inp.topic}`,
    '【動画のナレーション（順番どおり）】',
    text,
    '',
    known.length ? `【すでに説明を用意した用語（挙げない）】${known.map((g) => g.term).join('、')}` : '',
    'このナレーションに出てくる用語のうち、初めて出てくる箇所に説明が付いていないものを最大15個挙げてください（すでに「〜とは」「〜である○○」のように説明している用語は挙げない）。',
    GLOSS_RULES,
  ].filter(Boolean).join('\n');
  try {
    const r = await callTool<any>({
      system: system(),
      content: [{ type: 'text', text: task }],
      toolName: 'list_unexplained_terms',
      toolDescription: 'ナレーションの中で、説明が付いていない用語と、初出で添える短い説明をまとめる。',
      inputSchema: {
        type: 'object',
        properties: {
          glossary: {
            type: 'array',
            items: {
              type: 'object',
              properties: { term: { type: 'string' }, termReading: { type: 'string' }, gloss: { type: 'string' }, glossReading: { type: 'string' } },
              required: ['term', 'termReading', 'gloss', 'glossReading'],
            },
          },
        },
        required: ['glossary'],
      },
      maxTokens: 4000,
      signal,
    });
    const have = new Set(known.map((g) => g.term));
    return (Array.isArray(r?.glossary) ? r.glossary : []).map((g: any) => ({
      term: String(g?.term || '').trim(), termReading: String(g?.termReading || '').trim(),
      gloss: String(g?.gloss || '').trim().replace(/の$/, ''), glossReading: String(g?.glossReading || '').trim().replace(/の$/, ''),
    })).filter((g: GlossTerm) => g.term.length >= 2 && g.gloss && !g.gloss.includes(g.term) && !have.has(g.term) && text.includes(g.term)).slice(0, 15);
  } catch (e: any) {
    if (e?.code === 'ABORTED') throw e;
    return [];
  }
}

/** 章ごと・ショートの指示に付ける「用語の説明」の指示（章は並列に作るため、どの章で説明するかを目次の段階で決めておく） */
function glossaryNote(o: Outline, idx: number | null): string {
  const g = o.glossary || [];
  if (!g.length) return '';
  const line = (t: GlossTerm) => `・${t.term}：「${glossPrefix(t.gloss)}${t.term}」`;
  if (idx === null) {
    return `【用語の説明】ショートは単独でも見られるので、ショートの中で初めて出す用語には、名前の前に短い説明を添える（ショート内の2回目以降は名前だけ）。説明の文言は次のとおり：\n${g.map(line).join('\n')}`;
  }
  const no = idx + 1;
  const here = g.filter((t) => (t.chapter || 1) === no);
  const before = g.filter((t) => (t.chapter || 1) < no);
  const later = g.filter((t) => (t.chapter || 1) > no);
  return [
    here.length ? `【この章で初めて出す用語】名前を初めて出すナレーションで、次の説明をそのまま名前の前に添える（例の文言どおり）。2回目以降は名前だけ：\n${here.map(line).join('\n')}` : '',
    before.length ? `【前の章で説明済みの用語（説明を繰り返さず、名前だけ使う）】${before.map((t) => t.term).join('、')}` : '',
    later.length ? `【後の章で説明する用語】${later.map((t) => t.term).join('、')}（この章で使う場合は、上と同じ形で短い説明を添える）` : '',
    '- 上の一覧にない用語でも、視聴者が知らない可能性があるものは、初めて出すときに短い説明を添える。',
  ].filter(Boolean).join('\n');
}

function outlineText(o: Outline): string {
  return o.chapters.map((c, i) => `${i + 1}. [${c.role}] ${c.title}（場面${c.sceneCount}個）— ${c.goal}／要点：${c.keyPoints}`).join('\n');
}

/** 1回の呼び出しで作る場面の上限（日本語のナレーション＋ひらがなの読み上げ文は長くなりやすいため、少しずつ作る） */
export const SCENES_PER_CALL = 4;

/**
 * AIで画像を自動生成する場合（inp.imageTarget>0）、動画全体の目安枚数を各章の場面数に応じて按分し、
 * 「この章ではvisual.kind=imageをおおよそN個使う」という指示文を作る（内容に合わない場面まで無理に
 * imageにしないよう、あくまで目安として伝える）。imageTargetが0/未指定なら何も付け足さない（従来通り）。
 */
function imageQuotaNote(inp: GenerateInput, o: Outline, ch: ChapterPlan): string {
  if (inp.imageShare && inp.imageShare > 0) {
    const quota = Math.round(ch.sceneCount * Math.min(1, inp.imageShare));
    if (!quota) return '';
    return `- この章では、visual.kind=image の場面をおよそ${quota}個使う（写真素材やAI生成の画像を自動で挿入するため）。実在の場所・建物・物・出来事など、写真で見せると伝わる場面を優先する。`;
  }
  const target = Math.max(0, Math.round(inp.imageTarget || 0));
  if (!target) return '';
  const totalScenes = o.chapters.reduce((a, c) => a + c.sceneCount, 0) || 1;
  const quota = Math.round(target * (ch.sceneCount / totalScenes));
  if (!quota) return '';
  return `- この章では、visual.kind=image の場面をおよそ${quota}個使う（画像生成AIで自動的に画像を作って挿入するため）。内容的に画像が合う場面だけに使い、無理に増やさない。`;
}

export interface SceneImagePlan { subject: string; freeFit: number; queries: { ja: string; en: string }[]; imagePrompt: string }

/**
 * スライドに入れる画像の計画（日本文化動画アプリのキーワード抽出・映すものの整理と同じ考え方）：場面ごとに、
 * 映すもの（subject）、写真素材（フリー素材）で見つかりやすいか（freeFit 0〜10）、画像検索の語（日本語＋英語）、
 * AI生成用の英語プロンプトを作る。items の key で結果を返す。
 */
export async function planSceneImages(inp: GenerateInput, items: { key: string; title: string; caption: string; narration: string; heading: string }[], signal?: AbortSignal): Promise<Map<string, SceneImagePlan>> {
  const out = new Map<string, SceneImagePlan>();
  for (let k = 0; k < items.length; k += 16) {
    const batch = items.slice(k, k + 16);
    const task = [
      `動画のテーマ：${inp.topic}`,
      '次の各スライドに、背景いっぱいに表示する画像を1枚ずつ入れます。スライドごとに次を決めてください。',
      '- subject：画像に映すもの（具体的に。例：「日本銀行本店の建物」「港に並ぶコンテナ船」「半導体ウェハー」）。',
      '- freeFit：その画像が、著作権フリーの写真素材（Wikimedia Commons・美術館・Openverse・Pixabay等）で見つかりやすいか0〜10。実在の場所・建物・乗り物・物・自然・一般的な情景は高く、抽象的な概念・架空の状況・将来の予測・特定の人物の表情などは低く。',
      '- queries：画像検索に使う語を具体的・重要な順に2〜4個。{ja：日本語, en：Wikipedia・美術館・写真サイトで通じる英語（固有名詞は標準の英語表記）}。ロゴや商標ではなく、建物・物・情景を探す語にする。',
      '- imagePrompt：画像生成AI用の英語プロンプト（実在の人物・有名人の名前、ブランド名・ロゴ、既存作品やキャラクター、画像内の文字を含めない。汎用的な情景にし、末尾に "no text, no logos, no real people" を付ける）。',
      '',
      ...batch.map((b) => `#${b.key}\n見出し：${b.heading || b.title}\nテロップ：${b.caption}\nナレーション：${b.narration}`),
    ].join('\n');
    const r = await callTool<any>({
      system: system(),
      content: [{ type: 'text', text: task }],
      toolName: 'plan_slide_images',
      toolDescription: 'スライドごとに、入れる画像（映すもの・検索語・AI生成用プロンプト）を決める。',
      inputSchema: {
        type: 'object',
        properties: {
          slides: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' }, subject: { type: 'string' }, freeFit: { type: 'number' },
                queries: { type: 'array', items: { type: 'object', properties: { ja: { type: 'string' }, en: { type: 'string' } }, required: ['ja', 'en'] } },
                imagePrompt: { type: 'string' },
              },
              required: ['key', 'subject', 'freeFit', 'queries', 'imagePrompt'],
            },
          },
        },
        required: ['slides'],
      },
      maxTokens: 6000,
      signal,
    });
    for (const x of Array.isArray(r?.slides) ? r.slides : []) {
      const key = String(x?.key || '').replace(/^#/, '');
      if (!batch.some((b) => b.key === key)) continue;
      out.set(key, {
        subject: String(x?.subject || ''),
        freeFit: Math.max(0, Math.min(10, Number(x?.freeFit) || 0)),
        queries: (Array.isArray(x?.queries) ? x.queries : []).map((q: any) => ({ ja: String(q?.ja || '').trim(), en: String(q?.en || '').trim() })).filter((q: any) => q.ja || q.en).slice(0, 4),
        imagePrompt: String(x?.imagePrompt || ''),
      });
    }
  }
  return out;
}

/**
 * 「必ず使用」にした参考画像を、どのスライドに入れるかをAIに決めさせる（画像そのものを見せて、内容が一番合う場面を選ぶ）。
 * 戻り値は 画像のkey → 場面のkey。1つの場面には1枚まで。合う場面が無ければその画像は返さない（呼び出し側で散らして入れる）。
 */
export async function matchRequiredImages(
  inp: GenerateInput,
  images: { key: string; title: string; mediaType: string; base64: string }[],
  scenes: { key: string; title: string; caption: string; narration: string; heading: string }[],
  signal?: AbortSignal,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!images.length || !scenes.length) return out;
  const content: any[] = [];
  images.forEach((im) => {
    content.push({ type: 'text', text: `画像#${im.key}${im.title ? `（説明：${im.title}）` : ''}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: im.mediaType, data: im.base64 } });
  });
  content.push({ type: 'text', text: [
    `動画のテーマ：${inp.topic}`,
    '上の画像は、制作者が「必ず動画に使う」と指定したものです。それぞれの画像を、内容が一番合うスライドに1枚ずつ割り当ててください。',
    '- 画像に写っているもの・グラフや表の内容と、スライドの見出し・ナレーションが一番合う場面を選ぶ。',
    '- 1つのスライドには画像1枚まで。同じスライドを複数の画像に選ばない。',
    '- どうしても合う場面が無い画像は、話の流れとして一番自然な場面を選ぶ（省略しない）。',
    '',
    ...scenes.map((b) => `スライド#${b.key}\n見出し：${b.heading || b.title}\nテロップ：${b.caption}\nナレーション：${b.narration}`),
  ].join('\n') });
  const r = await callTool<any>({
    system: system(inp),
    content,
    toolName: 'assign_required_images',
    toolDescription: '指定された画像それぞれを、内容が一番合うスライドに割り当てる。',
    inputSchema: {
      type: 'object',
      properties: { assignments: { type: 'array', items: { type: 'object', properties: { image: { type: 'string' }, slide: { type: 'string' } }, required: ['image', 'slide'] } } },
      required: ['assignments'],
    },
    maxTokens: 2000,
    signal,
  });
  const used = new Set<string>();
  for (const x of Array.isArray(r?.assignments) ? r.assignments : []) {
    const ik = String(x?.image || '').replace(/^#|^画像#?/, ''), sk = String(x?.slide || '').replace(/^#|^スライド#?/, '');
    if (!images.some((im) => im.key === ik) || !scenes.some((b) => b.key === sk) || used.has(sk) || out.has(ik)) continue;
    used.add(sk); out.set(ik, sk);
  }
  return out;
}

/**
 * 証券会社の購入画面（注文の詳細・取引履歴・注文状況など）のスクショから、買い付けを読み取る（初心者トライアルの週次レポート用）。
 * 戻り値：[{ date（約定日。無ければ発注日。YYYY-MM-DD）, name（銘柄名）, amount（円。受渡金額・注文金額、無ければ単価×数量）, units?, price? }]
 */
export async function extractPurchasesFromImages(images: { mediaType: string; base64: string }[], year: number, signal?: AbortSignal): Promise<{ date: string; name: string; amount: number; units?: string; price?: number }[]> {
  if (!images.length) return [];
  const content: any[] = images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mediaType, data: im.base64 } }));
  content.push({ type: 'text', text: [
    '上の画像は、証券会社アプリの買い付けの画面（注文内容の詳細・取引履歴・注文状況など）のスクリーンショットです。写っている「買付」の取引を1件ずつ読み取ってください。',
    `- date：約定日（無ければ発注日）を YYYY-MM-DD で。年が書かれていなければ ${year} 年。`,
    '- name：銘柄名（画面のとおり。全角英数字は半角に直す。例：eMAXIS Slim 米国株式(S&P500)、純金上場信託、NF日経レバ）。',
    '- amount：買い付けた金額（円）。受渡金額・注文金額があればそれ。無ければ 約定単価×株数。',
    '- units：数量（例：6,382口、1株）。price：単価（約定単価・基準価額）。分からなければ省略。',
    '- 入金・出金・売却は含めない。同じ取引が複数の画像に写っていたら1件にまとめる。金額が読み取れない取引は含めない。',
  ].join('\n') });
  const r = await callTool<any>({
    system: [{ type: 'text', text: 'あなたは証券会社の画面を正確に読み取るアシスタントです。画面に無い数字を作らないでください。' }],
    content,
    toolName: 'list_purchases',
    toolDescription: '画像に写っている買い付けの取引を一覧にする。',
    inputSchema: {
      type: 'object',
      properties: { purchases: { type: 'array', items: { type: 'object', properties: { date: { type: 'string' }, name: { type: 'string' }, amount: { type: 'number' }, units: { type: 'string' }, price: { type: 'number' } }, required: ['date', 'name', 'amount'] } } },
      required: ['purchases'],
    },
    maxTokens: 2000,
    signal,
  });
  return (Array.isArray(r?.purchases) ? r.purchases : [])
    .map((x: any) => ({ date: String(x?.date || '').slice(0, 10), name: String(x?.name || '').trim(), amount: Math.round(Number(x?.amount) || 0), ...(x?.units ? { units: String(x.units) } : {}), ...(Number(x?.price) > 0 ? { price: Number(x.price) } : {}) }))
    .filter((x: any) => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.name && x.amount > 0);
}

async function generateChapterPart(inp: GenerateInput, o: Outline, idx: number, count: number, partNo: number, partTotal: number, prev: ExplainerScene[], signal?: AbortSignal): Promise<ExplainerScene[]> {
  const ch = o.chapters[idx];
  const first = prev.length === 0;
  const roleNote = ch.role === 'intro'
    ? (first ? '- これは動画の冒頭です。1場面目は visual.kind=title（動画タイトル）で、視聴者の疑問や驚きを引き出す「つかみ」のナレーションにする。続けて「この動画でわかること」を示す。' : '- 動画の冒頭部分の続きです。')
    : ch.role === 'outro'
      ? (inp.mode === 'weekly' ? '- これは動画の最後です。最後の場面は visual.kind=cta で、チャンネル登録への短い呼びかけで締める。' : '- これは動画の最後です。summary で要点をまとめ、最後の場面は visual.kind=cta で、チャンネル登録や関連動画への短い呼びかけで締める。')
      : (first ? '- 章の扉（章タイトルの場面）は自動で入るので作らない。章の1場面目は、前の章から自然につながる導入にする。' : '- 章の扉は作らない。');
  const task = [
    header(inp),
    '',
    `動画タイトル：${o.videoTitle}`,
    '【全体の目次】',
    outlineText(o),
    '',
    partTotal > 1
      ? `この中の「${idx + 1}. ${ch.title}」の章（全${ch.sceneCount}場面）を${partTotal}回に分けて作ります。今回はその${partNo}回目として、場面を${count}個作ってください。`
      : `この中の「${idx + 1}. ${ch.title}」の章の場面を、${count}個作ってください。`,
    `- 章で伝えること：${ch.goal}`,
    `- 扱う要点：${ch.keyPoints}（他の章の要点は扱わない）`,
    roleNote,
    imageQuotaNote(inp, o, ch),
    glossaryNote(o, idx),
    prev.length ? `【この章ですでに作った場面（続きから書き、内容を繰り返さない）】\n${prev.map((s) => `・[${s.visual.kind}] ${s.narration}`).join('\n')}` : '',
    partTotal > 1 && partNo < partTotal ? '- 章の途中なので、締めの言葉は入れない。' : '',
    inp.mode === 'weekly' ? WEEKLY_KIND_NOTE : '- 図解の種類を毎場面変え、数値の図解・流れ図・比較・イメージ図などをバランスよく使う。',
    `- 動画全体を${inp.targetMinutes}分以内に収めるため、ナレーションは1場面${planBudget(inp.targetMinutes, inp.speechRate ?? 1).minChars}〜${planBudget(inp.targetMinutes, inp.speechRate ?? 1).maxChars}文字にする（超えない）。`,
  ].filter(Boolean).join('\n');
  try {
    const r = await callTool<any>({
      system: system(inp),
      content: [...inp.refBlocks, { type: 'text', text: task }],
      toolName: 'write_chapter_scenes',
      toolDescription: '解説動画の1章分（またはその一部）の場面（ナレーション・読み上げ文・図解の指定）を作る。',
      inputSchema: scenesSchemaFor(inp),
      maxTokens: 12000,
      signal,
    });
    return (Array.isArray(r?.scenes) ? r.scenes : []).slice(0, count + 1).map((s: any) => applyStockDataKeysToScene(s, inp.stockCatalog)).map((s: any) => normalizeScene(s, idx)).map(guardFor(inp)).filter((s: ExplainerScene) => s.narration);
  } catch (e: any) {
    // 途中で切れたら、半分ずつに分けて作り直す
    if (e?.code === 'MAX_TOKENS' && count > 1) {
      const a = Math.ceil(count / 2);
      const p1 = await generateChapterPart(inp, o, idx, a, partNo, partTotal, prev, signal);
      const p2 = await generateChapterPart(inp, o, idx, count - a, partNo, partTotal, [...prev, ...p1], signal);
      return [...p1, ...p2];
    }
    throw e;
  }
}

export async function generateChapter(inp: GenerateInput, o: Outline, idx: number, signal?: AbortSignal): Promise<ExplainerScene[]> {
  const ch = o.chapters[idx];
  const partTotal = Math.ceil(ch.sceneCount / SCENES_PER_CALL);
  const out: ExplainerScene[] = [];
  for (let k = 0; k < partTotal; k++) {
    const count = Math.min(SCENES_PER_CALL, ch.sceneCount - k * SCENES_PER_CALL);
    out.push(...await generateChapterPart(inp, o, idx, count, k + 1, partTotal, out, signal));
  }
  if (!out.length) throw new Error(`「${ch.title}」の場面を作れませんでした。`);
  return out;
}

/** 長尺の内容をもとに、本編へ誘導する宣伝用ショート（縦型・35〜55秒）を作る */
export async function generateShort(inp: GenerateInput, o: Outline, longScenes: ExplainerScene[], signal?: AbortSignal): Promise<ExplainerScene[]> {
  // [Stage E-5] generateProjectから渡された場合はそのsceneAngleをそのまま使う。「ショートだけ作り直す」単独呼び出しの場合は
  // ここで新たに選び直す（本編と違う切り口になっても問題ない＝宣伝用の短い動画なので、作り直すたびに違う見せ方になる方が望ましい）。
  inp = { ...inp, sceneAngle: inp.sceneAngle ?? pickAngle(inp.mode) };
  const digest = longScenes.filter((s) => s.visual.kind !== 'chapter' && s.visual.kind !== 'sources').map((s) => `・${s.narration}`).join('\n').slice(0, 6000);
  const task = [
    header(inp),
    '',
    `本編（長尺）動画「${o.videoTitle}」を宣伝する、縦型ショート動画（35〜55秒）の場面を5〜7個作ってください。`,
    `- 1場面目：視聴者が思わず止まる「問いかけ」か「意外な事実」（visual.kind は ${inp.mode === 'weekly' ? 'title・number' : 'title・number・qa'} のいずれか）。最初の一言で引き込む。`,
    inp.mode === 'weekly' ? WEEKLY_KIND_NOTE : '',
    '- 2〜5場面目：本編の見どころを短く小出しにする（答えを全部言わず、続きが気になるように）。1場面のナレーションは25〜55文字。',
    '- 最後の場面：visual.kind=cta。「くわしくは本編で」と本編動画への誘導（関連動画のリンクから）。',
    '- 縦長の画面なので、図解の項目数は少なめ（2〜4個）。',
    glossaryNote(o, null),
    '【本編のナレーション（抜粋）】',
    digest,
  ].join('\n');
  const r = await callTool<any>({
    system: system(inp),
    content: [...inp.refBlocks, { type: 'text', text: task }],
    toolName: 'write_short_scenes',
    toolDescription: '本編へ誘導する縦型ショート動画の場面を作る。',
    inputSchema: scenesSchemaFor(inp),
    maxTokens: 12000,
    signal,
  });
  const scenes = (Array.isArray(r?.scenes) ? r.scenes : []).map((s: any) => applyStockDataKeysToScene(s, inp.stockCatalog)).map((s: any) => normalizeScene(s, 0)).map(guardFor(inp)).filter((s: ExplainerScene) => s.narration);
  if (!scenes.length) throw new Error('ショートの場面を作れませんでした。');
  return applyGlossary(scenes, o.glossary).map((s) => ({ ...s, minSec: Math.min(s.minSec, 4.5) }));
}

/** 1場面をAIへの指示で作り直す（既存場面の書き直し・新しい場面の追加の両方に使う） */
export async function rewriteScene(inp: GenerateInput, videoTitle: string, instruction: string, current: ExplainerScene | null, neighbors: string[], format: 'long' | 'short', signal?: AbortSignal): Promise<ExplainerScene> {
  const task = [
    header(inp),
    '',
    `動画タイトル：${videoTitle}（${format === 'short' ? '縦型ショート' : '長尺16:9'}）`,
    neighbors.length ? `【前後の場面のナレーション】\n${neighbors.map((n) => `・${n}`).join('\n')}` : '',
    current ? `【現在の場面】${JSON.stringify({ title: current.title, caption: current.caption, narration: current.narration, visual: current.visual })}` : '【新しい場面を1つ作る】',
    `【指示】${instruction}`,
    inp.mode === 'weekly' ? WEEKLY_KIND_NOTE : '',
    '場面を1つだけ返してください（scenes は1要素）。',
  ].filter(Boolean).join('\n');
  const r = await callTool<any>({
    system: system(inp),
    content: [...inp.refBlocks, { type: 'text', text: task }],
    toolName: 'write_scene',
    toolDescription: '解説動画の場面を1つ作る（または指示どおりに作り直す）。',
    inputSchema: scenesSchemaFor(inp),
    maxTokens: 4000,
    signal,
  });
  const raw = Array.isArray(r?.scenes) ? r.scenes[0] : null;
  if (!raw) throw new Error('AIから場面が返りませんでした。');
  const sc = guardFor(inp)(normalizeScene(applyStockDataKeysToScene(raw, inp.stockCatalog), current?.chapter ?? 0));
  // 画像・背景・見せ方などはAIの返答に含まれないので、書き直す前の場面から引き継ぐ（一括修正で背景が外れていた不具合の修正）
  return current ? carryOverSceneAssets(current, sc) : sc;
}

const NARRATION_SCHEMA = {
  type: 'object',
  properties: {
    narration: { type: 'string', description: 'ナレーション（です・ます調、40〜95文字）' },
    reading: { type: 'string', description: 'narrationをひらがなのみで書いた読み上げ文' },
  },
  required: ['narration', 'reading'],
};

/**
 * スライド（図解・見出し・テロップ）は変えず、ナレーションだけを指示どおりに書き直す（スライドはしっくりくるが、
 * ナレーションの言い回しだけ直したいときに使う）。現在の図解の内容を「変えない前提」としてAIに渡し、
 * 図解と矛盾しない文だけを作らせる。instructionが空なら「別の言い回しを1つ提案する」既定の指示にする。
 */
export async function rewriteNarration(inp: GenerateInput, videoTitle: string, instruction: string, current: ExplainerScene, neighbors: string[], format: 'long' | 'short', signal?: AbortSignal): Promise<{ narration: string; reading: string }> {
  const instr = instruction.trim() || '図解の内容・数値と矛盾しないまま、今とは違う自然な言い回しに書き直してください。';
  const task = [
    header(inp),
    '',
    `動画タイトル：${videoTitle}（${format === 'short' ? '縦型ショート' : '長尺16:9'}）`,
    neighbors.length ? `【前後の場面のナレーション】\n${neighbors.map((n) => `・${n}`).join('\n')}` : '',
    `【この場面の図解（変更しない。ナレーションはこの内容と矛盾しないこと）】${JSON.stringify({ title: current.title, caption: current.caption, visual: current.visual })}`,
    `【現在のナレーション】${current.narration}`,
    `【指示】${instr}`,
    'スライド（図解・見出し・テロップ）は変えず、ナレーションと読み上げ文（reading）だけを書き直してください。',
  ].filter(Boolean).join('\n');
  const r = await callTool<any>({
    system: system(inp),
    content: [...inp.refBlocks, { type: 'text', text: task }],
    toolName: 'rewrite_narration',
    toolDescription: 'スライドは変えずに、解説動画の1場面のナレーションだけを指示どおりに書き直す。',
    inputSchema: NARRATION_SCHEMA,
    maxTokens: 1200,
    signal,
  });
  const narration = stripRefMarks(typeof r?.narration === 'string' ? fixBannedWording(r.narration.trim()) : '');
  if (!narration) throw new Error('AIから空の応答が返りました。');
  const rd = sanitizeReading(stripRefMarksReading(typeof r?.reading === 'string' ? r.reading : ''), narration);
  return { narration, reading: rd.reading };
}

/**
 * [Stage E-17] 固定場面（数値はアプリが毎回作る）に、制作者が以前に加えた直し方を当てはめる。
 * 以前の自動生成文→制作者の文 の違い（言い回し・用語・語順・説明の足し引き）を、今回の自動生成文に同じように適用し、
 * 数値・日付・回数は今回の文のものを使う。
 */
export async function applyLearnedEdit(inp: GenerateInput, edit: LearnedEdit, current: string, signal?: AbortSignal): Promise<{ narration: string; reading: string }> {
  const task = [
    '【以前の自動生成文】' + edit.before,
    '【制作者が直した文】' + edit.after,
    '【今回の自動生成文】' + current,
    '今回の自動生成文に、以前と同じ直し方（言い回し・用語・語順・追加や削除した説明）を当てはめた文を作ってください。',
    '数値・日付・回数・割合は必ず「今回の自動生成文」のものを使い、以前の文の数値は使わないこと。直していない部分は今回の自動生成文のまま残すこと。',
    'readingはnarrationをひらがなのみで書いた読み上げ文（数字・記号・漢字・カタカナを使わない）。読点「、」は多めに入れ、「、」「。」のない部分が15文字を超えないようにする。日付は自然な読みにする（12月8日＝じゅうにがつようか、4月1日＝しがつついたち）。',
  ].join('\n');
  const r = await callTool<any>({
    system: system(inp),
    content: [{ type: 'text', text: task }],
    toolName: 'apply_learned_edit',
    toolDescription: '以前の直し方を、今回の自動生成のナレーションに当てはめる。',
    inputSchema: NARRATION_SCHEMA,
    maxTokens: 1500,
    signal,
  });
  const narration = stripRefMarks(typeof r?.narration === 'string' ? fixBannedWording(r.narration.trim()) : '');
  if (!narration) throw new Error('AIから空の応答が返りました。');
  const rd = sanitizeReading(stripRefMarksReading(typeof r?.reading === 'string' ? r.reading : ''), narration);
  return { narration, reading: rd.reading };
}

/**
 * [Stage E-17] ナレーションを手で直したとき、読み上げ文（ひらがな）を、直した部分だけ書き換える。
 * 直していない部分の読み上げ文は一字一句そのまま残させる（読み間違いの修正などを消さないため）。
 */
export async function updateReadingForEdit(oldNarration: string, oldReading: string, newNarration: string, signal?: AbortSignal): Promise<string> {
  const task = [
    '【修正前のナレーション】' + oldNarration,
    '【修正前の読み上げ文（ひらがな）】' + oldReading,
    '【修正後のナレーション】' + newNarration,
    'ナレーションが修正されました。修正後のナレーションに合う読み上げ文を返してください。',
    '修正されていない部分に当たる読み上げ文は、修正前の読み上げ文を一字一句そのまま使い、修正された部分だけをひらがなに直して差し替えること。',
    '読み上げ文はひらがな・読点・句点のみ（数字・記号・漢字・カタカナ・英字を使わない）。数字は読み方どおりにひらがなで書く。',
  ].join('\n');
  const r = await callTool<any>({
    system: system(),
    content: [{ type: 'text', text: task }],
    toolName: 'update_reading',
    toolDescription: '修正されたナレーションに合わせて、読み上げ文（ひらがな）の修正部分だけを書き換える。',
    inputSchema: { type: 'object', properties: { reading: { type: 'string', description: '修正後のナレーションをひらがなのみで書いた読み上げ文' } }, required: ['reading'] },
    maxTokens: 1500,
    signal,
  });
  const rd = sanitizeReading(typeof r?.reading === 'string' ? r.reading : '', newNarration);
  if (!rd.ok) throw new Error('読み上げ文をひらがなにできませんでした。');
  return rd.reading;
}

/**
 * 制作者が読み上げ文（ひらがな）を手で直したとき、読み違いの直しなら「語・正しい読み・間違った読み」を取り出す
 * （読み方辞書に覚えさせ、次回以降の生成に反映するため）。言い回しの変更など読み方の直しでないものは返さない。
 * AIが使えないときは、差分から推定する（learnFromReadingEdit）。
 */
export async function extractReadingFixes(narration: string, before: string, after: string, signal?: AbortSignal): Promise<ReadingEntry[]> {
  try {
    const r = await callTool<any>({
      system: [{ type: 'text', text: 'あなたは日本語の読み仮名の校正者です。' }],
      content: [{ type: 'text', text: [
        '【ナレーション（漢字かな交じり）】' + narration,
        '【直す前の読み上げ文（ひらがな）】' + before,
        '【制作者が直した読み上げ文（ひらがな）】' + after,
        '制作者が読み上げ文を直しました。直した箇所のうち「漢字の語の読み方の間違いを直したもの」を、ナレーションでの書き方（word：漢字・送りがなを含む語。例：続報、新たな）、',
        '正しい読み（reading：wordに当たる部分だけのひらがな。例：ぞくほう、あらたな）、直す前の間違った読み（wrong：wordに当たる部分だけのひらがな。例：ぞっぽう、あたらしい）として列挙してください。',
        '助詞の足し引き・言い回しの変更・読点の位置の変更など、語の読み方の直しでないものは含めないこと。該当が無ければ空の配列にすること。',
      ].join('\n') }],
      toolName: 'reading_fixes',
      toolDescription: '読み上げ文の直しから、読み方の直し（語・正しい読み・間違った読み）を取り出す。',
      inputSchema: { type: 'object', properties: { fixes: { type: 'array', items: { type: 'object', properties: { word: { type: 'string' }, reading: { type: 'string' }, wrong: { type: 'string' } }, required: ['word', 'reading', 'wrong'] } } }, required: ['fixes'] },
      maxTokens: 600,
      signal,
    });
    const list = Array.isArray(r?.fixes) ? r.fixes : [];
    return list
      .map((f: any) => ({ word: String(f?.word || '').trim(), reading: String(f?.reading || '').trim(), wrong: [String(f?.wrong || '').trim()].filter(Boolean), user: true }))
      .filter((f: ReadingEntry) => f.word && /^[ぁ-ゟー]+$/.test(f.reading) && f.wrong.every((w) => /^[ぁ-ゟー]+$/.test(w) && w !== f.reading) && narration.includes(f.word));
  } catch (e: any) {
    if (e?.code === 'ABORTED') throw e;
    const g = learnFromReadingEdit(before, after, narration);
    return g ? [g] : [];
  }
}

/** 画像検索の候補（人物・建物・地名・組織） */
export interface ImageSearchName { name: string; kind: 'person' | 'building' | 'place' | 'org' | 'other'; query: string }

/**
 * スライドの文から、画像検索に使う人物名・建物名・地名・組織名を取り出す（Web画像検索の検索語の候補）。
 * queryは画像検索にそのまま使える語（例：「ドイツ銀行 本社」「Christian Sewing」）。AIが使えないときは簡易な抽出で代わりにする。
 */
export async function extractImageSearchNames(texts: string[], signal?: AbortSignal): Promise<ImageSearchName[]> {
  const body = texts.filter(Boolean).join('\n').slice(0, 1500);
  const fallback = (): ImageSearchName[] => findProperNouns(texts).map((n) => ({ name: n, kind: 'other' as const, query: n }));
  if (!body.trim()) return [];
  try {
    const r = await callTool<any>({
      system: [{ type: 'text', text: 'あなたは報道写真の調査担当です。' }],
      content: [{ type: 'text', text: [
        '【スライドの文】',
        body,
        'この中に出てくる実在の人物名・建物名・地名・組織名（企業・国・機関）を、画像検索で写真を探す候補として最大6個挙げてください。',
        'name は文中の書き方、kind は person／building／place／org／other、query は画像検索にそのまま入れる語（人物はフルネーム、建物・本社は「〇〇 本社」など。必要なら英語表記）。',
        '一般名詞・抽象的な語（インフレ・株価・決算など）は含めない。該当が無ければ空の配列にすること。',
      ].join('\n') }],
      toolName: 'image_search_names',
      toolDescription: 'スライドの文から、画像検索の候補になる固有名詞を取り出す。',
      inputSchema: { type: 'object', properties: { names: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, kind: { type: 'string', enum: ['person', 'building', 'place', 'org', 'other'] }, query: { type: 'string' } }, required: ['name', 'kind', 'query'] } } }, required: ['names'] },
      maxTokens: 500,
      signal,
    });
    const list = (Array.isArray(r?.names) ? r.names : [])
      .map((x: any) => ({ name: String(x?.name || '').trim().slice(0, 40), kind: (['person', 'building', 'place', 'org'].includes(x?.kind) ? x.kind : 'other') as ImageSearchName['kind'], query: String(x?.query || x?.name || '').trim().slice(0, 60) }))
      .filter((x: ImageSearchName) => x.name && x.query);
    return list.slice(0, 6);
  } catch (e: any) {
    if (e?.code === 'ABORTED') throw e;
    return fallback();
  }
}

/**
 * スライドの背景の写真を探す固有名詞を、場面ごとにまとめて取り出す（1回のAI呼び出し）。
 * 戻り値：場面のkey → 候補（人物・建物・地名・組織など。queryは画像検索にそのまま使う語）。AIが使えないときは簡易な抽出で代わりにする。
 */
export async function planBackgroundSubjects(items: { key: string; text: string }[], signal?: AbortSignal): Promise<Map<string, ImageSearchName[]>> {
  const out = new Map<string, ImageSearchName[]>();
  const fallback = () => { for (const it of items) out.set(it.key, findProperNouns([it.text]).map((n) => ({ name: n, kind: 'other' as const, query: n }))); return out; };
  if (!items.length) return out;
  try {
    const r = await callTool<any>({
      system: [{ type: 'text', text: 'あなたは報道写真の調査担当です。' }],
      content: [{ type: 'text', text: [
        '次の各スライドの文から、実在の人物名・建物名・地名・組織名（企業・国・機関）・固有名詞を、背景の写真を探す候補として挙げてください（各スライド最大4個）。',
        'name は文中の書き方、kind は person／building／place／org／other、query は画像検索にそのまま入れる語（人物はフルネーム、建物・本社は「〇〇 本社」など。必要なら英語表記）。',
        '一般名詞・抽象的な語（インフレ・株価・決算・シェアなど）は含めない。該当が無いスライドは names を空にする。',
        ...items.map((it) => `【key=${it.key}】${it.text.replace(/\s+/g, ' ').slice(0, 400)}`),
      ].join('\n') }],
      toolName: 'background_subjects',
      toolDescription: 'スライドごとに、背景の写真を探す固有名詞の候補を返す。',
      inputSchema: { type: 'object', properties: { slides: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, names: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, kind: { type: 'string', enum: ['person', 'building', 'place', 'org', 'other'] }, query: { type: 'string' } }, required: ['name', 'kind', 'query'] } } }, required: ['key', 'names'] } } }, required: ['slides'] },
      maxTokens: Math.min(8000, 400 + items.length * 220),
      signal,
    });
    for (const sl of Array.isArray(r?.slides) ? r.slides : []) {
      const names = (Array.isArray(sl?.names) ? sl.names : [])
        .map((x: any) => ({ name: String(x?.name || '').trim().slice(0, 40), kind: (['person', 'building', 'place', 'org'].includes(x?.kind) ? x.kind : 'other') as ImageSearchName['kind'], query: String(x?.query || x?.name || '').trim().slice(0, 60) }))
        .filter((x: ImageSearchName) => x.name && x.query);
      out.set(String(sl?.key ?? ''), names.slice(0, 4));
    }
    return out;
  } catch (e: any) {
    if (e?.code === 'ABORTED') throw e;
    return fallback();
  }
}

/**
 * 動画全体の主要なテーマを、フリー素材の画像検索に使う短い語にする（固有名詞を優先。無ければ主題の名詞。例：「エヌビディア」「太陽光パネル」）。
 * AIが使えないときは、タイトル・テーマの固有名詞、無ければテーマの先頭の語。
 */
export async function themeSearchQuery(title: string, topic: string, signal?: AbortSignal): Promise<string> {
  const local = () => findProperNouns([topic, title])[0] || String(topic || title).replace(/[「」『』【】｜|]/g, ' ').trim().split(/[\s　、。・]/)[0].slice(0, 20);
  try {
    const r = await callTool<any>({
      system: [{ type: 'text', text: 'あなたは報道写真の調査担当です。' }],
      content: [{ type: 'text', text: `動画のタイトル：${title}\nテーマ：${topic}\nこの動画全体の主要なテーマを表す、写真素材の検索語を1つ決めてください。実在の人物・企業・国・地名・建物などの固有名詞があればそれを優先し、無ければ主題を表す具体的な名詞（例：太陽光パネル）にしてください。日本語で10文字程度まで。` }],
      toolName: 'theme_query',
      toolDescription: '動画の主要なテーマの画像検索語を返す。',
      inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      maxTokens: 200,
      signal,
    });
    const q = String(r?.query || '').trim().slice(0, 30);
    return q || local();
  } catch (e: any) {
    if (e?.code === 'ABORTED') throw e;
    return local();
  }
}

export interface GenerateProgress { step: string; done: number; total: number }

/** 目次→章ごと（最初の1章のあとは3並列）→ショート の順に生成し、プロジェクト一式を返す */
export async function generateProject(inp: GenerateInput, onProgress: (p: GenerateProgress) => void, signal?: AbortSignal, withShort = true, withSourcesScene = false): Promise<ExplainerProject> {
  // [Stage E-5] マンネリ防止：切り口は動画1本につき1回だけ選び、目次・各章・ショートの全呼び出しで同じものを使う
  // （章ごとに別の切り口になると構成が散らかるため、ここで固定したinpを以降すべてに渡す）。
  inp = { ...inp, sceneAngle: inp.sceneAngle ?? pickAngle(inp.mode) };
  onProgress({ step: '目次を作成中…', done: 0, total: 1 });
  const step = async <T,>(label: string, fn: () => Promise<T>): Promise<T> => {
    try { return await fn(); } catch (e: any) { if (e && typeof e.message === 'string' && e.code !== 'ABORTED') e.message = `【${label}】${e.message}`; throw e; }
  };
  // 目次が長すぎて途中で切れた場合は、各欄を短く書くよう指示して1回だけ作り直す
  const o0 = await step('目次', async () => {
    try { return await generateOutline(inp, signal); }
    catch (e: any) {
      if (e?.code !== 'MAX_TOKENS') throw e;
      onProgress({ step: '目次を短くまとめ直しています…', done: 0, total: 1 });
      return generateOutline({ ...inp, extraInstruction: `${inp.extraInstruction || ''}\n（目次は簡潔に：各章の goal・keyPoints は40字以内、youtube.description は3行以内、sources は5件以内）`.trim() }, signal);
    }
  });
  onProgress({ step: '用語の説明を整理中…', done: 1, total: 2 });
  const o: Outline = { ...o0, glossary: await generateGlossary(inp, o0, signal) };
  const n = o.chapters.length;
  const total = n + 1 + (withShort ? 1 : 0);
  let done = 1;
  const per: ExplainerScene[][] = new Array(n).fill(null).map(() => []);
  const runOne = async (i: number) => {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { per[i] = await step(`${i + 1}章「${o.chapters[i].title}」`, () => generateChapter(inp, o, i, signal)); lastErr = null; break; }
      catch (e: any) { lastErr = e; if (e?.code === 'NO_API_KEY' || e?.code === 'SERVER_UNREACHABLE' || e?.code === 'ABORTED') break; }
    }
    if (lastErr) throw lastErr;
    done += 1;
    onProgress({ step: `章ごとの場面を作成中…（${done - 1}/${n}章）`, done, total });
  };
  onProgress({ step: `章ごとの場面を作成中…（0/${n}章）`, done, total });
  await runOne(0); // 1章目で参考資料のキャッシュを作ってから、残りを並列にする
  const rest = Array.from({ length: n - 1 }, (_, k) => k + 1);
  const workers = Array.from({ length: Math.min(3, rest.length) }, async () => { while (rest.length) { const i = rest.shift()!; await runOne(i); } });
  await Promise.all(workers);
  // 用語の説明：出来上がったナレーションから、まだ説明の無い用語（経済・投資・会計の用語、業界の専門用語など）を拾って
  // 用語集に足し、動画全体で初めて出てくるナレーションにだけ説明を添える（2回目以降の重複した説明は取り除く）
  const assembled = assembleLong(o.chapters, per, o.sources, true, withSourcesScene);
  onProgress({ step: '用語の説明を確認中…', done, total });
  o.glossary = [...(o.glossary || []), ...await glossaryFromScenes(inp, assembled, o.glossary || [], signal)];
  const longScenes = applyGlossary(assembled, o.glossary);
  let shortScenes: ExplainerScene[] = [];
  if (withShort) {
    onProgress({ step: '宣伝用ショートを作成中…', done, total });
    shortScenes = await step('ショート', () => generateShort(inp, o, longScenes, signal));
    done += 1;
  }
  onProgress({ step: '完了', done: total, total });
  return {
    version: 1, topic: inp.topic, mode: inp.mode, audience: inp.audience, targetMinutes: inp.targetMinutes,
    videoTitle: o.videoTitle, kicker: o.kicker, chapters: o.chapters, longScenes, shortScenes,
    youtube: o.youtube, sources: o.sources, glossary: o.glossary || [], createdAt: Date.now(),
  };
}

/**
 * 長尺動画のサムネ（YouTubeのサムネイル）のおすすめの構成をAIに考えてもらう。
 * sources：使える画像（動画で使っているフリー素材・AI生成の画像、図表＝図解の場面）。key は img:… / scene:…
 * 返り値は lib/explainer/thumbDesign.ts の normalizeThumb に通して使う。
 */
export async function suggestThumbnail(p: { title: string; kicker: string; thumbnailText: string; topic: string; chapters: string[]; summary: string; sources: { key: string; kind: string; desc: string }[] }, signal?: AbortSignal): Promise<any> {
  const list = p.sources.slice(0, 40).map((s) => `- ${s.key}：${s.kind}／${s.desc}`).join('\n') || '（画像なし）';
  return callTool<any>({
    system: [{ type: 'text', text: 'あなたはYouTubeのニュース解説チャンネルのサムネイル担当デザイナーです。スマホの小さな表示でも一瞬で内容が伝わり、思わずクリックしたくなる、インパクトのあるサムネを作ります。ただし誇張・煽り・事実と違う表現はしません。' }],
    content: [{ type: 'text', text: [
      `動画のタイトル：${p.title}`,
      `ラベル：${p.kicker}`,
      `サムネの文字の案：${p.thumbnailText || '（なし）'}`,
      `テーマ：${p.topic}`,
      `章立て：${p.chapters.join('／')}`,
      `内容の要約：${p.summary.slice(0, 900)}`,
      '',
      '使える画像（key：種類／内容）：',
      list,
      '',
      'サムネの構成を決めてください。',
      '・文字は2〜4行。1行は全角10文字以内を目安に、意味の切れ目で改行する。いちばん伝えたい語（数字・固有名詞・驚きの事実）を大きく目立つ色（黄・赤）にし、補足は白・中や小にする。',
      '・帯（box）は、強調したい短い1行（「ほぼ倍増」等）にだけ使う（使わなくてもよい）。',
      '・画面構成（layout）：textLeft＝文字左・画像右、textRight＝文字右・画像左、textBottom＝文字下・画像上、textTop＝文字上・画像下、overlay＝画像全面に文字を重ねる。',
      '・画像の分け方（imageMode）：single＝1枚、splitH＝左右2分割（比較・対比のとき）、splitV＝上下2分割。2分割なら sources に2つ選ぶ。',
      '・画像は、テーマがひと目で分かるものを上の一覧の key から選ぶ（人物・企業・建物・製品の写真を優先。グラフで伝える動画なら図表）。一覧に無い key は使わない。',
      '・badge は左上の小さな帯の文字（ラベルか「速報」等。8文字以内。不要なら空）。darken は画像を暗くする強さ（0〜0.6）。',
    ].join('\n') }],
    toolName: 'thumbnail_design',
    toolDescription: 'サムネの構成（文字の行・画面構成・画像の分け方・使う画像）を返す。',
    inputSchema: {
      type: 'object',
      properties: {
        lines: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, color: { type: 'string', enum: ['yellow', 'white', 'red', 'orange', 'teal', 'blue'] }, size: { type: 'string', enum: ['L', 'M', 'S'] }, box: { type: 'boolean' } }, required: ['text', 'color', 'size'] } },
        layout: { type: 'string', enum: ['textLeft', 'textRight', 'textBottom', 'textTop', 'overlay'] },
        imageMode: { type: 'string', enum: ['single', 'splitH', 'splitV'] },
        sources: { type: 'array', items: { type: 'string' } },
        badge: { type: 'string' },
        darken: { type: 'number' },
      },
      required: ['lines', 'layout', 'imageMode', 'sources'],
    },
    maxTokens: 800,
    signal,
  });
}
