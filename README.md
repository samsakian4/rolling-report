# گزارش تولید (PWA)
اپ ثبت گزارش نورد (Q2 تا Q5) و داپلر ۱ و ۲ — Preact + Vite، بک‌اند Supabase (Auth و دیتابیس).

- ثبت‌نام اپراتور بدون تأیید است؛ مدیر با کد دعوت یک‌بارمصرف اضافه می‌شود. شیفت‌ها: صبح ۰۷–۱۹ و شب ۱۹–۰۷.
- وزن خروجی = π × شعاع × (۲۳۵ + شعاع) × عرض × ۲٫۷۱ ÷ ۱۰⁶ (ثابت‌ها در `src/fields.js`).
- قوانین مهلت ثبت و ویرایش: `db/002_shifts_open_signup_edit_window.sql`.
- اسکیمای دیتابیس: `db/schema.sql`
- آدرس و کلید Supabase در `src/config.js`؛ میزبانی روی GitHub Pages (شاخه `gh-pages`).
- اجرا: `npm install && npm run dev` · ساخت: `npm run build`
