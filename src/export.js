import { fieldsFor, show, label, has, MACHINES, SHIFTS, isDoubler } from './fields.js';
import { problems, coverage } from './check.js';
import { jstr } from './date.js';

export async function exportExcel(entries, people, shifts, from, to) {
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
  const sorted = [...entries].sort((a, b) => (a.report_date + a.machine + (a.data.start||'')).localeCompare(b.report_date + b.machine + (b.data.start||'')));
  const base = ['تاریخ','شیفت','دستگاه','اپراتور','کد پرسنلی'];
  const groups = [['نورد', 'Q2', 'production', e => e.kind === 'production' && !isDoubler(e.machine)],
                  ['داپلر', 'D1', 'production', e => e.kind === 'production' && isDoubler(e.machine)],
                  ['توقفات', 'Q2', 'stop', e => e.kind === 'stop']];
  for (const [name, m, kind, test] of groups) {
    const fields = fieldsFor(m, kind);
    sheet(name, [...base, ...fields.map(f => f.unit ? `${f.title} (${f.unit})` : f.title), 'وضعیت'],
      sorted.filter(test).map(e => [jstr(e.report_date), label(SHIFTS, e.shift), label(MACHINES, e.machine), who(e.user_id), people[e.user_id]?.personnel_code || '',
        ...fields.map(f => {
          const v = show(f, e.data);
          return (f.type === 'number' || f.type === 'auto' || f.type === 'signed') && has(v) && !isNaN(v) ? Number(v) : v;
        }),
        problems(e).join(' | ') || 'کامل']));
  }
  sheet('کنترل زمان', ['تاریخ','شیفت','دستگاه','تعداد ردیف','ردیف مشکل‌دار','کسری و اضافه زمان'],
    coverage(entries, shifts).map(c => [jstr(c.date), label(SHIFTS, c.shift), label(MACHINES, c.machine), c.count, c.bad, c.issues.join(' | ') || 'کامل']));
  const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `report-${jstr(from)}-${jstr(to)}.xlsx`.replaceAll('/', '') });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
