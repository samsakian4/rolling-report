import { useState } from 'preact/hooks';
import * as api from './api.js';
import { latin } from './fields.js';

const ERRORS = {
  invalid_credentials: 'ایمیل یا رمز اشتباه است', user_already_exists: 'این ایمیل قبلاً ثبت شده است؛ وارد شوید',
  email_exists: 'این ایمیل قبلاً ثبت شده است؛ وارد شوید', weak_password: 'رمز باید حداقل ۸ نویسه باشد',
  email_not_confirmed: 'ابتدا ایمیل خود را تأیید کنید', over_email_send_rate_limit: 'تعداد ایمیل‌ها زیاد است؛ بعداً تلاش کنید', email_address_not_authorized: 'ارسال ایمیل برای این نشانی تنظیم نشده است', email_address_invalid: 'ایمیل نامعتبر است', over_request_rate_limit: 'تعداد تلاش زیاد است'
};
export const errorText = e => ERRORS[e.code] || (e.status === 429 ? 'کمی صبر کنید و دوباره تلاش کنید' : e.message);

const Input = ({ label, name, ...p }) => <label>{label}<input name={name} required {...p} /></label>;
const LIMIT = { name: 60, code: 30 };

export function Auth({ needProfile, recovery, email: known, onDone }) {
  const [mode, setMode] = useState('login');
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const view = recovery ? 'reset' : needProfile ? 'profile' : mode;
  const go = m => { setMode(m); setMsg(''); };
  async function submit(ev) {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(ev.currentTarget));
    const mail = (v.email || '').trim().toLowerCase(), pass = latin(v.password || '');
    const invite = latin(v.invite || '').trim();
    const join = latin(v.join || '').trim();
    const profile = () => api.db(invite ? 'rpc/rr_register_manager' : 'rpc/rr_register_profile', { method: 'POST',
      body: { p_first: v.first, p_last: v.last, p_code: latin(v.code).trim(), ...(invite ? { p_invite: invite } : { p_join: join }) } })
      .catch(e => { throw /invalid_join/.test(e.message) ? new api.ApiError('کد ثبت‌نام شرکت اشتباه است؛ کد را از مدیر بگیرید', 400)
        : /invalid_invite/.test(e.message) ? new api.ApiError('کد دعوت اشتباه، استفاده‌شده یا منقضی است', 400)
        : /personnel_code|duplicate/.test(e.message) ? new api.ApiError('این کد پرسنلی قبلاً ثبت شده است', 409) : e; });
    setBusy(true); setMsg('');
    try {
      if (view === 'login') { await api.signIn(mail, pass); await onDone(); }
      else if (view === 'register' || view === 'manager') {
        if (pass !== latin(v.password2)) throw new api.ApiError('تکرار رمز یکسان نیست');
        // an existing operator account may upgrade itself with an invite code
        try { await api.signUp(mail, pass, `${v.first} ${v.last}`); }
        catch (e) { if (view !== 'manager' || !['user_already_exists', 'email_exists'].includes(e.code)) throw e; await api.signIn(mail, pass); }
        try { await profile(); } finally { await onDone(); }
      }
      else if (view === 'profile') { await profile(); await onDone(); }
      else if (view === 'forgot') { await api.requestReset(mail); setMsg('لینک تغییر رمز به ایمیل شما ارسال شد (پوشه اسپم را هم ببینید)'); }
      else { await api.resetPassword(pass); await onDone(); }
    } catch (e) { setMsg(errorText(e)); }
    setBusy(false);
  }
  const title = { login: 'ورود', register: 'ثبت‌نام', manager: 'ثبت‌نام مدیر', forgot: 'فراموشی رمز', reset: 'رمز جدید', profile: 'تکمیل مشخصات' }[view];
  return <main class="auth">
    <h1>گزارش تولید</h1>
    <form onSubmit={submit} key={view} class="card">
      <h2>{title}</h2>
      {['register','manager','profile'].includes(view) && <>
        <Input label="نام" name="first" autocomplete="given-name" maxlength={LIMIT.name} />
        <Input label="نام خانوادگی" name="last" autocomplete="family-name" maxlength={LIMIT.name} />
        <Input label="کد پرسنلی" name="code" inputmode="numeric" maxlength={LIMIT.code} />
      </>}
      {['login','register','manager','forgot'].includes(view) && <Input label="ایمیل" name="email" type="email" dir="ltr" autocomplete="email" />}
      {['login','register','manager','reset'].includes(view) && <Input label={view === 'reset' ? 'رمز جدید' : 'رمز'} name="password" type="password" dir="ltr" minlength={view === 'login' ? undefined : 8} autocomplete={view === 'login' ? 'current-password' : 'new-password'} />}
      {(view === 'register' || view === 'manager') && <Input label="تکرار رمز" name="password2" type="password" dir="ltr" autocomplete="new-password" />}
      {view === 'register' && <Input label="کد ثبت‌نام شرکت (از مدیر بگیرید)" name="join" dir="ltr" autocomplete="off" />}
      {view === 'manager' && <Input label="کد دعوت مدیر" name="invite" dir="ltr" autocomplete="off" />}
      {view === 'profile' && <label>کد ثبت‌نام شرکت (اپراتور)<input name="join" dir="ltr" autocomplete="off" /></label>}
      {view === 'profile' && <label>کد دعوت مدیر (فقط برای مدیران)<input name="invite" dir="ltr" autocomplete="off" /></label>}
      {msg && <p class="msg">{msg}</p>}
      <button class="primary" disabled={busy}>{busy ? '…' : title}</button>
      {view === 'login' && <><button type="button" onClick={() => go('register')}>ثبت‌نام اپراتور</button><button type="button" onClick={() => go('manager')}>ثبت‌نام مدیر</button><button type="button" class="link" onClick={() => go('forgot')}>رمز را فراموش کرده‌ام</button></>}
      {['register','manager','forgot'].includes(view) && <button type="button" class="link" onClick={() => go('login')}>بازگشت به ورود</button>}
      {view === 'profile' && <><p dir="ltr">{known}</p><button type="button" class="link" onClick={async () => { await api.signOut().catch(() => {}); await onDone(); }}>خروج</button></>}
    </form>
  </main>;
}
