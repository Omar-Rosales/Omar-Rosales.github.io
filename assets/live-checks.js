// Checks that a visitor can run on the page about how the work is checked. Each one runs the code of a tool, the same file
// that the tool's own page loads, and compares the answers with numbers that somebody else published.
// The table on the page comes from this list (tools/make_live_checks.mjs), and tools/tests/proof.test.mjs runs every check.
//
// Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
import { OPEN, ageAdjust, standardPopulation } from '../rate-calculator/rates.js';
import { trend } from '../trend-charts/trends.js';

// ---- age-adjusted rates ----

// https://seer.cancer.gov/seerstat/tutorials/aarates/step3.html
const fiveYears = [[0, 0], [1, 4], ...Array.from({ length: 16 }, (_, i) => [5 + 5 * i, 9 + 5 * i])];
const seerCases = [0, 0, 0, 0, 4, 87, 542, 1359, 2454, 4305, 5751, 7249, 8900, 9716, 9524, 7655, 5036, 3233, 1707, 903];
const seerPeople = [600100, 2448220, 3154386, 3333214, 3293630, 3409133, 3788166, 3638814, 3339743, 3133986, 3029696, 3069753, 3133644, 2845989, 2275834, 1694314, 1110105, 730514, 420278, 295130];
const lastTwoTogether = list => [...list.slice(0, 18), list[18] + list[19]];

// Table I of Fay and Feuer (1997): five groups of mothers, each with cases and births in six age groups
const fayCases = [[107, 141, 60, 40, 39, 25], [25, 150, 110, 84, 82, 39], [3, 71, 114, 103, 108, 75], [1, 26, 64, 89, 137, 96], [0, 8, 63, 112, 262, 295]];
const fayBirths = [[230061, 329449, 114920, 39487, 14208, 3052], [72202, 326701, 208667, 83228, 28466, 5375], [15050, 175702, 207081, 117300, 45026, 8660], [2293, 68800, 132424, 98301, 46075, 9834], [327, 30666, 123419, 149919, 104088, 34392]];
const allBirths = fayBirths[0].map((_, age) => fayBirths.reduce((sum, group) => sum + group[age], 0));
const interval = r => `${r.adjusted.toFixed(1)} (${r.low.toFixed(1)} to ${r.high.toFixed(1)})`;

// ---- joinpoint trends ----

// The sample data that the National Cancer Institute gives with its Joinpoint program: rates and standard errors, 2000 to 2021
const both = {
  rates: [55.708221383, 54.863207211, 54.064088324, 52.477936926, 51.114288934, 49.542486591, 48.12118882, 47.377863854, 46.087878586, 44.101903064, 42.350897621, 41.265207307, 40.039065211, 39.326712603, 39.438695805, 38.941575802, 38.490650294, 37.623085505, 37.585633063, 37.439524012, 33.314161091, 36.67407045],
  errors: [0.211333946, 0.208184972, 0.20501979, 0.200352757, 0.196270909, 0.191691711, 0.187561017, 0.184365254, 0.180171204, 0.174550997, 0.169435131, 0.165903659, 0.161692409, 0.158572231, 0.157151774, 0.154985555, 0.152830468, 0.149718001, 0.148381632, 0.146964025, 0.138118868, 0.144445378],
};
const blackWomen = {
  rates: [53.73249292, 55.36324035, 55.4863144, 55.23034384, 53.35192591, 51.93050783, 52.69004383, 50.92509996, 48.04297869, 46.40675795, 46.06008785, 43.71966568, 42.18404108, 41.11388539, 40.87747735, 38.4763677, 39.42032166, 36.81483278, 37.69916994, 36.54018265, 31.14982508, 36.1639879],
  errors: [0.899720875, 0.903158907, 0.893812614, 0.883179297, 0.85703546, 0.837362442, 0.834442917, 0.809391248, 0.776534676, 0.749795677, 0.737124493, 0.706662031, 0.68601447, 0.664848867, 0.65375016, 0.624619185, 0.623854619, 0.595173377, 0.595027334, 0.579228995, 0.530203405, 0.56871597],
};
const years = Array.from({ length: 22 }, (_, i) => 2000 + i);
const signed = text => text.replace('-', '−').replace(/^(?=\d)/, '+');
const perYear = segments => segments.map(([from, to, change]) => `${from} to ${to}, ${signed(change)}% a year`).join('. ');
const fitted = async series => perYear((await trend({ years, ...series })).segments.map(part => [part.from, part.to, part.apc.toFixed(2)]));

// Every row has the published answer as text and a way to work out the same text. numbers says how many numbers the text holds.
export const CHECKS = [
  {
    id: 'seer', title: 'SEER’s worked example', tool: 'Age-adjusted rate calculator', page: 'rate-calculator/index.html',
    source: 'https://seer.cancer.gov/seerstat/tutorials/aarates/step3.html',
    rows: [
      { label: 'Rate with 20 age groups', published: '130.998', numbers: 1, answer: () => ageAdjust(seerCases, seerPeople, standardPopulation([...fiveYears, [85, 89], [90, OPEN]], 'us2000')).adjusted.toFixed(3) },
      { label: 'Rate with 19 age groups', published: '130.934', numbers: 1, answer: () => ageAdjust(lastTwoTogether(seerCases), lastTwoTogether(seerPeople), standardPopulation([...fiveYears, [85, OPEN]], 'us2000')).adjusted.toFixed(3) },
    ],
  },
  {
    id: 'fay', title: 'The table of Fay and Feuer (1997)', tool: 'Age-adjusted rate calculator', page: 'rate-calculator/index.html',
    source: 'https://wonder.cdc.gov/controller/pdf/FayFeuerConfidenceIntervals.pdf',
    rows: ['92.3 (80.4 to 105.8)', '91.2 (82.4 to 100.9)', '85.1 (77.2 to 94.2)', '92.7 (80.0 to 114.7)', '75.5 (67.7 to 188.3)'].map((published, group) => (
      { label: `Rate and 95% interval, group ${group + 1}`, published, numbers: 3, answer: () => interval(ageAdjust(fayCases[group], fayBirths[group], allBirths, { method: 'fay-feuer' })) })),
  },
  {
    id: 'nci', title: 'NCI’s sample analyses for Joinpoint', tool: 'Joinpoint trend chart maker', page: 'trend-charts/index.html',
    source: 'https://surveillance.cancer.gov/joinpoint/analyses.html',
    rows: [
      { label: 'Male and female', published: perYear([[2000, 2012, '-2.79'], [2012, 2021, '-1.44']]), numbers: 6, answer: () => fitted(both) },
      { label: 'Black, Female', published: perYear([[2000, 2003, '0.65'], [2003, 2021, '-2.74']]), numbers: 6, answer: () => fitted(blackWomen) },
    ],
  },
];

// Runs every check. Gives each row's answer and whether it is the published one, and the time that all of them took.
export async function runAll(checks = CHECKS) {
  const started = performance.now(), rows = [];
  for (const check of checks) for (const [at, row] of check.rows.entries()) {
    let answer;
    try { answer = await row.answer(); } catch { answer = null; }
    rows.push({ key: `${check.id}-${at}`, published: row.published, numbers: row.numbers, answer, same: answer === row.published });
  }
  return { rows, seconds: (performance.now() - started) / 1000 };
}

// What the page says after a run
export function verdict({ rows, seconds }) {
  const numbers = rows.reduce((sum, row) => sum + row.numbers, 0), same = rows.filter(row => row.same);
  const time = seconds < .1 ? 'less than a tenth of a second' : `${seconds.toFixed(1)} seconds`;
  return same.length === rows.length
    ? `All ${numbers} numbers match the published ones. Your browser worked them out just now, in ${time}.`
    : `${same.length} of ${rows.length} answers match the published ones in this browser. The ones that differ are marked.`;
}

// ---- on the page ----

if (typeof document !== 'undefined' && document.getElementById('live')) {
  const box = document.getElementById('live'), say = document.getElementById('livesay'), button = document.getElementById('liverun');
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true; button.disabled = true;
    const result = await runAll();
    for (const row of result.rows) {
      const cell = box.querySelector(`[data-row="${row.key}"]`);
      cell.classList.toggle('same', row.same); cell.classList.toggle('differs', !row.same);
      // The answer and its word are one piece, like the text that held their place, so nothing below moves
      const got = document.createElement('span'), mark = document.createElement('span');
      mark.className = 'verdict'; mark.textContent = row.same ? 'Same' : 'Differs';
      got.append(row.answer ?? 'No answer', ' ', mark);
      cell.replaceChildren(got);
    }
    say.textContent = verdict(result);
    box.classList.add('ran'); button.textContent = 'Run them again'; button.disabled = false; busy = false;
  };
  button.hidden = false;
  button.addEventListener('click', run);
  // The first run starts by itself once the line above the table comes into view. The table can be taller than a small screen,
  // so the line is what counts.
  if ('IntersectionObserver' in window) {
    const watch = new IntersectionObserver(seen => { if (seen.some(entry => entry.isIntersecting)) { watch.disconnect(); run(); } });
    watch.observe(say);
  } else run();
}
