# Second look: how the rurality files begin, where the older editions of the Social Vulnerability Index are, and the county populations
pip install --quiet openpyxl xlrd
E=https://www.ers.usda.gov/media
python ../explore.py \
  "$E/5768/2023-rural-urban-continuum-codes.csv?v=47297" \
  "$E/5443/2020-rural-urban-commuting-area-codes-census-tracts.csv?v=24254" \
  "$E/5444/2020-rural-urban-commuting-area-codes-zip-codes.csv?v=71853" \
  "$E/5440/2010-rural-urban-commuting-area-codes-zip-code-file.csv?v=14260" \
  "$E/6182/2024-urban-influence-codes.csv?v=24942" \
  "$E/5438/2010-rural-urban-commuting-area-codes-revised-732019.xlsx?v=89486" \
  "$E/7070/2020-far-codes-census-tracts.xlsx?v=70669" \
  "$E/7072/2020-far-codes-zip-codes.xlsx?v=94784" \
  "$E/7084/2010-far-codes-census-tracts.xlsx?v=63748" \
  "$E/5621/2010-far-codes-zip-codes.xlsx?v=59586" \
  https://svi.cdc.gov/Documents/Data/2018_SVI_Data/CSV/SVI2018_US.csv \
  https://svi.cdc.gov/Documents/Data/2018_SVI_Data/CSV/SVI2018_US_COUNTY.csv \
  https://svi.cdc.gov/Documents/Data/2016_SVI_Data/CSV/SVI2016_US.csv \
  https://svi.cdc.gov/Documents/Data/2014_SVI_Data/CSV/SVI2014_US.csv \
  https://svi.cdc.gov/Documents/Data/2010_SVI_Data/CSV/SVI2010_US.csv \
  https://svi.cdc.gov/Documents/Data/2000_SVI_Data/CSV/SVI2000_US.csv \
  https://svi.cdc.gov/Documents/Data/2020/csv/states_counties/SVI_2020_US_county.csv \
  https://seer.cancer.gov/popdata/yr1990_2024.19ages/us.1990_2024.19ages.adjusted.txt.gz \
  https://seer.cancer.gov/popdata/popdic.html
python - <<'PY'
import xlrd, urllib.request, io
A = "omar-rosales.github.io research tools (https://omar-rosales.github.io)"
for name, url in [("RUCC 2013", "https://www.ers.usda.gov/media/5769/2013-rural-urban-continuum-codes.xls?v=79787"), ("RUCC 2003", "https://www.ers.usda.gov/media/5770/2003-rural-urban-continuum-codes.xls?v=97936"),
                  ("RUCC 1983 1993", "https://www.ers.usda.gov/media/5773/1983-and-1993-rural-urban-continuum-codes.xls?v=43075"), ("RUCC 1974", "https://www.ers.usda.gov/media/5774/1974-rural-urban-continuum-codes.xls?v=18804"),
                  ("RUCA 2000", "https://www.ers.usda.gov/media/5437/2000-rural-urban-commuting-area-codes.xls?v=25963"), ("RUCA 1990", "https://www.ers.usda.gov/media/5436/1990-rural-urban-commuting-area-codes.xls?v=97190"),
                  ("UIC 2013", "https://www.ers.usda.gov/media/6183/2013-urban-influence-codes.xls?v=35541"), ("UIC 1993 2003", "https://www.ers.usda.gov/media/6184/2003-and-1993-urban-influence-codes-for-us-counties.xls?v=40620"),
                  ("FAR 2000 ZIP", "https://www.ers.usda.gov/media/5618/2000-far-codes-zip-codes.xls?v=28340")]:
    try:
        body = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": A}), timeout=120).read()
        book = xlrd.open_workbook(file_contents=body)
        print(f"\n=== {name}: {len(body):,} bytes")
        for sheet in book.sheets()[:5]:
            print(f"   sheet {sheet.name}: {sheet.nrows} rows, {sheet.ncols} columns")
            for r in range(min(4, sheet.nrows)):
                print("      " + " | ".join(str(v)[:24] for v in sheet.row_values(r)[:14]))
    except Exception as problem:
        print(f"\n=== {name}: {type(problem).__name__} {problem}")
PY
