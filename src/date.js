import * as j from 'jalaali-js';
const p = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
export const toJ = s => { const [y,m,d] = s.split('-').map(Number); return j.toJalaali(y,m,d); };
export const fromJ = (y,m,d) => { const g = j.toGregorian(y, m, Math.min(d, j.jalaaliMonthLength(y,m))); return `${g.gy}-${p(g.gm)}-${p(g.gd)}`; };
export const jstr = s => { const x = toJ(s); return `${x.jy}/${p(x.jm)}/${p(x.jd)}`; };
export const monthLength = j.jalaaliMonthLength;
export const MONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
export function currentShift(now = new Date()) {
  const h = now.getHours();
  const shift = h >= 7 && h < 15 ? 'morning' : h >= 15 && h < 19 ? 'evening' : 'night';
  const day = new Date(now);
  if (h < 7) day.setDate(day.getDate() - 1);
  return { date: iso(day), shift };
}
