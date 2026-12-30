import { render } from 'preact';
import { useState, useEffect, useCallback } from 'preact/hooks';
import * as api from './api.js';
import * as queue from './queue.js';
import { Auth } from './auth.jsx';
import { Wizard } from './wizard.jsx';
import { Manager, Card } from './manager.jsx';
import './style.css';

const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

function App() {
  const [state, setState] = useState({ loading: true });
  const refresh = useCallback(async () => {
    try {
      const s = await api.session();
      if (s && api.recovering) return setState({ recovery: true });
      if (!s?.user) { localStorage.removeItem('me'); localStorage.removeItem('mine'); return setState({}); }
      const [me] = await api.db(`rr_profiles?id=eq.${s.user.id}`);
      if (me) localStorage.setItem('me', JSON.stringify(me));
      setState({ me, email: s.user.email, needProfile: !me });
    } catch (e) {
      const me = load('me');
      setState(me && !e.status ? { me, offline: true } : { error: e.status === 401 ? '' : e.message });
    }
  }, []);
  useEffect(() => { api.onRecovery(refresh); refresh(); }, []);
  const logout = async () => {
    if (queue.pending(state.me.id).length && !confirm('گزارش ارسال‌نشده دارید. روی همین گوشی می‌ماند. خارج می‌شوید؟')) return;
    try { await api.signOut(); } catch (e) { return alert(e.message); }
    ['me', 'mine', 'draft'].forEach(k => localStorage.removeItem(k));
    setState({});
  };
  if (state.loading) return <p class="center">…</p>;
  if (state.error) return <main class="center"><p>{state.error}</p><button onClick={refresh}>تلاش دوباره</button></main>;
  if (!state.me) return <Auth recovery={state.recovery} needProfile={state.needProfile} email={state.email} onDone={refresh} />;
  if (!state.me.active) return <main class="center"><p>حساب شما هنوز توسط مدیر تأیید نشده یا غیرفعال است.</p><button class="primary" onClick={refresh}>بررسی دوباره</button><button onClick={logout}>خروج</button></main>;
  return <Home me={state.me} logout={logout} />;
}

function Home({ me, logout }) {
  const manager = me.role === 'manager';
  const [view, setView] = useState(manager ? 'manage' : 'mine');
  const [editing, setEditing] = useState(null);
  const [mine, setMine] = useState(() => load('mine') || []);
  const [note, setNote] = useState(''), [, setTick] = useState(0);
  const reload = useCallback(async () => {
    const err = await queue.sync(me.id);
    try {
      const rows = await api.db(`rr_entries?user_id=eq.${me.id}&order=created_at.desc&limit=100`);
      localStorage.setItem('mine', JSON.stringify(rows)); setMine(rows); setNote(err || '');
    } catch (e) { setNote(e.message); }
    setTick(t => t + 1);
  }, [me.id]);
  useEffect(() => { reload(); addEventListener('online', reload); return () => removeEventListener('online', reload); }, []);

  const waiting = queue.pending(me.id);
  const all = [...waiting, ...mine.filter(e => !waiting.some(w => w.id === e.id))];
  const lastEnd = cur => all.filter(e => e.id !== cur.id && e.report_date === cur.report_date && e.shift === cur.shift && e.machine === cur.machine)
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0]?.data.end;

  if (editing) return <Wizard initial={editing.id ? editing : null} lastEnd={lastEnd} onCancel={() => setEditing(null)} onSave={e => {
    const { error, ...row } = e;
    queue.enqueue({ ...row, id: row.id || crypto.randomUUID(), user_id: me.id, created_at: row.created_at || new Date().toISOString() });
    setEditing(null); reload();
  }} />;

  return <main>
    <header><span>{me.first_name} {me.last_name} · {me.personnel_code}</span><button class="link" onClick={logout}>خروج</button></header>
    {manager && <nav class="tabs"><button class={view === 'manage' ? 'on' : ''} onClick={() => setView('manage')}>مدیریت</button><button class={view === 'mine' ? 'on' : ''} onClick={() => setView('mine')}>ثبت گزارش</button></nav>}
    {view === 'manage' && manager ? <Manager me={me} /> : <>
      <button class="primary wide" onClick={() => setEditing({})}>+ ثبت ردیف جدید</button>
      {waiting.length > 0 && <p class="msg">{waiting.length} گزارش در انتظار ارسال <button class="link" onClick={reload}>ارسال</button></p>}
      {note && <p class="msg">{note}</p>}
      {all.map(e => <Card key={e.id} e={e} onEdit={() => setEditing(e)} onDelete={async () => {
        if (!confirm('این ردیف برای همیشه حذف شود؟')) return;
        try { if (mine.some(m => m.id === e.id)) await api.db(`rr_entries?id=eq.${e.id}`, { method: 'DELETE' }); queue.drop(e.id); } catch (x) { alert(x.message); }
        reload();
      }} />)}
      {!all.length && <p class="center">هنوز گزارشی ثبت نکرده‌اید.</p>}
    </>}
  </main>;
}

render(<App />, document.getElementById('app'));
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js');
