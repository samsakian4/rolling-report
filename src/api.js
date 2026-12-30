// /auth and /api are proxied to Neon (see public/_redirects) so the session cookie stays first-party.
let token = null, exp = 0;
export class ApiError extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code; } }

async function call(url, opts = {}) {
  let r;
  try { r = await fetch(url, { credentials: 'include', ...opts }); }
  catch { throw new ApiError('اتصال اینترنت برقرار نیست', 0); }
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch {}
  if (!r.ok) throw new ApiError(body?.message || `خطای سرور (${r.status})`, r.status, body?.code);
  return body;
}
const auth = (path, body) => call('/auth' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});

export const session = () => auth('/get-session');
export const signIn = (email, password) => { token = null; return auth('/sign-in/email', { email, password }); };
export const signUp = (email, password, name) => { token = null; return auth('/sign-up/email', { email, password, name }); };
export const signOut = () => { token = null; return auth('/sign-out', {}); };
export const requestReset = email => auth('/email-otp/request-password-reset', { email });
export const resetPassword = (email, otp, password) => auth('/email-otp/reset-password', { email, otp, password });

async function jwt() {
  if (token && Date.now() < exp) return token;
  token = (await auth('/token'))?.token;
  if (!token) throw new ApiError('دوباره وارد شوید', 401);
  exp = JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).exp * 1000 - 30000;
  return token;
}
export async function db(path, { method = 'GET', body, prefer } = {}) {
  const headers = { Authorization: 'Bearer ' + await jwt(), 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  return call('/api/' + path, { method, headers, body: body && JSON.stringify(body) });
}
export async function dbAll(path) {
  const out = [];
  for (let offset = 0; ; offset += 500) {
    const page = await db(`${path}${path.includes('?') ? '&' : '?'}limit=500&offset=${offset}`);
    out.push(...page);
    if (page.length < 500) return out;
  }
}
