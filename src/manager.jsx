import { useState, useEffect } from 'preact/hooks';
import * as api from './api.js';
import { MACHINES, SHIFTS, label, fieldsFor, show, has } from './fields.js';
import { problems, coverage, byTime } from './check.js';
import { DatePick } from './ui.jsx';
import { currentShift, jstr, iso } from './date.js';
import { exportExcel } from './export.js';
import { Card } from './card.jsx';

const fullName = p => p ? `${p.first_name} ${p.last_name}` : '؟';
// kept while a record is open in the editor, so the manager returns to the same view
let memory = null;

export function Manager({ me, onEdit, onDelete }) {
  const today = currentShift().date;
  const [ui, setUi] = useState(() => memory || { tab: 'reports', mode: 'all', device: 'Q2', f: { from: '', to: '', machine: '', shift: '', user: '' } });
  useEffect(() => { memory = ui; }, [ui]);
  const { tab, mode, device, f } = ui;
  const patch = x => setUi(u => ({ ...u, ...x }));
  const setF = f => patch({ f });
  const [rows, setRows] = useState([]), [people, setPeople] = useState({}), [picked, setPicked] = useState(null);
  const [msg, setMsg] = useState(''), [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () => Promise.all([api.dbAll(`rr_entries?order=created_at.desc,id${f.from ? `&report_date=gte.${f.from}` : ''}${f.to ? `&report_date=lte.${f.to}` : ''}`), api.dbAll('rr_profiles?order=last_name,id')])
      .then(([e, p]) => { if (live) { setRows(e); setPeople(Object.fromEntries(p.map(x => [x.id, x]))); setMsg(''); } })
      .catch(e => live && setMsg(e.message));
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 60000);
    return () => { live = false; clearInterval(t); };
  }, [f.from, f.to, tick]);

  const list = rows.filter(e => (!f.machine || e.machine === f.machine) && (!f.shift || e.shift === f.shift) && (!f.user || e.user_id === f.user)).sort((a, b) => b.report_date.localeCompare(a.report_date) || byTime(a, b));
  const shown = mode === 'all' ? list : list.filter(e => e.machine === device);
  const sum = k => Math.round(shown.reduce((s, e) => s + (Number(e.data[k]) || 0), 0) * 10) / 10;
  const select = (key, all, opts) => <select value={f[key]} onChange={e => setF({ ...f, [key]: e.target.value })}>
    <option value="">{all}</option>{opts.map(([v, t]) => <option value={v} selected={v === f[key]}>{t}</option>)}</select>;
  const preset = days => { const d = new Date(today + 'T12:00'); d.setDate(d.getDate() - days); setF({ ...f, from: iso(d), to: today }); };

  const act = async fn => { try { await fn(); setTick(tick + 1); } catch (e) { alert(e.message); } };
  const silent = Object.values(people).filter(p => p.active && p.role === 'operator' && !rows.some(e => e.user_id === p.id));
  const range = !f.from && !f.to ? 'همه تاریخ‌ها' : `${f.from ? jstr(f.from) : 'ابتدا'} تا ${f.to ? jstr(f.to) : 'انتها'}`;
  const setRange = (k, v) => setF({ ...f, [k]: v, ...(k === 'from' && f.to && f.to < v && { to: v }), ...(k === 'to' && f.from && f.from > v && { from: v }) });
  const current = picked && rows.find(e => e.id === picked);

  const columns = mode === 'all'
    ? [['دستگاه', e => label(MACHINES, e.machine)], ['شرح', e => e.kind === 'stop' ? `توقف ${e.data.stop_code || ''}` : `کویل ${e.data.coil || '—'}`],
       ['خروجی', e => e.data.out_weight], ['ضایعات', e => e.data.scrap], ['اپراتور', e => fullName(people[e.user_id])]]
    : [...fieldsFor(device, 'production').filter(x => !['start','end'].includes(x.key)).map(x => [x.title, e => e.kind === 'stop' ? (x.key === 'notes' ? e.data.notes : '') : show(x, e.data)]),
       ['کد توقف', e => e.data.stop_code], ['اپراتور', e => fullName(people[e.user_id])]];

  return <>
    <nav class="tabs small">{[['reports','گزارش‌ها'],['status','وضعیت تکمیل'],['users','کاربران']].map(([k, t]) =>
      <button class={tab === k ? 'on' : ''} onClick={() => patch({ tab: k })}>{t}</button>)}</nav>
    {tab !== 'users' && <details class="card">
      <summary><b>بازه و فیلتر</b> <small>{range}</small></summary>
      {[['from', 'از'], ['to', 'تا']].map(([k, t]) => <div class="row range"><span>{t}</span>
        {f[k] ? <><DatePick value={f[k]} onChange={v => setRange(k, v)} /><button type="button" onClick={() => setF({ ...f, [k]: '' })}>✕</button></>
          : <button type="button" onClick={() => setRange(k, today)}>{k === 'from' ? 'از اولین گزارش' : 'تا آخرین گزارش'} — انتخاب تاریخ</button>}</div>)}
      <div class="row">{select('machine', 'همه دستگاه‌ها', MACHINES)}{select('shift', 'همه شیفت‌ها', SHIFTS)}</div>
      <div class="row">{select('user', 'همه اپراتورها', Object.values(people).map(p => [p.id, fullName(p)]))}</div>
    </details>}
    {tab !== 'users' && <div class="row quick"><button onClick={() => setF({ ...f, from: '', to: '' })}>همه</button><button onClick={() => preset(0)}>امروز</button><button onClick={() => preset(1)}>دیروز و امروز</button><button onClick={() => preset(6)}>۷ روز</button><button onClick={() => preset(29)}>۳۰ روز</button>
      <button class="primary" disabled={!list.length} onClick={() => exportExcel(list, people, f.from, f.to).catch(e => alert(e.message))}>دانلود اکسل</button></div>}
    {msg && <p class="msg">{msg}</p>}
    {tab === 'reports' && <>
      <nav class="tabs small"><button class={mode === 'all' ? 'on' : ''} onClick={() => patch({ mode: 'all' })}>کلی (همه دستگاه‌ها)</button><button class={mode === 'device' ? 'on' : ''} onClick={() => patch({ mode: 'device' })}>تفکیکی</button></nav>
      {mode === 'device' && <div class="chips">{MACHINES.map(([v, t]) => <button class={device === v ? 'on' : ''} onClick={() => patch({ device: v })}>{t} ({list.filter(e => e.machine === v).length})</button>)}</div>}
      <div class="stats"><div><b>{shown.length}</b>ردیف</div><div><b>{sum('out_weight')}</b>خروجی (کیلو)</div><div><b>{sum('scrap')}</b>ضایعات (کیلو)</div><div><b>{shown.filter(e => problems(e).length).length}</b>مشکل‌دار</div></div>
      {current && <Card key={current.id} e={current} who={fullName(people[current.user_id])} manager open
        onEdit={key => onEdit(current, rows, () => setTick(t => t + 1))} onDelete={async () => { if (await onDelete(current)) { setPicked(null); setTick(tick + 1); } }} />}
      {shown.length > 0 && <div class="sheet"><table>
        <thead><tr><th>تاریخ</th><th>شیفت</th><th>شروع</th><th>پایان</th>{columns.map(c => <th>{c[0]}</th>)}</tr></thead>
        <tbody>{shown.map(e => <tr key={e.id} class={(e.kind === 'stop' ? 'is-stop ' : '') + (problems(e).length ? 'bad ' : '') + (picked === e.id ? 'sel' : '')}
          onClick={() => { setPicked(picked === e.id ? null : e.id); }}>
          <td>{jstr(e.report_date)}</td><td>{label(SHIFTS, e.shift)}</td><td>{e.data.start}</td><td>{e.data.end}</td>
          {columns.map(c => <td>{c[1](e)}</td>)}</tr>)}</tbody>
      </table></div>}
      {!shown.length && <p class="center">گزارشی در این بازه نیست.</p>}
    </>}
    {tab === 'status' && <>
      <div class={'card ' + (silent.length ? 'warn' : 'ok')}><h3>اپراتورهای بدون گزارش در این بازه ({silent.length})</h3>
        {silent.map(p => <p>{fullName(p)} — {p.personnel_code}</p>)}</div>
      {coverage(list).map(c => <div class={'card ' + (c.issues.length || c.bad ? 'warn' : 'ok')}>
        <h3>{jstr(c.date)} · {label(SHIFTS, c.shift)} · {label(MACHINES, c.machine)}</h3>
        <p>{c.users.map(u => fullName(people[u])).join('، ')} — {c.count} ردیف{c.bad ? `، ${c.bad} ردیف ناقص یا مغایر` : ''}</p>
        {c.issues.map(i => <p>⚠ {i}</p>)}
        {!c.issues.length && !c.bad && <p>✓ کامل</p>}
      </div>)}
    </>}
    {tab === 'users' && <>
      {me.is_owner && <><JoinCode /><Invite /></>}
      {Object.values(people).map(p => <div class="card">
        <h3>{fullName(p)} {!p.active && '(غیرفعال)'}</h3>
        <p>کد پرسنلی {p.personnel_code} · {p.email} · {p.role === 'manager' ? 'مدیر' : 'اپراتور'}</p>
        {p.id !== me.id && !p.is_owner && (me.is_owner || p.role === 'operator') && <div class="row">
          {me.is_owner && <button onClick={() => confirm('نقش تغییر کند؟') && act(() => api.db('rpc/rr_set_user', { method: 'POST', body: { p_id: p.id, p_role: p.role === 'manager' ? 'operator' : 'manager', p_active: p.active } }))}>{p.role === 'manager' ? 'تبدیل به اپراتور' : 'تبدیل به مدیر'}</button>}
          <button onClick={() => confirm(p.active ? 'دسترسی قطع شود؟' : 'فعال شود؟') && act(() => api.db('rpc/rr_set_user', { method: 'POST', body: { p_id: p.id, p_role: p.role, p_active: !p.active } }))}>{p.active ? 'غیرفعال کردن' : 'فعال کردن'}</button>
        </div>}
      </div>)}
    </>}
  </>;
}

function JoinCode() {
  const [code, setCode] = useState('');
  const get = fresh => api.db('rpc/rr_join_code', { method: 'POST', body: { p_new: fresh } }).then(setCode).catch(e => alert(e.message));
  return <div class="card"><h3>کد ثبت‌نام اپراتورها</h3>
    <p>بدون این کد کسی نمی‌تواند در اپ ثبت‌نام کند. فقط به کارکنان بدهید؛ اگر کسی از شرکت رفت یا کد لو رفت، آن را عوض کنید.</p>
    {code && <div class="auto" dir="ltr">{code}</div>}
    <div class="row">
      <button class="primary" onClick={() => code ? setCode('') : get(false)}>{code ? 'پنهان کردن' : 'نمایش کد'}</button>
      <button onClick={() => confirm('کد قبلی باطل شود و کد جدید ساخته شود؟') && get(true)}>ساخت کد جدید</button>
    </div>
  </div>;
}

function Invite() {
  const [inv, setInv] = useState(null), [left, setLeft] = useState(0);
  useEffect(() => {
    if (!inv) return;
    const tick = () => setLeft(Math.max(0, Math.round((new Date(inv.expires_at) - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [inv]);
  const make = () => api.db('rpc/rr_create_invite', { method: 'POST', body: {} }).then(setInv).catch(e => alert(e.message));
  return <div class="card"><h3>کد دعوت مدیر</h3>
    <p>یک‌بار مصرف، اعتبار ۲۰ دقیقه. کد جدید، کد قبلی را باطل می‌کند.</p>
    {inv && (left ? <><div class="auto" dir="ltr">{inv.code}</div><p class="center">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p></> : <p class="msg">کد منقضی شد</p>)}
    <button class="primary" onClick={make}>ساخت کد جدید</button>
  </div>;
}

