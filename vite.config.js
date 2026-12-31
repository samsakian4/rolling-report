import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { SUPABASE_URL } from './src/config.js';

const base = '/rolling-report/';

// writes the service worker with the exact list of built files, so the app opens offline
const sw = () => ({
  name: 'sw',
  generateBundle(_, bundle) {
    const files = [base, base + 'manifest.webmanifest', base + 'icon-192.png', ...Object.keys(bundle).filter(f => f !== 'index.html').map(f => base + f)];
    // a new cache for every build whose files differ
    const version = createHash('sha256').update(files.join()).digest('hex').slice(0, 16);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const C='app-${version}',F=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C&&x.startsWith('app-')).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>caches.match('${base}',{ignoreVary:true})));else e.respondWith(caches.match(e.request,{ignoreVary:true}).then(r=>r||fetch(e.request)))});` });
  }
});
// Content-Security-Policy for the built app: own files only, data goes only to the app's Supabase project.
const csp = () => ({
  name: 'csp', apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: `default-src 'self'; connect-src 'self' ${SUPABASE_URL}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'` }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head' }]
});
export default defineConfig({ base, plugins: [preact(), csp(), sw()], build: { chunkSizeWarningLimit: 1200 } });
