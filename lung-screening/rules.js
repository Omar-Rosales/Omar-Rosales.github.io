// The eligibility rules for lung cancer screening as their sources state them, and the functions that apply them to a person.
// Each rule has an age range in completed years, a least number of pack-years, and the most years since quitting (null where the rule has none).
export const RULES = [
  { key: 'uspstf_2021', name: 'USPSTF 2021', long: 'U.S. Preventive Services Task Force, 2021', from: 50, to: 80, packYears: 20, quit: 15, current: true },
  { key: 'cms_2022', name: 'Medicare 2022', long: 'Medicare coverage since February 10, 2022', from: 50, to: 77, packYears: 20, quit: 15, current: true },
  { key: 'acs_2023', name: 'ACS 2023', long: 'American Cancer Society, 2023', from: 50, to: 80, packYears: 20, quit: null, current: true },
  { key: 'uspstf_2013', name: 'USPSTF 2013', long: 'U.S. Preventive Services Task Force, 2013', from: 55, to: 80, packYears: 30, quit: 15, current: false },
  { key: 'cms_2015', name: 'Medicare 2015', long: 'Medicare coverage from February 5, 2015 to February 9, 2022', from: 55, to: 77, packYears: 30, quit: 15, current: false },
  { key: 'acs_2013', name: 'ACS 2013', long: 'American Cancer Society, 2013', from: 55, to: 74, packYears: 30, quit: 15, current: false },
];
export const REASONS = ['young', 'old', 'never', 'packyears', 'quit'];
export const CIGARETTES = 20;                                   // cigarettes in a pack

const known = v => v != null && !Number.isNaN(v);

/** Smoking status from a word or from the codes 1 to 4 of national surveys (1 every day, 2 some days, 3 former, 4 never), or null. */
export function statusOf(value) {
  const v = String(value ?? '').trim().toLowerCase();
  if (/^(never|non|no$|n$|4$|not at all)/.test(v)) return 'never';
  if (/^(former|ex\b|ex-|past|quit|previous|stopped|3$)/.test(v)) return 'former';
  if (/^(current|smoker|every|some|daily|now|yes$|y$|1$|2$)/.test(v)) return 'current';
  return null;
}

/**
 * Completes what is known of a person: status, pack-years and years since quitting.
 * given: { age, status, packYears, perDay, packsPerDay, years, started, quitAge, quitYears }, numbers or null, status as statusOf returns it.
 */
export function complete(given) {
  const p = { ...given };
  for (const k of ['age', 'packYears', 'perDay', 'packsPerDay', 'years', 'started', 'quitAge', 'quitYears']) if (!known(p[k])) p[k] = null;
  let status = p.status ?? null;
  if (!status) {
    if ((p.quitYears != null && p.quitYears > 0) || p.quitAge != null) status = 'former';
    else if (p.quitYears === 0) status = 'current';
    else if (p.packYears === 0) status = 'never';
  }
  let quitYears = null;
  if (status === 'current') quitYears = 0;
  else if (status === 'former') quitYears = p.quitYears ?? (p.age != null && p.quitAge != null ? Math.floor(p.age) - p.quitAge : null);
  let packYears = p.packYears;
  if (packYears == null && status === 'never') packYears = 0;
  if (packYears == null) {
    const packs = p.packsPerDay ?? (p.perDay != null ? p.perDay / CIGARETTES : null);
    const until = status === 'former' ? (p.quitAge ?? (p.age != null && p.quitYears != null ? Math.floor(p.age) - p.quitYears : null)) : status === 'current' ? (p.age != null ? Math.floor(p.age) : null) : null;
    const years = p.years ?? (p.started != null && until != null ? until - p.started : null);
    if (packs != null && years != null) packYears = packs * years;
  }
  if (quitYears != null && quitYears < 0) quitYears = null;
  if (packYears != null && packYears < 0) packYears = null;
  return { age: p.age, status, packYears, quitYears };
}

/**
 * One rule for one completed person: { answer: 'eligible' | 'not eligible' | 'unknown', why: [reasons], missing: [what] }.
 * A person is not eligible as soon as one condition fails, whatever is missing. within: whether exactly 15 years since quitting still counts.
 */
export function judge(person, rule, { within = true } = {}) {
  const why = [], missing = [], age = person.age == null ? null : Math.floor(person.age);
  if (age == null) missing.push('age'); else if (age < rule.from) why.push('young'); else if (age > rule.to) why.push('old');
  if (person.status === 'never') why.push('never');
  else {
    if (person.packYears == null) missing.push('packyears'); else if (person.packYears < rule.packYears) why.push('packyears');
    if (rule.quit != null) {
      if (person.status === 'former' || (person.status == null && person.quitYears != null)) {
        if (person.quitYears == null) missing.push('quit'); else if (within ? person.quitYears > rule.quit : person.quitYears >= rule.quit) why.push('quit');
      } else if (person.status == null) missing.push('status');
    }
  }
  return { answer: why.length ? 'not eligible' : missing.length ? 'unknown' : 'eligible', why, missing };
}

/** Every rule for every person. people: [{ id, weight, ...given }]. Returns { rows, totals }, with weights when any person has one. */
export function check(people, options = {}) {
  const weighted = options.weights !== false && people.some(p => known(p.weight));
  const rows = people.map(given => {
    const person = complete(given), row = { id: given.id, age: person.age, status: person.status, pack_years: person.packYears, years_since_quit: person.status === 'former' ? person.quitYears : null, weight: weighted ? (known(given.weight) ? given.weight : 0) : 1 };
    for (const rule of RULES) { const j = judge(person, rule, options); row[rule.key] = j.answer; row[`${rule.key}_why`] = j.answer === 'unknown' ? j.missing.map(m => `${m}?`) : j.why; }
    return row;
  });
  const totals = { people: rows.length, weighted, weight: rows.reduce((s, r) => s + r.weight, 0), rules: {} };
  for (const rule of RULES) {
    const t = { eligible: 0, not: 0, unknown: 0, w_eligible: 0, w_not: 0, w_unknown: 0, why: Object.fromEntries(REASONS.map(r => [r, 0])), w_why: Object.fromEntries(REASONS.map(r => [r, 0])) };
    for (const r of rows) {
      const k = r[rule.key] === 'eligible' ? 'eligible' : r[rule.key] === 'unknown' ? 'unknown' : 'not';
      t[k]++; t[`w_${k}`] += r.weight;
      if (k === 'not') for (const reason of r[`${rule.key}_why`]) { t.why[reason]++; t.w_why[reason] += r.weight; }
    }
    t.share = t.w_eligible + t.w_not > 0 ? t.w_eligible / (t.w_eligible + t.w_not) : null;
    totals.rules[rule.key] = t;
  }
  const added = (a, b) => rows.filter(r => r[a] === 'eligible' && r[b] === 'not eligible');
  totals.added = { uspstf: added('uspstf_2021', 'uspstf_2013').length, acs: added('acs_2023', 'uspstf_2021').length, w_uspstf: added('uspstf_2021', 'uspstf_2013').reduce((s, r) => s + r.weight, 0), w_acs: added('acs_2023', 'uspstf_2021').reduce((s, r) => s + r.weight, 0) };
  return { rows, totals };
}
