// The sentences, labels and example of the lung screening checker.
import { RULES } from './rules.js';

const count = n => n.toLocaleString('en-US'), s = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
export const percent = share => (share == null ? '' : `${Math.round(share * 100)}%`);
export const WHY = { young: age => `Younger than ${age}`, old: age => `Older than ${age}`, never: () => 'Never smoked', packyears: n => `Fewer than ${n} pack-years`, quit: n => `Quit more than ${n} years ago` };
export const reasonLabel = (reason, rule, within = true) => (reason === 'young' ? WHY.young(rule.from) : reason === 'old' ? WHY.old(rule.to) : reason === 'packyears' ? WHY.packyears(rule.packYears) : reason === 'quit' ? (within ? WHY.quit(rule.quit) : `Quit ${rule.quit} or more years ago`) : WHY.never());
export const MISSING = { 'age?': 'age not known', 'packyears?': 'pack-years not known', 'quit?': 'years since quitting not known', 'status?': 'smoking status not known' };
export const STATUS = { current: 'Smokes', former: 'Quit', never: 'Never smoked' };
export const SHORT = { eligible: 'Yes', 'not eligible': 'No', unknown: '?' };
export const ruleText = rule => `ages ${rule.from} to ${rule.to}, at least ${rule.packYears} pack-years${rule.quit == null ? ', with no limit on the years since quitting' : `, smoking now or quit within ${rule.quit} years`}`;

export const EXAMPLE = `person\tage\tsmoking_status\tcigarettes_per_day\tyears_smoked\tyears_since_quit
A\t62\tcurrent\t20\t40\t
B\t52\tformer\t20\t22\t5
C\t67\tformer\t30\t30\t20
D\t79\tcurrent\t10\t50\t
E\t58\tnever\t\t\t
F\t48\tcurrent\t40\t30\t
G\t70\tformer\t15\t25\t10
H\t56\tcurrent\t30\t25\t`;

export function setLine({ within, weighted, weightName }) {
  return `A pack-year is 20 cigarettes a day for one year. Ages count in completed years. A person who quit exactly 15 years ago ${within ? 'is still within the limit' : 'is past the limit'}.${weighted ? ` Percentages are weighted by ${weightName}.` : ''}`;
}

/** The headline under Results. */
export function summary(totals) {
  const r = totals.rules, u = r.uspstf_2021, people = s(totals.people, 'person', 'people');
  if (!totals.people) return 'The table has no people.';
  const lines = [`Of ${people}, ${count(u.eligible)} ${u.eligible === 1 ? 'is' : 'are'} eligible under the 2021 criteria of the USPSTF${u.share == null ? '' : `, which is ${percent(u.share)}${totals.weighted ? ' after weighting' : ''}`}.`];
  lines.push(`Medicare’s criteria of 2022 cover ${count(r.cms_2022.eligible)}, and those of the American Cancer Society of 2023 cover ${count(r.acs_2023.eligible)}.`);
  if (u.unknown) lines.push(`For ${s(u.unknown, 'person', 'people')} the answer is not known, because a value is missing.`);
  return lines.join(' ');
}

export function changes(totals) {
  const a = totals.added;
  return `The 2021 criteria of the USPSTF add ${s(a.uspstf, 'person', 'people')} to its criteria of 2013. The criteria of the American Cancer Society of 2023 add ${s(a.acs, 'person', 'people')} to those of the USPSTF of 2021, because they have no limit on the years since quitting.`;
}

export function methods({ within, weighted, has }) {
  const from = has.packYears ? 'Pack-years of cigarette smoking were taken as recorded.' : `Pack-years of cigarette smoking were calculated as packs smoked per day multiplied by years smoked, with 20 cigarettes to a pack${has.started && !has.years ? ', and years smoked as the time from the age at starting to the age at quitting or the present age' : ''}.`;
  return `Eligibility for lung cancer screening with low-dose computed tomography was determined from age, pack-years and years since quitting. ${from} We applied the criteria of the U.S. Preventive Services Task Force of 2021 (ages 50 to 80, at least 20 pack-years, currently smoking or quit within the past 15 years) and of 2013 (ages 55 to 80, at least 30 pack-years, the same limit on quitting), the Medicare coverage criteria of 2022 (ages 50 to 77, otherwise as the Task Force in 2021) and of 2015 (ages 55 to 77, otherwise as the Task Force in 2013), and the criteria of the American Cancer Society of 2023 (ages 50 to 80, at least 20 pack-years, with no limit on years since quitting) and of 2013 (ages 55 to 74, at least 30 pack-years, quit within 15 years). Ages were counted in completed years, and a person who had quit exactly 15 years earlier was counted as ${within ? 'within' : 'past'} the limit. ${weighted ? 'Percentages were weighted with the survey weights, and people whose eligibility could not be determined were left out of the denominator. ' : 'People whose eligibility could not be determined were left out of the denominator. '}The criteria on symptoms, health status and shared decision-making were not assessed. Calculations used the lung screening eligibility checker of Rosales (https://omar-rosales.github.io/lung-screening/).`;
}

export const DICTIONARY = [
  { column: 'id', meaning: 'The person, as in your table, or the number of the row when the table names nobody.', unit: 'text', values: '', example: 'A' },
  { column: 'age', meaning: 'Age as given. The criteria use completed years, so 80.9 counts as 80.', unit: 'years', values: '', example: '62' },
  { column: 'smoking', meaning: 'Smoking status as read from your table or worked out from the years since quitting.', unit: 'text', values: 'current, former or never, or empty when not known', example: 'former' },
  { column: 'pack_years', meaning: 'Pack-years as given, or packs a day times years smoked, with 20 cigarettes to a pack. A person who never smoked has 0.', unit: 'pack-years', values: '0 or more', example: '22' },
  { column: 'years_since_quit', meaning: 'For people who quit, the years since quitting as given, or the age minus the age at quitting.', unit: 'years', values: '0 or more, empty for others', example: '5' },
  ...RULES.flatMap(rule => [
    { column: rule.key, meaning: `The answer under the criteria of ${rule.long}: ${ruleText(rule)}.`, unit: 'text', values: 'eligible, not eligible or unknown', example: 'eligible' },
    { column: `${rule.key}_why`, meaning: `The reasons for the answer under the criteria of ${rule.name}. For not eligible, the conditions that fail. For unknown, what is missing, each with a question mark.`, unit: 'text', values: 'young, old, never, packyears, quit, or age?, packyears?, quit?, status?, separated by spaces', example: 'young packyears' },
  ]),
];
