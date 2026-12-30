import { useState, useRef, useLayoutEffect } from 'preact/hooks';
import { fieldsFor, show, has, latin, isTime, scrapOf, MACHINES, SHIFTS, KINDS, STOP_GROUPS, isDoubler, label } from './fields.js';
import { problems } from './check.js';
import { DatePick, Chips } from './ui.jsx';
import { currentShift } from './date.js';

const nowTime = () => new Date().toTimeString().slice(0, 5);
const fmtTime = s => { const d = latin(s).replace(/\D/g, '').slice(0, 4); return d.length > 2 ? d.slice(0, -2).padStart(2, '0') + ':' + d.slice(-2) : d; };
const DRAFT = 'draft';

export function Wizard({ initial, lastEnd, onSave, onCancel }) {
  const [entry, setEntry] = useState(() => {
    if (initial) return structuredClone(initial);
    try { const d = JSON.parse(localStorage.getItem(DRAFT)); if (d) return d; } catch {}
    const c = currentShift();
    return { report_date: c.date, shift: c.shift, machine: '', kind: 'production', data: {} };
  });
  const [step, setStep] = useState(0), [abc, setAbc] = useState(false);
  const inputRef = useRef(null);
  const fields = entry.machine ? fieldsFor(entry.machine, entry.kind) : [];
  const review = entry.machine && step > fields.length;
  const field = step > 0 && !review ? fields[step - 1] : null;
  const d = entry.data;

  const update = patch => setEntry(e => {
    const n = { ...e, ...patch };
    if (!initial) localStorage.setItem(DRAFT, JSON.stringify(n));
    return n;
  });
  const set = (key, value) => update({ data: { ...d, [key]: value } });
  const goto = n => {
    const next = fields[n - 1];
    if (next?.key === 'start' && !has(d.start)) { const t = lastEnd(entry); if (t) set('start', t); }
    setAbc(false); setStep(n);
  };
  // focus before paint so the phone keyboard stays open between fields
  useLayoutEffect(() => { inputRef.current?.focus(); }, [step, abc]);

  function next() {
    if (step === 0) { if (entry.machine) goto(1); return; }
    if (field.must && !has(d[field.key])) return alert(`انتخاب «${field.title}» اجباری است`);
    if (field.type === 'time' && has(d[field.key]) && !isTime(d[field.key])) return alert('ساعت را به شکل 07:30 وارد کنید');
    goto(step + 1);
  }
  const onKey = e => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
  const pick = v => { set(field.key, v); setAbc(false); setStep(step + 1); };

  async function save() {
    const bad = problems(entry);
    if (fields.some(f => f.must && !has(d[f.key]))) return alert('پاس انتخاب نشده است');
    if (bad.length && !confirm(bad.join('\n') + '\n\nبا همین وضعیت ذخیره شود؟')) return;
    const data = Object.fromEntries(fields.map(f => [f.key, f.type === 'auto' ? scrapOf(d) : d[f.key]]).filter(([, v]) => has(v)));
    if (!initial) localStorage.removeItem(DRAFT);
    onSave({ ...entry, data });
  }
  const cancel = () => { if (confirm('ثبت این ردیف لغو شود؟')) { if (!initial) localStorage.removeItem(DRAFT); onCancel(); } };

  function control() {
    const f = field, v = d[f.key] ?? '';
    const common = { ref: inputRef, onKeyDown: onKey, enterkeyhint: 'next', class: 'big', autocomplete: 'off' };
    if (f.type === 'choice') {
      if (f.groups) return <StopPicker value={v} onPick={pick} />;
      return <Chips options={f.options} value={v} onPick={pick} column />;
    }
    if (f.type === 'auto') { const s = scrapOf(d); return <div class={'auto' + (s < 0 ? ' bad' : '')}>{s === '' ? 'بعد از ثبت وزن‌ها محاسبه می‌شود' : s}</div>; }
    if (f.type === 'text') return <textarea {...common} onKeyDown={undefined} enterkeyhint="enter" rows="5" value={v} onInput={e => set(f.key, e.target.value)} />;
    if (f.type === 'time') return <>
      <input {...common} key={f.key} dir="ltr" inputmode="numeric" placeholder="07:30" value={v} onInput={e => set(f.key, fmtTime(e.target.value))} />
      <button type="button" onClick={() => set(f.key, nowTime())}>الان</button></>;
    if (f.type === 'coil') return <>
      <input {...common} key={f.key + abc} dir="ltr" inputmode={abc ? 'text' : 'numeric'} value={v} onInput={e => set(f.key, latin(e.target.value))} />
      <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => setAbc(!abc)}>{abc ? 'صفحه‌کلید عددی ۱۲۳' : 'صفحه‌کلید حروف ABC'}</button></>;
    if (f.type === 'signed') {
      const neg = String(v).startsWith('-'), abs = String(v).replace(/^[+-]/, '');
      const put = (n, a) => set(f.key, a === '' ? (n ? '-' : '') : (n ? '-' : '+') + a);
      return <>
        <div class="row"><button type="button" class={!neg ? 'on' : ''} onPointerDown={e => e.preventDefault()} onClick={() => put(false, abs)}>+ مثبت</button>
          <button type="button" class={neg ? 'on' : ''} onPointerDown={e => e.preventDefault()} onClick={() => put(true, abs)}>− منفی</button></div>
        <input {...common} key={f.key} dir="ltr" inputmode="decimal" value={abs} onInput={e => put(neg, latin(e.target.value).replace(/[^\d.]/g, ''))} /></>;
    }
    return <input {...common} key={f.key} dir="ltr" inputmode="decimal" value={v} onInput={e => set(f.key, latin(e.target.value).replace(/[^\d.]/g, ''))} />;
  }

  return <main class="wizard">
    <header><button type="button" class="link" onClick={cancel}>لغو</button>
      <span>{entry.machine && `${label(MACHINES, entry.machine)} · ${review ? 'بازبینی' : `${step} از ${fields.length}`}`}</span></header>
    <progress max={fields.length + 1 || 1} value={step} />
    {step === 0 && <section>
      <h2>تاریخ و شیفت</h2>
      <DatePick value={entry.report_date} onChange={v => update({ report_date: v })} />
      <Chips options={SHIFTS} value={entry.shift} onPick={v => update({ shift: v })} />
      <h2>دستگاه</h2>
      <Chips options={MACHINES} value={entry.machine} onPick={v => update({ machine: v, data: isDoubler(v) === isDoubler(entry.machine || v) ? d : {} })} />
      <h2>نوع ردیف</h2>
      <Chips options={KINDS} value={entry.kind} onPick={v => update({ kind: v })} />
    </section>}
    {field && <section>
      <h2>{field.title}{field.unit && <small> ({field.unit})</small>}{field.req && <b> *</b>}</h2>
      {control()}
    </section>}
    {review && <section>
      <h2>بازبینی (برای اصلاح، روی هر مورد بزنید)</h2>
      {problems(entry).map(p => <p class="msg">{p}</p>)}
      <ul class="review">{fields.map((f, i) => <li onClick={() => goto(i + 1)}><span>{f.title}</span><b>{String(show(f, d)) || '—'}</b></li>)}</ul>
      <button type="button" class="link" onClick={() => goto(0)}>تغییر تاریخ، شیفت یا دستگاه</button>
    </section>}
    <footer>
      <button type="button" disabled={step === 0} onPointerDown={e => e.preventDefault()} onClick={() => goto(step - 1)}>قبلی</button>
      {review ? <button type="button" class="primary" onClick={save}>ثبت گزارش</button>
        : <button type="button" class="primary" disabled={!entry.machine} onPointerDown={e => e.preventDefault()} onClick={next}>بعدی</button>}
    </footer>
  </main>;
}

function StopPicker({ value, onPick }) {
  const [q, setQ] = useState('');
  return <>
    <input placeholder="جستجوی کد یا عنوان" value={q} onInput={e => setQ(latin(e.target.value))} />
    {value && <button type="button" onClick={() => onPick('')}>بدون توقف (حذف کد {value})</button>}
    {STOP_GROUPS.map(([g, list]) => {
      const items = list.filter(([c, t]) => `${c} ${t} ${g}`.includes(q));
      return items.length > 0 && <div class="group"><h3>{g}</h3>{items.map(([c, t]) =>
        <button type="button" class={'stop' + (String(c) === value ? ' on' : '')} onClick={() => onPick(String(c))}><b>{c}</b> {t}</button>)}</div>;
    })}
  </>;
}
