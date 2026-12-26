// The lung screening checker: the rules against the wording of their sources, and the page's code against the Python module.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fill } from '../../tools/make_comorbidity_example.mjs';
import { parts } from '../../tools/make_lung_example.mjs';
import { RULES, check, complete, judge, statusOf } from '../rules.js';
import { readPeople, roleOf } from '../table.js';
import { DICTIONARY, EXAMPLE } from '../words.js';

const rule = key => RULES.find(r => r.key === key);
const answer = (key, person, options) => judge(complete(person), rule(key), options).answer;
const smoker = (age, packYears) => ({ age, status: 'current', packYears });
const former = (age, packYears, quitYears) => ({ age, status: 'former', packYears, quitYears });

test('USPSTF 2021: ages 50 to 80, 20 pack-years, smoking now or quit within the past 15 years', () => {
  assert.equal(answer('uspstf_2021', smoker(50, 20)), 'eligible');
  assert.equal(answer('uspstf_2021', smoker(49, 60)), 'not eligible');
  assert.equal(answer('uspstf_2021', smoker(80, 20)), 'eligible');
  assert.equal(answer('uspstf_2021', smoker(81, 20)), 'not eligible');
  assert.equal(answer('uspstf_2021', smoker(60, 19.9)), 'not eligible');
  assert.equal(answer('uspstf_2021', former(60, 30, 15)), 'eligible');
  assert.equal(answer('uspstf_2021', former(60, 30, 15.5)), 'not eligible');
  assert.equal(answer('uspstf_2021', former(60, 30, 15), { within: false }), 'not eligible');
  assert.equal(answer('uspstf_2021', former(60, 30, 14.9), { within: false }), 'eligible');
});

test('USPSTF 2013: ages 55 to 80 and 30 pack-years', () => {
  assert.equal(answer('uspstf_2013', smoker(55, 30)), 'eligible');
  assert.equal(answer('uspstf_2013', smoker(54, 30)), 'not eligible');
  assert.equal(answer('uspstf_2013', smoker(60, 29.9)), 'not eligible');
  assert.equal(answer('uspstf_2013', former(80, 30, 16)), 'not eligible');
});

test('Medicare: the upper age is 77 in both versions, and the 2022 version starts at 50 with 20 pack-years', () => {
  assert.equal(answer('cms_2022', smoker(77, 20)), 'eligible');
  assert.equal(answer('cms_2022', smoker(78, 20)), 'not eligible');
  assert.equal(answer('cms_2022', smoker(50, 20)), 'eligible');
  assert.equal(answer('cms_2015', smoker(55, 30)), 'eligible');
  assert.equal(answer('cms_2015', smoker(54, 30)), 'not eligible');
  assert.equal(answer('cms_2015', smoker(77, 29)), 'not eligible');
  assert.equal(answer('cms_2015', smoker(78, 30)), 'not eligible');
});

test('American Cancer Society: no limit on years since quitting in 2023, and ages 55 to 74 in 2013', () => {
  assert.equal(answer('acs_2023', former(70, 20, 40)), 'eligible');
  assert.equal(answer('acs_2023', { age: 70, packYears: 25 }), 'eligible', 'status is not needed when the rule has no limit on quitting');
  assert.equal(answer('acs_2023', former(81, 20, 2)), 'not eligible');
  assert.equal(answer('acs_2013', smoker(74, 30)), 'eligible');
  assert.equal(answer('acs_2013', smoker(75, 30)), 'not eligible');
  assert.equal(answer('acs_2013', former(60, 30, 16)), 'not eligible');
});

test('ages count in completed years, and a person who never smoked is never eligible', () => {
  assert.equal(answer('uspstf_2021', smoker(80.9, 20)), 'eligible');
  assert.equal(answer('uspstf_2021', smoker(49.9, 20)), 'not eligible');
  for (const r of RULES) assert.deepEqual(judge(complete({ age: 60, status: 'never' }), r), { answer: 'not eligible', why: ['never'], missing: [] });
});

test('pack-years are packs a day times years, with 20 cigarettes to a pack, and years can come from ages', () => {
  assert.equal(complete({ age: 60, status: 'current', perDay: 30, years: 20 }).packYears, 30);
  assert.equal(complete({ age: 60, status: 'current', packsPerDay: 1.5, years: 20 }).packYears, 30);
  assert.equal(complete({ age: 60, status: 'current', perDay: 20, started: 18 }).packYears, 42);
  assert.deepEqual(complete({ age: 60, status: 'former', perDay: 20, started: 20, quitAge: 50 }), { age: 60, status: 'former', packYears: 30, quitYears: 10 });
  assert.equal(complete({ age: 60, perDay: 20, started: 20, quitYears: 10 }).packYears, 30, 'the age at quitting follows from the years since quitting');
  assert.equal(complete({ age: 60, status: 'current', perDay: 20, years: 20, packYears: 35 }).packYears, 35, 'a recorded number of pack-years is used as it is');
});

test('a missing value gives unknown only when it could change the answer', () => {
  assert.deepEqual(judge(complete({ age: 45, status: 'current' }), rule('uspstf_2021')), { answer: 'not eligible', why: ['young'], missing: ['packyears'] });
  assert.equal(answer('uspstf_2021', { age: 60, status: 'current' }), 'unknown');
  assert.equal(answer('uspstf_2021', { status: 'current', packYears: 40 }), 'unknown');
  assert.equal(answer('uspstf_2021', { age: 60, status: 'former', packYears: 40 }), 'unknown');
  assert.equal(answer('uspstf_2021', { age: 60, packYears: 40 }), 'unknown', 'without a status the limit on quitting cannot be checked');
  assert.equal(answer('uspstf_2021', { age: 60, packYears: 10 }), 'not eligible');
});

test('smoking status is read from words and from the survey codes 1 to 4', () => {
  for (const [value, status] of [['Current', 'current'], ['current smoker', 'current'], ['Every day', 'current'], ['Some days', 'current'], ['1', 'current'], ['2', 'current'], ['Former', 'former'], ['ex-smoker', 'former'], ['Quit', 'former'], ['3', 'former'], ['Never', 'never'], ['never smoked', 'never'], ['4', 'never'], ['No', 'never'], ['', null], ['9', null], ['7', null], ['unknown', null]]) assert.equal(statusOf(value), status, value);
});

test('the page gives the same answers as the Python module for 3,000 made-up people with gaps', () => {
  const cases = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)));
  assert.deepEqual(cases.rules, RULES.map(r => r.key));
  assert.equal(cases.people.length, 3000);
  const names = { pack_years: 'packYears', per_day: 'perDay', packs_per_day: 'packsPerDay', quit_age: 'quitAge', quit_years: 'quitYears' };
  const eligible = Object.fromEntries(cases.rules.map(k => [k, 0]));
  for (const [values, within, status, packYears, quitYears, answers] of cases.people) {
    const given = Object.fromEntries(cases.fields.map((f, i) => [names[f] ?? f, values[i]])), person = complete(given);
    assert.equal(person.status, status); assert.equal(person.quitYears, quitYears);
    if (packYears == null) assert.equal(person.packYears, null); else assert.ok(Math.abs(person.packYears - packYears) < 1e-9);
    RULES.forEach((r, i) => {
      const j = judge(person, r, { within }), text = [j.answer, ...(j.answer === 'unknown' ? j.missing.map(m => `${m}?`) : j.why)].join(' ');
      assert.equal(text, answers[i], JSON.stringify(given));
      if (j.answer === 'eligible') eligible[r.key]++;
    });
  }
  assert.deepEqual(eligible, cases.eligible);
});

test('the example shows every kind of answer, and the totals add up', () => {
  const table = readPeople(EXAMPLE), { rows, totals } = check(table.people);
  assert.equal(rows.length, 8);
  assert.deepEqual(RULES.map(r => totals.rules[r.key].eligible), [4, 3, 5, 2, 2, 2]);
  assert.deepEqual(totals.added, { uspstf: 2, acs: 1, w_uspstf: 2, w_acs: 1 });
  assert.deepEqual(rows.find(r => r.id === 'D').cms_2022_why, ['old']);
  assert.deepEqual(rows.find(r => r.id === 'C').uspstf_2021_why, ['quit']);
  assert.equal(rows.find(r => r.id === 'G').pack_years, 18.75);
  for (const r of RULES) { const t = totals.rules[r.key]; assert.equal(t.eligible + t.not + t.unknown, 8); }
});

test('weights change the percentages and not the counts, and a body weight is not taken for a survey weight', () => {
  const table = readPeople('id,age,status,pack_years,years_since_quit,weight\n1,60,current,40,,3\n2,60,never,,,1\n');
  const { totals } = check(table.people);
  assert.equal(totals.weighted, true); assert.equal(totals.rules.uspstf_2021.eligible, 1); assert.equal(totals.rules.uspstf_2021.share, 0.75);
  assert.equal(check(table.people, { weights: false }).totals.rules.uspstf_2021.share, 0.5);
  assert.equal(roleOf('WEIGHT2'), null); assert.equal(roleOf('body_weight_kg'), null); assert.equal(roleOf('_LLCPWT'), 'weight');
});

test('a table without an age or without a smoking history is refused with a reason', () => {
  assert.equal(readPeople('id,status,pack_years\n1,current,30\n').error, 'age');
  assert.equal(readPeople('id,age,status\n1,60,current\n').error, 'smoking');
  assert.equal(readPeople('id,age').error, 'empty');
  assert.equal(readPeople('id,age,cigs_per_day,age_started,age_quit\n1,60,20,18,\n').error, undefined);
});

test('the download names every column that it holds', () => {
  const { rows } = check(readPeople(EXAMPLE).people);
  const columns = ['id', 'age', 'smoking', 'pack_years', 'years_since_quit', ...RULES.flatMap(r => [r.key, `${r.key}_why`])];
  assert.deepEqual(DICTIONARY.map(d => d.column), columns);
  for (const d of DICTIONARY) { assert.ok(d.meaning.length > 30 && d.meaning.endsWith('.'), d.column); assert.ok(d.unit, d.column); assert.equal(typeof d.values, 'string'); assert.equal(typeof d.example, 'string'); }
  for (const r of RULES) assert.ok(r.key in rows[0] && `${r.key}_why` in rows[0]);
});

test('the example is already drawn in the page as the script draws it', () => {
  const text = readFileSync(new URL('../index.qmd', import.meta.url), 'utf8');
  assert.equal(fill(text, parts()), text, 'run node tools/make_lung_example.mjs');
});
