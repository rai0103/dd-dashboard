"use client";
// 自動ドラフト：定期の自動生成（朝・昼など。時刻・曜日・本数・ジャンル・予約テーマ）の設定と、できたドラフトの取り込み
import { useEffect, useRef, useState } from "react";
import { THEME_GENRES } from "@/lib/explainer/autoDraftTheme";
import { getDraftState, importDraft, reopenImported, saveDraftSchedule, setHistorySequel, addDraftHistory, deleteHistory, startUrgentDrafts, deleteDraft } from "@/lib/explainer/autoDraft";
import { draftProgress, stepPhase, fmtElapsed } from "@/lib/explainer/draftProgress";
import { canPickFolder, scanExportedVideos } from "@/lib/explainer/exportBundle";
import { slotsOf, scheduleFromSlots, DAY_LABELS, daysLabel, normDays } from "@/lib/explainer/draftSlots";

// 予約テーマの一覧 ⇔ テキスト（1行に1つ。「用語：NISA」「テーマ ｜ 扱ってほしい点」）
const keywordsToText = (list) => (list || []).map((k) => `${k.mode === "keyword" ? `用語：${k.theme}` : k.theme}${k.note ? ` ｜ ${k.note}` : ""}`).join("\n");
const textToKeywords = (text, prev) => {
  // 遠隔予約（「すぐ」）で付いた urgent の印は、同じテーマなら残す
  const urgentThemes = new Set((prev || []).filter((k) => k.urgent).map((k) => k.theme));
  return String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
    const [l, ...rest] = line.split(/\s*[|｜]\s*/);
    const note = rest.join(" ").trim();
    const m = l.match(/^(用語|キーワード)[:：]\s*(.+)$/);
    const k = { ...(m ? { theme: m[2].trim(), mode: "keyword" } : { theme: l.trim(), mode: "news" }), ...(note ? { note } : {}) };
    return urgentThemes.has(k.theme) ? { ...k, urgent: true } : k;
  }).filter((k) => k.theme);
};

const ymd = (t) => (t ? new Date(t).toLocaleDateString("ja-JP", { year: "numeric", month: "numeric", day: "numeric" }) : "—");
const SOURCE_LABEL = { auto: "自動", reserved: "予約", sequel: "続編", manual: "手動", past: "書き出し済み", entry: "手入力", backup: "控え" };
const MODE_LABEL = { news: "ニュース", keyword: "用語", weekly: "週次レポート", stock: "株式情報", sp500: "S&P500" };
const fmt = (t) => (t ? new Date(t).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

export default function DraftPanel({ C, disabled, minutes, onOpen, hasProject = false, onSaveProfile = null, onBackup = null, imageSettings = null, reloadKey = 0, avatarOn = null, onAvatarChange = null }) {
  const [open, setOpen] = useState(false);
  const [sch, setSch] = useState(null); // 読み込んだときの予約（保存のとき、ほかの場所で変わった予約と比べる）
  const [slots, setSlots] = useState([]); // 定期の作成（1つ目＝朝、2つ目＝昼）
  const [texts, setTexts] = useState({}); // 定期の作成ごとの予約テーマ（テキスト）
  const [recentOpen, setRecentOpen] = useState(false);
  const dirtyRef = useRef(false); // 設定（定期の作成・予約テーマ）を画面で書き換えて、まだ保存していない
  // 画面で書き換えた項目（定期の作成ごと）。保存のときは、書き換えた項目だけを今の予約に重ねる
  // （ほかの場所で保存された設定や、書き換えていない項目を、この画面の古い値で上書きしない）
  const changedRef = useRef({});
  const textsDirtyRef = useRef(false);
  const anyChanged = () => textsDirtyRef.current || Object.values(changedRef.current).some((x) => x.size > 0);
  const [newIds, setNewIds] = useState([]); // 画面を開いたあとにできたドラフト（目印を付ける）
  const knownDraftsRef = useRef(null);
  const [status, setStatus] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [recent, setRecent] = useState([]);
  const [serverOld, setServerOld] = useState(false);
  const [history, setHistory] = useState([]);
  const [histOpen, setHistOpen] = useState(false);
  const [histMsg, setHistMsg] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ theme: "", title: "", date: "" });
  const [msg, setMsg] = useState("");
  const [schAvatar, setSchAvatar] = useState(null); // 予約のアバターの表示（設定欄の書き換え中でも、いつも今の予約を出す）
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const st = await getDraftState();
      setSchAvatar(st.schedule?.avatar !== false);
      // 画面で書き換えて保存していない設定があるときは、設定欄は読み直さない（チェック・入力を消さない）
      if (!dirtyRef.current) {
        setSch(st.schedule);
        const sl = slotsOf(st.schedule);
        setSlots(sl);
        // 「すぐ作成」の予約は、予約テーマ欄ではなく上の「すぐ作成」の一覧に出す
        setTexts(Object.fromEntries(sl.map((x) => [x.id, keywordsToText(x.keywords.filter((k) => !k.urgent))])));
      }
      setStatus(st.status);
      setDrafts(st.drafts || []);
      setRecent(Array.isArray(st.importedDrafts) ? st.importedDrafts : []);
      // 古いtts-server（起動し直す前）は「最近開いた台本」を返さない
      setServerOld(!Array.isArray(st.importedDrafts));
      setHistory(Array.isArray(st.history) ? st.history : []);
      if ((st.drafts || []).length && !knownDraftsRef.current) setOpen(true); // 最初に開いたときだけ（読み直しのたびには開かない）
      noteNewDrafts(st.drafts || []);
    } catch (e) {
      setMsg("自動ドラフトの情報を読み込めませんでした（tts-serverが起動しているか確認してください）");
    }
  };
  useEffect(() => { load(); }, [reloadKey]); // reloadKey：動画作成画面の候補から予約を足したら読み直す
  // 新しくできたドラフトに目印を付け、欄を開く（一覧のいちばん上に出す）
  function noteNewDrafts(list) {
    const ids = list.map((d) => d.id);
    if (knownDraftsRef.current) {
      const fresh = ids.filter((id) => !knownDraftsRef.current.has(id));
      if (fresh.length) { setNewIds((v) => [...new Set([...v, ...fresh])]); setOpen(true); }
    }
    knownDraftsRef.current = new Set(ids);
  }
  // 裏で作っている（「すぐ作成」・定期の作成）ドラフトができたら表示するため、定期的に読み直す。
  // 作成中・「すぐ作成」の予約があるときは30秒ごと、それ以外は3分ごと。設定を書き換え中なら、設定欄は読み直さない
  const urgentList = (sch?.keywords || []).filter((k) => k.urgent);
  const active = status?.state === "running" || urgentList.length > 0;
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.hidden) return;
      if (!dirtyRef.current) { load(); return; }
      try {
        const st = await getDraftState();
        setStatus(st.status); setDrafts(st.drafts || []); setRecent(Array.isArray(st.importedDrafts) ? st.importedDrafts : []); setHistory(Array.isArray(st.history) ? st.history : []);
        noteNewDrafts(st.drafts || []);
      } catch (e) { /* 次の回に読み直す */ }
    }, active ? 15000 : 180000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // 実行中は、経過時間・最後の進みからの時間を1秒ごとに数え直す
  const [now, setNow] = useState(() => Date.now());
  const running = status?.state === "running";
  useEffect(() => { if (!running) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [running]);
  // 進み（%）は、分からない段階のあいだは直前の値のまま（同じ実行・同じテーマの中で戻らないように）
  const pctRef = useRef({ key: "", pct: 0 });
  const progressOf = (st) => {
    const key = `${st?.run || ""}|${st?.themeStartedAt || ""}|${st?.attempt || 1}`; // 作り直し（attempt）のときは0%から数え直す
    const p = draftProgress(st?.step);
    if (pctRef.current.key !== key) pctRef.current = { key, pct: 0 };
    if (p != null && p > pctRef.current.pct) pctRef.current.pct = p;
    return pctRef.current.pct;
  };
  const [startMsg, setStartMsg] = useState("");
  const startNow = async () => {
    setStartMsg("開始しています…");
    try { const r = await startUrgentDrafts(); setStartMsg(r?.started ? "開始しました（裏で作成します。進み具合はこの欄に出ます）" : r?.message || "開始できませんでした"); load(); }
    catch (e) { setStartMsg(`開始できませんでした（${e.message}）。読み上げサーバーを起動し直すと使えます`); }
  };
  // 「すぐ作成」の予約を取り消す（作成中のものは取り消せない）
  const cancelUrgent = async (theme) => {
    try {
      const cur = await getDraftState();
      await saveDraftSchedule({ ...cur.schedule, keywords: (cur.schedule.keywords || []).filter((k) => !(k.urgent && k.theme === theme)) }, false);
      load();
    } catch (e) { setMsg(`取り消せませんでした：${e.message}`); }
  };
  const patchSlot = (id, patch) => {
    dirtyRef.current = true;
    const ch = (changedRef.current[id] ||= new Set());
    Object.keys(patch).forEach((k) => ch.add(k));
    setSlots((list) => list.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  };
  // 「〇〇の自動生成」のオン／オフは、チェックした時点で予約に保存する（「予約を保存」を押し忘れても外れない）。
  // 保存するのはその定期の作成のオン／オフだけで、ほかの項目は今の予約のまま
  const toggleSlot = async (x, on) => {
    patchSlot(x.id, { enabled: on });
    try {
      const cur = await getDraftState();
      const apply = (schd) => scheduleFromSlots(schd, slotsOf(schd).map((y) => (y.id === x.id ? { ...y, enabled: on } : y)));
      const r = await saveDraftSchedule(apply(cur.schedule));
      changedRef.current[x.id]?.delete("enabled");
      setSch((prev) => (prev ? apply(prev) : prev));
      if (!anyChanged()) dirtyRef.current = false;
      setMsg(r?.task && r.task.ok === false ? `${x.name}の自動生成を${on ? "オン" : "オフ"}にしました（タスクの登録に失敗：${r.task.error}）` : `${x.name}の自動生成を${on ? "オン" : "オフ"}にして保存しました`);
    } catch (e) {
      setMsg(`${x.name}の自動生成の${on ? "オン" : "オフ"}を保存できませんでした。「予約を保存」を押してください（${e.message}）`);
    }
  };
  const save = async () => {
    const loaded = slotsOf(sch);
    let cur = null;
    try { cur = await getDraftState(); } catch (e) { /* 読めなければ画面の一覧のまま保存する */ }
    const curSlots = cur ? slotsOf(cur.schedule) : null;
    let kept = 0;
    const next = slots.map((x) => {
      const before = loaded.find((y) => y.id === x.id)?.keywords || [];
      const keywords = [...before.filter((k) => k.urgent), ...textToKeywords(texts[x.id], before).filter((k) => !before.some((b) => b.urgent && b.theme === k.theme))];
      // この画面を開いたあとに、ほかの場所（遠隔予約・候補からの予約・別のタブ）で追加された予約は消さずに残し、
      // 自動生成で作り終えた（予約から外れた）テーマは古い一覧から戻さない
      const onServerList = curSlots?.find((y) => y.id === x.id)?.keywords;
      if (onServerList) {
        const seenAtLoad = new Set(before.map((k) => k.theme));
        const onServer = new Set(onServerList.map((k) => k.theme));
        for (let i = keywords.length - 1; i >= 0; i--) if (seenAtLoad.has(keywords[i].theme) && !onServer.has(keywords[i].theme)) keywords.splice(i, 1);
        for (const k of onServerList) {
          if (!k?.theme || seenAtLoad.has(k.theme) || keywords.some((y) => y.theme === k.theme)) continue;
          keywords.push(k); kept++;
        }
      }
      // 書き換えた項目だけを今の予約に重ねる（書き換えていない項目は、ほかの場所で保存された今の値のまま）
      const server = curSlots?.find((y) => y.id === x.id);
      const ch = changedRef.current[x.id] || new Set();
      const merged = server ? { ...server } : { ...x };
      if (server) for (const k of ["enabled", "time", "count", "days", "genres"]) if (ch.has(k)) merged[k] = x[k];
      return { ...merged, id: x.id, name: x.name, days: normDays(merged.days), keywords };
    });
    try {
      // 自動生成のChromeは普段のブラウザと設定が別なので、今の設定（声・画像の割合など）も一緒に渡しておく
      if (onSaveProfile) await onSaveProfile().catch(() => {});
      // 画像の自動挿入の設定は、予約そのものにも保存する（設定の控えに頼らず、確実に夜間の生成で使う）
      const r = await saveDraftSchedule(scheduleFromSlots({ ...(cur?.schedule || sch), minutes, ...(imageSettings ? { images: imageSettings } : {}) }, next));
      const summary = next.map((x) => `${x.name}：${x.enabled ? `${daysLabel(x.days)} ${x.time}に${x.count}本` : "オフ"}`).join("／");
      changedRef.current = {}; textsDirtyRef.current = false; dirtyRef.current = false;
      setMsg(r?.task && r.task.ok === false ? `保存しました（タスクの登録に失敗：${r.task.error}）` : `保存しました（${summary}）${kept ? `。ほかの場所で追加された予約${kept}件も残しました` : ""}`);
      load();
    } catch (e) {
      setMsg(`保存できませんでした：${e.message}`);
    }
  };

  // 今の台本は、閉じる前に控えとしてPCのフォルダに残す（「最近開いた台本」からいつでも戻せる）。残せなかったときだけ確認する
  const keepCurrent = async () => {
    if (!hasProject) return true;
    try { if (onBackup) { await onBackup(); return true; } } catch (e) { /* 下で確認 */ }
    return confirm("今の台本の控えを残せませんでした。今の台本を閉じて開きますか？（残したい場合は、先に「台本を保存」を押してください）");
  };
  const openDraft = async (d, again = false) => {
    if (!(await keepCurrent())) return;
    setBusy(true); setMsg(again ? "台本を開いています…" : "ドラフトを取り込み中…");
    try {
      const p = again ? await reopenImported(d) : await importDraft(d);
      await onOpen(p, d);
      setMsg(hasProject ? "開きました（前の台本は「最近開いた台本」に控えを残しました）。" : "開きました。");
      load();
    } catch (e) {
      setMsg(`取り込めませんでした：${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  // 関心のないテーマのドラフトを削除する（PCの drafts/deleted に移り、30日後に片付けられる）。
  // 作成の記録（履歴）は残すので、同じテーマが自動生成でもう一度選ばれることはない
  const removeDraft = async (d) => {
    if (!confirm(`「${d.title}」のドラフトを削除しますか？\n（PCの drafts/deleted フォルダに30日間残ります。同じテーマは自動生成で選ばれません）`)) return;
    setBusy(true);
    try {
      await deleteDraft(d);
      setMsg(`「${d.title}」のドラフトを削除しました。`);
      load();
    } catch (e) {
      setMsg(/unknown action/.test(e.message) ? "削除するには、裏で動いているtts-serverを起動し直す必要があります。開いている黒い画面をすべて閉じてから、ショートカット（start-dd-dashboard）で起動し直してください。" : `削除できませんでした：${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  // 続編の印を付け外しする（次の自動生成で、そのテーマの続編を新しい情報で作る）
  const toggleSequel = async (h, on) => {
    // 付けるときはその行に、外すときは同じテーマ（シリーズ）の印をすべて外す
    const ids = on ? [h.id] : history.filter((x) => x.theme === h.theme && x.sequel).map((x) => x.id);
    setHistory((list) => list.map((x) => (ids.includes(x.id) ? { ...x, sequel: on || undefined } : x)));
    try { for (const id of ids) await setHistorySequel(id, on); } catch (e) { setMsg(`続編の設定を保存できませんでした：${e.message}`); load(); }
  };
  // これまでに書き出した動画（書き出し先フォルダの「〜_概要欄.txt」）を記録に取り込む。すでに同じタイトルがあるものは飛ばす
  const importExported = async () => {
    if (!canPickFolder()) { setHistMsg("このブラウザではフォルダを読めません（Chrome・Edgeで開いてください）"); return; }
    let dir;
    try { dir = await window.showDirectoryPicker({ id: "explainer-export", mode: "read", startIn: "videos" }); } catch { return; }
    setHistMsg("フォルダを読んでいます…");
    try {
      const vids = await scanExportedVideos(dir);
      const known = new Set([...history.map((h) => h.title), ...history.map((h) => h.theme)].filter(Boolean));
      const seen = new Set();
      const add = vids.filter((v) => { if (known.has(v.title) || seen.has(v.title)) return false; seen.add(v.title); return true; });
      if (add.length) await addDraftHistory(add.map((v) => ({ theme: v.title, title: v.title, createdAt: v.createdAt, mode: "news", part: 1, source: "past" })));
      setHistMsg(`「${dir.name}」から ${vids.length}本の動画が見つかり、${add.length}本を記録に追加しました${vids.length - add.length ? `（${vids.length - add.length}本は記録済み）` : ""}。`);
      setHistOpen(true);
      load();
    } catch (e) { setHistMsg(`読み込めませんでした：${e.message}`); }
  };
  // 手で1件追加する（このアプリ以外で作った動画など）
  const addManual = async () => {
    const theme = addForm.theme.trim();
    if (!theme) { setHistMsg("テーマを入力してください"); return; }
    const t = addForm.date ? new Date(`${addForm.date}T12:00:00`).getTime() : Date.now();
    try {
      await addDraftHistory([{ theme, title: addForm.title.trim(), createdAt: t, mode: /^用語[:：]/.test(theme) ? "keyword" : "news", part: 1, source: "entry" }]);
      setAddForm({ theme: "", title: "", date: "" }); setHistMsg("追加しました。"); load();
    } catch (e) { setHistMsg(`追加できませんでした：${e.message}`); }
  };
  const removeHistory = async (h) => {
    if (!confirm(`記録から削除しますか？\n${h.theme}${h.title ? `\n（${h.title}）` : ""}`)) return;
    setHistory((list) => list.filter((x) => x.id !== h.id));
    try { await deleteHistory(h.id); } catch (e) { setHistMsg(`削除できませんでした：${e.message}`); load(); }
  };
  // シリーズ（同じテーマ）ごとに、いちばん新しい回の行にだけ「続編」のチェックを出す
  const latestOfSeries = new Map();
  for (const h of history) { const c = latestOfSeries.get(h.theme); if (!c || (h.createdAt || 0) >= (c.createdAt || 0)) latestOfSeries.set(h.theme, h); }
  const seriesFlagged = (theme) => history.some((x) => x.theme === theme && x.sequel);
  const sortedHistory = history.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const box = { background: C.panel ?? "#111827", border: `1px solid ${C.borderSoft ?? "#334155"}`, borderRadius: 8 };
  const btn = { border: `1px solid ${C.borderSoft ?? "#334155"}`, color: C.text, background: "transparent", cursor: "pointer" };
  const field = { background: C.bg, color: C.text, border: `1px solid ${C.borderSoft ?? "#334155"}`, borderRadius: 4 };
  const ok = status?.results?.filter((r) => r.ok).length ?? 0;
  const ng = status?.results?.filter((r) => !r.ok).length ?? 0;

  return (
    <section className="px-3 py-2 flex flex-col gap-2" style={box}>
      <div className="flex items-center gap-2 flex-wrap">
        <button onClick={() => setOpen((v) => !v)} className="text-sm font-bold" style={{ color: C.teal, background: "transparent", border: "none", cursor: "pointer" }}>{open ? "▾" : "▸"} 自動ドラフト</button>
        <span className="text-[11px]" style={{ color: C.textMuted }}>決まった時刻（朝・昼）に、台本と画像まで作って保存</span>
        {drafts.length > 0 && <span className="text-[11px] px-2 rounded" style={{ background: C.amber + "33", color: C.amber }}>できているドラフト {drafts.length}件</span>}
        {status && status.state !== "idle" && (
          <span className="text-[11px] ml-auto" style={{ color: status.state === "error" || ng ? C.amber : C.textMuted }}>
            {status.state === "running" ? "開始" : "前回"}：{fmt(status.startedAt)} {status.state === "running" ? `実行中… ${progressOf(status)}%（${fmtElapsed(now - (status.startedAt || now))}経過）` : status.state === "error" ? `エラー：${status.message || ""}` : `成功${ok}件${ng ? `／失敗${ng}件` : ""}`}
          </span>
        )}
      </div>
      {open && (
        <>
          {urgentList.length > 0 && (
            <div className="flex flex-col gap-0.5 text-[11px] px-2 py-1 rounded" style={{ border: `1px dashed ${C.teal}`, color: C.textMuted }}>
              <div style={{ color: C.teal, fontWeight: 700 }}>「すぐ作成」の予約（上から順に裏で作ります。できたらこの欄のいちばん上に出ます）</div>
              {urgentList.map((k, i) => {
                const making = running && String(status.step || "").startsWith(k.theme.slice(0, 30));
                const pct = making ? progressOf(status) : 0;
                const since = making ? now - (status.themeStartedAt || status.startedAt || now) : 0;
                const idle = making && status.stepAt ? now - status.stepAt : 0;
                return (
                  <div key={k.theme} className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span>{i + 1}. {k.mode === "keyword" ? "用語：" : ""}{k.theme}</span>
                      <span style={{ color: making ? C.amber : C.textDim ?? C.textMuted }}>{making ? `作成中 ${pct}%（${stepPhase(status.step) || "準備中"}）` : running ? "順番待ち（前の動画ができたら続けて作ります）" : "開始待ち"}</span>
                      {!making && <button onClick={() => cancelUrgent(k.theme)} className="text-[10px] px-1.5 rounded" style={btn}>取り消す</button>}
                      {!running && i === 0 && <button onClick={startNow} className="text-[10px] px-1.5 rounded" style={{ ...btn, color: C.teal }}>今すぐ始める</button>}
                    </div>
                    {making && (
                      <div className="flex items-center gap-2">
                        <div style={{ flex: 1, maxWidth: 420, height: 6, borderRadius: 3, background: (C.borderSoft ?? "#334155") }}>
                          <div style={{ width: `${pct}%`, height: "100%", borderRadius: 3, background: C.teal, transition: "width .6s" }} />
                        </div>
                        <span className="text-[10px]" style={{ color: idle > 5 * 60000 ? C.amber : C.textDim ?? C.textMuted }}>
                          開始から{fmtElapsed(since)}・最後の進みから{fmtElapsed(idle)}{idle > 5 * 60000 ? "（応答待ちが長くなっています。6分進まなければ自動で作り直します）" : ""}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
              {startMsg && <div className="text-[10px]" style={{ color: C.teal }}>{startMsg}</div>}
            </div>
          )}
          {drafts.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((d) => (
            <div key={d.id} className="flex items-center gap-2 text-xs">
              <div className="flex-1 min-w-0">
                <div className="truncate">{newIds.includes(d.id) && <span className="text-[10px] px-1.5 mr-1 rounded" style={{ background: C.amber + "33", color: C.amber }}>NEW</span>}{d.title}</div>
                <div className="truncate text-[10px]" style={{ color: C.textMuted }}>{d.mode === "keyword" ? "用語" : "ニュース"}「{d.theme}」・{d.scenes}場面・{fmt(d.createdAt)}{d.source === "reserved" ? "・予約" : ""}</div>
              </div>
              <button onClick={() => openDraft(d)} disabled={disabled || busy} className="text-[11px] px-2 py-1 rounded" style={{ ...btn, opacity: disabled || busy ? 0.5 : 1 }}>開く</button>
              <button onClick={() => removeDraft(d)} disabled={busy} title="関心のないテーマのドラフトを削除します" className="text-[11px] px-2 py-1 rounded" style={{ ...btn, color: C.rust ?? "#C0654B", opacity: busy ? 0.5 : 1 }}>削除</button>
            </div>
          ))}
          {drafts.length === 0 && (
            <div className="text-[11px]" style={{ color: C.textMuted }}>新しいドラフトはありません。一度開いたドラフト（今朝の分も）は、下の「最近開いた台本」からもう一度開けます。</div>
          )}
          {serverOld && (
            <div className="text-[11px]" style={{ color: C.amber }}>「最近開いた台本」を出すには、裏で動いているtts-serverを起動し直す必要があります。開いている黒い画面をすべて閉じてから、ショートカット（start-dd-dashboard）で起動し直してください。</div>
          )}
          {recent.length > 0 && (
            <div className="flex flex-col gap-1 pt-1" style={{ borderTop: `1px solid ${C.borderSoft ?? "#334155"}` }}>
              <div className="text-[11px] font-bold" style={{ color: C.teal }}>最近開いた台本（もう一度開く）</div>
              {(recentOpen ? recent : recent.slice(0, 1)).map((d) => (
                <div key={d.dir} className="flex items-center gap-2 text-xs">
                  <div className="flex-1 min-w-0">
                    <div className="truncate">{d.title}</div>
                    <div className="truncate text-[10px]" style={{ color: C.textMuted }}>{SOURCE_LABEL[d.source] || "自動"}・{MODE_LABEL[d.mode] || "ニュース"}「{d.theme}」・{d.scenes}場面・作成 {fmt(d.createdAt)}{d.source !== "backup" ? `・開いた日時 ${fmt(d.importedAt)}` : ""}</div>
                  </div>
                  <button onClick={() => openDraft(d, true)} disabled={disabled || busy} className="text-[11px] px-2 py-1 rounded" style={{ ...btn, opacity: disabled || busy ? 0.5 : 1 }}>もう一度開く</button>
                  <button onClick={() => removeDraft(d)} disabled={busy} title="この台本を一覧から削除します" className="text-[11px] px-2 py-1 rounded" style={{ ...btn, color: C.rust ?? "#C0654B", opacity: busy ? 0.5 : 1 }}>削除</button>
                </div>
              ))}
              {recent.length > 1 && (
                <button onClick={() => setRecentOpen((v) => !v)} className="text-[11px] text-left" style={{ color: C.textMuted, background: "transparent", border: "none", cursor: "pointer", padding: 0 }}>
                  {recentOpen ? "▾ それ以前の台本をたたむ" : `▸ それ以前の台本（${recent.length - 1}件）を表示`}
                </button>
              )}
            </div>
          )}
          {sch && (
            <div className="flex flex-col gap-2 pt-1" style={{ borderTop: `1px solid ${C.borderSoft ?? "#334155"}` }}>
              {slots.map((x, si) => (
                <div key={x.id} className="flex flex-col gap-1.5 p-2 rounded" style={{ border: `1px solid ${C.borderSoft ?? "#334155"}`, opacity: x.enabled ? 1 : 0.75 }}>
                  <div className="flex items-center gap-3 text-xs flex-wrap">
                    <label className="flex items-center gap-1 font-bold" style={{ color: x.enabled ? C.teal : C.textMuted }}><input type="checkbox" checked={x.enabled} onChange={(e) => toggleSlot(x, e.target.checked)} /> {si === 0 ? "①" : "②"} {x.name}の自動生成</label>
                    <label className="flex items-center gap-1">開始時刻 <input type="time" value={x.time} onChange={(e) => patchSlot(x.id, { time: e.target.value })} className="px-1 py-0.5 text-xs" style={field} /></label>
                    <label className="flex items-center gap-1">本数 <input type="number" min={1} max={10} value={x.count} onChange={(e) => patchSlot(x.id, { count: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })} className="w-14 px-1 py-0.5 text-xs" style={field} /></label>
                    <span className="flex items-center gap-1.5 flex-wrap">曜日
                      {DAY_LABELS.map((dl, di) => (
                        <label key={di} className="flex items-center gap-0.5" style={{ color: di === 0 ? "#e57373" : di === 6 ? "#64b5f6" : undefined }}>
                          <input type="checkbox" checked={normDays(x.days).includes(di) && (x.days || []).length > 0} onChange={(e) => { const cur = (x.days || []).length ? x.days : []; patchSlot(x.id, { days: e.target.checked ? [...cur, di].sort() : cur.filter((v) => v !== di) }); }} />{dl}
                        </label>
                      ))}
                      <button onClick={() => patchSlot(x.id, { days: [0, 1, 2, 3, 4, 5, 6] })} className="text-[10px] px-1.5 rounded" style={btn}>毎日</button>
                      <button onClick={() => patchSlot(x.id, { days: [1, 2, 3, 4, 5] })} className="text-[10px] px-1.5 rounded" style={btn}>平日</button>
                      <span className="text-[10px]" style={{ color: C.textDim ?? C.textMuted }}>（{(x.days || []).length ? daysLabel(x.days) : "未選択＝毎日"}）</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-x-3 gap-y-1 text-xs flex-wrap">
                    <span className="text-[11px]" style={{ color: C.textMuted }}>テーマ（ジャンル）</span>
                    {THEME_GENRES.map((g) => {
                      const on = (x.genres || []).includes(g.key);
                      return (
                        <label key={g.key} className="flex items-center gap-1" title={g.hint}>
                          <input type="checkbox" checked={on} onChange={(e) => patchSlot(x.id, { genres: e.target.checked ? [...(x.genres || []), g.key] : (x.genres || []).filter((k) => k !== g.key) })} />{g.label}
                        </label>
                      );
                    })}
                    <span className="text-[10px]" style={{ color: C.textDim ?? C.textMuted }}>{(x.genres || []).length ? "選んだジャンルから1本ずつ、順番をシャッフルして選びます" : "未選択＝全ジャンルからシャッフルで選びます"}（予約テーマ・続編が先）</span>
                  </div>
                  <div className="text-[11px]" style={{ color: C.textMuted }}>予約テーマ（キーワード。1行に1つ。先に使います。用語解説は「用語：NISA」、扱ってほしい点は「 ｜ 」の後ろに）。足りない分は、{si === 0 ? "直近の話題のニュース" : "その日に報道された最新のニュースを優先して"}自動で選びます。{si === 0 ? "「明日の朝に予約」の予約もここに入ります（「すぐ作成」の予約は上の一覧に出ます）。" : ""}</div>
                  <textarea value={texts[x.id] ?? ""} onChange={(e) => { dirtyRef.current = true; textsDirtyRef.current = true; setTexts((t) => ({ ...t, [x.id]: e.target.value })); }} rows={2} className="px-2 py-1 text-xs" style={field} placeholder={si === 0 ? "例：日銀の金融政策決定会合\n用語：インフレ ｜ 物価と金利の関係を中心に" : "例：今日の東京株式市場の動き"} />
                </div>
              ))}
              <div className="flex items-center gap-2">
                <button onClick={save} disabled={busy} className="text-[11px] px-3 py-1 rounded" style={btn}>予約を保存</button>
                <span className="text-[10px]" style={{ color: C.textMuted }}>
                  夜間の画像：{sch.images ? (sch.images.enabled ? `オン（画像${Math.round(sch.images.share * 100)}%・うちAI生成${Math.round(sch.images.aiShare * 100)}%${sch.images.bgShare != null ? `・背景あり${Math.round(sch.images.bgShare * 100)}%` : ""}）` : "オフ") : "未保存"}
                  {imageSettings && (!sch.images || sch.images.enabled !== imageSettings.enabled || sch.images.share !== imageSettings.share || sch.images.aiShare !== imageSettings.aiShare || (sch.images.bgShare ?? null) !== (imageSettings.bgShare ?? null) || (sch.images.style || "") !== (imageSettings.style || "")) ? "（今の画面の設定と違います。「予約を保存」で反映）" : ""}
                </span>
                {msg && <span className="text-[11px]" style={{ color: C.textMuted }}>{msg}</span>}
              </div>
              {onAvatarChange && (
                <label className="flex items-center gap-1.5 text-[11px]" style={{ color: C.textMuted }} title="予約の自動生成・「すぐ作成（裏で）」で作る動画に人物（アバター）を出すか。オフにすると、スライドを画面いっぱいに表示します（動画作成画面の設定と共通）">
                  <input type="checkbox" checked={schAvatar ?? sch.avatar !== false} onChange={(e) => { setSchAvatar(e.target.checked); onAvatarChange(e.target.checked); }} />
                  予約の動画にアバター（人物）を表示（オフでスライドを全画面。チェックした時点で保存されます）
                </label>
              )}
            </div>
          )}
          {!sch && msg && <div className="text-[11px]" style={{ color: C.amber }}>{msg}</div>}
          {sch && (
            <div className="flex flex-col gap-1 pt-1" style={{ borderTop: `1px solid ${C.borderSoft ?? "#334155"}` }}>
              <button onClick={() => setHistOpen((v) => !v)} className="text-[11px] text-left" style={{ color: C.teal, background: "transparent", border: "none", cursor: "pointer", padding: 0 }}>
                {histOpen ? "▾" : "▸"} これまでに作ったテーマ（{history.length}件）{history.some((x) => x.sequel) ? `・続編の予定 ${new Set(history.filter((x) => x.sequel).map((x) => x.theme)).size}件` : ""}
              </button>
              {histOpen && (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button onClick={importExported} className="text-[11px] px-2 py-0.5 rounded" style={btn} title="書き出し先のフォルダ（動画ごとのフォルダが並んでいるフォルダ）を選ぶと、中の「〜_概要欄.txt」からタイトルと作成日を読んで記録に加えます">書き出した動画のフォルダから取り込む</button>
                    <button onClick={() => setAddOpen((v) => !v)} className="text-[11px] px-2 py-0.5 rounded" style={btn}>手で追加</button>
                    {histMsg && <span className="text-[11px]" style={{ color: C.textMuted }}>{histMsg}</span>}
                  </div>
                  {addOpen && (
                    <div className="flex items-center gap-2 flex-wrap text-[11px]">
                      <input value={addForm.theme} onChange={(e) => setAddForm({ ...addForm, theme: e.target.value })} placeholder="テーマ（用語解説は「用語：NISA」）" className="px-1.5 py-0.5 flex-1 min-w-[200px]" style={field} />
                      <input value={addForm.title} onChange={(e) => setAddForm({ ...addForm, title: e.target.value })} placeholder="動画タイトル（任意）" className="px-1.5 py-0.5 flex-1 min-w-[200px]" style={field} />
                      <input type="date" value={addForm.date} onChange={(e) => setAddForm({ ...addForm, date: e.target.value })} className="px-1.5 py-0.5" style={field} title="作成日（空なら今日）" />
                      <button onClick={addManual} className="px-2 py-0.5 rounded" style={btn}>追加</button>
                    </div>
                  )}
                  <div className="text-[10px]" style={{ color: C.textMuted }}>夜間の自動生成は、ここにあるテーマ・タイトルと同じ話題を選びません。「続編」にチェックすると、次の自動生成で、前回の動画以降の新しい情報を使って続編を作ります（作り終えるとチェックは外れ、続編もここに記録されます）。</div>
                  <div className="overflow-y-auto" style={{ maxHeight: 260 }}>
                    <table className="w-full text-[11px]" style={{ borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ color: C.textMuted, textAlign: "left" }}>
                          <th className="py-1 pr-2 font-normal" style={{ width: 84 }}>作成日</th>
                          <th className="py-1 pr-2 font-normal">テーマ</th>
                          <th className="py-1 pr-2 font-normal">タイトル（サブタイトル）</th>
                          <th className="py-1 pr-2 font-normal" style={{ width: 44 }}>回</th>
                          <th className="py-1 font-normal" style={{ width: 44, textAlign: "center" }}>続編</th>
                          <th style={{ width: 24 }} />
                        </tr>
                      </thead>
                      <tbody>
                        {sortedHistory.map((h) => {
                          const isLatest = latestOfSeries.get(h.theme)?.id === h.id;
                          return (
                            <tr key={h.id} style={{ borderTop: `1px solid ${C.borderSoft ?? "#334155"}`, color: C.text }}>
                              <td className="py-1 pr-2" style={{ color: C.textMuted }}>{ymd(h.createdAt)}</td>
                              <td className="py-1 pr-2">{h.mode === "keyword" ? "用語：" : ""}{h.theme}<span className="text-[10px] ml-1" style={{ color: C.textDim ?? C.textMuted }}>{SOURCE_LABEL[h.source] || ""}</span></td>
                              <td className="py-1 pr-2" style={{ color: C.textMuted }}>{h.title || "—"}</td>
                              <td className="py-1 pr-2">{(h.part || 1) > 1 ? `第${h.part}弾` : "初回"}</td>
                              <td className="py-1" style={{ textAlign: "center" }}>
                                {isLatest && <input type="checkbox" checked={seriesFlagged(h.theme)} onChange={(e) => toggleSequel(h, e.target.checked)} title="次の自動生成で、このテーマの続編を新しい情報で作る" />}
                              </td>
                              <td className="py-1" style={{ textAlign: "center" }}>
                                <button onClick={() => removeHistory(h)} title="記録から削除" style={{ color: C.textMuted, background: "none", border: "none", cursor: "pointer" }}>×</button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
