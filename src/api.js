import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = createClient(SUPABASE_URL || 'http://localhost:54321', SUPABASE_KEY || 'missing');
export class ApiError extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code; } }

// set when the user arrives from the password-reset email link
export let recovering = location.hash.includes('type=recovery');
export const onRecovery = fn => sb.auth.onAuthStateChange(e => { if (e === 'PASSWORD_RECOVERY') { recovering = true; setTimeout(fn); } });

const ok = ({ data, error }) => {
  if (!error) return data;
  const offline = error.name === 'AuthRetryableFetchError';
  throw new ApiError(offline ? 'اتصال اینترنت برقرار نیست' : error.message, offline ? 0 : error.status, error.code);
};
export const session = async () => ok(await sb.auth.getSession()).session;
export const signIn = async (email, password) => ok(await sb.auth.signInWithPassword({ email, password }));
export const signUp = async (email, password, name) => {
  const data = ok(await sb.auth.signUp({ email, password, options: { data: { name } } }));
  if (!data.session) throw new ApiError('حساب ساخته شد؛ لینک تأیید ایمیل را باز کنید و سپس وارد شوید');
};
export const signOut = async () => ok(await sb.auth.signOut({ scope: 'local' }));
export const requestReset = async email => ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
export const resetPassword = async password => { ok(await sb.auth.updateUser({ password })); recovering = false; history.replaceState(null, '', location.pathname); };

export async function db(path, { method = 'GET', body, prefer } = {}) {
  const s = await session();
  if (!s) throw new ApiError('دوباره وارد شوید', 401);
  const headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  let r;
  try { r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, headers, body: body && JSON.stringify(body) }); }
  catch { throw new ApiError('اتصال اینترنت برقرار نیست', 0); }
  const text = await r.text();
  let out = null;
  try { out = text ? JSON.parse(text) : null; } catch {}
  if (!r.ok) throw new ApiError(out?.message || `خطای سرور (${r.status})`, r.status, out?.code);
  return out;
}
export async function dbAll(path) {
  const out = [];
  for (let offset = 0; ; offset += 500) {
    const page = await db(`${path}${path.includes('?') ? '&' : '?'}limit=500&offset=${offset}`);
    out.push(...page);
    if (page.length < 500) return out;
  }
}
