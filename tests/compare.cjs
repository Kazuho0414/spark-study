// Compare two scenario outputs: node tests/compare.cjs a.json b.json
'use strict';
const fs = require('fs');
const [a, b] = process.argv.slice(2).map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
let diffs = 0;
const firstDiff = (x, y) => { let i = 0; while (i < x.length && x[i] === y[i]) i++; return i; };
for (const bank of Object.keys(a)) {
  const A = a[bank], B = b[bank];
  if (!B) { console.log('MISSING', bank); diffs++; continue; }
  const n = Math.max(A.shots.length, B.shots.length);
  for (let i = 0; i < n; i++) {
    const x = A.shots[i], y = B.shots[i];
    if (!x || !y || x.label !== y.label) { console.log(bank, 'screen', i, 'label', x?.label, '!=', y?.label); diffs++; break; }
    for (const k of ['app', 'status']) if (x[k] !== y[k]) {
      const p = firstDiff(x[k] || '', y[k] || '');
      console.log(`${bank} ${x.label} ${k} differs at ${p}:\n  A: ${(x[k] || '').slice(Math.max(0, p - 80), p + 120)}\n  B: ${(y[k] || '').slice(Math.max(0, p - 80), p + 120)}`);
      diffs++;
    }
  }
  if (JSON.stringify(A.events) !== JSON.stringify(B.events)) { console.log(bank, 'events differ'); diffs++; }
  // STRIP_DATA=bank-id,...: compare without the saved copy of those banks' text.
  for (const id of (process.env.STRIP_DATA || '').split(',').filter(Boolean)) for (const S of [A, B]) {
    for (const key of ['study-library-v1']) if (S.storage[key]) {
      const v = JSON.parse(S.storage[key]);
      if (v.banks?.[id]) v.banks[id].data = '(stripped)';
      S.storage[key] = JSON.stringify(v);
    }
  }
  const keys = new Set([...Object.keys(A.storage), ...Object.keys(B.storage)]);
  for (const k of keys) if (A.storage[k] !== B.storage[k]) {
    const x = A.storage[k] || '', y = B.storage[k] || '', p = firstDiff(x, y);
    console.log(`${bank} storage ${k} differs at ${p}/${x.length}/${y.length}:\n  A: ${x.slice(Math.max(0, p - 80), p + 120)}\n  B: ${y.slice(Math.max(0, p - 80), p + 120)}`);
    diffs++;
  }
  for (const e of B.errors) { console.log(bank, 'error in B:', e); diffs++; }
}
console.log(diffs ? `${diffs} difference(s)` : 'identical');
process.exit(diffs ? 1 : 0);
