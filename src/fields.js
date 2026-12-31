export const MACHINES = [['Q2','Q2'],['Q3','Q3'],['Q4','Q4'],['Q5','Q5'],['D1','داپلر ۱'],['D2','داپلر ۲']];
export const SHIFTS = [['morning','صبح'],['night','شب']];
export const KINDS = [['production','تولید'],['stop','توقف']];
export const PASSES = [['middle','میانی'],['final','نهایی']];
export const PROCESSES = [['doubling','دوبله'],['trim','تریم'],['rewind','بازپیچی']];
export const isDoubler = m => m?.startsWith('D');
export const label = (list, v) => list.find(x => x[0] === String(v))?.[1] ?? v ?? '';

export const STOP_GROUPS = [
 ['برق', [[111,'قطعی برق پیش‌بینی‌شده'],[112,'قطعی برق پیش‌بینی‌نشده'],[113,'در انتظار قطع برق']]],
 ['مکانیک', [[210,'تعمیرات اضطراری'],[220,'تعمیرات پیشگیرانه']]],
 ['روغن', [[311,'تخلیه و تعویض روغن'],[312,'اضافه کردن روغن'],[313,'شست‌وشوی مخازن'],[314,'کمبود روغن و قطع شدن'],[315,'دمای روغن'],[321,'تعویض و آماده‌سازی فیلتر'],[322,'خرابی فیلتر، پمپ و نشتی'],[323,'نبود خاک صافی، رنگبر و کاغذ'],[331,'اضافه کردن ادیتیو'],[332,'نبود ادیتیو'],[341,'سیاهی روغن'],[342,'بالا بودن گام روغن']]],
 ['منابع انسانی', [[411,'کمبود نفر (مرخصی)'],[412,'کمبود نفر (غیبت)'],[420,'آموزش'],[430,'غذا (ناهار/شام)'],[440,'جلسات'],[450,'مراسم‌های مناسبتی']]],
 ['مواد اولیه', [[511,'نبود مواد اولیه (شمش)'],[512,'نبود مواد اولیه (کویل)'],[514,'نبود لوله کر'],[520,'داغ بودن کویل']]],
 ['کنترل کیفیت', [[610,'عدم تأیید کیفی'],[620,'در انتظار حضور بازرس'],[630,'در انتظار نتیجه تست']]],
 ['آماده‌سازی دستگاه', [[710,'انجام CM'],[720,'انجام PM'],[721,'نظافت'],[731,'در انتظار جرثقیل'],[732,'در انتظار لیفتراک'],[733,'در انتظار گاری حمل'],[741,'تعویض غلتک و شافت'],[742,'آماده‌سازی غلتک و شافت'],[743,'گرم و سرد کردن غلتک'],[744,'خالی کردن شافت و کر'],[751,'گرم کردن روغن'],[752,'تنظیم روغن'],[760,'تیغه چینی'],[771,'هندلینگ (استارت، جا زدن، رد کردن و چسباندن کویل)'],[772,'هندلینگ (پاره شدن کویل)'],[780,'خرابی پرس'],[781,'خرابی چاپر'],[782,'پر بودن لوله‌ها']]],
 ['برنامه‌ریزی', [[810,'نداشتن برنامه تولید'],[820,'تغییر برنامه تولید'],[830,'نگهداری برنامه‌ریزی‌شده']]],
 ['حوادث پیش‌بینی‌نشده', [[910,'حوادث'],[920,'آتش'],[930,'قطع آب'],[940,'قطع گاز']]]
];
export const STOPS = STOP_GROUPS.flatMap(g => g[1]).map(([c,t]) => [String(c), `${c} - ${t}`]);
export const MARKS = ['پین هول','پارگی نواری','تلرانس ضخامت','موج لبه','موج وسط','موج ۱/۴','خالی کردگی','روغن زیاد داپلر','مارک غلطک','خط غلطک','ترک لبه','شل پیچیده شدن کویل','جویدگی','اکسید شدگی','تریم نامناسب'].map((t,i) => [String(101+i), `${101+i} - ${t}`]);

const f = (key, title, type, extra = {}) => ({ key, title, type, ...extra });
const num = (key, title, unit, extra) => f(key, title, 'number', { unit, ...extra });
const R = { req: true };
const start = f('start','ساعت شروع','time',R), end = f('end','ساعت پایان','time',R);
const notes = f('notes','شرح عملیات / توضیحات','text');
// the output coil and what is left of the input coil are each shown in their own box
const OUT = { group: 'out' }, REM = { group: 'rem' };
export const GROUPS = { out: 'اطلاعات کویل خروجی', rem: 'باقی‌مانده' };
const radius = num('radius','شعاع خروجی','میلی‌متر',{...R, ...OUT});
const outWeight = f('out_weight','وزن خروجی','auto',{unit:'کیلو', ...OUT});
// what is left is the input coil, so its width is never asked again
const remaining = [num('rem_radius','شعاع باقی‌مانده','میلی‌متر',REM),
 f('remaining','وزن باقی‌مانده (خودکار)','auto',{unit:'کیلو', ...REM})];
const scrap = f('scrap','ضایعات (خودکار)','auto',{unit:'کیلو'});
const MILL = [
 f('pass','پاس','choice',{options:PASSES,chips:true,req:true,must:true}),
 f('coil','شماره کویل','coil',R),
 start, end,
 num('final_thickness','ضخامت نهایی','میکرون',R),
 num('in_thickness','ضخامت ورودی','میکرون',R), num('out_thickness','ضخامت خروجی','میکرون',R),
 num('in_weight','وزن ورودی','کیلو',R),
 num('width','عرض کویل','میلی‌متر',{...R, ...OUT}), radius, outWeight, ...remaining, scrap,
 num('speed','میانگین سرعت دستگاه','',R), num('preload','فشار پریلود','',R),
 num('unwind','کشش بازکن','',R), num('rewind','کشش جمع‌کن','',R),
 f('banding','بندینگ','signed',R),
 num('marks_old','تعداد علامت از قبل',''), num('marks_new','تعداد علامت جدید',''),
 f('mark_code','کد علامت','choice',{options:MARKS}), notes
];
const DOUBLER = [
 f('process','فرایند','choice',{options:PROCESSES,chips:true,req:true}),
 f('coil','شماره کویل','coil',R),
 start, end,
 f('alloy','آلیاژ','coil',R), num('thickness','ضخامت نهایی','میکرون',R),
 num('in_width','عرض ورودی','میلی‌متر',R), num('in_weight','وزن ورودی','کیلو',R),
 num('out_width','عرض خروجی','میلی‌متر',{...R, ...OUT}), radius, outWeight, ...remaining, scrap,
 num('speed','سرعت','',R), notes
];
const STOP = [f('stop_code','کد توقف','choice',{options:STOPS,groups:true,req:true,must:true}), start, end, notes];
// banding exists only on Q2
const NO_BANDING = MILL.filter(f => f.key !== 'banding');
export const fieldsFor = (machine, kind) => kind === 'stop' ? STOP : isDoubler(machine) ? DOUBLER : machine === 'Q2' ? MILL : NO_BANDING;
export const has = v => v !== undefined && v !== null && String(v).trim() !== '';
const round = x => Math.round(x * 10) / 10;

// Coil weight = volume of the aluminium ring on the steel core x density.
export const CORE_DIAMETER = 235; // mm, outer diameter of the steel core
export const DENSITY = 2.71;      // g/cm3
export function weightOf(width, radius) {
  const w = Number(width), r = Number(radius);
  return w > 0 && r > 0 ? round(Math.PI * r * (CORE_DIAMETER + r) * w * DENSITY / 1e6) : '';
}
// Returns the data with the calculated fields filled in.
export function derive(machine, kind, d) {
  if (kind === 'stop') return d;
  // records saved before these size fields existed keep their typed weights
  const out = d.radius !== undefined ? weightOf(isDoubler(machine) ? d.out_width : d.width, d.radius) : d.out_weight ?? '';
  // a mill keeps the coil's width; a doubler may change it, so the leftover uses the input width
  const rem = d.rem_radius !== undefined ? weightOf(isDoubler(machine) ? d.in_width : d.width, d.rem_radius) : d.remaining ?? '';
  const sc = has(d.in_weight) && has(out) ? round(Number(d.in_weight) - out - Number(rem || 0)) : '';
  return { ...d, out_weight: out, remaining: rem, scrap: sc };
}
export const latin = s => String(s).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/٫/g,'.');
export const isTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '');
export function show(field, d) {
  if (field.type === 'choice') return has(d[field.key]) ? label(field.options, d[field.key]) : '';
  return d[field.key] ?? '';
}
