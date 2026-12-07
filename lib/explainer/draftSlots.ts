// 自動ドラフトの「定期の作成」（朝・昼など）。予約（drafts/schedule.json）の形：
//   いちばん上の enabled・time・days・count・genres・keywords ＝ 1つ目（朝）の設定（以前の形のまま）
//   extra：2つ目以降（昼など）の設定 [{ id, name, enabled, time, days, count, genres, keywords }]
//   minutes・images は全体で共通
// 「すぐ」の予約（urgent）は1つ目（朝）の予約テーマに入れる。
// importは外部依存なしのため、`node --test` から直接実行できる。

export interface SlotKeyword { theme: string; mode: 'news' | 'keyword'; urgent?: boolean; note?: string }
export interface DraftSlot { id: string; name: string; enabled: boolean; time: string; days: number[]; count: number; genres: string[]; keywords: SlotKeyword[] }

export const DAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const MAIN_SLOT = 'main';
/** 2つ目（昼）の既定：オフ・平日の12:30・1本 */
export const DEFAULT_NOON: DraftSlot = { id: 'noon', name: '昼', enabled: false, time: '12:30', days: [1, 2, 3, 4, 5], count: 1, genres: [], keywords: [] };

/** 曜日（0＝日〜6＝土）をそろえる。空・不正なら毎日 */
export function normDays(v: unknown): number[] {
  const d = Array.from(new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))).sort((a, b) => a - b);
  return d.length ? d : ALL_DAYS.slice();
}

/** 曜日の表示（毎日・平日・土日・月・水・金 など） */
export function daysLabel(days: number[]): string {
  const d = normDays(days);
  if (d.length === 7) return '毎日';
  if (d.join() === '1,2,3,4,5') return '平日';
  if (d.join() === '0,6') return '土日';
  return d.map((i) => DAY_LABELS[i]).join('・');
}

/** その日（date の曜日）に作る設定か */
export const runsOn = (slot: Pick<DraftSlot, 'days'>, date: Date = new Date()): boolean => normDays(slot.days).includes(date.getDay());

const slotFrom = (s: any, id: string, name: string, def: Partial<DraftSlot> = {}): DraftSlot => ({
  id,
  name: String(s?.name || def.name || name),
  enabled: s?.enabled != null ? !!s.enabled : !!def.enabled,
  time: /^\d{1,2}:\d{2}$/.test(String(s?.time || '')) ? String(s.time).padStart(5, '0') : (def.time || '03:30'),
  days: normDays(s?.days ?? def.days),
  count: Math.max(1, Math.min(10, Math.round(Number(s?.count ?? def.count) || 1))),
  genres: Array.isArray(s?.genres) ? s.genres.map(String) : (def.genres || []),
  keywords: Array.isArray(s?.keywords) ? s.keywords : (def.keywords || []),
});

/** 予約から、定期の作成の一覧（1つ目＝朝、2つ目以降＝extra。extra が無ければ昼を既定で足す） */
export function slotsOf(schedule: any): DraftSlot[] {
  const main = slotFrom(schedule, MAIN_SLOT, '朝');
  const extra = Array.isArray(schedule?.extra) && schedule.extra.length ? schedule.extra : [DEFAULT_NOON];
  return [main, ...extra.map((x: any, i: number) => slotFrom(x, String(x?.id || `slot${i + 2}`), i === 0 ? '昼' : `${i + 2}つ目`, i === 0 ? DEFAULT_NOON : {}))];
}

/** 定期の作成の一覧を、予約の形に戻す（minutes・images などほかの項目はそのまま） */
export function scheduleFromSlots(base: any, slots: DraftSlot[]): any {
  const [m, ...ex] = slots;
  return {
    ...base,
    name: m.name, enabled: m.enabled, time: m.time, days: normDays(m.days), count: m.count, genres: m.genres, keywords: m.keywords,
    extra: ex.map((x) => ({ id: x.id, name: x.name, enabled: x.enabled, time: x.time, days: normDays(x.days), count: x.count, genres: x.genres, keywords: x.keywords })),
  };
}

/** 指定した定期の作成の設定（無ければ1つ目） */
export function slotSettings(schedule: any, id: string | null | undefined): DraftSlot {
  const all = slotsOf(schedule);
  return all.find((s) => s.id === (id || MAIN_SLOT)) || all[0];
}

/** 作り終えた予約テーマを、その定期の作成の予約から外した予約を返す */
export function removeKeywordFromSlot(schedule: any, id: string | null | undefined, theme: string): any {
  const slots = slotsOf(schedule).map((s) => (s.id === (id || MAIN_SLOT) ? { ...s, keywords: s.keywords.filter((k) => k.theme !== theme) } : s));
  return scheduleFromSlots(schedule, slots);
}

/** 昼など、朝より後の時刻の作成か（その日に報道された最新のニュースを優先して選ぶ） */
export const prefersToday = (slot: Pick<DraftSlot, 'time'>): boolean => Number(String(slot.time).slice(0, 2)) >= 9;
