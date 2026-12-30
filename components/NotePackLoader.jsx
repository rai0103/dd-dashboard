"use client";

// [動画パック] note記事の動画パック（「Note投資」チャットが作る video.json＋スライド画像）を読み込んで、解説動画の台本にする。
// 置き場所（Googleドライブの「Note記事」フォルダ等）を一度選んでおくと、次からはそのフォルダの中のパックを一覧から選ぶだけで読める
// （フォルダの場所はブラウザ内に保存。読み取りの許可は、ブラウザを開き直したときにボタンを押して確認する）。
// 形式と変換は lib/explainer/videoPack.ts。
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Upload, X, FolderOpen, RefreshCw, FileArchive, Folder, AlertTriangle } from "lucide-react";
import { scanPackFolder, loadPackEntry, loadPackFiles, readZip, buildPackProject, dictEntries, mimeOf } from "@/lib/explainer/videoPack";
import { saveImage, getSetting, setSetting } from "@/lib/explainer/imageStore";

const C = {
  bg: "#0A0F1C", panel: "#111A2C", panel2: "#0D1424", border: "#22304C", borderSoft: "#1A2540",
  text: "#E7ECF3", textMuted: "#8592AC", textDim: "#56637F", teal: "#45C4B0", amber: "#D9A24B", rust: "#C0654B",
};
const btn = (primary = false) => (primary
  ? { background: C.teal, color: C.bg, fontWeight: 700, border: "none", cursor: "pointer" }
  : { background: "transparent", color: C.teal, border: `1px solid ${C.teal}66`, cursor: "pointer" });
const FOLDER_KEY = "note-pack-folder";
const canPick = () => typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
const fmtDate = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

/** パックの画像を画像ライブラリに保存して、台本（プロジェクト）を作る */
async function importPack({ pack, files, thumb }) {
  const save = async (path, caption) => {
    const name = path.split("/").pop() || path;
    const file = new File([files.get(path)], `${pack.title.slice(0, 30)}_${name}`, { type: mimeOf(name) });
    return (await saveImage(file, caption)).id;
  };
  const slides = [];
  for (let i = 0; i < pack.slides.length; i++) slides.push(await save(pack.slides[i].file, `動画パック「${pack.title}」スライド${i + 1}`));
  const shorts = [];
  for (let i = 0; i < pack.shorts.length; i++) shorts.push(await save(pack.shorts[i].file, `動画パック「${pack.title}」ショート${pack.shorts.length > 1 ? i + 1 : ""}`));
  // サムネ（Gemini等で作った完成品）：パックの中、または同じフォルダから自動で選んだもの
  let thumbId = null;
  if (thumb?.bytes?.length) {
    const file = new File([thumb.bytes], thumb.name, { type: mimeOf(thumb.name) });
    thumbId = (await saveImage(file, `動画パック「${pack.title}」サムネ（${thumb.name}）`)).id;
  }
  return { project: buildPackProject(pack, { slides, shorts, thumb: thumbId }), dict: dictEntries(pack), pack, thumbName: thumb?.name || "" };
}

export default function NotePackLoader({ disabled, hasProject, onLoaded }) {
  const [open, setOpen] = useState(false);
  const [folder, setFolder] = useState(null);
  const [needPermission, setNeedPermission] = useState(false);
  const [entries, setEntries] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const scan = async (h) => {
    setError(""); setBusy("フォルダを読んでいます…");
    try { setEntries(await scanPackFolder(h)); setNeedPermission(false); }
    catch (e) { setError(`フォルダを読めませんでした：${e?.message || e}`); setEntries(null); }
    finally { setBusy(""); }
  };
  // 開いたとき：保存したフォルダがあり、読み取りの許可が残っていればそのまま一覧を出す
  useEffect(() => {
    if (!open) return;
    let alive = true;
    (async () => {
      const h = await getSetting(FOLDER_KEY).catch(() => null);
      if (!alive || !h) return;
      setFolder(h);
      const st = await h.queryPermission?.({ mode: "read" }).catch(() => "prompt");
      if (!alive) return;
      if (st === "granted") scan(h); else setNeedPermission(true);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const chooseFolder = async () => {
    if (!canPick()) { setError("このブラウザはフォルダの指定に対応していません（Chrome・Edgeで開くか、下の「zipファイルを選ぶ」を使ってください）"); return; }
    try {
      const h = await window.showDirectoryPicker({ id: "note-pack", mode: "read" });
      await setSetting(FOLDER_KEY, h);
      setFolder(h);
      scan(h);
    } catch (e) { /* 選ぶのをやめた */ }
  };
  const allowAndScan = async () => {
    if (!folder) return;
    try {
      const st = await folder.requestPermission?.({ mode: "read" });
      if (st === "granted") scan(folder); else setError("フォルダを読む許可がありません");
    } catch (e) { setError(`フォルダを読めませんでした：${e?.message || e}`); }
  };
  const finish = async (loader, label) => {
    setError(""); setBusy(`「${label}」を読み込んでいます…`);
    try {
      const loaded = await loader();
      setBusy("スライドを画像ライブラリに保存しています…");
      const res = await importPack(loaded);
      await onLoaded(res);
      setOpen(false);
    } catch (e) { setError(e?.message || String(e)); }
    finally { setBusy(""); }
  };
  const loadEntry = (e) => finish(() => loadPackEntry(e), e.name);
  const loadZipFile = (f) => finish(async () => loadPackFiles(await readZip(await f.arrayBuffer())), f.name);

  return (
    <>
      <button onClick={() => setOpen(true)} disabled={disabled} title="note記事の動画パック（video.json＋スライド画像）から、スライドショーの解説動画の台本を作ります"
        className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={{ ...btn(), opacity: disabled ? 0.5 : 1 }}>
        <FileArchive size={11} /> 動画パックを開く
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "flex-start", justifyContent: "center", paddingTop: 60 }}
          onClick={() => { if (!busy) setOpen(false); }}>
          <div onClick={(e) => e.stopPropagation()} className="rounded-lg p-4 flex flex-col gap-3"
            style={{ background: C.panel, border: `1px solid ${C.border}`, color: C.text, width: 620, maxWidth: "94vw", maxHeight: "80vh", overflow: "auto" }}>
            <div className="flex items-center gap-2">
              <FileArchive size={14} style={{ color: C.teal }} />
              <div className="text-sm font-bold flex-1">note記事の動画パックを開く</div>
              <button onClick={() => setOpen(false)} disabled={!!busy} style={{ background: "none", border: "none", color: C.textDim, cursor: "pointer" }}><X size={14} /></button>
            </div>
            <div className="text-[11px]" style={{ color: C.textMuted, lineHeight: 1.7 }}>
              スライド1枚を1場面にして、画面いっぱいに出し、ナレーションを読み上げます（字幕付き）。パックの読み方（dict）は読み方辞書に足し、
              題名・説明・タグは概要欄に、章（chapter）は書き出すときに概要欄の目次（0:00 はじめに…）にします。
              サムネは、同じフォルダにあるGeminiの画像（Gemini_Generated_Image_…）のうち、そのパックの保存時刻にいちばん近いものを自動で使います
              （パックの中の title_thumbnail.png・パックの名前で始まる画像があれば、そちらを優先）。
            </div>
            <div className="rounded p-2 flex items-center gap-2 flex-wrap" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
              <Folder size={13} style={{ color: C.textMuted }} />
              <span className="text-[12px] flex-1">{folder ? folder.name : <span style={{ color: C.textDim }}>パックの置き場所が未設定です（例：Googleドライブの「Note記事」）</span>}</span>
              {folder && needPermission && <button onClick={allowAndScan} disabled={!!busy} className="text-[11px] px-2 py-1 rounded" style={btn(true)}>一覧を読み込む</button>}
              {folder && !needPermission && <button onClick={() => scan(folder)} disabled={!!busy} className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn()}><RefreshCw size={11} /> 読み直す</button>}
              <button onClick={chooseFolder} disabled={!!busy} className="text-[11px] px-2 py-1 rounded flex items-center gap-1" style={btn(!folder)}><FolderOpen size={11} /> {folder ? "置き場所を変える" : "置き場所を選ぶ"}</button>
            </div>
            {hasProject && <div className="text-[11px] flex items-center gap-1.5" style={{ color: C.amber }}><AlertTriangle size={12} /> 読み込むと、いまの台本と入れ替わります（残すときは先に「台本を保存」）</div>}
            {entries && (
              entries.length ? (
                <div className="flex flex-col gap-1">
                  {entries.map((e) => (
                    <div key={e.name} className="flex items-center gap-2 rounded px-2 py-1.5" style={{ background: C.panel2, border: `1px solid ${C.borderSoft}` }}>
                      {e.kind === "zip" ? <FileArchive size={12} style={{ color: C.textMuted }} /> : <Folder size={12} style={{ color: C.textMuted }} />}
                      <span className="flex-1 flex flex-col" style={{ wordBreak: "break-all" }}>
                        <span className="text-[12px]">{e.name}</span>
                        <span className="text-[10px]" style={{ color: e.thumb ? C.textMuted : C.textDim }}>{e.thumb ? `サムネ：${e.thumb.name}（パックの中に title_thumbnail があればそちらを使います）` : "サムネ：パックの中の title_thumbnail（無ければ、同じフォルダのGeminiの画像）"}</span>
                      </span>
                      <span className="text-[10px]" style={{ color: C.textDim }}>{fmtDate(e.modified)}</span>
                      <button onClick={() => loadEntry(e)} disabled={!!busy} className="text-[11px] px-2 py-0.5 rounded" style={btn(true)}>読み込む</button>
                    </div>
                  ))}
                </div>
              ) : <div className="text-[11px]" style={{ color: C.textDim }}>このフォルダにパック（zip、またはvideo.jsonのあるフォルダ）がありません</div>
            )}
            <label className="text-[11px] px-2 py-1 rounded flex items-center gap-1 self-start" style={btn()}>
              <Upload size={11} /> zipファイルを選ぶ
              <input type="file" accept=".zip,application/zip" style={{ display: "none" }} disabled={!!busy}
                onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ""; if (f) loadZipFile(f); }} />
            </label>
            {busy && <div className="text-[11px]" style={{ color: C.teal }}>{busy}</div>}
            {error && <div className="text-[11px]" style={{ color: C.rust, whiteSpace: "pre-wrap" }}>{error}</div>}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
