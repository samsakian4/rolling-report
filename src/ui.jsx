import { toJ, fromJ, monthLength, MONTHS } from './date.js';

export const Chips = ({ options, value, onPick, column }) => <div class={'chips' + (column ? ' column' : '')}>
  {options.map(([v, t]) => <button type="button" key={v} class={String(v) === String(value) ? 'on' : ''} onClick={() => onPick(v)}>{t}</button>)}
</div>;

export function DatePick({ value, onChange }) {
  const { jy, jm, jd } = toJ(value);
  const sel = (val, items, make) => <select value={val} onChange={e => onChange(make(+e.target.value))}>{items.map(([v, t]) => <option value={v} selected={v === val}>{t}</option>)}</select>;
  const seq = (a, n) => Array.from({ length: n }, (_, i) => [a + i, a + i]);
  return <div class="date">
    {sel(jd, seq(1, monthLength(jy, jm)), d => fromJ(jy, jm, d))}
    {sel(jm, MONTHS.map((t, i) => [i + 1, t]), m => fromJ(jy, m, jd))}
    {sel(jy, seq(1404, 12), y => fromJ(y, jm, jd))}
  </div>;
}
