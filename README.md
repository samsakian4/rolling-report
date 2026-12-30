# گزارش تولید (PWA)
اپ ثبت گزارش نورد (Q2 تا Q5) و داپلر ۱ و ۲ — Preact + Vite، بک‌اند Neon (Auth و Data API).

- نخستین کاربری که ثبت‌نام کند مدیر است؛ بقیه اپراتورند و مدیر می‌تواند نقش را تغییر دهد.
- اسکیمای دیتابیس: `db/schema.sql`
- مسیرهای `/auth` و `/api` با `public/_redirects` به Neon پروکسی می‌شوند (میزبانی روی Netlify).
- اجرا: `npm install && npm run dev` · ساخت: `npm run build`
