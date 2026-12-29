# Cómo se hacen los números de la mortalidad por cáncer

Tres programas, en este orden.

1. `get.py` lee los microdatos de las Estadísticas de Defunciones Registradas del INEGI, de 1998 a 2025, y cuenta las defunciones por cáncer (CIE-10 C00 a C97) por año de registro, municipio de residencia, sexo, grupo de edad y causa. También cuenta todas las defunciones de cada municipio y cuántas tienen una causa mal definida (R00 a R99), y lee las defunciones de México en la base de mortalidad de la OMS.
2. `build.py` hace las cuentas de 2000 a 2024, escribe los archivos de la página y los archivos de descarga, y corre las revisiones. Se detiene si alguna falla.
3. `../tests/hacer_casos.py` compara la versión de Python, que parte de los archivos de descarga, con los archivos de la página.

El trabajo `mortalidad-por-cancer.yml` los corre cuando cambia alguno de estos archivos. `origen.py` no es parte del trabajo.

## Las fuentes y sus condiciones

- **Defunciones.** INEGI, Estadísticas de Defunciones Registradas, https://www.inegi.org.mx/programas/edr/. Los Términos de Libre Uso de la Información del INEGI, https://www.inegi.org.mx/inegi/terminos.html, permiten copiar, publicar, adaptar y usar los datos, también con fines comerciales. Piden dar crédito al INEGI como fuente, avisar que los datos se transformaron y no presentar el resultado como una posición del INEGI.
- **Censo.** Los conteos de los censos de 2010 y 2020 y de la Encuesta Intercensal de 2015 del INEGI, por municipio, son los que traen las tablas del índice de marginación de CONAPO que ya están en este sitio. Solo se usan para revisar la población.
- **Población.** CONAPO, Reconstrucción y proyecciones de la población de los municipios de México 1990-2040, https://www.datos.gob.mx/dataset/proyecciones-de-poblacion, con licencia Creative Commons Attribution 4.0. `poblacion.csv.gz` es su tabla "Población a mitad de año por municipio y grupos quinquenales de edad" para los años 2000 a 2030. El servidor de esa tabla no responde a los servidores de GitHub, así que la tabla viaja en este repositorio. Se tomó de una copia pública y se comprobó de tres maneras contra la original: las 252,450 filas de la tabla oficial dan los mismos totales y las mismas dos sumas de control, los municipios suman lo mismo que la tabla por estado que CONAPO publica en su propio servidor en las 58,752 combinaciones de estado, año, sexo y grupo de edad, y coinciden las cifras que CONAPO cita en sus documentos. `build.py` se detiene si la tabla no es la que se comprobó.
- **Población estándar.** La mundial de la OMS para 2000 a 2025, con los valores del programa SEER.

## Decisiones

- **El año es el del registro**, como en las publicaciones del INEGI. Cerca de 2% de las defunciones por cáncer se registran en un año posterior al de la muerte.
- **La ventana es de 2000 a 2024.** Los archivos de 2025 se leen y se comparan con el total que publicó el INEGI, pero no se usan. En 2025 las defunciones por todas las causas bajan más de 12% en seis estados frente a 2024, y 41.6% en Campeche. `build.py` anota esa caída en `index.json` para que se vea si cambia.
- **No entran** las defunciones sin edad o sin sexo, ni las de quienes vivían en otro país. Las que no tienen municipio cuentan para su estado y para el país, y las que no tienen estado solo para el país.
- **La tasa ajustada solo se da con 20 defunciones o más**, para municipios y para estados. La razón se da siempre.
- **El cáncer de mama se cuenta solo en mujeres.** Las defunciones de hombres por cáncer de mama cuentan en el total.

## Municipios nuevos

La tabla de CONAPO tiene los límites de hoy en todos los años. Los registros de defunciones, en cambio, empiezan a usar la clave de un municipio nuevo poco a poco, y el primer año casi siempre está incompleto. Si no se hiciera nada, el municipio nuevo tendría población y ninguna defunción antes de su creación, y el municipio del que salió tendría defunciones de más.

`unidades.csv` tiene la regla. Un municipio nuevo se cuenta junto con un municipio, el de la columna `padres`, en todo periodo que empieza antes del año `propio`, que es dos años después de que su clave aparece en los registros. Los municipios cuya clave apareció en 2022 o después todavía no tienen año propio.

El municipio con el que se junta es aquel del que salió la mayor parte de su gente. Los documentos nombran a veces varios municipios de origen. `origen.py` busca en los registros, que desde 2002 traen la localidad, las defunciones de los cinco años anteriores en localidades que dejan de usarse con la clave del otro municipio y cuyo nombre aparece después en el municipio nuevo. `evidencia.csv` tiene el resultado. En todos los casos que se pueden medir, las defunciones apuntan a un solo municipio, y de los demás municipios que nombran los documentos salió menos de 2% de sus propias defunciones. Esos se anotan en la columna `otros` y no se juntan.

El censo lo confirma por otro camino. Antes de que se creara un municipio, el censo contaba a su gente en el municipio de origen, y la tabla de CONAPO, con los límites de hoy, ya no. `build.py` compara las dos cifras en el último conteo anterior a cada municipio nuevo, con los censos de 2010 y 2020 y la Encuesta Intercensal de 2015 que traen las tablas del índice de marginación. En los 19 municipios en que se puede medir, el municipio con el que se junta es el que perdió gente, casi siempre una cantidad cercana a la población del municipio nuevo, y los demás municipios que nombran los documentos perdieron a lo más 2.1% de la suya. `build.py` guarda las cifras en `index.json` y se detiene si uno de esos otros municipios llega a 3%.

Las fuentes de la columna `fuente` son estas.

- **INSP.** Repositorio Integrado de Información en Salud Pública, documentación de "Defunciones Registradas INEGI, Serie de tiempo de 1990 al 2024", https://riisp.insp.mx, que enumera los municipios creados de 2000 a 2020 y los municipios de los que salieron.
- **Peláez Herreros.** Artículo sobre el bienestar en los territorios de Chiapas que cambiaron con la remunicipalización de 1999, https://dialnet.unirioja.es/descarga/articulo/4839583.pdf, que dice de qué municipio se separó cada uno de los siete municipios nuevos.
- **Congreso de Guerrero.** Acuerdo parlamentario del 23 de mayo de 2023 sobre los municipios de Las Vigas, Ñuu Savi, San Nicolás y Santa Cruz del Rincón, https://www.congresogro.gob.mx/63/sesiones/acuerdos/2023-05-23-146-2-per-ord-88679.pdf. Los registros solo usaron sus claves en 2022 y 2023.
- **Congreso de Sinaloa.** Dictamen del decreto 598, que crea Juan José Ríos, https://www.congresosinaloa.gob.mx/images/fpage/single/premios-y-conmemoraciones/municipio-juan-jose-rios/ORIG.Dictamen_598.pdf, y el decreto 597, que crea Eldorado.
- **Decreto 1074** del Congreso de San Luis Potosí, que crea Villa de Pozos, https://inegi.org.mx/contenidos/app/ageeml/M_24_059_0001_Pozos.pdf.
- **Wikipedia**, lista de municipios de Zacatecas, para Trancoso.
- **registros.** No se encontró un documento, y el municipio de origen es el que muestran las defunciones por localidad.

Lo que los registros no pueden mostrar. Antes de 2002 no traen la localidad, así que para los municipios de 2000 y 2002 deciden los documentos. Las claves de 1999 y 2000 faltan en el archivo de 2001, y por eso esos municipios se cuentan con el suyo de origen en todo el periodo de 2000 a 2004. Las localidades de Morelos cambiaron de número al crearse sus tres municipios, y la búsqueda no encuentra nada.

## Cuando salga un año nuevo

1. Corre `get.py` y mira si hay claves de municipio que no están en `municipios.csv`. `build.py` se detiene si las hay.
2. Compara las defunciones de cada estado con las del año anterior. Una caída grande en un solo año casi siempre es un registro incompleto.
3. Si hay municipios nuevos, agrégalos a `municipios.csv` y a `unidades.csv`, corre `origen.py` y revisa `evidencia.csv`. El mapa del buscador del índice de marginación tiene que tener los mismos municipios.
4. Cambia `ULTIMO` en `get.py` y en `build.py`, y los años de la página.
