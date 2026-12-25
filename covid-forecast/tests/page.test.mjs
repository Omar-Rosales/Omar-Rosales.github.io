// Run with: node --test covid-forecast/tests/*.test.mjs
// The weekly update runs this before anything goes online. The checks themselves are shared with the other forecast.
import test from 'node:test';
import { checks } from '../../flu-forecast/tests/other.mjs';

const check = checks('covid', { weeks: 100, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] });
test('all 53 places are there, with the newest forecast', check.places);
test('every place has its counts, and its forecasts are in order', check.order);
test('the page shows the saved forecasts exactly, and the scores of the test on 100 past weeks', check.saved);
test('the words and the chart name COVID-19, and the flu keeps its own', check.words);
