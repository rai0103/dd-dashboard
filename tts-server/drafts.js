// 自動ドラフト生成（毎朝の予約実行）のデータを、PCのフォルダ（dd-dashboard/drafts/）で受け渡す。
// 自動運転用のChromeと普段のChromeはブラウザ内の保存領域が別なので、台本・画像はファイルで渡す。
const fs = require('fs').promises;
const path = require('path');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..', 'drafts');
const PENDING = path.join(ROOT, 'pending');
const IMPORTED = path.join(ROOT, 'imported');
// 削除したドラフト（関心のないテーマ等）。すぐには消さず30日間ここに残し、それより古いものは削除のたびに片付ける
const DELETED = path.join(ROOT, 'deleted');
const DELETED_KEEP_DAYS = 30;
const TASK_NAME = 'DDDashboard AutoDraft';
const DEFAULT_SCHEDULE = { enabled: true, count: 3, time: '03:30', keywords: [] };

const safe = (s) => String(s || '').replace(/[^a-zA-Z0-9_.-]/g, '_');
async function readJson(f, fb) { try { return JSON.parse(await fs.readFile(f, 'utf-8')); } catch { return fb; } }
async function writeJson(f, v) { await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, JSON.stringify(v, null, 2), 'utf-8'); }
function readRaw(req) { return new Promise((resolve, reject) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => resolve(Buffer.concat(c))); req.on('error', reject); }); }
const send = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };

const HISTORY = path.join(ROOT, 'history.json');
const newHistId = () => `h-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
/**
 * 作ったテーマの記録。1件＝{ id, theme（シリーズのテーマ）, title（動画タイトル）, createdAt, mode, part（第何弾）, source, sequelOf, sequel（続編を作る印）}。
 * 以前の形式（テーマの文字列だけの配列）は、ドラフトの情報（タイトル・作成日）を補って新しい形式に直して保存し直す。
 */
async function readHistory() {
  const raw = await readJson(HISTORY, []);
  let changed = false;
  const metas = [];
  const out = [];
  for (const h of Array.isArray(raw) ? raw : []) {
    if (typeof h === 'string' || !h.id) {
      changed = true;
      const e = typeof h === 'string' ? { theme: h } : { ...h };
      if (!metas.length) {
        for (const dir of [PENDING, IMPORTED]) {
          let names = [];
          try { names = await fs.readdir(dir); } catch { /* 無い */ }
          for (const n of names) { const m = await readJson(path.join(dir, n, 'meta.json'), null); if (m) metas.push(m); }
        }
      }
      const m = metas.find((x) => x.theme === e.theme);
      out.push({ id: newHistId(), part: 1, source: 'auto', ...e, ...(m && !e.title ? { title: m.title } : {}), ...(m && !e.createdAt ? { createdAt: m.createdAt } : {}), ...(m && !e.mode ? { mode: m.mode === 'keyword' ? 'keyword' : 'news' } : {}), ...(m && !e.draftId ? { draftId: m.id } : {}) });
    } else out.push(h);
  }
  if (changed) await writeJson(HISTORY, out);
  return out;
}

const getSchedule = async () => ({ ...DEFAULT_SCHEDULE, ...(await readJson(path.join(ROOT, 'schedule.json'), {})) });

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const normDays = (v) => { const d = Array.from(new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))).sort((a, b) => a - b); return d.length ? d : [0, 1, 2, 3, 4, 5, 6]; };
const normTime = (t, def) => (/^\d{1,2}:\d{2}$/.test(String(t || '')) ? String(t).padStart(5, '0') : def);
const normKeywords = (list) => (Array.isArray(list) ? list : []).map((k) => ({ theme: String(k && k.theme || '').trim(), mode: k && k.mode === 'keyword' ? 'keyword' : 'news', ...(k && k.urgent ? { urgent: true } : {}), ...(k && k.note && String(k.note).trim() ? { note: String(k.note).trim().slice(0, 500) } : {}) })).filter((k) => k.theme);
const normGenres = (list) => (Array.isArray(list) ? list : []).map(String).filter((g) => /^[a-z-]{2,30}$/.test(g)).slice(0, 10);

/**
 * Windowsのタスクスケジューラに、定期の自動実行（朝・昼など）を登録（オフなら解除）する。スリープ中でも起こして実行する。
 * 1つ目（朝）はタスク「DDDashboard AutoDraft」、2つ目以降は「DDDashboard AutoDraft <id>」（auto-draft.mjs に --slot <id> を渡す）。
 * 曜日を絞ったときは毎週の指定した曜日に、全部なら毎日実行する。
 */
function registerTask(s) {
  const jobs = [{ name: TASK_NAME, slot: null, cfg: s }, ...(Array.isArray(s.extra) ? s.extra : []).map((x) => ({ name: `${TASK_NAME} ${x.id}`, slot: x.id, cfg: x }))];
  return Promise.all(jobs.map((j) => registerOne(j.name, j.slot, j.cfg))).then((rs) => {
    const bad = rs.find((r) => !r.ok);
    return bad || { ok: true };
  });
}
function registerOne(taskName, slot, c) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') { resolve({ ok: false, error: 'Windows専用' }); return; }
    const root = path.join(__dirname, '..');
    const days = normDays(c.days);
    const trigger = days.length === 7 ? `-Daily -At '${c.time}'` : `-Weekly -DaysOfWeek ${days.map((d) => DAY_NAMES[d]).join(',')} -At '${c.time}'`;
    const slotArg = slot ? ` --slot ${slot}` : '';
    const script = c.enabled
      // 黒い画面（コンソール）を出さないよう、scripts/run-hidden.vbs 経由で node を実行する
      ? `$a = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument '"${root}\\scripts\\run-hidden.vbs" "${process.execPath}" "${root}\\scripts\\auto-draft.mjs"${slotArg}' -WorkingDirectory '${root}';` +
        `$t = New-ScheduledTaskTrigger ${trigger};` +
        `$st = New-ScheduledTaskSettingsSet -WakeToRun -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2);` +
        `$p = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive;` +
        `Register-ScheduledTask -TaskName '${taskName}' -Action $a -Trigger $t -Settings $st -Principal $p -Force | Out-Null`
      : `Unregister-ScheduledTask -TaskName '${taskName}' -Confirm:$false -ErrorAction SilentlyContinue`;
    execFile('powershell', ['-NoProfile', '-Command', script], { windowsHide: true }, (err, out, errOut) => resolve(err ? { ok: false, error: String(errOut || err.message).slice(0, 300) } : { ok: true }));
  });
}

/**
 * 「すぐ作成」の予約を、10分ごとの予約チェックを待たずに作り始める（auto-draft.mjs --urgent を裏で起動する）。
 * 読み上げサーバーを起動し直したとき（起動用バッチが前のサーバーの画面ごと閉じる）に一緒に止まらないよう、
 * サーバーの子プロセスにせず、Windowsに別の処理として起動してもらう（Win32_Process.Create）。
 */
let lastUrgentKick = 0;
function kickUrgent() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') { resolve({ ok: false, error: 'Windows専用' }); return; }
    const root = path.join(__dirname, '..');
    const q = (s) => String(s).replace(/'/g, "''");
    const cmdLine = `wscript.exe "${root}\\scripts\\run-hidden.vbs" "${process.execPath}" "${root}\\scripts\\auto-draft.mjs" --urgent`;
    const script = `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${q(cmdLine)}'; CurrentDirectory = '${q(root)}' }; if ($r.ReturnValue -ne 0) { throw "Win32_Process.Create: $($r.ReturnValue)" }`;
    execFile('powershell', ['-NoProfile', '-Command', script], { windowsHide: true }, (err, out, errOut) => resolve(err ? { ok: false, error: String(errOut || err.message).slice(0, 300) } : { ok: true }));
  });
}

async function listDrafts() {
  let names = [];
  try { names = await fs.readdir(PENDING); } catch { return []; }
  const out = [];
  for (const n of names) { const m = await readJson(path.join(PENDING, n, 'meta.json'), null); if (m) out.push(m); }
  return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/**
 * 取り込み済みのドラフト（drafts/imported）と、別の台本を開く前に自動で残した控え（backup-…）。新しい順に最大 limit 件。
 * dir＝フォルダ名（もう一度開くときに使う）、importedAt＝取り込んだ／控えを残した時刻
 */
async function listImported(limit = 15) {
  let names = [];
  try { names = await fs.readdir(IMPORTED); } catch { return []; }
  const out = [];
  for (const n of names) {
    const m = await readJson(path.join(IMPORTED, n, 'meta.json'), null);
    if (!m) continue;
    const t = Number((n.match(/-(\d{12,})$/) || [])[1]) || m.createdAt || 0;
    out.push({ ...m, dir: n, importedAt: t });
  }
  return out.sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0)).slice(0, limit);
}
const draftDir = (u) => (u.searchParams.get('imported') ? path.join(IMPORTED, safe(u.searchParams.get('imported'))) : path.join(PENDING, safe(u.searchParams.get('draft'))));

const cleanLine = (l) => l.replace(/\*\*/g, '').replace(/^\s*(?:[-・*•]|[0-9０-９]{1,2}\s*[.．)）、])\s*/, '').replace(/^[「『]|[」』]$/g, '').trim();
const okTheme = (l) => l && l.length <= 40 && !/[:：]$/.test(l) && !/^(以下|次の|こちら|上記|※)/.test(l);

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const jaDate = (d) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
/** 話題の鮮度：今日から何日前までの報道を「今の話題」とみなすか */
const FRESH_DAYS = 4;

/** 「ジャンル｜YYYY-MM-DD｜テーマ」または「YYYY-MM-DD｜テーマ」の行を読む（日付が無い・読めない行は null） */
function parseThemeLine(raw) {
  const l = cleanLine(raw);
  const parts = l.split(/\s*[|｜]\s*/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const di = parts.findIndex((x) => /^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?$/.test(x));
  if (di < 0) return null;
  const m = parts[di].match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/);
  const date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const rest = parts.filter((_, i) => i !== di);
  const theme = cleanLine(rest[rest.length - 1] || '');
  const genre = rest.length >= 2 ? rest[0] : '';
  return { genre, date, theme };
}
/** 日付が今日から FRESH_DAYS 日以内か（未来の日付は1日まで許す） */
function isFreshDate(date, now = new Date()) {
  const t = Date.parse(`${date}T00:00:00`);
  if (!Number.isFinite(t)) return false;
  const today = Date.parse(`${ymd(now)}T00:00:00`);
  const diff = (today - t) / 86400000;
  return diff >= -1 && diff <= FRESH_DAYS;
}

/**
 * 候補のテーマが「今」の話題か、Gemini（Google検索）にもう一度確かめる。
 * 過去の同じ時期（前年・前々年の同じ日付）の出来事を今の話題と取り違えることがあったため。
 * 確認できなかった（エラー）ときは、日付の確認だけで通す。
 */
async function verifyFresh(researchWithGemini, list, now = new Date()) {
  if (!list.length) return list;
  const prompt = `今日は${jaDate(now)}です。次の各テーマについて、Web検索でこの話題の最新の報道日を確認し、今日から${FRESH_DAYS}日以内（${ymd(new Date(now.getTime() - FRESH_DAYS * 86400000))}〜${ymd(now)}）に新しい動き・報道があるかを判定してください。\n` +
    `年に注意してください。前年・前々年などの同じ時期の出来事は「いいえ」です。\n` +
    `出力は1行に1件、「番号｜最新の報道日（YYYY-MM-DD）｜はい または いいえ」の形だけで書いてください（説明・前置きは書かない）。\n` +
    list.map((x, i) => `${i + 1}. ${x.theme}`).join('\n');
  let r;
  try { r = await researchWithGemini(prompt); } catch { return list; }
  if (!r || (r.error && !r.text)) return list;
  const verdict = new Map();
  for (const raw of String(r.text || '').split(/\r?\n/)) {
    const m = cleanLine(raw).match(/^(\d{1,2})\s*[|｜.．]\s*(\d{4}[-/]\d{1,2}[-/]\d{1,2})?\s*[|｜]?\s*(はい|いいえ)/);
    if (!m) continue;
    const ok = m[3] === 'はい' && (!m[2] || isFreshDate(m[2].replace(/\//g, '-').replace(/-(\d)(?=-|$)/g, '-0$1'), now));
    verdict.set(Number(m[1]) - 1, ok);
  }
  if (!verdict.size) return list; // 形式どおりに返らなかったときは日付の確認だけで通す
  return list.filter((_, i) => verdict.get(i) !== false && verdict.has(i));
}

/**
 * 直近（今日から FRESH_DAYS 日以内）に話題になったニュースから、解説動画のテーマ候補をGemini（Google検索）で集める。
 * 各候補には報道日を付けてもらい、古い日付・日付の無い候補は除き、最後にもう一度「今の話題か」を確かめる。
 * genres（{label, hint}）を渡すと、ジャンルごとに候補を集め、[{ genre, theme, date }] も返す
 */
async function trending(researchWithGemini, n, exclude, genres, preferToday = false) {
  const now = new Date();
  const from = new Date(now.getTime() - FRESH_DAYS * 86400000);
  const period = `${jaDate(from)}〜${jaDate(now)}`;
  const ex = exclude.length ? `\n次の話題は過去に動画にしたので、同じ話題（言い方を変えたものも含む）は除いてください：${exclude.slice(-120).join('、')}` : '';
  const freshRule = `今日は${jaDate(now)}です。${period}に報道された新しい出来事・発表だけにしてください。年に注意し、前年・前々年など過去の同じ時期の出来事は絶対に含めないでください。最新のWeb情報で、報道日を確認したものだけにしてください。` +
    (preferToday ? `できるだけ今日（${jaDate(now)}）報道された最新のニュースを優先してください。` : '');
  const uniq = [];
  for (const g of Array.isArray(genres) ? genres : []) if (g && g.label && !uniq.some((u) => u.label === g.label)) uniq.push(g);
  let prompt;
  if (uniq.length) {
    const per = Math.max(3, Math.ceil(n / uniq.length) + 2);
    prompt = `直近に話題になったニュースの中から、「ニュース・キーワード解説」のYouTube動画のテーマに向くものを、次のジャンルごとに${per}件ずつ挙げてください。${freshRule}\n${uniq.map((g) => `・${g.label}：${g.hint || ''}`).join('\n')}\n出力は1行に1件、「ジャンル名｜報道日（YYYY-MM-DD）｜テーマ」の形（テーマは30字以内の日本語。例：日本経済｜${ymd(now)}｜日銀が政策金利を0.75%に引き上げ）。ジャンル名は上の名前をそのまま使ってください。番号・記号・説明・前置きは書かないでください。${ex}`;
  } else {
    prompt = `直近に日本で話題になったニュース（経済・金融・マーケット・ビジネス・テクノロジー・社会）の中から、「ニュース・キーワード解説」のYouTube動画のテーマに向くものを${n + 5}件挙げてください。${freshRule}\n出力は1行に1件、「報道日（YYYY-MM-DD）｜テーマ」の形（テーマは30字以内の日本語。例：${ymd(now)}｜日銀が政策金利を0.75%に引き上げ）。番号・記号・説明・前置きは書かないでください。${ex}`;
  }
  const r = await researchWithGemini(prompt);
  if (r.error && !r.text) throw new Error(r.error);
  let items = [];
  for (const raw of String(r.text || '').split(/\r?\n/)) {
    const x = parseThemeLine(raw);
    if (!x || !okTheme(x.theme) || !isFreshDate(x.date, now)) continue;
    const g = uniq.length ? uniq.find((u) => x.genre.includes(u.label)) : null;
    if (uniq.length && !g) continue;
    items.push({ genre: g ? g.label : '', theme: x.theme, date: x.date });
  }
  items = await verifyFresh(researchWithGemini, items, now);
  return { themes: items.map((x) => x.theme), items: uniq.length ? items : [] };
}

/** 「YYYY-MM-DD｜テーマ｜ひとこと」の行を読む（日付が無い・読めない行は null） */
function parseCandidateLine(raw) {
  const parts = cleanLine(raw).split(/\s*[|｜]\s*/).map((x) => x.trim()).filter(Boolean);
  const di = parts.findIndex((x) => /^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?$/.test(x));
  if (di < 0 || parts.length < 2) return null;
  const m = parts[di].match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/);
  const date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const rest = parts.filter((_, i) => i !== di).map((x) => cleanLine(x));
  return { date, theme: rest[0] || '', summary: rest.slice(1).join(' ').slice(0, 80) };
}

/**
 * 動画作成画面の「ニュースを探す／キーワードを探す」：直近（今日から FRESH_DAYS 日以内）の報道から、
 * ニュースのテーマ（kind='news'）または今話題の用語（kind='keyword'）の候補を n 件集める。
 * 各候補には報道日と「なぜ今話題か」のひとことを付け、古い話題は除く（最後にもう一度「今の話題か」を確かめる）。
 */
async function candidates(researchWithGemini, kind, n, exclude) {
  const now = new Date();
  const from = new Date(now.getTime() - FRESH_DAYS * 86400000);
  const period = `${jaDate(from)}〜${jaDate(now)}`;
  const ex = exclude.length ? `\n次の話題は過去に動画にしたので、同じ話題（言い方を変えたものも含む）は除いてください：${exclude.slice(-120).join('、')}` : '';
  const freshRule = `今日は${jaDate(now)}です。${period}に報道された新しい出来事・発表に関するものだけにしてください。年に注意し、前年・前々年など過去の同じ時期の出来事は絶対に含めないでください。最新のWeb情報で、報道日を確認したものだけにしてください。`;
  const want = n + 5;
  const prompt = kind === 'keyword'
    ? `直近のニュースでよく使われている・話題になっている、経済・金融・投資・マーケット・ビジネス・テクノロジー・政策の用語・キーワード（例：黄金株、TOB、利下げ、生成AI、関税）の中から、「キーワード（用語）解説」のYouTube動画のテーマに向くものを${want}件挙げてください。${freshRule}どの用語も、直近の報道で「なぜ今話題か」が確認できるものにしてください。いろいろな分野から選び、同じ出来事の用語ばかりにしないでください。\n出力は1行に1件、「報道日（YYYY-MM-DD）｜用語（20字以内）｜今話題の理由（40字以内）」の形だけで書いてください（例：${ymd(now)}｜黄金株｜東京電力の再編で国が保有する方針と報道）。番号・記号・説明・前置きは書かないでください。${ex}`
    : `直近に話題になったニュース（日本と世界の経済・金融・マーケット・企業・政策・テクノロジー・社会）の中から、「ニュース解説」のYouTube動画のテーマに向くものを${want}件挙げてください。${freshRule}いろいろな分野から選んでください。\n出力は1行に1件、「報道日（YYYY-MM-DD）｜テーマ（30字以内）｜ひとこと説明（40字以内）」の形だけで書いてください（例：${ymd(now)}｜日銀が政策金利を0.75%に引き上げ｜17年ぶりの水準、住宅ローン金利にも影響）。番号・記号・説明・前置きは書かないでください。${ex}`;
  const r = await researchWithGemini(prompt);
  if (r.error && !r.text) throw new Error(r.error);
  let items = [];
  const seen = new Set();
  for (const raw of String(r.text || '').split(/\r?\n/)) {
    const x = parseCandidateLine(raw);
    if (!x || !okTheme(x.theme) || !isFreshDate(x.date, now)) continue;
    const key = x.theme.replace(/[\s　]/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(x);
  }
  items = await verifyFresh(researchWithGemini, items, now);
  items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { items: items.slice(0, n) };
}

/** 処理したら true を返す */
async function handleDrafts(req, res, pathname, deps) {
  if (pathname !== '/api/drafts' && pathname !== '/api/drafts/blob') return false;
  if (!deps.isLocal(req)) { send(res, 403, { error: 'forbidden' }); return true; }
  const u = new URL(req.url, 'http://localhost');
  try {
    if (pathname === '/api/drafts/blob') {
      const f = path.join(draftDir(u), 'blobs', safe(u.searchParams.get('key')));
      if (req.method === 'POST') {
        await fs.mkdir(path.dirname(f), { recursive: true });
        await fs.writeFile(f, await readRaw(req));
        await fs.writeFile(f + '.type', req.headers['content-type'] || 'application/octet-stream');
        send(res, 200, { ok: true });
      } else {
        try {
          const data = await fs.readFile(f);
          const type = await fs.readFile(f + '.type', 'utf-8').catch(() => 'application/octet-stream');
          res.writeHead(200, { 'Content-Type': type }); res.end(data);
        } catch { send(res, 404, { error: 'not found' }); }
      }
      return true;
    }
    if (req.method === 'GET') {
      const id = u.searchParams.get('draft') || u.searchParams.get('imported');
      if (id) {
        const p = await readJson(path.join(draftDir(u), 'project.json'), null);
        send(res, p ? 200 : 404, p ? { project: p } : { error: 'ドラフトが見つかりません' });
        return true;
      }
      const [schedule, history, status, drafts, importedDrafts] = await Promise.all([getSchedule(), readHistory(), readJson(path.join(ROOT, 'status.json'), { state: 'idle' }), listDrafts(), listImported()]);
      send(res, 200, { schedule, history, status, drafts, importedDrafts });
      return true;
    }
    const b = JSON.parse((await readRaw(req)).toString('utf-8') || '{}');
    switch (b.action) {
      case 'schedule': {
        const s = b.schedule || {};
        const next = {
          // 1つ目（朝）の定期の作成
          ...(s.name ? { name: String(s.name).slice(0, 10) } : {}),
          enabled: !!s.enabled,
          count: Math.max(1, Math.min(10, Math.round(Number(s.count) || 3))),
          time: normTime(s.time, DEFAULT_SCHEDULE.time),
          days: normDays(s.days),
          keywords: normKeywords(s.keywords),
          minutes: Number(s.minutes) || undefined,
          // 画像の自動挿入（スライドの割合・AI生成の割合・画風）。夜間の生成はこの設定を使う
          ...(s.images && typeof s.images === 'object' ? { images: {
            enabled: !!s.images.enabled,
            share: Math.max(0, Math.min(1, Number(s.images.share) || 0)),
            aiShare: Math.max(0, Math.min(1, Number(s.images.aiShare) || 0)),
            // 背景ありスライドの割合（フリー素材の写真を背景に敷く）
            ...(s.images.bgShare != null ? { bgShare: Math.max(0, Math.min(1, Number(s.images.bgShare) || 0)) } : {}),
            style: String(s.images.style || '').slice(0, 300),
          } } : {}),
          // 自動で選ぶテーマのジャンル（空＝全ジャンルからシャッフル）
          genres: normGenres(s.genres),
          // アバター（人物）の表示。false＝人物を出さず、スライドを全画面で表示する（無ければ表示）
          ...(s.avatar === false ? { avatar: false } : s.avatar === true ? { avatar: true } : {}),
          // 2つ目以降（昼など）の定期の作成
          ...(Array.isArray(s.extra) ? { extra: s.extra.slice(0, 3).map((x, i) => ({
            id: /^[a-z0-9-]{1,20}$/.test(String(x && x.id || '')) ? String(x.id) : `slot${i + 2}`,
            name: String(x && x.name || '').slice(0, 10) || `${i + 2}つ目`,
            enabled: !!(x && x.enabled),
            count: Math.max(1, Math.min(10, Math.round(Number(x && x.count) || 1))),
            time: normTime(x && x.time, '12:30'),
            days: normDays(x && x.days),
            keywords: normKeywords(x && x.keywords),
            genres: normGenres(x && x.genres),
          })) } : {}),
        };
        await writeJson(path.join(ROOT, 'schedule.json'), next);
        const reg = b.register === false ? { ok: true } : await registerTask(next);
        send(res, 200, { ok: true, task: reg });
        return true;
      }
      case 'history': {
        // entries：[{theme, title, createdAt, mode, part, source, sequelOf, draftId}]（以前の themes：文字列の配列 も受け付ける）
        const cur = await readHistory();
        const add = [...(Array.isArray(b.entries) ? b.entries : []), ...(Array.isArray(b.themes) ? b.themes.map((t) => ({ theme: t })) : [])];
        for (const a of add) {
          const theme = String(a && a.theme || '').trim();
          if (!theme) continue;
          const e = {
            id: newHistId(), theme, title: String(a.title || '').trim(), createdAt: Number(a.createdAt) || Date.now(),
            mode: a.mode === 'keyword' ? 'keyword' : 'news', part: Math.max(1, Number(a.part) || 1), source: String(a.source || 'auto'),
            ...(a.sequelOf ? { sequelOf: String(a.sequelOf) } : {}), ...(a.draftId ? { draftId: String(a.draftId) } : {}),
          };
          // 同じテーマ・同じ回を12時間以内に作り直した記録は、新しいほうで置き換える（手動で何度も作り直したとき、記録が並ばないように）
          const i = cur.findIndex((x) => x.theme === theme && (x.part || 1) === e.part && Math.abs((x.createdAt || 0) - e.createdAt) < 12 * 3600000);
          if (i >= 0) cur[i] = { ...cur[i], ...e, id: cur[i].id, ...(cur[i].sequel ? { sequel: true } : {}) };
          else cur.push(e);
        }
        await writeJson(HISTORY, cur.slice(-1000));
        send(res, 200, { ok: true });
        return true;
      }
      case 'historyDelete': {
        const cur = await readHistory();
        await writeJson(HISTORY, cur.filter((x) => x.id !== b.id));
        send(res, 200, { ok: true });
        return true;
      }
      case 'historySequel': {
        // 続編を作る印を付け外しする
        const cur = await readHistory();
        const h = cur.find((x) => x.id === b.id);
        if (!h) { send(res, 404, { error: '記録が見つかりません' }); return true; }
        if (b.sequel) h.sequel = true; else delete h.sequel;
        await writeJson(HISTORY, cur);
        send(res, 200, { ok: true });
        return true;
      }
      case 'status': await writeJson(path.join(ROOT, 'status.json'), b.status || {}); send(res, 200, { ok: true }); return true;
      case 'runUrgent': {
        const st = await readJson(path.join(ROOT, 'status.json'), {});
        if (st && st.state === 'running' && st.startedAt && Date.now() - st.startedAt < 2 * 3600000) { send(res, 200, { started: false, running: true, message: 'ほかの動画を作成中です。終わったら続けて作ります' }); return true; }
        const sch = await getSchedule();
        if (!(sch.keywords || []).some((k) => k && k.urgent)) { send(res, 200, { started: false, message: '「すぐ作成」の予約がありません' }); return true; }
        if (Date.now() - lastUrgentKick < 90000) { send(res, 200, { started: true, message: '開始しています' }); return true; }
        lastUrgentKick = Date.now();
        const r = await kickUrgent();
        if (!r.ok) lastUrgentKick = 0;
        send(res, 200, r.ok ? { started: true } : { started: false, message: `開始できませんでした：${r.error}` });
        return true;
      }
      case 'saveDraft':
        await writeJson(path.join(PENDING, safe(b.id), 'project.json'), b.project);
        await writeJson(path.join(PENDING, safe(b.id), 'meta.json'), b.meta);
        send(res, 200, { ok: true });
        return true;
      case 'imported':
        await fs.mkdir(IMPORTED, { recursive: true });
        await fs.rename(path.join(PENDING, safe(b.id)), path.join(IMPORTED, `${safe(b.id)}-${Date.now()}`));
        send(res, 200, { ok: true });
        return true;
      // ドラフト（drafts/pending の id、または drafts/imported の dir）を削除する。drafts/deleted に移して30日間残す
      case 'deleteDraft': {
        const from = b.dir ? path.join(IMPORTED, safe(b.dir)) : path.join(PENDING, safe(b.id));
        if (!b.dir && !b.id) { send(res, 400, { error: 'id がありません' }); return true; }
        try { await fs.access(from); } catch { send(res, 404, { error: 'ドラフトが見つかりません（すでに削除・取り込み済みかもしれません）' }); return true; }
        await fs.mkdir(DELETED, { recursive: true });
        await fs.rename(from, path.join(DELETED, `${path.basename(from)}-deleted-${Date.now()}`));
        // 30日より前に削除したものを片付ける
        try {
          for (const n of await fs.readdir(DELETED)) {
            const t = Number((n.match(/-deleted-(\d{12,})$/) || [])[1]);
            if (t && Date.now() - t > DELETED_KEEP_DAYS * 86400000) await fs.rm(path.join(DELETED, n), { recursive: true, force: true });
          }
        } catch { /* 片付けに失敗しても削除は成功扱い */ }
        send(res, 200, { ok: true });
        return true;
      }
      // 別の台本（ドラフト）を開く前に、今開いている台本の控えを残す（あとで「もう一度開く」から戻せる）
      case 'backup': {
        await fs.mkdir(IMPORTED, { recursive: true });
        const dir = path.join(IMPORTED, `backup-${Date.now()}`);
        await writeJson(path.join(dir, 'project.json'), b.project);
        await writeJson(path.join(dir, 'meta.json'), { ...(b.meta || {}), id: `backup-${Date.now()}`, source: 'backup', images: [] });
        send(res, 200, { ok: true });
        return true;
      }
      case 'trending': {
        const out = await trending(deps.researchWithGemini, Math.max(1, Number(b.count) || 3), Array.isArray(b.exclude) ? b.exclude.map(String) : [], Array.isArray(b.genres) ? b.genres : null, !!b.preferToday);
        send(res, 200, out);
        return true;
      }
      case 'candidates': {
        const out = await candidates(deps.researchWithGemini, b.kind === 'keyword' ? 'keyword' : 'news', Math.min(20, Math.max(1, Number(b.count) || 10)), Array.isArray(b.exclude) ? b.exclude.map(String) : []);
        send(res, 200, out);
        return true;
      }
      default: send(res, 400, { error: 'unknown action' }); return true;
    }
  } catch (e) {
    send(res, 500, { error: e && e.message ? e.message : String(e) });
    return true;
  }
}

module.exports = { handleDrafts, _test: { parseThemeLine, parseCandidateLine, isFreshDate, verifyFresh, trending, candidates } };
