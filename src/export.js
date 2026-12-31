import { fieldsFor, show, label, has, MACHINES, SHIFTS, PASSES, PROCESSES, STOPS } from './fields.js';
import { problems, coverage, byTime } from './check.js';
import { jstr, iso, clock } from './date.js';

export async function exportExcel(entries, people, from, to) {
  const { default: Excel } = await import('exceljs');
  const wb = new Excel.Workbook();
  const sheet = (name, head, rows) => {
    const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
    ws.addRow(head);
    rows.forEach(r => ws.addRow(r));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } };
    ws.columns.forEach((c, i) => c.width = Math.max(12, String(head[i]).length + 4));
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: head.length } };
  };
  const who = id => people[id] ? `${people[id].first_name} ${people[id].last_name}` : '';
  // when the server first got the record: shows late offline syncs
  const received = t => t ? `${jstr(iso(new Date(t)))} ${clock(t)}` : '';
  const sorted = [...entries].sort(byTime);
  const lead = e => [jstr(e.report_date), label(SHIFTS, e.shift), e.data.start || '', e.data.end || ''];
  const leadHead = ['تاریخ','شیفت','شروع','پایان'];
  const value = (f, e) => {
    const v = show(f, e.data);
    return ['number','auto','signed'].includes(f.type) && has(v) && !isNaN(v) ? Number(v) : v;
  };
  const tail = e => [who(e.user_id), people[e.user_id]?.personnel_code || '', problems(e).map(p => p.text).join(' | ') || 'کامل', received(e.received_at)];
  const tailHead = ['اپراتور','کد پرسنلی','وضعیت','زمان رسیدن به سرور'];
  const n = (e, k) => has(e.data[k]) && !isNaN(e.data[k]) ? Number(e.data[k]) : '';

  sheet('کلی', [...leadHead, 'دستگاه','نوع','شماره کویل','پاس / فرایند','وزن ورودی','وزن خروجی','باقی‌مانده','ضایعات','کد توقف','توضیحات', ...tailHead],
    sorted.map(e => [...lead(e), label(MACHINES, e.machine), e.kind === 'stop' ? 'توقف' : 'تولید', e.data.coil || '',
      e.data.pass ? label(PASSES, e.data.pass) : e.data.process ? label(PROCESSES, e.data.process) : '',
      n(e, 'in_weight'), n(e, 'out_weight'), n(e, 'remaining'), n(e, 'scrap'), e.data.stop_code ? label(STOPS, e.data.stop_code) : '', e.data.notes || '', ...tail(e)]));

  for (const [m, name] of MACHINES) {
    const fields = fieldsFor(m, 'production').filter(f => !['start','end'].includes(f.key));
    sheet(name, [...leadHead, ...fields.map(f => f.unit ? `${f.title} (${f.unit})` : f.title), 'کد توقف', ...tailHead],
      sorted.filter(e => e.machine === m).map(e => [...lead(e), ...fields.map(f => e.kind === 'stop' && f.key !== 'notes' ? '' : value(f, e)),
        e.data.stop_code ? label(STOPS, e.data.stop_code) : '', ...tail(e)]));
  }
  sheet('کنترل زمان', ['تاریخ','شیفت','دستگاه','تعداد ردیف','ردیف مشکل‌دار','کسری و اضافه زمان'],
    coverage(entries).map(c => [jstr(c.date), label(SHIFTS, c.shift), label(MACHINES, c.machine), c.count, c.bad, c.issues.join(' | ') || 'کامل']));
  const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: (from || to ? `report-${from ? jstr(from) : 'start'}-${to ? jstr(to) : 'end'}.xlsx` : 'report-all.xlsx').replaceAll('/', '') });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
