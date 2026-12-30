// Entries are stored on the phone first, then sent; survives lost connection on the shop floor.
import { db } from './api.js';
const KEY = 'queue';
export const pending = uid => JSON.parse(localStorage.getItem(KEY) || '[]').filter(e => !uid || e.user_id === uid);
const write = q => localStorage.setItem(KEY, JSON.stringify(q));
export const enqueue = e => write([...pending().filter(x => x.id !== e.id), e]);
export const drop = id => write(pending().filter(x => x.id !== id));
let running = null;
export function sync(uid) {
  return running ||= (async () => {
    let error = null;
    for (const item of pending(uid)) {
      const { error: _, ...row } = item;
      try {
        await db('rr_entries?on_conflict=id', { method: 'POST', body: row, prefer: 'resolution=merge-duplicates' });
        drop(row.id);
      } catch (e) {
        error = e.message;
        if (!e.status || e.status === 401) break;
        enqueue({ ...row, error: e.message });
      }
    }
    return error;
  })().finally(() => running = null);
}
