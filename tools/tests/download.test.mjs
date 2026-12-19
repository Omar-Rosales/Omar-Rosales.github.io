// Checks the zip files and the read-me that come with the data
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { bundle, dictionaryCsv, LICENSE, readMe } from '../../assets/download.js';
import { zip } from '../../assets/zip.js';
import { unzip } from './unzip.mjs';

test('a zip file opens, also in Python', async () => {
  const long = 'the same words over and over, '.repeat(4000), file = Buffer.from(await (await zip([{ name: 'año.txt', data: 'niño' }, { name: 'long.csv', data: new Blob([long]) }], new Date(2026, 11, 18, 21, 43))).arrayBuffer());
  const files = unzip(file); assert.equal(files.get('año.txt'), 'niño'); assert.equal(files.get('long.csv'), long); assert.ok(file.length < long.length / 20);
  const where = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zip-')), 'a.zip'); fs.writeFileSync(where, file);
  assert.equal(execFileSync('python3', ['-c', 'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(len(z.read("long.csv")), z.infolist()[0].filename, z.infolist()[0].date_time)', where], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf8' } }).trim(), `${long.length} año.txt (2026, 12, 18, 21, 43, 0)`);
});

test('the read-me and the dictionary say what is needed', async () => {
  const words = { name: 'some-data', path: 'heat-waves/', codes: ['county_fips'], title: 'Some data, 1979 to 2026', about: ['What it is.'], know: ['A thing to know.'], sources: ['Where it is from.'], also: ['Somebody A. A paper.'] };
  const text = readMe(words, new Date(2027, 0, 5));
  for (const part of ['SOME DATA, 1979 TO 2026', '- some-data.csv: the data', '- A thing to know.', 'dtype={"county_fips": str}', 'Rosales O. Some data, 1979 to 2026. 2027. Accessed January 5, 2027. https://omar-rosales.github.io/heat-waves/', '- Somebody A. A paper.', 'omar.rosales@cuanschutz.edu']) assert.ok(text.includes(part), part);
  const own = readMe({ ...words, tool: 'Some tool' }, new Date(2027, 0, 5)); assert.ok(own.includes('HOW TO CITE THE TOOL\r\nRosales O. Some tool. 2027. Accessed January 5, 2027.')); assert.ok(!own.includes('HOW TO CITE IT'));
  assert.ok(!text.includes('LICENSE')); assert.ok(readMe({ ...words, license: LICENSE }, new Date(2027, 0, 5)).includes(`LICENSE\r\n- ${LICENSE}\r\n\r\nHOW TO CITE IT`));
  const csv = await dictionaryCsv([{ column: 'a', meaning: 'One, two', unit: 'days', values: '0 to 3', example: 2 }]).text(); assert.equal(csv, '\ufeffcolumn,what_it_means,unit_or_type,possible_values,example\r\na,"One, two",days,0 to 3,2\r\n'.replace('\ufeff', ''));
  const { name, file } = await bundle({ csv: 'a\r\n1\r\n', dictionary: [{ column: 'a', meaning: 'x', unit: 'y' }], words }); assert.equal(name, 'some-data.zip');
  assert.deepEqual([...unzip(Buffer.from(await file.arrayBuffer())).keys()], ['some-data.csv', 'data-dictionary.csv', 'read-me.txt']);
});
