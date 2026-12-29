// Qué significa cada columna de los archivos. Lo muestran la página de la herramienta y la de herramientas
export default [
  { column: 'clave', meaning: 'Clave del INEGI. Tiene 5 dígitos para un municipio, 2 para un estado, y 00 es el país. En el archivo por año, las que terminan en 999 no tienen municipio y 99999 no tiene estado.', unit: 'texto', example: '20067' },
  { column: 'municipio, estado', meaning: 'Los nombres del lugar.', unit: 'texto', example: 'Oaxaca de Juárez, Oaxaca' },
  { column: 'grupo', meaning: 'Tipo de cáncer. El archivo grupos.csv dice los códigos de la CIE-10 de cada uno.', unit: 'texto', values: 'todos, estomago, colon, higado, vesicula, pancreas, pulmon, mama, cervix, utero, ovario, prostata, rinon, vejiga, encefalo, linfoma, leucemia', example: 'pulmon' },
  { column: 'sexo', meaning: 'Sexo. El cáncer de mama solo se cuenta en mujeres.', unit: 'texto', values: 'ambos, mujeres u hombres', example: 'ambos' },
  { column: 'periodo', meaning: 'Años de registro de las defunciones.', unit: 'texto', values: 'cinco periodos de cinco años y los últimos diez años', example: '2015-2024' },
  { column: 'defunciones', meaning: 'Defunciones registradas de residentes, con edad y sexo conocidos.', unit: 'defunciones', values: '0 o más', example: '4812' },
  { column: 'esperadas', meaning: 'Defunciones que habría con las tasas del país por edad y sexo en el mismo periodo.', unit: 'defunciones', values: '0 o más', example: '4220.31' },
  { column: 'razon', meaning: 'Defunciones entre defunciones esperadas. Un 1 es igual al país.', unit: 'sin unidad', values: '0 o más', example: '1.140' },
  { column: 'razon_li, razon_ls', meaning: 'Límites del intervalo de confianza de 95% de la razón, exacto de Poisson.', unit: 'sin unidad', example: '1.108, 1.173' },
  { column: 'tasa', meaning: 'Tasa por 100,000 habitantes al año, ajustada por edad con la población estándar mundial de la OMS. Está vacía con menos de 20 defunciones.', unit: 'por 100,000 al año', example: '78.1' },
  { column: 'tasa_li, tasa_ls', meaning: 'Límites del intervalo de confianza de 95% de la tasa, con el método gamma de Fay y Feuer y la modificación de Tiwari.', unit: 'por 100,000 al año', example: '75.9, 80.4' },
  { column: 'junto_con', meaning: 'Claves de los municipios con los que se cuenta en ese periodo, cuando los registros todavía no los separaban.', unit: 'texto', example: '02006' },
  { column: 'anio, edad', meaning: 'Solo en el archivo por año: año de registro y grupo de edad en años cumplidos.', unit: 'año y texto', values: '2000 a 2024, y de 0-4 a 85+', example: '2019, 65-69' },
  { column: '0-4 a 85+', meaning: 'Solo en poblacion_por_anio.csv: personas de cada grupo de edad a mitad del año, según CONAPO.', unit: 'personas', example: '10432' },
];
