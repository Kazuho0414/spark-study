#!/usr/bin/env node
// Split the published question banks into a catalog, one index per bank and
// one file per question, then verify that the split reproduces every question.
//
//   node tools/split-banks.mjs          write banks/ and verify it
//   node tools/split-banks.mjs --check  verify banks/ without writing
//
// The *-bank.js files stay the source of truth until the practice pages read
// banks/ directly. Never edit banks/ by hand: change the source and rerun.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'banks');
const check = process.argv.includes('--check');

// Fields needed to grade, schedule reviews and analyse without the question text.
const INDEX_FIELDS = ['id', 'number', 'mock', 'form', 'correct', 'correct_many', 'correct_before', 'grading_hold',
  'domain', 'topic', 'concept', 'concept_label', 'family_id', 'decision_id', 'difficulty',
  'source_kind', 'source_form', 'source_number', 'evaluation', 'priority_score',
  'content_revision', 'source_hash'];

const BANKS = [
  {dir: 'spark', global: 'EXAM4_BANK', files: ['exam4-bank.js'], plan: ['exam4-plan.js', 'EXAM4_PLAN'],
    feedback: ['feedback-ja.js', 'SPARK_FEEDBACK_JA'], page: 'index.html#spark', language: 'en+ja'},
  {dir: 'de-pro', global: 'DEPRO_BANK', files: ['depro-bank.js'], plan: ['depro-plan.js', 'DEPRO_PLAN'],
    page: 'index.html#de-pro', language: 'ja+en'},
  {dir: 'context-engineer', global: 'CE_BANK', files: ['ce-bank.js'], plan: ['ce-plan.js', 'CE_PLAN'],
    page: 'index.html#context-engineer', language: 'en+ja'},
  {dir: 'data-analyst', global: 'DA_BANK', files: ['da-bank.js'], plan: ['da-plan.js', 'DA_PLAN'],
    page: 'index.html#data-analyst', language: 'en+ja'},
  {dir: 'vocabulary', global: 'VOCAB_BANK', files: ['vocab-bank.js'], page: 'index.html#vocabulary', language: 'en+ja',
    details: ['vocab-bank.js', 'VOCAB_DETAILS'], summary: ['vocab-bank.js', 'VOCAB_SUMMARY']},
];

function load(file, name) {
  const context = vm.createContext({});
  context.window = context;
  context.globalThis = context;
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, {filename: file});
  const value = vm.runInContext(`typeof ${name} === 'undefined' ? undefined : ${name}`, context);
  if (value === undefined) throw Error(`${file} does not define ${name}`);
  return JSON.parse(JSON.stringify(value));
}

// The pages validate every bank with StudyLibrary.validateBank. A saved copy of a
// bank counts as the published edition when its validated JSON has this hash.
function validatedHashes() {
  const store = new Map();
  const context = vm.createContext({console, localStorage: {getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), key: i => [...store.keys()][i] ?? null,
    get length() { return store.size; }}});
  context.window = context;
  context.globalThis = context;
  for (const file of ['question-bank.js', 'additional-questions.js', 'bundled-banks.js', 'priority-questions.js',
    'exam4-bank.js', 'exam4-plan.js', 'learning-engine.js', 'depro-bank.js', 'ce-bank.js', 'ce-plan.js',
    'ce-rebuild.js', 'vocab-bank.js', 'da-bank.js', 'study-library.js', 'study-body-hash.js'])
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, {filename: file});
  const out = {};
  for (const spec of BANKS) out[spec.dir] = vm.runInContext(
    `StudyBodyHash(JSON.stringify(StudyLibrary.validateBank(${spec.global})))`, context);
  return out;
}

// Word details (VOCAB_DETAILS): lists and sorting need these fields; the
// example sentence and notes travel with the question text.
const DETAIL_BODY = ['example', 'source', 'risk_note', 'confusion_note', 'option_sources'];

const SAFE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/;
const pick = (q, keep) => Object.fromEntries(Object.entries(q).filter(([k]) => keep(k)));
const json = (value, pretty = true) => JSON.stringify(value, null, pretty ? 1 : 0) + '\n';

function split(spec, validatedHash) {
  const bank = load(spec.files[0], spec.global);
  const plan = spec.plan ? load(...spec.plan) : null;
  const feedback = spec.feedback ? load(...spec.feedback) : null;
  const details = spec.details ? load(...spec.details) : null;
  const bodies = new Map();
  const detailIndex = {};
  const toIndex = q => {
    if (!SAFE_ID.test(q.id) || bodies.has(q.id)) throw Error(`${spec.dir}: unsafe or duplicate id ${q.id}`);
    const body = pick(q, k => !INDEX_FIELDS.includes(k));
    if (feedback?.[q.id]) body.feedback_ja = feedback[q.id];
    if (details) {
      const d = details[q.id];
      if (!d) throw Error(`${spec.dir}: no word details for ${q.id}`);
      detailIndex[q.id] = pick(d, k => !DETAIL_BODY.includes(k));
      body.word_detail = pick(d, k => DETAIL_BODY.includes(k));
    }
    bodies.set(q.id, body);
    return {...pick(q, k => INDEX_FIELDS.includes(k)), option_count: q.options.length};
  };
  const {exams, additional, ...rest} = bank;
  const index = {
    schema: 'study-bank-index-v1',
    ...rest,
    exams: exams.map(({questions, ...exam}) => ({...exam, questions: questions.map(toIndex)})),
    ...(additional === undefined ? {} : {additional: additional.map(toIndex)}),
    ...(plan ? {plan} : {}),
    ...(details ? {details: detailIndex, summary: load(...spec.summary)} : {}),
    validated_hash: validatedHash,
  };
  const missing = feedback ? Object.keys(feedback).filter(id => !bodies.has(id)) : [];
  if (details && Object.keys(details).some(id => !bodies.has(id))) throw Error(`${spec.dir}: word details without a question`);
  if (missing.length) index.feedback_ja_unmatched = Object.fromEntries(missing.map(id => [id, feedback[id]]));
  const entry = {id: bank.id, dir: spec.dir, title: bank.title, edition: bank.edition ?? 0, page: spec.page,
    language: spec.language, exams: exams.length,
    questions: bodies.size, practice_questions: plan ? plan.mock_question_ids.length : exams.reduce((n, e) => n + e.questions.length, 0)};
  return {spec, bank, plan, feedback, index, bodies, entry};
}

// Rebuild each question from its index entry and body and compare with the source.
function verify(result, readIndex, readBody) {
  const {spec, bank, plan, feedback} = result;
  const details = spec.details ? load(...spec.details) : null;
  const rebuiltDetails = {};
  const index = readIndex();
  const rebuild = meta => {
    const {option_count, ...fields} = meta;
    const {feedback_ja, word_detail, ...body} = readBody(meta.id);
    if (details) rebuiltDetails[meta.id] = {...index.details[meta.id], ...word_detail};
    else assert.equal(word_detail, undefined, `${meta.id}: unexpected word_detail`);
    const q = {...fields, ...body};
    assert.equal(option_count, q.options.length, `${meta.id}: option_count`);
    if (feedback) assert.deepEqual(feedback_ja, feedback[meta.id], `${meta.id}: feedback_ja`);
    else assert.equal(feedback_ja, undefined, `${meta.id}: unexpected feedback_ja`);
    return q;
  };
  const {exams, additional, ...rest} = bank;
  const {schema, exams: ie, additional: ia, plan: ip, feedback_ja_unmatched, validated_hash, details: idt, summary, ...irest} = index;
  assert.equal(validated_hash, result.index.validated_hash, `${spec.dir}: validated_hash`);
  assert.equal(schema, 'study-bank-index-v1');
  assert.deepEqual(irest, rest, `${spec.dir}: bank fields`);
  assert.deepEqual(ie.map(({questions, ...e}) => ({...e, questions: questions.map(rebuild)})), exams, `${spec.dir}: exams`);
  assert.deepEqual(ia?.map(rebuild), additional, `${spec.dir}: additional`);
  assert.deepEqual(ip, plan ?? undefined, `${spec.dir}: plan`);
  if (details) {
    assert.deepEqual(rebuiltDetails, details, `${spec.dir}: word details`);
    assert.deepEqual(summary, load(...spec.summary), `${spec.dir}: summary`);
  }
  if (plan) for (const id of plan.mock_question_ids) assert.ok(result.bodies.has(id), `${spec.dir}: plan id ${id}`);
  const files = fs.existsSync(path.join(out, spec.dir, 'q')) ? fs.readdirSync(path.join(out, spec.dir, 'q')).length : 0;
  return {questions: result.bodies.size, files};
}

const hashes = validatedHashes();
const results = BANKS.map(spec => split(spec, hashes[spec.dir]));
// Pages load each index synchronously as a script, before the study library starts.
const indexScript = r => `(globalThis.STUDY_INDEX||(globalThis.STUDY_INDEX={}))[${JSON.stringify(r.spec.dir)}]=${JSON.stringify(r.index)};\n`;
const catalog = {schema: 'study-catalog-v1', note: 'Generated by tools/split-banks.mjs. Do not edit.', banks: results.map(r => r.entry)};

if (!check) {
  fs.rmSync(out, {recursive: true, force: true});
  for (const r of results) {
    const dir = path.join(out, r.spec.dir, 'q');
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(out, r.spec.dir, 'index.json'), json(r.index, false));
    fs.writeFileSync(path.join(out, r.spec.dir, 'index.js'), indexScript(r));
    for (const [id, body] of r.bodies) fs.writeFileSync(path.join(dir, id + '.json'), json(body));
  }
  fs.writeFileSync(path.join(out, 'catalog.json'), json(catalog));
}

let failed = false;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
try { assert.deepEqual(read(path.join(out, 'catalog.json')), catalog, 'catalog.json is stale'); }
catch (e) { failed = true; console.error('NG catalog:', e.message.split('\n')[0]); }
for (const r of results) {
  try {
    const dir = path.join(out, r.spec.dir);
    const v = verify(r, () => read(path.join(dir, 'index.json')), id => read(path.join(dir, 'q', id + '.json')));
    assert.equal(fs.readFileSync(path.join(dir, 'index.js'), 'utf8'), indexScript(r), `${r.spec.dir}: index.js is stale`);
    assert.equal(v.files, v.questions, `${r.spec.dir}: q/ holds ${v.files} files for ${v.questions} questions`);
    console.log(`OK  ${r.spec.dir.padEnd(17)} ${String(v.questions).padStart(4)} questions  ${r.entry.practice_questions} in practice`);
  } catch (e) { failed = true; console.error(`NG  ${r.spec.dir}:`, e.message.split('\n')[0]); }
}
if (failed) { console.error('banks/ does not match the source banks. Run: node tools/split-banks.mjs'); process.exit(1); }
