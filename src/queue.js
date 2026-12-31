// Entries are stored on the phone first, then sent; survives lost connection on the shop floor.
// Date, shift and times are fixed when the operator saves, not when the phone gets back online.
import { db } from './api.js';
const KEY = 'queue';
export const pending = uid => JSON.parse(localStorage.getItem(KEY) || '[]').filter(e => !uid || e.user_id === uid);
const write = q => localStorage.setItem(KEY, JSON.stringify(q));
export const enqueue = e => write([...pending().filter(x => x.id !== e.id), e]);
export const drop = id => write(pending().filter(x => x.id !== id));
const REASONS = [
  [/rr_window/, 'مهلت ثبت یا ویرایش این گزارش تمام شده است؛ به مدیر اطلاع دهید'],
  [/rr_stale/, 'این گزارش روی سرور اصلاح جدیدتری دارد؛ تغییر شما اعمال نشد'],
  [/rr_thickness_order/, 'ضخامت ورودی نباید کمتر از ضخامت خروجی باشد'],
  [/rr_data_shape/, 'متن گزارش بیش از حد طولانی است'],
  [/row-level security/, 'اجازه ثبت ندارید؛ به مدیر اطلاع دهید']
];
export const explain = m => REASONS.find(([r]) => r.test(m))?.[1] || m;
let running = null;
export function sync(uid) {
  return running ||= (async () => {
    for (const item of pending(uid)) {
      const { error: _, ...row } = item;
      try {
        await db('rr_entries?on_conflict=id', { method: 'POST', body: row, prefer: 'resolution=merge-duplicates' });
        // keep it queued if it was edited again while being sent
        if (pending().find(x => x.id === row.id)?.updated_at === row.updated_at) drop(row.id);
      } catch (e) {
        if (!e.status || e.status === 401 || e.status === 429 || e.status >= 500) break;
        // do not overwrite a newer edit made while this one was being sent
        if (pending().find(x => x.id === row.id)?.updated_at === row.updated_at) enqueue({ ...row, error: explain(e.message) });
      }
    }
  })().finally(() => running = null);
}
