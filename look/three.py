import requests, re
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io (mailto:omar.rosales@cuanschutz.edu)"
for d in """10.1111/j.1538-4632.1992.tb00261.x 10.1111/j.1538-4632.1995.tb00912.x 10.1111/j.2517-6161.1995.tb02031.x 10.2307/2347593 10.3390/rs13050922 10.1093/ej/ueaf134 10.1093/ej/ueag015 10.5281/zenodo.17294744 10.5281/zenodo.20558766 10.1016/j.scitotenv.2024.177059 10.1016/j.envint.2022.107495""".split():
    a = web.get(f"https://api.crossref.org/works/{d}", timeout=60)
    if a.ok:
        m = a.json()["message"]; print(d, "|", (m.get("title") or [""])[0], "|", ", ".join(x.get("family", "") for x in m.get("author", [])), "|", (m.get("container-title") or [""])[0], m.get("volume"), m.get("issue"), m.get("page"), m.get("issued", {}).get("date-parts"), "| updates", m.get("updated-by"))
    else:
        a = web.get(f"https://doi.org/{d}", timeout=60, headers={"Accept": "application/vnd.citationstyles.csl+json"}); print(d, a.status_code, a.text[:700].replace("\n", " ") if a.ok else "")
