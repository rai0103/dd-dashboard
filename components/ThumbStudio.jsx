"use client";
// 長尺動画のサムネ（YouTubeのサムネイル）を作る画面の部品。動画の中には出さない。
//  ・ThumbPreview：左のプレビュー（サムネを描く）
//  ・ThumbEditor ：右の構成・調整（文字の行・画面構成のパターン・画像の分け方・画像の選択・AIのおすすめ）
//  ・thumbSourcesOf / makeThumbSourceGetter / renderThumbBlob：画像の候補の一覧・描ける画像の用意・保存用の画像の作成
// 構成の中身と描き方は lib/explainer/thumbDesign.ts。
import { useEffect, useRef, useState } from "react";
import { drawThumbDesign, linesToText, textToLines, LAYOUTS, IMAGE_MODES, BACKGROUNDS, BADGE_COLORS, COLORS, SIZES, THUMB_W, THUMB_H, slotsOfMode, thumbRects } from "@/lib/explainer/thumbDesign";
import { drawVisual, setVisualLight, PALETTE } from "@/lib/explainer/visuals";
import { VISUAL_SIZE } from "@/lib/explainer/renderer";

const NO_CHART = new Set(["title", "chapter", "image", "sources"]);

/** サムネに使える画像の候補（長尺の場面の順）：写真・AI生成の画像（場面の画像・背景）と、図表（図解の場面） */
export function thumbSourcesOf(project, images, imageEls) {
  const out = [];
  const seen = new Set();
  (project?.longScenes || []).forEach((sc, i) => {
    for (const id of [sc.imageId, sc.bgImageId]) {
      if (!id || seen.has(`img:${id}`) || !imageEls[id]) continue;
      seen.add(`img:${id}`);
      const im = images.find((x) => x.id === id);
      const ai = /^ai-/.test(im?.name || "") || /^ai-/.test(id);
      out.push({ key: `img:${id}`, kind: ai ? "ai" : "photo", label: ai ? "AI生成" : id === sc.bgImageId ? "背景の写真" : "写真", desc: `${sc.visual?.heading || sc.title || ""}${im?.caption ? `（${String(im.caption).slice(0, 40)}）` : ""}`, sceneIndex: i });
    }
    if (!NO_CHART.has(sc.visual?.kind) && !sc.imageId) {
      out.push({ key: `scene:${sc.id}`, kind: "chart", label: "図表", desc: `${sc.visual?.kind}：${sc.visual?.heading || sc.title || ""}`, sceneIndex: i });
    }
  });
  return out;
}

/** 画像の指定（img:… / scene:…）から描ける画像を返す関数。図表は場面の図解を完成形で描いた画像（覚えておいて使い回す） */
export function makeThumbSourceGetter(project, imageEls, cache) {
  return (key) => {
    if (!key) return null;
    if (key.startsWith("img:")) { const el = imageEls[key.slice(4)]; return el && el.complete !== false && (el.naturalWidth || el.width) ? el : null; }
    if (key.startsWith("scene:")) {
      const sc = (project?.longScenes || []).find((x) => x.id === key.slice(6));
      if (!sc) return null;
      const sig = `${sc.id}|${JSON.stringify(sc.visual)}|${sc.chapter}`;
      const hit = cache.get(key);
      if (hit && hit.sig === sig) return hit.canvas;
      const vis = VISUAL_SIZE.longFull;
      const k = 2;
      const canvas = document.createElement("canvas");
      canvas.width = vis.W * k; canvas.height = vis.H * k;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#0c1222"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      setVisualLight(false);
      try { drawVisual(ctx, sc, { W: vis.W, H: vis.H, p: 1, t: 1, portrait: false, image: null, bg: null, accent: PALETTE[(sc.chapter || 0) % PALETTE.length], showSource: false, light: false }); } catch (e) { return null; }
      cache.set(key, { sig, canvas });
      return canvas;
    }
    return null;
  };
}

/** 保存用のサムネ画像（1280×720）。PNGが2MB（YouTubeの上限）を超えるときはJPEGにする */
export async function renderThumbBlob(design, getSource, size = { w: THUMB_W, h: THUMB_H }) {
  try { await document.fonts?.load?.(`900 100px "Zen Kaku Gothic New"`); } catch (e) { /* 無くても描く */ }
  const canvas = document.createElement("canvas");
  canvas.width = size.w; canvas.height = size.h;
  const ctx = canvas.getContext("2d");
  drawThumbDesign(ctx, design, { getSource }, size.w, size.h);
  const png = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (png && png.size <= 1.95 * 1024 * 1024) return { blob: png, ext: "png" };
  const jpg = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.9));
  return { blob: jpg || png, ext: jpg ? "jpg" : "png" };
}

/** 左のプレビュー：サムネを描く（構成・画像が変わったら描き直す） */
export function ThumbPreview({ design, getSource, version }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !design) return;
    let alive = true;
    const draw = () => {
      if (!alive) return;
      canvas.width = THUMB_W; canvas.height = THUMB_H;
      const ctx = canvas.getContext("2d");
      if (ctx) drawThumbDesign(ctx, design, { getSource });
    };
    draw();
    // 太い文字のフォントが読み込まれたら描き直す
    document.fonts?.load?.(`900 100px "Zen Kaku Gothic New"`).then(draw).catch(() => {});
    return () => { alive = false; };
  }, [design, getSource, version]);
  return <canvas ref={ref} className="w-full h-full" style={{ display: "block" }} />;
}

/** 画像の候補の小さな見本 */
function SourceThumb({ src }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    c.width = 160; c.height = 90;
    const ctx = c.getContext("2d"); if (!ctx) return;
    ctx.fillStyle = "#0c1222"; ctx.fillRect(0, 0, 160, 90);
    if (!src) return;
    const iw = src.naturalWidth || src.width || 1, ih = src.naturalHeight || src.height || 1;
    const s = Math.max(160 / iw, 90 / ih);
    try { ctx.drawImage(src, (160 - iw * s) / 2, (90 - ih * s) / 2, iw * s, ih * s); } catch (e) { /* ignore */ }
  }, [src]);
  return <canvas ref={ref} style={{ width: "100%", aspectRatio: "16 / 9", display: "block", borderRadius: 3 }} />;
}

/** 画面構成のパターンの小さな図（文字＝線、画像＝塗り） */
function LayoutIcon({ layout, mode, C }) {
  const W = 64, H = 36;
  const R = thumbRects(layout, mode, W, H);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: "block" }}>
      <rect x={0} y={0} width={W} height={H} rx={3} fill="#0b1530" />
      {R.slots.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={i ? "#5b7fb0" : "#7aa2d6"} opacity={layout === "overlay" ? 0.55 : 0.9} />)}
      {[0, 1, 2].map((k) => {
        const lh = R.text.h / 4, y = R.text.y + lh * (k + 0.7);
        const w = R.text.w * (k === 0 ? 0.9 : k === 1 ? 0.7 : 0.5);
        const x = R.align === "left" ? R.text.x : R.text.x + (R.text.w - w) / 2;
        return <rect key={k} x={x} y={y} width={w} height={Math.max(2, lh * 0.5)} rx={1} fill={k === 0 ? "#FFE14D" : "#ffffff"} />;
      })}
    </svg>
  );
}

/** 右の構成・調整 */
export function ThumbEditor({ C, design, onChange, sources, getSource, aiBusy, aiNote, onAi, onSave, saveNote, onBack }) {
  const [text, setText] = useState(() => linesToText(design?.lines || []));
  const [slot, setSlot] = useState(0);
  const lastLinesRef = useRef(design?.lines);
  // AIのおすすめなど、外から文字が変わったら入力欄も合わせる
  useEffect(() => {
    if (design && design.lines !== lastLinesRef.current && JSON.stringify(design.lines) !== JSON.stringify(textToLines(text))) setText(linesToText(design.lines));
    lastLinesRef.current = design?.lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design?.lines]);
  const slots = slotsOfMode(design?.imageMode || "single");
  useEffect(() => { if (slot >= slots) setSlot(0); }, [slots, slot]);
  const btn = (on) => ({ color: on ? C.bg : C.textMuted, background: on ? C.teal : "transparent", border: `1px solid ${C.borderSoft}`, cursor: "pointer", fontWeight: on ? 700 : 400 });
  const field = { background: C.bg, color: C.text, border: `1px solid ${C.borderSoft}`, borderRadius: 4 };
  const patch = (p) => onChange({ ...design, ...p, ai: false });
  const setSource = (key) => {
    const next = [...(design.sources || [])];
    while (next.length < slots) next.push(next[0] || key);
    next[slot] = key;
    patch({ sources: next.slice(0, Math.max(slots, 1)) });
    if (slots > 1) setSlot((s) => (s + 1) % slots);
  };
  const colorWords = COLORS.map((c) => c.label).join("・"), sizeWords = SIZES.map((s) => s.label).join("・");

  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-bold" style={{ color: C.text }}>サムネの構成（長尺）</span>
        <button onClick={onAi} disabled={aiBusy} className="text-[11px] px-2 py-1 rounded" style={{ ...btn(false), color: C.teal, opacity: aiBusy ? 0.6 : 1 }}>{aiBusy ? "AIが考えています…" : design ? "AIでおすすめを作り直す" : "AIでおすすめを作る"}</button>
        <button onClick={onSave} disabled={!design} className="text-[11px] px-2 py-1 rounded" style={{ ...btn(false), color: C.text }}>サムネを保存</button>
        <button onClick={onBack} className="text-[11px] px-2 py-1 rounded ml-auto" style={btn(false)}>動画の画面に戻る</button>
      </div>
      <div className="text-[10px]" style={{ color: C.textDim }}>ここで作るサムネは動画の中には出ません（オープニングはそのまま）。長尺の書き出し・「サムネ保存」で、このサムネを保存します。ショートのサムネは今までどおりです。</div>
      {aiNote && <div className="text-[11px]" style={{ color: aiNote.includes("作れませんでした") ? C.amber : C.teal }}>{aiNote}</div>}
      {saveNote && <div className="text-[11px]" style={{ color: C.teal }}>{saveNote}</div>}
      {!design ? (
        <div className="text-[11px]" style={{ color: C.textMuted }}>{aiBusy ? "AIがおすすめのサムネを作っています…" : "「AIでおすすめを作る」を押してください。"}</div>
      ) : (
        <>
          {/* 文字 */}
          <div className="flex flex-col gap-1 p-2 rounded" style={{ border: `1px solid ${C.borderSoft}` }}>
            <div className="font-semibold" style={{ color: C.text }}>文字</div>
            <textarea value={text} onChange={(e) => { setText(e.target.value); const lines = textToLines(e.target.value); lastLinesRef.current = lines; onChange({ ...design, lines, ai: false }); }} rows={Math.max(3, text.split("\n").length + 1)} className="px-2 py-1 text-[12px]" style={{ ...field, fontFamily: "inherit" }} placeholder={"テカン株が｜白｜中\nほぼ倍増｜黄｜大\nAI創薬の期待と割高感｜白｜小"} />
            <div className="text-[10px]" style={{ color: C.textDim }}>1行＝サムネの1行（改行で次の行）。「文字｜色｜大きさ｜帯」の順。色：{colorWords}／大きさ：{sizeWords}／「帯」を付けると色の帯に文字を抜きます。文字の大きさは枠に収まるよう自動で合わせます（最大6行）。</div>
            <label className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textDim }}>文字の大きさ {Math.round((design.textScale ?? 1) * 100)}%
              <input type="range" min={0.8} max={1.8} step={0.05} value={design.textScale ?? 1} onChange={(e) => patch({ textScale: Number(e.target.value) })} style={{ width: 180 }} />
              <span className="text-[10px]">（100%超は文字の枠を画像の側まで広げて大きくします）</span>
            </label>
            <div className="flex items-center gap-1.5 flex-wrap text-[11px]" style={{ color: C.textDim }}>左上の帯
              <input value={design.badge} onChange={(e) => patch({ badge: e.target.value })} placeholder="例：速報解説（空欄で出さない）" className="px-1.5 py-0.5 text-[11px]" style={{ ...field, width: 200 }} />
              <span>帯の色</span>
              {BADGE_COLORS.map((b) => (
                <button key={b.key} onClick={() => patch({ badgeColor: b.key })} title={b.label} className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: b.bg, color: b.fg, border: `2px solid ${design.badgeColor === b.key ? C.teal : C.borderSoft}`, cursor: "pointer", fontWeight: design.badgeColor === b.key ? 700 : 400 }}>{b.label}</button>
              ))}
            </div>
          </div>
          {/* 画面構成 */}
          <div className="flex flex-col gap-1 p-2 rounded" style={{ border: `1px solid ${C.borderSoft}` }}>
            <div className="font-semibold" style={{ color: C.text }}>画面構成のパターン</div>
            <div className="flex flex-wrap gap-2">
              {LAYOUTS.map((l) => (
                <button key={l.key} onClick={() => patch({ layout: l.key })} className="flex flex-col items-center gap-0.5 p-1 rounded text-[10px]" style={{ ...btn(design.layout === l.key), background: design.layout === l.key ? C.teal + "33" : "transparent", color: design.layout === l.key ? C.teal : C.textMuted }}>
                  <LayoutIcon layout={l.key} mode={design.imageMode} C={C} />{l.label}
                </button>
              ))}
            </div>
            <div className="font-semibold mt-1" style={{ color: C.text }}>画像の分け方</div>
            <div className="flex flex-wrap gap-1.5">
              {IMAGE_MODES.map((m) => <button key={m.key} onClick={() => patch({ imageMode: m.key })} className="text-[11px] px-2 py-0.5 rounded" style={btn(design.imageMode === m.key)}>{m.label}</button>)}
            </div>
            <div className="font-semibold mt-1" style={{ color: C.text }}>文字の側の背景</div>
            <div className="flex flex-wrap gap-1.5 items-center">
              {BACKGROUNDS.map((b) => <button key={b.key} onClick={() => patch({ bg: b.key })} className="text-[11px] px-2 py-0.5 rounded" style={btn(design.bg === b.key)}>{b.label}</button>)}
              <span className="text-[10px]" style={{ color: C.textDim }}>透過：選んだ画像を文字の側まで広げ、透かして背景にします</span>
            </div>
            <div className="flex items-center gap-3 flex-wrap mt-1 text-[11px]" style={{ color: C.textDim }}>
              <label className="flex items-center gap-1">画像の暗さ {Math.round(design.darken * 100)}%<input type="range" min={0} max={0.8} step={0.05} value={design.darken} onChange={(e) => patch({ darken: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-1">画像の拡大 {Math.round(design.zoom * 100)}%<input type="range" min={1} max={2} step={0.05} value={design.zoom} onChange={(e) => patch({ zoom: Number(e.target.value) })} /></label>
            </div>
          </div>
          {/* 画像 */}
          <div className="flex flex-col gap-1 p-2 rounded" style={{ border: `1px solid ${C.borderSoft}` }}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold" style={{ color: C.text }}>画像</span>
              {slots > 1 && Array.from({ length: slots }, (_, k) => (
                <button key={k} onClick={() => setSlot(k)} className="text-[11px] px-2 py-0.5 rounded" style={btn(slot === k)}>{design.imageMode === "splitH" ? (k ? "右の画像" : "左の画像") : (k ? "下の画像" : "上の画像")}を選ぶ</button>
              ))}
              <span className="text-[10px]" style={{ color: C.textDim }}>動画で使っている写真・AI生成の画像・図表から選びます（クリックで{slots > 1 ? "選んでいる側に" : ""}入れます）</span>
            </div>
            {sources.length === 0 ? (
              <div className="text-[11px]" style={{ color: C.textMuted }}>この動画には、使える画像・図表がまだありません。</div>
            ) : (
              <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" }}>
                {sources.map((s) => {
                  const idx = (design.sources || []).indexOf(s.key);
                  const on = idx >= 0 && idx < slots;
                  return (
                    <button key={s.key} onClick={() => setSource(s.key)} title={`${s.label}：${s.desc}（場面${s.sceneIndex + 1}）`} className="flex flex-col gap-0.5 p-0.5 rounded text-left" style={{ border: `2px solid ${on ? C.teal : "transparent"}`, background: C.panel2 ?? "transparent", cursor: "pointer" }}>
                      <SourceThumb src={getSource(s.key)} />
                      <span className="text-[9px] truncate" style={{ color: on ? C.teal : C.textDim }}>{on && slots > 1 ? `【${design.imageMode === "splitH" ? (idx ? "右" : "左") : (idx ? "下" : "上")}】` : ""}{s.label}・場面{s.sceneIndex + 1}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export { THUMB_W, THUMB_H };
