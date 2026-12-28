// What every column of the files to download means. The page of the tool and the Tools page show it
export default [
  { column: 'fips', meaning: 'The code of the county (FIPS), as of 2020.', unit: 'text with 5 digits', values: 'the lower 48 states and DC', example: '08123' }, { column: 'state, county', meaning: 'The state in two letters and the name of the county.', unit: 'text', example: 'CO, Weld County' },
  { column: 'year', meaning: 'The year.', unit: 'year', values: '1992 to 2019', example: '2017' }, { column: 'pesticide', meaning: 'The name of the active ingredient, as the U.S. Geological Survey writes it.', unit: 'text', example: 'Glyphosate' },
  { column: 'low_kg', meaning: 'The low estimate of the amount applied to crops in the county (EPest-low).', unit: 'kilograms of active ingredient', values: '0 or more' }, { column: 'high_kg', meaning: 'The high estimate (EPest-high).', unit: 'kilograms of active ingredient', values: 'more than 0' },
  { column: 'land_km2', meaning: 'The land area of the county in 2020.', unit: 'square kilometers' }, { column: 'high_kg_per_km2', meaning: 'The high estimate divided by the land area.', unit: 'kilograms per square kilometer' },
  { column: 'pesticides.csv', meaning: 'A second file in every zip file. It lists each pesticide with its first and last year, the years without estimates, and the number of counties that ever had use.', unit: 'table', example: '' },
];
