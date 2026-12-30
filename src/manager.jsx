import { useState, useEffect } from 'preact/hooks';
import * as api from './api.js';
import { MACHINES, SHIFTS, label, fieldsFor, show, has, scrapOf, isTime } from './fields.js';
import { problems, coverage } from './check.js';
import { DatePick } from './ui.jsx';
import { currentShift, jstr } from './date.js';
import { exportExcel } from './export.js';

const fullName = p => p ? `${p.first_name} ${p.last_name}` : '؟';

export function Manager({ me }) {
  const [tab, setTab] = useState('reports');
  const today = currentShift().date;
  const [f, setF] = useState({ from: today, to: today, machine: '', shift: '', user: '' });
  const [rows, setRows] = useState([]), [people, setPeople] = useState({}), [shifts, setShifts] = useState(null);
  const [msg, setMsg] = useState(''), [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setMsg('در حال دریافت…');
    let q = `rr_entries?report_date=gte.${f.from}&report_date=lte.${f.to}&order=report_date.desc,created_at.desc,id`;
    Promise.all([api.dbAll(q), api.dbAll('rr_profiles?order=last_name,id'), api.db('rr_settings?id=eq.1')])
      .then(([e, p, s]) => { if (live) { setRows(e); setPeople(Object.fromEntries(p.map(x => [x.id, x]))); setShifts(s[0].shifts); setMsg(''); } })
      .catch(e => live && setMsg(e.message));
    return () => live = false;
  }, [f.from, f.to, tick]);

  const list = rows.filter(e => (!f.machine || e.machine === f.machine) && (!f.shift || e.shift === f.shift) && (!f.user || e.user_id === f.user));
  const sum = k => Math.round(list.reduce((s, e) => s + (Number(k === 'scrap' ? scrapOf(e.data) : e.data[k]) || 0), 0) * 10) / 10;
  const select = (key, all, opts) => <select value={f[key]} onChange={e => setF({ ...f, [key]: e.target.value })}>
    <option value="">{all}</option>{opts.map(([v, t]) => <option value={v}>{t}</option>)}</select>;
  const preset = days => { const d = new Date(today + 'T12:00'); d.setDate(d.getDate() - days); setF({ ...f, from: d.toLocaleDateString('en-CA'), to: today }); };

  const act = async fn => { try { await fn(); setTick(tick + 1); } catch (e) { alert(e.message); } };
  const silent = Object.values(people).filter(p => p.active && p.role === 'operator' && !rows.some(e => e.user_id === p.id));
  const cov = shifts ? coverage(list, shifts) : [];

  return <>
    <nav class="tabs">{[['reports','گزارش‌ها'],['status','وضعیت تکمیل'],['users','کاربران']].map(([k, t]) =>
      <button class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}</nav>
    {tab !== 'users' && <div class="card filters">
      <label>از<DatePick value={f.from} onChange={v => setF({ ...f, from: v, to: f.to < v ? v : f.to })} /></label>
      <label>تا<DatePick value={f.to} onChange={v => setF({ ...f, to: v, from: f.from > v ? v : f.from })} /></label>
      <div class="row"><button onClick={() => preset(0)}>امروز</button><button onClick={() => preset(6)}>۷ روز</button><button onClick={() => preset(29)}>۳۰ روز</button></div>
      <div class="row">{select('machine', 'همه دستگاه‌ها', MACHINES)}{select('shift', 'همه شیفت‌ها', SHIFTS)}</div>
      {select('user', 'همه اپراتورها', Object.values(people).map(p => [p.id, fullName(p)]))}
      <button class="primary" disabled={!list.length || !shifts} onClick={() => exportExcel(list, people, shifts, f.from, f.to).catch(e => alert(e.message))}>خروجی اکسل</button>
    </div>}
    {msg && <p class="msg">{msg}</p>}
    {tab === 'reports' && <>
      <div class="stats"><div><b>{list.length}</b>ردیف</div><div><b>{sum('out_weight')}</b>خروجی (کیلو)</div><div><b>{sum('scrap')}</b>ضایعات (کیلو)</div><div><b>{list.filter(e => problems(e).length).length}</b>مشکل‌دار</div></div>
      {list.map(e => <Card key={e.id} e={e} who={fullName(people[e.user_id])}
        onDelete={() => confirm('این ردیف برای همیشه حذف شود؟') && act(() => api.db(`rr_entries?id=eq.${e.id}`, { method: 'DELETE' }))} />)}
    </>}
    {tab === 'status' && <>
      <div class={'card ' + (silent.length ? 'warn' : 'ok')}><h3>اپراتورهای بدون گزارش در این بازه ({silent.length})</h3>
        {silent.map(p => <p>{fullName(p)} — {p.personnel_code}</p>)}</div>
      {cov.map(c => <div class={'card ' + (c.issues.length || c.bad ? 'warn' : 'ok')}>
        <h3>{jstr(c.date)} · {label(SHIFTS, c.shift)} · {label(MACHINES, c.machine)}</h3>
        <p>{c.users.map(u => fullName(people[u])).join('، ')} — {c.count} ردیف{c.bad ? `، ${c.bad} ردیف ناقص یا مغایر` : ''}</p>
        {c.issues.map(i => <p>⚠ {i}</p>)}
        {!c.issues.length && !c.bad && <p>✓ کامل</p>}
      </div>)}
    </>}
    {tab === 'users' && <>
      {me.is_owner && <Invite />}
      {Object.values(people).map(p => <div class="card">
        <h3>{fullName(p)} {!p.active && '(در انتظار تأیید / غیرفعال)'}</h3>
        <p>کد پرسنلی {p.personnel_code} · {p.email} · {p.role === 'manager' ? 'مدیر' : 'اپراتور'}</p>
        {p.id !== me.id && !p.is_owner && (me.is_owner || p.role === 'operator') && <div class="row">
          {me.is_owner && <button onClick={() => confirm('نقش تغییر کند؟') && act(() => api.db('rpc/rr_set_user', { method: 'POST', body: { p_id: p.id, p_role: p.role === 'manager' ? 'operator' : 'manager', p_active: p.active } }))}>{p.role === 'manager' ? 'تبدیل به اپراتور' : 'تبدیل به مدیر'}</button>}
          <button onClick={() => confirm(p.active ? 'دسترسی قطع شود؟' : 'فعال شود؟') && act(() => api.db('rpc/rr_set_user', { method: 'POST', body: { p_id: p.id, p_role: p.role, p_active: !p.active } }))}>{p.active ? 'غیرفعال کردن' : 'فعال کردن'}</button>
        </div>}
      </div>)}
      {shifts && <ShiftSettings key={tick} shifts={shifts} onSave={s => act(() => api.db('rr_settings?id=eq.1', { method: 'PATCH', body: { shifts: s } }))} />}
    </>}
  </>;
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

function ShiftSettings({ shifts, onSave }) {
  const [s, setS] = useState(shifts);
  return <div class="card"><h3>ساعت شیفت‌ها (برای کنترل کسری زمان)</h3>
    {SHIFTS.map(([k, t]) => <div class="row"><span>{t}</span>{[0, 1].map(i => <input type="time" value={s[k][i]} onInput={e => setS({ ...s, [k]: Object.assign([...s[k]], { [i]: e.target.value }) })} />)}</div>)}
    <button onClick={() => Object.values(s).flat().every(isTime) && onSave(s)}>ذخیره</button></div>;
}

export function Card({ e, who, onEdit, onDelete }) {
  const bad = problems(e);
  return <details class={'card ' + (bad.length ? 'warn' : '')}>
    <summary><b>{label(MACHINES, e.machine)}</b> · {e.kind === 'stop' ? `توقف ${e.data.stop_code || ''}` : `کویل ${e.data.coil || '—'}`} · <span dir="ltr">{e.data.start}–{e.data.end}</span>
      <small>{jstr(e.report_date)} · {label(SHIFTS, e.shift)}{who && ` · ${who}`}{bad.length > 0 && ' · ⚠'}</small></summary>
    {bad.map(p => <p class="msg">{p}</p>)}
    {e.error && <p class="msg">خطای ارسال: {e.error}</p>}
    <ul class="review">{fieldsFor(e.machine, e.kind).filter(f => has(show(f, e.data))).map(f => <li><span>{f.title}</span><b>{String(show(f, e.data))}</b></li>)}</ul>
    <div class="row">{onEdit && <button onClick={onEdit}>ویرایش</button>}{onDelete && <button class="danger" onClick={onDelete}>حذف</button>}</div>
  </details>;
}
