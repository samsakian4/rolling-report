import { useState } from 'preact/hooks';
import * as api from './api.js';
import { latin } from './fields.js';

const ERRORS = {
  INVALID_EMAIL_OR_PASSWORD: 'ایمیل یا رمز اشتباه است', USER_ALREADY_EXISTS: 'این ایمیل قبلاً ثبت شده است؛ وارد شوید',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'این ایمیل قبلاً ثبت شده است؛ وارد شوید', PASSWORD_TOO_SHORT: 'رمز باید حداقل ۸ نویسه باشد',
  INVALID_OTP: 'کد اشتباه است', OTP_EXPIRED: 'کد منقضی شده است', INVALID_EMAIL: 'ایمیل نامعتبر است', TOO_MANY_ATTEMPTS: 'تعداد تلاش زیاد است'
};
export const errorText = e => ERRORS[e.code] || (e.status === 429 ? 'کمی صبر کنید و دوباره تلاش کنید' : e.message);

const Input = ({ label, name, ...p }) => <label>{label}<input name={name} required {...p} /></label>;

export function Auth({ needProfile, email: known, onDone }) {
  const [mode, setMode] = useState('login');
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [email, setEmail] = useState('');
  const view = needProfile ? 'profile' : mode;
  const go = m => { setMode(m); setMsg(''); };
  async function submit(ev) {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(ev.currentTarget));
    const mail = (v.email || '').trim().toLowerCase(), pass = latin(v.password || '');
    const profile = () => api.db('rpc/register_profile', { method: 'POST', body: { p_first: v.first, p_last: v.last, p_code: latin(v.code).trim() } })
      .catch(e => { throw /personnel_code|duplicate/.test(e.message) ? new api.ApiError('این کد پرسنلی قبلاً ثبت شده است', 409) : e; });
    setBusy(true); setMsg('');
    try {
      if (view === 'login') { await api.signIn(mail, pass); await onDone(); }
      else if (view === 'register') {
        if (pass !== latin(v.password2)) throw new api.ApiError('تکرار رمز یکسان نیست');
        await api.signUp(mail, pass, `${v.first} ${v.last}`);
        try { await profile(); } finally { await onDone(); }
      }
      else if (view === 'profile') { await profile(); await onDone(); }
      else if (view === 'forgot') { await api.requestReset(mail); setEmail(mail); setMode('reset'); setMsg('کد به ایمیل شما ارسال شد (پوشه اسپم را هم ببینید)'); }
      else { await api.resetPassword(email, latin(v.otp).trim(), pass); setMode('login'); setMsg('رمز تغییر کرد؛ وارد شوید'); }
    } catch (e) { setMsg(errorText(e)); }
    setBusy(false);
  }
  const title = { login: 'ورود', register: 'ثبت‌نام', forgot: 'فراموشی رمز', reset: 'رمز جدید', profile: 'تکمیل مشخصات' }[view];
  return <main class="auth">
    <h1>گزارش تولید</h1>
    <form onSubmit={submit} key={view} class="card">
      <h2>{title}</h2>
      {(view === 'register' || view === 'profile') && <>
        <Input label="نام" name="first" autocomplete="given-name" />
        <Input label="نام خانوادگی" name="last" autocomplete="family-name" />
        <Input label="کد پرسنلی" name="code" inputmode="numeric" />
      </>}
      {['login','register','forgot'].includes(view) && <Input label="ایمیل" name="email" type="email" dir="ltr" autocomplete="email" />}
      {view === 'reset' && <Input label="کد دریافتی" name="otp" inputmode="numeric" dir="ltr" autocomplete="one-time-code" />}
      {['login','register','reset'].includes(view) && <Input label={view === 'reset' ? 'رمز جدید' : 'رمز'} name="password" type="password" dir="ltr" minlength={view === 'login' ? undefined : 8} autocomplete={view === 'login' ? 'current-password' : 'new-password'} />}
      {view === 'register' && <Input label="تکرار رمز" name="password2" type="password" dir="ltr" autocomplete="new-password" />}
      {msg && <p class="msg">{msg}</p>}
      <button class="primary" disabled={busy}>{busy ? '…' : title}</button>
      {view === 'login' && <><button type="button" onClick={() => go('register')}>ثبت‌نام</button><button type="button" class="link" onClick={() => go('forgot')}>رمز را فراموش کرده‌ام</button></>}
      {['register','forgot','reset'].includes(view) && <button type="button" class="link" onClick={() => go('login')}>بازگشت به ورود</button>}
      {view === 'profile' && <><p dir="ltr">{known}</p><button type="button" class="link" onClick={async () => { await api.signOut().catch(() => {}); await onDone(); }}>خروج</button></>}
    </form>
  </main>;
}
