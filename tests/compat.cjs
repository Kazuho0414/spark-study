// Compatibility between the published version (old) and this version (new)
// sharing one browser profile, as when a tab opened before an update stays open.
//   node tests/compat.cjs <origin>   e.g. http://localhost:8112
// <origin>/old/ serves the published site and <origin>/new/ this checkout.
// Only a throwaway browser profile is used; no real study record is touched.
'use strict';
const {chromium} = require('playwright');
const assert = require('assert/strict');

const origin = process.argv[2];
const HOLD = '〔問題文を読み込み中〕';
const DA = 'data-analyst-20261215';
const results = [];
const check = (name, fn) => { try { fn(); results.push(['OK', name]); } catch (e) { results.push(['NG', name, e.message.split('\n')[0]]); } };

async function open(context, version, page, errors) {
  const p = await context.newPage();
  p.on('pageerror', e => errors.push(`${version}/${page}: ${e.message}`));
  p.on('dialog', d => d.accept());
  // This version serves every bank from index.html#<bank>; the old file names only redirect.
  const path = version === 'new' ? 'index.html#' + page.replace(/\.html$/, '') : page;
  await p.goto(`${origin}/${version}/${path}`, {waitUntil: 'load'});
  await p.waitForFunction(() => typeof activeKey !== 'undefined' && document.querySelector('#app')?.children.length > 0);
  await settle(p);
  return p;
}
async function settle(p) {
  await p.waitForFunction(() => !(globalThis.StudyBodies?.pending?.()), null, {timeout: 20000});
  await p.waitForTimeout(100);
}
async function click(p, selector) {
  const el = await p.$(selector);
  if (!el) return false;
  await el.click();
  await settle(p);
  return true;
}
async function answer(p, count) {
  for (let i = 0; i < count; i++) {
    await p.evaluate(() => {
      const s = state.sessions[activeKey], q = Q[s.ids[s.pos]];
      const want = Array.isArray(q.correct_many) ? q.correct_many : [q.correct];
      for (const input of document.querySelectorAll('#answers input')) if (want.includes(Number(input.value)) && !input.checked) input.click();
    });
    await p.waitForTimeout(150);
    if (i < count - 1 && !(await click(p, '#next'))) break;
  }
}
async function stored(p) {
  return p.evaluate(() => StudyStorage.getItem('study-library-v1'));
}
async function close(p) {
  await p.evaluate(() => { try { save(); } catch {} });
  await p.waitForTimeout(1200);
  await p.close();
}
const bankStates = text => Object.fromEntries(Object.entries(JSON.parse(text).banks).map(([id, b]) => [id, b.state]));
function keepsHistory(before, after) {
  const b = bankStates(before), a = bankStates(after);
  for (const [id, s] of Object.entries(b)) {
    assert.ok(a[id], `bank ${id} disappeared`);
    for (const t of s.attempts) assert.ok(a[id].attempts.some(x => x.id === t.id), `${id}: attempt ${t.id} lost`);
    for (const [key, session] of Object.entries(s.sessions)) {
      const now = a[id].sessions[key];
      assert.ok(now, `${id}: session ${key} lost`);
      for (const [qid, v] of Object.entries(session.answers)) assert.deepEqual(now.answers[qid], v, `${id}: answer ${qid} changed`);
    }
  }
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  await context.route(/gstatic\.com|firebaseio|identitytoolkit|securetoken/, r => r.abort());
  const errors = [];

  // 1. The published version records answers in three banks.
  let p = await open(context, 'old', 'de-pro.html', errors);
  await click(p, '[data-form]'); await answer(p, 3); await click(p, '#pauseSession'); await close(p);
  p = await open(context, 'old', 'data-analyst.html', errors);
  await click(p, '[data-form]'); await answer(p, 2); await click(p, '#pauseSession'); await close(p);
  p = await open(context, 'old', 'vocabulary.html', errors);
  await click(p, '[data-set]'); await answer(p, 2); await close(p);
  p = await open(context, 'old', 'spark.html', errors);
  const t0 = await stored(p);
  await close(p);
  const da0 = JSON.stringify(JSON.parse(t0).banks[DA].data);
  check('published version saves the Data Analyst text', () => assert.ok(da0.length > 500000, `length ${da0.length}`));

  // 2. This version continues the same record.
  p = await open(context, 'new', 'de-pro.html', errors);
  const listed = await p.$('[data-resume]');
  check('new: paused DE Pro session is listed', () => assert.ok(listed));
  await click(p, '[data-resume]');
  const shown = await p.evaluate(() => document.querySelector('#app').innerText);
  check('new: resumed question shows its text', () => { assert.ok(!shown.includes(HOLD)); assert.ok(shown.length > 200); });
  await click(p, '#next'); await answer(p, 1); await click(p, '#pauseSession');
  const t1 = await stored(p);
  check('new: keeps every earlier answer and attempt', () => keepsHistory(t0, t1));
  check('new: keeps the saved Data Analyst text byte for byte', () => assert.equal(JSON.stringify(JSON.parse(t1).banks[DA].data), da0));
  check('new: saves no placeholder text', () => assert.ok(!t1.includes(HOLD)));
  check('new: other banks saved without text, as before', () => {
    const v = JSON.parse(t1), o = JSON.parse(t0);
    for (const [id, b] of Object.entries(v.banks)) if (id !== DA) assert.deepEqual(b.data, o.banks[id].data, id);
  });

  // 3. Cloud payloads and merges are the same in both versions.
  const t0mod = (() => { const v = JSON.parse(t0); v.banks['databricks-de-pro-339-20261111'].state.settings.compatProbe = true; return JSON.stringify(v); })();
  const compute = page => page.evaluate(([a, b, c]) => {
    const L = StudyLibrary, P = JSON.parse;
    return {
      cloud: JSON.stringify(L.cloudSnapshot(P(b))),
      merge: JSON.stringify(L.cloudSnapshot(L.merge(P(a), P(b), P(c)).value)),
      exported: typeof exportSnapshot === 'function' ? JSON.stringify(exportSnapshot()) : '',
      snapshotRoundTrip: JSON.stringify(L.cloudSnapshot(JSON.parse(JSON.stringify(L.snapshot())))),
    };
  }, [t0, t1, t0mod]);
  const fresh = await compute(p);
  await close(p);
  p = await open(context, 'old', 'de-pro.html', errors);
  const published = await compute(p);
  check('cloud payload identical to the published version', () => assert.equal(fresh.cloud, published.cloud));
  check('three-way merge result identical to the published version', () => assert.equal(fresh.merge, published.merge));
  check('new: a copy of the page state normalises back without placeholders', () => assert.ok(!fresh.snapshotRoundTrip.includes(HOLD)));
  check('new: downloaded backup has no placeholder text', () => assert.ok(fresh.exported && !fresh.exported.includes(HOLD)));
  const imported = await p.evaluate(text => {
    try { const v = StudyLibrary.normalize(JSON.parse(text)); return {ok: true, q: v.banks['databricks-de-pro-339-20261111'].data.exams[0].questions[0].stem.slice(0, 40)}; }
    catch (e) { return {ok: false, error: e.message}; }
  }, fresh.exported);
  check('published version reads the new backup', () => { assert.ok(imported.ok, imported.error); assert.ok(!imported.q.includes(HOLD)); });

  // 4. A tab of the published version opened after the update still works.
  const old = await p.evaluate(() => ({error: StudyLibrary.error, sessions: Object.values(state.sessions).map(s => Object.keys(s.answers).length)}));
  check('published version reopens the record without error', () => { assert.equal(old.error, ''); assert.ok(old.sessions.includes(4), JSON.stringify(old.sessions)); });
  await close(p);
  p = await open(context, 'old', 'data-analyst.html', errors);
  const daOld = await p.evaluate(() => ({error: StudyLibrary.error, n: Object.keys(state.sessions).length}));
  check('published Data Analyst page reopens the record', () => { assert.equal(daOld.error, ''); assert.equal(daOld.n, 1); });
  await close(p);

  check('no script errors', () => assert.deepEqual(errors, []));
  await browser.close();
  for (const r of results) console.log(r.join('  '));
  process.exit(results.some(r => r[0] === 'NG') ? 1 : 0);
})();
