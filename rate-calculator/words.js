// Every sentence that the calculator makes itself, in English and in Spanish. The rest of the text is in the index.qmd of each page.
// A new sentence needs both languages. tests/words.test.mjs checks that neither one lacks anything.

// Mexico writes numbers the way the United States does, with a comma between thousands
export const count = (n, one, many) => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);

const english = {
  and: _next => ' and ',
  to: (a, b) => `${a} to ${b}`,
  under1: 'Under 1',
  everyone: 'All',
  noName: 'Unnamed group',
  newGroup: n => `Group ${n}`,
  places: ['Alder', 'Birch', 'Chestnut', 'Dogwood'],

  // a table that someone brings
  notATable: 'This does not look like a table with ages, cases and a population. Each row needs an age group such as 45-49, a number of cases and a number of people.',
  moreColumns: row => `Row ${row} has more columns than the header. If your numbers have commas in them, such as 1,234, copy the cells straight from Excel instead.`,
  noAges: 'There is no column with age groups. They should look like 45-49 or 85+.',
  noPopulation: 'There is no column with a population.',
  noCases: 'There is no column with a number of cases.',
  whichColumns: 'It is not clear which columns hold the cases and the population. Add a header row that names them.',
  badAge: (row, label) => `Row ${row} says “${label}” where an age group should be. Use labels such as 45-49 or 85+, or delete the row if it is a total.`,
  noAge: row => `Row ${row} has numbers but no age group. Merged cells can cause that. Write the age on every row, or delete the row if it is a total.`,
  overlap: (a, b) => `Age groups ${a} and ${b} overlap. Every group needs the same age groups.`,
  gap: (a, b) => `There is no age group between ${a} and ${b}. If nobody got sick at those ages, add the row with 0 cases. Its population still counts.`,
  spreadsheet: 'That is a spreadsheet file. Save it as CSV first, or copy the cells and paste them.',
  didRead: (groups, ages, by) => `Read ${groups > 1 ? count(groups, 'group', 'groups') + ' with ' : ''}${count(ages, 'age group', 'age groups')}${by.length ? ', grouped by ' + listed(by) : ''}.`,
  didSkip: (totals, unknown) => `Left out ${listed([totals && count(totals, 'row of totals', 'rows of totals'), unknown && count(unknown, 'row with an unknown age', 'rows with an unknown age')].filter(Boolean))}.`,
  didAdd: 'Some groups had more than one row for an age group. Those rows were added together.',
  didFillDown: 'Empty cells took the name from the row above.',
  didDates: 'Excel had turned some age groups into dates, such as 9-May for 5-9. They were read as ages.',
  didPoints: (from, to) => `Points were read as the marks between thousands, so ${from} is ${to}.`,
  singleYears: 'The ages were read as single years. If they are codes for age groups, replace them with labels such as 45-49.',
  didFill: 'Filled in the cases and the population.',

  // the table on the page
  age: 'Age', cases: 'Cases', population: 'Population', rate: 'Rate', crude: 'Crude', adjusted: 'Age-adjusted', group: 'Group',
  cell: (what, ages) => `${what}, ages ${ages}`,
  showing: n => `Showing one of ${n} groups`,
  whichGroup: 'Group to show',
  add: 'Add a group', remove: 'Remove this group', removed: name => `Removed ${name || 'the group'}.`,
  open: 'See and edit the numbers', close: 'Hide the numbers', undo: 'Undo',
  example: 'This is an example with four made-up counties. Type over any number, or bring your own table.',
  blank: 'This is a blank table. Put 0 where there were no cases.',

  // what stands in the way of a rate
  nothing: 'No numbers yet.',
  missing: (ages, more) => `Still needs numbers for ages ${listed(more ? [...ages, `${more} more age groups`] : ages)}.`,
  nobody: ages => `Ages ${listed(ages)} have cases but a population of 0.`,
  noPeople: 'The population is 0 in every age group.',
  segiSplit: ages => `The Segi standard comes in 5-year age groups, so it cannot be split into ages ${ages}.`,
  topSplit: ages => `The standard population stops at 90+, so it cannot be split into ages ${ages}.`,

  // the answers
  standards: {
    us2000: ['the 2000 U.S. standard population', 'the 2000 U.S. standard population (Census P25-1130)'],
    who: ['the WHO world standard', 'the WHO world standard population (2000 to 2025)'],
    segi: ['the Segi world standard', 'the Segi world standard population (1960)'],
  },
  limit: (from, to) => from ? `from ${from} to ${to}` : `under ${to + 1}`,
  settings: (per, standard, limit) => `Rates per ${per}, adjusted to ${standard}. Counts ${limit} are flagged.`,
  interval: percent => `Age-adjusted rate and ${percent} interval`,
  under: (cases, crude) => `${count(cases, 'case', 'cases')}, crude ${crude}`,
  tooFew: 'Too few cases to publish',
  details: 'Show its numbers',
  more: n => `Show ${n} more`,
  empty: 'Your rates will appear here once every age group has its cases and population. Put 0 where there were no cases.',
  spoken: (name, rate, range) => `${name}, age-adjusted rate ${rate}, ${range}.`,
  ages: (first, last) => last === null ? `ages ${first} and over` : `ages ${first} to ${last}`,
  onlyAges: ages => `These rates cover ${ages} only. Compare them only with rates for the same ages.`,
  oneFlagged: name => `Only ${name} is flagged. If you also give a total, readers can subtract the other groups to find its count. Leave out the total or hold back a second group.`,
  swapped: name => `${name} has an age group with more cases than people. Check that the two columns are not swapped.`,
  without: (name, others, ages, more) => `${others ? `${name} and ${count(others, 'other group', 'other groups')} have` : `${name} has`} nobody at ages ${listed(more ? [...ages, `${more} more age groups`] : ages)}. The rate at those ages counts as 0, which lowers the age-adjusted rate. To avoid that, join them with the age group before.`,
  methods: (per, standard, groups, ages, percent, tiwari, hidden) => `Rates are per ${per} and were age-adjusted by the direct method to ${standard}, using ${groups} age ${groups === 1 ? 'group' : 'groups'}${ages ? ', for ' + ages : ''}. They were worked out with the Rate Calculator (Rosales, 2026, omar-rosales.github.io/rate-calculator). The ${percent} confidence intervals use the gamma method of Fay and Feuer (1997)${tiwari ? ' as modified by Tiwari and colleagues (2006)' : ''}.${hidden ? ` Counts ${hidden} and the rates based on them are not shown.` : ''}`,

  // the table that people take with them
  heads: (per, percent) => ['Group', 'Cases', 'Population', `Crude rate per ${per}`, `Age-adjusted rate per ${per}`, `${percent} CI low`, `${percent} CI high`, 'Standard error', 'Note'],
  suppressed: 'Suppressed',
  tooSmall: limit => `Counts ${limit} are too small to publish`,
  file: 'age-adjusted-rates.csv',
  copied: 'Copied', noCopy: 'This browser blocked the copy', saved: 'Saved', notSaved: 'Not saved',
};

const spanish = {
  // "y" turns into "e" before the same sound, as in "Puebla e Hidalgo"
  and: next => /^h?[ií](?![aeouáéóú])/i.test(next) ? ' e ' : ' y ',
  to: (a, b) => `${a} a ${b}`,
  under1: 'Menos de 1',
  everyone: 'Total',
  noName: 'Grupo sin nombre',
  newGroup: n => `Grupo ${n}`,
  places: ['Ahuehuete', 'Bugambilia', 'Cedro', 'Dalia'],

  notATable: 'Esto no parece una tabla con edades, casos y población. Cada fila necesita un grupo de edad como 45-49, un número de casos y un número de personas.',
  moreColumns: row => `La fila ${row} tiene más columnas que el encabezado. Si tus números llevan comas, como 1,234, mejor copia las celdas directamente de Excel.`,
  noAges: 'No hay una columna con grupos de edad. Deben verse como 45-49 u 85+.',
  noPopulation: 'No hay una columna con la población.',
  noCases: 'No hay una columna con el número de casos.',
  whichColumns: 'No queda claro qué columnas tienen los casos y la población. Agrega una fila de encabezado con sus nombres.',
  badAge: (row, label) => `La fila ${row} dice “${label}” donde debería ir un grupo de edad. Usa etiquetas como 45-49 u 85+, o borra la fila si es un total.`,
  noAge: row => `La fila ${row} tiene números pero no grupo de edad. Puede pasar con celdas combinadas. Escribe la edad en cada fila, o borra la fila si es un total.`,
  overlap: (a, b) => `Los grupos de edad ${a} y ${b} se traslapan. Todos los grupos necesitan las mismas edades.`,
  gap: (a, b) => `Falta un grupo de edad entre ${a} y ${b}. Si nadie enfermó a esas edades, agrega la fila con 0 casos. Su población también cuenta.`,
  spreadsheet: 'Ese es un archivo de Excel o de otra hoja de cálculo. Guárdalo primero como CSV, o copia las celdas y pégalas.',
  didRead: (groups, ages, by) => `Se ${groups === 1 && ages === 1 ? 'leyó' : 'leyeron'} ${groups > 1 ? count(groups, 'grupo', 'grupos') + ' con ' : ''}${count(ages, 'grupo de edad', 'grupos de edad')}${by.length ? ', separados por ' + listed(by) : ''}.`,
  didSkip: (totals, unknown) => `Se ${totals + unknown === 1 ? 'dejó' : 'dejaron'} fuera ${listed([totals && count(totals, 'fila de totales', 'filas de totales'), unknown && count(unknown, 'fila de edad desconocida', 'filas de edad desconocida')].filter(Boolean))}.`,
  didAdd: 'Algunos grupos tenían más de una fila para la misma edad. Esas filas se sumaron.',
  didFillDown: 'Las celdas vacías tomaron el nombre de la fila de arriba.',
  didDates: 'Excel había convertido algunos grupos de edad en fechas, como 05-sep en lugar de 5-9. Se leyeron como edades.',
  didPoints: (from, to) => `Los puntos se leyeron como separadores de miles, así que ${from} es ${to}.`,
  singleYears: 'Las edades se leyeron como años sueltos. Si son códigos de grupos de edad, cámbialos por etiquetas como 45-49.',
  didFill: 'Se llenaron los casos y la población.',

  age: 'Edad', cases: 'Casos', population: 'Población', rate: 'Tasa', crude: 'Cruda', adjusted: 'Ajustada', group: 'Grupo',
  cell: (what, ages) => `${what}, edad ${ages}`,
  showing: n => `Se muestra uno de ${n} grupos`,
  whichGroup: 'Grupo que se muestra',
  add: 'Agregar un grupo', remove: 'Quitar este grupo', removed: name => `Se quitó ${name || 'el grupo'}.`,
  open: 'Ver y editar los números', close: 'Ocultar los números', undo: 'Deshacer',
  example: 'Este es un ejemplo con cuatro municipios inventados. Cambia cualquier número o trae tu propia tabla.',
  blank: 'Esta es una tabla en blanco. Pon 0 donde no hubo casos.',

  nothing: 'Todavía no hay números.',
  missing: (ages, more) => `Faltan números en estas edades: ${listed(more ? [...ages, `${more} grupos más`] : ages).toLowerCase()}.`,
  nobody: ages => `Hay casos pero la población es 0 en estas edades: ${listed(ages).toLowerCase()}.`,
  noPeople: 'La población es 0 en todos los grupos de edad.',
  segiSplit: ages => `El estándar de Segi viene en grupos de 5 años, así que no se puede dividir en las edades ${ages}.`,
  topSplit: ages => `La población estándar termina en 90+, así que no se puede dividir en las edades ${ages}.`,

  standards: {
    us2000: ['la población estándar de Estados Unidos de 2000', 'la población estándar de Estados Unidos de 2000 (Census P25-1130)'],
    who: ['la población estándar mundial de la OMS', 'la población estándar mundial de la OMS (2000 a 2025)'],
    segi: ['la población estándar mundial de Segi', 'la población estándar mundial de Segi (1960)'],
  },
  limit: (from, to) => from ? `de ${from} a ${to}` : `menores de ${to + 1}`,
  settings: (per, standard, limit) => `Tasas por ${per} habitantes, ajustadas por edad con ${standard}. Se marcan los conteos ${limit}.`,
  interval: percent => `Tasa ajustada por edad e intervalo de ${percent}`,
  under: (cases, crude) => `${count(cases, 'caso', 'casos')}, cruda ${crude}`,
  tooFew: 'Muy pocos para publicar',
  details: 'Ver sus números',
  more: n => `Mostrar ${n} más`,
  empty: 'Tus tasas aparecerán aquí cuando cada grupo de edad tenga sus casos y su población. Pon 0 donde no hubo casos.',
  spoken: (name, rate, range) => `${name}, tasa ajustada por edad ${rate}, ${range}.`,
  ages: (first, last) => last === null ? `personas de ${first} años o más` : `personas de ${first} a ${last} años`,
  onlyAges: ages => `Estas tasas solo abarcan a ${ages}. Compáralas solo con tasas de las mismas edades.`,
  oneFlagged: name => `El único grupo marcado es ${name}. Si también das un total, los lectores pueden restar los otros grupos y averiguar su conteo. Omite el total u oculta también un segundo grupo.`,
  swapped: name => `En ${name} hay un grupo de edad con más casos que personas. Revisa que las dos columnas no estén invertidas.`,
  without: (name, others, ages, more) => `${others ? `En ${name} y ${count(others, 'grupo', 'grupos')} más` : `En ${name}`} no hay nadie en estas edades: ${listed(more ? [...ages, `${more} grupos más`] : ages).toLowerCase()}. La tasa de esas edades cuenta como 0, y eso baja la tasa ajustada. Para evitarlo, júntalas con el grupo de edad anterior.`,
  methods: (per, standard, groups, ages, percent, tiwari, hidden) => `Las tasas son por ${per} habitantes y se ajustaron por edad con el método directo, con ${standard} y ${count(groups, 'grupo', 'grupos')} de edad${ages ? ', en ' + ages : ''}. Se calcularon con la Calculadora de tasas (Rosales, 2026, omar-rosales.github.io/calculadora-de-tasas). Los intervalos de confianza de ${percent} se calcularon con el método gamma de Fay y Feuer (1997)${tiwari ? ', con la modificación de Tiwari y colaboradores (2006)' : ''}.${hidden ? ` No se muestran los conteos ${hidden} ni las tasas basadas en ellos.` : ''}`,

  heads: (per, percent) => ['Grupo', 'Casos', 'Población', `Tasa cruda por ${per}`, `Tasa ajustada por edad por ${per}`, `IC${percent} inferior`, `IC${percent} superior`, 'Error estándar', 'Nota'],
  suppressed: 'Suprimido',
  tooSmall: limit => `Los conteos ${limit} son demasiado pequeños para publicarse`,
  file: 'tasas-ajustadas-por-edad.csv',
  copied: 'Copiado', noCopy: 'El navegador bloqueó la copia', saved: 'Guardado', notSaved: 'No se guardó',
};

export const LANGUAGES = { english, spanish };
export let t = english;
export const speak = language => { t = /^es/i.test(language || '') ? spanish : english; };
speak(globalThis.document?.documentElement.lang);

export const listed = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + t.and(String(words.at(-1))) + words.at(-1);
