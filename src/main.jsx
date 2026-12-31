import { render } from 'preact';
import { useState, useEffect, useCallback, useRef } from 'preact/hooks';
import * as api from './api.js';
import * as queue from './queue.js';
import { Auth } from './auth.jsx';
import { EntryForm } from './form.jsx';
import { Card } from './card.jsx';
import { Manager } from './manager.jsx';
import { byTime } from './check.js';
import { label, SHIFTS } from './fields.js';
import { currentShift, jlong, iso } from './date.js';
import './style.css';

const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
// Company data kept on the phone is removed when the account leaves it (shared phones). Unsent reports stay.
const wipe = () => Object.keys(localStorage).filter(k => ['me', 'mine', 'recent', 'names', 'machine'].includes(k) || k.startsWith('draft:')).forEach(k => localStorage.removeItem(k));

function App() {
  const [state, setState] = useState(() => load('me') ? { me: load('me') } : { loading: true });
  const refresh = useCallback(async () => {
    try {
      const s = await api.session();
      if (s && api.recovering) return setState({ recovery: true });
      if (!s?.user) { wipe(); return setState({}); }
      const [me] = await api.db(`rr_profiles?id=eq.${s.user.id}`);
      if (!me?.active) wipe();
      if (me?.active) save('me', me);
      setState({ me, email: s.user.email, needProfile: !me });
    } catch (e) {
      const me = load('me');
      setState(me && e.status !== 401 ? { me } : { error: e.status === 401 ? '' : e.message });
    }
  }, []);
  useEffect(() => {
    api.onRecovery(refresh); refresh();
    // picks up a disabled account, changed role or ended session while the app stays open
    const check = () => document.visibilityState === 'visible' && load('me') && refresh();
    const t = setInterval(check, 120000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  const logout = async () => {
    if (queue.pending(state.me.id).length && !confirm('گزارش ارسال‌نشده دارید. روی همین گوشی می‌ماند. خارج می‌شوید؟')) return;
    try { await api.signOut(); } catch (e) { return alert(e.message); }
    wipe();
    setState({});
  };
  if (state.loading) return <p class="center">…</p>;
  if (state.error) return <main class="center"><p>{state.error}</p><button onClick={refresh}>تلاش دوباره</button></main>;
  if (!state.me) return <Auth recovery={state.recovery} needProfile={state.needProfile} email={state.email} onDone={refresh} />;
  if (!state.me.active) return <main class="center"><p>حساب شما غیرفعال شده است.</p><button class="primary" onClick={refresh}>بررسی دوباره</button><button onClick={logout}>خروج</button></main>;
  return <Home me={state.me} logout={logout} />;
}

function Home({ me, logout }) {
  const manager = me.role === 'manager';
  const [chosen, setView] = useState(null);
  const view = chosen || (manager ? 'manage' : 'ops');
  const [tab, setTab] = useState('shift'), [limit, setLimit] = useState(30);
  const [form, setForm] = useState(null);
  const [mine, setMine] = useState(() => load('mine') || []);
  const [recent, setRecent] = useState(() => load('recent') || []);
  const [names, setNames] = useState(() => load('names') || {});
  const [online, setOnline] = useState(true), [, setTick] = useState(0);
  const busy = useRef(false), again = useRef(false), alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const reload = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    try {
      await queue.sync(me.id);
      const since = new Date(Date.now() - 2 * 86400000);
      const [a, b, n] = await Promise.all([
        api.dbAll(`rr_entries?user_id=eq.${me.id}&order=created_at.desc,id`),
        api.dbAll(`rr_entries?report_date=gte.${iso(since)}&order=created_at.desc,id`),
        api.db('rpc/rr_names', { method: 'POST', body: {} })]);
      // logged out while loading: do not put the data back on the phone
      if (!alive.current) return;
      const map = Object.fromEntries(n.map(x => [x.id, `${x.first_name} ${x.last_name}`]));
      setMine(a); setRecent(b); setNames(map); setOnline(true);
      try { save('mine', a); save('recent', b); save('names', map); } catch {}
    } catch { setOnline(false); }
    busy.current = false;
    setTick(t => t + 1);
    if (again.current && alive.current) { again.current = false; reload(); }
  }, [me.id]);
  useEffect(() => {
    reload();
    const wake = () => document.visibilityState === 'visible' && reload();
    const t = setInterval(wake, 30000);
    addEventListener('online', reload); document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(t); removeEventListener('online', reload); document.removeEventListener('visibilitychange', wake); };
  }, []);

  const waiting = queue.pending(me.id);
  const merge = list => {
    const ids = new Set(waiting.map(w => w.id));
    return [...waiting.map(w => ({ ...w, pending: true })), ...list.filter(e => !ids.has(e.id))];
  };
  const own = merge(mine).sort((a, b) => byTime(b, a));
  const known = new Map([...recent, ...mine].map(e => [e.id, e]));
  waiting.forEach(e => known.set(e.id, e));
  const now = currentShift();
  const shiftList = [...known.values()].filter(e => e.report_date === now.date && e.shift === now.shift).sort(byTime);
  const who = id => id === me.id ? `${me.first_name} ${me.last_name}` : names[id] || '';

  async function coilHistory(coil) {
    const local = [...known.values()].filter(e => e.data.coil === coil);
    try {
      const rows = await api.db(`rr_entries?data->>coil=eq.${encodeURIComponent(coil)}&order=created_at.desc&limit=50`);
      const all = new Map(rows.map(e => [e.id, e]));
      local.forEach(e => all.has(e.id) || all.set(e.id, e));
      return [...all.values()].sort((a, b) => byTime(b, a));
    } catch { return local.sort((a, b) => byTime(b, a)); }
  }

  // Saving: own records go through the offline queue; a manager editing someone else's record needs a connection.
  async function store(e) {
    const { error, pending, ...row } = e;
    const stamp = new Date().toISOString();
    const full = { id: row.id || crypto.randomUUID(), user_id: row.user_id || me.id, report_date: row.report_date, shift: row.shift,
      machine: row.machine, kind: row.kind, data: row.data, created_at: row.created_at || stamp, updated_at: stamp };
    if (full.user_id === me.id) queue.enqueue(full);
    else {
      const { id, user_id, created_at, ...patch } = full;
      const done = await api.db(`rr_entries?id=eq.${id}`, { method: 'PATCH', body: patch, prefer: 'return=representation' });
      if (!done.length) throw new Error('این گزارش دیگر وجود ندارد یا اجازه ویرایش ندارید');
    }
  }
  function discard(e) {
    if (!confirm('این تغییر هنوز روی سرور ثبت نشده و حذف آن برگشت‌پذیر نیست. اگر باید ثبت شود اول مقادیرش را به مدیر بدهید. حذف شود؟')) return;
    queue.drop(e.id); setTick(t => t + 1); reload();
  }
  async function remove(e) {
    if (!confirm('این گزارش برای همیشه حذف شود؟')) return false;
    try {
      if (!e.pending || mine.some(m => m.id === e.id)) {
        const gone = await api.db(`rr_entries?id=eq.${e.id}`, { method: 'DELETE', prefer: 'return=representation' });
        if (!gone.length) throw new Error('حذف انجام نشد');
      }
      queue.drop(e.id); setTick(t => t + 1); await reload();
      return true;
    } catch (x) { alert(queue.explain(x.message)); return false; }
  }

  if (form) return <EntryForm {...form} manager={manager} entries={[...known.values(), ...(form.extra || [])]} who={who} coilHistory={coilHistory}
    onClose={() => setForm(null)} onSave={async (e, done) => {
      try { await store(e); } catch (x) { return alert(queue.explain(x.message)); }
      done(); setForm(null); form.after?.(); reload();
    }} />;

  const edit = (e, extra) => key => setForm({ initial: e, focus: key, ...extra });
  const card = e => <Card key={e.id} e={e} who={who(e.user_id)} manager={manager}
    onEdit={e.user_id === me.id || manager ? edit(e) : null} onDelete={e.user_id === me.id || manager ? () => remove(e) : null} onDiscard={() => discard(e)} />;

  return <main class={view === 'ops' ? 'ops' : ''}>
    <header class="bar">
      <div><b>{me.first_name} {me.last_name}</b><small> · {me.personnel_code} · {manager ? 'مدیر' : 'اپراتور'}</small>
        <small class="today">{jlong(now.date)} · شیفت {label(SHIFTS, now.shift)} <span class={'dot' + (online ? '' : ' off')} />{online ? 'همگام' : 'آفلاین'}{waiting.length > 0 && ` · ${waiting.length} در انتظار ارسال`}</small></div>
      <button class="link" onClick={logout}>خروج</button>
    </header>
    {manager && <nav class="tabs"><button class={view === 'manage' ? 'on' : ''} onClick={() => setView('manage')}>مدیریت</button><button class={view === 'ops' ? 'on' : ''} onClick={() => setView('ops')}>ثبت گزارش</button></nav>}
    {view === 'manage' && manager ? <Manager me={me} onEdit={(e, list, after) => setForm({ initial: e, extra: list, after })} onDelete={remove} /> : <>
      {!manager && <p class="rule">ثبت و ویرایش فقط در زمان شیفت و تا ۲۰ دقیقه بعد از آن ممکن است. ویرایش هر گزارش حداکثر تا ۶ ساعت است؛ پس از آن فقط مدیر می‌تواند اصلاح کند.</p>}
      <nav class="tabs small"><button class={tab === 'shift' ? 'on' : ''} onClick={() => setTab('shift')}>این شیفت ({shiftList.length})</button><button class={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>گزارش‌های من ({own.length})</button></nav>
      {tab === 'shift' ? shiftList.map(card) : own.slice(0, limit).map(card)}
      {tab === 'mine' && own.length > limit && <button class="wide" onClick={() => setLimit(limit + 30)}>نمایش بیشتر</button>}
      {!(tab === 'shift' ? shiftList : own).length && <p class="center">گزارشی ثبت نشده است.</p>}
      <footer class="dock">
        <button class="primary" onClick={() => setForm({ kind: 'production' })}>+ ثبت تولید</button>
        <button class="stop-btn" onClick={() => setForm({ kind: 'stop' })}>+ ثبت توقف</button>
      </footer>
    </>}
  </main>;
}

// refuse to run inside another site's frame (clickjacking)
if (window.top === window.self) render(<App />, document.getElementById('app'));
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // reload once when a newer version takes over (form drafts are kept on the phone)
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js');
}
