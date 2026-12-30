import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

const base = '/rolling-report/';

// writes the service worker with the exact list of built files, so the app opens offline
const sw = () => ({
  name: 'sw',
  generateBundle(_, bundle) {
    const files = [base, base + 'manifest.webmanifest', base + 'icon-192.png', ...Object.keys(bundle).filter(f => f !== 'index.html').map(f => base + f)];
    const version = Object.keys(bundle).join('').replace(/\W/g, '').slice(-40);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const C='app-${version}',F=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>caches.match('${base}')));else e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))});` });
  }
});
export default defineConfig({ base, plugins: [preact(), sw()], build: { chunkSizeWarningLimit: 1200 } });
