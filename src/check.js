import { fieldsFor, has, derive, isTime } from './fields.js';
import { HOURS, mins, offset } from './date.js';

// Each problem points at a field so the user can jump straight to it. `block` stops saving.
export function problems(e) {
  const d = derive(e.machine, e.kind, e.data), out = [];
  const add = (key, text, block) => out.push({ key, text, block });
  if (!e.machine) add('machine', 'دستگاه انتخاب نشده', true);
  const fields = e.machine ? fieldsFor(e.machine, e.kind) : [];
  for (const f of fields) {
    if (f.type === 'time' && has(d[f.key]) && !isTime(d[f.key])) add(f.key, `${f.title} نادرست است`, true);
    else if (f.type === 'signed' && has(d[f.key]) && !/^[+-](\d|\.\d)/.test(d[f.key])) add(f.key, `مثبت یا منفی بودن ${f.title} را انتخاب کنید`, true);
    else if (f.req && !has(d[f.key])) add(f.type === 'auto' ? 'radius' : f.key, `${f.title} قید نشده`, f.must);
  }
  if (has(d.rem_width) !== has(d.rem_radius))
    add(has(d.rem_width) ? 'rem_radius' : 'rem_width', `${has(d.rem_width) ? 'شعاع' : 'عرض'} باقی‌مانده قید نشده`);
  if (Number(d.marks_new || 0) + Number(d.marks_old || 0) > 0 && !has(d.mark_code)) add('mark_code', 'کد علامت قید نشده');
  if (has(d.in_thickness) && has(d.out_thickness) && Number(d.in_thickness) < Number(d.out_thickness))
    add('in_thickness', 'ضخامت ورودی نباید کمتر از ضخامت خروجی باشد', true);
  if (has(d.scrap) && d.scrap < 0) add('radius', `وزن خروجی و باقی‌مانده ${-d.scrap} کیلو بیشتر از ورودی است`);
  return out;
}

const hm = m => `${String(Math.floor((m % 1440) / 60)).padStart(2,'0')}:${String(m % 60).padStart(2,'0')}`;

export const byTime = (a, b) => a.report_date.localeCompare(b.report_date)
  || (a.shift === b.shift ? 0 : a.shift === 'morning' ? -1 : 1)
  || (isTime(a.data.start) ? offset(a.data.start, a.shift) : 9999) - (isTime(b.data.start) ? offset(b.data.start, b.shift) : 9999)
  || a.machine.localeCompare(b.machine);

// Gaps and overlaps of the recorded times, per date + shift + machine.
export function coverage(entries) {
  const groups = new Map();
  for (const e of entries) {
    const k = [e.report_date, e.shift, e.machine].join('|');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  return [...groups].filter(([, l]) => HOURS[l[0].shift]).map(([k, list]) => {
    const [date, shift, machine] = k.split('|');
    const base = mins(HOURS[shift][0]), length = (mins(HOURS[shift][1]) - base + 1440) % 1440 || 1440;
    const spans = list.filter(e => isTime(e.data.start) && isTime(e.data.end)).map(e => {
      const a = offset(e.data.start, shift);
      return [a, a + (mins(e.data.end) - mins(e.data.start) + 1440) % 1440];
    }).sort((x, y) => x[0] - y[0]);
    const issues = [], range = (a, b) => `${hm((base + a + 1440) % 1440)} تا ${hm((base + b + 1440) % 1440)} (${b - a} دقیقه)`;
    let at = 0;
    for (const [i, [a, b]] of spans.entries()) {
      if (a > at) issues.push('زمان ثبت‌نشده ' + range(at, a));
      else if (a < at && i > 0) issues.push('هم‌پوشانی ' + range(a, Math.min(at, b)));
      at = Math.max(at, b);
    }
    if (at < length) issues.push('زمان ثبت‌نشده ' + range(at, length));
    if (at > length) issues.push(`${at - length} دقیقه بعد از پایان شیفت`);
    const bad = list.filter(e => problems(e).length).length;
    return { date, shift, machine, count: list.length, bad, issues, users: [...new Set(list.map(e => e.user_id))] };
  }).sort((a, b) => b.date.localeCompare(a.date) || a.machine.localeCompare(b.machine));
}
