import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weightOf, derive, fieldsFor, latin } from '../src/fields.js';
import { problems, coverage } from '../src/check.js';

const keys = (m, kind = 'production') => fieldsFor(m, kind).map(f => f.key);

test('coil weight: 235 mm core, density 2.71', () => {
  assert.equal(weightOf(970, 323.6), 1492.8);
  assert.equal(weightOf('', 100), '');
});

test('mill uses one width for output and leftover', () => {
  const d = derive('Q3', 'production', { in_weight: '3000', width: '970', radius: '323.6', rem_radius: '100' });
  assert.deepEqual([d.out_weight, d.remaining, d.scrap], [1492.8, 276.7, 1230.5]);
  assert.ok(!keys('Q3').includes('rem_width'));
});

test('doubler leftover uses the input width', () => {
  const d = derive('D1', 'production', { in_weight: '3000', in_width: '1000', out_width: '970', radius: '323.6', rem_radius: '100' });
  assert.deepEqual([d.out_weight, d.remaining], [1492.8, 285.2]);
});

test('typed weights of old records are kept', () => {
  const d = derive('Q2', 'production', { in_weight: '1000', out_weight: '900', remaining: '50' });
  assert.deepEqual([d.out_weight, d.remaining, d.scrap], ['900', '50', 50]);
});

test('banding only on Q2', () => {
  assert.ok(keys('Q2').includes('banding'));
  for (const m of ['Q3', 'Q4', 'Q5', 'D1']) assert.ok(!keys(m).includes('banding'));
});

test('input thickness below output blocks saving', () => {
  const p = problems({ machine: 'Q2', kind: 'production', data: { in_thickness: '10', out_thickness: '20' } });
  assert.ok(p.some(x => x.key === 'in_thickness' && x.block));
});

test('time gaps are reported per shift', () => {
  const [c] = coverage([{ report_date: '2026-12-30', shift: 'night', machine: 'Q2', kind: 'stop', user_id: 'u', data: { start: '19:00', end: '06:00', stop_code: '111' } }]);
  assert.ok(c.issues.some(i => i.includes('06:00') && i.includes('07:00')));
});

test('Persian digits are accepted', () => assert.equal(latin('۱۲٫۵'), '12.5'));
