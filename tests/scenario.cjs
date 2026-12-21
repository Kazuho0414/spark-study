// Deterministic UI scenario for regression comparison between site versions.
//   node tests/scenario.cjs <baseUrl> <out.json> [bank ...]
// Environment: ROUTES='{"spark":"index.html#spark",...}' overrides page paths.
// Each bank runs in a fresh browser context with a fake clock and a seeded
// Math.random, drives the real UI, and records every screen and the saved
// study library. Network access to Firebase is blocked.
'use strict';
const {chromium} = require('playwright');
const fs = require('fs');

const [base, outFile, ...only] = process.argv.slice(2);
const ROUTES = JSON.parse(process.env.ROUTES || '{}');
const BANKS = ['spark', 'de-pro', 'context-engineer', 'data-analyst', 'vocabulary'].filter(b => !only.length || only.includes(b));
const START = Date.parse('2026-12-20T09:00:00+09:00');

const seed = `(() => {let s = 20261221 >>> 0; Math.random = () => {s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296;};})();`;

const normalize = html => html.replace(/\s+/g, ' ').replace(/ ?(<|>) ?/g, '$1').trim();

async function snap(page, label, shots) {
  await page.clock.runFor(50);
  await settle(page);
  const value = await page.evaluate(() => ({
    app: document.querySelector('#app')?.innerHTML ?? null,
    status: document.querySelector('#status')?.textContent ?? null,
  }));
  shots.push({label, app: normalize(value.app ?? ''), status: value.status});
}

// New versions may fetch question text before rendering; wait until no fetch is pending.
async function settle(page) {
  for (let i = 0; i < 100; i++) {
    const busy = await page.evaluate(() => (globalThis.StudyBodies?.pending?.() || 0));
    if (!busy) return;
    // Real time passes for the fetch; the page clock stays still so timestamps match.
    await page.waitForTimeout(30);
  }
}

async function storage(page) {
  return page.evaluate(() => {
    const out = {};
    for (const k of Object.keys(localStorage).sort()) {
      if (k.startsWith('study-cloud') || k === 'study-sync-backup') continue;
      out[k] = globalThis.StudyStorage ? StudyStorage.getItem(k) : localStorage.getItem(k);
    }
    return out;
  });
}

async function click(page, selector) {
  const el = await page.$(selector);
  if (!el) return false;
  await el.click();
  await page.clock.runFor(100);
  await settle(page);
  return true;
}

async function answerCurrent(page, mode) {
  return page.evaluate(m => {
    const s = state.sessions[activeKey];
    if (!s) return 'no-session';
    const q = Q[s.ids[s.pos]];
    const want = Array.isArray(q.correct_many) ? q.correct_many : [q.correct];
    let pick = want;
    if (m === 'wrong') {
      const others = q.options.map((_, i) => i).filter(i => !want.includes(i));
      pick = want.length > 1 ? [...want.slice(0, want.length - 1), others[0]] : [others[0]];
    }
    const inputs = [...document.querySelectorAll('#answers input')];
    for (const i of pick) {
      const input = inputs.find(x => Number(x.value) === i);
      if (input && !input.checked && !input.disabled) input.click();
    }
    return q.id + ':' + pick.join(',');
  }, mode);
}

const VIEWS = ['home', 'study', 'analytics', 'history', 'records'];

async function examScenario(page, shots, events) {
  for (const v of VIEWS) if (await click(page, `nav [data-nav="${v}"]`)) await snap(page, 'view:' + v, shots);
  await click(page, 'nav [data-nav="home"]');
  if (!(await click(page, '[data-form]'))) { events.push('no data-form'); return; }
  await snap(page, 'q1', shots);
  for (let i = 0; i < 6; i++) {
    events.push(await answerCurrent(page, i % 3 === 1 ? 'wrong' : 'right'));
    await page.clock.runFor(1500);
    await snap(page, 'answered' + i, shots);
    if (!(await click(page, '#next'))) break;
  }
  await click(page, '[data-pos="10"]');
  await snap(page, 'pos10', shots);
  if (await click(page, '#submit')) {
    await snap(page, 'submit-confirm', shots);
    await click(page, '#confirmSubmit');
    await snap(page, 'result', shots);
  }
  for (const v of VIEWS) if (await click(page, `nav [data-nav="${v}"]`)) await snap(page, 'after:' + v, shots);
  await click(page, 'nav [data-nav="history"]');
  if (await click(page, '[data-result]')) await snap(page, 'history-result', shots);
  await click(page, 'nav [data-nav="study"]');
  if (await click(page, '[data-review-all]')) {
    await snap(page, 'review-start', shots);
    for (let i = 0; i < 3; i++) {
      events.push(await answerCurrent(page, i === 0 ? 'wrong' : 'right'));
      await page.clock.runFor(1200);
      await snap(page, 'review' + i, shots);
      if (!(await click(page, '#reviewNext'))) break;
    }
    await click(page, '#pauseSession');
  }
  await click(page, 'nav [data-nav="home"]');
  const forms = await page.$$('[data-form]');
  if (forms[1]) {
    await forms[1].click(); await page.clock.runFor(100); await settle(page);
    events.push(await answerCurrent(page, 'right'));
    await snap(page, 'form2', shots);
    await click(page, '#pauseSession');
    await snap(page, 'paused-home', shots);
    if (await click(page, '[data-resume]')) await snap(page, 'resumed', shots);
    await click(page, '#pauseSession');
  }
  await click(page, 'nav [data-nav="study"]');
  if (await click(page, '[data-domain]')) { await snap(page, 'domain', shots); await click(page, '#pauseSession'); }
  await click(page, 'nav [data-nav="study"]');
  if (await click(page, '[data-category]')) { await snap(page, 'category', shots); await click(page, '#pauseSession'); }
  await click(page, 'nav [data-nav="records"]');
  if (await click(page, '[data-source-set]')) await snap(page, 'source-set', shots);
  await click(page, 'nav [data-nav="records"]');
  if (await click(page, '[data-rebuild-archive]')) await snap(page, 'rebuild-archive', shots);
  await click(page, 'nav [data-nav="home"]');
  await snap(page, 'final-home', shots);
}

async function vocabScenario(page, shots, events) {
  for (const v of VIEWS) if (await click(page, `nav [data-nav="${v}"]`)) await snap(page, 'view:' + v, shots);
  await click(page, 'nav [data-nav="home"]');
  if (!(await click(page, '[data-set]'))) { events.push('no data-set'); return; }
  await snap(page, 'q1', shots);
  for (let i = 0; i < 5; i++) {
    events.push(await answerCurrent(page, i % 2 ? 'wrong' : 'right'));
    await page.clock.runFor(1200);
    await snap(page, 'answered' + i, shots);
    if (!(await click(page, '#next'))) break;
  }
  for (const v of VIEWS) if (await click(page, `nav [data-nav="${v}"]`)) await snap(page, 'after:' + v, shots);
  await click(page, 'nav [data-nav="home"]');
  if (await click(page, '[data-resume]')) await snap(page, 'resumed', shots);
  await click(page, 'nav [data-nav="study"]');
  if (await click(page, '[data-review-all]')) await snap(page, 'review', shots);
  await click(page, 'nav [data-nav="home"]');
  if (await click(page, '[data-band]')) await snap(page, 'band', shots);
  await click(page, 'nav [data-nav="home"]');
  await snap(page, 'final-home', shots);
}

(async () => {
  const browser = await chromium.launch();
  const result = {};
  for (const bank of BANKS) {
    const context = await browser.newContext({viewport: {width: 1100, height: 900}});
    await context.route(/gstatic\.com|firebaseio|identitytoolkit|securetoken/, r => r.abort());
    await context.addInitScript(seed);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    await page.clock.install({time: START});
    await page.clock.pauseAt(START);
    const url = base + (ROUTES[bank] || (bank === 'spark' ? 'spark.html' : bank + '.html'));
    await page.goto(url, {waitUntil: 'load'});
    for (let i = 0; i < 200; i++) {
      await page.clock.runFor(50);
      if (await page.evaluate(() => typeof activeKey !== 'undefined' && document.querySelector('#app')?.children.length > 0)) break;
      await page.waitForTimeout(50);
    }
    const shots = [], events = [];
    try {
      if (bank === 'vocabulary') await vocabScenario(page, shots, events);
      else await examScenario(page, shots, events);
    } catch (e) { errors.push('scenario: ' + e.message); }
    await page.clock.runFor(3000);
    result[bank] = {shots, events, errors, storage: await storage(page)};
    await context.close();
    console.error(bank, shots.length, 'screens,', errors.length, 'errors', errors.slice(0, 3));
  }
  await browser.close();
  fs.writeFileSync(outFile, JSON.stringify(result));
})();
