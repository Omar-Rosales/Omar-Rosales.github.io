"""Asks the public archive of CDC's weekly FluView reports (Delphi Epidata) a few small questions, to see what it gives."""
import json
import urllib.request

BASE = "https://api.delphi.cmu.edu/epidata/fluview_clinical/"
for label, query in (("one old report", "regions=nat,ca,tx&epiweeks=202345-202352&issues=202401"), ("newest", "regions=nat,ca&epiweeks=202645-202652"),
                     ("lag 0", "regions=nat,ca&epiweeks=202401-202404&lag=0"), ("many places", "regions=nat,al,ak,az,ar,ca,co,ct,de,dc,fl,ga,hi,id,il,in,ia,ks,ky,la,me,md,ma,mi,mn,ms,mo,mt,ne,nv,nh,nj,nm,ny,nc,nd,oh,ok,or,pa,ri,sc,sd,tn,tx,ut,vt,va,wa,wv,wi,wy,pr&epiweeks=202345-202352&issues=202401")):
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE + "?" + query, headers={"User-Agent": "omar-rosales.github.io flu forecast lab"}), timeout=60) as r:
            limits = {k: v for k, v in r.headers.items() if "limit" in k.lower() or "retry" in k.lower()}
            body = json.loads(r.read().decode())
        rows = body.get("epidata") or []
        print(label, "| result", body.get("result"), body.get("message"), "| rows", len(rows), "| limits", limits)
        if rows:
            print("  first", {k: rows[0].get(k) for k in ("region", "epiweek", "issue", "lag", "total_specimens", "percent_positive", "percent_a", "percent_b")})
            print("  last ", {k: rows[-1].get(k) for k in ("region", "epiweek", "issue", "lag", "total_specimens", "percent_positive")})
            print("  places", sorted({x["region"] for x in rows})[:60])
    except Exception as error:
        print(label, "FAILED", repr(error)[:300])
