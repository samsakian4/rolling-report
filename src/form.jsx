import { useState, useEffect, useRef } from 'preact/hooks';
import { fieldsFor, derive, has, latin, isTime, label, show, MACHINES, SHIFTS, STOP_GROUPS, isDoubler, CORE_DIAMETER, DENSITY, GROUPS } from './fields.js';
import { problems, byTime } from './check.js';
import { DatePick, Chips } from './ui.jsx';
import { openShifts, currentShift, jlong, offset, clock, shiftEnd, GRACE } from './date.js';

const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const digits = s => latin(s).replace(/\D/g, '');

function focusNext(el) {
  const all = [...el.closest('form').querySelectorAll('[data-nav]')];
  const next = all[all.indexOf(el) + 1];
  if (next) next.focus(); else el.blur();
}

function TimeInput({ value, onChange }) {
  const [h = '', m = ''] = (value || '').split(':');
  const min = useRef(null);
  const put = (a, b) => onChange(a || b ? `${a}:${b}` : '');
  const box = (val, part) => <input data-nav inputmode="numeric" enterkeyhint="next" maxlength="2" placeholder={part === 'h' ? 'ساعت' : 'دقیقه'}
    ref={part === 'm' ? min : null} value={val} onFocus={e => e.target.select()}
    onBlur={e => { const x = digits(e.target.value); if (x.length === 1) part === 'h' ? put('0' + x, m) : put(h, '0' + x); }}
    onInput={e => {
      const el = e.target;
      let x = digits(el.value).slice(0, 2);
      if (Number(x) > (part === 'h' ? 23 : 59)) x = x[0];
      const done = x.length === 2 || Number(x) > (part === 'h' ? 2 : 5);
      if (done) x = x.padStart(2, '0');
      el.value = x;
      part === 'h' ? put(x, m) : put(h, x);
      if (done) part === 'h' ? min.current.focus() : focusNext(el);
    }} />;
  return <div class="time" dir="ltr">{box(h, 'h')}<span>:</span>{box(m, 'm')}
    <button type="button" onClick={() => onChange(clock(Date.now()))}>الان</button></div>;
}

function CoilInput({ value, onChange }) {
  const [abc, setAbc] = useState(false);
  const ref = useRef(null);
  const toggle = () => { setAbc(!abc); ref.current.blur(); setTimeout(() => ref.current.focus(), 50); };
  return <div class="with-btn"><input data-nav ref={ref} dir="ltr" autocomplete="off" enterkeyhint="next" inputmode={abc ? 'text' : 'numeric'} value={value} onInput={e => onChange(latin(e.target.value))} />
    <button type="button" onPointerDown={e => e.preventDefault()} onClick={toggle}>{abc ? '۱۲۳' : 'ABC'}</button></div>;
}

function Control({ f, v, set }) {
  if (f.type === 'choice') {
    if (f.chips) return <Chips options={f.options} value={v} onPick={x => set(x)} />;
    return <select data-nav value={v} onChange={e => set(e.target.value)}>
      <option value="">انتخاب کنید</option>
      {f.groups ? STOP_GROUPS.map(([g, list]) => <optgroup label={g}>{list.map(([c, t]) => <option value={c} selected={String(c) === v}>{c} - {t}</option>)}</optgroup>)
        : f.options.map(([c, t]) => <option value={c} selected={c === v}>{t}</option>)}
    </select>;
  }
  if (f.type === 'auto') return <output class={v !== '' && v < 0 ? 'bad' : ''}>{v === '' ? '—' : v}</output>;
  if (f.type === 'text') return <textarea rows="2" maxlength="1000" value={v} onInput={e => set(e.target.value)} />;
  if (f.type === 'time') return <TimeInput value={v} onChange={set} />;
  if (f.type === 'coil') return <CoilInput value={v} onChange={set} />;
  const clean = s => latin(s).replace(/[^\d.]/g, '');
  if (f.type === 'signed') {
    const sign = /^[+-]/.test(v) ? v[0] : '', abs = String(v).replace(/^[+-]/, '');
    const btn = (x, t) => <button type="button" class={sign === x ? 'on' : ''} onPointerDown={e => e.preventDefault()} onClick={() => set(x + abs)}>{t}</button>;
    return <div class="with-btn">{btn('-', '−')}<input data-nav dir="ltr" inputmode="decimal" enterkeyhint="next" value={abs} onInput={e => set(sign + clean(e.target.value))} />{btn('+', '+')}</div>;
  }
  return <input data-nav dir="ltr" inputmode="decimal" enterkeyhint="next" value={v} onInput={e => set(clean(e.target.value))} />;
}

export function EntryForm({ initial, kind: newKind, focus, manager, entries, coilHistory, who, onSave, onClose }) {
  const kind = initial?.kind || newKind;
  const key = 'draft:' + (initial ? initial.id + initial.updated_at : kind);
  const draft = useState(() => load(key))[0];
  const choices = useState(() => openShifts())[0];
  const [when, setWhen] = useState(() => initial ? { date: initial.report_date, shift: initial.shift } : currentShift());
  const [machine, setMachine] = useState(draft?.machine ?? initial?.machine ?? load('machine') ?? '');
  const [data, setData] = useState(draft?.data ?? initial?.data ?? {});
  const [asked, setAsked] = useState(false), [history, setHistory] = useState([]);
  const root = useRef(null);

  // the start of a new record continues from the last end on this machine in this shift
  const sameShift = entries.filter(e => e.id !== initial?.id && e.report_date === when.date && e.shift === when.shift);
  const lastEnd = sameShift.filter(e => e.machine === machine && isTime(e.data.end))
    .sort((a, b) => offset(a.data.end, when.shift) - offset(b.data.end, when.shift)).at(-1)?.data.end;
  // the final thickness last recorded for this coil carries along the line until someone changes it
  const thickKey = isDoubler(machine) ? 'thickness' : 'final_thickness';
  const coilThick = history.map(e => e.data.final_thickness ?? e.data.thickness).find(has);
  const autoThick = kind !== 'stop' && data[thickKey] === undefined && coilThick !== undefined;
  // mill width does not change: take it from this coil's history, else from the machine's previous record
  const lastWidth = history.map(e => e.data.width).find(has)
    ?? sameShift.filter(e => e.machine === machine).sort(byTime).reverse().map(e => e.data.width).find(has);
  const autoWidth = kind !== 'stop' && machine && !isDoubler(machine) && data.width === undefined && lastWidth !== undefined;
  const full = { ...data, ...(data.start === undefined && lastEnd && { start: lastEnd }), ...(autoThick && { [thickKey]: coilThick }), ...(autoWidth && { width: lastWidth }) };
  const d = machine ? derive(machine, kind, full) : full;
  const entry = { ...initial, report_date: when.date, shift: when.shift, machine, kind, data: d };
  const issues = problems(entry);

  useEffect(() => {
    if (initial && machine === initial.machine && data === initial.data) return;
    localStorage.setItem(key, JSON.stringify({ machine, data }));
  }, [machine, data]);
  const coil = (data.coil || '').trim();
  useEffect(() => {
    setHistory([]);
    if (!coil) return;
    let live = true;
    const t = setTimeout(() => coilHistory(coil).then(r => live && setHistory(r.filter(e => e.id !== initial?.id))), 500);
    return () => { live = false; clearTimeout(t); };
  }, [coil]);

  function jump(k) {
    const el = root.current.querySelector(`[data-key="${k}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1500);
    el.querySelector('input,select,textarea,button')?.focus({ preventScroll: true });
  }
  useEffect(() => { if (focus) setTimeout(() => jump(focus), 100); }, []);
  // the phone keyboard covers the lower part of the screen: keep the field being typed in above it
  useEffect(() => {
    const form = root.current, view = window.visualViewport;
    let t;
    const reveal = () => {
      const el = document.activeElement;
      if (!form.contains(el) || !el.matches('input,select,textarea')) return;
      const r = el.getBoundingClientRect(), top = view?.offsetTop || 0, h = view?.height || innerHeight;
      if (r.top < top + 80 || r.bottom > top + h * 0.6) scrollBy({ top: r.top - top - h * 0.3, behavior: 'smooth' });
    };
    const soon = () => { clearTimeout(t); t = setTimeout(reveal, 300); };
    form.addEventListener('focusin', soon); view?.addEventListener('resize', soon);
    return () => { clearTimeout(t); form.removeEventListener('focusin', soon); view?.removeEventListener('resize', soon); };
  }, []);

  const set = (k, v) => setData(x => ({ ...x, [k]: v }));
  const pickMachine = m => { if (machine && isDoubler(m) !== isDoubler(machine)) setData({}); setMachine(m); localStorage.setItem('machine', JSON.stringify(m)); };
  const clear = () => { if (confirm('همه خانه‌های فرم خالی شود؟')) setData({}); };

  function save(anyway) {
    const block = issues.find(p => p.block);
    if (block) { setAsked(true); return jump(block.key); }
    if (issues.length && !anyway) { setAsked(true); setTimeout(() => root.current.querySelector('.issues')?.scrollIntoView({ block: 'center' }), 50); return; }
    if (!manager && !openShifts().some(s => s.date === when.date && s.shift === when.shift) && !initial)
      return alert('مهلت ثبت این شیفت تمام شده است');
    const clean = Object.fromEntries(fieldsFor(machine, kind).map(f => [f.key, d[f.key]]).filter(([, v]) => has(v)));
    onSave({ ...entry, data: clean }, () => localStorage.removeItem(key));
  }

  const fields = machine ? fieldsFor(machine, kind) : [];
  const field = f => <div key={f.key} data-key={f.key} class={'fld' + (f.chips || f.groups || f.type === 'text' || f.group && (f.type === 'auto' || f.key === 'rem_radius') ? ' wide' : '') + (asked && issues.some(p => p.key === f.key) ? ' err' : '')}>
    <label>{f.title}{f.unit && <small> ({f.unit})</small>}{f.req && f.type !== 'auto' && <i> *</i>}</label>
    <Control f={f} v={d[f.key] ?? ''} set={v => set(f.key, v)} />
    {autoThick && f.key === thickKey && <small>از سابقه این کویل؛ قابل تغییر</small>}
    {autoWidth && f.key === 'width' && <small>از گزارش قبلی؛ قابل تغییر</small>}
    {f.key === 'remaining' && <small>با {isDoubler(machine) ? 'عرض ورودی' : 'عرض همین کویل'} حساب می‌شود</small>}
    {f.key === 'out_weight' && <small>قطر کر {CORE_DIAMETER} · چگالی {DENSITY}</small>}
    {f.key === 'coil' && history.length > 0 && <details class="box" open>
      <summary>سابقه کویل {coil} ({history.length})</summary><Mini list={history} who={who} full /></details>}
  </div>;
  // neighbouring fields of one group share a titled box
  const blocks = fields.reduce((all, f) => {
    const last = all.at(-1);
    if (f.group && last?.group === f.group) last.list.push(f);
    else all.push(f.group ? { group: f.group, list: [f] } : f);
    return all;
  }, []);
  return <main class="form-page">
    <header class="bar">
      <button type="button" class="link" onClick={onClose}>بستن</button>
      <b>{initial ? 'ویرایش' : 'ثبت'} {kind === 'stop' ? 'توقف' : 'تولید'}</b>
      <button type="button" class="link" onClick={clear}>پاک کردن</button>
    </header>
    <form ref={root} onSubmit={e => e.preventDefault()}
      onKeyDown={e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); focusNext(e.target); } }}>
      {manager ? <div class="row"><DatePick value={when.date} onChange={date => setWhen({ ...when, date })} />
          <select class="shift" value={when.shift} onChange={e => setWhen({ ...when, shift: e.target.value })}>{SHIFTS.map(([v, t]) => <option value={v} selected={v === when.shift}>{t}</option>)}</select></div>
        : <>
          <p class="when">{jlong(when.date)} · شیفت {label(SHIFTS, when.shift)}</p>
          {!initial && choices.length > 1 && <Chips options={choices.map((s, i) => [String(i), `شیفت ${label(SHIFTS, s.shift)}${i ? ` (تا ${clock(+shiftEnd(s.date, s.shift) + GRACE)})` : ''}`])}
            value={String(choices.findIndex(s => s.date === when.date && s.shift === when.shift))} onPick={i => setWhen(choices[+i])} />}
        </>}
      <div data-key="machine"><Chips options={MACHINES} value={machine} onPick={pickMachine} /></div>
      {machine && sameShift.some(e => e.machine === machine) && <details class="box">
        <summary>ثبت‌شده‌های این شیفت روی {label(MACHINES, machine)} ({sameShift.filter(e => e.machine === machine).length}){lastEnd && ` · آخرین پایان ${lastEnd}`}</summary>
        <Mini list={sameShift.filter(e => e.machine === machine).sort(byTime)} who={who} />
      </details>}
      <div class="grid">
        {blocks.map(x => x.list ? <fieldset key={x.group} class="group"><legend>{GROUPS[x.group]}</legend><div class="grid">{x.list.map(field)}</div></fieldset> : field(x))}
      </div>
      {asked && issues.length > 0 && <div class="issues">
        {issues.map(p => <button type="button" onClick={() => jump(p.key)}>⚠ {p.text}</button>)}
        {!issues.some(p => p.block) && <button type="button" class="anyway" onClick={() => save(true)}>ذخیره با همین نقص‌ها</button>}
      </div>}
    </form>
    <footer class="dock"><button type="button" class="primary" disabled={!machine} onClick={() => save(false)}>ذخیره گزارش</button></footer>
  </main>;
}

function Mini({ list, who, full }) {
  return <ul class="mini">{list.map(e => <li key={e.id}>
    <b>{label(MACHINES, e.machine)}</b> <span dir="ltr">{e.data.start}–{e.data.end}</span> {e.kind === 'stop' ? `توقف ${e.data.stop_code || ''}` : `کویل ${e.data.coil || '—'}`}
    <small>{jlong(e.report_date)} · {label(SHIFTS, e.shift)} · {who(e.user_id)}</small>
    {full && e.kind !== 'stop' && <small>{fieldsFor(e.machine, e.kind).filter(f => !['coil','start','end'].includes(f.key) && has(show(f, e.data))).map(f => `${f.title}: ${show(f, e.data)}`).join(' · ')}</small>}
  </li>)}</ul>;
}
