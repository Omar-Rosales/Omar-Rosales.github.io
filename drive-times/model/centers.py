"""Writes centers.csv: the cancer centers that the National Cancer Institute has designated and that treat patients, with the
time of their designation. python centers.py <p30.csv with the grants from NIH RePORTER> <centers.csv>

A center counts as designated from the first day of its first Cancer Center Support Grant (P30) to the last day of the last one.
Gaps of up to two years are extensions without new money and do not end a designation. RePORTER begins with the fiscal year 1985,
so centers that had a grant then are marked "1985 or earlier".
Left out are the basic laboratory centers, which do not treat patients, consortia without a hospital of their own, and the
one-time grants of 2009 and 2010. Omaha was a laboratory center until its grant was renewed as a clinical cancer center in
August 2000, so it counts from then on.
"""
import sys

import pandas as pd

# grants (the older ones first) | name | street, city, state, ZIP of the main campus for patients | first day, where the grant does not say it
LIST = """CA013148|O'Neal Comprehensive Cancer Center, University of Alabama at Birmingham|1824 6th Ave S|Birmingham|AL|35233
CA023074|University of Arizona Cancer Center|1625 N Campbell Ave|Tucson|AZ|85719
CA093373|UC Davis Comprehensive Cancer Center|2279 45th St|Sacramento|CA|95817
CA033572|City of Hope Comprehensive Cancer Center|1500 E Duarte Rd|Duarte|CA|91010
CA062203|Chao Family Comprehensive Cancer Center, UC Irvine|101 The City Dr S|Orange|CA|92868
CA023100|Moores Cancer Center, UC San Diego|3855 Health Sciences Dr|La Jolla|CA|92037
CA016042|Jonsson Comprehensive Cancer Center, UCLA|757 Westwood Plaza|Los Angeles|CA|90095
CA014089|Norris Comprehensive Cancer Center, USC|1441 Eastlake Ave|Los Angeles|CA|90033
CA082103|Helen Diller Family Comprehensive Cancer Center, UCSF|1600 Divisadero St|San Francisco|CA|94115
CA124435|Stanford Cancer Institute|300 Pasteur Dr|Palo Alto|CA|94304
CA046934|University of Colorado Cancer Center|1665 Aurora Ct|Aurora|CO|80045
CA016359|Yale Cancer Center|20 York St|New Haven|CT|06510
CA014626 CA051008|Lombardi Comprehensive Cancer Center, Georgetown University|3800 Reservoir Rd NW|Washington|DC|20007
CA014718|Howard University Cancer Center|2041 Georgia Ave NW|Washington|DC|20060
CA014395 CA240139|Sylvester Comprehensive Cancer Center, University of Miami|1475 NW 12th Ave|Miami|FL|33136
CA247796|University of Florida Health Cancer Center|1515 SW Archer Rd|Gainesville|FL|32608
CA076292|H. Lee Moffitt Cancer Center|12902 USF Magnolia Dr|Tampa|FL|33612
CA138292|Winship Cancer Institute, Emory University|1365 Clifton Rd NE|Atlanta|GA|30322
CA015655 CA071789|University of Hawaii Cancer Center|701 Ilalo St|Honolulu|HI|96813
CA086862|Holden Comprehensive Cancer Center, University of Iowa|200 Hawkins Dr|Iowa City|IA|52242
CA014599|University of Chicago Comprehensive Cancer Center|5841 S Maryland Ave|Chicago|IL|60637
CA015145 CA060553|Lurie Comprehensive Cancer Center, Northwestern University|675 N Saint Clair St|Chicago|IL|60611
CA082709|Simon Comprehensive Cancer Center, Indiana University|1030 W Michigan St|Indianapolis|IN|46202
CA168524|University of Kansas Cancer Center|3901 Rainbow Blvd|Kansas City|KS|66160
CA041088 CA177558|Markey Cancer Center, University of Kentucky|800 Rose St|Lexington|KY|40536
CA006516|Dana-Farber Cancer Institute|450 Brookline Ave|Boston|MA|02215
CA006973|Sidney Kimmel Comprehensive Cancer Center, Johns Hopkins University|401 N Broadway|Baltimore|MD|21231
CA134274|Greenebaum Comprehensive Cancer Center, University of Maryland|22 S Greene St|Baltimore|MD|21201
CA046592|Rogel Cancer Center, University of Michigan|1500 E Medical Center Dr|Ann Arbor|MI|48109
CA022453|Karmanos Cancer Institute, Wayne State University|4100 John R St|Detroit|MI|48201
CA077598|Masonic Cancer Center, University of Minnesota|424 Harvard St SE|Minneapolis|MN|55455
CA015083|Mayo Clinic Comprehensive Cancer Center, Minnesota|201 W Center St|Rochester|MN|55902
CA015083|Mayo Clinic Comprehensive Cancer Center, Arizona|5881 E Mayo Blvd|Phoenix|AZ|85054|2002-07-18
CA015083|Mayo Clinic Comprehensive Cancer Center, Florida|4500 San Pablo Rd S|Jacksonville|FL|32224|2002-07-18
CA091842|Siteman Cancer Center, Washington University|4921 Parkview Pl|Saint Louis|MO|63110
CA016086|Lineberger Comprehensive Cancer Center, University of North Carolina|101 Manning Dr|Chapel Hill|NC|27514
CA014236|Duke Cancer Institute|2301 Erwin Rd|Durham|NC|27705
CA012197|Wake Forest Baptist Comprehensive Cancer Center|1 Medical Center Blvd|Winston Salem|NC|27157
CA036727|Fred and Pamela Buffett Cancer Center, University of Nebraska|505 S 45th St|Omaha|NE|68106|2000-08-01
CA023108|Dartmouth Cancer Center|1 Medical Center Dr|Lebanon|NH|03756
CA072720|Rutgers Cancer Institute|195 Little Albany St|New Brunswick|NJ|08901
CA118100|University of New Mexico Comprehensive Cancer Center|2211 Lomas Blvd NE|Albuquerque|NM|87106
CA013330|Montefiore Einstein Comprehensive Cancer Center|1300 Morris Park Ave|Bronx|NY|10461
CA016056|Roswell Park Comprehensive Cancer Center|665 Elm St|Buffalo|NY|14203
CA008748|Memorial Sloan Kettering Cancer Center|1275 York Ave|New York|NY|10065
CA013696|Herbert Irving Comprehensive Cancer Center, Columbia University|161 Fort Washington Ave|New York|NY|10032
CA016087|Perlmutter Cancer Center, NYU Langone|160 E 34th St|New York|NY|10016
CA023102 CA196521|Tisch Cancer Center, Mount Sinai|1470 Madison Ave|New York|NY|10029
CA011198 CA272302|Wilmot Cancer Institute, University of Rochester|601 Elmwood Ave|Rochester|NY|14642
CA019283 CA043703|Case Comprehensive Cancer Center|11100 Euclid Ave|Cleveland|OH|44106
CA016058|Ohio State University Comprehensive Cancer Center|460 W 10th Ave|Columbus|OH|43210
CA225520|Stephenson Cancer Center, University of Oklahoma|800 NE 10th St|Oklahoma City|OK|73104
CA069533|Knight Cancer Institute, Oregon Health and Science University|3181 SW Sam Jackson Park Rd|Portland|OR|97239
CA006927|Fox Chase Cancer Center|333 Cottman Ave|Philadelphia|PA|19111
CA016520|Abramson Cancer Center, University of Pennsylvania|3400 Civic Center Blvd|Philadelphia|PA|19104
CA056036|Sidney Kimmel Comprehensive Cancer Center, Jefferson|111 S 11th St|Philadelphia|PA|19107
CA047904|UPMC Hillman Cancer Center|5115 Centre Ave|Pittsburgh|PA|15232
CA013943|Roger Williams Cancer Center|825 Chalkstone Ave|Providence|RI|02908
CA138313|Hollings Cancer Center, Medical University of South Carolina|86 Jonathan Lucas St|Charleston|SC|29425
CA021765|St. Jude Children's Research Hospital|262 Danny Thomas Pl|Memphis|TN|38105
CA068485|Vanderbilt-Ingram Cancer Center|2220 Pierce Ave|Nashville|TN|37232
CA142543|Simmons Comprehensive Cancer Center, UT Southwestern|2201 Inwood Rd|Dallas|TX|75390
CA016672|MD Anderson Cancer Center, University of Texas|1515 Holcombe Blvd|Houston|TX|77030
CA125123|Duncan Comprehensive Cancer Center, Baylor College of Medicine|7200 Cambridge St|Houston|TX|77030
CA054174|Mays Cancer Center, UT Health San Antonio|7979 Wurzbach Rd|San Antonio|TX|78229
CA042014|Huntsman Cancer Institute, University of Utah|1950 Circle of Hope Dr|Salt Lake City|UT|84112
CA022435|Vermont Cancer Center, University of Vermont|111 Colchester Ave|Burlington|VT|05401
CA044579|University of Virginia Comprehensive Cancer Center|1240 Lee St|Charlottesville|VA|22903
CA016059|Massey Comprehensive Cancer Center, Virginia Commonwealth University|401 College St|Richmond|VA|23219
CA015704|Fred Hutchinson Cancer Center|825 Eastlake Ave E|Seattle|WA|98109
CA014520|Carbone Cancer Center, University of Wisconsin|600 Highland Ave|Madison|WI|53792"""


def main(source, target):
    d = pd.read_csv(source, dtype={"core": str})
    d = d[d.core.notna()].assign(grant=lambda x: x.core.str[3:], start=lambda x: pd.to_datetime(x.start, errors="coerce"), end=lambda x: pd.to_datetime(x.end, errors="coerce"))
    last = int(d.fy[d.fy <= 2026].max())
    rows = []
    for line in LIST.splitlines():
        grants, name, street, city, st, zip_code, *since = line.split("|")
        spans = []
        for g in grants.split():
            x = d[d.grant == g]
            begin = "" if x.fy.min() == 1985 else x.start.min().date().isoformat()
            # A grant with money in the newest two years goes on. An older one ends with its last budget period.
            end = "" if x.fy.max() >= last - 1 else max(x.end[x.fy == x.fy.max()].max().date().isoformat(), f"{x.fy.max()}-09-30")
            if spans and pd.Timestamp(begin) - pd.Timestamp(spans[-1][1]) < pd.Timedelta(730, "D"):
                spans[-1][1] = end
            else:
                spans.append([begin, end])
        if since:
            spans = [[since[0], ""]]
        for begin, end in spans:
            rows.append((name, begin, end, street, city, st, zip_code, grants.split()[-1]))
    out = pd.DataFrame(rows, columns=["name", "from", "to", "street", "city", "state", "zip", "grant"])
    out.to_csv(target, index=False)
    now = out[out.to == ""]
    print(len(out), "times of designation,", len(now), "places today,", now.grant.nunique(), "centers")
    print(out[(out.to != "") | (out["from"] > "1985")].sort_values("from")[["from", "to", "name"]].to_string(index=False))


if __name__ == "__main__":
    main(*sys.argv[1:3])
