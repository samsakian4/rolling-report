// Entries are stored on the phone first, then sent; survives lost connection on the shop floor.
// Date, shift and times are fixed when the operator saves, not when the phone gets back online.
import { db } from './api.js';
const KEY = 'queue';
export const pending = uid => JSON.parse(localStorage.getItem(KEY) || '[]').filter(e => !uid || e.user_id === uid);
const write = q => localStorage.setItem(KEY, JSON.stringify(q));
export const enqueue = e => write([...pending().filter(x => x.id !== e.id), e]);
export const drop = id => write(pending().filter(x => x.id !== id));
export const explain = m => /rr_window/.test(m) ? 'مهلت ثبت یا ویرایش این گزارش تمام شده است؛ به مدیر اطلاع دهید' : m;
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
        if (!e.status || e.status === 401) break;
        enqueue({ ...row, error: explain(e.message) });
      }
    }
  })().finally(() => running = null);
}
