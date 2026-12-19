// What people get when they download data: the table, a data dictionary that explains every column, and a read-me.
// The page shows the same dictionary, so there is only one to keep up to date.
import { handOver, toCsv } from '../trend-charts/save.js';
import { reference } from './cite.js';
import { zip } from './zip.js';

// dictionary: [{ column, meaning, unit, values, example }]
export const dictionaryCsv = list => toCsv([['column', 'what_it_means', 'unit_or_type', 'possible_values', 'example'], ...list.map(d => [d.column, d.meaning, d.unit, d.values, d.example].map(v => String(v ?? '')))]);

// For the data that this site gives away. Somebody's own results have no license here.
export const LICENSE = 'These files are under Creative Commons Attribution 4.0 International (CC BY 4.0). You may use, change and share them, also in commercial work, if you give credit as below and say what you changed. https://creativecommons.org/licenses/by/4.0/';

// codes are the columns that have to stay text, because they can begin with a zero
// tool is the name of the tool when the file holds somebody's own results. Then the tool is cited, and not the results.
export function readMe({ title, about, know, sources, name, path, codes, license, tool, also = [] }, day = new Date()) {
  const cite = reference({ title: tool ?? title, path, kind: tool ? 'tool' : 'data', year: String(day.getFullYear()), key: name }, day, false).first;
  const list = lines => lines.map(l => `- ${l}`);
  return [title.toUpperCase(), '', ...about, '',
    'THE FILES', `- ${name}.csv: the data`, '- data-dictionary.csv: what every column means, with its unit, its possible values and an example', '- read-me.txt: this page', '',
    'GOOD TO KNOW', ...list(know), '',
    'HOW TO OPEN IT', ...list([`Excel: choose Data, then From Text/CSV, and set ${codes.join(' and ')} to Text. Otherwise the codes lose a zero at the start.`,
      `Python: pd.read_csv("${name}.csv", dtype={${codes.map(c => `"${c}": str`).join(', ')}})`, `R: readr::read_csv("${name}.csv", col_types = readr::cols(${codes.map(c => `${c} = "c"`).join(', ')}))`]), '',
    'WHERE IT COMES FROM', ...list(sources), `- How it was made and checked: https://omar-rosales.github.io/${path}`, '',
    ...(license ? ['LICENSE', `- ${license}`, ''] : []),
    tool ? 'HOW TO CITE THE TOOL' : 'HOW TO CITE IT', cite, ...(also.length ? ['Please cite these as well:', ...list(also)] : []), '',
    'QUESTIONS', 'Omar Rosales, omar.rosales@cuanschutz.edu', ''].join('\r\n');
}

export async function bundle({ csv, dictionary, words }) {
  return { name: `${words.name}.zip`, file: await zip([{ name: `${words.name}.csv`, data: csv }, { name: 'data-dictionary.csv', data: dictionaryCsv(dictionary) }, { name: 'read-me.txt', data: '\ufeff' + readMe(words) }]) };
}

// Shows the dictionary on the page
export function showDictionary(box, dictionary) {
  const spanish = box.closest('[lang]')?.lang.startsWith('es');
  box.replaceChildren(...dictionary.flatMap(d => {
    const name = document.createElement('dt'), text = document.createElement('dd'), code = Object.assign(document.createElement('code'), { textContent: d.column }), more = document.createElement('span');
    name.append(code); more.textContent = [d.unit, d.values, d.example !== undefined && d.example !== '' ? `${spanish ? 'por ejemplo' : 'for example'} ${d.example}` : ''].filter(Boolean).join(', '); text.append(d.meaning, more);
    return [name, text];
  }));
}

// A button that gets the files ready, says so, and hands them over. make() gives { name, file }.
export function downloadButton(button, say, make) {
  const usual = say.textContent;
  button.onclick = async () => {
    button.disabled = true; say.textContent = 'Getting it ready';
    try { const { name, file } = await make(); await handOver(name, file); say.textContent = 'Saved. The zip file has the data, the data dictionary and a read-me'; }
    catch (error) { console.error(error); say.textContent = 'That did not work. Check the connection and try again'; }
    button.disabled = false; setTimeout(() => { say.textContent = usual; }, 9000);
  };
}
