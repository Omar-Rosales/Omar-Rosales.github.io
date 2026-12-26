// What every column that the rurality finder adds means. The page shows it, and the tests make sure that no column is missing.
import { COLUMNS } from './match.js';

// [unit or type, possible values, example] for each column
const MORE = {
  rucc: ['code', '1 to 9, and 0 to 9 before 2003', '1'], rucc_edition: ['year', '1974, 1983, 1993, 2003, 2013 or 2023', '2013'], metro: ['text', 'metro or nonmetro', 'metro'],
  uic: ['code', '1 to 9 in 1993 and 2024, 1 to 12 in 2003 and 2013', '1'], uic_edition: ['year', '1993, 2003, 2013 or 2024', '2013'], nchs: ['code', '1 to 6', '2'], nchs_edition: ['year', '1990, 2006, 2013 or 2023', '2013'],
  ruca: ['code', '1 to 10, or 99', '4'], ruca_secondary: ['code', '1.0 to 10.6, or 99.0', '4.1'], ruca_group: ['text', 'metropolitan, micropolitan, small town or rural', 'micropolitan'], ruca_edition: ['year', '2000, 2010 or 2020', '2010'],
  far_level: ['level', '0 to 4', '0'], far_edition: ['year', '2000, 2010 or 2020', '2010'], rural_note: ['text', 'empty when the row has codes', ''],
};
const seen = new Set();
export default Object.values(COLUMNS).flat().filter(([name]) => !seen.has(name) && seen.add(name)).map(([column, meaning]) => ({ column, meaning: `${meaning}.`, unit: MORE[column][0], values: MORE[column][1], example: MORE[column][2] }));
