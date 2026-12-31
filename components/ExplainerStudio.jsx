"use client";
// ニュース・キーワード解説動画の作成画面（長尺16:9＋宣伝用ショート9:16）。
// DD戦略ダッシュボードの「長尺動画作成」（VideoCreateModalContent）のUI・仕組みをベースにしている：
//  - 左：Canvasプレビュー（再生・先頭へ・サムネ保存・書き出し）／右：構成→場面とナレーション→アバター→声→背景→BGM
//  - アバター・声（ローカルTTS／AivisSpeech・登録した声）・背景・BGMは、同じブラウザ内の保存データ（IndexedDB・localStorage）を
//    そのまま共有する（同じサイト内のページなので、長尺動画作成で登録したものがここでも選べる）。
// 違い：台本は「テーマ＋参考情報（テキスト・URL・PDF）」からAIが作る。図解はすべて自作の図形・アイコンで描く（著作権・肖像権への配慮）。
import { useEffect, useMemo, useRef, useState } from "react";
import { fixHaForTts, katakanaDictWords, splitLongSentences } from "@/lib/explainer/kanaFix";
import { loadReadingDict, saveReadingDict, upsertReading, removeReading, onReadingDictChange, applyReadingDict, applyReadingDictToText, readingEditContext, BUILTIN_READINGS, getReadingDict, collapseLongVowels } from "@/lib/explainer/readingDict";
import { findAcronyms, spelledVariants, lookupAcronymReadings } from "@/lib/explainer/acronyms";
import { exportFolderName } from "@/lib/explainer/videoShortName";
import { addTtsPauses } from "@/lib/explainer/readingPause";
import { fixDateReadings } from "@/lib/explainer/dateReading";
// 日付（年月日）の読みを自然な読みに直してから、息継ぎの「、」を足す
const addTtsPausesWithDates = (reading, narration) => addTtsPauses(fixDateReadings(collapseLongVowelsTts(reading), narration), narration);
const collapseLongVowelsTts = (s) => String(s || "").replace(/ー{2,}/g, "ー"); // 長音「ー」が続くと、音声合成がその分だけ伸ばして読むため1つにする
import { shortDurations, shortRateFor, SHORT_SAFE_SEC, SHORT_MAX_SEC } from "@/lib/explainer/shortFit";
import { slotSettings, removeKeywordFromSlot, prefersToday } from "@/lib/explainer/draftSlots";
import NarrMixedBox from "@/components/NarrMixedBox";
import FreeImagePicker from "@/components/FreeImagePicker";
import NotePackLoader from "@/components/NotePackLoader";
import { chapterStamps, withChapterStamps, finishedThumbBlob, withThumbImage } from "@/lib/explainer/videoPack";
import LowPolyModal from "@/components/LowPolyModal";
import { blurImage } from "@/lib/explainer/blur";
import { lowPolyImage } from "@/lib/explainer/lowPoly";
import ImageFitModal, { FitThumb } from "@/components/ImageFitModal";
import SceneImagePicker from "@/components/SceneImagePicker";
import WebImageSearchPanel from "@/components/WebImageSearchPanel";
import { findProperNouns } from "@/lib/explainer/properNouns";
import { Droplets, RotateCcw, Globe, Play, Pause, Square, Camera, Download, Upload, X, GripVertical, MessageSquare, ChevronRight, Lock, Unlock, Link2, FileText, Type, Sparkles, Copy, AlertTriangle, Check, Image as ImageIcon, RefreshCw, Plus, ArrowLeft, Search, ExternalLink, Eye, EyeOff, Pin, PinOff, Maximize2 } from "lucide-react";
import { voiceGender } from "@/lib/videoAnalysts";
import { AudioMixer, getTtsBaseUrl } from "@/lib/videoAudioMixer";
import { listAivisVoices, isAivisVoice, getAivisUrl } from "@/lib/videoAivisClient";
import { loadVoicePresets, saveVoicePresets } from "@/lib/videoVoicePresets";
import { VideoExporter } from "@/lib/videoExporter";
import { listBgms, saveBgm, deleteBgm } from "@/lib/videoBgmLibrary";
import { listBackgrounds, saveBackground, deleteBackground } from "@/lib/videoBackgroundLibrary";
import { listAvatars, saveAvatar, deleteAvatar, newAvatar, MAX_CLIPS } from "@/lib/videoAvatarLibrary";
import { VideoAvatar } from "@/lib/videoAvatarRender";
import { ExplainerRenderer, RENDER_SIZE, VISUAL_SIZE } from "@/lib/explainer/renderer";
import { generateProject, generateShort, rewriteScene, rewriteNarration, applyLearnedEdit, updateReadingForEdit, extractReadingFixes, extractImageSearchNames, planBackgroundSubjects, themeSearchQuery, normalizeKicker, defaultKicker, planSceneImages, matchRequiredImages, suggestThumbnail, CHARS_PER_MIN } from "@/lib/explainer/aiScript";
import { pickImageScenes, splitFreeAi, canHaveImage, spreadPick, pickBackgroundScenes, chooseBackgroundSubject } from "@/lib/explainer/autoImages";
import { AiClientError } from "@/lib/explainer/aiClient";
import { referenceBlocks, referenceTexts, fetchUrlReference, fileToBase64, newRefId, refLabel, requiredRefNotes, MAX_PDF_BYTES } from "@/lib/explainer/references";
import { lintScenes, buildDescription, sourcesScene, assembleLong, applyTermReadings, findVerbatimOverlaps, predictTotalSec, suggestRate, COMFORT_RATE, normalizeVisual, minSecFor, sanitizeReading, isKanaReading, carryOverSceneAssets, recoverableBackgrounds } from "@/lib/explainer/scriptModel";
import { saveImage, listImages, deleteImage } from "@/lib/explainer/imageStore";
import { generateImage } from "@/lib/explainer/imageClient";
import { searchFreeImages, fetchFreeImage, rankFreeImages } from "@/lib/explainer/freeImageClient";
import { researchTopic } from "@/lib/explainer/researchClient";
import DraftPanel from "@/components/DraftPanel";
import { addDraftHistory, exportDraft, backupProject, getDraftState, saveDraftSchedule, saveDraftStatus, startUrgentDrafts, trendingThemes, findThemeCandidates, setHistorySequel, isSimilarTheme, THEME_GENRES, pickGenres } from "@/lib/explainer/autoDraft";
import { safeFileName, canPickFolder, getSavedFolder, pickFolder, ensureWritable, saveBundle, removeBundle, descriptionText } from "@/lib/explainer/exportBundle";
import { ThumbPreview, ThumbEditor, thumbSourcesOf, makeThumbSourceGetter, renderThumbBlob } from "@/components/ThumbStudio";
import { normalizeThumb, fallbackThumb, shortThumbFrom, SHORT_THUMB } from "@/lib/explainer/thumbDesign";
import { exportVideoProfile, importVideoProfile } from "@/lib/videoProfileSnapshot";
import AutoScheduleStudio from "@/components/AutoScheduleStudio";
import { VISUAL_KINDS, ICON_NAMES } from "@/lib/explainer/types";
import { storage } from "@/lib/storage";
import { easternStamp } from "@/lib/marketClock";
import { parseStooqCSV } from "@/lib/csvPrice";
import { buildStockCatalogFromSnapshot, buildStockCatalogFromCsv, mergeStockCatalogs, resolveYearCompareItems } from "@/lib/explainer/stockCatalog";
import { buildFixedDataChapters, fixedChaptersNote, mergeFixedChapters, dataPeriodOf, dataPeriodNoteOf } from "@/lib/explainer/dataChapters";
import { decorateTitleScene } from "@/lib/explainer/sp500SheetScenes";
import { computeSp500Sheets } from "@/lib/sp500Sheets";
import { drawVisual, setVisualLight, defaultBgOpacity, PALETTE } from "@/lib/explainer/visuals";

const C = {
  bg: "#0A0F1C", panel: "#111A2C", panel2: "#0D1424",
  border: "#22304C", borderSoft: "#1A2540",
  text: "#E7ECF3", textMuted: "#8592AC", textDim: "#56637F",
  teal: "#45C4B0", amber: "#D9A24B", rust: "#C0654B", blue: "#5B90C7",
};
const KIND_LABEL = {
  title: "タイトル", keyword: "用語カード", points: "要点カード", number: "大きな数字", bar: "棒グラフ", line: "折れ線グラフ", donut: "円グラフ",
  timeline: "年表", flow: "流れ図", compare: "比較", cycle: "循環図", illustration: "イメージ図", image: "画像", point: "ポイント", qa: "Q&A",
  summary: "まとめ", cta: "締め", chapter: "章の扉", sources: "参考資料",
  yearCompare: "年比較グラフ", // [Stage E-9] 株式情報モードのみ使う
  branch: "分岐図", histogram: "ヒストグラム", distribution: "分布（ドット）", groupedBar: "グループ棒グラフ", // [Stage E-10〜13]
  fan: "重ね描き＋レンジ", zoomLine: "年初来→直近ズーム", butterfly: "バタフライ", ddHistory: "DDの推移（暴落）", // [Stage E-16] 固定場面専用
  slide: "スライド（全画面）", // [動画パック] note記事のスライド画像
};
// [Stage E-17] 制作者がナレーションを直した記録（次回以降の台本生成に反映する）。
// fixed：実データの固定場面ごと（fixedKey→直す前の自動生成文・直した後の文・その読み上げ文）。数値は毎回変わるので、
//        次回はAIに「同じ直し方」を今回の文へ当てはめさせる（直す前と今回の文が同じなら、直した後の文をそのまま使う）。
// general：AIが作る場面の直し（モードごと、最新20件）。次回の台本生成のときにAIへ「この書き方にそろえる」例として渡す。
const LEARNED_KEY = "explainer-learned-edits-v1";
const loadLearned = () => { try { const j = JSON.parse(localStorage.getItem(LEARNED_KEY) || "null"); return j && typeof j === "object" ? { fixed: j.fixed || {}, general: j.general || {} } : { fixed: {}, general: {} }; } catch (e) { return { fixed: {}, general: {} }; } };
const saveLearned = (v) => { try { localStorage.setItem(LEARNED_KEY, JSON.stringify(v)); } catch (e) { /* 容量超過などは無視 */ } };
// fixedKeyを持たない以前の台本でも、固定場面のタイトルなら同じ場面として扱う
const FIXED_TITLES = new Set(["前提条件", "DD（ドローダウン）とは", "発生回数と深さの分布", "「谷間」の考え方", "現在の状況（年初来→直近）", "年初来の騰落日数", "DD速度センサー", "過去のDD局面との重ね描き", "DD速度センサー（分岐）", "1日で1%超下がったら", "1日下落のその後", "保有期間で変わる勝率", "最高値更新のペース", "最高値更新ペース", "暴落の歴史（DDチャート）", "現在地点からの深掘り", "現在地点からの3パターン", "長期ローリングリターン", "年初来パス比較", "将来シナリオ①", "将来シナリオ②", "将来シナリオ③", "将来シナリオ④", "将来シナリオ⑤", "将来シナリオ⑥", "将来シナリオ⑦", "類似局面サーチ", "まとめ：分かった事実", "免責事項"]);
const fixedKeyOf = (sc) => sc.fixedKey || (FIXED_TITLES.has(sc.title) ? `fixed:${sc.title}` : null);
// 取り込み元のページのConsoleで実行する1行：localStorageの中から「登録した声」の形の配列を探してクリップボードにコピーする
const PRESET_EXPORT_SNIPPET = `copy(JSON.stringify(Object.keys(localStorage).flatMap(k=>{try{const v=JSON.parse(localStorage.getItem(k));return Array.isArray(v)&&v.length&&v.every(p=>p&&typeof p.name==='string'&&typeof p.voice==='string')?v:[]}catch(e){return[]}})))`;
const LENGTH_OPTIONS = [3, 4, 5, 6, 7, 8];
// ラベル（kicker）：分数（○分で解説）は使わず、動画の種類から自動で入れる（話題を解説・速報解説・用語を解説 等。
// lib/explainer/aiScript.ts の KICKER_OPTIONS）。あとから自由に書き換えられる。
// 以前の「○分で解説」のラベルは、台本を開いたときに種類に合わせたラベルへ置き換える
const OLD_KICKER_RE = /^\d+分で解説$/;
const PROJECT_KEY = "explainer-project-v1";
const INPUT_KEY = "explainer-input-v1";
// 長尺動画作成（DDDashboard.jsx）と同じキー：スライダーのロック値を共有する
const VIDEO_SLIDER_LOCK_KEY = "video-slider-locks-v1";
const loadSliderLocks = () => { try { const v = JSON.parse(localStorage.getItem(VIDEO_SLIDER_LOCK_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } };
const saveSliderLocks = (m) => { try { localStorage.setItem(VIDEO_SLIDER_LOCK_KEY, JSON.stringify(m)); } catch (e) { /* ignore */ } };
const sliderInitValue = (key, fallback) => { const l = loadSliderLocks(); return l[key]?.locked && typeof l[key]?.value === "number" ? l[key].value : fallback; };
// 読み上げに使う文：ナレーションを直して読み上げ文が古いあいだは、通常の文をそのまま読ませる
// [Stage E-18] 読み上げる直前にも用語の読み方（MDD→さいげらくりつ、DD→げらくりつ、ATH→かこさいたかね）をそろえる
// （以前に作った台本の読み上げ文や、読み上げ文が未更新でナレーションをそのまま読む場合にも効くように）。
// 音声合成に渡す文。読み上げ文（ひらがな）は、「推進派は」→「すいしんはは」が「すいしんわわ」と読まれないよう、
// 漢字の読みの最後の「は」をカタカナにしてから渡す（lib/explainer/kanaFix.ts。画面の読み上げ文は変えない）
// 読み方辞書（lib/explainer/readingDict.ts）：読み上げ文の間違った読みを直し、ナレーションをそのまま読む場合は語を読みに置き換える
// 用語の読みの統一（DD→どろーだうん 等）のあとに、もう一度読み方辞書を当てる（制作者が直した読みを、統一の置き換えで上書きしないため）
/** ナレーション音声を同時に作る場面の数（AivisSpeech・Windowsの音声合成とも、3つ程度までは並べたほうが速い） */
const NARR_CONCURRENCY = 3;
// 音声合成に渡す文。読み上げ文（ひらがな）の長いまとまりには、助詞のあとなどに「、」を足して息継ぎを増やす
// （lib/explainer/readingPause.ts。字幕・ナレーション・画面の読み上げ文の欄は変えない）
// 読み上げ文の空白（手で直したときに入ったもの）は、音声合成が語の切れ目を取り違えるもとになるので除く。
// 読み方辞書の語の「は」（波及＝はきゅう 等）は「ハ」にして、助詞の「わ」と読まれないようにする
const ttsReading = (sc) => String(sc.reading || "").replace(/[\s\u3000]+/g, "");
// 読み上げに使う文：reading＝読み上げ文（ひらがな）／narration＝ナレーション（漢字の文）に読み方辞書を当てたもの。
// 漢字の文のほうが、音声合成が語の区切り・アクセントを決めやすく、なめらかに読む（動画パックで確認）。読み間違えた語は読み方辞書に足す
const TTS_SOURCE_KEY = "explainer-tts-source-v1";
let ttsSource = (() => { try { return localStorage.getItem(TTS_SOURCE_KEY) === "narration" ? "narration" : "reading"; } catch (e) { return "reading"; } })();
// 読み上げ文に漢字が残っているとき（ナレーションをそのまま写した等）は読み上げ文として使えないので、ナレーションに読み方辞書を当てて読む。
// 読み上げ文に英字の語（HD 等）が残っていても、読み方辞書の語なら読みに置き換えてから音声合成に渡す
// 数字の桁区切りのカンマ（2,647）は外す（音声合成が「に、ろっぴゃくよんじゅうなな」と区切って読むため）
const stripNumCommas = (s) => String(s || "").replace(/([0-9０-９])[,，](?=[0-9０-９]{3}(?![0-9０-９]))/g, "$1").replace(/([0-9０-９])[,，](?=[0-9０-９]{3}(?![0-9０-９]))/g, "$1");
const readingUsable = (sc) => !!sc.reading && !sc.readingStale && !/[一-龯々〆ヵヶ]/.test(sc.reading);
const ttsText = (sc) => addTtsPausesWithDates(ttsSource === "narration" || !readingUsable(sc) ? applyTermReadings(applyReadingDictToText(stripNumCommas(sc.narration))) : applyReadingDict(applyTermReadings(fixHaForTts(applyReadingDict(applyReadingDictToText(ttsReading(sc)), sc.narration), sc.narration, getReadingDict())), sc.narration), sc.narration);
// 声ごとの読み上げ文：Googleの声（Chirp3 等）は、ひらがなだけの文で語の切れ目を取り違えて別の音で読むことがあるため、
// 読み方辞書に登録した語の読みをカタカナにして渡す（12/18：「ていあん」が「えんいん」のように読まれた）
/** ナレーションの無い場面（動画パックの最初のサムネ）：音声を作らず、最低の秒数だけ見せる */
const silentScene = (sc) => !String(sc?.narration || "").trim();
// Googleの声（Chirp 3 HD）は1文が長すぎると音声を作らず無音になるため、長い文は読点で区切る
const ttsTextFor = (sc, voice) => (String(voice || "").startsWith("google:") ? splitLongSentences(katakanaDictWords(ttsText(sc), sc.narration || "", getReadingDict())) : ttsText(sc));
// テキスト欄の高さを中身に合わせる（スクロールバーを出さずに全文を表示する）
/** 画像ファイルを、長い辺が maxSide 以下のJPEG（base64）にする（AIに参考画像として渡すため。大きすぎる画像は送らない） */
async function imageFileToBase64Jpeg(file, maxSide = 1536) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const url = c.toDataURL("image/jpeg", 0.9);
  return { mimeType: "image/jpeg", data: url.slice(url.indexOf(",") + 1) };
}
const fitTextarea = (el) => { if (!el) return; el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; };
const katakanaToHiraganaLocal = (t) => String(t || "").replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const fmtTime = (sec) => { const s = Math.max(0, Math.round(sec || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; };
const btn = (variant = "ghost") => variant === "primary"
  ? { background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }
  : variant === "amber" ? { background: C.amber, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }
  : { background: "transparent", color: C.teal, border: `1px solid ${C.teal}66`, cursor: "pointer" };
const inputStyle = { background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.text };

function SliderLockButton({ locked, onClick }) {
  return (
    <button type="button" onClick={onClick} title={locked ? "ロック中（次回もこの値で始まります）" : "クリックでロック（次回もこの値で始まります）"} className="inline-flex items-center justify-center rounded" style={{ width: 20, height: 20, background: locked ? `${C.teal}22` : "transparent", border: `1px solid ${locked ? C.teal : C.borderSoft}`, color: locked ? C.teal : C.textMuted, cursor: "pointer", flexShrink: 0 }}>
      {locked ? <Lock size={11} /> : <Unlock size={11} />}
    </button>
  );
}
// Stage G-2：長考（台本生成等）の進行状況を、画面右下に固定表示するフローティングパネル
// （「Japan Untold Studio」の進行状況パネルを参考に見た目を近づけた。実コードは参照していない）。
function GenProgressPanel({ step, done, total, elapsedSec, onAbort }) {
  const pct = Math.round((done / Math.max(1, total)) * 100);
  return (
    <div className="fixed bottom-4 right-4 z-50 rounded-lg p-3 shadow-lg" style={{ background: C.panel, border: `1px solid ${C.border}`, width: 300, boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }}>
      <div className="flex items-center gap-2 mb-1.5">
        <span className="rounded-full animate-pulse" style={{ width: 8, height: 8, background: C.amber, flexShrink: 0 }} />
        <span className="text-[12px] font-semibold flex-1 min-w-0 truncate" style={{ color: C.text }}>生成しています…</span>
        <span className="text-[11px]" style={{ color: C.textMuted }}>{pct}%</span>
      </div>
      <div className="text-[11px] mb-1.5 leading-relaxed" style={{ color: C.textMuted }}>{step}</div>
      <div className="w-full h-1.5 rounded overflow-hidden mb-1.5" style={{ background: C.panel2 }}>
        <div className="h-full" style={{ width: `${pct}%`, background: C.teal, transition: "width .3s" }} />
      </div>
      <div className="flex items-center justify-between">
        <span className="text-[10px]" style={{ color: C.textDim }}>経過 {fmtTime(elapsedSec)}</span>
        <button onClick={onAbort} className="text-[11px] px-2 py-0.5 rounded" style={{ background: "transparent", color: C.rust, border: `1px solid ${C.rust}66`, cursor: "pointer" }}>中止</button>
      </div>
    </div>
  );
}
// [Stage G-4] 場面カードのサムネイル：画像（sc.imageId）が無い場面は、lib/explainer/visuals.tsの
// drawVisual()を直接呼んで図解（棒グラフ・折れ線・要点カード等）の静止画を小さなcanvasに描く
// （ExplainerRendererクラス＝アバター・音声込みのフル描画は使わない。図解単体の軽量な描画のみ）。
// p=1（場面の最後まで進んだ状態）で描くことで、アニメーションの途中状態ではない完成形を見せる。
// 表紙（タイトル）・章の扉に画像を付けたときは、スライドはそのままで背景に薄く敷く。それ以外は画像の場面にする
const BACKDROP_KINDS = ["title", "chapter"];
/** 声の一覧から、保存した声に当たるものを探す（AivisSpeechの声は名前の表記が違ってもスタイルIDが同じなら同じ声） */
function resolveVoiceIn(list, v) {
  if (!v || list.includes(v)) return v;
  const m = /^aivis:(\d+):/.exec(v);
  if (m) { const hit = list.find((x) => x.startsWith(`aivis:${m[1]}:`)); if (hit) return hit; }
  return v;
}
const voiceLabel = (v) => String(v || "").replace(/^aivis:\d+:/, "Aivis：").replace(/^google:ja-JP-/, "Google：").replace(/^(sapi|oc):/, "");
/** 書き出しのキャンセル（録画・保存を途中でやめた） */
const EXPORT_CANCELLED = () => Object.assign(new Error("書き出しをキャンセルしました"), { code: "EXPORT_CANCELLED" });
function SceneThumbCanvas({ sc, portrait, full = false, light = false, image = null, bg = null }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const vis = full ? (portrait ? VISUAL_SIZE.shortFull : VISUAL_SIZE.longFull) : (portrait ? VISUAL_SIZE.short : VISUAL_SIZE.long);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || 240, cssH = canvas.clientHeight || (portrait ? 206 : 150);
    canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width / vis.W, canvas.height / vis.H);
    const offX = (canvas.width - vis.W * scale) / 2, offY = (canvas.height - vis.H * scale) / 2;
    ctx.fillStyle = light ? "#ffffff" : "#0c1222"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, offX, offY);
    setVisualLight(light);
    const accent = light ? PALETTE[0] : PALETTE[(sc.chapter || 0) % PALETTE.length];
    try { drawVisual(ctx, sc, { W: vis.W, H: vis.H, p: 1, t: 1, portrait, image, bg, accent, showSource: false, light }); } catch (e) { /* 図解の描画に失敗しても一覧全体は壊さない */ }
  }, [sc.visual, sc.chapter, sc.imageFit, sc.bgFit, sc.bgOpacity, portrait, full, light, image, bg]);
  return <canvas ref={ref} style={{ width: "100%", height: "100%", display: "block", borderRadius: 4 }} />;
}
// [ライブラリピッカーのポップアップ化] 56px丸グリッドだと見えにくいという指摘を受け、画面中央に大きく
// 表示するモーダルに変更。チェックボックスで複数選択→まとめて追加できる（単押しのその場追加はしない）。
function LibraryPickerModal({ images, imageEls, selectedIds, setSelectedIds, onConfirm, onClose }) {
  const toggle = (id) => setSelectedIds((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const list = images.slice().reverse();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: "rgba(0,0,0,0.8)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-lg flex flex-col" style={{ background: C.panel, border: `1px solid ${C.border}`, width: "min(1800px, 100%)", height: "96vh", boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }}>
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${C.borderSoft}` }}>
          <div className="text-sm font-semibold" style={{ color: C.text }}>画像ライブラリから選ぶ</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: C.textMuted, cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div className="px-4 py-2 text-[11px]" style={{ color: C.textDim }}>グラフ作成ページ（/chart-studio/）で保存したスクリーンショットなど。クリックで選択・解除し、複数選べます。</div>
        <div className="flex-1 overflow-y-auto px-4 py-2">
          {list.length ? (
            <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
              {list.map((im) => {
                const checked = selectedIds.has(im.id);
                return (
                  <button key={im.id} onClick={() => toggle(im.id)} className="flex flex-col rounded overflow-hidden text-left" style={{ padding: 0, border: `2px solid ${checked ? C.teal : C.borderSoft}`, background: C.panel2, cursor: "pointer" }}>
                    <div className="relative" style={{ width: "100%", aspectRatio: "16 / 9", background: C.panel }}>
                      {imageEls[im.id] && <img src={imageEls[im.id].src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
                      <div className="absolute top-1 right-1 rounded-full flex items-center justify-center" style={{ width: 18, height: 18, background: checked ? C.teal : "rgba(0,0,0,0.5)", border: `1px solid ${checked ? C.teal : "rgba(255,255,255,0.5)"}` }}>
                        {checked && <Check size={12} style={{ color: C.bg }} />}
                      </div>
                    </div>
                    <div className="px-1.5 py-1 text-[10px] leading-snug" style={{ color: C.textMuted, minHeight: 28 }}>{im.caption || im.name}</div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-[11px] py-6 text-center" style={{ color: C.textDim }}>まだ画像ライブラリに何もありません。グラフ作成ページでスクリーンショットを保存すると、ここに出てきます。</div>
          )}
        </div>
        <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
          <span className="text-[11px]" style={{ color: C.textDim }}>{selectedIds.size}枚選択中</span>
          <div className="flex gap-2">
            <button onClick={onClose} className="text-[11px] px-3 py-1.5 rounded" style={{ ...btn(), color: C.textMuted, borderColor: C.borderSoft }}>やめる</button>
            <button onClick={onConfirm} disabled={!selectedIds.size} className="text-[11px] px-3 py-1.5 rounded" style={{ ...btn("primary"), opacity: selectedIds.size ? 1 : 0.5 }}>選択した画像を追加（{selectedIds.size}件）</button>
          </div>
        </div>
      </div>
    </div>
  );
}
function Section({ title, right, children, collapsible = false, defaultOpen = true }) {
  // collapsible=true のときは見出しの▼/▶で本文を開閉する（既定の開閉はdefaultOpen）
  const [open, setOpen] = useState(defaultOpen);
  const shown = !collapsible || open;
  return (
    <div>
      <div className={`flex items-center justify-between ${shown ? "mb-1.5" : ""} gap-2`}>
        {collapsible ? (
          <button onClick={() => setOpen((v) => !v)} className="text-[11px] font-semibold flex items-center gap-1 text-left" style={{ color: C.textMuted, background: "none", border: "none", cursor: "pointer", padding: 0 }} aria-expanded={open}>
            <span style={{ display: "inline-block", width: 10 }}>{open ? "▼" : "▶"}</span>{title}
          </button>
        ) : (
          <div className="text-[11px] font-semibold" style={{ color: C.textMuted }}>{title}</div>
        )}
        {shown && right}
      </div>
      {shown && children}
    </div>
  );
}
function copyText(t) { try { navigator.clipboard.writeText(t); } catch (e) { /* ignore */ } }

// 図解の項目を「見出し｜数値｜説明｜アイコン」の行で編集する
const itemsToText = (items) => items.map((it) => [it.label, it.value, it.text.replace(/\n/g, "／"), it.icon].join("｜")).join("\n");
const textToItems = (s) => s.split("\n").map((ln) => ln.trim()).filter(Boolean).map((ln) => { const [label = "", value = "", text = "", icon = "bulb"] = ln.split(/[｜|]/); return { label: label.trim(), value: value.trim(), text: text.trim().replace(/／/g, "\n"), icon: icon.trim() }; });

// 台本が無いときの場面一覧。毎回 [] を作ると、場面一覧に依存する効果（長さのリセット等）が描画のたびに動き、
// 「Maximum update depth exceeded」の無限ループになるため、同じ配列を使い回す
const NO_SCENES = [];

// 自動ドラフトをこのページ読み込みの中で動かしているか（開発時のReact StrictModeで効果が2回呼ばれても、二重に動かさない）
let autoDraftLoopStarted = false;

export default function ExplainerStudio() {
  // ---------------- 入力（テーマ・参考情報） ----------------
  const saved0 = useMemo(() => { try { return JSON.parse(localStorage.getItem(INPUT_KEY) || "null"); } catch (e) { return null; } }, []);
  const [topic, setTopic] = useState(saved0?.topic ?? "");
  const [mode, setMode] = useState(saved0?.mode && saved0.mode !== "weekly" ? saved0.mode : "news"); // 週次レポートは廃止（以前の選択はニュースに戻す）
  const [audience, setAudience] = useState(saved0?.audience ?? "beginner");
  const [targetMinutes, setTargetMinutes] = useState(Math.min(8, Math.max(3, saved0?.targetMinutes ?? 5)));
  const [extraInstruction, setExtraInstruction] = useState(saved0?.extraInstruction ?? "");
  const [refs, setRefs] = useState(() => (saved0?.refs ?? []).filter((r) => r.kind !== "pdf" && r.kind !== "csv" && r.kind !== "image"));
  useEffect(() => {
    // PDF・CSV・スクショは容量が大きいため保存しない（テキストとURLの本文は保存して次回も使える）
    const keep = refs.filter((r) => r.kind !== "pdf" && r.kind !== "csv" && r.kind !== "image").map((r) => (r.kind === "url" ? { ...r, pdfBase64: undefined, status: r.pdfBase64 ? "pending" : r.status } : r));
    try { localStorage.setItem(INPUT_KEY, JSON.stringify({ topic, mode, audience, targetMinutes, extraInstruction, refs: keep })); } catch (e) { /* 容量超過などは無視 */ }
  }, [topic, mode, audience, targetMinutes, extraInstruction, refs]);

  const [refTextOpen, setRefTextOpen] = useState(false);
  const [refImgLibOpen, setRefImgLibOpen] = useState(false); // 参考情報「スクショを追加」の、画像ライブラリから選ぶポップアップの開閉
  const [libSelectedIds, setLibSelectedIds] = useState(() => new Set()); // ライブラリピッカー内での複数選択（ポップアップを開くたびにリセット）
  const [expandedRefId, setExpandedRefId] = useState(null); // 参考情報（テキスト）の本文をその場で確認する
  const [selectedRefIds, setSelectedRefIds] = useState(() => new Set()); // 参考情報のチェックボックス選択（まとめて削除・必須設定・サイトを開く用）
  const toggleRefSelected = (id) => setSelectedRefIds((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const [refTextTitle, setRefTextTitle] = useState("");
  const [refTextBody, setRefTextBody] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [inputOpen, setInputOpen] = useState(true);
  const [chaptersOpen, setChaptersOpen] = useState(false); // [Stage E-11] 章タイトルは既定で折りたたみ
  // [Stage E-6] 株式情報モード：データソースを選ぶ操作は廃止し、ダッシュボードが持つS&P500・SOXLのデータを
  // 常に背景で読み込んでおき（UIには出さない）、シナリオに応じてAIが必要な銘柄のキーだけを選んで使う
  // （lib/explainer/stockCatalog.tsのmergeStockCatalogsで1つに統合してgenInput()が渡す）。
  const [stockSnapshots, setStockSnapshots] = useState({ SP500: null, SOXL: null });
  // [Stage E-16] モックアップ25枚のシート（年初来ズーム・騰落日数・暴落の歴史・将来シナリオ等）は、ダッシュボードが書き出す
  // S&P500の日次終値（price-series:VOO）からこの画面で計算する（lib/sp500Sheets.ts）。
  const [sp500Points, setSp500Points] = useState(null);
  useEffect(() => {
    if (mode !== "stock" && mode !== "sp500") return;
    ["SP500", "SOXL"].forEach((src) => {
      storage.get(`stock-catalog:${src}`).then((res) => {
        if (res?.value) { try { setStockSnapshots((p) => ({ ...p, [src]: JSON.parse(res.value) })); } catch (e) { /* 読めなければそのまま無視（キーが使えないだけ） */ } }
      }).catch(() => {});
    });
    storage.get("price-series:VOO").then((res) => {
      if (res?.value) { try { const j = JSON.parse(res.value); if (Array.isArray(j?.points)) setSp500Points(j.points); } catch (e) { /* 読めなければシートの場面を省くだけ */ } }
    }).catch(() => {});
  }, [mode]);
  const sp500Sheets = useMemo(() => { try { return sp500Points?.length ? computeSp500Sheets(sp500Points) : null; } catch (e) { return null; } }, [sp500Points]);
  // シートはS&P500のデータなので、主に使う銘柄がS&P500のときだけ渡す
  const sheetInputFor = (snap) => (snap && /S&P500|SP500/.test(String(snap.instrumentLabel ?? "")) && sp500Sheets ? { sheets: sp500Sheets, points: sp500Points } : null);
  // 「株式情報」「S&P500」ボタンを押した瞬間、テーマ欄が空、または自動入力の既定文言のまま（別のボタンや
  // 前回保存分で入った日付入りの既定文言を含む）なら、その場で米国東部時間の「今日」入りの既定文言に入れ替える。
  // 自分で書き換えたテーマはそのまま残す（消去・書き換えは自由）。
  const AUTO_TOPIC_PATTERNS = [
    /^\d{4}年\d{1,2}月\d{1,2}日$/, // 株式情報の既定
    /^S&P500の最新の値動き（\d{4}年\d{1,2}月\d{1,2}日時点）$/, // S&P500の旧既定
    /^S&P500[ 　]最新分析（\d{4}\.\d{2}\.\d{2}）$/, // S&P500の既定
  ];
  const isAutoTopic = (t) => !t.trim() || AUTO_TOPIC_PATTERNS.some((re) => re.test(t.trim()));
  const defaultTopicFor = (k) => {
    const [y, m, dd] = easternStamp(new Date()).slice(0, 10).split("-");
    if (k === "stock") return `${y}年${Number(m)}月${Number(dd)}日`;
    if (k === "sp500") return `S&P500　最新分析（${y}.${m}.${dd}）`;
    return null;
  };
  const handleModeClick = (k) => {
    setMode(k);
    const def = defaultTopicFor(k);
    if (def && isAutoTopic(topic)) setTopic(def);
  };
  // 画面を開いた時点で前回のモード（株式情報／S&P500）が復元され、テーマ欄が既定文言のまま（別モードの既定や
  // 前日の日付を含む）なら、ボタンを押し直さなくても今日の日付入りの既定文言に揃える。
  useEffect(() => {
    const def = defaultTopicFor(mode);
    if (def && isAutoTopic(topic) && topic !== def) setTopic(def);
    // 初回表示時のみ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // スライドへの画像の自動挿入：画像を入れる場面の割合（imgShare）と、そのうちAI生成の割合（imgAiShare。残りは
  // 著作権フリーの写真素材を日本文化動画アプリと同じ方法で検索し、AIが画像を見て場面に合うものを選ぶ）。設定は記憶する
  const IMG_AUTO_KEY = "explainer-image-auto-v1";
  const imgAuto0 = useMemo(() => { try { return JSON.parse(localStorage.getItem(IMG_AUTO_KEY) || "null") || {}; } catch { return {}; } }, []);
  const [imgAutoEnabled, setImgAutoEnabled] = useState(!!imgAuto0.enabled);
  const [imgShare, setImgShare] = useState(typeof imgAuto0.share === "number" ? imgAuto0.share : 0.4);
  const [imgAiShare, setImgAiShare] = useState(typeof imgAuto0.aiShare === "number" ? imgAuto0.aiShare : 0.3);
  // 背景ありスライドの割合（章の扉・参考資料を除いた全スライドのうち、フリー素材の写真を背景に敷くスライド）。画像＋背景あり＋スライドのみ＝100%
  const [bgShare, setBgShare] = useState(typeof imgAuto0.bgShare === "number" ? imgAuto0.bgShare : 0.3);
  useEffect(() => { try { localStorage.setItem(IMG_AUTO_KEY, JSON.stringify({ enabled: imgAutoEnabled, share: imgShare, aiShare: imgAiShare, bgShare })); } catch { /* ignore */ } }, [imgAutoEnabled, imgShare, imgAiShare, bgShare]);
  // 画風・表現の自由記述リクエスト（例：「写真のようなリアルな画像で」）。場面ごとのimagePromptに追記して使う
  const [imageStyleHint, setImageStyleHint] = useState("写真のようなリアルな画像でニュースの途中の映像の画角にしてください。");
  const [reuseImagesEnabled, setReuseImagesEnabled] = useState(true); // 前回の台本で場面に付いていた画像を、作り直し時に再利用する（画像生成の課金を抑える）
  const withStyleHint = (prompt, hint) => {
    const h = (hint || "").trim();
    return h ? `${prompt}\n追加の指示（画風・表現について。ユーザー自身の希望）: ${h}` : prompt;
  };

  const addTextRef = () => {
    if (!refTextBody.trim()) return;
    setRefs((p) => [...p, { id: newRefId(), kind: "text", title: refTextTitle.trim() || `テキスト${p.filter((r) => r.kind === "text").length + 1}`, text: refTextBody }]);
    setRefTextBody(""); setRefTextTitle(""); setRefTextOpen(false);
  };
  const loadUrl = async (id, url) => {
    setRefs((p) => p.map((r) => (r.id === id ? { ...r, status: "pending", error: undefined } : r)));
    try {
      const got = await fetchUrlReference(url);
      setRefs((p) => p.map((r) => (r.id === id ? { ...r, status: "ok", title: got.title, text: got.text, pdfBase64: got.pdfBase64, note: got.note } : r)));
    } catch (e) {
      setRefs((p) => p.map((r) => (r.id === id ? { ...r, status: "error", error: e?.message || String(e) } : r)));
    }
  };
  const addUrls = () => {
    const urls = urlInput.split(/\s+/).map((s) => s.trim()).filter((s) => /^https?:\/\//i.test(s));
    if (!urls.length) return;
    const items = urls.map((url) => ({ id: newRefId(), kind: "url", url, title: url, text: "", status: "pending" }));
    setRefs((p) => [...p, ...items]);
    setUrlInput("");
    items.forEach((it) => loadUrl(it.id, it.url));
  };
  // 前回保存したURL（PDFは保存しないため再取得が必要）を、開いたときに読み直す
  useEffect(() => { refs.filter((r) => r.kind === "url" && r.status === "pending").forEach((r) => loadUrl(r.id, r.url)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const addPdfs = async (files) => {
    for (const f of Array.from(files || [])) {
      if (!(f.type === "application/pdf" || /\.pdf$/i.test(f.name))) { alert(`PDFではありません：${f.name}`); continue; }
      if (f.size > MAX_PDF_BYTES) { alert(`PDFが大きすぎます（30MBまで）：${f.name}`); continue; }
      const base64 = await fileToBase64(f);
      setRefs((p) => [...p, { id: newRefId(), kind: "pdf", title: f.name.replace(/\.pdf$/i, ""), base64, sizeBytes: f.size }]);
    }
  };
  // [Stage E-6] 株式情報モード：ダッシュボードが持たない企業のCSV（Date/Close列、lib/csvPrice.tsと同じ形式）を
  // 参考情報として追加する（URL・PDF・スクショと同じ「追加」操作。複数社分を追加でき、置き換えない）。
  // 企業名はファイル名から取る（必要なら別のファイル名で読み込み直せば変更できる）。
  const addStockCsv = (files) => {
    for (const f of Array.from(files || [])) {
      if (!(/\.csv$/i.test(f.name) || f.type === "text/csv")) { alert(`CSVファイルではありません：${f.name}`); continue; }
      const reader = new FileReader();
      reader.onload = (ev) => {
        const text = String(ev.target.result);
        const rows = parseStooqCSV(text);
        if (!rows.length) { alert(`Date/Close列が見つかりませんでした：${f.name}`); return; }
        setRefs((p) => [...p, { id: newRefId(), kind: "csv", title: f.name.replace(/\.csv$/i, ""), text, sizeBytes: f.size }]);
      };
      reader.onerror = () => alert(`CSVを読み込めませんでした：${f.name}`);
      reader.readAsText(f);
    }
  };
  const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
  // [Stage E-3] ニュース・株式情報どちらのモードでも使えるスクリーンショット参照の追加
  const addScreenshot = async (file) => {
    if (!/^image\//.test(file.type)) { alert(`画像ファイルではありません：${file.name}`); return; }
    if (file.size > MAX_IMAGE_BYTES) { alert(`画像が大きすぎます（8MBまで）：${file.name}`); return; }
    const base64 = await fileToBase64(file);
    setRefs((p) => [...p, { id: newRefId(), kind: "image", title: file.name, base64, mediaType: file.type, sizeBytes: file.size }]);
  };
  // グラフ作成ページ（/chart-studio/）で保存したスクリーンショット等、画像ライブラリ（IndexedDB）に
  // 既にある画像を、ファイル選択なしでそのまま参考情報として追加する（listImages()はIndexedDBを都度読むため、
  // 直前に別タブで保存したものもrefreshImages()を挟めばすぐに反映される）。
  // [複数選択対応] 一度に複数枚まとめて追加できる。titleにはグラフ作成ページが自動で付けたcaption（どの銘柄・
  // どんなグラフかの説明）があればそれを使う（無ければファイル名）。これが参考情報としてAIに渡るテキストになり、
  // 「スクショの情報を把握できるか」という問いへの回答＝画像に説明を持たせて文章として一緒に渡す、という仕組み。
  const addScreenshotsFromLibrary = async (ims) => {
    if (!ims.length) return;
    const tooBig = [];
    const added = [];
    for (const im of ims) {
      if (im.blob.size > MAX_IMAGE_BYTES) { tooBig.push(im.name); continue; }
      try {
        const base64 = await fileToBase64(im.blob);
        added.push({ id: newRefId(), kind: "image", title: im.caption || im.name, base64, mediaType: im.blob.type || "image/png", sizeBytes: im.blob.size, libraryId: im.id });
      } catch (e) { tooBig.push(im.name); }
    }
    if (added.length) setRefs((p) => [...p, ...added]);
    if (tooBig.length) alert(`以下の画像は追加できませんでした（8MBまで、または読み込みエラー）：${tooBig.join("、")}`);
    setRefImgLibOpen(false);
    setLibSelectedIds(new Set());
  };
  // テーマから、Claude（Web検索）とGemini（Google検索）にまとめて参考情報を探させる。
  // 何度でも押せる（見つかったURLの中身が合わなければ削除して、もう一度押せば別の候補に入れ替わる）。
  const [researchBusy, setResearchBusy] = useState(false);
  const [researchError, setResearchError] = useState("");
  // [Stage E-8] 検索内容をテーマ本文と分けて指定したい場合の、AI検索専用プロンプト（任意）。
  // 空欄ならテーマをそのまま検索クエリとして使う（従来通りの挙動）。
  const [researchPrompt, setResearchPrompt] = useState("");
  const researchAbortRef = useRef(null);
  const runResearch = async () => {
    const t = topic.trim(), fp = researchPrompt.trim();
    // テーマが入力されていれば常に主軸とし、検索プロンプトは「テーマに加えてどこに注目するか」の
    // 観点として別送りする（サーバー側でテーマと組み合わせて検索するよう明示的に指示する。
    // クライアント側で1本の文字列に結合すると、検索プロンプトの語句だけが単独で検索され、
    // テーマと無関係な結果が混ざることがあったため）。テーマが空なら検索プロンプトをテーマ扱いにする。
    const reqTopic = t || fp, reqFocus = t ? fp : "";
    if (!reqTopic) { setResearchError("先にテーマ（ニュースやキーワード）、または検索プロンプトを入力してください。"); return; }
    setResearchBusy(true); setResearchError("");
    const ac = new AbortController(); researchAbortRef.current = ac;
    try {
      const r = await researchTopic(reqTopic, reqFocus, ac.signal);
      const existingUrls = new Set(refs.filter((x) => x.kind === "url").map((x) => x.url));
      const combined = [];
      [...r.claude.urls, ...r.gemini.urls].forEach((u) => {
        if (combined.length >= 5) return;
        if (existingUrls.has(u.url) || combined.some((x) => x.url === u.url)) return;
        combined.push(u);
      });
      const newUrlRefs = combined.map((u) => ({ id: newRefId(), kind: "url", url: u.url, title: u.title || u.url, text: "", status: "pending" }));
      const newTextRefs = [];
      if (r.gemini.text.trim()) newTextRefs.push({ id: newRefId(), kind: "text", title: "Gemini", text: r.gemini.text.trim() });
      if (r.claude.text.trim()) newTextRefs.push({ id: newRefId(), kind: "text", title: "Claude", text: r.claude.text.trim() });
      if (newUrlRefs.length || newTextRefs.length) setRefs((p) => [...p, ...newUrlRefs, ...newTextRefs]);
      newUrlRefs.forEach((it) => loadUrl(it.id, it.url));
      const errs = [r.claude.error, r.gemini.error].filter(Boolean);
      if (errs.length) setResearchError(errs.join(" / "));
      else if (!newUrlRefs.length && !newTextRefs.length) setResearchError("新しい参考情報が見つかりませんでした（すでに追加済みかもしれません）。もう一度お試しください。");
    } catch (e) {
      setResearchError(e instanceof AiClientError ? e.message : e?.message || String(e));
    } finally {
      setResearchBusy(false); researchAbortRef.current = null;
    }
  };

  // ---------------- ニュース／キーワードを探す（最新の報道から候補を10件出し、選んだら台本まで作る） ----------------
  // 探した候補の一覧は、次に「探す」を押すか「削除」を押すまで残す（台本を作ったあと・画面を開き直したあとも）
  const CAND_KEY = "explainer-candidates-v1";
  const [cand, setCand] = useState(() => {
    const empty = { kind: null, busy: false, items: [], error: "", picked: "", past: [], reserved: {}, msg: "" };
    try { const v = JSON.parse(localStorage.getItem(CAND_KEY) || "null"); if (v && Array.isArray(v.items) && v.items.length) return { ...empty, kind: v.kind, items: v.items, picked: v.picked || "", past: v.past || [], reserved: v.reserved || {} }; } catch (e) { /* ignore */ }
    return empty;
  });
  useEffect(() => {
    if (cand.busy) return;
    try {
      if (cand.items.length) localStorage.setItem(CAND_KEY, JSON.stringify({ kind: cand.kind, items: cand.items, picked: cand.picked, past: cand.past.slice(-300), reserved: cand.reserved, at: Date.now() }));
      else localStorage.removeItem(CAND_KEY);
    } catch (e) { /* ignore */ }
  }, [cand.items, cand.kind, cand.picked, cand.past, cand.reserved, cand.busy]);
  const [candFold, setCandFold] = useState(false); // 候補の一覧を畳む（▶）
  const clearCandidates = () => { if (!confirm("候補の一覧（残り）を削除しますか？（予約済み・作成済みのテーマはそのままです）")) return; setCand((c) => ({ ...c, kind: null, items: [], error: "", picked: "", msg: "" })); };
  const [draftReloadKey, setDraftReloadKey] = useState(0); // 予約を足したら、自動ドラフトの欄を読み直す
  const [candRun, setCandRun] = useState(""); // 候補から作っている段階（参考情報の検索・URLの読み込み）
  const candNoteRef = useRef("");
  const candKindOf = (m) => (m === "keyword" ? "keyword" : "news");
  const findCandidates = async () => {
    const kind = candKindOf(mode);
    setCandFold(false);
    setCand((c) => ({ kind, busy: true, items: [], error: "", picked: "", past: c.past, reserved: {}, msg: "" }));
    try {
      // 過去に動画にしたテーマ（作成済み）はなるべく候補に出さない。それでも出てきたものは「作成済み」として選べなくする（記録が読めなくても探す）
      let exclude = [], past = [], reserved = {};
      try {
        const st0 = await getDraftState();
        for (const k of st0.schedule?.keywords || []) reserved[k.theme] = k.urgent ? "now" : "tomorrow";
        const hist = st0.history;
        const h = Array.isArray(hist) ? hist : [];
        exclude = h.slice(-80).map((x) => x.theme).filter(Boolean);
        past = [...h.map((x) => x.theme), ...h.map((x) => x.title)].filter(Boolean);
      } catch (e) { /* 無視 */ }
      const r = await findThemeCandidates(kind, 10, exclude);
      const items = Array.isArray(r?.items) ? r.items.filter((x) => x && x.theme) : [];
      setCand((c) => ({ kind, busy: false, items, error: items.length ? "" : "直近（数日以内）に報道された候補を確認できませんでした。少し時間をおいて、もう一度お試しください。", picked: "", past: [...new Set([...past, ...c.past])], reserved, msg: "" }));
    } catch (e) {
      const m = e?.message || String(e);
      const error = /Failed to fetch|NetworkError|Load failed/i.test(m) ? "ローカルAIサーバー（http://localhost:4100）に接続できません。start-dd-dashboard で起動してください。"
        : /unknown action/.test(m) ? "ローカルAIサーバーが古いままです。start-dd-dashboard で起動し直してください。"
        : `候補を探せませんでした：${m}`;
      setCand((c) => ({ kind, busy: false, items: [], error, picked: "", past: c.past, reserved: c.reserved, msg: "" }));
    }
  };
  // 選んだ候補を「今の話題」として作るための追加の指示（追加の指示が空のとき、または前回の候補の指示のままのときだけ入れる）
  const candidateNote = (it, kind) => {
    const d = new Date();
    const today = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
    const on = it.date ? `${it.date.replace(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})$/, "$1年$2月$3日")}ごろの報道` : "直近の報道";
    const sum = String(it.summary || "").trim().replace(/[。．.]$/, "");
    return kind === "keyword"
      ? `今話題の理由（${on}）：${sum || "直近のニュースで話題"}。用語の意味・仕組みの解説に加えて、この最新の動きと結びつけて説明する。`
      : `${today}時点で話題のニュース（${on}）として作る。${sum ? `概要：${sum}。` : ""}冒頭で今何が起きているかを示し、直近の出来事→背景・経緯→今後の見通し・注目点の順を基本にする。`;
  };
  const isMadeCandidate = (it) => isSimilarTheme(it.theme, cand.past);
  // 候補を予約する：when="now"＝すぐ作成（10分ごとの予約チェックで、裏で台本と画像まで作って下書きに保存）、"tomorrow"＝翌朝の自動生成で作る
  const reserveCandidate = async (it, when) => {
    const kind = cand.kind || candKindOf(mode);
    const note = candidateNote(it, kind) + (when === "tomorrow" ? "予約したあとに作るので、作成する時点の最新の状況も調べて反映する。" : "");
    try {
      const st = await getDraftState();
      const kw = Array.isArray(st.schedule?.keywords) ? st.schedule.keywords : [];
      if (!kw.some((k) => k.theme === it.theme)) {
        await saveDraftSchedule({ ...st.schedule, keywords: [...kw, { theme: it.theme, mode: kind, note, ...(when === "now" ? { urgent: true } : {}) }] }, false);
      }
      const ahead = kw.filter((k) => (when === "now" ? k.urgent : !k.urgent)).length;
      // 「すぐ作成」は、10分ごとの予約チェックを待たずに、その場で裏の作成を始める（作成中なら、終わったあと続けて作る）
      let kick = null;
      if (when === "now") kick = await startUrgentDrafts().catch(() => null);
      const msg = when === "now"
        ? `「${it.theme}」を、すぐ作成の予約に入れました。${kick?.started ? "今から裏で台本と画像まで作り" : kick?.running ? "いま作成中の動画ができたら続けて作り" : "10分以内に裏で作成を始め"}、「自動ドラフト」の下書きに保存します（進み具合は「自動ドラフト」の欄に出ます。この画面の作業はそのまま続けられます）。`
        : `「${it.theme}」を、明日の朝（${st.schedule?.time || "03:30"}）の自動生成に予約しました。${st.schedule?.enabled ? "" : "※自動生成がオフになっています。「自動ドラフト」の欄でオンにしてください。"}${ahead >= (st.schedule?.count || 1) ? `※先に予約されたテーマが${ahead}件あるため、1日${st.schedule?.count || 1}本ずつ順番に作ります。` : ""}`;
      setCand((c) => ({ ...c, reserved: { ...c.reserved, [it.theme]: when }, msg }));
      setDraftReloadKey((k) => k + 1);
    } catch (e) {
      setCand((c) => ({ ...c, msg: `予約できませんでした：${e?.message || e}（ローカルAIサーバーが起動しているか確認してください）` }));
    }
  };
  const pickCandidate = async (it) => {
    if (genBusy || candRun || isMadeCandidate(it)) return;
    const kind = cand.kind || candKindOf(mode);
    if (project && !confirm(`いまの台本を閉じて、「${it.theme}」の台本を新しく作ります。よろしいですか？（現在の台本は「台本を保存」で残せます）`)) return;
    const note = candidateNote(it, kind);
    const prevNote = candNoteRef.current;
    candNoteRef.current = note;
    setCand((c) => ({ ...c, picked: it.theme }));
    setMode(kind); setTopic(it.theme); setRefs([]);
    setExtraInstruction((cur) => (!cur.trim() || cur === prevNote ? note : cur));
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    try {
      setCandRun(`「${it.theme}」の参考情報をWebで集めています…`);
      for (let i = 0; i < 30 && latestRef.current.topic !== it.theme; i++) await sleep(100);
      await sleep(200);
      await latestRef.current.runResearch();
      setCandRun("参考URLを読み込んでいます…");
      // 検索で見つかったURL（最大5件）が一覧に入るのを待ってから、読み込みが終わるのを待つ（最大90秒）。
      // 以前はすぐに次へ進んでいたため、読み込み中のURLを「読み込めなかった」として外し、参考情報がGemini・Claudeの要約だけになっていた
      await sleep(800);
      for (let i = 0; i < 90 && latestRef.current.refs.some((r) => r.kind === "url" && r.status === "pending"); i++) await sleep(1000);
      // 読み込めなかったURLは外す（台本の作成を止めないように）
      setRefs((rs) => rs.filter((r) => !(r.kind === "url" && r.status !== "ok" && !r.text)));
      await sleep(300);
      setCandRun("");
      await latestRef.current.handleGenerate(undefined, { skipConfirm: true });
      // 作れたら、この一覧でも「作成済み」にする
      await sleep(300);
      if (!lastGenErrorRef.current && latestRef.current.project) setCand((c) => ({ ...c, past: [...c.past, it.theme] }));
    } finally {
      setCandRun("");
    }
  };

  // ---------------- プロジェクト（台本） ----------------
  const [project, setProject] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem(PROJECT_KEY) || "null");
      if (!v || v.version !== 1) return null;
      if (OLD_KICKER_RE.test((v.kicker || "").trim())) v.kicker = defaultKicker(v.mode);
      // 「参考資料を動画に入れる」がオフなら、以前の台本に入っている参考資料の場面を外す
      if (localStorage.getItem("explainer-sources-in-video-v1") !== "1") v.longScenes = v.longScenes.filter((s) => s.visual.kind !== "sources");
      return v;
    } catch (e) { return null; }
  });
  useEffect(() => { if (project) { try { localStorage.setItem(PROJECT_KEY, JSON.stringify(project)); } catch (e) { /* ignore */ } } }, [project]);
  useEffect(() => { if (project) setInputOpen(false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const [format, setFormat] = useState("long");
  // 週次レポート（年100万円投資で1億円を目指すチャンネル）は、人物を出さずに画面いっぱいに情報を出し、色も解説動画と変える
  const fullLayout = project?.mode === "weekly"; // 週次レポートは廃止（別機能にする）。以前に作った週次の台本を開いたときだけ、その見た目で描く
  // アバター（人物）の表示。オフ＝人物を出さず、スライドを画面いっぱいに表示する（配色は解説動画のまま）。
  // 台本ごとに持つ（project.avatar === false でオフ）。新しく作る台本・予約の自動生成は、最後に選んだ設定（既定）で作る
  const [avatarDefault, setAvatarDefault] = useState(() => { try { return localStorage.getItem("explainer-avatar-on-v1") !== "0"; } catch (e) { return true; } });
  const avatarDefaultRef = useRef(avatarDefault);
  const avatarOn = project ? project.avatar !== false : avatarDefault;
  const wideLayout = fullLayout || !avatarOn; // スライドを画面いっぱいに出す配置
  const [avatarSyncMsg, setAvatarSyncMsg] = useState("");
  const scenes = project ? (format === "long" ? project.longScenes : project.shortScenes) : NO_SCENES;
  const setScenes = (fn) => setProject((p) => {
    if (!p) return p;
    const key = format === "long" ? "longScenes" : "shortScenes";
    const next = typeof fn === "function" ? fn(p[key]) : fn;
    return { ...p, [key]: next };
  });
  const patchScene = (id, patch) => setScenes((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const patchVisual = (id, patch) => setScenes((list) => list.map((s) => (s.id === id ? { ...s, visual: { ...s.visual, ...patch } } : s)));

  const [genBusy, setGenBusy] = useState(false);
  const [genProgress, setGenProgress] = useState(null);
  // Stage G-2：右下の進行状況パネル用の経過時間。genBusyがtrueになった瞬間から1秒ごとに数える。
  const genStartRef = useRef(0);
  const [genElapsedSec, setGenElapsedSec] = useState(0);
  useEffect(() => {
    if (!genBusy) { setGenElapsedSec(0); return; }
    genStartRef.current = Date.now();
    setGenElapsedSec(0);
    const t = setInterval(() => setGenElapsedSec(Math.floor((Date.now() - genStartRef.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, [genBusy]);
  const [genError, setGenError] = useState("");
  const abortRef = useRef(null);
  // Stage F-4：平日朝の自動実行（scripts/auto-run.mjsが開く ?autorun=1&mode=preview|video&run=<id>）用。
  // autorunRefが非nullの間だけ、handleExport()は保存先フォルダの選択ダイアログを使わずtts-server経由で
  // サーバー側へ直接保存する。lastGenErrorRef／lastExportErrorRefは、handleGenerate／handleExportが
  // 内部でcatchしてalertするだけ（例外を再throwしない）既存の作りのまま、自動実行側が成否を判定できるように
  // 追加した「最後のエラー」の記録（手動操作時の挙動は変えない）。
  const autorunRef = useRef(null);
  const lastGenErrorRef = useRef(null);
  const lastExportErrorRef = useRef(null);
  // [Stage E-6] 「株式情報」モードのときだけ、実データのカタログ（StockCatalog）を生成入力に含める。
  // ダッシュボードのS&P500・SOXL（背景で読み込み済み）と、参考情報に追加したCSV各社分をすべて統合し、
  // シナリオに応じてAIが必要な銘柄のキーだけを選べるようにする（データソースを選ばせる操作は廃止）。
  // これにより台本生成側（lib/explainer/aiScript.ts）がdataKey/seriesKeyで実数を解決できる（AIの創作値を禁止する仕組み）。
  // [Stage E-9] 図解の内容パネルの年比較グラフ（yearCompare）用の系列選択UIからも同じ統合カタログを参照したいので、
  // genInput()内だけのローカル変数ではなくuseMemoに切り出す（AI生成・手動選択で同じデータソースを共用する）。
  const stockOverlayCatalog = useMemo(() => {
    const catalogs = [stockSnapshots.SP500 && buildStockCatalogFromSnapshot(stockSnapshots.SP500), stockSnapshots.SOXL && buildStockCatalogFromSnapshot(stockSnapshots.SOXL)];
    for (const r of refs) {
      if (r.kind !== "csv") continue;
      const rows = parseStooqCSV(r.text);
      if (rows.length) catalogs.push(buildStockCatalogFromCsv(r.title, rows));
    }
    return mergeStockCatalogs(catalogs);
  }, [stockSnapshots, refs]);
  // [Stage G-?]「S&P500」モード専用：SOXLや参考CSVは混ぜず、ダッシュボードのS&P500データだけで
  // 常に最新の情報を基に生成できるようにする（テーマ・参考情報の手入力を不要にする）。
  const sp500OnlyCatalog = useMemo(() => mergeStockCatalogs([stockSnapshots.SP500 && buildStockCatalogFromSnapshot(stockSnapshots.SP500)]), [stockSnapshots]);
  const genInput = (minutes = targetMinutes) => {
    let stockCatalog;
    if (mode === "stock" && (Object.keys(stockOverlayCatalog.scalars).length || Object.keys(stockOverlayCatalog.series).length)) {
      stockCatalog = stockOverlayCatalog;
    } else if (mode === "sp500" && (Object.keys(sp500OnlyCatalog.scalars).length || Object.keys(sp500OnlyCatalog.series).length)) {
      stockCatalog = sp500OnlyCatalog;
    }
    // [Stage E-15] 株式情報・S&P500モード：保有データの期間（「数十年」等の曖昧な表現の禁止に使う）と、
    // アプリが本編に挿入する実データの固定章（AIの場面数の予算から差し引く）をAIに伝える。
    let dataExtra = {};
    if (mode === "stock" || mode === "sp500") {
      const snap = primaryStockSnapshot();
      const label = snap?.instrumentLabel ?? "S&P500";
      const fixed = buildFixedDataChapters(snap, label, sheetInputFor(snap));
      const period = dataPeriodOf(snap);
      dataExtra = {
        dataPeriodNote: dataPeriodNoteOf(snap, label) ?? undefined,
        dataYears: period?.years,
        reservedScenes: fixed.reduce((a, c) => a + c.scenes.length + 1, 0),
        ...(mode === "sp500" && fixed.length ? { fixedBodyNote: fixedChaptersNote(fixed) } : {}),
      };
    }
    const extra = extraInstruction;
    return { topic: topic.trim(), mode, audience, targetMinutes: minutes, extraInstruction: extra, refBlocks: referenceBlocks(refs), today: todayStr(), speechRate: rate, imageShare: imgAutoEnabled ? imgShare : 0, stockCatalog, requiredRefNotes: requiredRefNotes(refs), learnedEdits: (learned.general[mode] || []).map((x) => ({ before: x.before, after: x.after })), ...dataExtra };
  };
  // 株式情報モードはS&P500を優先（無ければSOXL）、S&P500モードはS&P500のみ
  function primaryStockSnapshot() { return mode === "sp500" ? stockSnapshots.SP500 : (stockSnapshots.SP500 ?? stockSnapshots.SOXL); }
  const errMsg = (e) => (e instanceof AiClientError ? e.message : e?.message || String(e));
  // visual.kind=image の場面（AIがimagePromptを用意している場面）のうち、先頭から指定枚数だけAIで画像を生成して
  // 自動で割り当てる。GEMINI_API_KEY未設定・生成失敗は場面単位でスキップし、台本自体は壊さない（呼び出し側でまとめて案内する）。
  const genImagesForScenes = async (list, count, signal, onStep, styleHint = "") => {
    const targets = list.map((s, i) => ({ i, s })).filter((x) => x.s.visual.kind === "image" && x.s.visual.imagePrompt && !x.s.imageId).slice(0, Math.max(0, count));
    if (!targets.length) return { scenes: list, failed: 0, noKey: false };
    const out = list.slice();
    let failed = 0, noKey = false;
    for (let k = 0; k < targets.length; k++) {
      const { i, s } = targets[k];
      onStep?.(k + 1, targets.length);
      try {
        const blob = await generateImage(withStyleHint(s.visual.imagePrompt, styleHint), "16:9", signal);
        const file = new File([blob], `ai-${s.id}.png`, { type: blob.type || "image/png" });
        const im = await saveImage(file);
        out[i] = { ...out[i], imageId: im.id, visual: { ...out[i].visual, emphasis: "" } }; // 画像には「強調のひとこと」（AIが付けた情景の説明）を重ねない
      } catch (e) {
        if (e?.code === "ABORTED") throw e;
        if (e?.code === "NO_API_KEY") noKey = true;
        failed += 1;
      }
    }
    return { scenes: out, failed, noKey };
  };
  // [画像の自動挿入] 割合に応じて画像を入れる場面を選び、場面ごとに「映すもの・検索語・AI生成用プロンプト」をAIで決めてから、
  // 写真素材で見つかりやすい場面はフリー素材を検索 → AI（Gemini）が画像を見て場面に合うかを採点 → 一番合うものを挿入
  // （日本文化動画アプリと同じ流れ）。残りの場面はAIで画像を生成する。合う素材が見つからなかった場面は、AI生成の割合が
  // 0%でなければAIで生成し、0%なら図解のまま残す。
  // [必ず使用の画像] 参考情報で「必須」にした画像は、台本を作ったあと必ずどこかのスライドに入れる。
  // AIに画像を見せて内容が合う場面を選ばせ、選べなかった分は空いている場面に散らして入れる。
  // 画像は画像ライブラリの同じもの（ライブラリから追加した画像）を使い、ファイルから追加した画像は初回だけライブラリに保存する。
  const placeRequiredImages = async (list, inp, signal) => {
    const req = refs.filter((r) => r.kind === "image" && r.required).slice(0, 12);
    if (!req.length) return { scenes: list, placed: 0 };
    const out = list.slice();
    const free = out.map((s, i) => i).filter((i) => canHaveImage(out[i]) && !out[i].imageId);
    if (!free.length) return { scenes: list, placed: 0 };
    let match = new Map();
    try {
      match = await matchRequiredImages(inp, req.map((r, k) => ({ key: String(k), title: r.title, mediaType: r.mediaType, base64: r.base64 })),
        free.map((i) => ({ key: String(i), title: out[i].title, caption: out[i].caption, narration: out[i].narration, heading: out[i].visual.heading })), signal);
    } catch (e) { if (e?.code === "ABORTED") throw e; /* 決められなければ散らして入れる */ }
    const target = new Map(); // 参考画像の番号 → 場面の番号
    const taken = new Set();
    match.forEach((sk, ik) => { const i = Number(sk); if (free.includes(i) && !taken.has(i)) { target.set(Number(ik), i); taken.add(i); } });
    const rest = req.map((_, k) => k).filter((k) => !target.has(k));
    spreadPick(free.filter((i) => !taken.has(i)), rest.length).forEach((i, j) => target.set(rest[j], i));
    const lib = await listImages().catch(() => []);
    const libIds = new Set(lib.map((im) => im.id));
    const newLibIds = new Map(); // 参考画像のid → 保存した画像のid
    let placed = 0;
    for (const [k, i] of target) {
      const r = req[k];
      let imageId = r.libraryId && libIds.has(r.libraryId) ? r.libraryId : null;
      if (!imageId) {
        const blob = await (await fetch(`data:${r.mediaType};base64,${r.base64}`)).blob();
        const im = await saveImage(new File([blob], r.title || `参考画像${k + 1}`, { type: r.mediaType }), r.title);
        imageId = im.id; newLibIds.set(r.id, im.id);
      }
      out[i] = { ...out[i], imageId, imageFit: undefined, visual: { ...out[i].visual, kind: "image", emphasis: "" } };
      placed++;
    }
    if (newLibIds.size) setRefs((p) => p.map((x) => (newLibIds.has(x.id) ? { ...x, libraryId: newLibIds.get(x.id) } : x)));
    return { scenes: out, placed };
  };
  const BG_PARALLEL = 5; // フリー素材（画像・背景）を同時に探す場面の数
  const autoFillImages = async (list, signal, onStep) => {
    const idx = pickImageScenes(list, imgShare);
    const res = { scenes: list, free: 0, ai: 0, notFound: 0, failed: 0, noKey: false, serverDown: false };
    if (!idx.length) return res;
    onStep?.("画像に映すものを整理中…");
    const inp = genInput();
    let plans = new Map();
    try {
      plans = await planSceneImages(inp, idx.map((i) => ({ key: String(i), title: list[i].title, caption: list[i].caption, narration: list[i].narration, heading: list[i].visual.heading })), signal);
    } catch (e) { if (e?.code === "ABORTED") throw e; }
    const { free, ai } = splitFreeAi(idx, (i) => plans.get(String(i))?.freeFit ?? 5, imgAiShare);
    const out = list.slice();
    let done = 0;
    const step = () => onStep?.(`スライドの画像を用意中…（${++done}/${idx.length}）`);
    const setImg = (i, imageId, prompt) => { out[i] = { ...out[i], imageId, visual: { ...out[i].visual, kind: "image", emphasis: "", imagePrompt: out[i].visual.imagePrompt || prompt || "" } }; };
    const genAi = async (i) => {
      const prompt = out[i].visual.imagePrompt || plans.get(String(i))?.imagePrompt;
      if (!prompt || res.noKey) { res.failed++; return; }
      try {
        const blob = await generateImage(withStyleHint(prompt, imageStyleHint), "16:9", signal);
        const im = await saveImage(new File([blob], `ai-${out[i].id}.png`, { type: blob.type || "image/png" }));
        setImg(i, im.id, prompt); res.ai++;
      } catch (e) {
        if (e?.code === "ABORTED") throw e;
        if (e?.code === "NO_API_KEY") res.noKey = true;
        res.failed++;
      }
    };
    const findFree = async (i) => {
      if (res.serverDown) return false;
      const pl = plans.get(String(i)), sc = out[i];
      const queries = pl?.queries?.length ? pl.queries : [{ ja: sc.visual.heading || sc.caption || topic, en: "" }];
      const seen = new Set(), cands = [];
      for (const q of queries.slice(0, 2)) {
        try {
          const r = await searchFreeImages(q.ja || q.en, { enTerms: q.en ? [q.en] : undefined, max: 16, context: sc.narration, signal });
          for (const c of r.items) if (!seen.has(c.id)) { seen.add(c.id); cands.push(c); }
        } catch (e) {
          if (e?.code === "ABORTED") throw e;
          if (e?.code === "SERVER_UNREACHABLE" || e?.code === "SERVER_OUTDATED") { res.serverDown = true; return false; }
        }
        if (cands.length >= 10) break;
      }
      if (!cands.length) return false;
      const pool = cands.slice(0, 16);
      const scores = await rankFreeImages({ narration: sc.narration, subject: pl?.subject, title: sc.visual.heading || sc.title, topic }, pool, signal);
      // AIの採点があれば5点以上のものだけを、高い順に（採点できない場合は検索の並び順で）
      const ordered = scores && scores.size
        ? pool.map((c) => ({ c, s: scores.get(c.id)?.score ?? 0 })).filter((x) => x.s >= 5).sort((a, b) => b.s - a.s).map((x) => x.c)
        : pool;
      for (const c of ordered.slice(0, 3)) {
        try {
          const { file, credit } = await fetchFreeImage(c);
          const im = await saveImage(file, credit.caption, credit);
          setImg(i, im.id, pl?.imagePrompt); res.free++;
          return true;
        } catch (e) { /* 取り込めない画像は次の候補へ */ }
      }
      return false;
    };
    // フリー素材は5場面ずつ並行して探す（AI生成は課金・回数制限があるため1枚ずつ）
    const queue = free.slice();
    const fallbackAi = [];
    await Promise.all(Array.from({ length: Math.min(BG_PARALLEL, queue.length) }, async () => {
      while (queue.length) {
        const i = queue.shift();
        const ok = await findFree(i);
        if (!ok) { if (imgAiShare > 0) fallbackAi.push(i); else res.notFound++; }
        step();
      }
    }));
    for (const i of [...ai, ...fallbackAi].sort((a, b) => a - b)) { await genAi(i); if (!fallbackAi.includes(i)) step(); }
    res.scenes = out;
    return res;
  };
  // [背景の自動挿入] 設定した割合のスライドに、フリー素材の写真を背景として敷く（加工なし）。
  // 写真を探す語：スライドの文に人物がいれば人物、いなければ地名・建物名・固有名詞からランダムに1つ（無ければ動画全体のテーマ）。
  const autoFillBackgrounds = async (list, signal, onStep, title) => {
    const res = { scenes: list, bg: 0, notFound: 0, serverDown: false, themeQuery: "" };
    const idx = pickBackgroundScenes(list, bgShare);
    if (!idx.length) return res;
    onStep?.("背景の写真を探す言葉を整理中…");
    const text = (sc) => [sc.visual?.heading, sc.caption, sc.narration, ...(sc.visual?.items || []).map((x) => `${x.label || ""} ${x.text || ""}`)].filter(Boolean).join(" ");
    // 写真を探す語（場面ごと）と、動画全体のテーマの検索語は、同時に整理する
    const soft = (pr, fb) => pr.catch((e) => { if (e?.code === "ABORTED") throw e; return fb; });
    const [subjects, theme] = await Promise.all([
      soft(planBackgroundSubjects(idx.map((i) => ({ key: String(i), text: text(list[i]) })), signal), new Map()),
      soft(themeSearchQuery(title || topic, topic, signal), ""),
    ]);
    res.themeQuery = theme;
    const out = list.slice();
    const used = new Set();
    let done = 0;
    const one = async (i) => {
      if (res.serverDown) return;
      const sc = out[i];
      const pick = chooseBackgroundSubject(subjects.get(String(i)) || []);
      const queries = [pick?.query, pick?.name, theme].filter((q, k, a) => q && a.indexOf(q) === k);
      for (const q of queries) {
        let items = [];
        try { items = (await searchFreeImages(q, { max: 12, context: `${topic}／${sc.narration || ""}`.slice(0, 400), signal })).items || []; }
        catch (e) { if (e?.code === "ABORTED") throw e; if (e?.code === "SERVER_UNREACHABLE" || e?.code === "SERVER_OUTDATED") { res.serverDown = true; return; } continue; }
        const pool = items.filter((c) => !used.has(c.id));
        if (!pool.length) continue;
        let ordered = pool;
        try {
          const scores = await rankFreeImages({ narration: sc.narration, subject: pick?.name || q, title: sc.visual?.heading || sc.title, topic }, pool.slice(0, 12), signal);
          if (scores && scores.size) ordered = pool.slice(0, 12).map((c) => ({ c, s: scores.get(c.id)?.score ?? 0 })).filter((x) => x.s >= 4).sort((a, b) => b.s - a.s).map((x) => x.c);
        } catch (e) { if (e?.code === "ABORTED") throw e; }
        for (const c of ordered.slice(0, 3)) {
          try {
            const { file, credit } = await fetchFreeImage(c);
            const im = await saveImage(file, credit.caption, credit);
            used.add(c.id);
            out[i] = { ...out[i], bgImageId: im.id, bgFit: undefined };
            res.bg++;
            return;
          } catch (e) { if (e?.code === "ABORTED") throw e; /* 取り込めない画像は次の候補へ */ }
        }
      }
      res.notFound++;
    };
    const queue = idx.slice();
    // 5場面ずつ並行して探す（以前は3場面。検索・採点はサーバー側で並行して処理できる）
    await Promise.all(Array.from({ length: Math.min(BG_PARALLEL, queue.length) }, async () => {
      while (queue.length) { const i = queue.shift(); await one(i); onStep?.(`スライドの背景を用意中…（${++done}/${idx.length}）`); }
    }));
    res.scenes = out;
    return res;
  };
  // 今の台本（長尺）に、設定した割合で画像を入れる（台本は作り直さない）
  const handleAutoImagesNow = async () => {
    if (!project || genBusy) return;
    const ac = new AbortController(); abortRef.current = ac;
    setGenBusy(true); setGenError(""); setGenProgress({ step: "スライドの画像を用意中…", done: 0, total: 1 });
    try {
      const r = imgShare > 0 ? await autoFillImages(project.longScenes, ac.signal, (msg) => setGenProgress({ step: msg, done: 0, total: 1 })) : { scenes: project.longScenes, free: 0, ai: 0, notFound: 0, failed: 0, noKey: false, serverDown: false };
      const rb = bgShare > 0 && !r.serverDown ? await autoFillBackgrounds(r.scenes, ac.signal, (msg) => setGenProgress({ step: msg, done: 0, total: 1 }), project.videoTitle) : { scenes: r.scenes, bg: 0, notFound: 0, serverDown: false, themeQuery: "" };
      await refreshImages();
      const byId = new Map(rb.scenes.map((x) => [x.id, x]));
      setProject((p) => ({
        ...p,
        ...(rb.themeQuery && !p.themeQuery ? { themeQuery: rb.themeQuery } : {}),
        longScenes: p.longScenes.map((sc) => {
          const n = byId.get(sc.id);
          if (!n) return sc;
          let x = sc;
          if (n.imageId && !sc.imageId) x = { ...x, imageId: n.imageId, visual: { ...x.visual, kind: "image", emphasis: "", imagePrompt: n.visual.imagePrompt } };
          if (n.bgImageId && !sc.bgImageId) x = { ...x, bgImageId: n.bgImageId, bgFit: undefined };
          return x;
        }),
      }));
      const added = r.free + r.ai + rb.bg;
      if (rb.serverDown) r.serverDown = true;
      if (r.serverDown) alert("フリー素材を検索できませんでした：ローカルAIサーバー（tts-server）を起動し直してください。");
      else if (!added && !r.failed && !r.notFound) alert("この割合では、すでに画像が足りています（割合を上げると追加されます）。");
      else alert(`画像を入れました：フリー素材 ${r.free}枚・AI生成 ${r.ai}枚・背景 ${rb.bg}枚${rb.notFound ? `（背景に合う素材が見つからなかった場面：${rb.notFound}）` : ""}${r.notFound ? `（合う素材が見つからず図解のまま：${r.notFound}場面）` : ""}${r.noKey ? "\nAI生成は、tts-server/.env に GEMINI_API_KEY が無いためできませんでした。" : r.failed ? `\n${r.failed}場面は画像を用意できませんでした。` : ""}`);
    } catch (e) { if (e?.code !== "ABORTED") setGenError(errMsg(e)); }
    finally { setGenBusy(false); setGenProgress(null); abortRef.current = null; }
  };
  // 探した候補の一覧（入力欄を畳んでいても表示する）
  const CandidateBox = () => ((mode === "news" || mode === "keyword") && cand.kind === candKindOf(mode) && (cand.busy || cand.items.length > 0 || cand.error) ? (

                <div className="rounded p-2" style={{ background: C.bg, border: `1px solid ${C.borderSoft}` }}>
                  <div className="flex items-center justify-between gap-2" style={{ marginBottom: candFold ? 0 : 6 }}>
                    <span className="text-[11px] font-semibold cursor-pointer select-none" onClick={() => setCandFold((v) => !v)} title={candFold ? "候補の一覧を開く" : "候補の一覧を畳む"} style={{ color: C.textMuted }}><span style={{ color: C.teal }}>{candFold ? "▶ " : "▼ "}</span>{cand.kind === "keyword" ? "今話題のキーワード" : "最新のニュース"}の候補{cand.items.length ? `（${cand.items.length}件${cand.items.some(isMadeCandidate) ? `・うち作成済み${cand.items.filter(isMadeCandidate).length}件` : ""}）` : ""}<span className="font-normal" style={{ color: C.textDim }}>　クリックでこの画面ですぐ台本を作成／「すぐ作成（裏で）」「明日の朝に予約」で下書きとして予約</span></span>
                    {!cand.busy && <button onClick={clearCandidates} title="候補の一覧（残り）を削除します。新しく「探す」を押すまで、一覧はこのまま残ります" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5 shrink-0" style={{ background: "transparent", color: C.rust, border: `1px solid ${C.rust}66`, cursor: "pointer" }}><X size={10} /> 削除</button>}
                  </div>
                  {!candFold && (<>
                  {cand.busy && <div className="text-[11px] py-1" style={{ color: C.textDim }}>最新の報道から候補を探しています（30秒〜1分ほどかかります）…</div>}
                  {cand.error && <div className="text-[11px] py-1" style={{ color: C.amber }}>{cand.error}</div>}
                  {candRun && <div className="text-[11px] py-1" style={{ color: C.teal }}>{candRun}</div>}
                  {cand.msg && <div className="text-[11px] py-1" style={{ color: /できませんでした|※/.test(cand.msg) ? C.amber : C.teal }}>{cand.msg}</div>}
                  {cand.items.length > 0 && (
                    <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
                      {cand.items.map((it) => {
                        const picked = cand.picked === it.theme;
                        const made = isMadeCandidate(it);
                        const rsv = cand.reserved?.[it.theme];
                        const off = made || !!rsv;
                        const small = { ...btn(), fontSize: 10, padding: "1px 6px" };
                        return (
                          <div key={it.theme} className="rounded px-2 py-1.5 flex flex-col" style={{ background: off ? "transparent" : picked ? "rgba(69,196,176,0.12)" : C.panel, border: `1px ${off ? "dashed" : "solid"} ${picked && !off ? C.teal : C.borderSoft}`, opacity: made ? 0.55 : (genBusy || candRun) && !picked ? 0.6 : 1 }}>
                            <button onClick={() => pickCandidate(it)} disabled={genBusy || !!candRun || off} title={made ? "作成済みのテーマです（自動ドラフトの「作ったテーマの記録」にあります）" : rsv ? "予約済みのテーマです" : "クリックすると、この画面で参考情報の検索→台本の作成まで進めます"} className="text-left flex-1" style={{ background: "none", border: "none", padding: 0, cursor: off || genBusy || candRun ? "default" : "pointer" }}>
                              <div className="text-[12px] font-semibold flex items-start gap-1.5" style={{ color: made ? C.textDim : C.text }}>
                                {made && <span className="shrink-0 text-[10px] font-semibold px-1.5 rounded flex items-center gap-0.5" style={{ color: C.amber, border: `1px solid ${C.amber}`, marginTop: 1 }}><Check size={10} /> 作成済み</span>}
                                {!made && rsv && <span className="shrink-0 text-[10px] font-semibold px-1.5 rounded flex items-center gap-0.5" style={{ color: C.teal, border: `1px solid ${C.teal}`, marginTop: 1 }}><Check size={10} /> {rsv === "now" ? "すぐ作成を予約済み" : "明日に予約済み"}</span>}
                                <span>{it.theme}</span>
                              </div>
                              <div className="text-[10px] mt-0.5" style={{ color: C.textDim }}>{it.date ? `${Number(it.date.slice(5, 7))}/${Number(it.date.slice(8, 10))}　` : ""}{it.summary}</div>
                            </button>
                            {!off && (
                              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                <button onClick={() => reserveCandidate(it, "now")} title="裏で（10分ごとの予約チェックで）台本と画像まで作り、「自動ドラフト」の下書きに保存します。この画面の作業はそのまま続けられます" className="rounded flex items-center gap-0.5" style={small}><Sparkles size={9} />すぐ作成（裏で）</button>
                                <button onClick={() => reserveCandidate(it, "tomorrow")} title="明日の朝の自動生成で作ります（作成する時点の最新の状況も調べて反映します）" className="rounded flex items-center gap-0.5" style={small}><RotateCcw size={9} />明日の朝に予約</button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>)}
                </div>
              
  ) : null);
  const handleGenerate = async (minutesOverride, opts = {}) => {
    const minutes = typeof minutesOverride === "number" ? minutesOverride : targetMinutes;
    if (!topic.trim()) { const m = "テーマ（ニュースやキーワード）を入力してください。"; setGenError(m); lastGenErrorRef.current = m; return; }
    if (refs.some((r) => r.kind === "url" && r.status === "pending")) { const m = "URLの読み込みが終わるまでお待ちください。"; setGenError(m); lastGenErrorRef.current = m; return; }
    if (project && !opts.skipConfirm && !confirm(`いまの台本を、${minutes}分以内・声の速さ${rate.toFixed(2)}xに合わせて新しく作り直します。よろしいですか？（現在の台本は「台本を保存」で残せます）`)) return;
    if (minutes !== targetMinutes) setTargetMinutes(minutes);
    setGenBusy(true); setGenError(""); lastGenErrorRef.current = null;
    const ac = new AbortController(); abortRef.current = ac;
    // 作り直し前の台本に付いていた画像を、場面の順番で引き継ぐための候補（課金を避けるため）
    const prevImagePool = reuseImagesEnabled ? (project?.longScenes || []).filter((s) => s.imageId).map((s) => s.imageId) : [];
    try {
      const inp = genInput(minutes);
      let p = await generateProject(inp, setGenProgress, ac.signal, true, sourcesInVideo);
      // 参考資料の文章とほぼ同じ箇所は、自動で言い換える（長尺・ショート）
      // 長尺とショートは同時に進める（待ち時間を短くする）
      const [L, S] = await Promise.all([
        paraphraseScenes(p.longScenes, inp, p.videoTitle, "long", ac.signal, (k, n) => setGenProgress({ step: `参考資料と同じ言い回しを言い換え中…（長尺 ${k}/${n}）`, done: 1, total: 1 })),
        paraphraseScenes(p.shortScenes, inp, p.videoTitle, "short", ac.signal, () => {}),
      ]);
      let longScenes = L.scenes;
      let shortScenesOut = S.scenes;
      // 略称（GAFAM・BAAJA 等）の読みを調べて辞書に登録し、読み上げ文を直してから音声を作る（登録済みの略称は調べない）
      try {
        setGenProgress({ step: "略称の読み方を確認中…", done: 1, total: 1 });
        const found = await ensureAcronymReadings([longScenes, shortScenesOut], `${p.videoTitle || ""}（${topic}）`, ac.signal);
        if (found.length) { longScenes = withDictReadings(longScenes); shortScenesOut = withDictReadings(shortScenesOut); }
      } catch (e) { if (e?.name === "AbortError") throw e; /* 調べられなくても台本は作る */ }
      // ナレーション音声は、文章が決まったらすぐ作り始める（画像・背景の用意と同時に進め、プレビュー再生の待ち時間を無くす）。
      // 夜間の自動ドラフトでは作らない（音声はドラフトに残らないため）
      const withNarration = new URLSearchParams(window.location.search).get("autodraft") !== "1";
      const narrJob = withNarration ? synthNarrations(longScenes).catch(() => null) : null;
      let imgFailed = 0, imgNoKey = false, reusedCount = 0, imgReport = null, requiredPlaced = 0;
      // 「必ず使用」の参考画像を、先にスライドへ入れる（自動の画像は残りの場面に入る）
      if (refs.some((r) => r.kind === "image" && r.required)) {
        setGenProgress({ step: "必ず使用する画像をスライドに入れています…", done: 1, total: 1 });
        const rq = await placeRequiredImages(longScenes, inp, ac.signal);
        longScenes = rq.scenes; requiredPlaced = rq.placed;
      }
      const requiredIds = new Set(longScenes.filter((s) => s.imageId).map((s) => s.imageId));
      const reusePool = prevImagePool.filter((id) => !requiredIds.has(id));
      if (reusePool.length) {
        let poolIdx = 0;
        longScenes = longScenes.map((s) => {
          if (s.visual.kind === "image" && s.visual.imagePrompt && !s.imageId && poolIdx < reusePool.length) {
            return { ...s, imageId: reusePool[poolIdx++], visual: { ...s.visual, emphasis: "" } };
          }
          return s;
        });
        reusedCount = poolIdx;
      }
      let themeQuery = "";
      if (imgAutoEnabled && (imgShare > 0 || bgShare > 0)) {
        if (imgShare > 0) {
          const r = await autoFillImages(longScenes, ac.signal, (msg) => setGenProgress({ step: msg, done: 1, total: 1 }));
          longScenes = r.scenes; imgFailed = r.failed; imgNoKey = r.noKey; imgReport = r;
        }
        // 背景ありスライド（フリー素材の写真を背景に敷く。章の扉・画像の場面には入れない）
        if (bgShare > 0 && !imgReport?.serverDown) {
          const rb = await autoFillBackgrounds(longScenes, ac.signal, (msg) => setGenProgress({ step: msg, done: 1, total: 1 }), p.videoTitle);
          longScenes = rb.scenes; themeQuery = rb.themeQuery;
          if (rb.serverDown) imgReport = { ...(imgReport || {}), serverDown: true };
        }
        await refreshImages(); // 保存した画像をプレビュー/書き出し側の一覧に反映する（手動の「画像を追加」と同じ扱いにする）
      } else if (reusedCount > 0 || requiredPlaced > 0) {
        await refreshImages(); // 新規生成が無くても、再利用した画像をプレビュー側の一覧に反映する
      }
      // [Stage G-3→E-15] 「株式情報」「S&P500」モードでは、ダッシュボードの実データから作る固定場面（前提条件・DD速度センサー・
      // ローリングリターン・最高値更新ペース・類似局面サーチ等。AIには生成させない）を、内容ごとの章にまとめて
      // AIの導入章の直後に挿入する（以前は導入章＝「つかみ」の章の先頭にまとめて差し込んでいた）。章の扉・章番号は振り直す。
      // 新しい分析をダッシュボードに足して動画にも反映したいときは、DDDashboard.jsx側でstock-catalog:*に書き出し→
      // lib/explainer/に固定場面ビルダーを足し→lib/explainer/dataChapters.tsのbuildFixedDataChaptersに追加する。
      if (mode === "stock" || mode === "sp500") {
        const snap = primaryStockSnapshot();
        const fixed = buildFixedDataChapters(snap, snap?.instrumentLabel ?? "S&P500", sheetInputFor(snap));
        if (fixed.length) {
          const merged = mergeFixedChapters(p.chapters, longScenes, fixed);
          longScenes = assembleLong(merged.chapters, merged.perChapter, p.sources, true, sourcesInVideo);
          p = { ...p, chapters: merged.chapters };
        }
        // [Stage E-16] タイトル場面の背景に、全期間の推移をうっすら描く（モックアップ1枚目）
        const ti = longScenes.findIndex((sc) => sc.visual.kind === "title");
        // S&P500モードは見出しをテンプレ（「S&P500最新分析」／「過去◯年間のチャートから今後を検証・分析」）に固定する
        if (ti >= 0 && sheetInputFor(snap)) longScenes = longScenes.map((sc, i) => (i === ti ? decorateTitleScene(sc, sp500Sheets.title, mode === "sp500") : sc));
      }
      // [Stage E-17] 自動生成のナレーションを「直す前」として残し、固定場面には以前の直し方を当てはめる
      longScenes = longScenes.map((sc) => ({ ...sc, genNarration: sc.narration }));
      const toApply = longScenes.map((sc, i) => ({ sc, i, ed: fixedKeyOf(sc) ? learned.fixed[fixedKeyOf(sc)] : null })).filter((x) => x.ed);
      if (toApply.length) {
        setGenProgress({ step: `記憶した直しを反映中…（${toApply.length}場面）`, done: 1, total: 1 });
        const results = await Promise.all(toApply.map(async ({ sc, ed }) => {
          if (sc.narration.trim() === ed.before.trim() && ed.afterReading) return { narration: ed.after, reading: ed.afterReading };
          try { return await applyLearnedEdit(inp, { before: ed.before, after: ed.after }, sc.narration, ac.signal); } catch (e) { if (e?.code === "ABORTED") throw e; return null; }
        }));
        toApply.forEach(({ i }, k) => { if (results[k]) longScenes[i] = { ...longScenes[i], narration: results[k].narration, reading: results[k].reading, readingStale: false }; });
      }
      // ナレーション音声の仕上げ（画像の用意のあいだに作り終えていない分と、直しを反映して文章が変わった場面を作る）
      if (withNarration) {
        setGenProgress({ step: "ナレーション音声を作成中…", done: 0, total: 1 });
        await narrJob;
        if (ac.signal.aborted) throw Object.assign(new Error("中止しました"), { code: "ABORTED" });
        await synthNarrations(longScenes, { isStale: () => ac.signal.aborted, onStep: (k, n) => setGenProgress({ step: `ナレーション音声を作成中…（${k}/${n}）`, done: k, total: n }) }).catch(() => null);
      }
      // ラベル（kicker）は、動画の種類と内容からAIが候補（話題を解説・速報解説・用語を解説 等）を選ぶ。生成後も自由に書き換えられる
      p = { ...p, longScenes, shortScenes: shortScenesOut, kicker: normalizeKicker(mode, p.kicker), ...(themeQuery ? { themeQuery } : {}), avatar: avatarDefaultRef.current };
      setProject(p); setFormat("long"); setInputOpen(false); setSeekPos(0);
      // 宣伝用ショートの音声も、裏で作っておく（書き出し・ショートのプレビューを速くする）
      if (withNarration) synthNarrations(shortScenesOut, { concurrency: 2 }).catch(() => {});
      // 手動で作った動画のテーマも記録する（夜間の自動生成で同じ話題を選ばないように。自動ドラフトの実行中は、そちらで記録する）
      if ((mode === "news" || mode === "keyword") && new URLSearchParams(window.location.search).get("autodraft") !== "1") {
        addDraftHistory([{ theme: topic.trim(), title: p.videoTitle || "", createdAt: Date.now(), mode, part: 1, source: "manual" }]).catch(() => {});
      }
      if (imgReport?.serverDown) alert("フリー素材を検索できませんでした：ローカルAIサーバー（tts-server）を起動し直してください（台本は生成できています）。");
      if (imgNoKey) alert("画像の自動生成に失敗しました：tts-server/.env に GEMINI_API_KEY が設定されていません（tts-server/.env.example を参考に設定してください）。台本自体は生成できています。あとから各場面の「画像を追加」→「AIで生成」からやり直せます。");
      else if (imgFailed > 0) alert(`${imgFailed}件の場面で画像の自動生成に失敗しました（台本は生成できています）。あとから各場面の「画像を追加」→「AIで生成」からやり直せます。`);
    } catch (e) { const msg = errMsg(e); setGenError(msg); lastGenErrorRef.current = msg; }
    finally { setGenBusy(false); setGenProgress(null); abortRef.current = null; }
  };
  // 参考資料の文章とほぼ同じ箇所があるナレーションを、AIに言い換えさせる（図解・場面の役割はそのまま）
  const PARA_INSTR = (ov) => `ナレーションの中に、参考資料の文章とほぼ同じ言い回しがあります（${ov.map((x) => `「${x.slice(0, 40)}」`).join("、")}）。事実・数値・固有名詞は変えずに、語順や言い回しを変えて自分の言葉で言い換えてください。長さはほぼ同じに。図解（visual）は変えないこと。読み上げ文（reading）も合わせて作り直すこと。`;
  const paraphraseScenes = async (list, inp, title, fmt, signal, onStep) => {
    const texts = referenceTexts(refs);
    const out = list.slice();
    const targets = out.map((sc, i) => ({ i, ov: findVerbatimOverlaps(sc.narration, texts) })).filter((x) => x.ov.length);
    for (let k = 0; k < targets.length; k++) {
      const { i, ov } = targets[k];
      onStep?.(k + 1, targets.length);
      try {
        const neighbors = [out[i - 1], out[i + 1]].filter(Boolean).map((x) => x.narration);
        const sc = await rewriteScene(inp, title, PARA_INSTR(ov), out[i], neighbors, fmt, signal);
        // 図解は元のまま残す（言い換えで図解が変わらないように）
        out[i] = { ...sc, visual: out[i].visual, minSec: out[i].minSec, title: out[i].title };
      } catch (e) { if (e?.code === "ABORTED") throw e; /* 1場面失敗しても続ける */ }
    }
    return { scenes: out, count: targets.length };
  };
  const [paraBusyId, setParaBusyId] = useState(null);
  const paraphraseOne = async (sc) => {
    if (!project) return;
    const ov = findVerbatimOverlaps(sc.narration, referenceTexts(refs));
    if (!ov.length) return;
    setParaBusyId(sc.id); setAiError("");
    try {
      const idx = scenes.findIndex((x) => x.id === sc.id);
      const neighbors = [scenes[idx - 1], scenes[idx + 1]].filter(Boolean).map((x) => x.narration);
      const nsc = await rewriteScene(genInput(), project.videoTitle, PARA_INSTR(ov), sc, neighbors, format);
      setScenes((list) => list.map((x) => (x.id === sc.id ? { ...carryOverSceneAssets(x, nsc), visual: x.visual, minSec: x.minSec, title: x.title } : x)));
    } catch (e) { setAiError(errMsg(e)); }
    finally { setParaBusyId(null); }
  };

  const [paraAllBusy, setParaAllBusy] = useState("");
  const paraphraseAll = async () => {
    if (!project) return;
    setParaAllBusy("言い換え中…"); setAiError("");
    try {
      const r = await paraphraseScenes(scenes, genInput(), project.videoTitle, format, undefined, (k, n) => setParaAllBusy(`言い換え中…（${k}/${n}）`));
      setScenes(r.scenes);
    } catch (e) { setAiError(errMsg(e)); }
    finally { setParaAllBusy(""); }
  };

  // 全場面への一括AI修正指示（例：すべてのスライドのドル表記の後に円換算を加える、など）。
  // paraphraseScenesと違い対象を絞り込まず、全場面を1つずつ順番にrewriteScene()へ同じ指示で投げ、
  // スライド（図解・テロップ）とナレーションの両方を書き直す。当てはまらない場面はAI自身に元のまま
  // 返させる（指示文の末尾に注記を添える）。1場面ずつ順番に呼ぶため時間がかかるが、途中でキャンセルでき、
  // それまでに完了した場面はキャンセル後も反映される。
  const [bulkAiOpen, setBulkAiOpen] = useState(false);
  const [bulkAiText, setBulkAiText] = useState("");
  const [bulkAiBusy, setBulkAiBusy] = useState(""); // ""＝停止中、それ以外は進捗文言
  const [bulkAiError, setBulkAiError] = useState("");
  const bulkAiAbortRef = useRef(null);
  const bulkRewriteAllScenes = async (list, inp, title, fmt, instruction, signal, onStep) => {
    const out = list.slice();
    let failCount = 0;
    let cancelled = false;
    for (let i = 0; i < out.length; i++) {
      if (signal?.aborted) { cancelled = true; break; }
      onStep?.(i + 1, out.length);
      try {
        const neighbors = [out[i - 1], out[i + 1]].filter(Boolean).map((x) => x.narration);
        const instr = `${instruction}\n（この指示は動画内の全場面に同じ基準で一括適用しています。当てはまらない場面はそのままで構いません。）`;
        out[i] = await rewriteScene(inp, title, instr, out[i], neighbors, fmt, signal);
      } catch (e) {
        if (e?.code === "ABORTED") { cancelled = true; break; }
        failCount += 1; // 1場面失敗しても続ける
      }
    }
    return { scenes: out, failCount, cancelled };
  };
  const runBulkAi = async () => {
    const instr = bulkAiText.trim();
    if (!instr || !project) return;
    const ac = new AbortController(); bulkAiAbortRef.current = ac;
    setBulkAiBusy("準備中…"); setBulkAiError("");
    try {
      const before = scenes;
      const { scenes: out, failCount, cancelled } = await bulkRewriteAllScenes(scenes, genInput(), project.videoTitle, format, instr, ac.signal, (k, n) => setBulkAiBusy(`修正中…（${k}/${n}）`));
      // 一括修正の前の場面を控えておく（「一括修正を元に戻す」用。再読み込みしても残るよう保存もする）
      saveBulkUndo({ key: projectKeyOf(project), format, at: Date.now(), instruction: instr, scenes: before });
      // 処理中に付けた背景・画像なども消さないよう、今の場面に書き直した文だけを重ねる（画像・背景は今の場面から引き継ぐ）
      const byId = new Map(out.map((x) => [x.id, x]));
      setScenes((list) => list.map((s) => (byId.has(s.id) ? carryOverSceneAssets(s, byId.get(s.id)) : s)));
      setBulkAiOpen(false); setBulkAiText("");
      if (cancelled) setBulkAiError("キャンセルしました（それまでの場面は反映済みです）。");
      else if (failCount > 0) setBulkAiError(`${failCount}件の場面で修正に失敗しました（他の場面は適用済みです）。`);
    } catch (e) { setBulkAiError(errMsg(e)); }
    finally { setBulkAiBusy(""); bulkAiAbortRef.current = null; }
  };
  const cancelBulkAi = () => bulkAiAbortRef.current?.abort();
  // [一括修正を元に戻す] 一括修正の直前の場面（長尺・ショートそれぞれ）を1つだけ控える
  const BULK_UNDO_KEY = "explainer-bulk-undo-v1";
  const projectKeyOf = (p) => (p ? `${p.createdAt || ""}:${p.topic || ""}` : "");
  const [bulkUndo, setBulkUndo] = useState(null);
  useEffect(() => { try { setBulkUndo(JSON.parse(localStorage.getItem(BULK_UNDO_KEY) || "null")); } catch (e) { /* ignore */ } }, []);
  const saveBulkUndo = (v) => { setBulkUndo(v); try { if (v) localStorage.setItem(BULK_UNDO_KEY, JSON.stringify(v)); else localStorage.removeItem(BULK_UNDO_KEY); } catch (e) { /* 容量不足などは画面上の控えだけにする */ } };
  const canUndoBulk = !!(bulkUndo && project && bulkUndo.key === projectKeyOf(project) && bulkUndo.format === format && Array.isArray(bulkUndo.scenes));
  const undoBulkAi = () => {
    if (!canUndoBulk) return;
    const t = new Date(bulkUndo.at);
    if (!confirm(`${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")} の一括修正（「${(bulkUndo.instruction || "").slice(0, 40)}」）の前の台本に戻します。\n一括修正のあとに行った変更も元に戻ります。よろしいですか？`)) return;
    setScenes(bulkUndo.scenes);
    saveBulkUndo(null); setBulkAiError("");
  };

  const handleRegenerateShort = async () => {
    if (!project) return;
    setGenBusy(true); setGenError(""); setGenProgress({ step: "宣伝用ショートを作り直し中…", done: 0, total: 1 });
    const ac = new AbortController(); abortRef.current = ac;
    try {
      const o = { videoTitle: project.videoTitle, kicker: project.kicker, chapters: project.chapters, youtube: project.youtube, sources: project.sources, glossary: project.glossary || [] };
      const inp = genInput();
      const sh0 = await generateShort(inp, o, project.longScenes, ac.signal);
      const sh = (await paraphraseScenes(sh0, inp, project.videoTitle, "short", ac.signal, (k, n) => setGenProgress({ step: `参考資料と同じ言い回しを言い換え中…（${k}/${n}）`, done: 0, total: 1 }))).scenes;
      setProject((p) => ({ ...p, shortScenes: sh })); setFormat("short");
    } catch (e) { setGenError(errMsg(e)); }
    finally { setGenBusy(false); setGenProgress(null); abortRef.current = null; }
  };
  const saveProjectFile = () => {
    if (!project) return;
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `explainer_${(project.topic || "project").slice(0, 20)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const loadProjectFile = async (file) => {
    try { const v = JSON.parse(await file.text()); if (v?.version !== 1 || !Array.isArray(v.longScenes)) throw new Error("形式が違います"); setProject(v); setTopic(v.topic || ""); setInputOpen(false); setSeekPos(0); }
    catch (e) { alert(`読み込めませんでした：${e.message}`); }
  };
  // [動画パック] note記事の動画パックから作った台本を開く（画像はNotePackLoaderが画像ライブラリに保存済み）。
  // パックの読み方は、まだ辞書に無い語だけ足す（制作者が覚えさせた読みを上書きしない）
  const loadNotePack = async ({ project: p, dict }) => {
    await refreshImages();
    const known = new Set(getReadingDict().map((e) => e.word).filter(Boolean));
    const add = (dict || []).filter((e) => !known.has(e.word));
    if (add.length) { add.forEach((e) => upsertReading(e)); saveReadingDict(getTtsBaseUrl); }
    setProject(p); setTopic(p.topic || ""); setFormat("long"); setInputOpen(false);
    setSeekPos(0); setCurrentSceneIdx(0); setSceneDurs([]); setNarrMeasure(null);
  };

  // ---------------- 構成（並べ替え・削除・AIで追加） ----------------
  const dragIdxRef = useRef(null);
  const moveScene = (from, to) => setScenes((prev) => { if (from === to || from < 0 || to < 0) return prev; const nx = prev.slice(); const [it] = nx.splice(from, 1); nx.splice(to, 0, it); return nx; });
  const removeScene = (id) => setScenes((prev) => prev.filter((s) => s.id !== id));
  const [aiOpenId, setAiOpenId] = useState(null); // 場面ごとの「AIに指示」。"__new" なら新しい場面の追加
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const runSceneAi = async (sceneId) => {
    const instr = aiText.trim();
    if (!instr || !project) return;
    setAiBusy(true); setAiError("");
    try {
      const idx = sceneId === "__new" ? scenes.length : scenes.findIndex((s) => s.id === sceneId);
      const cur = sceneId === "__new" ? null : scenes[idx];
      const neighbors = [scenes[idx - 1], scenes[sceneId === "__new" ? idx : idx + 1]].filter(Boolean).map((s) => s.narration);
      const sc = await rewriteScene(genInput(), project.videoTitle, instr, cur, neighbors, format);
      if (cur) setScenes((list) => list.map((s) => (s.id === cur.id ? carryOverSceneAssets(s, sc) : s)));
      else {
        const at = Math.max(0, currentSceneIdx + 1);
        const chapter = scenes[currentSceneIdx]?.chapter ?? 0;
        setScenes((list) => { const nx = list.slice(); nx.splice(at, 0, { ...sc, chapter }); return nx; });
      }
      setAiOpenId(null); setAiText("");
    } catch (e) { setAiError(errMsg(e)); }
    finally { setAiBusy(false); }
  };
  // [Stage E-17] ナレーションの直しの記憶と、読み上げ文の自動更新
  const [learned, setLearned] = useState(() => (typeof window === "undefined" ? { fixed: {}, general: {} } : loadLearned()));
  const editBaseRef = useRef({}); // 場面id → 直し始める前の { narration, reading }
  const [readingBusyIds, setReadingBusyIds] = useState(() => new Set());
  const learnedOf = (sc) => (fixedKeyOf(sc) ? learned.fixed[fixedKeyOf(sc)] : (learned.general[mode] || []).find((x) => x.sceneId === sc.id)) || null;
  const rememberEdit = (sc, after, afterReading, fallbackBefore = null) => {
    const before = sc.genNarration ?? fallbackBefore;
    if (!before) return;
    const fk = fixedKeyOf(sc);
    setLearned((prev) => {
      const next = { fixed: { ...prev.fixed }, general: { ...prev.general } };
      if (fk) {
        if (after.trim() === before.trim()) delete next.fixed[fk];
        else next.fixed[fk] = { before, after, afterReading, at: Date.now() };
      } else {
        const list = (next.general[mode] || []).filter((x) => x.sceneId !== sc.id);
        if (after.trim() !== before.trim()) list.push({ sceneId: sc.id, title: sc.title, before, after, at: Date.now() });
        next.general[mode] = list.slice(-20);
      }
      saveLearned(next);
      return next;
    });
  };
  const forgetEdit = (sc) => setLearned((prev) => {
    const next = { fixed: { ...prev.fixed }, general: { ...prev.general } };
    if (fixedKeyOf(sc)) delete next.fixed[fixedKeyOf(sc)];
    else next.general[mode] = (next.general[mode] || []).filter((x) => x.sceneId !== sc.id);
    saveLearned(next);
    return next;
  });
  // ナレーションの入力欄から離れたとき：直した部分だけ読み上げ文を書き換え（AI）、直しを記憶する
  const handleNarrBlur = async (sceneId) => {
    const base = editBaseRef.current[sceneId];
    delete editBaseRef.current[sceneId];
    const sc = scenes.find((x) => x.id === sceneId);
    if (!base || !sc || base.narration === sc.narration) return;
    const newNarr = sc.narration;
    setReadingBusyIds((prev) => new Set(prev).add(sceneId));
    let newReading = null;
    try {
      newReading = await updateReadingForEdit(base.narration, base.reading || "", newNarr);
      // 待っているあいだに、さらに書き換えられていたら反映しない（次の入力欄から離れたときに改めて更新する）
      setScenes((list) => list.map((x) => (x.id === sceneId && x.narration === newNarr ? { ...x, reading: newReading, readingStale: false } : x)));
    } catch (e) { /* 失敗時は従来どおり「要確認」のまま（手で直すか「整える」を使う） */ }
    finally { setReadingBusyIds((prev) => { const n = new Set(prev); n.delete(sceneId); return n; }); }
    rememberEdit(sc, newNarr, newReading, base.narration);
  };
  // 読み方辞書：読み上げ文を手で直したら、読み方の直しを覚えて次回以降の台本・読み上げに反映する
  const [readingDict, setReadingDict] = useState([]);
  useEffect(() => {
    const off = onReadingDictChange(setReadingDict);
    loadReadingDict(getTtsBaseUrl).then(setReadingDict).catch(() => {});
    return off;
  }, []);
  const readingBaseRef = useRef({}); // 場面id → 直し始める前の読み上げ文
  const [readingLearn, setReadingLearn] = useState(null); // { sceneId, entries, busy }
  const [readingDictOpenId, setReadingDictOpenId] = useState(null);
  // 一覧は新しく登録した順（登録した時刻の無い以前の項目は、その後ろに今までの順で）
  const readingDictNewestFirst = useMemo(() => readingDict.map((e, i) => ({ e, i })).sort((a, b) => (b.e.at || 0) - (a.e.at || 0) || a.i - b.i).map((x) => x.e), [readingDict]);
  const [dictWord, setDictWord] = useState("");
  const [dictKana, setDictKana] = useState("");
  // 以前の不具合で読み上げ文に「ー」が続けて入ってしまった台本（じーぴーてぃーーーー 等）は、開いたときに1つに直す
  useEffect(() => {
    if (!project) return;
    const bad = (l) => (l || []).some((x) => x.reading && /ー{2,}/.test(x.reading));
    if (!bad(project.longScenes) && !bad(project.shortScenes)) return;
    const fix = (l) => (l || []).map((x) => (x.reading && /ー{2,}/.test(x.reading) ? { ...x, reading: collapseLongVowels(x.reading) } : x));
    setProject((p) => (p ? { ...p, longScenes: fix(p.longScenes), shortScenes: fix(p.shortScenes) } : p));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);
  const applyDictToScenes = () => setScenes((list) => list.map((x) => {
    if (!x.reading || x.readingStale) return x;
    const r2 = applyReadingDict(x.reading, x.narration);
    return r2 === x.reading ? x : { ...x, reading: r2 };
  }));
  // [略称の読み] ナレーションに出てくる英字の略称（GAFAM・BAAJA 等）のうち、読み方辞書に無いものを
  // AI（Web検索）で調べて辞書に登録する（登録済みの略称は調べない）。1文字ずつ読んだ形は間違った読みとして入れ、読み上げ文を直す
  const acronymAskedRef = useRef(new Set()); // この画面で調べた略称（見つからなかったものも、もう一度は調べない）
  const [acronymNote, setAcronymNote] = useState("");
  const ensureAcronymReadings = async (lists, context, signal) => {
    const known = new Set(getReadingDict().map((e) => e.word).filter(Boolean));
    const terms = findAcronyms(lists.flat().map((sc) => sc?.narration || "")).filter((t) => !known.has(t) && !acronymAskedRef.current.has(t)).slice(0, 40);
    if (!terms.length) return [];
    terms.forEach((t) => acronymAskedRef.current.add(t));
    let found = [];
    try { found = await lookupAcronymReadings(getTtsBaseUrl(), terms, String(context || "").slice(0, 300), signal); }
    catch (e) { if (e?.name === "AbortError") throw e; terms.forEach((t) => acronymAskedRef.current.delete(t)); return []; }
    // AIが答えなかった略称は、1文字ずつの読みで登録する（次回以降、同じ略称を何度も調べないように）
    for (const t of terms) if (!found.some((f) => f.term === t)) { const sp = spelledVariants(t)[0]; if (sp) found.push({ term: t, reading: sp }); }
    for (const f of found) upsertReading({ word: f.term, reading: f.reading, wrong: spelledVariants(f.term).filter((w) => w !== f.reading && !f.reading.includes(w)), user: true, auto: true });
    if (found.length) {
      await saveReadingDict(getTtsBaseUrl);
      setAcronymNote(`略称の読み方を調べて辞書に登録しました：${found.map((f) => `${f.term}＝${f.reading}`).join("、")}`);
    }
    return found;
  };
  const withDictReadings = (list) => list.map((x) => {
    if (!x.reading || x.readingStale) return x;
    const r2 = applyReadingDict(x.reading, x.narration);
    return r2 === x.reading ? x : { ...x, reading: r2 };
  });
  const handleReadingBlur = async (sceneId) => {
    const before = readingBaseRef.current[sceneId];
    delete readingBaseRef.current[sceneId];
    const sc = scenes.find((x) => x.id === sceneId);
    if (before == null || !sc || before === sc.reading || !sc.reading) return;
    setReadingLearn({ sceneId, entries: [], busy: true });
    let entries = [];
    try { entries = await extractReadingFixes(sc.narration, before, sc.reading); } catch (e) { entries = []; }
    if (!entries.length) { setReadingLearn(null); return; }
    // 直した部分を前後の文字ごと覚える（例：けーどろーだうんあい→けーでぃーでぃーあい）。次回からはこの形のまま置き換える
    const ctx = readingEditContext(before, sc.reading);
    if (ctx) entries = entries.map((e) => ({ ...e, ctx: [ctx] }));
    entries.forEach((e) => upsertReading(e));
    saveReadingDict(getTtsBaseUrl);
    applyDictToScenes(); // ほかの場面の同じ読み違いもすぐに直す
    setReadingLearn({ sceneId, entries, busy: false });
  };
  const undoReadingLearn = () => {
    (readingLearn?.entries || []).forEach((e) => removeReading(e));
    saveReadingDict(getTtsBaseUrl);
    setReadingLearn(null);
  };
  const [dictMsg, setDictMsg] = useState("");
  const addDictEntry = () => {
    // 読みの空白（全角・半角）と中黒は外し、カタカナはひらがなにする
    const w = dictWord.trim(), k = katakanaToHiraganaLocal(dictKana.replace(/[\s\u3000・]/g, ""));
    if (!w) { setDictMsg("語を入れてください"); return; }
    if (!k) { setDictMsg("読みを入れてください"); return; }
    if (!/^[ぁ-ゟー]+$/.test(k)) { setDictMsg(`読みはひらがな（またはカタカナ）だけで入れてください：「${k.replace(/[ぁ-ゟー]/g, "")}」が使えません`); return; }
    if (w.length > 20 || k.length > 30) { setDictMsg("語は20文字、読みは30文字までです"); return; }
    upsertReading({ word: w, reading: k, wrong: [], user: true });
    saveReadingDict(getTtsBaseUrl);
    setDictWord(""); setDictKana(""); setDictMsg(`「${w}＝${k}」を登録しました`);
  };
  const deleteDictEntry = (e) => { removeReading(e); saveReadingDict(getTtsBaseUrl); };
  // 場面ごとの「ナレーション変更」：スライド（図解）は変えず、ナレーションだけをAIで変える
  const [narrAiOpenId, setNarrAiOpenId] = useState(null);
  const [narrAiText, setNarrAiText] = useState("");
  const [narrAiBusy, setNarrAiBusy] = useState(false);
  const [narrAiError, setNarrAiError] = useState("");
  const runNarrationAi = async (sceneId) => {
    if (!project) return;
    setNarrAiBusy(true); setNarrAiError("");
    try {
      const idx = scenes.findIndex((s) => s.id === sceneId);
      const cur = scenes[idx];
      if (!cur) throw new Error("場面が見つかりません。");
      const neighbors = [scenes[idx - 1], scenes[idx + 1]].filter(Boolean).map((s) => s.narration);
      const { narration, reading } = await rewriteNarration(genInput(), project.videoTitle, narrAiText.trim(), cur, neighbors, format);
      patchScene(sceneId, { narration, reading, readingStale: false });
      rememberEdit(cur, narration, reading, cur.narration); // [Stage E-17] AIで直した結果も、次回以降の台本に反映する
      setNarrAiOpenId(null); setNarrAiText("");
    } catch (e) { setNarrAiError(errMsg(e)); }
    finally { setNarrAiBusy(false); }
  };
  const [editVisualId, setEditVisualId] = useState(null);
  // 読み上げ文は最初から表示する（閉じた場面だけを覚える）
  const [readingClosedIds, setReadingClosedIds] = useState(() => new Set());
  const toggleReading = (id) => setReadingClosedIds((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // ---------------- 画像（権利を確認したものだけ・場面ごと） ----------------
  const [images, setImages] = useState([]);
  // [背景の復元] 背景が外れた場面のうち、加工した背景（poly-bg-／blur-bg-＋場面id）が画像ライブラリに残っているもの
  const bgRecover = useMemo(() => recoverableBackgrounds(scenes || [], images || []), [scenes, images]);
  const [bgRecoverHidden, setBgRecoverHidden] = useState("");
  const restoreBackgrounds = () => {
    const m = new Map(bgRecover.map((x) => [x.sceneId, x.imageId]));
    setScenes((list) => list.map((s) => (!s.bgImageId && m.has(s.id) ? { ...s, bgImageId: m.get(s.id) } : s)));
  };
  const refreshImages = () => listImages().then(setImages).catch(() => {});
  const imageCreditOf = (id) => images.find((im) => im.id === id)?.credit || null;
  // [Web画像検索] ネット上の画像（スクショ）を、ポリゴン風・ボカシに加工しないまま使っているか
  const isUnprocessedWeb = (id) => { const c = id ? imageCreditOf(id) : null; return !!(c?.web && !c?.modified); };
  // スライドに重ねる画像の表記：フリー素材は出典（提供元・作者／ライセンス）、AI生成は「AI生成のイメージ」、それ以外は「イメージ」
  useEffect(() => { refreshImages(); }, []);
  // グラフ作成ページ（/chart-studio/）など、別タブ・別ウィンドウで画像ライブラリに保存してからこのタブに
  // 戻ってきたときに一覧が古いままにならないよう、このタブが前面に戻るたびに読み直す
  // （IndexedDBへの書き込みは他タブに自動通知されないため、マウント時の1回読み込みだけでは追従しない）。
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") refreshImages(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", onVisible); };
  }, []);
  const [imageEls, setImageEls] = useState({});
  useEffect(() => {
    const urls = [];
    const els = {};
    let left = images.length;
    if (!left) { setImageEls({}); return; }
    images.forEach((im) => {
      const u = URL.createObjectURL(im.blob); urls.push(u);
      const el = new Image(); el.onload = () => { left -= 1; if (left <= 0) setImageEls({ ...els }); }; el.onerror = el.onload; el.src = u; els[im.id] = el;
    });
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [images]);
  const [rightsPendingId, setRightsPendingId] = useState(null);
  // adjust：添付したあと、サイズ・位置の調整画面を開く（ファイル選択・ライブラリ・フリー素材。AIで生成した画像は枠に合わせて作るので開かない）
  // [背景に追加] slot="bg" のときは、スライドはそのままで背景に敷く（bgImageId）。それ以外は画像の場面に差し替える（imageId）
  const [pickSlot, setPickSlot] = useState("image");
  // 場面ごとに開いている画像の行（"image"＝画像・スライドの差し替え、"bg"＝背景の挿入、未設定＝閉じている）
  const [openSlots, setOpenSlots] = useState({});
  const openSlotOf = (sc) => openSlots[sc.id] || null;
  const toggleAddSlot = (sceneId, slot) => {
    const next = openSlots[sceneId] === slot ? null : slot;
    setOpenSlots((m) => ({ ...m, [sceneId]: next }));
    if (next) setPickSlot(next);
    // 行を閉じた・切り替えたら、その場面で開いている選択画面（ライブラリ・フリー素材・画像検索）も閉じる
    if (rightsPendingId === sceneId) setRightsPendingId(null);
    if (freeOpenId === sceneId) setFreeOpenId(null);
    if (webOpenId === sceneId) setWebOpenId(null);
  };
  const [bgFitOpenId, setBgFitOpenId] = useState(null);
  const putSceneImage = (sceneId, imageId, slot) => setScenes((list) => list.map((s) => (s.id !== sceneId ? s
    : slot === "bg" ? { ...s, bgImageId: imageId, bgFit: undefined }
      : { ...s, imageId, imageFit: undefined, visual: { ...s.visual, kind: "image", emphasis: s.visual.kind === "image" ? s.visual.emphasis : "" },
        preImage: s.visual.kind === "image" ? s.preImage : { kind: s.visual.kind, emphasis: s.visual.emphasis } })));
  const attachImage = async (sceneId, file, credit, { adjust = true, slot = "image" } = {}) => {
    if (!file || !file.type.startsWith("image/")) { alert("画像ファイルを選んでください"); return; }
    const im = await saveImage(file, credit?.caption, credit);
    await refreshImages();
    putSceneImage(sceneId, im.id, slot);
    setRightsPendingId(null);
    if (adjust) (slot === "bg" ? setBgFitOpenId : setFitOpenId)(sceneId);
    // [Stage E-11] 画像を添付したら、まず変更後のスライドをプレビューに表示する
    const idx = scenes.findIndex((s) => s.id === sceneId);
    if (idx >= 0) previewSceneAt(idx);
  };
  const detachImage = async (sc) => {
    const id = sc.imageId;
    patchScene(sc.id, { imageId: null, imageFit: undefined, ...(sc.preImage ? { visual: { ...sc.visual, kind: sc.preImage.kind, emphasis: sc.preImage.emphasis ?? sc.visual.emphasis }, preImage: undefined } : {}) });
    const usedElsewhere = project && [...project.longScenes, ...project.shortScenes].some((s) => (s.imageId === id && s.id !== sc.id) || s.bgImageId === id);
    if (id && !usedElsewhere) { await deleteImage(id).catch(() => {}); refreshImages(); }
    const idx = scenes.findIndex((s) => s.id === sc.id);
    if (idx >= 0) previewSceneAt(idx);
  };
  // [ライブラリから選ぶ] 既に画像ライブラリ（listImages）にある画像を、新規アップロードせずそのまま場面へ添付する。
  // グラフ作成ページ（/chart-studio/）のスクリーンショットや、他の場面で使った画像・以前の手動アップロード／AI生成画像を
  // 選べるようにするためのもの（attachImageと違い、saveImageは呼ばない＝ライブラリには何も追加しない）。
  const attachExistingImage = (sceneId, imageId, slot = "image") => {
    putSceneImage(sceneId, imageId, slot);
    setRightsPendingId(null);
    (slot === "bg" ? setBgFitOpenId : setFitOpenId)(sceneId);
    const idx = scenes.findIndex((s) => s.id === sceneId);
    if (idx >= 0) previewSceneAt(idx);
  };
  // [フリー素材を検索] 日本文化動画アプリと同じ検索先（美術館のCC0・Wikimedia Commons・Wikipedia・Openverse・
  // Pixabay/Pexels）から著作権フリーの画像を探し、選んだものを tts-server 経由で取り込んで場面に添付する。
  // 出典（提供元・作者・ライセンス・元ページ）は画像と一緒に保存し、概要欄の「■ 画像クレジット」に自動で載せる。
  const [freeOpenId, setFreeOpenId] = useState(null);
  const [freeQuery, setFreeQuery] = useState("");
  const [freeBusy, setFreeBusy] = useState(false);
  const [freeResults, setFreeResults] = useState([]);
  const [freeTerms, setFreeTerms] = useState([]);
  const [freeError, setFreeError] = useState("");
  const [freePickId, setFreePickId] = useState(null);
  // フリー素材の検索語：2回目以降は前回の検索語、最初は動画全体の主要なテーマの固有名詞（無ければ場面の見出し）
  const freeDefaultQuery = (sc) => (project?.lastFreeQuery || project?.themeQuery || (sc.visual?.heading || sc.caption || topic || "").replace(/[「」『』【】]/g, " ").trim().slice(0, 40));
  const runFreeSearch = async (sc, q) => {
    const kw = (q ?? freeQuery).trim();
    if (!kw) return;
    setProject((p) => (p && p.lastFreeQuery !== kw ? { ...p, lastFreeQuery: kw } : p)); // 次に開いたときは、この語で検索する
    setFreeBusy(true); setFreeError(""); setFreeResults([]); setFreeTerms([]);
    try {
      const r = await searchFreeImages(kw, { context: `${topic}／${sc.narration || ""}`.slice(0, 400) });
      setFreeResults(r.items); setFreeTerms(r.terms);
      if (!r.items.length) setFreeError("見つかりませんでした。別の言葉（英語・固有名詞など）で試してください。");
    } catch (e) {
      setFreeError(e?.message || String(e));
    } finally {
      setFreeBusy(false);
    }
  };
  const openFreeSearch = async (sc) => {
    if (freeOpenId === sc.id) { setFreeOpenId(null); return; }
    setFreeOpenId(sc.id); setFreeResults([]); setFreeTerms([]); setFreeError(""); setRightsPendingId(null); setWebOpenId(null);
    let q = project?.lastFreeQuery || project?.themeQuery || "";
    if (!q && project) {
      // まだテーマの検索語が無い（以前に作った台本など）：動画のタイトル・テーマから決めて、台本に覚えておく
      setFreeQuery(""); setFreeBusy(true);
      try { q = await themeSearchQuery(project.videoTitle || topic, project.topic || topic); } catch (e) { q = ""; }
      setFreeBusy(false);
      if (q) setProject((p) => (p ? { ...p, themeQuery: q } : p));
    }
    if (!q) q = freeDefaultQuery(sc);
    setFreeQuery(q);
    if (q) runFreeSearch(sc, q);
  };
  const pickFreeImage = async (sc, c) => {
    setFreePickId(c.id); setFreeError("");
    try {
      const { file, credit } = await fetchFreeImage(c);
      await attachImage(sc.id, file, credit, { slot: pickSlot });
      setFreeOpenId(null);
    } catch (e) {
      setFreeError(e?.message || String(e));
    } finally {
      setFreePickId(null);
    }
  };
  // [ポリゴン風に加工] 場面の画像をポリゴン風にした画像を新しく保存して付け替える（元の画像はライブラリに残す）。
  // フリー素材の出典は引き継ぎ、概要欄のクレジットに「ポリゴン風に加工」と書く
  const [polyOpenId, setPolyOpenId] = useState(null);
  // 加工の画面を開くときのタブ（"poly"＝ポリゴン風、"blur"＝ボカシ）
  const [polyTool, setPolyTool] = useState("poly");
  const modifiedLabel = (mode) => (mode === "blur" ? "ボカシ加工" : "ポリゴン風に加工");
  // サイズ調整の画面から「ポリゴン風に加工へ」で進んだ場面。加工を終えたら、サイズ調整の画面に戻す
  const polyThenFitRef = useRef(null);
  // [画像のサイズ・位置を調整] 開いている場面のid
  const [fitOpenId, setFitOpenId] = useState(null);
  const applyPolygon = async (sc, blob, mode) => {
    const old = images.find((im) => im.id === sc.imageId);
    const credit = old?.credit ? { ...old.credit, modified: modifiedLabel(mode) } : undefined;
    // AIで生成した画像を加工したときは、名前の先頭に ai- を残す（スライドの「※AI生成のイメージ」の表記を消さないため）
    const file = new File([blob], `${/^ai-/i.test(old?.name || "") ? "ai-" : ""}${mode === "blur" ? "blur" : "poly"}-${sc.id}-${Date.now()}.png`, { type: blob.type || "image/png" });
    const im = await saveImage(file, old?.caption, credit);
    await refreshImages();
    setScenes((list) => list.map((s) => (s.id === sc.id ? { ...s, imageId: im.id } : s)));
    setPolyOpenId(null);
    if (polyThenFitRef.current === sc.id) { polyThenFitRef.current = null; setFitOpenId(sc.id); }
    const idx = scenes.findIndex((s) => s.id === sc.id);
    if (idx >= 0) previewSceneAt(idx);
  };
  // [背景をポリゴン風に加工] 背景の画像をポリゴン風にした画像を新しく保存して付け替える（濃さ・見せ方はそのまま）
  const [bgPolyOpenId, setBgPolyOpenId] = useState(null);
  const bgPolyThenFitRef = useRef(null);
  const applyBgPolygon = async (sc, blob, mode) => {
    const old = images.find((im) => im.id === sc.bgImageId);
    const credit = old?.credit ? { ...old.credit, modified: modifiedLabel(mode) } : undefined;
    const file = new File([blob], `${/^ai-/i.test(old?.name || "") ? "ai-" : ""}${mode === "blur" ? "blur" : "poly"}-bg-${sc.id}-${Date.now()}.png`, { type: blob.type || "image/png" });
    const im = await saveImage(file, old?.caption, credit);
    await refreshImages();
    setScenes((list) => list.map((s) => (s.id === sc.id ? { ...s, bgImageId: im.id } : s)));
    setBgPolyOpenId(null);
    if (bgPolyThenFitRef.current === sc.id) { bgPolyThenFitRef.current = null; setBgFitOpenId(sc.id); }
    const idx = scenes.findIndex((s) => s.id === sc.id);
    if (idx >= 0) previewSceneAt(idx);
  };
  // [今の画像・背景をすぐ加工] 拡大画面を開かずに、決まった強さでポリゴン風・ボカシにして付け替える。
  // プレビューの再生（ナレーション・進行）は止めない。細かく直したいときは、各行の「ポリゴン風に加工」「ボカシを直す」から拡大画面で直す
  const QUICK_BLUR_STRENGTH = 10;
  const QUICK_POLY = { detail: 2000, edgeWeight: 0.5 };
  const [quickBusy, setQuickBusy] = useState(""); // "<場面id>:<slot>:<tool>"＝加工中
  const isBlurredImage = (im) => !!im && (/ボカシ/.test(im.credit?.modified || "") || /^(?:ai-)?blur-/i.test(im.name || ""));
  const quickProcess = async (sc, slot, tool) => {
    const id = slot === "bg" ? sc.bgImageId : sc.imageId;
    const old = images.find((im) => im.id === id);
    if (!old || quickBusy) return;
    if (old.credit && /\bND\b|NoDerivs|改変禁止/i.test(`${old.credit.source || ""} ${old.credit.credit || ""}`)) { setImgGenError("この画像は改変禁止（ND）のライセンスのため、加工できません。"); return; }
    setQuickBusy(`${sc.id}:${slot}:${tool}`); setImgGenError("");
    try {
      const blob = tool === "blur" ? await blurImage(old.blob, { strength: QUICK_BLUR_STRENGTH }) : await lowPolyImage(old.blob, QUICK_POLY);
      const mode = tool === "blur" ? "blur" : "local";
      const credit = old.credit ? { ...old.credit, modified: modifiedLabel(mode) } : undefined;
      const file = new File([blob], `${/^ai-/i.test(old.name || "") ? "ai-" : ""}${tool === "blur" ? "blur" : "poly"}-${slot === "bg" ? "bg-" : ""}${sc.id}-${Date.now()}.png`, { type: blob.type || "image/png" });
      const im = await saveImage(file, old.caption, credit);
      await refreshImages();
      setScenes((list) => list.map((s) => (s.id === sc.id ? { ...s, [slot === "bg" ? "bgImageId" : "imageId"]: im.id } : s)));
      // 再生中でなければ、その場面を表示する（再生中・準備中は進行を止めない）
      if (!isPlayingRef.current && !playPrep) { const idx = scenes.findIndex((s) => s.id === sc.id); if (idx >= 0) previewSceneAt(idx); }
    } catch (e) { setImgGenError(`${tool === "blur" ? "ボカシ" : "ポリゴン風"}の加工に失敗しました：${errMsg(e)}`); }
    finally { setQuickBusy(""); }
  };
  // 背景の行の「ボカシ加工」：1回目は強さ10ですぐぼかす。ぼかした背景なら、拡大画面で範囲・強さを直す
  const quickBlurBg = (sc) => {
    const old = images.find((im) => im.id === sc.bgImageId);
    if (isBlurredImage(old)) { setPolyTool("blur"); setBgPolyOpenId(sc.id); return; }
    quickProcess(sc, "bg", "blur");
  };
  const quickBlurBusyId = quickBusy.endsWith(":bg:blur") ? quickBusy.split(":")[0] : null;
  // [Web画像検索] スライドの人物・建物・地名などを通常の画像検索（Google・Bing）で探し、画面の撮影または貼り付けで取り込む。
  // 取り込んだら、そのまま加工（ポリゴン風／ボカシ）の画面へ進み、加工のあとはサイズ・位置の調整へ進む
  const [webOpenId, setWebOpenId] = useState(null);
  const sceneTexts = (sc, withNarration = false) => [sc.visual?.heading, sc.visual?.subheading, sc.visual?.emphasis, ...(sc.visual?.items || []).map((it) => `${it.label || ""} ${it.text || ""}`), sc.caption, withNarration ? sc.narration : ""].filter(Boolean);
  const hasNames = (sc) => findProperNouns(sceneTexts(sc), 1).length > 0;
  const openWebSearch = (sc, slot) => {
    const same = webOpenId === sc.id && pickSlot === slot;
    setPickSlot(slot); setFreeOpenId(null); setRightsPendingId(null);
    setWebOpenId(same ? null : sc.id);
  };
  const attachWebImage = async (sc, file, credit) => {
    const slot = pickSlot;
    await attachImage(sc.id, file, credit, { slot, adjust: false });
    setWebOpenId(null);
    setPolyTool("poly");
    if (slot === "bg") { bgPolyThenFitRef.current = sc.id; setBgPolyOpenId(sc.id); }
    else { polyThenFitRef.current = sc.id; setPolyOpenId(sc.id); }
  };
  // 場面ごとに「AIで生成」：既存のimagePrompt（台本生成時にAIが用意した英語のプロンプト案）で1枚生成し、そのまま添付する
  const [imgGenBusyId, setImgGenBusyId] = useState(null);
  const [imgGenError, setImgGenError] = useState("");
  const genSceneImage = async (sc, slot = "image") => {
    // 画像の説明（台本の生成時にAIが用意）が無い場面は、スライドの見出しから作る
    const prompt = sc.visual.imagePrompt || `An illustrative image for a Japanese news explainer slide about: ${[sc.visual.heading, sc.visual.subheading, sc.caption].filter(Boolean).join(" / ")}. No text, no letters, no logos, no real identifiable people.`;
    setImgGenBusyId(sc.id); setImgGenError("");
    try {
      const blob = await generateImage(withStyleHint(prompt, imageStyleHint), format === "short" ? "9:16" : "16:9");
      const file = new File([blob], `ai-${sc.id}-${Date.now()}.png`, { type: blob.type || "image/png" });
      await attachImage(sc.id, file, undefined, { adjust: slot === "bg", slot });
    } catch (e) { setImgGenError(errMsg(e)); }
    finally { setImgGenBusyId(null); }
  };
  // 場面ごとに「AI生成（参考画像）」：選んだ参考画像をモデルにして、人物・建物・しぐさ・姿勢は似せたまま、
  // 構図・配置を組み替えたオリジナルの画像をAIで生成し、そのまま添付する（参考画像そのものは使わない）
  const genSceneImageFromRef = async (sc, slot, file) => {
    setImgGenBusyId(sc.id); setImgGenError("");
    try {
      const ref = await imageFileToBase64Jpeg(file, 1536);
      const aspect = format === "short" ? "9:16" : "16:9";
      const about = [sc.visual.heading, sc.visual.subheading, sc.caption].filter(Boolean).join(" / ");
      const prompt = [
        "Use the attached image only as a reference model, and generate a NEW, original image.",
        `The image is for a Japanese news explainer video slide${about ? ` about: ${about}` : ""}.`,
        "Keep the same kind of subjects as the reference: similar people (appearance, clothing, gestures and posture), similar buildings, places and objects.",
        "But recompose the scene: use a different camera angle and framing, rearrange the position and layout of the subjects, and change the background arrangement, so that the result is clearly a different picture from the reference — not a copy, trace or crop of it.",
        `Photorealistic, natural lighting, ${aspect === "16:9" ? "landscape 16:9" : "portrait 9:16"} composition.`,
        "Do not include any text, letters, captions, logos or watermarks.",
      ].join(" ");
      const blob = await generateImage(withStyleHint(prompt, imageStyleHint), aspect, undefined, ref);
      const out = new File([blob], `ai-ref-${sc.id}-${Date.now()}.png`, { type: blob.type || "image/png" });
      await attachImage(sc.id, out, undefined, { adjust: false, slot });
      // できた画像は、そのままポリゴン風・ボカシの加工画面へ進む（加工しない場合は閉じる）。そのあとサイズ・位置（背景は濃さも）の調整へ進む
      setFreeOpenId(null); setWebOpenId(null); setRightsPendingId(null);
      setPolyTool("poly");
      if (slot === "bg") { bgPolyThenFitRef.current = sc.id; setBgPolyOpenId(sc.id); }
      else { polyThenFitRef.current = sc.id; setPolyOpenId(sc.id); }
    } catch (e) { setImgGenError(errMsg(e)); }
    finally { setImgGenBusyId(null); }
  };

  // ---------------- アバター（長尺動画作成と共通の保存データ） ----------------
  const [avatars, setAvatars] = useState([]);
  // [共通化] 長尺動画作成（S&P500／SOXL）と同じ保存キーを使い、どちらで選んだ人物も引き継ぐ。
  // 旧キー（explainer-avatar-v1）に既存の選択があれば、初回だけそれを引き継ぐ（今までの選択を失わないため）
  const [avatarId, setAvatarId] = useState(() => { try { return localStorage.getItem("video-avatar-v1") || localStorage.getItem("explainer-avatar-v1") || null; } catch (e) { return null; } });
  useEffect(() => { try { if (avatarId) localStorage.setItem("video-avatar-v1", avatarId); } catch (e) { /* ignore */ } }, [avatarId]);
  const [avatarObj, setAvatarObj] = useState(null);
  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false);
  const avatarUrlsRef = useRef([]);
  const seekPosRef = useRef(0);
  const refreshAvatars = async () => {
    try { const items = await listAvatars(); setAvatars(items); setAvatarId((prev) => (prev && items.some((m) => m.id === prev) ? prev : items[0]?.id ?? null)); }
    catch (e) { console.warn("アバターを読み込めません", e); }
  };
  useEffect(() => { refreshAvatars(); }, []);
  const curAvatar = avatars.find((a) => a.id === avatarId) ?? null;
  const clipSig = curAvatar ? curAvatar.clips.map((c) => (c ? `${c.name}:${c.blob.size}` : "-")).join("|") : "";
  useEffect(() => {
    avatarUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    avatarUrlsRef.current = [];
    setAvatarObj(null);
    if (!curAvatar) return;
    const blobs = curAvatar.clips.filter(Boolean);
    if (!blobs.length) return;
    let cancelled = false;
    const vids = blobs.map((c) => { const v = document.createElement("video"); const url = URL.createObjectURL(c.blob); avatarUrlsRef.current.push(url); v.muted = true; v.loop = false; v.playsInline = true; v.preload = "auto"; v.src = url; return v; });
    Promise.all(vids.map((v) => new Promise((res) => { if (v.readyState >= 2) { res(); return; } v.addEventListener("loadeddata", () => res(), { once: true }); v.addEventListener("error", () => res(), { once: true }); }))).then(() => {
      if (cancelled) return;
      const av = new VideoAvatar(vids, { keyOn: curAvatar.keyOn, tol: curAvatar.tol, zoom: curAvatar.zoom });
      av.onRedraw = () => { const r = rendererRef.current; if (r && !isPlayingRef.current) r.draw(seekPosRef.current ?? 0); };
      setAvatarObj(av);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarId, clipSig]);
  useEffect(() => {
    if (avatarObj && curAvatar) { avatarObj.setOptions({ keyOn: curAvatar.keyOn, tol: curAvatar.tol, zoom: curAvatar.zoom }); const r = rendererRef.current; if (r && !isPlayingRef.current) r.draw(seekPosRef.current ?? 0); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curAvatar?.keyOn, curAvatar?.tol, curAvatar?.zoom, avatarObj]);
  const patchAvatar = (id, patch) => setAvatars((prev) => prev.map((a) => { if (a.id !== id) return a; const nx = { ...a, ...patch }; saveAvatar(nx).catch((err) => console.warn(err)); return nx; }));
  const addAvatar = async () => { const a = newAvatar(`アバター${avatars.length + 1}`); try { await saveAvatar(a); } catch (err) { alert("登録できませんでした"); return; } await refreshAvatars(); setAvatarId(a.id); };
  // アバターの表示のオン／オフ。今の台本に反映し、新しく作る台本の既定にして、予約（自動生成・すぐ作成）の設定にも保存する
  const setAvatarOn = async (on) => {
    setProject((p) => (p ? { ...p, avatar: on } : p));
    setAvatarDefault(on); avatarDefaultRef.current = on;
    try { localStorage.setItem("explainer-avatar-on-v1", on ? "1" : "0"); } catch (e) { /* ignore */ }
    setAvatarSyncMsg("予約に反映中…");
    try {
      const cur = await getDraftState();
      await saveDraftSchedule({ ...cur.schedule, avatar: on }, false);
      setAvatarSyncMsg(`予約にも反映しました（自動生成・「すぐ作成」の動画も、アバター${on ? "あり" : "なし"}で作ります）`);
      setDraftReloadKey((k) => k + 1);
    } catch (e) {
      setAvatarSyncMsg("予約には反映できませんでした（読み上げサーバーが止まっている可能性があります。起動後にもう一度切り替えてください）");
    }
  };
  useEffect(() => { if (!avatarSyncMsg || avatarSyncMsg.endsWith("…")) return; const t = setTimeout(() => setAvatarSyncMsg(""), 10000); return () => clearTimeout(t); }, [avatarSyncMsg]);
  const AvatarToggle = () => (
    <div className="flex flex-col gap-0.5 mb-1">
      <label className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textDim }} title="オフにすると、人物の領域をなくして、スライド（図解・画像）を画面いっぱいに表示します。予約の自動生成・「すぐ作成（裏で）」で作る動画にも同じ設定を使います">
        <input type="checkbox" checked={avatarOn} onChange={(e) => setAvatarOn(e.target.checked)} /> アバター（人物）を表示（オフで人物を出さず、スライドを全画面で表示。予約にも反映）
      </label>
      {avatarSyncMsg && <span className="text-[10px]" style={{ color: avatarSyncMsg.includes("できません") ? C.amber : C.teal }}>{avatarSyncMsg}</span>}
    </div>
  );
  const removeAvatarHandler = async (id) => { if (!confirm("このアバター（動画も含む）を登録から削除しますか？（長尺動画作成からも消えます）")) return; try { await deleteAvatar(id); } catch (err) { console.warn(err); } refreshAvatars(); };
  const setAvatarClip = (id, slot, file) => {
    const a = avatars.find((x) => x.id === id); if (!a) return;
    if (file && !(file.type.startsWith("video/") || /\.(mp4|m4v|mov|webm)$/i.test(file.name))) { alert(`動画ではありません: ${file.name}`); return; }
    const clips = a.clips.slice(); while (clips.length < MAX_CLIPS) clips.push(null);
    clips[slot] = file ? { name: file.name, blob: file } : null;
    patchAvatar(id, { clips });
  };

  // ---------------- 声（ローカルTTS・AivisSpeech・登録した声：長尺動画作成と共通） ----------------
  const mixerRef = useRef(null);
  const mixer = () => (mixerRef.current ??= new AudioMixer());
  const [voices, setVoices] = useState([]);
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  // 声：preferredVoice＝選んだ声（保存する）／voiceIndex＝いま実際に使う声。
  // 再起動の直後はAivisSpeech等の起動が遅く、選んだ声がまだ一覧に無いことがある。そのあいだは一時的にほかの声で鳴らすが、
  // 選んだ声（保存）は書き換えない（以前はここで上書きして、登録した声が消えたように見えていた）。一覧に出たら自動で戻す
  const [preferredVoice, setPreferredVoice] = useState(() => { try { return localStorage.getItem("video-voice-v1") || ""; } catch (e) { return ""; } });
  const [voiceIndex, setVoiceIndexState] = useState(preferredVoice);
  const setVoiceIndex = (v) => { setVoiceIndexState(v); setPreferredVoice(v); try { localStorage.setItem("video-voice-v1", v); } catch (e) { /* ignore */ } };
  const setVoiceTemp = (v) => setVoiceIndexState(v); // 一時的に使う声（保存しない）
  const [voiceNote, setVoiceNote] = useState("");
  const [sliderLocks, setSliderLocks] = useState(loadSliderLocks);
  const toggleSliderLock = (key, value) => setSliderLocks((prev) => { const nx = { ...prev, [key]: { locked: !prev[key]?.locked, value } }; saveSliderLocks(nx); return nx; });
  const updateLocked = (key, value) => setSliderLocks((prev) => { if (!prev[key]?.locked) return prev; const nx = { ...prev, [key]: { locked: true, value } }; saveSliderLocks(nx); return nx; });
  const [rate, setRate] = useState(() => sliderInitValue("rate", 1.0));
  const [pitch, setPitch] = useState(() => sliderInitValue("pitch", 1.0));
  // 声の一覧（ローカルTTSサーバー＋AivisSpeech）。AivisSpeechは起動に時間がかかるため、
  // ページを開いた後に起動した場合も拾えるよう、AivisSpeechの声が見つかるまで画面に戻ったとき・一定間隔で読み直す
  const [voicesRefreshing, setVoicesRefreshing] = useState(false);
  const refreshVoices = async () => {
    setVoicesRefreshing(true);
    const serverVoices = await mixer().listServerVoices().catch(() => []);
    const aivisVoices = await listAivisVoices(4000).catch(() => []);
    const all = [...serverVoices, ...aivisVoices];
    setVoices(all); setVoicesLoaded(true); setVoicesRefreshing(false);
    voicesRef.current = all;
    return aivisVoices.length > 0;
  };
  useEffect(() => {
    let stop = false, timer = 0, tries = 0;
    const loop = async () => {
      const found = await refreshVoices();
      tries += 1;
      if (!stop && !found && tries < 12) timer = window.setTimeout(loop, 10000);
    };
    loop();
    const onFocus = () => { if (!voicesRef.current.some(isAivisVoice)) refreshVoices(); };
    window.addEventListener("focus", onFocus);
    return () => { stop = true; clearTimeout(timer); window.removeEventListener("focus", onFocus); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const voicesRef = useRef([]);
  useEffect(() => { voicesRef.current = voices; }, [voices]);
  const avatarGender = avatarObj && curAvatar ? curAvatar.gender : "male";
  const voiceChoices = useMemo(() => voices.filter((v) => { const g = voiceGender(v); return g === null || g === avatarGender; }), [voices, avatarGender]);
  const nonAivisVoiceChoices = useMemo(() => voiceChoices.filter((v) => !isAivisVoice(v)), [voiceChoices]);
  // 選んだ声が一覧にあればそれを使い、まだ無ければ（AivisSpeechの起動待ちなど）一時的に一覧の最初の声を使う（選んだ声は保存したまま）
  useEffect(() => {
    const want = resolveVoiceIn(voiceChoices, preferredVoice);
    if (want && voiceChoices.includes(want)) { if (voiceIndex !== want) setVoiceTemp(want); }
    else if (voiceChoices.length > 0 && !voiceChoices.includes(voiceIndex)) setVoiceTemp(voiceChoices[0]);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [voiceChoices, voiceIndex, preferredVoice]);
  const [voicePresets, setVoicePresets] = useState(loadVoicePresets);
  // 登録した声（★）を選んでいるかも保存し、次に開いたときも同じ登録した声・速さ・高さに戻す
  const [activePresetId, setActivePresetIdState] = useState(() => { try { const id = localStorage.getItem("video-voice-preset-active-v1") || null; return id && loadVoicePresets().some((p) => p.id === id) ? id : null; } catch (e) { return null; } });
  const setActivePresetId = (id) => { setActivePresetIdState(id); try { if (id) localStorage.setItem("video-voice-preset-active-v1", id); else localStorage.removeItem("video-voice-preset-active-v1"); } catch (e) { /* ignore */ } };
  useEffect(() => {
    const p = activePresetId ? voicePresets.find((x) => x.id === activePresetId) : null;
    if (!p) return;
    if (p.voice && p.voice !== preferredVoice) setVoiceIndex(p.voice);
    if (p.rate) setRate(p.rate);
    if (p.pitch) setPitch(p.pitch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 選んだ声が使えない（一時的にほかの声で鳴らしている）／Windows（Microsoft）の声しか無い
  const isWindowsVoice = (v) => /^(sapi|oc):/.test(v || "");
  const onlyWindowsVoices = voicesLoaded && voices.length > 0 && voices.every(isWindowsVoice);
  const preferredMissing = voicesLoaded && !!preferredVoice && !voices.includes(resolveVoiceIn(voices, preferredVoice));
  const voiceProblem = onlyWindowsVoices
    ? `AivisSpeech・Googleの声に接続できず、Microsoftの声しか使えません${preferredMissing ? `（選んだ声「${voiceLabel(preferredVoice)}」が見つかりません）` : ""}。AivisSpeechを起動して（Googleの声は読み上げサーバーの設定を確認して）「声の一覧を更新」を押してください。このままでは動画の書き出しを止めます。`
    : preferredMissing ? `選んだ声「${voiceLabel(preferredVoice)}」が今は使えないため、一時的に「${voiceLabel(voiceIndex)}」で鳴らしています（選んだ声は保存したままです）。AivisSpeechを起動して「声の一覧を更新」を押してください。このままでは動画の書き出しを止めます。` : "";
  const [presetName, setPresetName] = useState("");
  const savePresetsList = (list) => { setVoicePresets(list); saveVoicePresets(list); };
  const SAMPLE = "きょうは、にゅーすの、ぽいんとを、わかりやすく、かいせつします。";
  const speak = async (reading, voiceId = voiceIndex, r = rate, p = pitch) => {
    if (!voiceId) return;
    try {
      mixer().stopNarration();
      const fb = nonAivisVoiceChoices[0] ?? "";
      const { buffer, usedFallback } = await mixer().fetchNarrationBufferSmart(reading, r, voiceId, p, fb);
      if (usedFallback) { setVoiceTemp(fb); setVoiceNote("AivisSpeechに接続できなかったため、一時的にほかの声で鳴らしています（選んだ声は保存したままです）。"); }
      if (buffer) mixer().playBufferAfter(buffer, 0);
    } catch (e) { alert(`音声合成に失敗しました（ローカルTTSサーバー ${getTtsBaseUrl()} が起動しているか確認してください）\n${e?.message ?? e}`); }
  };
  // AivisSpeechの声は「aivis:{スタイルID}:名前」。名前の表記（全角・半角など）が違っても、スタイルIDが同じなら同じ声として扱う
  const resolveVoice = (v) => {
    if (voices.includes(v)) return v;
    const m = /^aivis:(\d+):/.exec(v || "");
    if (m) { const hit = voices.find((x) => x.startsWith(`aivis:${m[1]}:`)); if (hit) return hit; }
    return v;
  };
  const applyPreset = (p0) => { const p = { ...p0, voice: resolveVoice(p0.voice) }; setVoiceIndex(p.voice); setRate(p.rate); setPitch(p.pitch); updateLocked("rate", p.rate); updateLocked("pitch", p.pitch); setActivePresetId(p.id); speak(SAMPLE, p.voice, p.rate, p.pitch); };
  // 他のサイト（investment-shorts等）で登録した声を取り込む。ブラウザの保存領域はサイトごとに別のため、JSONで受け渡す
  const [presetIoOpen, setPresetIoOpen] = useState(false);
  const [presetIoText, setPresetIoText] = useState("");
  const [presetIoNote, setPresetIoNote] = useState("");
  // Stage F-3：平日朝の自動実行は専用の別Chromeプロファイルを使うため、この画面の声・アバター・
  // BGM・背景などの設定をそちらへ引き継ぐ（投資shortsの「設定の引き継ぎ」と同じ考え方）。
  const [profileSnapshotBusy, setProfileSnapshotBusy] = useState(false);
  const [profileSnapshotNote, setProfileSnapshotNote] = useState("");
  // Stage F-5：配信設定パネル（既定は折りたたみ。頻繁に開くものではないため）
  const [autoScheduleOpen, setAutoScheduleOpen] = useState(false);
  const handleExportProfileForAutorun = async () => {
    setProfileSnapshotBusy(true); setProfileSnapshotNote("");
    try {
      const json = await exportVideoProfile();
      const r = await fetch(`${getTtsBaseUrl()}/api/profile-snapshot`, { method: "POST", headers: { "Content-Type": "application/json" }, body: json });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setProfileSnapshotNote(`引き継ぎました（${((j.bytes ?? json.length) / 1048576).toFixed(1)}MB）。次回の自動実行から反映されます。`);
    } catch (e) {
      setProfileSnapshotNote(`⚠ 引き継ぎに失敗しました：${e?.message ?? e}（ローカルサーバーが起動しているかご確認ください）`);
    } finally {
      setProfileSnapshotBusy(false);
    }
  };
  const importPresets = () => {
    let arr;
    try { arr = JSON.parse(presetIoText.trim()); } catch (e) { setPresetIoNote("読み取れませんでした（JSONを貼り付けてください）"); return; }
    if (arr && !Array.isArray(arr)) arr = Array.isArray(arr.presets) ? arr.presets : Object.values(arr);
    const valid = (Array.isArray(arr) ? arr : []).filter((p) => p && typeof p.name === "string" && typeof p.voice === "string").map((p) => ({
      id: typeof p.id === "string" ? p.id : `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      name: p.name, voice: resolveVoice(p.voice), rate: Number(p.rate) || 1, pitch: Number(p.pitch) || 1,
    }));
    if (!valid.length) { setPresetIoNote("取り込める声が見つかりませんでした"); return; }
    const byName = new Map(voicePresets.map((p) => [p.name, p]));
    valid.forEach((p) => byName.set(p.name, { ...p, id: byName.get(p.name)?.id ?? p.id }));
    savePresetsList(Array.from(byName.values()));
    setPresetIoNote(`${valid.length}件の声を取り込みました：${valid.map((p) => p.name).join("、")}`);
    setPresetIoText("");
  };
  const removePreset = (id) => { savePresetsList(voicePresets.filter((p) => p.id !== id)); if (activePresetId === id) setActivePresetId(null); };
  const handleSavePreset = () => {
    const name = presetName.trim(); if (!name) { alert("登録する声の名前を入力してください"); return; }
    const ex = voicePresets.find((p) => p.name === name);
    const preset = { id: ex?.id ?? `${Date.now()}`, name, voice: voiceIndex, pitch, rate };
    savePresetsList(ex ? voicePresets.map((p) => (p.id === ex.id ? preset : p)) : [...voicePresets, preset]);
    setActivePresetId(preset.id); setPresetName("");
  };

  // ---------------- BGM・背景（長尺動画作成の「長尺用」と共通） ----------------
  const [bgms, setBgms] = useState([]);
  // [共通化] 長尺動画作成と同じ保存キーを使い、どちらで選んだBGMも引き継ぐ。
  // 旧キー（explainer-bgm-v1）に既存の選択があれば、初回だけそれを引き継ぐ
  const [activeBgmId, setActiveBgmId] = useState(() => { try { return localStorage.getItem("video-bgm-v1") || localStorage.getItem("explainer-bgm-v1") || ""; } catch (e) { return ""; } });
  useEffect(() => { try { localStorage.setItem("video-bgm-v1", activeBgmId); } catch (e) { /* ignore */ } }, [activeBgmId]);
  const [bgmVolume, setBgmVolume] = useState(() => sliderInitValue("bgmVolume", 25));
  const refreshBgms = () => listBgms(true).then(setBgms).catch(() => {});
  useEffect(() => { refreshBgms(); }, []);
  const activeBgm = bgms.find((b) => b.id === activeBgmId) || null;
  const [bgmUrl, setBgmUrl] = useState(null);
  useEffect(() => { if (!activeBgm) { setBgmUrl(null); return; } const u = URL.createObjectURL(activeBgm.blob); setBgmUrl(u); return () => URL.revokeObjectURL(u); }, [activeBgm]);
  const handleBgmUpload = async (e) => { const f = e.target.files?.[0]; if (!f) return; try { const s = await saveBgm(f, true); await refreshBgms(); setActiveBgmId(s.id); } catch (err) { alert("BGMの保存に失敗しました"); } };
  const handleBgmDelete = async (id) => { await deleteBgm(id, true); if (activeBgmId === id) setActiveBgmId(""); refreshBgms(); };
  // [チャンネルごとの設定] 週次レポート（年100万円投資で1億円を目指すチャンネル）は、解説動画とは別のアバター・声・BGMを使う。
  // モードを切り替えたら、今の設定を切り替え前のチャンネルに保存し、切り替え先のチャンネルの設定を読み込む（初めてなら今の設定のまま）。
  const CHANNEL_KEY = "explainer-channel-profiles-v1";
  const channelOf = (m) => (m === "weekly" ? "weekly" : "explainer");
  const channelRef = useRef(channelOf(mode));
  const readChannels = () => { try { return JSON.parse(localStorage.getItem(CHANNEL_KEY) || "{}") || {}; } catch (e) { return {}; } };
  useEffect(() => {
    const next = channelOf(mode), prev = channelRef.current;
    if (next === prev) return;
    channelRef.current = next;
    const all = readChannels();
    all[prev] = { avatarId, voiceIndex: preferredVoice || voiceIndex, activePresetId, pitch, rate, activeBgmId };
    try { localStorage.setItem(CHANNEL_KEY, JSON.stringify(all)); } catch (e) { /* 無視 */ }
    const p = all[next];
    if (!p) return;
    if (p.avatarId !== undefined) setAvatarId(p.avatarId);
    if (p.voiceIndex) setVoiceIndex(p.voiceIndex);
    setActivePresetId(p.activePresetId ?? null);
    if (p.pitch) setPitch(p.pitch);
    if (p.rate) setRate(p.rate);
    if (p.activeBgmId !== undefined) setActiveBgmId(p.activeBgmId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  useEffect(() => {
    // 切り替えた直後は、読み込んだ切り替え先の設定がそのまま保存される（channelRefは切り替え先になっている）
    const all = readChannels();
    all[channelRef.current] = { avatarId, voiceIndex: preferredVoice || voiceIndex, activePresetId, pitch, rate, activeBgmId };
    try { localStorage.setItem(CHANNEL_KEY, JSON.stringify(all)); } catch (e) { /* 無視 */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarId, voiceIndex, activePresetId, pitch, rate, activeBgmId]);

  const [backgrounds, setBackgrounds] = useState([]);
  // [共通化] 長尺動画作成と同じ保存キーを使い、どちらで選んだ背景も引き継ぐ
  const [activeBackgroundId, setActiveBackgroundId] = useState(() => { try { return localStorage.getItem("video-background-v1") || ""; } catch (e) { return ""; } });
  useEffect(() => { try { localStorage.setItem("video-background-v1", activeBackgroundId); } catch (e) { /* ignore */ } }, [activeBackgroundId]);
  const [backgroundOpacity, setBackgroundOpacity] = useState(() => sliderInitValue("backgroundOpacity", 85));
  const refreshBackgrounds = () => listBackgrounds(true).then((items) => { setBackgrounds(items); setActiveBackgroundId((prev) => (prev && items.some((b) => b.id === prev) ? prev : items[0]?.id ?? "")); }).catch(() => {});
  useEffect(() => { refreshBackgrounds(); }, []);
  const activeBackground = backgrounds.find((b) => b.id === activeBackgroundId) || null;
  const [backgroundImgEl, setBackgroundImgEl] = useState(null);
  useEffect(() => { if (!activeBackground) { setBackgroundImgEl(null); return; } const u = URL.createObjectURL(activeBackground.blob); const img = new Image(); img.onload = () => setBackgroundImgEl(img); img.src = u; return () => URL.revokeObjectURL(u); }, [activeBackground]);
  const handleBackgroundUpload = async (e) => { const f = e.target.files?.[0]; if (!f) return; try { const s = await saveBackground(f, true); await refreshBackgrounds(); setActiveBackgroundId(s.id); } catch (err) { alert("背景画像の保存に失敗しました"); } };
  const handleBackgroundDelete = async (id) => { await deleteBackground(id, true); if (activeBackgroundId === id) setActiveBackgroundId(""); refreshBackgrounds(); };

  const [showSubtitles, setShowSubtitles] = useState(true);
  const [ttsSrc, setTtsSrcState] = useState("reading");
  useEffect(() => { setTtsSrcState(ttsSource); }, []); // 保存した設定は表示のあとで反映（静的に書き出したHTMLと食い違わないように）
  const setTtsSrc = (v) => { ttsSource = v; setTtsSrcState(v); try { localStorage.setItem(TTS_SOURCE_KEY, v); } catch (e) { /* ignore */ } };
  // 参考資料：既定では動画に入れず、概要欄にだけ記載する（入れる場合は長尺の最後に「参考資料」の場面を足す）
  const [sourcesInVideo, setSourcesInVideoState] = useState(() => { try { return localStorage.getItem("explainer-sources-in-video-v1") === "1"; } catch (e) { return false; } });
  // スライドに出す画像の表記
  // ・ポリゴン風に加工した画像：「※AIイメージ」（いつも）
  // ・フリー素材・ボカシ加工した画像：「動画に出典を表示」がオン＝「出典：…」、オフ（既定）＝何も書かない
  // ・自分の画像：「※イメージ」、AIで生成した画像：「※AI生成のイメージ」
  // （出典は概要欄にいつも記載する）
  const slideImageLabels = useMemo(() => {
    const m = {};
    for (const im of images) {
      const c = im.credit, mod = c?.modified || "";
      const poly = /ポリゴン/.test(mod) || (!mod && /^poly-/i.test(im.name || ""));
      const blur = /ボカシ/.test(mod) || /^blur-/i.test(im.name || "");
      if (poly) m[im.id] = ["※AIイメージ"];
      else if (blur || (c && c.source)) m[im.id] = sourcesInVideo && c?.source ? [`出典：${c.source}`, [c.credit, mod ? `（${mod}）` : ""].filter(Boolean).join("")].filter(Boolean) : [];
      else m[im.id] = [/^ai-/i.test(im.name || "") ? "※AI生成のイメージ" : "※イメージ"];
    }
    return m;
  }, [images, sourcesInVideo]);
  const setSourcesInVideo = (on) => {
    setSourcesInVideoState(on);
    try { localStorage.setItem("explainer-sources-in-video-v1", on ? "1" : "0"); } catch (e) { /* ignore */ }
    setProject((p) => {
      if (!p) return p;
      const rest = p.longScenes.filter((s) => s.visual.kind !== "sources");
      if (!on || !p.sources.length) return { ...p, longScenes: rest };
      return { ...p, longScenes: [...rest, sourcesScene(p.sources, Math.max(0, p.chapters.length - 1))] };
    });
  };

  // ---------------- プレビュー・再生・書き出し ----------------
  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const isPlayingRef = useRef(false);
  const rafRef = useRef(0);
  const lastUiRef = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [seekPos, setSeekPos] = useState(0);
  useEffect(() => { seekPosRef.current = seekPos; }, [seekPos]);
  const [totalSec, setTotalSec] = useState(0);
  const [sceneDurs, setSceneDurs] = useState([]);
  // 実測したナレーションの長さ（秒）と、そのときの速さ。速さを変えたときの長さの見込みに使う
  const [narrMeasure, setNarrMeasure] = useState(null);
  const [measuring, setMeasuring] = useState(false);
  const estimatedTotal = useMemo(() => scenes.reduce((a, s) => a + Math.max(s.minSec || 0, (s.narration.length / CHARS_PER_MIN) * 60 / rate + 1.1), 0), [scenes, rate]);
  const displayTotal = totalSec > 0 ? totalSec : estimatedTotal;
  const [isExporting, setIsExporting] = useState(false);
  // 書き出しのキャンセル（録画を止め、途中まで保存したファイルを消す）
  const exportCancelRef = useRef(false);
  const [exportCancelling, setExportCancelling] = useState(false);
  const cancelExport = () => { exportCancelRef.current = true; setExportCancelling(true); };
  const [exportProgress, setExportProgress] = useState(0);
  const [ttsError, setTtsError] = useState(false);
  const [currentSceneIdx, setCurrentSceneIdx] = useState(0);
  const scenesRef = useRef([]);
  useEffect(() => { scenesRef.current = scenes; }, [scenes]);
  const sceneRefs = useRef([]);
  const settingsPanelRef = useRef(null);
  const listRef = useRef(null);
  // 台本・形式が変わったら、実測した長さは使えないので概算に戻す
  useEffect(() => { setTotalSec(0); setSceneDurs([]); setNarrMeasure(null); }, [scenes, format]);
  // 速さを変えたら、実測した全体の長さは使えないので見込みに戻す（ナレーションの実測値は残して比で計算する）
  useEffect(() => { setTotalSec(0); setSceneDurs([]); }, [rate]);
  // [プレビュー中の自動スクロール] プレビュー中（準備中・再生中）は、プレビュー画面と場面一覧の行が画面のいちばん上に来るようにする
  const previewRowRef = useRef(null);
  const alignPreviewToTop = () => {
    const row = previewRowRef.current; if (!row) return;
    const top = row.getBoundingClientRect().top + window.scrollY - 8;
    if (Math.abs(window.scrollY - top) > 4) window.scrollTo({ top, behavior: "auto" });
  };
  const alignSceneCard = (idx) => {
    const el = sceneRefs.current[idx], list = listRef.current;
    if (!el || !list) return;
    // 再生中の場面のカードを、左のプレビュー画面と同じ高さ（上端をそろえる）に表示する。
    // ①右の設定パネルを、場面一覧の上端がプレビュー画面の上端に来るところまでスクロール（一覧の上の見出しは隠れる）
    // ②場面一覧の中を、そのカードが一覧の上端に来るまでスクロールする
    const cvTop = canvasRef.current?.getBoundingClientRect().top;
    const panel = settingsPanelRef.current;
    if (panel && cvTop != null) {
      const d1 = list.getBoundingClientRect().top - Math.max(cvTop, panel.getBoundingClientRect().top);
      if (Math.abs(d1) > 2) panel.scrollTop += d1;
    }
    const delta = el.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (Math.abs(delta) > 2) list.scrollTo({ top: list.scrollTop + delta, behavior: "smooth" });
  };
  useEffect(() => {
    // 再生中に場面が変わったら、ページがずれていても、プレビュー画面を上にそろえ直してからカードを合わせる
    if (isPlayingRef.current) alignPreviewToTop();
    alignSceneCard(currentSceneIdx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSceneIdx]);
  // 読み上げ中の場面の、どの文字まで読み終えたか（ナレーション枠のハイライト用）。音声の長さは prepareAudio で確定する
  const narrDursRef = useRef([]);
  const [readFrac, setReadFrac] = useState(0); // 読み上げ中の場面の、読み終えた割合（0〜1）
  const updateSceneProgress = (progress) => {
    const r = rendererRef.current; if (!r) return;
    const idx = r.getSceneIndexAt(progress);
    setCurrentSceneIdx(idx);
    const localT = r.getSceneLocalTimeAt(progress);
    const dur = narrDursRef.current[idx] || 0;
    setReadFrac(dur > 0 ? Math.min(1, Math.max(0, (localT - 0.3) / dur)) : 0);
  };

  const estDurs = useMemo(() => scenes.map((s) => Math.max(s.minSec || 0, (s.narration.length / CHARS_PER_MIN) * 60 / rate + 1.1)), [scenes, rate]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !project || !scenes.length) { rendererRef.current = null; return; }
    const size = RENDER_SIZE[format];
    canvas.width = size.w; canvas.height = size.h;
    try {
      const r = new ExplainerRenderer(canvas, {
        format, scenes, videoTitle: format === "short" && project.youtube.shortTitle ? project.youtube.shortTitle.replace(/#\S+/g, "").trim() : project.videoTitle,
        kicker: project.kicker, chapterTitles: project.chapters.map((c) => c.title),
        avatar: wideLayout ? null : avatarObj, backgroundImage: backgroundImgEl, backgroundOpacity: backgroundOpacity / 100,
        images: imageEls, imageLabels: slideImageLabels, showSubtitles, showSourceNotes: sourcesInVideo,
        layout: wideLayout ? "full" : "avatar", theme: fullLayout ? "weekly" : "standard",
      });
      r.setDurations(sceneDurs.length === scenes.length ? sceneDurs : estDurs);
      r.setNarrationDurations((sceneDurs.length === scenes.length ? sceneDurs : estDurs).map((d) => Math.max(0, d - 1.1)));
      // 再生中に背景・画像を差し替えて描き直すときは、再生中の長さ・音声をそのまま引き継ぐ（進行・ナレーションを止めない）
      const playing = isPlayingRef.current ? playingPrRef.current : null;
      if (playing && playing.durs.length === scenes.length) { r.setDurations(playing.durs); r.setNarration(playing.bufs); }
      rendererRef.current = r;
      r.draw(seekPosRef.current);
      updateSceneProgress(seekPosRef.current);
    } catch (e) { console.error("ExplainerRenderer init error:", e); rendererRef.current = null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, scenes, format, avatarObj, backgroundImgEl, backgroundOpacity, imageEls, slideImageLabels, showSubtitles, sourcesInVideo, estDurs, fullLayout, wideLayout]);

  const playingPrRef = useRef(null); // 再生中の長さ・音声（再生中に画面を描き直しても引き継ぐ）
  const stopLoop = () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); rafRef.current = 0; isPlayingRef.current = false; };
  // list：音声を用意する場面（省略時は表示中の形式の場面）。表示中でない形式（長尺＋ショートのセット書き出しで
  // ショートを書き出すとき等）は、画面の実測値（長さ表示・読み上げ位置）を上書きしない
  // onStep(k, n)：k場面目の音声ができたら呼ぶ（書き出し画面の進み具合の表示用）。
  // timeoutSec：1場面の音声が、この秒数を過ぎてもできなければ止めてエラーにする（書き出しで止まったままにならないように）
  // ナレーション音声を、同時に NARR_CONCURRENCY 場面ずつ作る（1場面ずつより速い。結果は場面の順番どおり）。
  // 同じ条件の音声は AudioMixer が覚えているので、作り済みの場面はすぐ返る（直した場面だけ作り直す）。
  // isStale()：true を返したら残りを作らずに打ち切る（台本が変わったときの先読み用）
  const synthNarrations = async (list, { onStep, timeoutSec, concurrency = NARR_CONCURRENCY, isStale, strict = false, rateOverride = null } = {}) => {
    const rate0 = rateOverride || rate;
    // strict（書き出し）：AivisSpeechに繋がらなくても、ほかの声で代用しない（エラーで止める）
    const fb = strict ? "" : nonAivisVoiceChoices[0] ?? "";
    let voice = voiceIndex;
    const bufs = new Array(list.length).fill(null);
    let failed = false, fatal = null, next = 0, done = 0;
    const worker = async () => {
      while (next < list.length && !fatal) {
        if (isStale?.()) return;
        const i = next++;
        try {
          if (silentScene(list[i])) { done++; onStep?.(done, list.length); continue; } // ナレーションの無い場面（動画パックの最初のサムネ）は音声を作らない
          const job = mixer().fetchNarrationBufferSmart(ttsTextFor(list[i], voice), rate0, voice, pitch, fb);
          const { buffer, usedFallback } = timeoutSec
            ? await Promise.race([job, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error(`場面${i + 1}のナレーション音声が${timeoutSec}秒たってもできません。AivisSpeech（使っている場合）と、dd-dashboard serverの画面にエラーが出ていないか確認してください。`), { code: "TTS_TIMEOUT" })), timeoutSec * 1000))])
            : await job;
          bufs[i] = buffer;
          if (usedFallback && voice !== fb) { voice = fb; setVoiceTemp(fb); setVoiceNote("AivisSpeechに接続できなかったため、一時的にほかの声で鳴らしています（選んだ声は保存したままです）。"); }
        } catch (e) {
          if (e?.code === "TTS_TIMEOUT") { fatal = e; return; }
          if (strict && isAivisVoice(voice)) { fatal = Object.assign(new Error(`AivisSpeechの声（${voiceLabel(voice)}）でナレーションを作れませんでした。AivisSpeechが起動しているか確認してください。`), { code: "VOICE_UNAVAILABLE" }); return; }
          // Googleの声が作れなかった場面は、書き出しを止める（ほかの声で代わりに作った音声は使わない）
          if (strict && e?.code === "VOICE_UNAVAILABLE") { fatal = Object.assign(new Error(`場面${i + 1}：${e.message}。少し待ってから、もう一度書き出してください。`), { code: "VOICE_UNAVAILABLE" }); return; }
          console.error("TTS error:", e); failed = true;
        }
        done++; onStep?.(done, list.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
    if (fatal) throw fatal;
    return { bufs, failed, stale: done < list.length };
  };
  // tight：ショートの書き出し用。ナレーションの前後の間を詰める（lib/explainer/shortFit.ts）。rateOverride：この回だけ声の速さを変える
  const prepareAudio = async (list = scenes, { onStep, timeoutSec, isStale, strict = false, tight = false, rateOverride = null } = {}) => {
    const own = list === scenes && !tight && !rateOverride;
    if (own) setTtsError(false);
    const { bufs, failed } = await synthNarrations(list, { onStep, timeoutSec, strict, rateOverride, ...(isStale ? { isStale } : {}) });
    const durs = tight
      ? shortDurations(bufs.map((b) => (b ? b.duration : null)), list.map((s) => s.minSec || 3)).durs
      : list.map((s, i) => Math.max(s.minSec || 3, bufs[i] ? 0.3 + bufs[i].duration + 0.8 : 0));
    const starts = []; durs.reduce((acc, d) => { starts.push(acc); return acc + d; }, 0);
    const total = durs.reduce((a, b) => a + b, 0);
    if (own) {
      setTotalSec(total); setSceneDurs(durs);
      narrDursRef.current = bufs.map((b) => (b ? b.duration : 0));
      if (!failed) setNarrMeasure({ rate, secs: bufs.map((b) => (b ? b.duration : 0)) });
    }
    if (failed) setTtsError(true);
    return { bufs, durs, starts, total, failed, speech: bufs.reduce((a, b) => a + (b ? b.duration : 0), 0) };
  };
  // [ナレーション音声の先読み] 台本ができた・直したら、プレビュー再生を押す前に、裏でナレーション音声を作っておく
  // （直した場面だけ作り直す）。全部できたら実際の長さも表示する。プレビュー再生の準備は、作り済みの音声を使うのですぐ終わる。
  const warmTokenRef = useRef(0);
  const [narrWarm, setNarrWarm] = useState(null); // { done, total }＝作成中／null
  useEffect(() => {
    if (!project || !scenes.length) return;
    if (new URLSearchParams(window.location.search).get("autodraft") === "1") return; // 夜間の自動ドラフトでは作らない（音声はドラフトに残らないため）
    const token = ++warmTokenRef.current;
    const list = scenes;
    const missing = list.filter((sc) => !silentScene(sc) && !mixer().hasNarration(ttsTextFor(sc, voiceIndex), rate, voiceIndex, pitch)).length;
    const t = setTimeout(async () => {
      if (warmTokenRef.current !== token) return;
      if (missing) setNarrWarm({ done: list.length - missing, total: list.length });
      let r;
      try {
        r = await synthNarrations(list, { isStale: () => warmTokenRef.current !== token, onStep: () => { if (warmTokenRef.current === token) setNarrWarm({ done: list.filter((sc) => silentScene(sc) || mixer().hasNarration(ttsTextFor(sc, voiceIndex), rate, voiceIndex, pitch)).length, total: list.length }); } });
      } catch (e) { r = null; }
      if (warmTokenRef.current !== token) return;
      setNarrWarm(null);
      // 全場面の音声ができたら、実際の長さを表示する（プレビュー再生の準備と同じ計算）
      if (r && !r.failed && !r.stale && !isPlayingRef.current) {
        const durs = list.map((sc, i) => Math.max(sc.minSec || 3, r.bufs[i] ? 0.3 + r.bufs[i].duration + 0.8 : 0));
        setTotalSec(durs.reduce((a, b) => a + b, 0)); setSceneDurs(durs);
        narrDursRef.current = r.bufs.map((b) => (b ? b.duration : 0));
        setNarrMeasure({ rate, secs: r.bufs.map((b) => (b ? b.duration : 0)) });
      }
    }, missing ? 1200 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes, rate, voiceIndex, pitch]);
  // 開いた台本・直したナレーションにある略称も、辞書に無ければ調べて登録し、読み上げ文を直す（台本を作る途中は作成側で行う）
  useEffect(() => {
    if (!project || !scenes.length || genBusy) return;
    if (new URLSearchParams(window.location.search).get("autodraft") === "1") return;
    const t = setTimeout(async () => {
      try { const found = await ensureAcronymReadings([scenes], `${project.videoTitle || ""}（${project.topic || ""}）`); if (found.length) applyDictToScenes(); } catch (e) { /* 無視 */ }
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes, genBusy]);
  const exportingRef = useRef(false); // 書き出し中はプレビュー再生をしない（BGM・音声の制御が重なるため）
  // [プレビュー再生の準備] 再生ボタンを押したら、まず全場面のナレーション音声・アバターの動画を用意する（その間はプレビューに進み具合を表示）。
  // 準備ができてもすぐには再生せず、「プレビュー再生の準備ができました」を出し、画面をクリックしたら再生する（いきなり始まらないように）。
  // playPrep：null＝何もしていない／{ stage, done, total }＝準備中／{ ready: true }＝準備完了（クリック待ち）
  const [playPrep, setPlayPrep] = useState(null);
  const prepTokenRef = useRef(0);
  const preparedRef = useRef(null); // { pr, pos0, scenes }
  const cancelPlayPrep = () => { prepTokenRef.current += 1; preparedRef.current = null; setPlayPrep(null); };
  // プレビュー中（準備中・再生中）になったら、プレビュー画面と場面一覧を画面の一番上にそろえる（playPrep を宣言したあとに置く）
  const previewActive = isPlaying || !!playPrep;
  useEffect(() => {
    if (!previewActive) return;
    alignPreviewToTop();
    // 位置が決まってから、プレビュー中の場面のカードをプレビュー画面の高さにそろえる
    const t = setTimeout(() => alignSceneCard(currentSceneIdx), 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewActive]);
  const handlePlay = async () => {
    if (!rendererRef.current || !scenes.length || exportingRef.current) return;
    stopLoop(); mixer().stopBGM(); mixer().stopNarration();
    const raw = Math.min(1, Math.max(0, seekPosRef.current ?? 0));
    const pos0 = raw >= 0.999 ? 0 : raw;
    const token = ++prepTokenRef.current;
    preparedRef.current = null;
    setPlayPrep({ stage: "ナレーション音声を用意しています", done: 0, total: scenes.length });
    let pr;
    try {
      pr = await prepareAudio(scenes, { onStep: (k, n) => { if (prepTokenRef.current === token) setPlayPrep({ stage: "ナレーション音声を用意しています", done: k, total: n }); } });
    } catch (e) { if (prepTokenRef.current === token) setPlayPrep(null); return; }
    const r = rendererRef.current;
    if (prepTokenRef.current !== token || !r) return;
    r.setDurations(pr.durs); r.setNarration(pr.bufs);
    // アバターの動画（使っている場合）を再生位置まで用意する（最長20秒で打ち切り、残りは再生しながら読み込む）
    setPlayPrep({ stage: "映像を用意しています", done: pr.durs.length, total: pr.durs.length });
    try { await Promise.race([r.prepare(pos0), new Promise((res) => setTimeout(res, 20000))]); } catch (e) { /* 映像の準備に失敗しても再生はできる */ }
    if (prepTokenRef.current !== token) return;
    r.draw(pos0);
    preparedRef.current = { pr, pos0, scenes };
    setPlayPrep({ ready: true });
  };
  // 準備完了の画面をクリックしたら再生を始める（準備のあとで台本が変わっていたら、準備し直す）
  const startPreparedPlay = () => {
    const prep = preparedRef.current;
    if (!prep || prep.scenes !== scenes || !rendererRef.current) { handlePlay(); return; }
    preparedRef.current = null; setPlayPrep(null);
    startPlayback(prep.pr, prep.pos0);
  };
  const startPlayback = (pr, pos0) => {
    const r = rendererRef.current;
    if (!r || exportingRef.current) return;
    stopLoop(); mixer().stopBGM(); mixer().stopNarration();
    r.setDurations(pr.durs); r.setNarration(pr.bufs); // 準備のあいだに画面の描き直しで作り直されていても、長さ・音声をそろえる
    playingPrRef.current = pr;
    setIsPlaying(true); isPlayingRef.current = true;
    const elapsed0 = pos0 * pr.total;
    if (bgmUrl) { try { mixer().playBGM(bgmUrl, bgmVolume, true, elapsed0); } catch (e) { console.error(e); } }
    pr.bufs.forEach((b, i) => {
      if (!b) return;
      const s = pr.starts[i] + 0.3, e = s + b.duration;
      if (e <= elapsed0) return;
      if (s >= elapsed0) mixer().playBufferAfter(b, s - elapsed0); else mixer().playBufferAfter(b, 0, 1, elapsed0 - s);
    });
    const t0 = performance.now() - elapsed0 * 1000;
    const tick = (now) => {
      if (!isPlayingRef.current || !rendererRef.current) return;
      const prog = Math.min(1, (now - t0) / (pr.total * 1000));
      rendererRef.current.draw(prog);
      if (now - lastUiRef.current > 100 || prog >= 1) { lastUiRef.current = now; setSeekPos(prog); updateSceneProgress(prog); }
      if (prog < 1) rafRef.current = requestAnimationFrame(tick);
      else { isPlayingRef.current = false; setIsPlaying(false); mixer().fadeBGM(1); rendererRef.current?.pauseAvatar(); }
    };
    rafRef.current = requestAnimationFrame(tick);
  };
  const handlePause = () => { cancelPlayPrep(); stopLoop(); setIsPlaying(false); mixer().stopBGM(); mixer().stopNarration(); rendererRef.current?.pauseAvatar(); };
  const handleSeek = (v) => { if (isPlayingRef.current) handlePause(); else cancelPlayPrep(); /* 位置を変えたら、準備した再生（前の位置から）は取りやめる */ setSeekPos(v); rendererRef.current?.draw(v); updateSceneProgress(v); };
  const previewSceneAt = (idx) => {
    const r = rendererRef.current; if (!r || idx < 0) return;
    if (isPlayingRef.current) handlePause();
    const durs = sceneDurs.length === scenes.length ? sceneDurs : estDurs;
    const total = durs.reduce((a, b) => a + b, 0) || 1;
    const before = durs.slice(0, idx).reduce((a, b) => a + b, 0), d = durs[idx] || 1;
    const target = Math.min(1, (before + Math.max(0, d - Math.min(2, d * 0.15))) / total);
    seekPosRef.current = target; setSeekPos(target); r.draw(target); updateSceneProgress(target);
  };
  // [Stage E-10] 場面カードの「再生」：その場面の最初から、最後の場面まで通しで再生する
  // （previewSceneAtは場面の終盤に静止した状態で止める用途のため、別関数として用意する）。
  const playFromScene = async (idx) => {
    const r = rendererRef.current; if (!r || idx < 0) return;
    if (isPlayingRef.current) handlePause();
    const durs = sceneDurs.length === scenes.length ? sceneDurs : estDurs;
    const total = durs.reduce((a, b) => a + b, 0) || 1;
    const before = durs.slice(0, idx).reduce((a, b) => a + b, 0);
    const target = Math.min(1, before / total);
    seekPosRef.current = target; setSeekPos(target); r.draw(target); updateSceneProgress(target);
    await handlePlay();
  };
  const download = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
  const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, "");
  // ---- 書き出しの名前 ----
  // 動画：YouTubeに投稿するタイトル（アップロード時にそのまま動画名になる）／サムネ・概要欄テキスト・フォルダ：サムネの文字
  const exportNames = (fmt = format) => {
    const y = project.youtube;
    const thumb = safeFileName(y.thumbnailText || project.videoTitle);
    const isShort = fmt === "short";
    // ファイル名・動画名称は「ラベル＋タイトル」（ラベルを先に、【】で囲んで表示）。
    // 例：【話題を解説】米国の中間選挙ってなに？…　／　ショートはラベルの概念が無いので付けない。
    const rawTitle = isShort ? (y.shortTitle || y.title) : y.title;
    const kicker = (project.kicker || "").trim();
    const title = !isShort && kicker ? `【${kicker}】${rawTitle}` : rawTitle;
    return {
      // フォルダ：長尺＝full_略称、ショート＝short_略称（略称は長尺のタイトルから作り、長尺とショートで同じにする。
      // アップロード前の動画が複数あっても混ざらないように）
      folder: safeFileName(exportFolderName(isShort, y.title || project.videoTitle, thumb)),
      video: safeFileName(title, thumb),
      thumb: isShort ? `${thumb}_ショート` : thumb,
      title,
    };
  };
  // サムネは「タイトル画面が描き終わったところ」（タイトルの場面の終わり0.5秒前）を撮る
  const thumbTimeSec = (durs, list = scenes) => {
    const idx = Math.max(0, list.findIndex((s) => s.visual.kind === "title"));
    const before = durs.slice(0, idx).reduce((a, b) => a + b, 0);
    return before + Math.max(0.2, (durs[idx] || 1) - 0.5);
  };
  const canvasPng = (canvas) => new Promise((res) => canvas.toBlob((b) => res(b), "image/png"));

  const [exportFolder, setExportFolder] = useState(null);
  // 保存先はチャンネル（YouTubeのアカウント）ごとに分ける：解説動画／週次レポート
  const exportChannel = fullLayout ? "weekly" : "explainer";
  useEffect(() => { getSavedFolder(exportChannel).then(setExportFolder); }, [exportChannel]);
  const chooseExportFolder = async () => { const h = await pickFolder(exportChannel); if (h) setExportFolder(h); return h; };
  const [exportNote, setExportNote] = useState("");

  // ---------------- 作業を中断して保存 ----------------
  // 機能の追加で起動し直すときや、長く作業を中断するときに押す。進行中の処理（台本の作成・検索・プレビュー）を止め、
  // 今の台本・テーマ・参考情報・設定をこの端末に保存し直し、台本の控えをPCのフォルダにも残す（「最近開いた台本」から戻せる）。
  // 見ていた場面・再生位置・画面の位置も覚えておき、次に開いたときにそこへ戻す（1回だけ）。
  const RESUME_KEY = "explainer-resume-v1";
  const [suspendBusy, setSuspendBusy] = useState(false);
  const [suspendMsg, setSuspendMsg] = useState("");
  const [resumeNote, setResumeNote] = useState("");
  const suspendAndSave = async () => {
    if (isExporting) { alert("書き出し（録画）中は中断できません。書き出しが終わってから押してください。"); return; }
    if (genBusy && !confirm("台本を作成中です。中断すると、作成中の台本は保存されません（今のテーマ・参考情報・台本は保存します）。中断しますか？")) return;
    setSuspendBusy(true); setSuspendMsg("");
    try {
      try { abortRef.current?.abort(); } catch (e) { /* 無視 */ }
      try { researchAbortRef.current?.abort(); } catch (e) { /* 無視 */ }
      try { bulkAiAbortRef.current?.abort(); } catch (e) { /* 無視 */ }
      if (isPlayingRef.current || playPrep) handlePause();
      // この端末に保存（ふだんも自動で保存しているが、念のため今の状態で保存し直す）
      try {
        if (project) localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
        localStorage.setItem(RESUME_KEY, JSON.stringify({ at: Date.now(), projectKey: project ? `${project.createdAt}|${project.videoTitle}` : null, format, seekPos: seekPosRef.current ?? 0, scrollY: window.scrollY, inputOpen }));
      } catch (e) { /* 容量超過などは無視 */ }
      // PCのフォルダにも控えを残す（ブラウザの保存が消えても「最近開いた台本」から戻せる）
      let backed = false;
      if (project) { try { await backupProject(project, { theme: topic, mode }); backed = true; setDraftReloadKey((k) => k + 1); } catch (e) { /* サーバーが止まっていてもブラウザには保存済み */ } }
      const t = new Date();
      setSuspendMsg(`${t.getHours()}:${String(t.getMinutes()).padStart(2, "0")} に保存しました${backed ? "（台本の控えはPCの「最近開いた台本」にも残しました）" : project ? "（ローカルAIサーバーに接続できず、PCへの控えは残せませんでした。ブラウザには保存済みです）" : ""}。このまま画面を閉じたり、起動し直したりしても大丈夫です。次に開くと、見ていた場面から再開します。`);
    } finally { setSuspendBusy(false); }
  };
  // 次に開いたとき：前回「作業を中断して保存」した台本と同じなら、見ていた形式・場面・画面の位置に戻す（1回だけ）
  const resumeDoneRef = useRef(false);
  useEffect(() => {
    if (resumeDoneRef.current || !project) return;
    resumeDoneRef.current = true;
    let info = null;
    try { info = JSON.parse(localStorage.getItem(RESUME_KEY) || "null"); localStorage.removeItem(RESUME_KEY); } catch (e) { return; }
    if (!info || info.projectKey !== `${project.createdAt}|${project.videoTitle}`) return;
    if (info.format === "short" || info.format === "long") setFormat(info.format);
    setInputOpen(!!info.inputOpen);
    setTimeout(() => {
      const v = Math.min(1, Math.max(0, Number(info.seekPos) || 0));
      seekPosRef.current = v; setSeekPos(v);
      try { rendererRef.current?.draw(v); updateSceneProgress(v); } catch (e) { /* 無視 */ }
      if (Number.isFinite(info.scrollY)) window.scrollTo({ top: info.scrollY });
    }, 900);
    const d = new Date(info.at);
    setResumeNote(`${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")} に「作業を中断して保存」したところから再開しました。`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  // ---------------- 新しい動画を作る（リセット） ----------------
  // テーマ・追加の指示・参考情報・台本・場面に追加した画像を消して、最初の状態に戻す。
  // 声・アバター・背景・BGM・長さ・視聴者・保存先フォルダなどの「いつもの設定」は残す。
  const handleReset = async () => {
    if (genBusy || isExporting) return;
    if (!confirm("新しい動画を作るために、テーマ・参考情報・台本をすべて消します。よろしいですか？\n（声・アバター・背景・BGM・長さなどの設定は残ります。今の台本を残したい場合は、先に「台本を保存」を押してください）")) return;
    handlePause();
    const usedImageIds = project ? [...project.longScenes, ...project.shortScenes].map((sc) => sc.imageId).filter(Boolean) : [];
    for (const id of usedImageIds) { try { await deleteImage(id); } catch (e) { /* ignore */ } }
    refreshImages();
    setProject(null);
    try { localStorage.removeItem(PROJECT_KEY); } catch (e) { /* ignore */ }
    setTopic(""); setExtraInstruction(""); setRefs([]); setSelectedRefIds(new Set());
    setUrlInput(""); setRefTextBody(""); setRefTextTitle(""); setRefTextOpen(false);
    setGenError(""); setAiError(""); setAiOpenId(null); setEditVisualId(null); setReadingClosedIds(new Set()); setRightsPendingId(null);
    setExportNote(""); setFormat("long"); setSeekPos(0); setCurrentSceneIdx(0); setTotalSec(0); setSceneDurs([]); setNarrMeasure(null);
    setInputOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ---------------- サムネ（長尺）の構成 ----------------
  // 動画の中には出さない。左のプレビューにサムネを描き、右で文字・画面構成・画像を調整する。書き出し・「サムネ保存」で使う
  const [thumbMode, setThumbMode] = useState(false);
  const [thumbAiBusy, setThumbAiBusy] = useState(false);
  const [thumbAiNote, setThumbAiNote] = useState("");
  const [thumbSaveNote, setThumbSaveNote] = useState("");
  const thumbCacheRef = useRef(new Map());
  const thumbDesign = useMemo(() => (project?.thumb ? normalizeThumb(project.thumb) : null), [project?.thumb]);
  const thumbSources = useMemo(() => (project ? thumbSourcesOf(project, images, imageEls) : []), [project?.longScenes, images, imageEls]);
  const getThumbSource = useMemo(() => makeThumbSourceGetter(project, imageEls, thumbCacheRef.current), [project?.longScenes, imageEls]);
  const setThumbDesign = (d) => setProject((p) => (p ? { ...p, thumb: d } : p));
  // [動画パック] 完成したサムネの画像（Gemini等）。あれば、構成のサムネより優先してそのまま使う
  const packThumbEl = project?.thumbImageId ? imageEls[project.thumbImageId] || null : null;
  const setPackThumbFile = async (file) => {
    if (!file || !file.type.startsWith("image/")) return;
    const im = await saveImage(file, `完成したサムネ（${file.name}）`);
    await refreshImages();
    setProject((p) => (p ? withThumbImage(p, im.id) : p)); // 動画パックの台本は、最初のサムネの場面も差し替える
  };
  const thumbAiRef = useRef(0);
  const runThumbAi = async () => {
    if (!project) return;
    const token = ++thumbAiRef.current;
    setThumbAiBusy(true); setThumbAiNote("");
    const keys = new Set(thumbSources.map((s) => s.key));
    const fb = () => fallbackThumb({ thumbnailText: project.youtube?.thumbnailText, title: project.videoTitle, kicker: project.kicker, sources: thumbSources });
    try {
      const summary = (project.longScenes || []).filter((sc) => sc.visual?.kind !== "chapter").slice(0, 10).map((sc) => sc.narration).join(" ");
      const raw = await suggestThumbnail({ title: project.videoTitle, kicker: project.kicker || "", thumbnailText: project.youtube?.thumbnailText || "", topic, chapters: (project.chapters || []).map((c) => c.title), summary, sources: thumbSources.map((s) => ({ key: s.key, kind: s.kind === "chart" ? "図表" : s.kind === "ai" ? "AI生成の画像" : "写真", desc: s.desc })) });
      if (thumbAiRef.current !== token) return;
      let d = normalizeThumb({ ...raw, ai: true });
      d = { ...d, sources: d.sources.filter((k) => keys.has(k)) };
      if (!d.sources.length) d.sources = fb().sources;
      if (!d.lines.length) d.lines = fb().lines;
      setThumbDesign(d);
      setThumbAiNote("AIのおすすめでサムネを作りました。右の欄で文字・画面構成・画像を調整できます。");
    } catch (e) {
      if (thumbAiRef.current !== token) return;
      if (!project.thumb) setThumbDesign(fb());
      setThumbAiNote(`AIのおすすめを作れませんでした（${errMsg(e)}）。${project.thumb ? "" : "タイトルから仮のサムネを作りました。"}`);
    } finally { if (thumbAiRef.current === token) setThumbAiBusy(false); }
  };
  // サムネの画面を開いたとき、まだ作っていなければAIのおすすめを作る
  useEffect(() => { if (thumbMode && project && !project.thumb && !project.thumbImageId && !thumbAiBusy) runThumbAi(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [thumbMode, !!project?.thumb]);
  useEffect(() => { if (!project) setThumbMode(false); }, [project]);
  useEffect(() => { if (isPlaying && thumbMode) setThumbMode(false); }, [isPlaying]); // 再生したら動画の画面に戻す
  const openThumbMode = () => { if (isPlayingRef.current) handlePause(); setFormat("long"); setThumbSaveNote(""); setThumbMode(true); };
  // ショートのサムネの構成（アバターを出さないとき）：長尺のサムネの構成をもとに縦型に直す。画像が無ければ null（タイトル画面の1コマを使う）
  const shortThumbDesign = () => (project ? shortThumbFrom(thumbDesign, { title: (project.youtube?.shortTitle || "").replace(/#\S+/g, "").trim() || project.youtube?.thumbnailText || project.videoTitle, kicker: project.kicker, sources: thumbSources }) : null);
  const saveDesignedThumb = async () => {
    if (packThumbEl) {
      const b = await finishedThumbBlob(packThumbEl);
      if (b) { download(b, `${exportNames("long").thumb}.jpg`); setThumbSaveNote(`サムネを保存しました（${exportNames("long").thumb}.jpg・1280×720）`); }
      return;
    }
    if (!thumbDesign) return;
    const { blob, ext } = await renderThumbBlob(thumbDesign, getThumbSource);
    if (blob) { download(blob, `${exportNames("long").thumb}.${ext}`); setThumbSaveNote(`サムネを保存しました（${exportNames("long").thumb}.${ext}・1280×720）`); }
  };

  const handleThumbnail = async () => {
    if (format === "long" && (thumbDesign || packThumbEl)) { await saveDesignedThumb(); return; }
    if (format === "short" && !avatarOn) { const sd = shortThumbDesign(); if (sd) { const { blob, ext } = await renderThumbBlob(sd, getThumbSource, SHORT_THUMB); if (blob) { download(blob, `${exportNames("short").thumb}.${ext}`); return; } } }
    const r = rendererRef.current, canvas = canvasRef.current; if (!r || !canvas || !project) return;
    if (isPlayingRef.current) handlePause();
    const durs = sceneDurs.length === scenes.length ? sceneDurs : estDurs;
    const total = durs.reduce((a, b) => a + b, 0) || 1;
    const prog = Math.min(1, thumbTimeSec(durs) / total);
    await r.prepare(prog); // 人物の動画もその時刻の画面にそろえてから撮る
    r.draw(prog); setSeekPos(prog); updateSceneProgress(prog);
    const b = await canvasPng(canvas);
    if (b) download(b, `${exportNames().thumb}.png`);
  };

  // Stage F-4：自動実行中（autorunRef非null）は、ファイル保存をtts-server経由のサーバー側書き込みで行う
  // （File System Access APIのフォルダ選択は無人実行では使えないため）。投資shortsのsaveFile()と同じ考え方。
  const saveViaServer = async (blob, name, outDir, sub) => {
    const buf = await blob.arrayBuffer();
    const r = await fetch(`${getTtsBaseUrl()}/api/save-output`, {
      method: "POST",
      headers: { "x-dir": encodeURIComponent(outDir), "x-sub": encodeURIComponent(sub || ""), "x-name": encodeURIComponent(name) },
      body: buf,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || `保存に失敗しました（${name}）`);
    return j.file;
  };
  // [書き出し] 画面のプレビューは再生せず（音も鳴らさず）、見えない別のCanvasに描きながら録画してファイルに保存する。
  // ブラウザの録画（MediaRecorder）は実時間で進むため、動画の長さぶんの時間はかかる。
  // withShort：長尺の書き出しに続けて、ショート動画も同じ保存先へ続けて書き出す（セットで保存）。
  const [exportWithShort, setExportWithShort] = useState(() => { try { return localStorage.getItem("explainer-export-with-short") !== "0"; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem("explainer-export-with-short", exportWithShort ? "1" : "0"); } catch { /* ignore */ } }, [exportWithShort]);
  const [exportStage, setExportStage] = useState("");
  const descriptionFor = (fmt, timing = null) => {
    const list = (fmt === "short" ? project.shortScenes : project.longScenes) || [];
    const ids = Array.from(new Set(list.map((s) => s.imageId).filter(Boolean)));
    const credits = ids.map((id) => images.find((im) => im.id === id)?.credit).filter(Boolean);
    // [動画パック] 参考情報の欄は使わない。長尺は、録画で測った場面の長さから章の目次（0:00 はじめに…）を入れる
    if (project.notePack) {
      const text = buildDescription(project, [], fmt === "short", []);
      return fmt === "long" && timing?.durs ? withChapterStamps(text, chapterStamps(list, (project.chapters || []).map((c) => c.title), timing.durs)) : text;
    }
    return buildDescription(project, urlList, fmt === "short", credits);
  };
  // 1本分（長尺またはショート）を録画して、保存するファイル（動画・サムネ・概要欄）を返す。onProgress(0〜1)
  const recordOne = async (fmt, onProgress, stageLabel = "") => {
    const list = (fmt === "short" ? project.shortScenes : project.longScenes) || [];
    if (!list.length) throw new Error(fmt === "short" ? "ショートの台本がありません" : "台本がありません");
    const names = exportNames(fmt);
    // 見えない録画用のCanvas（画面のプレビューとは別。表示はしないが、録画が止まらないよう文書には入れておく）
    const canvas = document.createElement("canvas");
    const size = RENDER_SIZE[fmt];
    canvas.width = size.w; canvas.height = size.h;
    Object.assign(canvas.style, { position: "fixed", left: "0", top: "0", width: "2px", height: "2px", opacity: "0", pointerEvents: "none", zIndex: "-1" });
    document.body.appendChild(canvas);
    const exporter = new VideoExporter();
    let handle = null;
    try {
      const r = new ExplainerRenderer(canvas, {
        format: fmt, scenes: list, videoTitle: fmt === "short" && project.youtube.shortTitle ? project.youtube.shortTitle.replace(/#\S+/g, "").trim() : project.videoTitle,
        kicker: project.kicker, chapterTitles: project.chapters.map((c) => c.title),
        avatar: wideLayout ? null : avatarObj, backgroundImage: backgroundImgEl, backgroundOpacity: backgroundOpacity / 100,
        images: imageEls, imageLabels: slideImageLabels, showSubtitles, showSourceNotes: sourcesInVideo,
        layout: wideLayout ? "full" : "avatar", theme: fullLayout ? "weekly" : "standard",
      });
      const audioStream = mixer().startRecordingTap();
      const audioStep = (k, n) => setExportStage(`${stageLabel ? `${stageLabel}・` : ""}ナレーション音声を準備中（${k}/${n}）`);
      let pr = await prepareAudio(list, { timeoutSec: 120, strict: true, tight: fmt === "short", isStale: () => exportCancelRef.current, onStep: audioStep });
      if (exportCancelRef.current) throw EXPORT_CANCELLED();
      // ショートは、YouTubeでショートとして扱われる長さに収める：間を詰めても60秒を超えるなら声を速くし、3分を超えるなら書き出さない
      let shortNote = "";
      if (fmt === "short") {
        const r2 = shortRateFor(pr.total, pr.speech, rate, SHORT_SAFE_SEC);
        if (r2 && r2 > rate + 0.01) {
          setExportStage(`${stageLabel ? `${stageLabel}・` : ""}60秒に収めるため、声を${r2.toFixed(2)}xにして作り直し中`);
          const before = pr.total;
          pr = await prepareAudio(list, { timeoutSec: 120, strict: true, tight: true, rateOverride: r2, isStale: () => exportCancelRef.current, onStep: audioStep });
          if (exportCancelRef.current) throw EXPORT_CANCELLED();
          shortNote = `ショートは${Math.round(before)}秒だったため、声を${r2.toFixed(2)}xにして${Math.round(pr.total)}秒に縮めました`;
        }
        if (pr.total > SHORT_MAX_SEC) throw Object.assign(new Error(`ショートが${Math.round(pr.total)}秒あり、YouTubeのショートの上限（3分）を超えるため書き出しを止めました。「ショートを作り直す」で短くしてください。`), { code: "SHORT_TOO_LONG" });
        if (pr.total > SHORT_SAFE_SEC) shortNote = `${shortNote ? `${shortNote}。` : ""}ショートは${Math.round(pr.total)}秒です（60秒を超えますが、3分以内なのでショートとして扱われます）`;
      }
      setExportStage(stageLabel ? `${stageLabel}・録画中` : "録画中");
      r.setDurations(pr.durs); r.setNarration(pr.bufs);
      const animMs = Math.round(pr.total * 1000), totalMs = animMs + 300;
      const thumbAtMs = thumbTimeSec(pr.durs, list) * 1000;
      let thumbBlob = null, thumbPending = null;
      // 人物の動画を先頭にそろえてから録画を始める（出だしで人物が消えないように）。そろわなくても20秒で先に進む
      await Promise.race([r.prepare(0), new Promise((res) => setTimeout(res, 20000))]);
      if (bgmUrl) await mixer().playBGM(bgmUrl, bgmVolume, true);
      // 長尺はファイルが大きくなりすぎないよう、長さに合わせて画質（ビットレート）を決める（YouTubeへのアップロードで渡せるように）
      handle = exporter.startRecording(canvas, audioStream, 30, { expectedSec: pr.total });
      // MediaRecorder開始直後の数フレームはエンコーダーが安定せず、ファイルの先頭が壊れることがごくまれにあるため、
      // 1コマ目を数フレーム分あらかじめ録画してから本編を始める（音声はまだ鳴らさないため、音ズレは発生しない）
      await new Promise((resolve) => {
        let warmN = 0;
        const warm = () => { r.draw(0); warmN++; if (warmN < 9) requestAnimationFrame(warm); else resolve(); };
        requestAnimationFrame(warm);
      });
      await new Promise((resolve) => {
        const t0 = performance.now();
        pr.bufs.forEach((b, i) => { if (b) mixer().playBufferAfter(b, pr.starts[i] + 0.3); });
        let fading = false, lastUi = 0, finished = false;
        // タブが裏に回るとrequestAnimationFrameが止まるため、本来の終了時刻に確実に終える保険としてsetTimeoutも使う
        const finish = () => {
          if (finished) return;
          finished = true;
          if (!fading) { fading = true; mixer().fadeBGM(0.2); }
          resolve();
        };
        setTimeout(finish, totalMs + 200);
        const tick = () => {
          if (finished) return;
          const now = performance.now(), el = now - t0, prog = Math.min(1, el / animMs);
          if (exportCancelRef.current) { finish(); return; } // キャンセル：録画をすぐ止める
          r.draw(prog);
          if (!thumbPending && el >= thumbAtMs) thumbPending = canvasPng(canvas).then((b) => { thumbBlob = b; });
          // 進み具合（%）の表示更新は1秒に4回まで。画面のプレビュー・場面一覧は動かさない
          if (now - lastUi > 250) { lastUi = now; onProgress(Math.min(1, el / totalMs)); }
          if (!fading && el >= totalMs - 1400) { fading = true; mixer().fadeBGM(1.4); }
          if (el < totalMs) requestAnimationFrame(tick); else finish();
        };
        requestAnimationFrame(tick);
      });
      if (exportCancelRef.current) throw EXPORT_CANCELLED();
      await new Promise((res) => setTimeout(res, 400));
      const ext = handle.extension;
      const blob = await handle.stop();
      handle = null;
      mixer().stopBGM(); mixer().stopRecordingTap(); r.pauseAvatar();
      if (thumbPending) await thumbPending;
      if (exportCancelRef.current) throw EXPORT_CANCELLED();
      const files = [{ name: `${names.video}.${ext}`, blob }];
      // 長尺は、サムネの画面で作ったサムネがあればそれを使う（無ければタイトル画面の1コマ）
      let designed = null;
      // [動画パック] 完成したサムネの画像（Gemini等）があれば、それを1280×720にしてそのまま使う
      if (fmt === "long" && packThumbEl) { try { const b = await finishedThumbBlob(packThumbEl); if (b) designed = { blob: b, ext: "jpg" }; } catch (e) { designed = null; } }
      if (fmt === "long" && thumbDesign && !designed) { try { designed = await renderThumbBlob(thumbDesign, getThumbSource); } catch (e) { designed = null; } }
      // ショートは、アバターを出さないとタイトルの画面だけで単調になるため、動画の画像を入れたサムネにする（長尺のサムネの構成をもとに縦型で）
      if (fmt === "short" && !avatarOn) { const sd = shortThumbDesign(); if (sd) { try { designed = await renderThumbBlob(sd, getThumbSource, SHORT_THUMB); } catch (e) { designed = null; } } }
      if (designed?.blob) files.push({ name: `${names.thumb}.${designed.ext}`, blob: designed.blob });
      else if (thumbBlob) files.push({ name: `${names.thumb}.png`, blob: thumbBlob });
      const tags = project.youtube.tags || [];
      files.push({ name: `${names.thumb}_概要欄.txt`, blob: new Blob(["﻿" + descriptionText(names.title, descriptionFor(fmt, pr), tags)], { type: "text/plain;charset=utf-8" }) });
      return { files, names, failed: pr.failed, webm: ext === "webm", shortNote, seconds: pr.total };
    } finally {
      if (handle) { try { await handle.stop(); } catch (e2) { /* ignore */ } }
      canvas.remove();
    }
  };
  const [exportError, setExportError] = useState("");
  const handleExport = async (opts = {}) => {
    if (!scenes.length || !project) return;
    const autorun = autorunRef.current;
    lastExportErrorRef.current = null;
    setExportError("");
    // 声の確認：Microsoftの声しか使えない／選んだ声（★登録した声・AivisSpeech等）が見つからないときは、書き出さずにエラーで止める
    {
      await refreshVoices().catch(() => false);
      const list = voicesRef.current || [];
      const want = resolveVoiceIn(list, preferredVoice || voiceIndex);
      const onlyWin = list.length > 0 && list.every(isWindowsVoice);
      const missing = !!want && !list.includes(want);
      if (!list.length || onlyWin || missing) {
        const msg = !list.length ? "声の一覧を読み込めません（読み上げサーバーが起動しているか確認してください）。"
          : onlyWin ? "Microsoftの声しか使えない状態のため、動画の書き出しを止めました。AivisSpeechを起動して（Googleの声は読み上げサーバーの設定を確認して）、「声の一覧を更新」を押してから、もう一度書き出してください。"
          : `選んだ声「${voiceLabel(want)}」が見つからないため、動画の書き出しを止めました。AivisSpeechを起動して「声の一覧を更新」を押してから、もう一度書き出してください。`;
        setExportError(msg);
        lastExportErrorRef.current = new Error(msg);
        if (!autorun) alert(`書き出しエラー：${msg}`);
        return;
      }
      if (voiceIndex !== want) setVoiceTemp(want);
    }
    // 保存先フォルダ（ボタンを押した直後でないと選べない・許可を求められないため、録画の前に確認する）。
    // 自動実行中はユーザー操作が無いためフォルダ選択ダイアログを呼ばず、保存は下のsaveViaServerに委ねる。
    let folder = exportFolder;
    if (!autorun && canPickFolder()) {
      if (!folder) folder = await chooseExportFolder();
      if (folder && !(await ensureWritable(folder))) folder = await chooseExportFolder();
    }
    const fmts = [format];
    if (opts.withShort && format === "long" && project.shortScenes?.length) fmts.push("short");
    // [Web画像検索] ネット上の画像（スクショ）を加工しないまま使っている場面があれば、書き出す前に確認する
    if (!autorun) {
      const raw = fmts.flatMap((f) => ((f === "short" ? project.shortScenes : project.longScenes) || []).map((x, i) => ({ f, i, x })))
        .filter(({ x }) => isUnprocessedWeb(x.imageId) || isUnprocessedWeb(x.bgImageId));
      if (raw.length) {
        const where = raw.slice(0, 6).map(({ f, i, x }) => `・${f === "short" ? "ショート" : "長尺"} ${i + 1}枚目「${x.title || x.caption || ""}」`).join("\n");
        if (!confirm(`ネット上の画像（スクショ）を、ポリゴン風・ボカシに加工しないまま使っている場面があります。\n著作権・肖像権の侵害になるおそれがあります。\n\n${where}${raw.length > 6 ? `\nほか${raw.length - 6}か所` : ""}\n\nこのまま書き出しますか？（キャンセルして加工することをおすすめします）`)) return;
      }
    }
    if (isPlayingRef.current) handlePause();
    stopLoop(); mixer().stopNarration(); mixer().stopBGM(); setIsPlaying(false);
    setIsExporting(true); setExportProgress(0); setExportNote(""); setExportStage("");
    mixer().setSpeakerOutput(false); // 書き出し中は音を鳴らさない（録画にだけ入れる）
    exportingRef.current = true;
    exportCancelRef.current = false; setExportCancelling(false);
    const written = []; // キャンセルしたときに消す、保存済みのファイル（{ parent, folder, names }）
    const notes = [];
    let anyFailed = false, anyWebm = false;
    try {
      for (let k = 0; k < fmts.length; k++) {
        const fmt = fmts[k];
        const label = fmts.length > 1 ? `${fmt === "short" ? "ショート" : "長尺"}（${k + 1}/${fmts.length}本目）` : "";
        setExportStage(label);
        const res = await recordOne(fmt, (p) => setExportProgress(Math.round(((k + p * 0.97) / fmts.length) * 100)), label);
        let where;
        if (autorun) {
          if (!autorun.outDir) throw new Error("保存先フォルダが設定されていません（配信設定でフォルダを指定してください）");
          for (const f of res.files) await saveViaServer(f.blob, f.name, autorun.outDir, res.names.folder);
          where = `${autorun.outDir}\\${res.names.folder}`;
        } else {
          const parent = folder && (await ensureWritable(folder)) ? folder : null;
          where = await saveBundle(parent, res.names.folder, res.files);
          written.push({ parent: where ? parent : null, folder: res.names.folder, names: res.files.map((f) => f.name) });
          if (exportCancelRef.current) throw EXPORT_CANCELLED();
        }
        notes.push((where ? `${where}（${res.files.map((f) => f.name).join("、")}）` : `ダウンロードフォルダ（${res.files.map((f) => f.name).join("、")}）`) + (res.shortNote ? `［${res.shortNote}］` : fmt === "short" ? `［ショート ${Math.round(res.seconds)}秒］` : ""));
        anyFailed ||= res.failed; anyWebm ||= res.webm;
        setExportNote(`保存しました：${notes.join(" ／ ")}`);
      }
      setExportProgress(100);
      if (anyFailed) alert("一部のナレーションを動画に入れられませんでした。ローカルTTSサーバー（npm run dev:video）またはAivisSpeechが起動しているかご確認ください。");
      if (anyWebm && !autorun) alert(`${fmts.length > 1 ? "長尺・ショートとも" : ""}WebM形式で保存しました（MP4はYouTube側の取り込み処理が時々失敗するため、より安定するWebMを使っています）。YouTubeにはそのままアップロードできます。`);
    } catch (err) {
      if (err?.code === "SHORT_TOO_LONG") {
        setExportError(err.message);
        lastExportErrorRef.current = err;
        if (!autorun) alert(`書き出しエラー：${err.message}`);
      } else if (err?.code === "VOICE_UNAVAILABLE") {
        setExportError(`${err.message}（動画の書き出しを止めました）`);
        lastExportErrorRef.current = err;
        if (!autorun) alert(`書き出しエラー：${err.message}`);
      } else if (err?.code === "EXPORT_CANCELLED") {
        // キャンセル：途中までに保存した動画・サムネ・概要欄テキストを消す（ダウンロードで保存した分は消せない）
        let removed = 0, kept = 0;
        for (const w of written) {
          if (w.parent) removed += await removeBundle(w.parent, w.folder, w.names).catch(() => 0);
          else kept += w.names.length;
        }
        setExportNote(`書き出しをキャンセルしました。${removed ? `途中まで保存していたファイル${removed}件を削除しました。` : "保存したファイルはありません。"}${kept ? `（ダウンロードフォルダに保存した${kept}件は、ブラウザからは消せないため手で削除してください）` : ""}`);
      } else {
        lastExportErrorRef.current = err;
        alert(`書き出しエラー: ${err?.message ?? err}`);
      }
    } finally {
      mixer().stopBGM(); mixer().stopRecordingTap(); mixer().setSpeakerOutput(true);
      exportingRef.current = false; exportCancelRef.current = false; setExportCancelling(false);
      rendererRef.current?.draw(seekPosRef.current);
      setTimeout(() => { setIsExporting(false); setExportProgress(0); setExportStage(""); }, 800);
    }
  };

  // ---------------- Stage F-4：平日朝の自動実行オーケストレーション ----------------
  // scripts/auto-run.mjsが開く ?autorun=1&mode=preview|video&run=<id> を検出し、「株式情報」モードで
  // 台本生成（mode=previewはここまで）・動画生成（mode=videoはhandleExportまで）を無人で実行する。
  // investment-shortsのBatchPanel.tsxと同じ「同じrunを二重実行しない」考え方（localStorageのautorun-last）を使う。
  // alert()・confirm()はscripts/auto-run.mjs側のPlaywright dialogハンドラーが自動で閉じるため、
  // ここでは画面側のalert呼び出し自体には手を入れない（window.alertの差し替えは行わない）。
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    if (qs.get("autorun") !== "1") return;
    const run = qs.get("run") || "";
    const autoMode = qs.get("mode") === "video" ? "video" : "preview";
    if (!run) return;
    let lastRun = "";
    try { lastRun = localStorage.getItem("autorun-last") || ""; } catch (e) { /* 無視 */ }
    if (lastRun === run) return; // 同じrunを二重実行しない（useEffectの再発火・再読み込み対策）
    try { localStorage.setItem("autorun-last", run); } catch (e) { /* 無視 */ }

    const steps = [];
    const addStep = (name, ok, note = "") => { steps.push({ name, ok, note }); return steps.slice(); };
    const postStatus = (patch) => fetch(`${getTtsBaseUrl()}/api/auto-status`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ run, mode: autoMode, ...patch }),
    }).catch(() => {});

    (async () => {
      try {
        postStatus({ state: "running", message: "設定を読み込んでいます…", steps: addStep("開始", true) });
        // 読み方辞書（制作者が直した読み）を、台本の生成より前に読み込んでおく
        try { await loadReadingDict(getTtsBaseUrl); } catch (e) { /* 無くても進める */ }

        // ①保存先フォルダ（mode=videoのときのみ使う）を配信設定（/api/auto-schedule）から取得
        let outDir = "";
        try {
          const cfgRes = await fetch(`${getTtsBaseUrl()}/api/auto-schedule`);
          const cfg = await cfgRes.json().catch(() => null);
          outDir = (cfg && cfg.outDir) || "";
        } catch (e) { /* 空のままでも進める（video時のみ下でエラーにする） */ }

        // ②声・アバター・BGM・背景などの設定を自動運転プロファイルへ反映する（Stage F-3）。
        //   失敗しても続行する（未設定でも既定のアバター・声のまま生成できるため）。
        try {
          const r = await fetch(`${getTtsBaseUrl()}/api/profile-snapshot`);
          const text = await r.text();
          if (text && text !== "null") await importVideoProfile(text);
          postStatus({ state: "running", message: "株式情報モードに切り替えています…", steps: addStep("設定の引き継み", true) });
        } catch (e) {
          postStatus({ state: "running", message: "株式情報モードに切り替えています…", steps: addStep("設定の引き継み", false, String(e?.message ?? e)) });
        }

        // ③「株式情報」モードへ切り替え、テーマ欄を今日の日付にする（前回の残り・引き継いだ設定の影響を受けないよう、
        //   topic・参考情報・前回の台本は毎回明示的にリセットする＝「毎日同じ型」を保証する）
        setMode("stock"); setRefs([]); setExtraInstruction(""); setProject(null);
        const [y, mo, dd] = easternStamp(new Date()).slice(0, 10).split("-");
        setTopic(`${y}年${Number(mo)}月${Number(dd)}日`);

        // ④ダッシュボードが書き出す stock-catalog:SP500/SOXL（storage.get経由）が揃うまで待つ（最大30秒）
        const waitUntil = Date.now() + 30000;
        for (;;) {
          const got = await Promise.all(["SP500", "SOXL"].map((src) => storage.get(`stock-catalog:${src}`).catch(() => null)));
          if (got.some((g) => g?.value) || Date.now() > waitUntil) break;
          await new Promise((res) => setTimeout(res, 500));
        }
        await new Promise((res) => setTimeout(res, 800)); // Reactの状態反映（stockSnapshots等）を一拍待つ

        // ⑤台本生成（これで mode=preview はここまで完成）
        postStatus({ state: "running", message: "台本を生成しています…", steps: addStep("データ読み込み", true) });
        await handleGenerate();
        if (lastGenErrorRef.current) throw new Error(lastGenErrorRef.current);
        postStatus({ state: "running", message: "台本の生成が完了しました", steps: addStep("台本生成", true) });

        if (autoMode === "preview") {
          postStatus({ state: "ok", message: "プレビューまで完了しました", steps: addStep("完了（プレビューまで）", true) });
          return;
        }

        // ⑥動画生成（mode=video）：レンダラーの初期化（canvas・プレビュー）を待ってから書き出す
        const rendererWaitUntil = Date.now() + 20000;
        while (!rendererRef.current && Date.now() < rendererWaitUntil) await new Promise((res) => setTimeout(res, 300));
        if (!rendererRef.current) throw new Error("プレビュー画面の初期化に失敗しました");

        autorunRef.current = { run, mode: autoMode, outDir };
        postStatus({ state: "running", message: "動画を書き出しています…", steps: addStep("動画書き出し開始", true) });
        await handleExport();
        if (lastExportErrorRef.current) throw new Error(lastExportErrorRef.current?.message || String(lastExportErrorRef.current));
        postStatus({ state: "ok", message: "動画の生成・保存が完了しました", steps: addStep("完了（動画生成まで）", true) });
      } catch (e) {
        postStatus({ state: "ng", message: e?.message || String(e), steps: addStep("エラー", false, e?.message || String(e)) });
      } finally {
        autorunRef.current = null;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------- 自動ドラフト（毎朝の予約実行。scripts/auto-draft.mjs が ?autodraft=1&run=<id> で開く） ----------------
  // 予約テーマ（なければ前日の話題のニュース）で、リサーチ→台本→画像まで作り、drafts/pending に保存する。
  // 動画の書き出し・アップロードはしない（画像の確認から先は、ユーザーが普段の画面で行う）。
  const latestRef = useRef({});
  const autoDraftPage = useMemo(() => { try { const qs = new URLSearchParams(window.location.search); return qs.get("autodraft") === "1" && !!qs.get("run"); } catch (e) { return false; } }, []);
  latestRef.current = { handleGenerate, runResearch, project, refs, genProgress, imgAutoEnabled, imgShare, imgAiShare, bgShare, topic };
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    if (qs.get("autodraft") !== "1") return;
    const run = qs.get("run") || "";
    if (!run) return;
    // 普段のブラウザの設定（声・画像の割合など）を取り込んでから、1回だけ読み込み直す
    // （画面の設定は起動時に読むため、取り込んだだけでは今回の実行に反映されない）
    try {
      if (sessionStorage.getItem("autodraft-profile") !== run) {
        sessionStorage.setItem("autodraft-profile", run);
        (async () => {
          try {
            const r = await fetch(`${getTtsBaseUrl()}/api/profile-snapshot`);
            const text = await r.text();
            if (text && text !== "null") await importVideoProfile(text);
          } catch (e) { /* 既定の設定のまま進める */ }
          window.location.reload();
        })();
        return;
      }
    } catch (e) { /* sessionStorageが使えないときはそのまま進める */ }
    // 同じページ読み込みの中では1回だけ動かす。途中でページが読み込み直されたとき（開発サーバーの再読み込みなど）は、
    // 終わったテーマを飛ばして続きから再開する（以前は読み込み直されると止まったまま「実行中」になっていた）。ただし4回目以降は打ち切る。
    if (autoDraftLoopStarted) return;
    autoDraftLoopStarted = true;
    let starts = 0;
    try { starts = Number(sessionStorage.getItem(`autodraft-starts-${run}`) || "0"); sessionStorage.setItem(`autodraft-starts-${run}`, String(starts + 1)); } catch (e) { /* 無視 */ }
    if (starts >= 4) return;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // 開発サーバーがページを読み込み直すと、通信中の取得が「Failed to fetch」で失敗する。
    // そのときに「終わった」と記録すると、読み込み直したページが続きから再開できない（12/4・12/5の朝に0件で終わった原因）。
    // ページを離れる途中なら記録せずに終わり、読み込み直したページに続きを任せる。
    let leaving = false;
    window.addEventListener("pagehide", () => { leaving = true; });
    const isNetErr = (e) => /Failed to fetch|NetworkError|Load failed|network/i.test(String(e?.message || e));
    (async () => {
      let status = { state: "running", startedAt: Date.now(), run, results: [] };
      try {
        const st = await getDraftState();
        if (starts > 0 && st.status?.run === run && st.status.state === "running") status = { ...st.status, results: st.status.results || [], resumed: starts };
        await saveDraftStatus(status);
        // 定期の作成（朝・昼など）：URLの slot の設定（本数・ジャンル・予約テーマ）で作る。「すぐ」は1つ目（朝）の予約テーマから
        const slotId = qs.get("urgent") === "1" ? "main" : (qs.get("slot") || "main");
        const slotCfg = slotSettings(st.schedule, slotId);
        const sch = { ...st.schedule, ...slotCfg };
        const urgentOnly = qs.get("urgent") === "1"; // 「すぐ」の予約だけを作る（話題のニュースからの自動選択はしない）
        if (!urgentOnly && (!sch.enabled || sch.count < 1)) { await saveDraftStatus({ ...status, state: "done", finishedAt: Date.now(), message: "自動生成はオフです" }); return; }
        if (sch.minutes) setTargetMinutes(Math.min(8, Math.max(3, sch.minutes)));
        // 画像の自動挿入：予約に保存した設定を使う（無ければ、取り込んだ設定の控えのまま）。使った設定はログに残す
        const im = sch.images;
        if (im) { setImgAutoEnabled(!!im.enabled); setImgShare(Number(im.share) || 0); setImgAiShare(Number(im.aiShare) || 0); if (typeof im.bgShare === "number") setBgShare(im.bgShare); if (typeof im.style === "string") setImageStyleHint(im.style); }
        { const L = latestRef.current; const en = im ? !!im.enabled : L.imgAutoEnabled, sh = im ? Number(im.share) || 0 : L.imgShare, ai = im ? Number(im.aiShare) || 0 : L.imgAiShare;
          const bgs = im && typeof im.bgShare === "number" ? im.bgShare : L.bgShare;
          // アバターの表示：予約に保存した設定で作る（無ければ表示）
          const avOn = sch.avatar !== false; setAvatarDefault(avOn); avatarDefaultRef.current = avOn;
          status.step = `アバター：${avOn ? "表示" : "非表示（スライドを全画面）"}／画像の自動挿入：${en && (sh > 0 || bgs > 0) ? `オン（画像${Math.round(sh * 100)}%・うちAI生成${Math.round(ai * 100)}%・背景あり${Math.round(bgs * 100)}%）` : "オフ"}${im ? "" : "（設定の控えから）"}`; status.stepAt = Date.now(); await saveDraftStatus(status).catch(() => {}); await sleep(600); }
        const doneThemes = new Set(status.results.map((r) => r.theme));
        const want = urgentOnly ? 10 : Math.max(0, sch.count - status.results.length);
        // 自動で選んだ話題は「今」の話題として作る（過去の同じ時期の出来事を新しいニュースのように扱わない）
        const timelyNote = (date) => {
          const d = new Date(); const today = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
          const on = date ? `（${date.replace(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})$/, "$1年$2月$3日")}ごろの報道）` : "";
          return `この動画は、${today}時点で話題になっているニュース${on}として作る。冒頭で「いま何が起きているか」と直近の動きの日付を示し、章立ては直近の出来事→背景・経緯→今後の見通し・注目点の順を基本にする。過去の出来事は背景として短く扱い、今の状況とのつながりを必ず説明する。参考資料が古い出来事ばかりで直近の動きが確認できない場合も、最新の状況を中心に構成する。`;
        };
        const queue = sch.keywords.filter((k) => (!urgentOnly || k.urgent) && !doneThemes.has(k.theme)).slice(0, want).map((k) => ({ ...k, source: "reserved" }));
        const history = Array.isArray(st.history) ? st.history : [];
        // 続編：記録で「続編」に印を付けたテーマは、前回の動画以降の新しい情報で続編を作る（予約テーマの次、話題のニュースより先）
        if (!urgentOnly) {
          const seen = new Set();
          for (const h of history.filter((x) => x.sequel)) {
            if (queue.length >= want) break;
            if (seen.has(h.theme)) continue;
            seen.add(h.theme);
            const series = history.filter((x) => x.theme === h.theme);
            const last = series.reduce((a, b) => ((b.createdAt || 0) > (a.createdAt || 0) ? b : a), h);
            const part = Math.max(...series.map((x) => x.part || 1)) + 1;
            const d = last.createdAt ? new Date(last.createdAt) : null;
            const since = d ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` : "前回";
            const topic = `${h.theme}：${since}以降の続報`;
            if (doneThemes.has(topic)) continue;
            queue.push({
              theme: topic, mode: h.mode || "news", source: "sequel", series: h.theme, part, flagId: h.id,
              note: `この動画は、${since}に作った動画「${last.title || h.theme}」の続編（第${part}弾）です。${since}以降に出た新しい情報・動き・数字を中心に解説してください。前回の内容のおさらいは冒頭で短くまとめるだけにし、同じ説明を繰り返さないこと。タイトルも続編・続報だと分かるものにしてください。`,
            });
          }
        }
        if (!urgentOnly && queue.length < want) {
          try {
            // 過去に作ったテーマ・動画タイトルは選ばない（言い方を変えた同じ話題も除く）
            const past = [...history.map((h) => h.theme), ...history.map((h) => h.title).filter(Boolean), ...doneThemes, ...queue.map((q) => q.theme)];
            // ジャンル：予約で選んだジャンル（無ければ全ジャンル）から、1本ずつシャッフルで割り当てる
            const slots = pickGenres(sch.genres, want - queue.length).map((k) => THEME_GENRES.find((g) => g.key === k));
            // 通信が切れたときは、少し待って3回まで取り直す
            let got = null;
            for (let a = 0; ; a++) {
              try { got = await trendingThemes(want - queue.length + 3, past, slots.map((g) => ({ label: g.label, hint: g.hint })), prefersToday(slotCfg)); break; } catch (e) {
                if (leaving || !isNetErr(e) || a >= 2) throw e;
                await sleep(8000);
              }
            }
            const { themes, items } = got;
            const fresh = (t) => !isSimilarTheme(t, [...past, ...queue.map((q) => q.theme)]);
            if (Array.isArray(items) && items.length) {
              for (const g of slots) {
                const hit = items.find((x) => x.genre === g.label && fresh(x.theme)) ?? items.find((x) => fresh(x.theme)); // そのジャンルで残りが無ければ、ほかのジャンルの候補で埋める
                if (hit) queue.push({ theme: hit.theme, mode: "news", source: "auto", genre: hit.genre, date: hit.date, note: timelyNote(hit.date) });
              }
            }
            for (const t of themes) { if (queue.length >= want) break; if (fresh(t)) { const it = (items || []).find((x) => x.theme === t); queue.push({ theme: t, mode: "news", source: "auto", date: it?.date, note: timelyNote(it?.date) }); } }
            if (!queue.some((q) => q.source === "auto")) status.message = "直近（数日以内）に報道された話題を確認できなかったため、話題のニュースからの自動生成は見送りました（古い話題で作らないため）。";
          } catch (e) {
            if (leaving) return; // 読み込み直したページが続きから再開する
            status.message = `話題のニュースを取得できませんでした：${e?.message || e}`;
          }
        }
        // 進み具合を status.step に書き出す（scripts/auto-draft.mjs がログに残し、止まった場所が分かるようにする）
        let curTheme = "", lastStep = "", lastStepAt = Date.now();
        const report = async (step) => { lastStep = step; lastStepAt = Date.now(); status.step = `${curTheme.slice(0, 30)}：${step}`; status.stepAt = Date.now(); await saveDraftStatus(status).catch(() => {}); };
        const ticker = setInterval(() => { const g = latestRef.current.genProgress?.step; if (g && g !== lastStep) report(g); }, 15000);
        // 1つの段階が終わらないまま止まり続けないように、時間を区切る（区切ったら中止してその予約は失敗として次へ進む）
        const withTimeout = (pr, min, label, onTimeout) => new Promise((resolve, reject) => {
          const t = setTimeout(() => { try { onTimeout?.(); } catch (e) { /* 無視 */ } reject(new Error(`${label}が${min}分以内に終わりませんでした（止まった段階：${lastStep || "不明"}）`)); }, min * 60000);
          pr.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
        });
        // 台本・画像の作成は、段階が STALL_MIN 分以上進まなければ（AIの応答が返ってこない等）止まったとみなして中止する。
        // 止まったときは1回だけ作り直す（以前は全体の40分を待ってから失敗にしていた）
        const STALL_MIN = Number(qs.get("stallMin")) || 6; // stallMin：動作確認用（分）
        const withStallGuard = (start, totalMin, label, onAbort) => new Promise((resolve, reject) => {
          const t0 = Date.now(); lastStepAt = Date.now();
          const pr = start();
          const iv = setInterval(() => {
            const stalled = Date.now() - lastStepAt > STALL_MIN * 60000, over = Date.now() - t0 > totalMin * 60000;
            if (!stalled && !over) return;
            clearInterval(iv);
            try { onAbort?.(); } catch (e) { /* 無視 */ }
            reject(Object.assign(new Error(stalled ? `${label}が${STALL_MIN}分以上進まなかったため中止しました（止まった段階：${lastStep || "不明"}）` : `${label}が${totalMin}分以内に終わりませんでした（止まった段階：${lastStep || "不明"}）`), { stalled, pending: pr }));
          }, 5000);
          pr.then((v) => { clearInterval(iv); resolve(v); }, (e) => { clearInterval(iv); reject(e); });
        });
        for (const q of queue) {
          curTheme = q.theme;
          status.themeStartedAt = Date.now(); status.attempt = 1;
          try {
            setProject(null); setRefs([]); setExtraInstruction(q.note || ""); setMode(q.mode === "keyword" ? "keyword" : "news"); setTopic(q.theme);
            await sleep(800);
            // 作成中に画面が操作されて（ドラフトを「開く」等）テーマ・参考情報・台本が別のものに入れ替わっても、
            // このテーマのまま作るように戻す（12/13：NY地下鉄の予約が、途中で開かれたサントリーのドラフトの内容で作られた）
            const themeT0 = status.themeStartedAt - 1000;
            const isMyRef = (r) => Number(String(r?.id || "").split("-")[1]) >= themeT0;
            const keepTheme = async () => {
              const cur = latestRef.current;
              if (cur.topic === q.theme && !cur.project && !(cur.refs || []).some((r) => !isMyRef(r))) return;
              setProject(null); setTopic(q.theme); setMode(q.mode === "keyword" ? "keyword" : "news"); setExtraInstruction(q.note || "");
              setRefs((rs) => rs.filter(isMyRef));
              await sleep(800);
            };
            // 参考情報をWebで集めて、URLの読み込みが終わるのを待つ（最大90秒）
            await report("参考情報をWebで集めています");
            await keepTheme();
            await withTimeout(latestRef.current.runResearch(), 8, "参考情報の収集", () => researchAbortRef.current?.abort());
            await sleep(800); // 見つかったURLが一覧に入るのを待つ
            await report("参考URLを読み込んでいます");
            for (let i = 0; i < 90 && latestRef.current.refs.some((r) => r.kind === "url" && r.status === "pending"); i++) await sleep(1000);
            setRefs((rs) => rs.filter((r) => !(r.kind === "url" && r.status !== "ok" && r.status !== "done" && !r.text)));
            await sleep(500);
            await keepTheme();
            lastGenErrorRef.current = null;
            await report("台本を作っています");
            for (let attempt = 1; ; attempt++) {
              try { await withStallGuard(() => latestRef.current.handleGenerate(undefined, { skipConfirm: true }), 40, "台本・画像の作成", () => abortRef.current?.abort()); break; }
              catch (e) {
                if (!e?.stalled || attempt >= 2 || leaving) throw e;
                // 中止した作成が片付くのを待ってから（最大30秒）、同じテーマを最初から作り直す
                await Promise.race([e.pending.catch(() => {}), sleep(30000)]);
                await sleep(1000);
                await keepTheme();
                lastGenErrorRef.current = null;
                status.attempt = attempt + 1;
                await report(`応答が止まったため、作り直します（${lastStep.replace(/^応答が止まったため.*$/, "") || "台本"}）`);
              }
            }
            await sleep(800);
            if (lastGenErrorRef.current) throw new Error(lastGenErrorRef.current);
            const p = latestRef.current.project;
            if (!p) throw new Error("台本を作れませんでした");
            // 別のテーマの台本で保存しない（作成中に画面が操作されたとき）
            if (String(p.topic || "").trim() !== String(q.theme).trim()) throw new Error(`作成中に画面が操作され、別のテーマ（${String(p.topic || "").slice(0, 40)}）の台本になったため保存しませんでした（自動ドラフトの画面は操作しないでください）`);
            await report("ドラフトを保存しています");
            const draftId = await exportDraft(p, { theme: q.theme, mode: q.mode, source: q.source === "sequel" ? "reserved" : q.source }, latestRef.current.refs);
            // 作ったテーマを記録する（テーマ・動画タイトル・作成日・第何弾か）。続編は最初のテーマのまま記録し、続編の印を外す
            await addDraftHistory([{ theme: q.series || q.theme, title: p.videoTitle || "", createdAt: Date.now(), mode: q.mode, part: q.part || 1, source: q.source, draftId, ...(q.flagId ? { sequelOf: q.flagId } : {}) }]).catch(() => {});
            if (q.flagId) for (const h of history.filter((x) => x.theme === q.series && x.sequel)) await setHistorySequel(h.id, false).catch(() => {});
            if (q.source === "reserved") {
              const cur = await getDraftState();
              await saveDraftSchedule(removeKeywordFromSlot(cur.schedule, slotId, q.theme), false);
            }
            status.results.push({ theme: q.theme, ok: true, ...(q.genre ? { genre: q.genre } : {}) });
          } catch (e) {
            if (leaving) return; // 読み込み直したページがこのテーマからやり直す
            status.results.push({ theme: q.theme, ok: false, error: e?.message || String(e), ...(q.genre ? { genre: q.genre } : {}) });
            // 「すぐ」の予約は失敗しても外す（10分ごとに作り直し続けないように）
            if (q.urgent) {
              const cur = await getDraftState().catch(() => null);
              if (cur) await saveDraftSchedule(removeKeywordFromSlot(cur.schedule, slotId, q.theme), false).catch(() => {});
            }
          }
          await saveDraftStatus(status).catch(() => {});
          // 「すぐ作成」の実行中にあとから追加された「すぐ作成」の予約も、この実行の続きで順番に作る（次の予約チェックを待たない）
          if (urgentOnly) {
            const cur = await getDraftState().catch(() => null);
            for (const k of cur?.schedule?.keywords || []) {
              if (!k.urgent || queue.some((x) => x.theme === k.theme) || status.results.some((r) => r.theme === k.theme)) continue;
              queue.push({ ...k, source: "reserved" });
            }
          }
        }
        clearInterval(ticker);
        if (leaving) return;
        await saveDraftStatus({ ...status, state: "done", finishedAt: Date.now() });
      } catch (e) {
        if (leaving) return;
        await saveDraftStatus({ ...status, state: "error", finishedAt: Date.now(), message: e?.message || String(e) }).catch(() => {});
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 自動ドラフトを取り込んで、編集画面に開く */
  const openDraft = async (p, meta) => {
    const { __draftRefs, ...proj } = p || {};
    const m = proj.mode || meta.mode;
    setMode(["keyword", "stock", "sp500"].includes(m) ? m : "news");
    setTopic(meta.theme);
    setRefs(Array.isArray(__draftRefs) ? __draftRefs : []);
    setFormat("long"); setSeekPos(0); setCurrentSceneIdx(0);
    setProject(proj);
    setInputOpen(false);
    await refreshImages();
  };
  // 予約を保存するとき、今の設定を自動生成用に渡す（「自動実行用に設定を保存」と同じ）
  const saveProfileForDrafts = async () => {
    const json = await exportVideoProfile();
    await fetch(`${getTtsBaseUrl()}/api/profile-snapshot`, { method: "POST", headers: { "Content-Type": "application/json" }, body: json });
  };

  // ---------------- 公開前チェック・YouTube情報 ----------------
  const refTexts = useMemo(() => referenceTexts(refs), [refs]);
  const issues = useMemo(() => lintScenes(scenes, refTexts, sceneDurs), [scenes, refTexts, sceneDurs]);
  const issuesByScene = useMemo(() => { const m = {}; issues.forEach((x) => { (m[x.sceneIndex] ??= []).push(x); }); return m; }, [issues]);
  const urlList = useMemo(() => refs.filter((r) => r.kind === "url" && r.status === "ok").map((r) => r.url), [refs]);
  // 概要欄：この形式（長尺／ショート）の場面で実際に使っているフリー素材だけ、画像クレジットを載せる
  const usedImageCredits = useMemo(() => {
    if (!project) return [];
    const list = format === "short" ? project.shortScenes : project.longScenes;
    const ids = Array.from(new Set((list || []).flatMap((s) => [s.imageId, s.bgImageId]).filter(Boolean)));
    return ids.map((id) => images.find((im) => im.id === id)?.credit).filter(Boolean);
  }, [project, format, images]);
  const description = useMemo(() => (project ? buildDescription(project, urlList, format === "short", usedImageCredits) : ""), [project, urlList, format, usedImageCredits]);
  const patchYoutube = (patch) => setProject((p) => ({ ...p, youtube: { ...p.youtube, ...patch } }));

  // ---------------- 長さと声の速さのガイド ----------------
  // 「超過」または「20秒以上不足」を赤字アラートの条件にする（例：目標3分なら2分40秒〜3分の間に収める）
  const SHORT_WINDOW_SEC = 20;
  const targetSec = format === "long" ? (project?.targetMinutes || 5) * 60 : 60;
  const predicted = useMemo(() => (totalSec > 0 ? totalSec : predictTotalSec(scenes, rate, narrMeasure)), [totalSec, scenes, rate, narrMeasure]);
  // 目標の窓（targetSec-SHORT_WINDOW_SEC 〜 targetSec）の中央あたりを狙う速さ。
  // suggestRateは「predicted <= 指定秒数を満たす最もゆっくりな速さ」を返すため、超過（速める）・不足（ゆっくりにする）
  // どちらの場合もこの1つの計算で正しい向きの提案になる。
  const fitRate = useMemo(() => suggestRate(scenes, targetSec - SHORT_WINDOW_SEC / 2, narrMeasure), [scenes, targetSec, narrMeasure]);
  const fitPredicted = useMemo(() => (fitRate != null ? predictTotalSec(scenes, fitRate, narrMeasure) : null), [fitRate, scenes, narrMeasure]);
  const applyRate = (r) => { const v = Math.round(r * 100) / 100; setRate(v); updateLocked("rate", v); setActivePresetId(null); };
  const measureNow = async () => { if (isPlayingRef.current) handlePause(); setMeasuring(true); try { await prepareAudio(); } finally { setMeasuring(false); } };
  // 「長尺の長さ」を変えても、ラベルは変えない（ラベルに分数は入れないため）
  const handleTargetMinutesChange = (minutes) => {
    setProject((p) => ({ ...p, targetMinutes: minutes }));
  };
  const SpeedGuide = () => {
    if (!project || !scenes.length) return null;
    const over = predicted > targetSec;
    const short = !over && predicted < targetSec - SHORT_WINDOW_SEC;
    const bad = over || short;
    const tone = bad ? C.rust : C.teal;
    const fitWorks = fitPredicted != null && fitPredicted <= targetSec && fitPredicted >= targetSec - SHORT_WINDOW_SEC;
    return (
      <div className="rounded p-2 text-[11px] flex flex-col gap-1.5" style={{ background: `${tone}12`, border: `1px solid ${tone}55`, color: C.textMuted }}>
        <div className="flex items-center gap-2 flex-wrap">
          <span style={{ color: tone, fontWeight: 700 }}>{over ? "目標を超えています" : short ? `目標より${SHORT_WINDOW_SEC}秒以上短くなっています` : "目標の長さに収まっています"}</span>
          <span>見込み {fmtTime(predicted)}（速さ {rate.toFixed(2)}x）／目標</span>
          {format === "long" ? (
            <select value={project.targetMinutes} onChange={(e) => handleTargetMinutesChange(Number(e.target.value))} className="px-1 py-0.5 rounded text-[11px]" style={inputStyle}>
              {LENGTH_OPTIONS.map((m) => <option key={m} value={m}>{m}:00以内</option>)}
            </select>
          ) : <span>1:00以内（ショート）</span>}
          <span style={{ color: C.textDim }}>{totalSec ? "※実測" : narrMeasure ? "※実測から計算" : "※文字数から推計"}</span>
        </div>
        {bad && fitRate != null && fitWorks && (
          <div className="flex items-center gap-2 flex-wrap">
            <span>声の速さを <b style={{ color: C.text }}>{fitRate.toFixed(2)}x</b> にすると、約{fmtTime(fitPredicted)}で、目標（{fmtTime(targetSec - SHORT_WINDOW_SEC)}〜{fmtTime(targetSec)}）に収まります。</span>
            <button onClick={() => applyRate(fitRate)} className="text-[10px] px-2 py-0.5 rounded" style={btn("primary")}>この速さにする</button>
            {fitRate > COMFORT_RATE.max && <span style={{ color: C.rust }}>（{COMFORT_RATE.max}xを超えると聞き取りにくくなります。場面を減らすか、目標を延ばすのがおすすめです）</span>}
            {fitRate < COMFORT_RATE.min && <span style={{ color: C.rust }}>（{COMFORT_RATE.min}x未満では聞き取りにくくなります。場面を増やすか、目標を短くするのがおすすめです）</span>}
          </div>
        )}
        {over && !fitWorks && <div style={{ color: C.rust }}>速さを上げても収まりません。場面を減らすか、目標の長さを延ばしてください。</div>}
        {short && !fitWorks && <div style={{ color: C.rust }}>速さを下げても目標に届きません。場面を増やすか、目標の長さを短くしてください。</div>}
        {over && format === "long" && !fitWorks && (
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => handleGenerate(project.targetMinutes)} disabled={genBusy} className="text-[11px] px-2.5 py-1 rounded flex items-center gap-1" style={{ ...btn("primary"), opacity: genBusy ? 0.5 : 1 }}><RefreshCw size={11} /> {genBusy ? (genProgress?.step || "作り直し中…") : `${project.targetMinutes}分以内に収まるよう台本を作り直す`}</button>
            <span style={{ color: C.textDim }}>いまの声の速さ（{rate.toFixed(2)}x）で長さを見積もって作ります。テーマ・参考情報はそのまま使います。</span>
          </div>
        )}
        <div className="flex items-center gap-2 flex-wrap" style={{ color: C.textDim }}>
          <span>聞き取りやすい速さの目安は {COMFORT_RATE.min}〜{COMFORT_RATE.max}x です。</span>
          {!totalSec && <button onClick={measureNow} disabled={measuring} className="text-[10px] px-2 py-0.5 rounded" style={{ ...btn(), opacity: measuring ? 0.5 : 1 }}>{measuring ? "音声を作って計測中…" : "実際の音声で長さを計測"}</button>}
        </div>
      </div>
    );
  };

  const sizeKb = (b) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)}MB` : `${Math.round(b / 1024)}KB`);

  // ======================= 画面 =======================
  return (
    <div className="min-h-screen" style={{ background: C.bg, color: C.text, fontFamily: "'Zen Kaku Gothic New',sans-serif" }}>
      {autoDraftPage && (
        // 自動ドラフト（scripts/auto-draft.mjs が開く画面）は、作成中に触ると別の台本に入れ替わるため、操作できないようにする
        <div onClickCapture={(e) => { e.preventDefault(); e.stopPropagation(); }} onKeyDownCapture={(e) => { e.preventDefault(); e.stopPropagation(); }} tabIndex={-1}
          style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.35)", cursor: "not-allowed", display: "flex", alignItems: "flex-start", justifyContent: "center", paddingTop: 12 }}>
          <div className="text-sm px-4 py-2 rounded" style={{ background: C.panel, color: C.text, border: `1px solid ${C.teal}`, maxWidth: 640, lineHeight: 1.6 }}>
            自動ドラフトの作成中です（この画面はアプリが自動で操作しています）。触らずにお待ちください。終わると自動で閉じます。<br />台本を見たり編集したりするときは、いつもの画面の「自動ドラフト」から開いてください。
          </div>
        </div>
      )}
      <div className="max-w-[1240px] mx-auto px-4 py-4 flex flex-col gap-4">
        <header className="flex items-center gap-3 flex-wrap">
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/`} target="_blank" rel="noopener noreferrer" title="別タブで開きます" className="text-[11px] flex items-center gap-1" style={{ color: C.textMuted }}><ArrowLeft size={12} /> ダッシュボード</a>
          <h1 className="text-base font-bold">ニュース・キーワード解説動画</h1>
          <span className="text-[11px]" style={{ color: C.textDim }}>長尺（16:9）＋宣伝用ショート（9:16）</span>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={suspendAndSave} disabled={suspendBusy || isExporting} title="進行中の処理（台本の作成・検索・プレビュー）を止めて、今の状態を保存します。機能の追加で起動し直すときや、長く作業を中断するときに押してください（次に開くと、見ていた場面から再開します）" className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={{ ...btn("primary"), opacity: suspendBusy || isExporting ? 0.5 : 1 }}><Pause size={11} /> {suspendBusy ? "保存中…" : "作業を中断して保存"}</button>
            {project && <button onClick={saveProjectFile} className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><Download size={11} /> 台本を保存</button>}
            <button onClick={handleReset} disabled={genBusy || isExporting} title="テーマ・参考情報・台本を消して、新しい動画を作り始めます（声・アバター等の設定は残ります）" className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={{ ...btn(), color: C.amber, borderColor: C.amber + "88", opacity: genBusy || isExporting ? 0.5 : 1 }}><Plus size={11} /> 新しい動画を作る</button>
            <NotePackLoader disabled={genBusy || isExporting} hasProject={!!project} onLoaded={loadNotePack} />
            <label className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><Upload size={11} /> 台本を開く
              <input type="file" accept="application/json,.json" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) loadProjectFile(f); }} />
            </label>
          </div>
        </header>
        {(suspendMsg || resumeNote) && (
          <div className="rounded-lg px-3 py-2 text-[11px] flex items-center gap-2" style={{ background: `${C.teal}1a`, border: `1px solid ${C.teal}66`, color: C.text }}>
            <Check size={12} style={{ color: C.teal }} /><span className="flex-1">{suspendMsg || resumeNote}</span>
            <button onClick={() => { setSuspendMsg(""); setResumeNote(""); }} style={{ background: "none", border: "none", color: C.textDim, cursor: "pointer" }}><X size={12} /></button>
          </div>
        )}
        <DraftPanel reloadKey={draftReloadKey} C={C} disabled={genBusy || isExporting} minutes={targetMinutes} onOpen={openDraft} hasProject={!!project} onSaveProfile={saveProfileForDrafts} onBackup={() => backupProject(project, { theme: topic, mode })} imageSettings={{ enabled: imgAutoEnabled, share: imgShare, aiShare: imgAiShare, bgShare, style: imageStyleHint }} avatarOn={avatarDefault} onAvatarChange={setAvatarOn} />

        {/* ---------- 入力 ---------- */}
        <div className="rounded-lg p-3" style={{ background: C.panel, border: `1px solid ${C.border}` }}>
          <button onClick={() => setInputOpen((v) => !v)} className="w-full flex items-center justify-between text-xs font-semibold" style={{ background: "none", border: "none", color: C.text, cursor: "pointer", padding: 0 }}>
            <span className="flex items-center gap-1.5"><Sparkles size={13} style={{ color: C.teal }} /> テーマと参考情報{project && !inputOpen ? `：${project.topic}` : ""}</span>
            <ChevronRight size={14} style={{ transform: inputOpen ? "rotate(90deg)" : "none", transition: "transform .15s", color: C.textMuted }} />
          </button>
          {!inputOpen && cand.items.length > 0 && <div className="mt-2 text-xs">{CandidateBox()}</div>}
          {inputOpen && (
            <div className="flex flex-col gap-3 mt-3 text-xs">
              <div className="flex flex-wrap gap-2 items-center">
                {[["news", "ニュース"], ["stock", "株式情報"], ["sp500", "S&P500"], ["keyword", "キーワード（用語）"]].map(([k, l]) => (
                  <button key={k} onClick={() => handleModeClick(k)} className="text-[11px] px-2.5 py-1 rounded" style={{ color: mode === k ? C.bg : C.textMuted, background: mode === k ? C.teal : "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer", fontWeight: mode === k ? 700 : 400 }}>{l}</button>
                ))}
                <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={mode === "news" ? "例：日銀が政策金利を0.75%に引き上げ" : mode === "stock" ? "例：2026年10月28日（消去・書き換え可）" : mode === "sp500" ? "例：S&P500　最新分析（消去・書き換え可）" : "例：インフレ／NISA／半導体の微細化"} className="flex-1 min-w-[220px] px-2 py-1.5 rounded text-sm" style={inputStyle} />
                {(mode === "news" || mode === "keyword") && (
                  <button onClick={findCandidates} disabled={cand.busy || genBusy || !!candRun} title="最新の報道から候補を10件探します。候補をクリックすると、参考情報の検索から台本の作成まで進めます" className="text-[11px] px-2.5 py-1.5 rounded flex items-center gap-1" style={{ ...btn("primary"), opacity: cand.busy || genBusy || candRun ? 0.6 : 1 }}><Search size={12} /> {cand.busy ? "探しています…" : mode === "keyword" ? "キーワードを探す" : "ニュースを探す"}</button>
                )}
              </div>
              {CandidateBox()}
              {(mode === "stock" || mode === "sp500") && (() => {
                // [Stage E-15] 動画に使う実データの期間を表示する（ダッシュボードを開いた時点のデータが使われるため、古い・未取得に気づけるように）
                const snap = primaryStockSnapshot();
                const note = snap ? dataPeriodNoteOf(snap, snap.instrumentLabel ?? "S&P500") : null;
                return (
                  <div className="text-[10px]" style={{ color: note ? C.textDim : C.amber }}>
                    {note ? `使用するデータ：${note}。最新にするには、先にダッシュボードを開いてデータを読み込んでください。` : "ダッシュボードのデータがまだ書き出されていません。先にダッシュボードを開いてから作成してください。"}
                  </div>
                );
              })()}
              <div className="flex flex-wrap gap-3 items-center" style={{ color: C.textMuted }}>
                <label className="flex items-center gap-1.5">視聴者
                  <select value={audience} onChange={(e) => setAudience(e.target.value)} className="px-1.5 py-1 rounded text-[11px]" style={inputStyle}>
                    <option value="beginner">初心者向け</option><option value="general">一般向け</option><option value="advanced">詳しめ</option><option value="expert">専門的</option>
                  </select>
                </label>
                <label className="flex items-center gap-1.5">長尺の長さ
                  <select value={targetMinutes} onChange={(e) => setTargetMinutes(Number(e.target.value))} className="px-1.5 py-1 rounded text-[11px]" style={inputStyle}>
                    {LENGTH_OPTIONS.map((m) => <option key={m} value={m}>{m}分以内</option>)}
                  </select>
                </label>
                <input value={extraInstruction} onChange={(e) => setExtraInstruction(e.target.value)} placeholder="追加の指示（任意）：例）投資家目線の影響を厚めに／例え話を多めに" className="flex-1 min-w-[220px] px-2 py-1 rounded text-[11px]" style={inputStyle} />
              </div>

              <div>
                <div className="text-[11px] font-semibold mb-1.5" style={{ color: C.textMuted }}>参考情報（AIはこれを最優先に解説します。文章は丸写しせず言い換えます）</div>
                <div className="text-[10px] mb-1.5" style={{ color: C.textDim }}>各資料の<Pin size={10} style={{ display: "inline", verticalAlign: "-1px", color: C.teal }} />ボタンを押すと「必ず動画に含める」情報として固定できます（押していない資料は、AIが内容を見て取捨選択します）。</div>
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <input value={researchPrompt} onChange={(e) => setResearchPrompt(e.target.value)} placeholder="検索プロンプト（任意）：空欄ならテーマをそのまま検索します。例）2026年10月の決算の反応に絞って" className="flex-1 min-w-[260px] px-2 py-1 rounded text-[11px]" style={inputStyle} />
                </div>
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <button onClick={runResearch} disabled={researchBusy} className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={{ ...btn("primary"), opacity: researchBusy ? 0.6 : 1 }}><Search size={11} /> {researchBusy ? "検索中…" : mode === "weekly" ? "AIで検索して参考情報を追加（トピックスごと）" : "AIで検索して参考情報を追加"}</button>
                  <span className="text-[10px]" style={{ color: C.textDim }}>{researchPrompt.trim() ? (topic.trim() ? "テーマ＋上の検索プロンプトの内容で" : "上の検索プロンプトの内容で") : "テーマについて"}、Claudeの検索とGeminiの検索でURL最大5件・要約テキスト2件（Gemini・Claude）を自動で追加します（何度でも押せます。不要な結果は個別に削除できます）。</span>
                  {researchError && <div className="text-[10px] w-full" style={{ color: C.rust }}>{researchError}</div>}
                </div>
                <div className="flex flex-col gap-1 mb-2">
                  {refs.length === 0 && <div className="text-[10px]" style={{ color: C.textDim }}>未追加です。ニュースは元記事や公式発表を追加すると正確になります（参考情報なしの場合は、一般に確立した知識の範囲で解説します）。</div>}
                  {refs.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap text-[10px] mb-0.5" style={{ color: C.textDim }}>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input type="checkbox" checked={refs.every((r) => selectedRefIds.has(r.id))} onChange={(e) => setSelectedRefIds(e.target.checked ? new Set(refs.map((r) => r.id)) : new Set())} />
                        すべて選択
                      </label>
                      {selectedRefIds.size > 0 && (
                        <>
                          <span>{selectedRefIds.size}件選択中：</span>
                          <button onClick={() => { setRefs((p) => p.filter((x) => !selectedRefIds.has(x.id))); setSelectedRefIds(new Set()); }} className="px-1.5 py-0.5 rounded flex items-center gap-1" style={btn()}><X size={10} /> まとめて削除</button>
                          <button onClick={() => setRefs((p) => p.map((x) => (selectedRefIds.has(x.id) ? { ...x, required: true } : x)))} className="px-1.5 py-0.5 rounded flex items-center gap-1" style={btn()}><Pin size={10} /> まとめて必須に設定</button>
                          <button onClick={() => setRefs((p) => p.map((x) => (selectedRefIds.has(x.id) ? { ...x, required: false } : x)))} className="px-1.5 py-0.5 rounded flex items-center gap-1" style={btn()}><PinOff size={10} /> 必須を解除</button>
                          {refs.some((x) => selectedRefIds.has(x.id) && x.kind === "url") && (
                            <button onClick={() => refs.filter((x) => selectedRefIds.has(x.id) && x.kind === "url").forEach((x) => window.open(x.url, "_blank", "noopener,noreferrer"))} className="px-1.5 py-0.5 rounded flex items-center gap-1" style={btn()}><ExternalLink size={10} /> 選択したURLを開く</button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                  {refs.map((r) => (
                    <div key={r.id}>
                      <div className="flex items-center gap-2 px-2 py-1 rounded" style={{ background: C.panel2, border: `1px solid ${r.kind === "url" && r.status === "error" ? C.rust + "88" : r.required ? C.teal + "99" : C.borderSoft}` }}>
                        <input type="checkbox" checked={selectedRefIds.has(r.id)} onChange={() => toggleRefSelected(r.id)} className="shrink-0" />
                        {r.kind === "url" ? <Link2 size={12} style={{ color: C.blue, flexShrink: 0 }} /> : r.kind === "pdf" ? <FileText size={12} style={{ color: C.rust, flexShrink: 0 }} /> : r.kind === "csv" ? <FileText size={12} style={{ color: C.blue, flexShrink: 0 }} /> : r.kind === "image" ? <ImageIcon size={12} style={{ color: C.teal, flexShrink: 0 }} /> : <Type size={12} style={{ color: C.amber, flexShrink: 0 }} />}
                        <span className="truncate flex-1 text-[11px]" title={r.kind === "url" ? r.url : r.title}>{refLabel(r)}</span>
                        {r.required && <span className="text-[9px] px-1 rounded shrink-0" style={{ color: C.bg, background: C.teal, fontWeight: 700 }}>必須</span>}
                        <span className="text-[10px] shrink-0" style={{ color: r.kind === "url" && r.status === "error" ? C.rust : C.textDim }}>
                          {r.kind === "url" ? (r.status === "pending" ? "読み込み中…" : r.status === "error" ? r.error : r.pdfBase64 ? "PDF" : `${r.note ? `${r.note}・` : ""}${r.text.length.toLocaleString()}字`) : r.kind === "pdf" ? sizeKb(r.sizeBytes) : r.kind === "csv" ? `CSV・${sizeKb(r.sizeBytes)}` : r.kind === "image" ? `画像・${sizeKb(r.sizeBytes)}` : `${r.text.length.toLocaleString()}字`}
                        </span>
                        {r.kind === "url" && <a href={r.url} target="_blank" rel="noopener noreferrer" title="サイトを新しいタブで開く（採用するか確認）" style={{ color: C.textMuted, flexShrink: 0, display: "flex" }}><ExternalLink size={11} /></a>}
                        {r.kind === "text" && <button onClick={() => setExpandedRefId((id) => (id === r.id ? null : r.id))} title="本文を確認" style={{ color: C.textMuted, background: "none", border: "none", cursor: "pointer" }}>{expandedRefId === r.id ? <EyeOff size={12} /> : <Eye size={12} />}</button>}
                        {r.kind === "url" && r.status === "error" && <button onClick={() => loadUrl(r.id, r.url)} title="もう一度読み込む" style={{ color: C.textMuted, background: "none", border: "none", cursor: "pointer" }}><RefreshCw size={11} /></button>}
                        <button onClick={() => setRefs((p) => p.map((x) => (x.id === r.id ? { ...x, required: !x.required } : x)))} title={r.required ? "「必ず動画に含める」を解除" : r.kind === "image" ? "必ず動画に含める（台本を作るとき、この画像を必ずどこかのスライドに入れます）" : "必ず動画に含める（AIに省略させない）"} style={{ color: r.required ? C.teal : C.textDim, background: "none", border: "none", cursor: "pointer" }}>{r.required ? <Pin size={12} /> : <PinOff size={12} />}</button>
                        <button onClick={() => { setRefs((p) => p.filter((x) => x.id !== r.id)); setSelectedRefIds((prev) => { if (!prev.has(r.id)) return prev; const next = new Set(prev); next.delete(r.id); return next; }); }} title="削除" style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer" }}><X size={12} /></button>
                      </div>
                      {r.kind === "text" && expandedRefId === r.id && (
                        <textarea readOnly value={r.text} rows={6} className="w-full mt-1 px-2 py-1 rounded text-[11px]" style={{ ...inputStyle, background: C.panel, resize: "vertical" }} />
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <input value={urlInput} onChange={(e) => setUrlInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addUrls(); }} placeholder="URLを貼り付け：記事・PDF・YouTube動画（複数は空白・改行区切り）" className="flex-1 min-w-[240px] px-2 py-1 rounded text-[11px]" style={inputStyle} />
                  <button onClick={addUrls} className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><Link2 size={11} /> URLを追加</button>
                  <label className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><FileText size={11} /> PDFを追加
                    <input type="file" accept="application/pdf,.pdf" multiple style={{ display: "none" }} onChange={(e) => { const fs = e.target.files; addPdfs(fs); e.target.value = ""; }} />
                  </label>
                  {mode === "stock" && (
                    <label className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><FileText size={11} /> CSVを追加（株価データ）
                      <input type="file" accept=".csv,text/csv" multiple style={{ display: "none" }} onChange={(e) => { const fs = e.target.files; addStockCsv(fs); e.target.value = ""; }} />
                    </label>
                  )}
                  <label className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><Camera size={11} /> スクショを追加
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) addScreenshot(f); }} />
                  </label>
                  <button onClick={() => { setLibSelectedIds(new Set()); setRefImgLibOpen(true); refreshImages(); }} className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><ImageIcon size={11} /> ライブラリから選ぶ</button>
                  <button onClick={() => setRefTextOpen((v) => !v)} className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><Type size={11} /> テキストを追加</button>
                </div>
                <div className="text-[10px] mt-1" style={{ color: C.textDim }}>URLの本文はローカルサーバー（{getTtsBaseUrl()}）が取得します。YouTube動画はタイトル・概要欄・字幕（公開されている場合）を読み込みます。字幕が取れない動画は、YouTubeの「文字起こしを表示」の内容をコピーして「テキスト」で追加してください。ログインが必要なページや有料記事は読めないため、本文をコピーして「テキスト」で追加してください。グラフ作成ページで保存したスクリーンショットは「ライブラリから選ぶ」からすぐに追加できます。</div>
                {refTextOpen && (
                  <div className="mt-2 flex flex-col gap-1.5 p-2 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                    <input value={refTextTitle} onChange={(e) => setRefTextTitle(e.target.value)} placeholder="資料名（例：日銀の公表文、○○新聞 10月25日）" className="px-2 py-1 rounded text-[11px]" style={{ ...inputStyle, background: C.panel }} />
                    <textarea value={refTextBody} onChange={(e) => setRefTextBody(e.target.value)} placeholder="本文やメモを貼り付け" rows={5} className="px-2 py-1 rounded text-[11px]" style={{ ...inputStyle, background: C.panel, resize: "vertical" }} />
                    <div className="flex gap-2"><button onClick={addTextRef} className="text-[11px] px-2 py-1 rounded" style={btn("primary")}>追加</button><button onClick={() => setRefTextOpen(false)} className="text-[11px] px-2 py-1 rounded" style={{ ...btn(), color: C.textMuted, borderColor: C.borderSoft }}>やめる</button></div>
                  </div>
                )}
              </div>

              {project?.longScenes?.some((s) => s.imageId) && (
                <div className="flex flex-wrap gap-3 items-center p-2 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                  <label className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textMuted }}>
                    <input type="checkbox" checked={reuseImagesEnabled} onChange={(e) => setReuseImagesEnabled(e.target.checked)} />
                    台本を作り直す時、前回の画像を再利用する（場面の順番で引き継ぎ、課金なし）
                  </label>
                  <span className="text-[10px]" style={{ color: C.textDim }}>
                    {reuseImagesEnabled
                      ? "前回付いていた画像を先に引き継ぎ、それで埋まらない場面だけ下の設定に応じて新しく生成します。"
                      : "オフの場合、画像が付いていた場面もすべて新しく生成し直します（その分課金されます）。"}
                  </span>
                </div>
              )}
              <div className="flex flex-col gap-2 p-2 rounded" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                <div className="flex flex-wrap gap-3 items-center">
                  <label className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textMuted }}>
                    <input type="checkbox" checked={imgAutoEnabled} onChange={(e) => setImgAutoEnabled(e.target.checked)} />
                    スライドに画像を自動で入れる（図解のテンプレを減らす）
                  </label>
                  {project && (
                    <button onClick={handleAutoImagesNow} disabled={genBusy || (imgShare <= 0 && bgShare <= 0)} title="今の台本（長尺）の、画像・背景が付いていない場面に、下の割合で画像・背景を入れます" className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={{ ...btn(), opacity: genBusy || (imgShare <= 0 && bgShare <= 0) ? 0.5 : 1 }}><ImageIcon size={11} /> 今の台本に画像を入れる</button>
                  )}
                </div>
                {(imgAutoEnabled || project) && (
                  <>
                    <label className="flex items-center gap-2 text-[11px] flex-wrap" style={{ color: C.textMuted }}>
                      <span className="w-40 shrink-0">画像に差し替えるスライド</span>
                      <input type="range" min={0} max={1} step={0.1} value={imgShare} onChange={(e) => { const v = Number(e.target.value); setImgShare(v); if (v + bgShare > 1) setBgShare(Math.max(0, Math.round((1 - v) * 10) / 10)); }} className="flex-1 min-w-[140px]" />
                      <b className="w-24 text-right" style={{ color: C.text }}>{Math.round(imgShare * 100)}%</b>
                    </label>
                    <label className="flex items-center gap-2 text-[11px] flex-wrap" style={{ color: C.textMuted }}>
                      <span className="w-40 shrink-0">背景ありスライド</span>
                      <input type="range" min={0} max={1} step={0.1} value={bgShare} onChange={(e) => { const v = Number(e.target.value); setBgShare(v); if (v + imgShare > 1) setImgShare(Math.max(0, Math.round((1 - v) * 10) / 10)); }} className="flex-1 min-w-[140px]" />
                      <b className="w-24 text-right" style={{ color: C.text }}>{Math.round(bgShare * 100)}%</b>
                    </label>
                    <div className="text-[10px]" style={{ color: C.textDim }}>
                      配分：画像 {Math.round(imgShare * 100)}% ／ 背景あり {Math.round(bgShare * 100)}% ／ スライドのみ {Math.max(0, 100 - Math.round(imgShare * 100) - Math.round(bgShare * 100))}%
                      （背景はフリー素材の写真を加工せずに敷きます。スライドの文に人物がいれば人物、いなければ地名・建物名・固有名詞から選んで検索。章の扉（段落）・参考資料のスライドには入れません）
                    </div>
                    <label className="flex items-center gap-2 text-[11px] flex-wrap" style={{ color: C.textMuted }}>
                      <span className="w-40 shrink-0">AI生成 ／ フリー素材の割合</span>
                      <input type="range" min={0} max={1} step={0.1} value={imgAiShare} onChange={(e) => setImgAiShare(Number(e.target.value))} className="flex-1 min-w-[140px]" />
                      <b className="w-24 text-right" style={{ color: C.text }}>AI {Math.round(imgAiShare * 100)}% ／ 素材 {Math.round((1 - imgAiShare) * 100)}%</b>
                    </label>
                    {imgAiShare > 0 && (
                      <label className="flex items-center gap-1.5 text-[11px] flex-wrap" style={{ color: C.textMuted }}>
                        <span className="w-40 shrink-0">AI生成の画風（任意）</span>
                        <input value={imageStyleHint} onChange={(e) => setImageStyleHint(e.target.value)} placeholder="例：写真のようなリアルな画像で表現してください" className="flex-1 min-w-[200px] px-2 py-1 rounded text-[11px]" style={inputStyle} />
                      </label>
                    )}
                    <span className="text-[10px] leading-relaxed" style={{ color: C.textDim }}>
                      タイトル・まとめ・数値のグラフ・データの場面には入れません。フリー素材は、日本文化チャンネルと同じ検索先（美術館のCC0・Wikimedia Commons・Wikipedia・Openverse など）から、スライドの内容に合う画像をAIが画像を見て選び、出典は概要欄に自動で記載します。実在の場所・建物・物などは素材、抽象的な内容はAI生成に割り振り、合う素材が見つからない場面は{imgAiShare > 0 ? "AIで生成します" : "図解のまま残します"}。AI生成は1枚ごとに課金されるGoogle Gemini、素材の選定もGeminiを使います（tts-server/.envにGEMINI_API_KEYが必要）。
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button onClick={() => handleGenerate()} disabled={genBusy} className="text-xs px-3 py-1.5 rounded flex items-center gap-1.5" style={{ ...btn("primary"), opacity: genBusy ? 0.6 : 1 }}><Sparkles size={13} /> {project ? "台本を作り直す" : "台本を生成（長尺＋ショート）"}</button>
                {/* Stage G-2：詳細な進捗（手順・%・経過時間・中止）は画面右下のGenProgressPanelに集約した。
                    ここでは生成中かどうかが一目で分かる短い表示のみ残す。 */}
                {genBusy && <span className="text-[11px]" style={{ color: C.textMuted }}>生成中…（右下に進み具合を表示）</span>}
                {!genBusy && <span className="text-[10px]" style={{ color: C.textDim }}>長さは、いま選んでいる声の速さ（{rate.toFixed(2)}x）で約{targetMinutes}分以内に収まるよう見積もって作ります。先に声と速さを決めてから生成すると正確です。</span>}
              </div>
              {genError && <div className="text-[11px] px-2 py-1.5 rounded" style={{ background: `${C.rust}1a`, border: `1px solid ${C.rust}44`, color: C.rust }}>{genError}</div>}
            </div>
          )}
          {!inputOpen && genError && <div className="text-[11px] mt-2" style={{ color: C.rust }}>{genError}</div>}
        </div>

        {voicesLoaded && voices.length === 0 && (
          <div className="text-xs px-3 py-2 rounded" style={{ background: `${C.rust}1a`, border: `1px solid ${C.rust}44`, color: C.rust }}>
            ローカルTTSサーバーの音声が見つかりません。<code className="mono">npm run dev:video</code>（または <code className="mono">npm run tts-server</code>）でサーバーを起動してください。プレビュー映像の確認は音声なしでも可能です。
          </div>
        )}

        {!project && (
          <div className="rounded-lg p-6 text-xs leading-relaxed" style={{ background: C.panel, border: `1px dashed ${C.border}`, color: C.textMuted }}>
            テーマを入力し、参考情報（URL・PDF・テキスト）を添えて「台本を生成」を押すと、章立て → 章ごとの場面（ナレーション・図解）→ 本編へ誘導するショートの順にAIが作ります。
            図解（グラフ・流れ図・年表・比較・イメージ図など）はすべてこの画面で描くオリジナルで、実在の人物の写真やロゴは使いません。写真を使いたい場面には、権利を確認した画像を自分で追加できます。
          </div>
        )}

        {project && (
          <>
            <div className="flex items-center gap-2 flex-wrap">
              {[["long", "長尺（16:9）", project.longScenes.length], ["short", "ショート（9:16）", project.shortScenes.length]].map(([k, l, n]) => (
                <button key={k} disabled={isExporting} onClick={() => { handlePause(); setThumbMode(false); setFormat(k); setSeekPos(0); setCurrentSceneIdx(0); }} className="text-xs px-3 py-1.5 rounded" style={{ color: format === k && !thumbMode ? C.bg : C.textMuted, background: format === k && !thumbMode ? C.teal : C.panel, border: `1px solid ${C.borderSoft}`, cursor: isExporting ? "default" : "pointer", fontWeight: format === k && !thumbMode ? 700 : 400, opacity: isExporting && format !== k ? 0.5 : 1 }}>{l}・{n}場面</button>
              ))}
              <button disabled={isExporting} onClick={openThumbMode} title="長尺動画のサムネ（YouTubeのサムネイル）を作ります。動画の中には出しません" className="text-xs px-3 py-1.5 rounded flex items-center gap-1" style={{ color: thumbMode ? C.bg : C.amber, background: thumbMode ? C.amber : C.panel, border: `1px solid ${thumbMode ? C.amber : C.amber + "88"}`, cursor: isExporting ? "default" : "pointer", fontWeight: thumbMode ? 700 : 400 }}><Camera size={12} /> サムネ（長尺）{thumbDesign || packThumbEl ? "" : "を作る"}</button>
              {format === "short" && !thumbMode && <button onClick={handleRegenerateShort} disabled={genBusy} className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><RefreshCw size={11} /> ショートを作り直す</button>}
              {genBusy && genProgress && <span className="text-[11px]" style={{ color: C.textMuted }}>{genProgress.step}</span>}
              <span className="ml-auto text-[11px]" style={{ color: C.textDim }}>「{project.videoTitle}」</span>
            </div>

            <div ref={previewRowRef} className="flex flex-col gap-4 md:flex-row md:items-start">
              {/* ---------- プレビュー（スクロールしても追従） ---------- */}
              <div className="flex flex-col gap-2 w-full" style={{ flex: "0 0 auto", maxWidth: format === "long" ? 560 : 330, position: "sticky", top: 8, alignSelf: "flex-start" }}>
                <div className="relative rounded-lg overflow-hidden border" style={{ borderColor: C.borderSoft, background: "#000", aspectRatio: format === "long" ? "16 / 9" : "9 / 16" }}>
                  <canvas ref={canvasRef} className="w-full h-full" />
                  {thumbMode && (
                    <div className="absolute inset-0" style={{ background: "#000" }}>
                      {packThumbEl ? <img src={packThumbEl.src} alt="" className="w-full h-full" style={{ objectFit: "cover", display: "block" }} /> : thumbDesign ? <ThumbPreview design={thumbDesign} getSource={getThumbSource} version={Object.keys(imageEls).length} /> : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-center" style={{ color: C.text }}>
                          <RefreshCw size={20} className={thumbAiBusy ? "animate-spin" : ""} style={{ color: C.teal }} />
                          <div className="text-sm font-bold">{thumbAiBusy ? "AIがおすすめのサムネを作っています…" : "サムネはまだありません"}</div>
                        </div>
                      )}
                    </div>
                  )}
                  {!isExporting && playPrep && !playPrep.ready && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center" style={{ background: "rgba(5,9,18,.72)", color: C.text }}>
                      <RefreshCw size={20} className="animate-spin" style={{ color: C.teal }} />
                      <div className="text-sm font-bold">プレビュー再生の準備中：{playPrep.stage}… {playPrep.total ? Math.round((playPrep.done / playPrep.total) * 100) : 0}%</div>
                      <div className="text-[11px]" style={{ color: C.textMuted }}>{playPrep.total ? `${playPrep.done} / ${playPrep.total} 場面` : ""}　準備ができたら、クリックで再生を始めます（「一時停止」で取りやめ）</div>
                    </div>
                  )}
                  {!isExporting && playPrep?.ready && (
                    <button onClick={startPreparedPlay} className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center" style={{ background: "rgba(5,9,18,.6)", color: C.text, border: "none", cursor: "pointer" }} title="クリックで再生">
                      <span className="flex items-center justify-center rounded-full" style={{ width: 56, height: 56, background: C.teal }}><Play size={26} style={{ color: C.bg, marginLeft: 3 }} /></span>
                      <span className="text-sm font-bold">プレビュー再生の準備ができました</span>
                      <span className="text-[11px]" style={{ color: C.textMuted }}>画面をクリックすると再生します</span>
                    </button>
                  )}
                  {isExporting && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center" style={{ background: "rgba(5,9,18,.72)", color: C.text }}>
                      <Download size={20} style={{ color: C.amber }} />
                      <div className="text-sm font-bold">書き出し中{exportStage ? `：${exportStage}` : ""}… {exportProgress}%</div>
                      <div className="text-[11px]" style={{ color: C.textMuted }}>プレビューは再生しません（音も鳴りません）。完了すると保存されます</div>
                      <button onClick={cancelExport} disabled={exportCancelling} className="mt-1.5 text-[11px] px-3 py-1 rounded flex items-center gap-1" style={{ background: "transparent", color: C.rust, border: `1px solid ${C.rust}`, cursor: exportCancelling ? "default" : "pointer", opacity: exportCancelling ? 0.6 : 1 }}><X size={11} /> {exportCancelling ? "キャンセルしています…" : "書き出しをキャンセル"}</button>
                      <div className="text-[10px]" style={{ color: C.textDim }}>キャンセルすると、途中まで保存した動画・サムネ・概要欄テキストも削除します</div>
                    </div>
                  )}
                </div>
                {/* 再生・先頭へ・サムネ保存・書き出しは、プレビューのすぐ下に小さく1行で並べる */}
                <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto">
                  <button onClick={isPlaying || (playPrep && !playPrep.ready) ? handlePause : playPrep?.ready ? startPreparedPlay : handlePlay} disabled={isExporting} className="text-[11px] px-2 py-1 rounded flex items-center gap-1 whitespace-nowrap shrink-0" style={{ ...btn("primary"), opacity: isExporting ? 0.4 : 1 }}>{isPlaying ? <><Pause size={11} /> 一時停止</> : playPrep && !playPrep.ready ? <><Pause size={11} /> 準備を取りやめる</> : playPrep?.ready ? <><Play size={11} /> 再生する</> : <><Play size={11} /> プレビュー再生</>}</button>
                  <button onClick={() => { handlePause(); handleSeek(0); }} className="text-[11px] px-2 py-1 rounded flex items-center gap-1 whitespace-nowrap shrink-0" style={{ background: C.panel2, color: C.textMuted, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}><Square size={10} /> 先頭へ</button>
                  <button onClick={handleThumbnail} title={format === "long" ? "サムネ用の画像（大きな文字＋人物）をPNGで保存" : "いま表示中の1コマをPNGで保存"} className="text-[11px] px-2 py-1 rounded flex items-center gap-1 whitespace-nowrap shrink-0" style={{ background: C.panel2, color: C.textMuted, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}><Camera size={10} /> サムネ保存</button>
                  <button onClick={() => handleExport({ withShort: exportWithShort })} disabled={isExporting} className="text-[11px] px-2 py-1 rounded flex items-center gap-1 whitespace-nowrap shrink-0" style={{ ...btn("amber"), background: isExporting ? C.panel2 : C.amber, color: isExporting ? C.textMuted : C.bg }} title={format === "long" && exportWithShort && project.shortScenes?.length > 0 ? "長尺に続けてショートも書き出します" : "動画を書き出します"}><Download size={11} /> {isExporting ? `書き出し中… ${exportProgress}%` : format === "long" && exportWithShort && project.shortScenes?.length > 0 ? "長尺＋ショートを書き出す" : "書き出す"}</button>
                  {format === "long" && project.shortScenes?.length > 0 && (
                    <label className="flex items-center gap-1 text-[10px] whitespace-nowrap shrink-0" style={{ color: C.textMuted }} title="長尺の書き出しに続けて、ショート動画（サムネ・概要欄も）を書き出して保存します">
                      <input type="checkbox" checked={exportWithShort} disabled={isExporting} onChange={(e) => setExportWithShort(e.target.checked)} /> ショートも
                    </label>
                  )}
                </div>
                <input type="range" min={0} max={1} step={0.001} value={seekPos} onChange={(e) => handleSeek(Number(e.target.value))} className="w-full" />
                <div className="text-[11px] mono -mt-1" style={{ color: C.textDim }}>
                  {fmtTime(seekPos * displayTotal)} / {fmtTime(displayTotal)}{totalSec ? "" : "（見込み）"}
                  {narrWarm && <span style={{ color: C.teal }}>　ナレーション音声を作成中 {narrWarm.done}/{narrWarm.total}（プレビュー再生の前に、裏で作っています）</span>}
                </div>
                {acronymNote && <div className="text-[10px] flex items-center gap-1" style={{ color: C.teal }}><Check size={10} />{acronymNote}<button onClick={() => setAcronymNote("")} style={{ background: "none", border: "none", color: C.textDim, cursor: "pointer", padding: 0 }}><X size={10} /></button></div>}
                {SpeedGuide()}
                <div className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textDim }}>
                  ラベル<input value={project.kicker} onChange={(e) => setProject((p) => ({ ...p, kicker: e.target.value }))} className="w-32 px-1.5 py-0.5 rounded text-[11px]" style={inputStyle} title="左上の色付きラベル" />
                  タイトル<input value={project.videoTitle} onChange={(e) => setProject((p) => ({ ...p, videoTitle: e.target.value }))} className="flex-1 min-w-0 px-1.5 py-0.5 rounded text-[11px]" style={inputStyle} title="画面上部に出す動画タイトル" />
                </div>
                <label className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textDim }}><input type="checkbox" checked={sourcesInVideo} onChange={(e) => setSourcesInVideo(e.target.checked)} /> 動画に出典を表示（各スライドの「出典：…」と長尺の最後の「参考資料」の場面。オフでも概要欄には記載します）</label>
                <label className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textDim }}><input type="checkbox" checked={showSubtitles} onChange={(e) => setShowSubtitles(e.target.checked)} /> 字幕（ナレーション）を表示（オフでテロップ）</label>
                <label className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textDim }} title="オン：ナレーション（漢字の文）に読み方辞書を当てて読み上げます。語の区切り・アクセントが自然になりやすい反面、固有名詞・略語を読み間違えることがあります（読み方辞書に足して直します）。オフ：読み上げ文（ひらがな）で読み上げます"><input type="checkbox" checked={ttsSrc === "narration"} onChange={(e) => setTtsSrc(e.target.checked ? "narration" : "reading")} /> 漢字の文（ナレーション）で読み上げる（オフで読み上げ文（ひらがな）。この画面の設定で、ほかの台本にも共通）</label>
                {!fullLayout && AvatarToggle()}
                <div className="flex items-center gap-2 flex-wrap text-[11px]" style={{ color: C.textDim }}>
                  <span>保存先：{canPickFolder() ? (exportFolder ? <b style={{ color: C.text }}>{exportFolder.name}</b> : "未選択（書き出し時に選びます）") : "ダウンロードフォルダ"}</span>
                  {canPickFolder() && <button onClick={chooseExportFolder} className="text-[10px] px-1.5 py-0.5 rounded" style={btn()}>{exportFolder ? "変更" : "選ぶ"}</button>}
                  {project && <span>→ フォルダ「{exportNames().folder}」に、動画「{exportNames().video}」・サムネ「{exportNames().thumb}.png」・概要欄テキストを保存{format === "long" && exportWithShort && project.shortScenes?.length > 0 ? `。続けてショートをフォルダ「${exportNames("short").folder}」に保存` : ""}</span>}
                </div>
                {exportError && <div className="text-[11px] px-2 py-1 rounded flex items-start gap-1" style={{ color: C.rust, border: `1px solid ${C.rust}66`, background: `${C.rust}14` }}><AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} /><span>{exportError}</span><button onClick={() => setExportError("")} style={{ background: "none", border: "none", color: C.textDim, cursor: "pointer", padding: 0, marginLeft: "auto" }}><X size={11} /></button></div>}
                {voiceProblem && !exportError && <div className="text-[11px] px-2 py-1 rounded flex items-start gap-1" style={{ color: C.amber, border: `1px solid ${C.amber}66` }}><AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} /><span>{voiceProblem}</span></div>}
                {exportNote && <div className="text-[11px]" style={{ color: C.teal }}>{exportNote}</div>}
                {ttsError && <div className="text-[11px]" style={{ color: C.rust }}>一部の場面でナレーション音声の生成に失敗しました（TTSサーバーをご確認ください）。</div>}
                <div className="text-[10px] leading-relaxed" style={{ color: C.textDim }}>書き出し中はプレビューを再生せず、音も鳴らしません（見えないところで録画してファイルに保存します）。録画は実時間で進むため、動画の長さぶん（{fmtTime(displayTotal)}{format === "long" && exportWithShort && project.shortScenes?.length > 0 ? "＋ショートの長さ" : ""}）かかります。録画中はこのタブを開いたまま、前面に表示しておいてください。</div>
              </div>

              {/* ---------- 設定パネル（常にプレビューの右横に枠として表示し、内側のスクロールバーで移動する） ---------- */}
              {thumbMode && (
                <div className="flex flex-col gap-4 text-xs flex-1 min-w-0 rounded-lg p-3 overflow-y-auto" style={{ border: `1px solid ${C.amber}88`, background: C.panel, maxHeight: "min(85vh, 900px)" }}>
                  {/* [動画パック] 完成したサムネの画像（Gemini等）をそのまま使う */}
                  <div className="rounded p-2 flex flex-col gap-1.5" style={{ border: `1px solid ${C.borderSoft}`, background: C.panel2 }}>
                    <div className="text-[11px]" style={{ color: packThumbEl ? C.text : C.textMuted, lineHeight: 1.6 }}>
                      {packThumbEl ? "完成したサムネの画像を使っています。書き出し・「サムネ保存」では、この画像を1280×720にしてそのまま使います（下の構成は使いません）。" : "Gemini等で作った完成したサムネの画像があれば、そのまま使えます（動画パックを開くと、同じフォルダのGeminiの画像を自動で設定します）。"}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><Upload size={11} /> {packThumbEl ? "別の画像にする" : "完成したサムネの画像を選ぶ"}
                        <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setPackThumbFile(f); }} />
                      </label>
                      {project?.thumbImageId && <button onClick={() => setProject((p) => (p ? withThumbImage(p, null) : p))} className="text-[11px] px-2 py-1 rounded" style={btn()}>外して、下の構成で作る</button>}
                    </div>
                  </div>
                  <ThumbEditor C={C} design={thumbDesign} onChange={setThumbDesign} sources={thumbSources} getSource={getThumbSource} aiBusy={thumbAiBusy} aiNote={thumbAiNote} onAi={runThumbAi} onSave={saveDesignedThumb} saveNote={thumbSaveNote} onBack={() => setThumbMode(false)} />
                </div>
              )}
              <div ref={settingsPanelRef} className="flex flex-col gap-4 text-xs flex-1 min-w-0 rounded-lg p-3 overflow-y-auto" style={{ border: `1px solid ${C.border}`, background: C.panel, maxHeight: "min(85vh, 900px)", display: thumbMode ? "none" : undefined }}>
                {/* 公開前チェック */}
                <Section collapsible defaultOpen={false} title={`公開前チェック（${issues.filter((x) => x.level === "warn").length}件の注意・${issues.filter((x) => x.level === "info").length}件の確認）`} right={issues.some((x) => x.message.startsWith("参考資料の文章")) ? <button onClick={paraphraseAll} disabled={!!paraAllBusy} className="text-[10px] px-1.5 py-0.5 rounded" style={{ ...btn("primary"), opacity: paraAllBusy ? 0.5 : 1 }}>{paraAllBusy || "参考資料と同じ言い回しをまとめて言い換える"}</button> : null}>
                  {issues.length === 0 ? (
                    <div className="text-[11px] flex items-center gap-1" style={{ color: C.teal }}><Check size={12} /> 出典の記載・丸写し・図解の連続などに問題は見つかりませんでした。</div>
                  ) : (
                    <div className="flex flex-col gap-0.5 max-h-28 overflow-y-auto pr-1">
                      {issues.map((x, k) => (
                        <button key={k} onClick={() => previewSceneAt(x.sceneIndex)} className="text-left text-[10px] flex items-start gap-1" style={{ color: x.level === "warn" ? C.amber : C.textDim, background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                          <AlertTriangle size={10} style={{ marginTop: 2, flexShrink: 0 }} /> 場面{x.sceneIndex + 1}：{x.message}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="text-[10px] mt-1" style={{ color: C.textDim }}>数値・日付は必ず元の資料で確認してください。丸写しの確認はURL・テキストの参考情報が対象です（PDFは対象外）。</div>
                </Section>

                {/* 場面とナレーション */}
                <Section title={`場面とナレーション（${scenes.length}場面・ドラッグで並べ替え）`} right={
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => { setBulkAiOpen((v) => !v); setBulkAiError(""); }} className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-1" style={btn(bulkAiOpen ? "primary" : undefined)}><RefreshCw size={10} /> 全体をAIで一括修正</button>
                    <button onClick={() => { setAiOpenId((v) => (v === "__new" ? null : "__new")); setAiText(""); setAiError(""); }} className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-1" style={btn()}><Plus size={10} /> 場面をAIで追加</button>
                  </div>
                }>
                  {canUndoBulk && !bulkAiBusy && (
                    <div className="mb-1.5 px-2 py-1 rounded flex items-center gap-1.5 text-[10px]" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}`, color: C.textMuted }}>
                      <span className="flex-1">一括修正（「{(bulkUndo.instruction || "").slice(0, 30)}」）を適用しました。</span>
                      <button onClick={undoBulkAi} className="px-1.5 py-0.5 rounded flex items-center gap-1" style={btn()}><RotateCcw size={10} />一括修正を元に戻す</button>
                      <button onClick={() => saveBulkUndo(null)} title="この表示を閉じる（元に戻せなくなります）" style={{ background: "none", border: "none", color: C.textDim, cursor: "pointer", padding: 0 }}><X size={11} /></button>
                    </div>
                  )}
                  {bgRecover.length > 0 && bgRecoverHidden !== projectKeyOf(project) && (
                    <div className="mb-1.5 px-2 py-1 rounded flex items-center gap-1.5 text-[10px]" style={{ background: C.panel2, border: `1px solid ${C.amber}`, color: C.text }}>
                      <span className="flex-1">背景が外れている{bgRecover.length}場面に、以前ポリゴン風・ボカシに加工した背景が画像ライブラリに残っています。加工していない背景は、各場面の「背景の挿入」→「ライブラリ」から選び直せます（画像は消えていません）。</span>
                      <button onClick={restoreBackgrounds} className="px-1.5 py-0.5 rounded flex items-center gap-1 shrink-0" style={btn("primary")}><RotateCcw size={10} />{bgRecover.length}場面の背景を戻す</button>
                      <button onClick={() => setBgRecoverHidden(projectKeyOf(project))} title="戻さない（この表示を閉じる）" style={{ background: "none", border: "none", color: C.textDim, cursor: "pointer", padding: 0 }}><X size={11} /></button>
                    </div>
                  )}
                  {bulkAiOpen && (
                    <div className="mb-1.5 p-2 rounded flex flex-col gap-1.5" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                      <div className="flex items-center gap-1.5">
                        <input autoFocus value={bulkAiText} onChange={(e) => setBulkAiText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !bulkAiBusy) runBulkAi(); }} disabled={!!bulkAiBusy}
                          placeholder="例：すべてのスライドのドル表記の後に（）で円換算を表記して、ナレーションでも円換算を加えてください"
                          className="flex-1 text-[11px] rounded px-2 py-1" style={{ ...inputStyle, background: C.panel }} />
                        {bulkAiBusy ? (
                          <button onClick={cancelBulkAi} className="text-[10px] px-2 py-1 rounded" style={btn()}>キャンセル</button>
                        ) : (
                          <button onClick={runBulkAi} disabled={!bulkAiText.trim()} className="text-[10px] px-2 py-1 rounded" style={{ ...btn("primary"), opacity: bulkAiText.trim() ? 1 : 0.5 }}>全{scenes.length}場面に適用</button>
                        )}
                      </div>
                      <div className="text-[10px]" style={{ color: C.textDim }}>
                        {bulkAiBusy || `全${scenes.length}場面それぞれに、この指示でスライド（図解・テロップ）とナレーションの書き直しを依頼します。1場面ずつ順番に処理するため時間がかかります（途中でキャンセルできます。キャンセルまでに完了した場面は反映されます）。`}
                      </div>
                      {bulkAiError && <div className="text-[10px]" style={{ color: "#ff6b6b" }}>{bulkAiError}</div>}
                    </div>
                  )}
                  {aiOpenId === "__new" && (
                    <div className="mb-1.5 p-2 rounded flex items-center gap-1.5" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                      <input autoFocus value={aiText} onChange={(e) => setAiText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !aiBusy) runSceneAi("__new"); }} placeholder={`場面${currentSceneIdx + 1}の後ろに追加。例：住宅ローンの返済額の変化を棒グラフで`} className="flex-1 text-[11px] rounded px-2 py-1" style={{ ...inputStyle, background: C.panel }} />
                      <button onClick={() => runSceneAi("__new")} disabled={aiBusy || !aiText.trim()} className="text-[10px] px-2 py-1 rounded" style={{ ...btn("primary"), opacity: aiBusy || !aiText.trim() ? 0.5 : 1 }}>{aiBusy ? "生成中…" : "追加"}</button>
                    </div>
                  )}
                  {aiError && <div className="text-[10px] mb-1" style={{ color: "#ff6b6b" }}>{aiError}</div>}
                  <div ref={listRef} className="flex flex-col gap-1.5 overflow-y-auto pr-1" style={{ maxHeight: 560, paddingBottom: 460 }}>
                    {scenes.map((sc, i) => {
                      const cur = i === currentSceneIdx;
                      const est = sceneDurs[i] ?? estDurs[i];
                      const iss = issuesByScene[i] || [];
                      return (
                        <div key={sc.id} ref={(el) => { sceneRefs.current[i] = el; }} draggable
                          onDragStart={() => { dragIdxRef.current = i; }} onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => { e.preventDefault(); if (dragIdxRef.current !== null) moveScene(dragIdxRef.current, i); dragIdxRef.current = null; }}
                          className="rounded p-2" style={{ background: cur ? "rgba(46,230,184,0.08)" : C.panel2, border: `1px solid ${cur ? C.teal : C.borderSoft}`, boxShadow: cur ? `inset 3px 0 0 ${C.teal}` : "none" }}>
                          <div className="flex items-center gap-1.5 mb-1">
                            <GripVertical size={12} style={{ color: C.textDim, cursor: "grab", flexShrink: 0 }} />
                            <button onClick={() => previewSceneAt(i)} className="text-[10px] flex items-center gap-1 min-w-0 text-left" title="クリックでこの場面をプレビュー" style={{ color: cur ? C.teal : C.textMuted, fontWeight: cur ? 600 : 400, background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                              {cur && <Play size={9} />}<span className="truncate">{i + 1}. {sc.title}</span>
                              <span style={{ color: est >= 24 ? C.rust : C.textDim, fontWeight: est >= 24 ? 700 : 400 }}>（{est.toFixed(0)}秒）</span>
                              {iss.some((x) => x.level === "warn") && <AlertTriangle size={10} style={{ color: C.amber }} />}
                            </button>
                            <select value={sc.visual.kind} onChange={(e) => { const k = e.target.value; patchScene(sc.id, { visual: normalizeVisual({ ...sc.visual, kind: k }), minSec: minSecFor(k) }); }} className="ml-auto text-[10px] px-1 py-0.5 rounded" style={inputStyle} title="図解の種類">
                              {[...VISUAL_KINDS, "chapter", "sources"].map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                            </select>
                            <button onClick={() => speak(ttsTextFor(sc, voiceIndex))} className="text-[10px] flex items-center gap-0.5" style={{ color: C.teal, background: "none", border: "none", cursor: "pointer" }}><Play size={10} />試聴</button>
                            <button onClick={() => playFromScene(i)} title="この場面の最初から、最後の場面まで通しで再生" className="text-[10px] flex items-center gap-0.5" style={{ color: C.teal, background: "none", border: "none", cursor: "pointer" }}><Play size={10} />再生</button>
                            {(() => {
                              // プレビューの操作：再生中＝一時停止／準備中＝取りやめ／準備完了＝再生する／止めている場面（修正後など）＝そこから再開
                              const preparing = !!playPrep && !playPrep.ready, ready = !!playPrep?.ready;
                              const canResume = cur && !isPlaying && !playPrep;
                              const on = isPlaying || preparing || ready || canResume;
                              const label = isPlaying ? "一時停止" : preparing ? "準備中…" : ready ? "再生する" : canResume ? "ここから再開" : "一時停止";
                              const onClick = isPlaying || preparing ? handlePause : ready ? startPreparedPlay : canResume ? handlePlay : undefined;
                              const title = isPlaying ? "プレビューを一時停止" : preparing ? "プレビュー再生の準備を取りやめる" : ready ? "準備ができたプレビューを再生する" : canResume ? "止めた位置からプレビューを再開する（音声を用意してから「再生する」で始まります）" : "プレビューを一時停止";
                              return <button onClick={onClick} disabled={!on} title={title} className="text-[10px] flex items-center gap-0.5 whitespace-nowrap" style={{ color: ready ? C.bg : on ? C.teal : C.textDim, background: ready ? C.teal : "none", borderRadius: 4, padding: ready ? "0 4px" : 0, border: "none", cursor: on ? "pointer" : "default", opacity: on ? 1 : 0.4 }}>{isPlaying || preparing ? <Pause size={10} /> : <Play size={10} />}{label}</button>;
                            })()}
                            <button onClick={() => { setNarrAiOpenId((v) => (v === sc.id ? null : sc.id)); setNarrAiText(""); setNarrAiError(""); }} className="text-[10px] flex items-center gap-0.5" style={{ color: narrAiOpenId === sc.id ? C.teal : C.textDim, background: "none", border: "none", cursor: "pointer" }} title="スライドはそのまま、ナレーションだけをAIで変える"><RefreshCw size={10} />ナレーション変更</button>
                            <button onClick={() => { setAiOpenId((v) => (v === sc.id ? null : sc.id)); setAiText(""); setAiError(""); }} className="text-[10px] flex items-center gap-0.5" style={{ color: aiOpenId === sc.id ? C.teal : C.textDim, background: "none", border: "none", cursor: "pointer" }} title="AIに作り直しを指示（スライドごと作り直します）"><MessageSquare size={10} />AI</button>
                            <button onClick={() => removeScene(sc.id)} title="この場面を削除" style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer" }}><X size={12} /></button>
                          </div>
                          {/* [Stage G-4] スライド（図解・画像）のサムネイル。画像が無ければ図解をそのままcanvasに描く */}
                          <div className="flex gap-2 mb-1.5">
                            <div className="shrink-0 rounded overflow-hidden" style={{ width: format === "short" ? 92 : 150, height: format === "short" ? 158 : 94, background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                              {sc.imageId && imageEls[sc.imageId] && !BACKDROP_KINDS.includes(sc.visual.kind) ? (
                                <FitThumb img={imageEls[sc.imageId]} fit={sc.imageFit} portrait={format === "short"} full={wideLayout} />
                              ) : (
                                <SceneThumbCanvas sc={sc} portrait={format === "short"} full={wideLayout} light={fullLayout} image={sc.imageId ? imageEls[sc.imageId] ?? null : null} bg={sc.bgImageId ? imageEls[sc.bgImageId] ?? null : null} />
                              )}
                            </div>
                            <div className="flex-1 min-w-0 flex flex-col gap-1">
                              <div className="text-[10px] leading-snug" style={{ color: C.textDim }}>使えるのは、自分で撮影・作成した画像、利用条件を確認したフリー素材、画像生成AIで自作したもの（実在の人物・ロゴ・既存作品を含まない）です。</div>
                              {/* [画像] 「画像・スライドの差し替え」「背景の挿入」を選ぶと行が開き、今の画像の調整・加工と、追加元（ファイル・ライブラリ・フリー素材・画像検索・AI生成）を選べる */}
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {[["image", "画像・スライドの差し替え", sc.imageId], ["bg", "背景の挿入", sc.bgImageId]].map(([slot, label, has]) => (
                                  <button key={slot} onClick={() => toggleAddSlot(sc.id, slot)} className="text-[10px] px-2 py-0.5 rounded flex items-center gap-0.5" style={openSlotOf(sc) === slot ? btn("primary") : btn()}>
                                    {label}{has ? <span style={{ fontWeight: 400, opacity: 0.85 }}>（設定済み）</span> : null}<ChevronRight size={10} style={{ transform: openSlotOf(sc) === slot ? "rotate(90deg)" : "none" }} />
                                  </button>
                                ))}
                              </div>
                              {(sc.imageId || sc.bgImageId) && (
                                <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                                  <span style={{ color: C.textDim }}>現在の画像・背景を加工：</span>
                                  {[["image", "画像", sc.imageId], ["bg", "背景", sc.bgImageId]].filter(([, , has]) => has && images.find((im) => im.id === has)).map(([slot, label]) => (
                                    <span key={slot} className="flex items-center gap-1">
                                      {[["poly", "ポリゴン", Sparkles, `${label}を、細かさ2000点・輪郭50%のポリゴン風にします（再生は止めません。細かく直すときは「${label === "画像" ? "画像・スライドの差し替え" : "背景の挿入"}」→「ポリゴン風に加工」）`], ["blur", "ぼかし", Droplets, `${label}の全体を強さ10でぼかします（再生は止めません。範囲・強さを直すときは「${label === "画像" ? "画像・スライドの差し替え" : "背景の挿入"}」→「ボカシ加工」）`]].map(([tool, tl, Icon, tip]) => {
                                        const busy = quickBusy === `${sc.id}:${slot}:${tool}`;
                                        return <button key={tool} onClick={() => quickProcess(sc, slot, tool)} disabled={!!quickBusy} title={tip} className="px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), opacity: quickBusy && !busy ? 0.5 : 1 }}><Icon size={10} />{busy ? `${label}を加工中…` : `${label}：${tl}`}</button>;
                                      })}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {openSlotOf(sc) === "image" && (
                                <div className="flex flex-col gap-1 p-1.5 rounded" style={{ background: C.panel, border: `1px solid ${C.borderSoft}` }}>
                                  {sc.imageId && (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[10px]" style={{ color: C.textDim }}>{BACKDROP_KINDS.includes(sc.visual.kind) ? "今の表紙の背景：" : "今の画像："}</span>
                                      <button onClick={() => detachImage(sc)} className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={btn()}><X size={10} />画像を外す（図解表示に戻す）</button>
                                      <button onClick={() => setFitOpenId(sc.id)} disabled={!imageEls[sc.imageId]} title="スライドの枠に合わせて、画像の大きさ・位置を調整します（全体を表示／画面いっぱい）" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), color: sc.imageFit ? C.teal : undefined }}><Maximize2 size={10} />サイズ・位置を調整{sc.imageFit ? "（調整済み）" : ""}</button>
                                      <button onClick={() => { setPolyTool("poly"); setPolyOpenId(sc.id); }} disabled={!images.find((im) => im.id === sc.imageId)} title="実在の人物などを、三角形の面で塗り分けたポリゴン風の絵にします" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={btn()}><Sparkles size={10} />ポリゴン風に加工</button>
                                      <button onClick={() => { setPolyTool("blur"); setPolyOpenId(sc.id); }} disabled={!images.find((im) => im.id === sc.imageId)} title="画像全体、または顔・看板などの範囲だけをぼかします" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={btn()}><Droplets size={10} />ボカシ加工</button>
                                    </div>
                                  )}
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[10px]" style={{ color: C.textDim }}>{sc.imageId ? "入れ替える画像：" : "スライドを画像に差し替え："}</span>
                                    <label className="text-[10px] px-1.5 py-0.5 rounded cursor-pointer" style={btn()}>ファイル
                                      <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) attachImage(sc.id, f, undefined, { slot: "image" }); }} />
                                    </label>
                                    <button onClick={() => { setPickSlot("image"); setFreeOpenId(null); setWebOpenId(null); setRightsPendingId((v) => (v === sc.id && pickSlot === "image" ? null : sc.id)); setImgGenError(""); refreshImages(); }} className="text-[10px] px-1.5 py-0.5 rounded" style={{ ...btn(), color: rightsPendingId === sc.id && pickSlot === "image" ? C.teal : C.textMuted }}>ライブラリ</button>
                                    <button onClick={() => { setPickSlot("image"); setWebOpenId(null); setRightsPendingId(null); if (!(freeOpenId === sc.id && pickSlot !== "image")) openFreeSearch(sc); }} title="著作権フリー（パブリックドメイン・CC0・CCライセンス・無料素材）の画像を検索して添付" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), color: freeOpenId === sc.id && pickSlot === "image" ? C.teal : C.textMuted }}><Search size={10} />フリー素材</button>
                                    <button onClick={() => openWebSearch(sc, "image")} title="通常の画像検索（Google・Bing。著作権フリーに限らない）を開き、画面の撮影・貼り付けで取り込んで、ポリゴン風・ボカシに加工します" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), color: webOpenId === sc.id && pickSlot === "image" ? C.teal : hasNames(sc) ? C.amber : C.textMuted, borderColor: hasNames(sc) ? `${C.amber}88` : undefined }}><Globe size={10} />{hasNames(sc) ? "画像検索（人物・建物・地名）" : "画像検索"}</button>
                                    <button onClick={() => genSceneImage(sc, "image")} disabled={imgGenBusyId === sc.id} title={sc.visual.imagePrompt ? "①台本の生成時にAIが用意した画像の説明（プロンプト）で、画像を生成します（1回ごとに課金）" : "①スライドの見出しから画像を生成します（1回ごとに課金）"} className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), opacity: imgGenBusyId === sc.id ? 0.5 : 1 }}><Sparkles size={10} />{imgGenBusyId === sc.id ? "生成中…" : "AI生成（プロンプト）"}</button>
                                    <label title="②参考にする画像を選ぶと、人物・建物・しぐさ・姿勢は似せたまま、構図・配置を組み替えたオリジナルの画像をAIが生成し、続けてポリゴン風・ボカシに加工できます（参考画像そのものは使いません。1回ごとに課金）" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), cursor: imgGenBusyId === sc.id ? "default" : "pointer", opacity: imgGenBusyId === sc.id ? 0.5 : 1 }}><Sparkles size={10} />AI生成（参考画像）
                                      <input type="file" accept="image/*" disabled={imgGenBusyId === sc.id} style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) genSceneImageFromRef(sc, "image", f); }} />
                                    </label>
                                  </div>
                                </div>
                              )}
                              {openSlotOf(sc) === "bg" && (
                                <div className="flex flex-col gap-1 p-1.5 rounded" style={{ background: C.panel, border: `1px solid ${C.borderSoft}` }}>
                                  {sc.bgImageId && (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[10px]" style={{ color: C.textDim }}>今の背景：</span>
                                      {imageEls[sc.bgImageId] && <span className="inline-block rounded overflow-hidden" style={{ width: 40, height: 24, border: `1px solid ${C.borderSoft}` }}><img src={imageEls[sc.bgImageId].src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /></span>}
                                      <button onClick={() => setBgFitOpenId(sc.id)} disabled={!imageEls[sc.bgImageId]} className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), color: C.teal }} title="実際のスライドを重ねたプレビューで、背景の濃さ（透かし具合）・サイズ・位置を調整します"><Maximize2 size={10} />濃さ・位置を調整（{Math.round((sc.bgOpacity ?? defaultBgOpacity(fullLayout)) * 100)}%）</button>
                                      <button onClick={() => { setPolyTool("poly"); setBgPolyOpenId(sc.id); }} disabled={!images.find((im) => im.id === sc.bgImageId)} title="背景の画像を、三角形の面で塗り分けたポリゴン風の絵にします（濃さ・位置はそのまま）" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={btn()}><Sparkles size={10} />ポリゴン風に加工</button>
                                      <button onClick={() => quickBlurBg(sc)} disabled={!images.find((im) => im.id === sc.bgImageId) || !!quickBusy} title={isBlurredImage(images.find((im) => im.id === sc.bgImageId)) ? "ぼかした背景の範囲・強さを、拡大画面で直します（濃さ・位置はそのまま）" : "背景の全体を強さ10でぼかします（再生は止めません）。もう一度押すと、拡大画面で範囲・強さを直せます"} className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), opacity: quickBlurBusyId === sc.id ? 0.5 : 1 }}><Droplets size={10} />{quickBlurBusyId === sc.id ? "ぼかし中…" : isBlurredImage(images.find((im) => im.id === sc.bgImageId)) ? "ボカシを直す" : "ボカシ加工"}</button>
                                      <button onClick={() => { patchScene(sc.id, { bgImageId: null, bgFit: undefined, bgOpacity: undefined }); const idx = scenes.findIndex((s) => s.id === sc.id); if (idx >= 0) previewSceneAt(idx); }} className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={btn()}><X size={10} />背景を外す</button>
                                    </div>
                                  )}
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[10px]" style={{ color: C.textDim }}>{sc.bgImageId ? "入れ替える画像：" : "背景に入れる画像（スライドはそのまま）："}</span>
                                    <label className="text-[10px] px-1.5 py-0.5 rounded cursor-pointer" style={btn()}>ファイル
                                      <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) attachImage(sc.id, f, undefined, { slot: "bg" }); }} />
                                    </label>
                                    <button onClick={() => { setPickSlot("bg"); setFreeOpenId(null); setWebOpenId(null); setRightsPendingId((v) => (v === sc.id && pickSlot === "bg" ? null : sc.id)); setImgGenError(""); refreshImages(); }} className="text-[10px] px-1.5 py-0.5 rounded" style={{ ...btn(), color: rightsPendingId === sc.id && pickSlot === "bg" ? C.teal : C.textMuted }}>ライブラリ</button>
                                    <button onClick={() => { setPickSlot("bg"); setWebOpenId(null); setRightsPendingId(null); if (!(freeOpenId === sc.id && pickSlot !== "bg")) openFreeSearch(sc); }} title="著作権フリー（パブリックドメイン・CC0・CCライセンス・無料素材）の画像を検索して添付" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), color: freeOpenId === sc.id && pickSlot === "bg" ? C.teal : C.textMuted }}><Search size={10} />フリー素材</button>
                                    <button onClick={() => openWebSearch(sc, "bg")} title="通常の画像検索（Google・Bing。著作権フリーに限らない）を開き、画面の撮影・貼り付けで取り込んで、ポリゴン風・ボカシに加工します" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), color: webOpenId === sc.id && pickSlot === "bg" ? C.teal : hasNames(sc) ? C.amber : C.textMuted, borderColor: hasNames(sc) ? `${C.amber}88` : undefined }}><Globe size={10} />{hasNames(sc) ? "画像検索（人物・建物・地名）" : "画像検索"}</button>
                                    <button onClick={() => genSceneImage(sc, "bg")} disabled={imgGenBusyId === sc.id} title={sc.visual.imagePrompt ? "①台本の生成時にAIが用意した画像の説明（プロンプト）で、画像を生成します（1回ごとに課金）" : "①スライドの見出しから画像を生成します（1回ごとに課金）"} className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), opacity: imgGenBusyId === sc.id ? 0.5 : 1 }}><Sparkles size={10} />{imgGenBusyId === sc.id ? "生成中…" : "AI生成（プロンプト）"}</button>
                                    <label title="②参考にする画像を選ぶと、人物・建物・しぐさ・姿勢は似せたまま、構図・配置を組み替えたオリジナルの画像をAIが生成し、続けてポリゴン風・ボカシに加工できます（参考画像そのものは使いません。1回ごとに課金）" className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ ...btn(), cursor: imgGenBusyId === sc.id ? "default" : "pointer", opacity: imgGenBusyId === sc.id ? 0.5 : 1 }}><Sparkles size={10} />AI生成（参考画像）
                                      <input type="file" accept="image/*" disabled={imgGenBusyId === sc.id} style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) genSceneImageFromRef(sc, "bg", f); }} />
                                    </label>
                                  </div>
                                </div>
                              )}
                              {/* 調整・加工の画面（行を閉じていても、警告・画像検索などから開けるよう、ここで描く） */}
                                    {fitOpenId === sc.id && imageEls[sc.imageId] && (
                                      <ImageFitModal img={imageEls[sc.imageId]} fit={sc.imageFit} heading={sc.visual?.heading || ""} portrait={format === "short"} full={wideLayout}
                                        onApply={(fit) => { patchScene(sc.id, { imageFit: fit }); setFitOpenId(null); const idx = scenes.findIndex((s) => s.id === sc.id); if (idx >= 0) previewSceneAt(idx); }}
                                        onClose={() => setFitOpenId(null)}
                                        onPolygon={(fit, _op, tool) => { patchScene(sc.id, { imageFit: fit }); setFitOpenId(null); polyThenFitRef.current = sc.id; setPolyTool(tool === "blur" ? "blur" : "poly"); setPolyOpenId(sc.id); }} />
                                    )}
                                    {polyOpenId === sc.id && images.find((im) => im.id === sc.imageId) && (
                                      <LowPolyModal key={`${sc.imageId}-${polyTool}`} initialTool={polyTool} image={images.find((im) => im.id === sc.imageId).blob} credit={imageCreditOf(sc.imageId)} aspect={format === "short" ? "9:16" : "16:9"}
                                        onApply={(blob, mode) => applyPolygon(sc, blob, mode)} onClose={() => { setPolyOpenId(null); if (polyThenFitRef.current === sc.id) { polyThenFitRef.current = null; setFitOpenId(sc.id); } }} />
                                    )}
                                      {bgPolyOpenId === sc.id && images.find((im) => im.id === sc.bgImageId) && (
                                        <LowPolyModal key={`${sc.bgImageId}-${polyTool}`} initialTool={polyTool} image={images.find((im) => im.id === sc.bgImageId).blob} credit={imageCreditOf(sc.bgImageId)} aspect={format === "short" ? "9:16" : "16:9"}
                                          onApply={(blob, mode) => applyBgPolygon(sc, blob, mode)} onClose={() => { setBgPolyOpenId(null); if (bgPolyThenFitRef.current === sc.id) { bgPolyThenFitRef.current = null; setBgFitOpenId(sc.id); } }} />
                                      )}
                              {bgFitOpenId === sc.id && imageEls[sc.bgImageId] && (
                                    <ImageFitModal background img={imageEls[sc.bgImageId]} fit={sc.bgFit} opacity={sc.bgOpacity} scene={sc} sceneImage={sc.imageId ? imageEls[sc.imageId] ?? null : null} light={fullLayout} portrait={format === "short"} full={wideLayout}
                                      onApply={(fit, op) => { patchScene(sc.id, { bgFit: fit, bgOpacity: op }); setBgFitOpenId(null); const idx = scenes.findIndex((s) => s.id === sc.id); if (idx >= 0) previewSceneAt(idx); }}
                                      onClose={() => setBgFitOpenId(null)}
                                      onPolygon={images.find((im) => im.id === sc.bgImageId) ? (fit, op, tool) => { patchScene(sc.id, { bgFit: fit, bgOpacity: op }); setBgFitOpenId(null); bgPolyThenFitRef.current = sc.id; setPolyTool(tool === "blur" ? "blur" : "poly"); setBgPolyOpenId(sc.id); } : undefined} />
                                  )}
                              {rightsPendingId === sc.id && (
                                <SceneImagePicker title={sc.visual?.heading || sc.caption || ""} images={images} imageEls={imageEls}
                                  usedIds={new Set((project ? [...project.longScenes, ...project.shortScenes] : []).flatMap((x) => [x.imageId, x.bgImageId]).filter(Boolean))}
                                  onPick={(id) => { attachExistingImage(sc.id, id, pickSlot); setRightsPendingId(null); }}
                                  onUpload={(f) => attachImage(sc.id, f, undefined, { slot: pickSlot })} onClose={() => setRightsPendingId(null)} />
                              )}
                              {[["image", sc.imageId], ["bg", sc.bgImageId]].filter(([, id]) => isUnprocessedWeb(id)).map(([slot]) => (
                                <div key={`w-${slot}`} className="text-[10px] leading-snug flex items-start gap-1 p-1 rounded" style={{ color: C.amber, background: `${C.amber}14`, border: `1px solid ${C.amber}55` }}>
                                  <AlertTriangle size={11} className="shrink-0 mt-px" />
                                  <span>{slot === "bg" ? "背景の" : ""}ネット上の画像（スクショ）を加工しないまま使っています。著作権・肖像権の侵害になるおそれがあるため、ポリゴン風またはボカシで加工してください。
                                    <button onClick={() => { setPolyTool("poly"); (slot === "bg" ? setBgPolyOpenId : setPolyOpenId)(sc.id); }} className="underline ml-1" style={{ color: C.amber, background: "none", border: "none", cursor: "pointer", padding: 0 }}>ポリゴン風に加工</button>
                                    <button onClick={() => { setPolyTool("blur"); (slot === "bg" ? setBgPolyOpenId : setPolyOpenId)(sc.id); }} className="underline ml-1" style={{ color: C.amber, background: "none", border: "none", cursor: "pointer", padding: 0 }}>ボカシ加工</button>
                                  </span>
                                </div>
                              ))}
                              {webOpenId === sc.id && (
                                <WebImageSearchPanel key={`${sc.id}-${pickSlot}`} texts={sceneTexts(sc, true)} defaultQuery={freeDefaultQuery(sc)}
                                  extractNames={(t) => extractImageSearchNames(t)}
                                  onImage={(file, credit) => attachWebImage(sc, file, credit)} onClose={() => setWebOpenId(null)} />
                              )}
                              {sc.imageId && imageCreditOf(sc.imageId) && (
                                <div className="text-[10px] leading-snug truncate" style={{ color: C.textDim }} title={[imageCreditOf(sc.imageId).caption, imageCreditOf(sc.imageId).credit, imageCreditOf(sc.imageId).pageUrl].filter(Boolean).join("\n")}>
                                  出典：{imageCreditOf(sc.imageId).source}{imageCreditOf(sc.imageId).credit ? `｜${imageCreditOf(sc.imageId).credit}` : ""}（概要欄に自動で記載）
                                </div>
                              )}
                              {freeOpenId === sc.id && (
                                <FreeImagePicker title={sc.visual?.heading || sc.caption || ""} query={freeQuery} setQuery={setFreeQuery} busy={freeBusy} items={freeResults} terms={freeTerms} error={freeError} pickId={freePickId}
                                  onSearch={() => runFreeSearch(sc)} onPick={(c) => pickFreeImage(sc, c)} onClose={() => { if (!freePickId) setFreeOpenId(null); }} />
                              )}
                              {imgGenError && imgGenBusyId === null && <div className="text-[10px]" style={{ color: "#ff6b6b" }}>{imgGenError}</div>}
                            </div>
                          </div>
                          <div className="rounded" style={{ background: C.panel }}>
                            <NarrMixedBox value={sc.narration} base={sc.narration}
                              onChange={(t) => { if (isPlayingRef.current) handlePause(); if (!editBaseRef.current[sc.id]) editBaseRef.current[sc.id] = { narration: sc.narration, reading: sc.reading }; patchScene(sc.id, { narration: t, readingStale: true, ...(sc.genNarration ? {} : { genNarration: sc.narration }) }); }}
                              onBlur={() => handleNarrBlur(sc.id)}
                              colors={{ text: C.text, border: C.borderSoft }}
                              onFocus={() => { if (isPlayingRef.current) handlePause(); }}
                              readUpTo={cur && isPlaying ? Math.round(readFrac * sc.narration.length) : null} />
                          </div>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <button onClick={() => toggleReading(sc.id)} className="text-[10px] flex items-center gap-0.5" style={{ color: isKanaReading(sc.reading) && !sc.readingStale ? C.textDim : C.amber, background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                              読み上げ文{readingBusyIds.has(sc.id) ? "（直した部分を更新中…）" : sc.readingStale ? "（ナレーションと要確認）" : ""}<ChevronRight size={10} style={{ transform: !readingClosedIds.has(sc.id) ? "rotate(90deg)" : "none" }} />
                            </button>
                            {learnedOf(sc) && (
                              <span className="text-[10px] flex items-center gap-1" style={{ color: C.teal }} title="この場面のナレーションの直しを記憶しています。次回以降の台本でも同じ直し方を当てはめます。">
                                <Check size={10} /> 直しを記憶済み（次回以降も反映）
                                <button onClick={() => forgetEdit(sc)} className="underline" style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer", padding: 0 }}>忘れる</button>
                              </span>
                            )}
                            <button onClick={() => setEditVisualId((v) => (v === sc.id ? null : sc.id))} className="text-[10px] flex items-center gap-0.5" style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                              図解の内容<ChevronRight size={10} style={{ transform: editVisualId === sc.id ? "rotate(90deg)" : "none" }} />
                            </button>
                            <span className="text-[10px] ml-auto" style={{ color: C.textDim }}>テロップ</span>
                            <input value={sc.caption} onChange={(e) => patchScene(sc.id, { caption: e.target.value })} className="text-[10px] px-1 py-0.5 rounded w-40" style={inputStyle} />
                          </div>
                          {!readingClosedIds.has(sc.id) && (
                            <div className="mt-1">
                              {/* 読み上げ文は全文を表示する（スクロールバーを出さず、文の長さに合わせて高さを自動で伸ばす） */}
                              <div className="rounded" style={{ background: C.panel }}>
                              <NarrMixedBox value={sc.reading} base={sc.reading}
                                onChange={(t) => { if (isPlayingRef.current) handlePause(); if (!(sc.id in readingBaseRef.current)) readingBaseRef.current[sc.id] = sc.reading; patchScene(sc.id, { reading: t, readingStale: false }); }}
                                onBlur={() => handleReadingBlur(sc.id)}
                                onFocus={() => { if (isPlayingRef.current) handlePause(); if (!(sc.id in readingBaseRef.current)) readingBaseRef.current[sc.id] = sc.reading; }}
                                colors={{ text: C.text, border: C.borderSoft }}
                                readUpTo={cur && isPlaying ? Math.round(readFrac * sc.reading.length) : null} />
                              </div>
                              <div className="text-[10px] flex items-center gap-2" style={{ color: C.textDim }}>
                                音声はこの文（ひらがな）で読み上げます。ナレーションを直したら、ここも合わせて直すか「AI」で「読み上げ文を今のナレーションに合わせて」と指示してください。
                                <button onClick={() => patchScene(sc.id, { reading: sanitizeReading(sc.reading, sc.narration).reading })} className="shrink-0" style={{ color: C.teal, background: "none", border: "none", cursor: "pointer" }}>整える</button>
                                <button onClick={() => setReadingDictOpenId((v) => (v === sc.id ? null : sc.id))} className="shrink-0" style={{ color: C.teal, background: "none", border: "none", cursor: "pointer" }} title="読み違えやすい語の正しい読み。読み上げ文を手で直すと自動で覚えます">読み方辞書（{readingDict.length + BUILTIN_READINGS.length}語）</button>
                              </div>
                              {readingLearn?.sceneId === sc.id && (
                                <div className="text-[10px] flex items-center gap-2 mt-0.5" style={{ color: C.teal }}>
                                  {readingLearn.busy ? "読み方の直しを確認中…" : (
                                    <>
                                      <Check size={10} /> 読み方を覚えました：{readingLearn.entries.map((e) => `${e.word || e.wrong.join("・")}＝${e.reading}${e.wrong.length ? `（「${e.wrong.join("・")}」と読まない）` : ""}${e.ctx?.length ? `［前後ごと：${e.ctx.map((c) => `${c.from}→${c.to}`).join("・")}］` : ""}`).join("、")}。次回以降の台本・読み上げにも反映します。
                                      <button onClick={undoReadingLearn} className="underline" style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer", padding: 0 }}>取り消す</button>
                                      <button onClick={() => setReadingLearn(null)} style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer", padding: 0 }}><X size={10} /></button>
                                    </>
                                  )}
                                </div>
                              )}
                              {readingDictOpenId === sc.id && (
                                <div className="mt-1 p-1.5 rounded flex flex-col gap-1 text-[10px]" style={{ background: C.panel, border: `1px solid ${C.borderSoft}`, color: C.text }}>
                                  <div style={{ color: C.textDim }}>台本の生成時にAIへ指示し、生成後の読み上げ文と、読み上げの直前にも直します（夜間の自動生成でも使います）。新しく登録した語ほど上に出ます。</div>
                                  <div className="flex items-center gap-1">
                                    <input value={dictWord} onChange={(e) => setDictWord(e.target.value)} placeholder="語（例：続報）" className="w-28 px-1 py-0.5 rounded" style={inputStyle} />
                                    <input value={dictKana} onChange={(e) => setDictKana(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addDictEntry(); }} placeholder="読み（ひらがな）" className="w-32 px-1 py-0.5 rounded" style={inputStyle} />
                                    <button onClick={addDictEntry} className="px-1.5 py-0.5 rounded" style={btn("primary")}>追加</button>
                                    {dictMsg && <span className="text-[10px]" style={{ color: /登録しました/.test(dictMsg) ? C.teal : C.rust }}>{dictMsg}</span>}
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {readingDictNewestFirst.map((e) => (
                                      <span key={`u-${e.word}-${e.wrong.join("|")}`} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded" style={{ background: C.panel2 }}>
                                        {e.word || e.wrong.join("・")}＝{e.reading}
                                        {e.ctx?.length > 0 && <span className="text-[9px]" style={{ color: C.textDim }} title={e.ctx.map((c) => `${c.from} → ${c.to}`).join("\n")}>（前後ごと{e.ctx.length}件）</span>}
                                        <button onClick={() => deleteDictEntry(e)} title="この読み方を忘れる" style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer", padding: 0 }}><X size={9} /></button>
                                      </span>
                                    ))}
                                    {BUILTIN_READINGS.filter((b) => !readingDict.some((e) => e.word === b.word)).map((e) => (
                                      <span key={`b-${e.word}`} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded" style={{ background: C.panel2, color: C.textDim }} title="組み込みの読み方">{e.word}＝{e.reading}</span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                          {editVisualId === sc.id && (
                            <div className="mt-1 p-1.5 rounded flex flex-col gap-1" style={{ background: C.panel, border: `1px solid ${C.borderSoft}` }}>
                              <div className="flex gap-1">
                                <input value={sc.visual.heading} onChange={(e) => patchVisual(sc.id, { heading: e.target.value })} placeholder="見出し" className="flex-1 text-[10px] px-1 py-0.5 rounded" style={inputStyle} />
                                <input value={sc.visual.unit} onChange={(e) => patchVisual(sc.id, { unit: e.target.value })} placeholder="単位" className="w-14 text-[10px] px-1 py-0.5 rounded" style={inputStyle} />
                              </div>
                              <input value={sc.visual.subheading} onChange={(e) => patchVisual(sc.id, { subheading: e.target.value })} placeholder="副題・補足" className="text-[10px] px-1 py-0.5 rounded" style={inputStyle} />
                              <input value={sc.visual.emphasis} onChange={(e) => patchVisual(sc.id, { emphasis: e.target.value })} placeholder="強調のひとこと" className="text-[10px] px-1 py-0.5 rounded" style={inputStyle} />
                              {sc.visual.kind === "yearCompare" ? (
                                // [Stage E-9] 年比較グラフ：itemsは系列ごとの実データ点列（seriesKey付き）なので、
                                // 他の図解と同じ「見出し｜数値｜説明｜アイコン」のテキスト編集には適さない
                                // （編集すると系列情報が失われる）。代わりに系列をチェックボックスで選ぶ専用UIにする。
                                <div className="p-1.5 rounded flex flex-col gap-1" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                                  <div className="text-[10px]" style={{ color: C.textDim }}>重ねて表示する系列を選択（2〜8個。今年などの強調系列も含めると見やすくなります）</div>
                                  {stockOverlayCatalog.yearCompare ? (
                                    <div className="flex flex-wrap gap-2">
                                      {Object.entries(stockOverlayCatalog.yearCompare.series).map(([key, s]) => {
                                        const selectedKeys = [...new Set(sc.visual.items.map((it) => it.seriesKey).filter(Boolean))];
                                        const checked = selectedKeys.includes(key);
                                        return (
                                          <label key={key} className="text-[10px] flex items-center gap-1" style={{ color: checked ? C.teal : C.textMuted, cursor: "pointer" }}>
                                            <input type="checkbox" checked={checked} onChange={(e) => {
                                              const next = e.target.checked ? [...selectedKeys, key] : selectedKeys.filter((k) => k !== key);
                                              const items = resolveYearCompareItems(next, stockOverlayCatalog.yearCompare);
                                              patchScene(sc.id, { visual: normalizeVisual({ ...sc.visual, items }) });
                                              previewSceneAt(i); // [Stage E-11] 系列を変更したら、まず変更後のスライドを表示する
                                            }} />
                                            {s.label}
                                          </label>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <div className="text-[10px]" style={{ color: C.textDim }}>年比較データがまだ読み込まれていません。ダッシュボードを一度開いてから、しばらくしてお試しください。</div>
                                  )}
                                </div>
                              ) : (
                                <>
                                  <textarea defaultValue={itemsToText(sc.visual.items)} key={sc.id + JSON.stringify(sc.visual.items)} onBlur={(e) => { patchScene(sc.id, { visual: normalizeVisual({ ...sc.visual, items: textToItems(e.target.value) }) }); previewSceneAt(i); }} rows={Math.max(2, sc.visual.items.length)} className="text-[10px] px-1 py-0.5 rounded mono" style={{ ...inputStyle, resize: "vertical" }} />
                                  <div className="text-[10px]" style={{ color: C.textDim }}>1行1項目：見出し｜数値｜説明｜アイコン（枠の外をクリックで反映）。アイコン：{ICON_NAMES.join(", ")}</div>
                                </>
                              )}
                              <input value={sc.visual.source} onChange={(e) => patchVisual(sc.id, { source: e.target.value })} placeholder="出典（数値を使う場合は必須）" className="text-[10px] px-1 py-0.5 rounded" style={inputStyle} />
                              {sc.visual.imagePrompt && (
                                <div className="text-[10px] flex items-start gap-1" style={{ color: C.textDim }}>
                                  <span className="flex-1">画像生成用のプロンプト案：{sc.visual.imagePrompt}</span>
                                  <button onClick={() => copyText(sc.visual.imagePrompt)} title="コピー" style={{ color: C.teal, background: "none", border: "none", cursor: "pointer" }}><Copy size={10} /></button>
                                </div>
                              )}
                            </div>
                          )}
                          {aiOpenId === sc.id && (
                            <div className="mt-1.5 pt-1.5 flex items-center gap-1.5" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
                              <input autoFocus value={aiText} onChange={(e) => setAiText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !aiBusy) runSceneAi(sc.id); }} placeholder="例：もっとやさしく／流れ図にして／数字を入れて短く" className="flex-1 text-[11px] rounded px-2 py-1" style={{ ...inputStyle, background: C.panel }} />
                              <button onClick={() => runSceneAi(sc.id)} disabled={aiBusy || !aiText.trim()} className="text-[10px] px-2 py-1 rounded" style={{ ...btn("primary"), opacity: aiBusy || !aiText.trim() ? 0.5 : 1 }}>{aiBusy ? "生成中…" : "送信"}</button>
                            </div>
                          )}
                          {narrAiOpenId === sc.id && (
                            <div className="mt-1.5 pt-1.5 flex flex-col gap-1" style={{ borderTop: `1px solid ${C.borderSoft}` }}>
                              <div className="flex items-center gap-1.5">
                                <input autoFocus value={narrAiText} onChange={(e) => setNarrAiText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !narrAiBusy) runNarrationAi(sc.id); }} placeholder="空欄のまま送信で、別の言い回しを1つ提案します（例：もっと短く／やさしい言葉で）" className="flex-1 text-[11px] rounded px-2 py-1" style={{ ...inputStyle, background: C.panel }} />
                                <button onClick={() => runNarrationAi(sc.id)} disabled={narrAiBusy} className="text-[10px] px-2 py-1 rounded" style={{ ...btn("primary"), opacity: narrAiBusy ? 0.5 : 1 }}>{narrAiBusy ? "生成中…" : "送信"}</button>
                              </div>
                              <div className="text-[10px]" style={{ color: C.textDim }}>図解（スライド）は変えず、ナレーションだけを書き直します。</div>
                              {narrAiError && <div className="text-[10px]" style={{ color: "#ff6b6b" }}>{narrAiError}</div>}
                            </div>
                          )}
                          {iss.length > 0 && <div className="mt-1 flex flex-col">{iss.map((x, k) => (
                            <span key={k} className="text-[10px] flex items-center gap-2 flex-wrap" style={{ color: x.level === "warn" ? C.amber : C.textDim }}>
                              ・{x.message}
                              {x.message.startsWith("参考資料の文章") && <button onClick={() => paraphraseOne(sc)} disabled={!!paraBusyId} className="text-[10px] px-1.5 py-0.5 rounded" style={{ ...btn("primary"), opacity: paraBusyId ? 0.5 : 1 }}>{paraBusyId === sc.id ? "言い換え中…" : "AIで言い換える"}</button>}
                            </span>
                          ))}</div>}
                        </div>
                      );
                    })}
                  </div>
                </Section>

                {/* 章タイトル（ヘッダー右側に表示。長尺のみ。既定では折りたたみ） */}
                {format === "long" && project.chapters?.length > 0 && (
                  <Section title="章タイトル（ヘッダー右側に表示）" right={
                    <button onClick={() => setChaptersOpen((v) => !v)} className="text-[10px] flex items-center gap-0.5" style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                      {chaptersOpen ? "閉じる" : "開く"}<ChevronRight size={10} style={{ transform: chaptersOpen ? "rotate(90deg)" : "none" }} />
                    </button>
                  }>
                    {chaptersOpen && (
                      <>
                        <div className="text-[10px] mb-1.5" style={{ color: C.textDim }}>画面右上に出る見出しです。今プレビュー中の場面の章に応じて切り替わります。</div>
                        <div className="flex flex-col gap-1">
                          {project.chapters.map((ch, i) => {
                            const example = scenes.find((s) => s.chapter === i && s.visual.kind !== "chapter")?.caption || "";
                            return (
                              <div key={i} className="flex items-center gap-1.5">
                                <span className="text-[10px] shrink-0" style={{ color: C.textDim, width: 44 }}>第{i + 1}章</span>
                                <input
                                  value={ch.title}
                                  onChange={(e) => { const v = e.target.value; setProject((p) => ({ ...p, chapters: p.chapters.map((c, idx) => (idx === i ? { ...c, title: v } : c)) })); }}
                                  className="flex-1 min-w-0 text-[11px] px-1.5 py-0.5 rounded"
                                  style={inputStyle}
                                />
                                {example && <span className="text-[10px] shrink-0" style={{ color: C.textDim, maxWidth: 160, whiteSpace: "normal", wordBreak: "break-word" }} title={example}>{example}</span>}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </Section>
                )}

                {/* アバター */}
                <Section title={`アバター（長尺動画作成と共通・1人につき最大${MAX_CLIPS}本）`} right={<button onClick={addAvatar} className="text-[11px] px-2 py-1 rounded" style={btn()}>＋ アバターを追加</button>}>
                  {AvatarToggle()}
                  {avatars.length === 0 && <p className="text-[10px] mb-1.5" style={{ color: C.textDim }}>未登録のあいだは人物は表示されません。</p>}
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {avatars.map((a) => (
                      <span key={a.id} className="inline-flex items-center gap-1 text-[11px] pl-2 pr-1 py-1 rounded" style={{ color: avatarId === a.id ? C.bg : C.textMuted, background: avatarId === a.id ? C.teal : "transparent", border: `1px solid ${C.borderSoft}`, fontWeight: avatarId === a.id ? 700 : 400 }}>
                        <button onClick={() => setAvatarId(a.id)} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", fontWeight: "inherit" }}>{a.gender === "male" ? "♂" : "♀"} {a.name}（{a.clips.filter(Boolean).length}本）</button>
                        <X size={11} style={{ cursor: "pointer" }} onClick={() => removeAvatarHandler(a.id)} />
                      </span>
                    ))}
                  </div>
                  {curAvatar && (
                    <div className="rounded p-2 flex flex-col gap-1.5" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                      <button onClick={() => setAvatarEditorOpen((v) => !v)} className="flex items-center justify-between w-full text-[11px]" style={{ color: C.textMuted, background: "transparent", border: "none", padding: 0, cursor: "pointer" }}>
                        <span>{curAvatar.name}（動画{curAvatar.clips.filter(Boolean).length}本・{curAvatar.keyOn ? `背景消去あり/感度${curAvatar.tol}` : "背景消去なし"}・大きさ{Math.round(curAvatar.zoom * 100)}%）</span>
                        <span style={{ color: C.teal }}>{avatarEditorOpen ? "▲ 閉じる" : "▼ 編集"}</span>
                      </button>
                      {avatarEditorOpen && (
                        <>
                          <div className="flex items-center flex-wrap gap-1.5 text-[11px]" style={{ color: C.textDim }}>
                            <span>名前</span><input value={curAvatar.name} onChange={(e) => patchAvatar(curAvatar.id, { name: e.target.value })} className="px-1.5 py-0.5 rounded text-xs" style={{ ...inputStyle, width: 120 }} />
                            <span className="ml-1">性別</span>
                            {["male", "female"].map((g) => <button key={g} onClick={() => patchAvatar(curAvatar.id, { gender: g })} className="text-[11px] px-2 py-0.5 rounded" style={{ color: curAvatar.gender === g ? C.bg : C.textMuted, background: curAvatar.gender === g ? C.teal : "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>{g === "male" ? "男性" : "女性"}</button>)}
                          </div>
                          {Array.from({ length: MAX_CLIPS }).map((_, k) => {
                            const clip = curAvatar.clips[k] ?? null;
                            return (
                              <div key={k} className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textDim }}>
                                <span style={{ width: 40 }}>動画{k + 1}</span>
                                <label className="px-2 py-0.5 rounded cursor-pointer" style={{ color: C.teal, border: `1px solid ${C.teal}66` }}>{clip ? "差し替え" : "MP4を選択"}
                                  <input type="file" accept="video/mp4,video/*,.mp4,.m4v,.mov,.webm" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ""; if (f) setAvatarClip(curAvatar.id, k, f); }} />
                                </label>
                                <span className="truncate flex-1">{clip ? clip.name : "未登録"}</span>
                                {clip && <X size={12} style={{ cursor: "pointer" }} onClick={() => setAvatarClip(curAvatar.id, k, null)} />}
                              </div>
                            );
                          })}
                          <label className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textDim }}><input type="checkbox" checked={curAvatar.keyOn} onChange={(e) => patchAvatar(curAvatar.id, { keyOn: e.target.checked })} /> 背景を消す（動画の四隅の色を基準）</label>
                          {curAvatar.keyOn && <label className="flex items-center gap-1.5" style={{ color: C.textDim }}>背景を消す感度 {curAvatar.tol}<input type="range" min={8} max={60} step={1} value={curAvatar.tol} onChange={(e) => patchAvatar(curAvatar.id, { tol: parseInt(e.target.value, 10) })} /></label>}
                          <label className="flex items-center gap-1.5" style={{ color: C.textDim }}>人物の大きさ {Math.round(curAvatar.zoom * 100)}%<input type="range" min={0.5} max={1.4} step={0.05} value={curAvatar.zoom} onChange={(e) => patchAvatar(curAvatar.id, { zoom: parseFloat(e.target.value) })} /></label>
                        </>
                      )}
                    </div>
                  )}
                </Section>

                {/* 声 */}
                <Section title="声（長尺動画作成と共通）">
                  <select value={activePresetId ? `preset:${activePresetId}` : voiceIndex} onChange={(e) => { const v = e.target.value; if (v.startsWith("preset:")) { const p = voicePresets.find((x) => `preset:${x.id}` === v); if (p) applyPreset(p); return; } setActivePresetId(null); setVoiceIndex(v); speak(SAMPLE, v); }} className="text-xs px-2 py-1.5 rounded w-full mb-1" style={inputStyle}>
                    {voicePresets.length > 0 && <optgroup label="登録したオリジナル音声">{voicePresets.map((p) => <option key={p.id} value={`preset:${p.id}`}>★ {p.name}</option>)}</optgroup>}
                    {voiceChoices.length === 0 && <option value="">（音声が見つかりません）</option>}
                    {voiceChoices.map((v) => <option key={v} value={v}>{v.replace(/^aivis:\d+:/, "Aivis：").replace(/^google:ja-JP-/, "Google：").replace(/^(sapi|oc):/, "")}</option>)}
                  </select>
                  {voiceProblem && <div className="text-[10px] mb-1.5 flex items-start gap-1" style={{ color: C.amber }}><AlertTriangle size={11} style={{ flexShrink: 0, marginTop: 1 }} />{voiceProblem}</div>}
                  {voiceNote && !voiceProblem && <div className="text-[10px] mb-1.5" style={{ color: C.rust }}>{voiceNote}</div>}
                  <div className="flex items-start gap-2 mb-2">
                    <p className="text-[10px] flex-1" style={{ color: C.textDim }}>
                      AivisSpeechを起動しておくと声の候補に追加されます（既定 {getAivisUrl()}）。{voices.some(isAivisVoice) ? "" : "候補に出ない場合は、AivisSpeechの起動完了を待って「声の一覧を更新」を押してください。それでも出ない場合は、AivisSpeechの設定でCORSを「all」にしてください。"}
                    </p>
                    <button onClick={refreshVoices} disabled={voicesRefreshing} className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-1 shrink-0" style={{ ...btn(), opacity: voicesRefreshing ? 0.5 : 1 }}><RefreshCw size={10} /> {voicesRefreshing ? "確認中…" : "声の一覧を更新"}</button>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1.5" style={{ color: C.textDim }}>速さ<input type="range" min={0.6} max={2.0} step={0.05} value={rate} onChange={(e) => { const v = Number(e.target.value); setRate(v); updateLocked("rate", v); setActivePresetId(null); }} onMouseUp={() => speak(SAMPLE)} onTouchEnd={() => speak(SAMPLE)} />{rate.toFixed(2)}x</label>
                      <SliderLockButton locked={!!sliderLocks.rate?.locked} onClick={() => toggleSliderLock("rate", rate)} />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1.5" style={{ color: C.textDim }}>高さ<input type="range" min={0.8} max={1.3} step={0.02} value={pitch} onChange={(e) => { const v = Number(e.target.value); setPitch(v); updateLocked("pitch", v); setActivePresetId(null); }} onMouseUp={() => speak(SAMPLE)} onTouchEnd={() => speak(SAMPLE)} />{pitch.toFixed(2)}x</label>
                      <SliderLockButton locked={!!sliderLocks.pitch?.locked} onClick={() => toggleSliderLock("pitch", pitch)} />
                    </div>
                  </div>
                  <div className="flex items-center gap-1 mt-1.5">
                    <input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="この声に名前を付けて登録" className="flex-1 min-w-0 px-1.5 py-1 rounded text-[11px]" style={inputStyle} />
                    <button onClick={handleSavePreset} className="text-[11px] px-2 py-1 rounded whitespace-nowrap" style={btn()}>★ 登録</button>
                  </div>
                  {voicePresets.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {voicePresets.map((p) => (
                        <span key={p.id} className="text-[10px] px-1.5 py-0.5 rounded inline-flex items-center gap-1" style={{ border: `1px solid ${C.borderSoft}`, color: C.textMuted }}>
                          ★ {p.name}<button onClick={() => removePreset(p.id)} title="削除" style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer" }}>×</button>
                        </span>
                      ))}
                    </div>
                  )}
                  <button onClick={() => { setPresetIoOpen((v) => !v); setPresetIoNote(""); }} className="text-[10px] mt-1.5 flex items-center gap-0.5" style={{ color: C.textDim, background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                    他のサイトで登録した声を取り込む／書き出す<ChevronRight size={10} style={{ transform: presetIoOpen ? "rotate(90deg)" : "none" }} />
                  </button>
                  {presetIoOpen && (
                    <div className="mt-1 p-2 rounded flex flex-col gap-1.5" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                      <div className="text-[10px] leading-relaxed" style={{ color: C.textDim }}>
                        取り込み元のページ（investment-shorts）を開き、F12 →「Console」に次の1行を貼り付けてEnterを押すと、登録した声がコピーされます。それを下の枠に貼り付けてください。
                      </div>
                      <div className="flex items-start gap-1">
                        <code className="mono text-[10px] flex-1 p-1 rounded break-all" style={{ background: C.panel, color: C.text }}>{PRESET_EXPORT_SNIPPET}</code>
                        <button onClick={() => copyText(PRESET_EXPORT_SNIPPET)} title="コピー" style={{ color: C.teal, background: "none", border: "none", cursor: "pointer" }}><Copy size={12} /></button>
                      </div>
                      <textarea value={presetIoText} onChange={(e) => setPresetIoText(e.target.value)} rows={3} placeholder="ここをクリックして Ctrl + V で貼り付け（コピーした声のデータ）" className="px-1.5 py-1 rounded text-[10px] mono" style={{ ...inputStyle, background: C.panel, resize: "vertical" }} />
                      <div className="flex items-center gap-2">
                        <button onClick={importPresets} disabled={!presetIoText.trim()} className="text-[10px] px-2 py-1 rounded" style={{ ...btn("primary"), opacity: presetIoText.trim() ? 1 : 0.5 }}>取り込む</button>
                        <button onClick={() => { copyText(JSON.stringify(voicePresets)); setPresetIoNote("この画面の登録済みの声をコピーしました"); }} className="text-[10px] px-2 py-1 rounded" style={btn()}>この画面の声をコピー（書き出し）</button>
                      </div>
                      {presetIoNote && <div className="text-[10px]" style={{ color: C.teal }}>{presetIoNote}</div>}
                      <div className="text-[10px]" style={{ color: C.textDim }}>取り込んだ声は、同じサイトのDD戦略ダッシュボード（長尺動画作成）でも選べます。localhost と公開サイトは別扱いのため、それぞれで取り込みが必要です。</div>
                    </div>
                  )}
                </Section>

                {/* 背景 */}
                <Section title="背景画像（人物のうしろ・長尺動画作成の長尺用と共通）">
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    <button onClick={() => setActiveBackgroundId("")} className="text-[11px] px-2 py-1 rounded" style={{ color: activeBackgroundId === "" ? C.bg : C.textMuted, background: activeBackgroundId === "" ? C.teal : "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>なし</button>
                    {backgrounds.map((b) => (
                      <span key={b.id} className="inline-flex items-center gap-1 text-[11px] pl-2 pr-1 py-1 rounded" style={{ color: activeBackgroundId === b.id ? C.bg : C.textMuted, background: activeBackgroundId === b.id ? C.teal : "transparent", border: `1px solid ${C.borderSoft}` }}>
                        <button onClick={() => setActiveBackgroundId(b.id)} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer" }}>{b.name}</button>
                        <X size={11} style={{ cursor: "pointer" }} onClick={() => handleBackgroundDelete(b.id)} />
                      </span>
                    ))}
                    <label className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded" style={{ color: C.textMuted, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}><Upload size={11} /> 追加<input type="file" accept="image/*" onChange={handleBackgroundUpload} style={{ display: "none" }} /></label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="flex items-center gap-1.5" style={{ color: C.textDim }}>不透明度<input type="range" min={0} max={100} value={backgroundOpacity} onChange={(e) => { const v = Number(e.target.value); setBackgroundOpacity(v); updateLocked("backgroundOpacity", v); }} />{backgroundOpacity}%</label>
                    <SliderLockButton locked={!!sliderLocks.backgroundOpacity?.locked} onClick={() => toggleSliderLock("backgroundOpacity", backgroundOpacity)} />
                  </div>
                </Section>

                {/* BGM */}
                <Section title="BGM（長尺動画作成の長尺用と共通）">
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    <button onClick={() => setActiveBgmId("")} className="text-[11px] px-2 py-1 rounded" style={{ color: activeBgmId === "" ? C.bg : C.textMuted, background: activeBgmId === "" ? C.teal : "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}>なし</button>
                    {bgms.map((b) => (
                      <span key={b.id} className="inline-flex items-center gap-1 text-[11px] pl-2 pr-1 py-1 rounded" style={{ color: activeBgmId === b.id ? C.bg : C.textMuted, background: activeBgmId === b.id ? C.teal : "transparent", border: `1px solid ${C.borderSoft}` }}>
                        <button onClick={() => setActiveBgmId(b.id)} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer" }}>{b.name}</button>
                        <X size={11} style={{ cursor: "pointer" }} onClick={() => handleBgmDelete(b.id)} />
                      </span>
                    ))}
                    <label className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded" style={{ color: C.textMuted, border: `1px solid ${C.borderSoft}`, cursor: "pointer" }}><Upload size={11} /> 追加<input type="file" accept="audio/*" onChange={handleBgmUpload} style={{ display: "none" }} /></label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="flex items-center gap-1.5" style={{ color: C.textDim }}>音量<input type="range" min={0} max={100} value={bgmVolume} onChange={(e) => { const v = Number(e.target.value); setBgmVolume(v); updateLocked("bgmVolume", v); }} />{bgmVolume}%</label>
                    <SliderLockButton locked={!!sliderLocks.bgmVolume?.locked} onClick={() => toggleSliderLock("bgmVolume", bgmVolume)} />
                  </div>
                </Section>

                {/* Stage F-3：平日朝の自動配信（タスクスケジューラ）用の設定引き継ぎ */}
                <Section title="自動配信用の設定引き継ぎ">
                  <div className="text-[10px] leading-relaxed mb-1.5" style={{ color: C.textDim }}>
                    平日朝の自動実行は、この画面とは別の専用Chromeプロファイルで動きます。声・アバター・BGM・背景などの設定を変えたら、このボタンで引き継いでください（自動実行の曜日・時刻・モードの設定は、すぐ下の「平日朝の自動配信」で行います）。
                  </div>
                  <button onClick={handleExportProfileForAutorun} disabled={profileSnapshotBusy} className="text-[11px] px-2.5 py-1 rounded flex items-center gap-1" style={{ ...btn(), opacity: profileSnapshotBusy ? 0.6 : 1 }}>
                    <Upload size={11} /> {profileSnapshotBusy ? "引き継ぎ中…" : "自動実行用に今の設定を引き継ぐ"}
                  </button>
                  {profileSnapshotNote && <div className="text-[10px] mt-1" style={{ color: profileSnapshotNote.startsWith("⚠") ? C.rust : C.teal }}>{profileSnapshotNote}</div>}
                </Section>

                {/* Stage F-5：平日朝の自動配信（タスクスケジューラ）の設定パネル（最小構成） */}
                <Section title="平日朝の自動配信" right={<button onClick={() => setAutoScheduleOpen((v) => !v)} className="text-[10px] px-1.5 py-0.5 rounded" style={btn()}>{autoScheduleOpen ? "閉じる" : "開く"}</button>}>
                  {autoScheduleOpen ? <AutoScheduleStudio colors={C} btn={btn} /> : <div className="text-[10px]" style={{ color: C.textDim }}>曜日・時刻・「プレビューまで／動画生成まで」を設定してWindowsのタスクスケジューラに登録します。</div>}
                </Section>

                {/* YouTube */}
                <Section title={format === "long" ? "YouTube（本編）の投稿情報" : "YouTube（ショート）の投稿情報"}>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-1">
                      <input value={format === "long" ? project.youtube.title : project.youtube.shortTitle} onChange={(e) => patchYoutube(format === "long" ? { title: e.target.value } : { shortTitle: e.target.value })} className="flex-1 px-1.5 py-1 rounded text-[11px]" style={inputStyle} />
                      {/* 長尺はコピー時に「【ラベル】タイトル」の形にする（ファイル名・概要欄の【タイトル】と同じ形。入力欄自体はラベル無しのまま編集できる） */}
                      <button onClick={() => copyText(format === "long" ? exportNames().title : project.youtube.shortTitle)} title={format === "long" ? "動画名称（【ラベル】タイトル）をコピー" : "タイトルをコピー"} style={{ color: C.teal, background: "none", border: "none", cursor: "pointer" }}><Copy size={12} /></button>
                    </div>
                    {format === "long" && project.kicker?.trim() && <div className="text-[10px]" style={{ color: C.textDim }}>動画名称：【{project.kicker.trim()}】{project.youtube.title}</div>}
                    {format === "long" && (
                      <div className="flex items-center gap-1 text-[11px]" style={{ color: C.textDim }}>サムネの文字
                        <input value={project.youtube.thumbnailText} onChange={(e) => patchYoutube({ thumbnailText: e.target.value })} className="flex-1 px-1.5 py-1 rounded text-[11px]" style={inputStyle} />
                      </div>
                    )}
                    <div className="relative">
                      <textarea readOnly value={description} rows={7} onClick={(e) => e.target.select()} className="w-full px-1.5 py-1 rounded text-[11px]" style={{ ...inputStyle, resize: "vertical" }} />
                      <button onClick={() => copyText(description)} className="absolute right-1 top-1 text-[10px] px-1.5 py-0.5 rounded flex items-center gap-1" style={btn()}><Copy size={10} /> 概要欄をコピー</button>
                    </div>
                    <textarea value={format === "long" ? project.youtube.description : project.youtube.shortDescription} onChange={(e) => patchYoutube(format === "long" ? { description: e.target.value } : { shortDescription: e.target.value })} rows={3} className="w-full px-1.5 py-1 rounded text-[10px]" style={{ ...inputStyle, resize: "vertical" }} title="概要欄の本文（上のプレビューには参考資料・注記・タグが自動で付きます）" />
                    {format === "short" && <div className="text-[10px]" style={{ color: C.textDim }}>投稿後、ショートの「関連動画」に本編を設定すると、画面上の「続きは本編で」から本編へ移動できます。</div>}
                  </div>
                </Section>
              </div>
            </div>
          </>
        )}
        <div className="text-[10px] leading-relaxed" style={{ color: C.textDim }}>
          図解・イラストはこのアプリが描くオリジナルです。参考資料の文章は言い換えて使い、出典は動画末尾と概要欄に記載します。公開前に、数値・日付・固有名詞を元の資料で確認してください。
        </div>
      </div>
      {genBusy && genProgress && <GenProgressPanel step={genProgress.step} done={genProgress.done} total={genProgress.total} elapsedSec={genElapsedSec} onAbort={() => abortRef.current?.abort()} />}
      {refImgLibOpen && (
        <LibraryPickerModal
          images={images}
          imageEls={imageEls}
          selectedIds={libSelectedIds}
          setSelectedIds={setLibSelectedIds}
          onConfirm={() => addScreenshotsFromLibrary(images.filter((im) => libSelectedIds.has(im.id)))}
          onClose={() => { setRefImgLibOpen(false); setLibSelectedIds(new Set()); }}
        />
      )}
    </div>
  );
}
