# First look at the sources of the rurality finder, the Social Vulnerability Index and the county populations
pip install --quiet openpyxl
python ../explore.py \
  https://www.ers.usda.gov/data-products/rural-urban-commuting-area-codes \
  https://www.ers.usda.gov/data-products/rural-urban-continuum-codes \
  https://www.ers.usda.gov/data-products/urban-influence-codes \
  https://www.ers.usda.gov/data-products/frontier-and-remote-area-codes \
  https://www.atsdr.cdc.gov/place-health/php/svi/svi-data-documentation-download.html \
  https://svi.cdc.gov/Documents/Data/2022/csv/states/SVI_2022_US.csv \
  https://svi.cdc.gov/Documents/Data/2022/csv/states_counties/SVI_2022_US_county.csv \
  https://svi.cdc.gov/Documents/Data/2020/csv/states/SVI_2020_US.csv \
  https://svi.cdc.gov/Documents/Data/2018/csv/states/SVI2018_US.csv \
  https://svi.cdc.gov/Documents/Data/2016/csv/states/SVI2016_US.csv \
  https://svi.cdc.gov/Documents/Data/2014/csv/states/SVI2014_US.csv \
  https://svi.cdc.gov/Documents/Data/2010/csv/states/SVI2010_US.csv \
  https://svi.cdc.gov/Documents/Data/2000/csv/states/SVI2000_US.csv \
  https://seer.cancer.gov/popdata/download.html \
  https://seer.cancer.gov/popdata/
