// Fixture-only tests. No live backend or stored personal data is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const normalize = (s) => (s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const input = fs.readFileSync(path.resolve(__dirname, '../lib/memops.ts'), 'utf8');
const js = ts.transpileModule(input, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
let responses, calls;
const box = {exports: {}, performance, console: {log() {}}, require(id) {
  if (id === './helpers') return {normT: normalize};
  if (id === './api') return {post: async (endpoint, req) => {
    if (!responses.length) assert.fail('unexpected request');
    calls.push(JSON.parse(req.messages[0].content));
    return responses.shift();
  }};
  assert.fail('unexpected dependency: ' + id);
}};
vm.runInNewContext(js, box);
const {remember, selectCandidate} = box.exports;
const row = (fact) => ({fact, kind: 'family', src: 'talk', who: 'Told Toto'});
const old = {...row('Meena har Sunday aati hai.'), matchFact: 'Meena visits every Sunday'};
const phone = row('Meena calls every Sunday evening');
const newText = 'Ab Meena har Saturday aati hai.';
const newFact = 'Meena comes every Saturday';
const ops = (fact, quote) => ({ops: [{fact, quote, kind: 'family'}]});
const get = async (replies, line, mem) => {responses = replies.slice(); calls = []; return remember(line, () => mem);};
(async () => {
  assert.equal(selectCandidate(newFact, [old, phone]).row, old);
  assert.equal(selectCandidate(newFact, [old, {...old}]).ambiguous, true);
  assert.equal(selectCandidate(newFact, [phone]).row, undefined);
  const replacement = await get([{ops: []}, ops(newFact, newText), {replace: false}], newText, [old, phone]);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].candidate, old.fact);
  assert.equal(replacement.before, old);
  assert.equal(replacement.after.fact, newText);
  assert.equal(replacement.after.matchFact, newFact);
  assert.equal(replacement.after.updated, true);
  const add = 'Meena Saturday ko bhi aati hai.';
  assert.equal((await get([ops(newFact, add), {replace: true}], add, [old])).before, undefined);
  assert.equal(await get([ops(newFact, 'unspoken quote'), {ops: []}], newText, [old]), null);
  assert.equal(calls.length, 2);
  assert.equal(await get([{ops: [{op: 'NOOP'}]}], newText, [old]), null);
  assert.equal(calls.length, 1);
  console.log('Memory fixtures passed: exact quote, empty retry, same-slot replacement, additive, ambiguity, unrelated phone call and NOOP.');
})().catch((err) => { console.error(err); process.exitCode = 1; });
