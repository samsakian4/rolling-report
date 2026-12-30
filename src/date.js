import * as j from 'jalaali-js';
const p = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
export const toJ = s => { const [y,m,d] = s.split('-').map(Number); return j.toJalaali(y,m,d); };
export const fromJ = (y,m,d) => { const g = j.toGregorian(y, m, Math.min(d, j.jalaaliMonthLength(y,m))); return `${g.gy}-${p(g.gm)}-${p(g.gd)}`; };
export const jstr = s => { const x = toJ(s); return `${x.jy}/${p(x.jm)}/${p(x.jd)}`; };
export const monthLength = j.jalaaliMonthLength;
export const MONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const WEEK = ['یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه','شنبه'];
export const jlong = s => { const x = toJ(s); return `${WEEK[new Date(s + 'T12:00').getDay()]} ${x.jd} ${MONTHS[x.jm - 1]} ${x.jy}`; };

// Keep in step with rr_settings.shifts in the database.
export const HOURS = { morning: ['07:00', '19:00'], night: ['19:00', '07:00'] };
export const GRACE = 20 * 60000, EDIT_LIMIT = 6 * 3600000;
export const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
export function currentShift(now = new Date()) {
  const h = now.getHours();
  const day = new Date(now);
  if (h < 7) day.setDate(day.getDate() - 1);
  return { date: iso(day), shift: h >= 7 && h < 19 ? 'morning' : 'night' };
}
export function shiftEnd(date, shift) {
  const d = new Date(`${date}T${HOURS[shift][1]}`);
  if (HOURS[shift][1] <= HOURS[shift][0]) d.setDate(d.getDate() + 1);
  return d;
}
// Shifts an operator may record for right now: the running one, plus the one that just ended.
export function openShifts(now = new Date()) {
  const cur = currentShift(now), prev = currentShift(new Date(now - GRACE));
  return prev.shift === cur.shift && prev.date === cur.date ? [cur] : [cur, prev];
}
export const deadline = e => Math.min(Date.parse(e.created_at) + EDIT_LIMIT, +shiftEnd(e.report_date, e.shift) + GRACE);
export const canEdit = e => Date.now() <= deadline(e);
export const clock = t => new Date(t).toTimeString().slice(0, 5);
// minutes from the start of the shift (slightly early times become negative)
export function offset(time, shift) {
  let m = (mins(time) - mins(HOURS[shift][0]) + 1440) % 1440;
  return m > 1260 ? m - 1440 : m;
}
