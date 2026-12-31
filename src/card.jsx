import { fieldsFor, show, has, label, MACHINES, SHIFTS } from './fields.js';
import { problems } from './check.js';
import { jstr, canEdit, deadline, clock } from './date.js';

export function Card({ e, who, manager, open, onEdit, onDelete, onDiscard }) {
  const bad = problems(e), allowed = manager || canEdit(e);
  return <details class={'card' + (bad.length ? ' warn' : '')} open={open}>
    <summary>
      <span class="tag">{label(MACHINES, e.machine)}</span>
      <b>{e.kind === 'stop' ? `توقف ${e.data.stop_code || ''}` : `کویل ${e.data.coil || '—'}`}</b>
      <span dir="ltr" class="span">{e.data.start}–{e.data.end}</span>
      <small>{jstr(e.report_date)} · {label(SHIFTS, e.shift)}{who && ` · ${who}`}
        {bad.length > 0 && ` · ⚠ ${bad.length} مورد`}{!manager && (allowed ? ` · ویرایش تا ${clock(deadline(e))}` : ' · 🔒 قفل')}{e.pending && ' · ⏳ ارسال نشده'}</small>
    </summary>
    {bad.map(p => <button type="button" class="issue" disabled={!allowed || !onEdit} onClick={() => onEdit(p.key)}>⚠ {p.text}</button>)}
    {e.error && <><p class="msg">{e.error}</p>{onDiscard && <button type="button" class="danger wide" onClick={onDiscard}>صرف‌نظر از تغییر ارسال‌نشده</button>}</>}
    <ul class="review">{fieldsFor(e.machine, e.kind).filter(f => has(show(f, e.data))).map(f => <li><span>{f.title}</span><b>{String(show(f, e.data))}</b></li>)}</ul>
    <div class="row">{onEdit && allowed && <button onClick={() => onEdit()}>ویرایش</button>}{onDelete && allowed && <button class="danger" onClick={onDelete}>حذف</button>}</div>
  </details>;
}
