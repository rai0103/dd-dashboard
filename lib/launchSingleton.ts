// 起動のショートカットで開いた最新のダッシュボード画面だけを残す。
// 起動用スクリプト（scripts/launch-and-open.js）は、ブラウザで開くURLに「?launch=<時刻>」を付ける。
// その画面が開くと同じ種類の画面（同じパス）に知らせ、古い画面は自分を閉じる（閉じられない場合は onStale で「古い画面」と表示する）。
// 解説動画・グラフ作成などの別の画面（パスが違う）は閉じない（編集中の作業を残すため）。
const CHANNEL = 'dd-dashboard-launch';

export function setupLaunchSingleton(onStale: () => void): () => void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return () => {};
  const path = window.location.pathname;
  const url = new URL(window.location.href);
  const launch = Number(url.searchParams.get('launch')) || 0;
  const myTs = launch || Date.now();
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e) => {
    const m = e.data || {};
    if (m.type !== 'launched' || m.path !== path || !(m.ts > myTs)) return;
    // 新しく開いた画面がある：この画面（古い）は閉じる。スクリプトで閉じられないタブなら「古い画面」と表示する
    try { window.close(); } catch { /* 無視 */ }
    setTimeout(() => { if (!window.closed) onStale(); }, 300);
  };
  if (launch) {
    ch.postMessage({ type: 'launched', path, ts: launch });
    // アドレス欄から ?launch= を消す（再読み込みで、ほかの画面を閉じ直さないように）
    url.searchParams.delete('launch');
    try { window.history.replaceState(null, '', url.pathname + url.search + url.hash); } catch { /* 無視 */ }
  }
  return () => ch.close();
}
