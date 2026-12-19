set -e
pip install --quiet numpy pandas
mkdir /tmp/try; cd /tmp/try; B=https://raw.githubusercontent.com/Omar-Rosales/Omar-Rosales.github.io/main
curl -sSfO $B/drive-times/drive_times.py; curl -sSfO $B/indice-de-marginacion/indice_marginacion.py; curl -sSfO $B/light-at-night/light_at_night.py; curl -sSfO $B/smoke-days/smoke_days.py
python - <<'PY'
import pandas as pd
from drive_times import add_drive_time
cases = pd.DataFrame({"tract": ["48201410200", "40143007637", "40143007637", "08123000100", "46099000100"], "diagnosis_year": [2005, 2018, 2019, 2016, 2020]})
print(add_drive_time(cases, place="tract", year="diagnosis_year").to_string())
from indice_marginacion import agregar_marginacion
casos = pd.DataFrame({"clave_municipio": ["19039", "20067", "07059"], "anio_dx": [2019, 2012, 2021]})
print(agregar_marginacion(casos, clave="clave_municipio", anio="anio_dx").to_string())
PY
for f in drive/drive-times-counties.zip marginacion/marginacion-municipios.zip; do curl -sSfL -o x.zip https://github.com/Omar-Rosales/omar-rosales.github.io/releases/download/$f; unzip -l x.zip | tail -6; done
