// Every sentence that the chart maker makes itself, in English and in Spanish. The rest of the text is in the index.qmd of each page.
// A new sentence needs both languages. tests/words.test.mjs checks that neither one lacks anything.

// Mexico writes numbers the way the United States does, with a comma between thousands
export const count = (n, one, many = one + 's') => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
const few = (list, rest) => list.length > 6 ? [...list.slice(0, 5), `${list.length - 5} ${rest}`] : list;
const span = (list, to) => { const [a, b] = [Math.min(...list), Math.max(...list)].map(v => v < .005 ? '0' : v.toFixed(2)); return a === b ? a : `${a} ${to} ${b}`; };

const english = {
  and: _next => ' and ',
  to: (a, b) => `${a} to ${b}`,
  everyone: 'All',
  noName: 'Unnamed group',
  newGroup: n => `Group ${n}`,
  tool: 'the Joinpoint Trend Chart Maker (Rosales, 2026, omar-rosales.github.io/trend-charts)',

  // the example that the page starts with
  example: {
    groups: ['Male', 'Female'],
    title: 'Colorectal cancer has been falling more slowly since 2012',
    unit: 'New cases per 100,000 people, age-adjusted',
    source: 'Source: SEER registries, from the sample data for Joinpoint',
    say: 'This example shows colorectal cancer in the SEER registries. Paste your own rates to replace it.',
  },

  // the words inside the picture
  observed: 'Observed rate', fitted: 'Fitted trend', notSure: 'Not significant', perYear: 'Percent change per year',
  perYearBelow: 'The numbers under each chart are the percent change per year.',
  slopePerYear: 'Change in the rate per year', slopePerYearBelow: 'The numbers under each chart are the change in the rate per year.',
  newWay: first => first ? `Counted in a new way from ${first}` : 'The way of counting changed',
  leftOut: years => `${years ?? 'Some years'}, left out of the trend`,

  // a table or a file that someone brings
  rate: 'Rate', crudeRate: 'Crude rate per 100,000',
  notATable: 'This does not look like a table of yearly rates. It needs a year and a rate in every row, and a standard error if you have it.',
  noYears: 'There is no column with years, such as 2005.',
  yearCodes: (title, code) => `The column “${title}” holds codes such as ${code} instead of years. Export it again with labels instead of numeric codes.`,
  whichRate: 'It is not clear which column holds the rates. Give the table a header row with the words year, rate and standard error.',
  twice: (name, year) => `${name || 'The table'} has two rows for ${year}. Add the column that tells them apart, or leave one of them out.`,
  noRows: 'No row has both a year and a rate.',
  didRead: (groups, from, to) => `Read ${groups > 1 ? count(groups, 'group') + ', ' : ''}${from} to ${to}.`,
  didCrude: 'The rates are crude rates per 100,000, worked out from the cases and the population.',
  errorsFromLimits: 'There is no standard error column, so it was worked out from the confidence limits.',
  errorsFromCases: 'There is no standard error column, so it was estimated from the number of cases.',
  noErrors: 'There are no standard errors, so every year counts the same.',
  errorGaps: n => `${count(n, 'group has', 'groups have')} gaps in the standard errors. In those, every year counts the same.`,
  didFillDown: 'Empty cells took the name from the row above.',
  noRate: n => `Skipped ${count(n, 'row')} without a rate.`,
  noYear: n => `Skipped ${count(n, 'row')} without a single year, such as totals.`,
  spreadsheet: 'That is a spreadsheet file. Save it as CSV first, or copy the cells and paste them.',
  oneTable: 'Open one table of rates at a time.',

  // Joinpoint's own files
  straight: 'This run used a straight line model. The chart shows percent changes, so run it again in Joinpoint with the log transformation.',
  needData: apc => `That is Joinpoint's ${apc ? 'APC' : 'results'} file. The chart also needs the one whose name ends in Export.Data.txt, which holds the rates. You can choose several files at once.`,
  manyModels: 'This Joinpoint file has a column for each model. Export it again with only the final selected model.',
  noColumns: 'This Joinpoint file does not have the columns for the observed rate, the model and the joinpoints. Export it again with those columns, or open the APC file with it.',
  manyRows: (name, year) => `${name || 'The file'} has more than one row for ${year}. If it holds several models, export only the final selected model.`,
  noRates: 'This Joinpoint file has no rates in it.',
  otherRun: name => `The modeled rates for ${name || 'this run'} do not follow the trends in the APC file. Check that the files come from the same run. This page cannot read the results of Joinpoint's jump model. Paste the rates instead and type the first year of the new way of counting under Options for special cases.`,
  jump: name => `The modeled rates for ${name || 'this run'} do not form one connected line, as happens with Joinpoint's jump model. If you used it, paste the rates instead and type the first year of the new way of counting under Options for special cases. If not, open the APC file too.`,
  didJoinpoint: (groups, from, to) => `Read Joinpoint's results for ${groups > 1 ? count(groups, 'group') + ', ' : ''}${from} to ${to}. The trends are Joinpoint's own.`,
  otherGroups: 'The APC file is for other groups, so there are no confidence intervals.',
  openBoth: 'To get the confidence intervals too, open the files that end in Export.Data.txt and Export.APC.txt together.',
  joinpointLeftOut: years => `Joinpoint left out ${listed(years)}.`,
  joinpointHid: n => `Joinpoint left out ${n === 1 ? 'a year' : n + ' years'}, but the files do not say which. Type ${n === 1 ? 'it' : 'them'} in the chart options, under Years that Joinpoint left out.`,
  noObserved: n => `Skipped ${count(n, 'row')} without an observed rate.`,
  binary: 'That file only opens in Joinpoint. In its output window, choose Export and tick the data and the APC. Then open the text files it makes.',
  oneRun: 'Open the files of one Joinpoint run at a time.',
  firstOnes: (shown, all) => `The chart shows the first ${shown} of ${all} groups. Choose others in the chart options.`,

  // fitting
  tooShort: n => `It needs at least 4 years with a rate, and it has ${n}.`,
  zero: (years, more) => `The rate is 0 in ${listed(more ? [...years, 'other years'] : years)}. The fit works on the logarithm of the rate, and 0 has none. Combine years or areas, or leave ${more || years.length > 1 ? 'those years' : 'that year'} out.`,
  jumpEdge: first => `It needs at least 2 years before ${first} and 2 from then on for a jump there.`,
  fitting: (i, n, part) => `Fitting ${n > 1 ? `trend ${i} of ${n}` : 'the trend'}${part ? `, this test ${part}%` : ''}`,
  rules: {
    wbic: ['the weighted BIC', 'the weighted Bayesian information criterion'],
    shuffle: ['a permutation test', 'a permutation test with 4,499 permutations and an overall significance level of 0.05'],
    bic: ['BIC', 'the Bayesian information criterion'],
    bic3: ['BIC3', 'the BIC3 criterion'],
    mbic: ['the modified BIC', 'the modified Bayesian information criterion'],
    data: ['the data-driven choice between BIC and BIC3', 'the data-driven choice between BIC and BIC3'],
  },

  // the chart on the page
  onPaper: (width, height, dots, points, tall) => `${+width.toFixed(1)} by ${+height.toFixed(1)} inches at ${dots} dots per inch, with ${points}-point text.${tall ? ' That is taller than a journal page, so show fewer groups.' : ''}`,
  onScreen: (width, height, shape, full) => `${width} by ${height} dots. ${full ? `So many groups do not fit ${shape}, so show fewer of them.` : `It fills ${shape}.`}`,
  slide: 'a slide', post: 'a square post', thisScreen: 'Drawn to fit this screen.', smaller: 'It is shown smaller here.',
  noTrend: 'No group has a trend to draw yet. The reason is listed below.', noGroup: 'Choose at least one group to draw.',
  picture: (title, unit, from, to, names, more) => `${title || 'Trend chart'}. ${unit || 'Rate'} from ${from} to ${to} for ${listed(more ? [...names, `${more} other groups`] : names)}. The table below has the same trends in numbers.`,
  allSame: 'All the same',
  tipObserved: v => `Observed ${v}`, tipTrend: v => `Trend ${v}`, tipBeyond: v => `The trend, continued ${v}`, tipOut: 'Left out of the trend',
  tipChange: v => `${v}% per year`, tipSlope: v => `${v} per year`, tipRange: v => `95% interval ${v}`,
  groupsTitle: 'Choose or rename the groups', groupsShown: (n, all) => ` (${n} of ${all})`, showGroup: name => `Show ${name}`, nameOf: name => `Name of ${name}`,
  outTitle: 'Years to leave out of the trend', outHelp: 'SEER and CDC leave 2020 out of cancer incidence trends.',
  outTitleJoinpoint: 'Years that Joinpoint left out', outHelpJoinpoint: 'They show as open circles. The trends do not change.',

  // the trends in numbers
  changed: years => `The trend changed in ${listed(years)}`, changedWithin: list => `The trend changed in ${listed(list.map(([at, low, high], i) => `${at} (${i ? '' : '95% interval '}${low === high ? `only ${at}` : `${low} to ${high}`})`))}`, steady: 'One steady trend', mean: years => `Average, ${years}`, notSignificant: 'not significant',
  jumpOnce: first => `Jump in ${first}, only once`, columns: ['Years', 'Change per year', '95% interval', 'p'], allGroups: n => `Show all ${n} groups`,
  closeMany: (n, name) => `For ${n} groups, such as ${name}, another number of joinpoints fits almost as well. Small changes in the rates could move the joinpoints.`,
  close: list => `${listed(list.map(([name, a, b]) => `${name} fits almost as well with ${a} as with ${count(b, 'joinpoint')}`))}. Small changes in the rates could tip the choice.`,
  tangled: names => `In ${listed(names)}, the trend also changed within 2 years of the jump. There the two cannot be told apart well, so read the size of the jump with care.`,
  noSpan: 'The average over your own years is missing, because they have to lie within the years of the data. Write them like 2010 to 2019.',
  comparing: part => `Comparing the two, ${part}%`, twoGroups: 'Choose two different groups.',
  verdict: (a, b, line, slopes, pLine, pSlopes, ks, draws) => [
    slopes ? `The rates of ${a} and ${b} change at different speeds (test of parallel trends, p ${pSlopes}).` : `The data do not show that the rates of ${a} and ${b} change at different speeds (test of parallel trends, p ${pSlopes}).`,
    line ? `They do not follow the same line (test of coincident trends, p ${pLine}).` : `One and the same line could describe both (test of coincident trends, p ${pLine}).`,
    `${ks[0] === ks[1] ? `Both tests give each group ${count(ks[0], 'joinpoint')}` : `The test of coincident trends gives each group ${count(ks[0], 'joinpoint')} and the test of parallel trends gives each ${ks[1]}`}, the largest number that either group gets alone or that both get together, as in NCI’s program. They shuffle what the shared trend leaves ${draws} times.`,
  ],
  apartLine: (d, low, high, p, pct, linear) => `Their average change per year differs by ${d}${linear ? '' : ' percentage points'} (${pct}% CI ${low} to ${high}, p ${p}), with the two groups treated as independent.`,
  fromData: 'The number of joinpoints in these tests comes from the same rates, so the tests reject a true assumption somewhat more often than their level says. A number of joinpoints that you set in advance avoids this.',
  comparingAll: (done, total) => `Comparing pair ${done} of ${total}`,
  pairOf: (a, b) => `${a} and ${b}`, pairColumns: ['Groups', 'Same line', 'Parallel', 'Difference in average change'],
  pairsNote: (draws, pct, linear, alpha) => `Each p of the two tests comes from ${draws} permutations, and an asterisk marks one below the significance level of ${alpha}. A small p for the same line means that the two trends differ, and a small p for parallel means that they change at different speeds. The last column is the difference in the average ${linear ? 'change' : 'percent change'} per year over the whole period, with its ${pct}% interval, and it treats the groups as independent.`,
  testNames: { same: 'same line', parallel: 'parallel' },
  pairHeads: ['First group', 'Second group', 'Test', 'Joinpoints of the first group', 'Joinpoints of the second group', 'Joinpoints of both together', 'Joinpoints in the test', 'F', 'p', 'Difference in average change', 'Low', 'High', 'p of the difference'],

  // the tables behind the trends
  ruleNames: { wbic: 'weighted BIC', bic: 'BIC', bic3: 'BIC3', mbic: 'modified BIC', data: 'data-driven choice', shuffle: 'permutation test' },
  modelColumns: ['Joinpoints', 'SSE', 'BIC', 'BIC3', 'Weight', 'Weighted BIC', 'Modified BIC'], estimateColumns: ['Segment', 'Intercept', 'Slope', 'Change of slope'],
  modelsOf: name => `Models for ${name}`, estimatesOf: name => `Estimates for ${name}`, withError: (value, se, p) => `${value} (SE ${se}, p ${p})`,
  rulesAgree: k => `Every rule chooses ${count(k, 'joinpoint')}.`, everyRule: list => `The rules do not agree on the number of joinpoints. They choose ${list}.`,
  step: (few, many, p, level, after) => `${few} against ${many} joinpoints gave p ${p} at a level of ${level}${after ? ` after ${after} permutations` : ''}`, steps: list => `The permutation test took these steps. ${list.join('. ')}.`,
  carries: (name, r, k, other) => `The errors of ${name} carry over from one year to the next, with a correlation of ${r}. ${other === undefined ? 'The options for special cases can allow for that.' : other === k ? `With that allowed for, the rule still chooses ${count(k, 'joinpoint')}.` : `With that allowed for, the rule would choose ${count(other, 'joinpoint')} instead of ${k}.`}`,
  noCarry: 'No group shows errors that carry over from one year to the next.',
  modelHeads: ['Group', 'Joinpoints', 'Observations', 'Parameters', 'Degrees of freedom', 'SSE', 'MSE', 'BIC', 'BIC3', 'Weight', 'Weighted BIC', 'Modified BIC', 'Chosen'],
  estimateHeads: ['Group', 'Segment', 'From', 'To', 'Degrees of freedom', 'Intercept', 'Intercept SE', 'Intercept t', 'Intercept p', 'Slope', 'Slope SE', 'Slope t', 'Slope p', 'Change of slope', 'Change SE', 'Change t', 'Change p', 'Covariance of intercept and slope'],
  codeTable: 'one row for each group and year, with the columns group, year, rate and se', codeModels: 'every number of joinpoints that was tried', codeEstimates: 'the chosen model',
  codePairs: 'Every pair of groups, tested for the same line and for parallel lines', codeAverages: 'Is the average change of two groups different?',
  shuffled: (draws, alpha) => `a permutation test with ${draws} permutations and an overall significance level of ${alpha}`,
  short: (names, many, used) => `${listed(names)} ${many ? 'have' : 'has'} too few years for that many joinpoints, so the fit uses ${listed(used)}.`,

  // the words for a paper
  gone: (years, many) => `${years ? listed(years) : 'Some years'} ${!years || years.length > 1 ? 'were' : 'was'} left out of the ${many ? 'trends' : 'trend'}.`,
  byJoinpoint: version => `These are the trends that Joinpoint${version ? ' ' + version : ''} found.`,
  chosen: (rule, most) => `Joinpoints chosen by ${rule}, up to ${most}.`,
  fixed: n => `Fitted with ${count(n, 'joinpoint')}.`, carried: list => `The estimated correlation of the errors is ${span(list, 'to')}.`,
  caption: (unit, from, to, bars, star, hollow, rings, many, linear, jump, alpha = 0.05) => `${unit}, ${from} to ${to}. Dots are observed rates and lines are joinpoint trends.${jump ? ` The dashed line marks the change in the way of counting in ${jump}.` : ''}${bars ? ` The numbers below the chart are the ${linear ? 'change in the rate' : 'percent change'} per year in each period${star ? `, and an asterisk marks those that differ from zero (p < ${alpha})` : ''}${hollow ? star ? '. Hollow bars mark the others' : '. None of them differ from zero' : ''}.` : ''}${rings ? ` Open circles were left out of the ${many ? 'trends' : 'trend'}.` : ''}`,
  methodsJoinpoint: version => `Trends were fitted with the Joinpoint Regression Program${version ? `, version ${version}` : ''} (National Cancer Institute). The figure was drawn with ${english.tool}.`,
  methods: (weighted, rule, most, set, least, spans, gone, x = {}) => `Trends were fitted by joinpoint regression on ${x.scale === 'linear' ? 'the rates themselves' : 'the logarithm of the rates'}${weighted === true ? ', weighted by their standard errors' : weighted ? `, weighted by their standard errors. Every year of ${listed(few(weighted, 'other groups'))} got the same weight, because some of the rates have no standard error` : ', with every year weighted equally'}. ${rule ? `Up to ${most.length > 1 ? `${Math.min(...most)} to ${Math.max(...most)} joinpoints` : count(most[0], 'joinpoint')} ${most.length === 1 && most[0] === 1 ? 'was' : 'were'} allowed, and the number was chosen with ${rule}` : `The number of joinpoints was set to ${set}`}. ${x.between && x.between !== least ? `At least ${least} observations were required from a joinpoint to either end of the series and ${x.between} between two joinpoints` : `At least ${least} observations were required before, between and after joinpoints`}.${x.fewest ? ` The model had to have at least ${count(x.fewest, 'joinpoint')}.` : ''} The results are the ${x.scale === 'linear' ? 'change in the rate per year in each segment and its average' : 'annual percent change (APC) in each segment and the average annual percent change (AAPC)'} over ${listed(spans)}, with ${x.intervals === 'resampled' ? `${english.percent(x)}% confidence intervals from the empirical quantile method with ${x.draws.toLocaleString('en-US')} resamples` : `parametric ${english.percent(x)}% confidence intervals`}.${english.special(x)}${gone ? ' ' + gone : ''} The calculations follow the methods that the National Cancer Institute documents for its Joinpoint program and were done with ${english.tool}.`,

  percent: x => +(100 * (x.level ?? .95)).toFixed(1),
  special: x => `${!x.jump ? '' : x.ratio ? ` The rates before ${x.jump} were multiplied by a comparability ratio of ${x.ratio}${x.spread ? ` (standard error ${x.spread})` : ''}, because the way of counting changed that year.` : ` The trend could jump in ${x.jump}, when the way of counting changed. ${x.found ? `The jump corresponds to a comparability ratio of ${x.found.ratio.toFixed(3)} (95% CI ${x.found.low.toFixed(3)} to ${x.found.high.toFixed(3)}).` : 'The size of the jump was estimated for each group.'}`}${!x.phi ? '' : x.phi !== 'estimate' ? ` The errors of neighboring years were modeled as correlated, with a correlation of ${x.phi}.` : Math.max(...x.phiFound) < .005 ? ` The correlation between the errors of neighboring years was estimated at 0${x.phiFound.length > 1 ? ' in every group' : ''}, so they were treated as independent.` : ` The errors of neighboring years were modeled as correlated, with ${x.phiFound.length > 1 ? 'correlations' : 'a correlation'} estimated from the data (${span(x.phiFound, 'to')}).`}${x.finer ? ` Joinpoints could also fall between two years, in steps of ${1 / (x.finer + 1)} years.` : ''}${x.worth ? ` A joinpoint had to change the trend by at least ${x.worth}${x.scale === 'linear' ? '' : ' percentage points'} per year.` : ''}`,

  // what people take with them
  saved: 'Saved', notSaved: 'Not saved', copied: 'Copied', blocked: 'Blocked by this browser', undo: 'Undo',
  noPicture: 'The picture could not be drawn.', noPng: 'This browser could not make the picture.',
  heads: ['Group', 'Years', 'From', 'To', 'Measure', 'Percent change per year', '95% CI', '95% CI low', '95% CI high', 'p'],
  joinpoint: 'Joinpoint', jumpRatio: 'Jump, as new counts per old one', slopes: ['Change per year', 'Average change per year'],
  yearly: ['Group', 'Year', 'Observed rate', 'Standard error', 'Trend', 'Left out'], yes: 'yes',
  file: 'trend-chart', trendsFile: '-trends.csv', yearlyFile: '-by-year.csv', modelsFile: '-models.csv', estimatesFile: '-estimates.csv', pairsFile: '-pairs.csv',
};

const spanish = {
  // "y" turns into "e" before the same sound, as in "Puebla e Hidalgo"
  and: next => /^h?[ií](?![aeouáéóú])/i.test(next) ? ' e ' : ' y ',
  to: (a, b) => `${a} a ${b}`,
  everyone: 'Total',
  noName: 'Grupo sin nombre',
  newGroup: n => `Grupo ${n}`,
  tool: 'el Generador de gráficas de tendencias joinpoint (Rosales, 2026, omar-rosales.github.io/graficas-de-tendencias)',

  example: {
    groups: ['Hombres', 'Mujeres'],
    title: 'El cáncer colorrectal baja más despacio desde 2012',
    unit: 'Casos nuevos por 100,000 habitantes, ajustados por edad',
    source: 'Fuente: registros SEER de Estados Unidos, datos de ejemplo de Joinpoint',
    say: 'Este es un ejemplo con el cáncer colorrectal en los registros SEER de Estados Unidos. Trae tus propias tasas para reemplazarlo.',
  },

  observed: 'Tasa observada', fitted: 'Tendencia estimada', notSure: 'No significativo', perYear: 'Cambio porcentual anual',
  perYearBelow: 'Los números debajo de cada gráfica son el cambio porcentual anual.',
  slopePerYear: 'Cambio de la tasa por año', slopePerYearBelow: 'Los números debajo de cada gráfica son el cambio de la tasa por año.',
  newWay: first => first ? `Otra forma de contar desde ${first}` : 'Cambió la forma de contar',
  leftOut: years => `${years ?? 'Algunos años'}, fuera de la tendencia`,

  rate: 'Tasa', crudeRate: 'Tasa cruda por 100,000 habitantes',
  notATable: 'Esto no parece una tabla de tasas anuales. Necesita un año y una tasa en cada fila, y el error estándar si lo tienes.',
  noYears: 'No hay una columna con años, como 2005.',
  yearCodes: (title, code) => `La columna “${title}” tiene códigos como ${code} en lugar de años. Expórtala otra vez con etiquetas en lugar de códigos numéricos.`,
  whichRate: 'No queda claro qué columna tiene las tasas. Ponle a la tabla un encabezado con las palabras año, tasa y error estándar.',
  twice: (name, year) => `Hay dos filas para ${year}${name ? ` en ${name}` : ''}. Agrega la columna que las distingue o quita una de ellas.`,
  noRows: 'Ninguna fila tiene un año y una tasa.',
  didRead: (groups, from, to) => `Se leyeron ${groups > 1 ? count(groups, 'grupo') + ', de ' : 'las tasas de '}${from} a ${to}.`,
  didCrude: 'Son tasas crudas por 100,000 habitantes, calculadas con los casos y la población.',
  errorsFromLimits: 'No hay columna de error estándar, así que se calculó con los límites de confianza.',
  errorsFromCases: 'No hay columna de error estándar, así que se estimó con el número de casos.',
  noErrors: 'No hay errores estándar, así que todos los años pesan lo mismo.',
  errorGaps: n => `${n === 1 ? 'A 1 grupo le' : `A ${n} grupos les`} faltan algunos errores estándar. Ahí todos los años pesan lo mismo.`,
  didFillDown: 'Las celdas vacías tomaron el nombre de la fila de arriba.',
  noRate: n => `Se ${n === 1 ? 'omitió' : 'omitieron'} ${count(n, 'fila')} sin tasa.`,
  noYear: n => `Se ${n === 1 ? 'omitió' : 'omitieron'} ${count(n, 'fila')} sin un solo año, como los totales.`,
  spreadsheet: 'Ese es un archivo de Excel o de otra hoja de cálculo. Guárdalo primero como CSV, o copia las celdas y pégalas.',
  oneTable: 'Abre una sola tabla de tasas a la vez.',

  straight: 'Este análisis usó un modelo de línea recta. La gráfica muestra cambios porcentuales, así que repítelo en Joinpoint con la transformación logarítmica.',
  needData: apc => `Ese es el archivo de ${apc ? 'APC' : 'resultados'} de Joinpoint. La gráfica también necesita el que termina en Export.Data.txt, que tiene las tasas. Puedes elegir varios archivos a la vez.`,
  manyModels: 'Este archivo de Joinpoint tiene una columna para cada modelo. Expórtalo otra vez solo con el modelo final.',
  noColumns: 'Este archivo de Joinpoint no tiene las columnas de la tasa observada, el modelo y los joinpoints. Expórtalo otra vez con esas columnas, o abre también el archivo de APC.',
  manyRows: (name, year) => `Hay más de una fila para ${year}${name ? ` en ${name}` : ''}. Si el archivo tiene varios modelos, exporta solo el modelo final.`,
  noRates: 'Este archivo de Joinpoint no tiene tasas.',
  otherRun: name => `Las tasas del modelo${name ? ` en ${name}` : ''} no siguen las tendencias del archivo de APC. Revisa que los archivos sean del mismo análisis. Esta página no puede leer los resultados del modelo de salto (jump model) de Joinpoint. Pega mejor las tasas y escribe el primer año de la nueva forma de contar en Opciones para casos especiales.`,
  jump: name => `Las tasas del modelo${name ? ` en ${name}` : ''} no forman una sola línea continua, como pasa con el modelo de salto (jump model) de Joinpoint. Si lo usaste, pega mejor las tasas y escribe el primer año de la nueva forma de contar en Opciones para casos especiales. Si no, abre también el archivo de APC.`,
  didJoinpoint: (groups, from, to) => `Se leyeron los resultados de Joinpoint${groups > 1 ? ` para ${count(groups, 'grupo')}` : ''}, de ${from} a ${to}. Las tendencias son las que calculó Joinpoint.`,
  otherGroups: 'El archivo de APC es de otros grupos, así que no hay intervalos de confianza.',
  openBoth: 'Para tener también los intervalos de confianza, abre juntos los archivos que terminan en Export.Data.txt y Export.APC.txt.',
  joinpointLeftOut: years => `Joinpoint excluyó ${listed(years)}.`,
  joinpointHid: n => `Joinpoint excluyó ${n === 1 ? 'un año' : n + ' años'}, pero los archivos no dicen ${n === 1 ? 'cuál' : 'cuáles'}. ${n === 1 ? 'Escríbelo' : 'Escríbelos'} en las opciones de la gráfica, en Años que Joinpoint excluyó.`,
  noObserved: n => `Se ${n === 1 ? 'omitió' : 'omitieron'} ${count(n, 'fila')} sin tasa observada.`,
  binary: 'Ese archivo solo se abre en Joinpoint. En su ventana de resultados elige Export y marca los datos (Data) y el APC. Después abre aquí los archivos de texto.',
  oneRun: 'Abre los archivos de un solo análisis de Joinpoint a la vez.',
  firstOnes: (shown, all) => `La gráfica muestra los primeros ${shown} de ${all} grupos. Elige otros en las opciones de la gráfica.`,

  tooShort: n => `Necesita al menos 4 años con tasa, y tiene ${n}.`,
  zero: (years, more) => `La tasa es 0 en ${listed(more ? [...years, 'otros años'] : years)}. El ajuste usa el logaritmo de la tasa, y el 0 no tiene logaritmo. Combina años o zonas, o excluye ${more || years.length > 1 ? 'esos años' : 'ese año'}.`,
  jumpEdge: first => `Para un salto en ${first} necesita al menos 2 años antes y 2 a partir de ese año.`,
  fitting: (i, n, part) => `Ajustando ${n > 1 ? `la tendencia ${i} de ${n}` : 'la tendencia'}${part ? `, avance de la prueba, ${part}%` : ''}`,
  rules: {
    wbic: ['el BIC ponderado', 'el criterio de información bayesiano ponderado'],
    shuffle: ['una prueba de permutación', 'una prueba de permutación con 4,499 permutaciones y un nivel de significancia global de 0.05'],
    bic: ['el BIC', 'el criterio de información bayesiano'],
    bic3: ['el BIC3', 'el criterio BIC3'],
    mbic: ['el BIC modificado', 'el criterio de información bayesiano modificado'],
    data: ['la elección entre BIC y BIC3 según los datos', 'la elección entre BIC y BIC3 según los datos'],
  },

  onPaper: (width, height, dots, points, tall) => `${+(width * 2.54).toFixed(1)} por ${+(height * 2.54).toFixed(1)} cm a ${dots} puntos por pulgada, con letra de ${points} puntos.${tall ? ' Es más alta que una página de revista, así que muestra menos grupos.' : ''}`,
  onScreen: (width, height, shape, full) => `${width} por ${height} pixeles. ${full ? `Tantos grupos no caben en ${shape}, así que muestra menos.` : `Llena ${shape}.`}`,
  slide: 'una diapositiva', post: 'una publicación cuadrada', thisScreen: 'Dibujada para esta pantalla.', smaller: 'Aquí se ve más pequeña.',
  noTrend: 'Todavía no hay una tendencia que dibujar. La razón está abajo.', noGroup: 'Elige al menos un grupo.',
  picture: (title, unit, from, to, names, more) => `${title || 'Gráfica de tendencias'}. ${unit || 'Tasa'}, de ${from} a ${to}, para ${listed(more ? [...names, `${more} grupos más`] : names)}. La tabla de abajo tiene las mismas tendencias en números.`,
  allSame: 'Todos iguales',
  tipObserved: v => `Observada ${v}`, tipTrend: v => `Tendencia ${v}`, tipBeyond: v => `Tendencia prolongada ${v}`, tipOut: 'Fuera de la tendencia',
  tipChange: v => `${v}% anual`, tipSlope: v => `${v} por año`, tipRange: v => `Intervalo de 95%, ${v}`,
  groupsTitle: 'Elegir o renombrar los grupos', groupsShown: (n, all) => ` (${n} de ${all})`, showGroup: name => `Mostrar ${name}`, nameOf: name => `Nombre de ${name}`,
  outTitle: 'Años que quieres excluir de la tendencia', outHelp: 'SEER y los CDC excluyen 2020 de sus tendencias de incidencia de cáncer.',
  outTitleJoinpoint: 'Años que Joinpoint excluyó', outHelpJoinpoint: 'Se ven como círculos vacíos. Las tendencias no cambian.',

  changed: years => `La tendencia cambió en ${listed(years)}`, changedWithin: list => `La tendencia cambió en ${listed(list.map(([at, low, high], i) => `${at} (${i ? '' : 'intervalo de 95%, '}${low === high ? `solo ${at}` : `${low} a ${high}`})`))}`, steady: 'Una sola tendencia constante', mean: years => `Promedio, ${years}`, notSignificant: 'no significativo',
  jumpOnce: first => `Salto en ${first}, una sola vez`, columns: ['Años', 'Cambio anual', 'Intervalo de 95%', 'p'], allGroups: n => `Mostrar los ${n} grupos`,
  closeMany: (n, name) => `En ${n} grupos, como ${name}, otro número de puntos de inflexión se ajusta casi igual de bien. Cambios pequeños en las tasas podrían mover esos puntos.`,
  close: list => `${listed(list.map(([name, a, b], i) => `${i ? 'en' : 'En'} ${name}, ${a} y ${b} puntos de inflexión se ajustan casi igual de bien`))}. Cambios pequeños en las tasas podrían inclinar la elección.`,
  tangled: names => `En ${listed(names)}, la tendencia también cambió a menos de 2 años del salto. Ahí no se pueden separar bien las dos cosas, así que toma con cautela el tamaño del salto.`,
  noSpan: 'Falta el promedio de los años que elegiste, porque tienen que estar dentro de los años de los datos. Escríbelos así: 2010 a 2019.',
  comparing: part => `Comparando los dos grupos, ${part}%`, twoGroups: 'Elige dos grupos distintos.',
  verdict: (a, b, line, slopes, pLine, pSlopes, ks, draws) => [
    slopes ? `Las tasas de ${listed([a, b])} cambian a ritmos distintos (prueba de tendencias paralelas, p ${pSlopes}).` : `Los datos no muestran que las tasas de ${listed([a, b])} cambien a ritmos distintos (prueba de tendencias paralelas, p ${pSlopes}).`,
    line ? `No siguen la misma línea (prueba de tendencias coincidentes, p ${pLine}).` : `Una misma línea podría describir a los dos grupos (prueba de tendencias coincidentes, p ${pLine}).`,
    `${ks[0] === ks[1] ? `Las dos pruebas usan ${count(ks[0], 'punto', 'puntos')} de inflexión en cada grupo` : `La prueba de tendencias coincidentes usa ${count(ks[0], 'punto', 'puntos')} de inflexión en cada grupo y la de tendencias paralelas usa ${ks[1]}`}, el mayor número que obtiene cada grupo por separado o los dos juntos, igual que en el programa del NCI. Permutan ${draws} veces lo que la tendencia común no explica.`,
  ],
  apartLine: (d, low, high, p, pct, linear) => `Su cambio promedio por año difiere en ${d}${linear ? '' : ' puntos porcentuales'} (IC${pct}%, ${low} a ${high}, p ${p}), con los dos grupos tratados como independientes.`,
  fromData: 'El número de puntos de inflexión de estas pruebas sale de las mismas tasas, por lo que las pruebas rechazan un supuesto verdadero algo más a menudo de lo que indica su nivel. Un número fijado de antemano lo evita.',
  comparingAll: (done, total) => `Comparando el par ${done} de ${total}`,
  pairOf: (a, b) => `${a} y ${b}`, pairColumns: ['Grupos', 'Misma línea', 'Paralelas', 'Diferencia del cambio promedio'],
  pairsNote: (draws, pct, linear, alpha) => `Cada p de las dos pruebas viene de ${draws} permutaciones, y el asterisco marca las que son menores que el nivel de significancia de ${alpha}. Una p pequeña en la misma línea indica que las dos tendencias difieren, y una p pequeña en paralelas indica que cambian a ritmos distintos. La última columna es la diferencia del ${linear ? 'cambio' : 'cambio porcentual'} promedio por año en todo el periodo, con su intervalo de ${pct}%, y trata a los grupos como independientes.`,
  testNames: { same: 'misma línea', parallel: 'paralelas' },
  pairHeads: ['Primer grupo', 'Segundo grupo', 'Prueba', 'Puntos de inflexión del primer grupo', 'Puntos de inflexión del segundo grupo', 'Puntos de inflexión de los dos juntos', 'Puntos de inflexión en la prueba', 'F', 'p', 'Diferencia del cambio promedio', 'Inferior', 'Superior', 'p de la diferencia'],

  ruleNames: { wbic: 'BIC ponderado', bic: 'BIC', bic3: 'BIC3', mbic: 'BIC modificado', data: 'elección según los datos', shuffle: 'prueba de permutaciones' },
  modelColumns: ['Puntos de inflexión', 'SCE', 'BIC', 'BIC3', 'Peso', 'BIC ponderado', 'BIC modificado'], estimateColumns: ['Segmento', 'Intercepto', 'Pendiente', 'Cambio de pendiente'],
  modelsOf: name => `Modelos de ${name}`, estimatesOf: name => `Estimados de ${name}`, withError: (value, se, p) => `${value} (EE ${se}, p ${p})`,
  rulesAgree: k => `Todas las reglas eligen ${count(k, 'punto', 'puntos')} de inflexión.`, everyRule: list => `Las reglas no coinciden en el número de puntos de inflexión. Eligen ${list}.`,
  step: (few, many, p, level, after) => `${few} contra ${many} puntos de inflexión dio p ${p} con un nivel de ${level}${after ? ` tras ${after} permutaciones` : ''}`, steps: list => `La prueba de permutaciones siguió estos pasos. ${list.join('. ')}.`,
  carries: (name, r, k, other) => `Los errores de ${name} se arrastran de un año al siguiente, con una correlación de ${r}. ${other === undefined ? 'Las opciones para casos especiales permiten tomarlo en cuenta.' : other === k ? `Al tomarlo en cuenta, la regla sigue eligiendo ${count(k, 'punto', 'puntos')} de inflexión.` : `Al tomarlo en cuenta, la regla elegiría ${count(other, 'punto', 'puntos')} de inflexión en lugar de ${k}.`}`,
  noCarry: 'Ningún grupo muestra errores que se arrastren de un año al siguiente.',
  modelHeads: ['Grupo', 'Puntos de inflexión', 'Observaciones', 'Parámetros', 'Grados de libertad', 'SCE', 'CME', 'BIC', 'BIC3', 'Peso', 'BIC ponderado', 'BIC modificado', 'Elegido'],
  estimateHeads: ['Grupo', 'Segmento', 'Desde', 'Hasta', 'Grados de libertad', 'Intercepto', 'EE del intercepto', 't del intercepto', 'p del intercepto', 'Pendiente', 'EE de la pendiente', 't de la pendiente', 'p de la pendiente', 'Cambio de pendiente', 'EE del cambio', 't del cambio', 'p del cambio', 'Covarianza de intercepto y pendiente'],
  codeTable: 'una fila por grupo y año, con las columnas group, year, rate y se', codeModels: 'cada número de puntos de inflexión que se probó', codeEstimates: 'el modelo elegido',
  codePairs: 'Cada par de grupos, con las pruebas de misma línea y de líneas paralelas', codeAverages: '¿Difiere el cambio promedio de dos grupos?',
  shuffled: (draws, alpha) => `una prueba de permutaciones con ${draws} permutaciones y un nivel de significancia global de ${alpha}`,
  short: (names, many, used) => `${listed(names)} no ${many ? 'tienen' : 'tiene'} suficientes años para tantos puntos de inflexión, así que el ajuste usa ${listed(used)}.`,

  gone: (years, many) => `Se ${!years || years.length > 1 ? 'excluyeron' : 'excluyó'} ${years ? listed(years) : 'algunos años'} de ${many ? 'las tendencias' : 'la tendencia'}.`,
  byJoinpoint: version => `Estas son las tendencias que encontró Joinpoint${version ? ' ' + version : ''}.`,
  chosen: (rule, most) => `Puntos de inflexión elegidos con ${rule}, hasta ${most}.`,
  fixed: n => `Ajuste con ${count(n, 'punto', 'puntos')} de inflexión.`, carried: list => `La correlación estimada de los errores es ${span(list, 'a')}.`,
  caption: (unit, from, to, bars, star, hollow, rings, many, linear, jump, alpha = 0.05) => `${unit}, ${from} a ${to}. Los puntos son las tasas observadas y las líneas son las tendencias de la regresión joinpoint.${jump ? ` La línea vertical punteada marca el cambio en la forma de contar en ${jump}.` : ''}${bars ? ` Los números debajo de la gráfica son el ${linear ? 'cambio de la tasa por año' : 'cambio porcentual anual'} en cada periodo${star ? `, y el asterisco marca los que difieren de cero (p < ${alpha})` : ''}${hollow ? star ? '. Las barras huecas marcan los demás' : '. Ninguno difiere de cero' : ''}.` : ''}${rings ? ` Los círculos vacíos quedaron fuera de ${many ? 'las tendencias' : 'la tendencia'}.` : ''}`,
  methodsJoinpoint: version => `Las tendencias se ajustaron con el programa Joinpoint Regression Program${version ? `, versión ${version}` : ''} (National Cancer Institute, Estados Unidos). La figura se hizo con ${spanish.tool}.`,
  methods: (weighted, rule, most, set, least, spans, gone, x = {}) => `Las tendencias se ajustaron con regresión joinpoint sobre ${x.scale === 'linear' ? 'las tasas mismas' : 'el logaritmo de las tasas'}${weighted === true ? ', ponderada por sus errores estándar' : weighted ? `, ponderada por sus errores estándar. Todos los años de ${listed(few(weighted, 'otros grupos'))} tuvieron el mismo peso, porque algunas de las tasas no tienen error estándar` : ', con el mismo peso para todos los años'}. ${rule ? `${most.length > 1 ? `Se permitieron hasta ${Math.min(...most)} a ${Math.max(...most)} puntos de inflexión` : most[0] === 1 ? 'Se permitió hasta 1 punto de inflexión' : `Se permitieron hasta ${most[0]} puntos de inflexión`} (joinpoints), y el número se eligió con ${rule}` : `El número de puntos de inflexión (joinpoints) se fijó en ${set}`}. ${x.between && x.between !== least ? `Se requirieron al menos ${least} observaciones de un punto de inflexión a cada extremo de la serie y ${x.between} entre dos puntos de inflexión` : `Se requirieron al menos ${least} observaciones antes, entre y después de los puntos de inflexión`}.${x.fewest ? ` El modelo debía tener al menos ${count(x.fewest, 'punto', 'puntos')} de inflexión.` : ''} Los resultados son el ${x.scale === 'linear' ? 'cambio de la tasa por año en cada segmento y su promedio' : 'cambio porcentual anual (APC) de cada segmento y el cambio porcentual anual promedio (AAPC)'} de ${listed(spans)}, con intervalos de confianza ${x.intervals === 'resampled' ? `de ${spanish.percent(x)}% por el método de cuantiles empíricos con ${x.draws.toLocaleString('en-US')} remuestreos` : `paramétricos de ${spanish.percent(x)}%`}.${spanish.special(x)}${gone ? ' ' + gone : ''} Los cálculos siguen los métodos que el National Cancer Institute documenta para su programa Joinpoint y se hicieron con ${spanish.tool}.`,

  percent: x => +(100 * (x.level ?? .95)).toFixed(1),
  special: x => `${!x.jump ? '' : x.ratio ? ` Las tasas anteriores a ${x.jump} se multiplicaron por una razón de comparabilidad de ${x.ratio}${x.spread ? ` (error estándar ${x.spread})` : ''}, porque ese año cambió la forma de contar.` : ` La tendencia podía tener un salto en ${x.jump}, cuando cambió la forma de contar. ${x.found ? `El salto equivale a una razón de comparabilidad de ${x.found.ratio.toFixed(3)} (IC95%, ${x.found.low.toFixed(3)} a ${x.found.high.toFixed(3)}).` : 'El tamaño del salto se estimó para cada grupo.'}`}${!x.phi ? '' : x.phi !== 'estimate' ? ` Los errores de años vecinos se modelaron como correlacionados, con una correlación de ${x.phi}.` : Math.max(...x.phiFound) < .005 ? ` La correlación entre los errores de años vecinos se estimó en 0${x.phiFound.length > 1 ? ' en todos los grupos' : ''}, así que se trataron como independientes.` : ` Los errores de años vecinos se modelaron como correlacionados, con ${x.phiFound.length > 1 ? 'correlaciones estimadas' : 'una correlación estimada'} con los datos (${span(x.phiFound, 'a')}).`}${x.finer ? ` Los puntos de inflexión también podían caer entre dos años, en pasos de ${1 / (x.finer + 1)} años.` : ''}${x.worth ? ` Cada punto de inflexión tenía que cambiar la tendencia al menos ${x.worth}${x.scale === 'linear' ? '' : ' puntos porcentuales'} por año.` : ''}`,

  saved: 'Guardado', notSaved: 'No se guardó', copied: 'Copiado', blocked: 'El navegador lo bloqueó', undo: 'Deshacer',
  noPicture: 'No se pudo dibujar la imagen.', noPng: 'Este navegador no pudo crear la imagen.',
  heads: ['Grupo', 'Años', 'Desde', 'Hasta', 'Medida', 'Cambio porcentual anual', 'IC95%', 'IC95% inferior', 'IC95% superior', 'p'],
  joinpoint: 'Punto de inflexión', jumpRatio: 'Salto, conteo nuevo entre conteo anterior', slopes: ['Cambio por año', 'Cambio promedio por año'],
  yearly: ['Grupo', 'Año', 'Tasa observada', 'Error estándar', 'Tendencia', 'Excluido'], yes: 'sí',
  file: 'grafica-de-tendencias', trendsFile: '-tendencias.csv', yearlyFile: '-datos-anuales.csv', modelsFile: '-modelos.csv', estimatesFile: '-estimados.csv', pairsFile: '-pares.csv',
};

export const LANGUAGES = { english, spanish };
export let t = english;
export const speak = language => { t = /^es/i.test(language || '') ? spanish : english; };
speak(globalThis.document?.documentElement.lang);

export const listed = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + t.and(String(words.at(-1))) + words.at(-1);
