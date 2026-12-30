import { fieldsFor, has, scrapOf, isTime } from './fields.js';

export function problems(e) {
  const d = e.data, out = [];
  const missing = fieldsFor(e.machine, e.kind).filter(f => f.req && !has(d[f.key])).map(f => f.title);
  if (Number(d.marks_new) + Number(d.marks_old || 0) > 0 && !has(d.mark_code)) missing.push('کد علامت');
  if (missing.length) out.push('ناقص: ' + missing.join('، '));
  if ((has(d.start) && !isTime(d.start)) || (has(d.end) && !isTime(d.end))) out.push('ساعت نامعتبر');
  const s = scrapOf(d);
  if (s !== '' && s < 0) out.push(`وزن خروجی و باقی‌مانده ${-s} کیلو بیشتر از ورودی`);
  return out;
}

const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
const hm = m => `${String(Math.floor((m % 1440) / 60)).padStart(2,'0')}:${String(m % 60).padStart(2,'0')}`;

// Gaps and overlaps of the recorded times, per date + shift + machine.
export function coverage(entries, shifts) {
  const groups = new Map();
  for (const e of entries) {
    const k = [e.report_date, e.shift, e.machine].join('|');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  return [...groups].map(([k, list]) => {
    const [date, shift, machine] = k.split('|');
    const [from, to] = shifts[shift], base = mins(from);
    const length = (mins(to) - base + 1440) % 1440 || 1440;
    const spans = list.filter(e => isTime(e.data.start) && isTime(e.data.end)).map(e => {
      let a = (mins(e.data.start) - base + 1440) % 1440;
      if (a > 1260) a -= 1440;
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
