// The arithmetic behind the rate calculator. There is no page code here, so it can be tested on its own.
// It does the same as age_adjusted_rates.py, and tests/rates.test.mjs checks that the two agree.
// The formulas are the ones SEER*Stat documents:
// https://seer.cancer.gov/help/seerstat/equations-and-algorithms/rate-algorithms

import { t } from './words.js';

export const OPEN = 999; // the last age of an open-ended group such as 85+

// Standard populations, as published at https://seer.cancer.gov/stdpopulations/
// starts holds the first age of every group and people holds its size. The last group is open-ended.
// Single years let any age groups be put together.
const YEARS = Array.from({ length: 91 }, (_, age) => age);
export const STANDARDS = {
  us2000: {
    starts: YEARS,
    people: [
      3794901, 3758562, 3773025, 3791001, 3869031, 3896081, 3917855, 3978143, 3903983, 4223778,
      4230322, 4027959, 3941299, 3923270, 3933929, 3952423, 3853629, 4012263, 3936904, 4064299,
      4037599, 3764802, 3555718, 3489233, 3409873, 3421099, 3328203, 3434987, 3450602, 4087176,
      3999004, 3810183, 3774385, 3840938, 4086860, 4288078, 4349620, 4469476, 4290207, 4782575,
      4666685, 4493582, 4487560, 4424004, 4407398, 4268017, 4033859, 3958468, 3681489, 3863960,
      3720935, 3504329, 3475657, 3754218, 2769220, 2749739, 2786795, 2947472, 2404462, 2418766,
      2259141, 2179759, 2132873, 2030730, 2051769, 2033933, 1862107, 1849893, 1788769, 1875238,
      1843087, 1784744, 1802080, 1674285, 1621378, 1610943, 1530137, 1450062, 1456186, 1367231,
      1172978, 1065672, 963587, 890893, 807104, 693158, 607940, 536762, 452814, 387893,
      1580606,
    ],
  },
  who: {
    starts: YEARS,
    people: [
      17917, 17802, 17701, 17613, 17536, 17470, 17414, 17366, 17327, 17293,
      17263, 17233, 17199, 17160, 17115, 17069, 17018, 16952, 16866, 16765,
      16656, 16546, 16434, 16323, 16212, 16094, 15971, 15851, 15735, 15621,
      15504, 15376, 15233, 15070, 14890, 14702, 14510, 14307, 14091, 13865,
      13629, 13391, 13163, 12949, 12745, 12538, 12320, 12091, 11845, 11585,
      11320, 11048, 10757, 10443, 10113, 9774, 9435, 9095, 8757, 8423,
      8087, 7750, 7425, 7113, 6812, 6517, 6221, 5923, 5618, 5311,
      5005, 4706, 4412, 4125, 3844, 3569, 3300, 3035, 2773, 2518,
      2271, 2033, 1807, 1594, 1392, 1203, 1025, 863, 718, 589,
      1950,
    ],
  },
  segi: {
    starts: [0, 1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85],
    people: [24000, 96000, 100000, 90000, 90000, 80000, 80000, 60000, 60000, 60000, 60000, 50000, 40000, 40000, 30000, 20000, 10000, 5000, 5000],
  },
};

// ---- age groups ----

export const ageName = ([first, last]) => last === OPEN ? first + '+' : first === last ? (first ? String(first) : t.under1) : first + '–' + last;

// Excel turns 1-4, 5-9 and 10-14 into dates. Read them back as ages.
// Where people write the day first, as in Mexico, the same three become 1 April, 5 September and October 2014.
const EXCEL_DATES = { 'jan 4': [1, 4], 'ene 4': [1, 4], 'apr 1': [1, 4], 'abr 1': [1, 4], 'may 9': [5, 9], 'sep 5': [5, 9], 'oct 14': [10, 14] };
export const excelDate = label => {
  const m = /^(?:(\d{1,2})-([a-z]{3})|([a-z]{3})-(\d{1,2}))$/.exec(String(label).trim().toLowerCase());
  return (m && EXCEL_DATES[(m[2] || m[3]) + ' ' + +(m[1] || m[4])]) || null;
};

// Letters without their accents, so that "Población" and "Poblacion" are the same word
export const noAccents = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Reads a label such as "45-49 years", "<1", "85+", "45 a 49 años" or "85 y más" as [first age, last age].
// Gives null if it is not an age group.
export function parseAge(label) {
  const date = excelDate(label);
  if (date) return date;
  const words = noAccents(label).trim().toLowerCase()
    .replace(/\bun (?=ano)/g, '1 ').replace(/\b(a partir de|desde)\b/g, '≥')
    .replace(/\b(years?|yrs?|yo|old|of|ages?|aged|and|or|anos?|edad|de|y|o|en adelante)\b/g, w => w === 'en adelante' ? '+' : '')
    .replace(/[\u2010-\u2015\u2212]|\b(to|through|a)\b/g, '-');
  if (/\d\s+\d/.test(words)) return null; // "1 and 4" is not 14
  const text = words.replace(/\s+/g, '');
  let m;
  if ((m = /^(\d{1,3})-(\d{1,3})$/.exec(text))) return +m[1] <= +m[2] ? [+m[1], +m[2]] : null;
  if ((m = /^(\d{1,3})(\+|plus|over|older|up|above|more|mas|mayor(?:es)?)$/.exec(text))) return [+m[1], OPEN];
  if ((m = /^(>=|≥|>|over|mas|mayor(?:es)?)(\d{1,3})$/.exec(text))) return [+m[2] + (m[1] === '>=' || m[1] === '≥' ? 0 : 1), OPEN];
  if ((m = /^(<=|≤|upto|hasta|<|under|lessthan|below|menos|menor(?:es)?)(\d{1,3})$/.exec(text))) {
    const last = +m[2] - (['<=', '≤', 'upto', 'hasta'].includes(m[1]) ? 0 : 1);
    return last >= 0 ? [0, last] : null;
  }
  return /^\d{1,3}$/.test(text) ? [+text, +text] : null;
}

// Says what is wrong if the age groups, in order, overlap or leave a gap
export function ageProblem(ages) {
  for (let i = 1; i < ages.length; i++) {
    const [a, b] = [ages[i - 1], ages[i]];
    if (b[0] <= a[1]) return t.overlap(ageName(a), ageName(b));
    if (b[0] > a[1] + 1) return t.gap(ageName(a), ageName(b));
  }
  return '';
}

// Counts the people that a standard population has in each age group, or null where it cannot be split that way
export function standardPopulation(ages, standard) {
  const { starts, people } = STANDARDS[standard], edges = new Set([...starts, OPEN + 1]);
  return ages.map(([first, last]) => edges.has(first) && edges.has(last + 1)
    ? people.reduce((sum, n, i) => starts[i] >= first && starts[i] <= last ? sum + n : sum, 0) : null);
}

// ---- rates ----

// Adjusts one population's rate for age. Takes three lists with one number for each age group.
// The "tiwari" interval is the 2006 modification by Tiwari, Clegg and Zou. "fay-feuer" is the original from 1997.
export function ageAdjust(cases, population, standard, { per = 100000, level = .95, method = 'tiwari' } = {}) {
  const sum = list => list.reduce((a, b) => a + b, 0), all = sum(standard);
  // What one case in each age group adds to the rate
  const weight = population.map((n, i) => n > 0 ? standard[i] / all / n : 0);
  const rate = sum(weight.map((w, i) => w * cases[i])), variance = sum(weight.map((w, i) => w * w * cases[i]));
  // The upper limit allows for one more case. The two methods differ in how much that case weighs.
  const w = weight.filter((_, i) => population[i] > 0);
  const [extra, extraVariance] = method === 'tiwari' ? [sum(w) / w.length, sum(w.map(x => x * x)) / w.length] : [Math.max(...w), Math.max(...w) ** 2];
  const tail = (1 - level) / 2;
  return {
    cases: sum(cases),
    population: sum(population),
    crude: sum(cases) / sum(population) * per,
    adjusted: rate * per,
    low: rate > 0 ? gammaQuantile(tail, rate, variance) * per : 0,
    high: gammaQuantile(1 - tail, rate + extra, variance + extraVariance) * per,
    se: Math.sqrt(variance) * per,
  };
}

// The value below which a share p of a gamma distribution lies, given the distribution's mean and variance
export function gammaQuantile(p, mean, variance) {
  const a = mean * mean / variance, scale = variance / mean, lnG = lnGamma(a);
  // A good first guess (Wilson and Hilferty), or the curve near zero when the shape is small
  const q = Math.sqrt(-2 * Math.log(Math.min(p, 1 - p)));
  const z = (q - (2.515517 + q * (.802853 + q * .010328)) / (1 + q * (1.432788 + q * (.189269 + q * .001308)))) * (p < .5 ? -1 : 1);
  let x = a * (1 - 1 / (9 * a) + z / (3 * Math.sqrt(a))) ** 3;
  if (!(x > 0) || a < .5) x = Math.min(Math.exp((Math.log(p) + lnG + Math.log(a)) / a), a + 10);
  // Newton steps toward the answer, kept between two values known to lie on either side of it
  let lo = 0, hi = Infinity;
  for (let i = 0; i < 200; i++) {
    const miss = gammaBelow(a, x, lnG) - p;
    if (miss > 0) hi = x; else lo = x;
    const slope = Math.exp((a - 1) * Math.log(x) - x - lnG);
    let next = x - miss / slope;
    if (!(next > lo && next < hi)) next = hi === Infinity ? x * 2 + 1e-300 : (lo + hi) / 2;
    if (Math.abs(next - x) <= 1e-14 * next) return next * scale;
    x = next;
  }
  return x * scale;
}

// The share of a gamma distribution with shape a and scale 1 that lies below x
function gammaBelow(a, x, lnG) {
  const front = Math.exp(a * Math.log(x) - x - lnG);
  if (x < a + 1) { // series
    let term = 1 / a, total = term;
    for (let n = 1; n < 1e6 && term > total * 1e-17; n++) total += term *= x / (a + n);
    return total * front;
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d; // continued fraction for the share above x
  for (let n = 1; n < 1e6; n++) {
    const k = n * (a - n);
    b += 2; d = 1 / (k * d + b || 1e-300); c = b + k / c || 1e-300;
    const step = c * d; h *= step;
    if (Math.abs(step - 1) < 1e-16) break;
  }
  return 1 - h * front;
}

// Logarithm of the gamma function (Lanczos approximation)
function lnGamma(x) {
  if (x < .5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  const s = g.reduce((sum, c, i) => sum + c / (x + i), .99999999999980993), top = x + 6.5;
  return .5 * Math.log(2 * Math.PI) + (x - .5) * Math.log(top) - top + Math.log(s);
}
