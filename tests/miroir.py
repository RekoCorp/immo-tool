"""Faux serveur qui imite les sources publiques, avec leurs vrais formats.

Données FICTIVES, réservées aux tests et à l'aperçu local :
    python tests/miroir.py   →  construit dist/ avec des données inventées
"""
import csv
import datetime as dt
import gzip
import http.server
import io
import json
import math
import os
import random
import re
import shutil
import statistics
import subprocess
import sys
import threading
from pathlib import Path
from urllib.parse import unquote

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "scripts"))
ENTETE = ("id_mutation,date_mutation,numero_disposition,nature_mutation,valeur_fonciere,adresse_numero,adresse_suffixe,"
          "adresse_nom_voie,adresse_code_voie,code_postal,code_commune,nom_commune,code_departement,ancien_code_commune,"
          "ancien_nom_commune,id_parcelle,ancien_id_parcelle,numero_volume,lot1_numero,lot1_surface_carrez,lot2_numero,"
          "lot2_surface_carrez,lot3_numero,lot3_surface_carrez,lot4_numero,lot4_surface_carrez,lot5_numero,lot5_surface_carrez,"
          "nombre_lots,code_type_local,type_local,surface_reelle_bati,nombre_pieces_principales,code_nature_culture,"
          "nature_culture,code_nature_culture_speciale,nature_culture_speciale,surface_terrain,longitude,latitude").split(",")
COMMUNES = [("69381", "Lyon 1er Arrondissement", "69001", 29000, 45.770, 4.829, 4900, 0, True),
            ("69383", "Lyon 3e Arrondissement", "69003", 102000, 45.757, 4.855, 4400, 0, True),
            ("69266", "Villeurbanne", "69100", 160000, 45.771, 4.889, 3500, 4300, False),
            ("42218", "Saint-Étienne", "42000", 172000, 45.434, 4.390, 1250, 1900, False),
            ("87085", "Limoges", "87000", 130000, 45.835, 1.262, 1600, 1850, False),
            ("49007", "Angers", "49000", 157000, 47.471, -0.552, 3100, 3500, False),
            ("29019", "Brest", "29200", 140000, 48.390, -4.486, 2150, 2700, False),
            ("21231", "Dijon", "21000", 161000, 47.323, 5.040, 2650, 3000, False),
            ("26190", "Marsanne", "26740", 1300, 44.645, 4.876, 0, 2100, False),
            ("67482", "Strasbourg", "67000", 291000, 48.573, 7.752, 0, 0, False)]


def rang(**k):
    return [str(k.get(c, "")) for c in ENTETE]


def dvf(annee: int) -> bytes:
    al = random.Random(annee)
    f = io.StringIO()
    f.write(",".join(ENTETE) + "\n")
    niveau = {2021: .97, 2022: 1.02, 2023: 1.0, 2024: .96, 2025: .98}[annee]
    n = 0
    for code, nom, cp, pop, lat, lon, pa, pm, _ in COMMUNES:
        for type_, base in (("Appartement", pa), ("Maison", pm)):
            nb = 0 if not base else 4 if pop < 5000 else 420
            for _ in range(nb):
                n += 1
                s = al.randint(20, 95) if type_ == "Appartement" else al.randint(70, 160)
                pieces = max(1, round(s / 22))
                prix = round(s * base * niveau * al.lognormvariate(0, .16) * (1.12 if s < 35 else 1))
                com = dict(id_mutation=f"{annee}-{n}", date_mutation=f"{annee}-{al.randint(1, 12):02d}-{al.randint(1, 28):02d}",
                           nature_mutation="Vente", valeur_fonciere=prix, adresse_nom_voie=al.choice(["RUE DES LILAS", "AV DE LA GARE", "RUE VICTOR HUGO"]),
                           code_commune=code, nom_commune=nom, code_departement=code[:2], id_parcelle=f"{code}000AB{n:04d}",
                           longitude=round(lon + al.gauss(0, .012), 6), latitude=round(lat + al.gauss(0, .008), 6))
                loc = dict(type_local=type_, surface_reelle_bati=s, nombre_pieces_principales=pieces)
                f.write(",".join(rang(**com, **loc, code_nature_culture="S" if type_ == "Maison" else "", surface_terrain=300 if type_ == "Maison" else "")) + "\n")
                f.write(",".join(rang(**com, type_local="Dépendance")) + "\n")
                if type_ == "Maison":   # même maison répétée pour le jardin
                    f.write(",".join(rang(**com, **loc, code_nature_culture="J", surface_terrain=200)) + "\n")
        for _ in range(60 if pa else 0):          # garages vendus seuls
            n += 1
            f.write(",".join(rang(id_mutation=f"{annee}-{n}", date_mutation=f"{annee}-{al.randint(1, 12):02d}-{al.randint(1, 28):02d}", nature_mutation="Vente",
                    valeur_fonciere=round(pa * 5 * al.lognormvariate(0, .25)), adresse_nom_voie="RUE DES LILAS", code_commune=code, code_departement=code[:2], id_parcelle=f"{code}000AC{n:04d}",
                    type_local="Dépendance", lot1_numero=n, nombre_lots=1, longitude=round(lon + al.gauss(0, .012), 6), latitude=round(lat + al.gauss(0, .008), 6))) + "\n")
    return gzip.compress(f.getvalue().encode())


def loyers(fact):
    out = ["id_zone;INSEE_C;LIBGEO;EPCI;DEP;REG;loypredm2;lwr.IPm2;upr.IPm2;TYPPRED;nbobs_com;nbobs_mail;R2_adj"]
    for code, nom, _, pop, *_r in COMMUNES:
        v = {"69381": 17.9, "69383": 16.8, "69266": 14.9, "42218": 9.4, "87085": 10.1, "49007": 13.6, "29019": 11.6, "21231": 13.4}.get(code, 9.8) * fact
        out.append(f'1;{code};{nom};1;{code[:2]};1;{str(round(v, 6)).replace(".", ",")};8,1;12,1;{"commune" if pop > 5000 else "maille"};50;500;0,8')
    return "\n".join(out).encode("cp1252")


def etat(a, _m=1):
    return round(8 + (a - 1970) * .7 if a < 1981 else max(.1, 15.7 - (a - 1981) * .39) if a < 2022 else 1.7 + (a - 2022) * .7, 2)


def xls(feuilles) -> bytes:
    import xlwt
    w = xlwt.Workbook()
    for i, lignes in enumerate(feuilles):
        f = w.add_sheet(f"f{i}")
        for y, l in enumerate(lignes):
            for x, v in enumerate(l):
                if v != "":
                    f.write(y, x, v)
    b = io.BytesIO()
    w.save(b)
    return b.getvalue()


def reponse(chemin: str):
    c = unquote(chemin)
    if "melodi" in c:
        o = [{"dimensions": {"GEO": f"2026-COM-{k}", "TIME_PERIOD": "2023", "FILOSOFI_MEASURE": "MED_SL"}, "measures": {"OBS_VALUE_NIVEAU": {"value": v} if v else {}}}
             for k, v in {"21231": 25140.0, "69123": 26500.0, "69266": 22900.0, "42218": 20900.0, "87085": 21600.0, "49007": 23100.0, "29019": 24100.0, "26190": None}.items()]
        page = 2 if c.endswith("page=2") else 1
        return json.dumps({"observations": o[:4] if page == 1 else o[4:], "paging": {"next": "x"} if page == 1 else {}}).encode()
    if "DF_HOUSE_PRICES" in c:
        return ("REF_AREA,FREQ,MEASURE,UNIT_MEASURE,TIME_PERIOD,OBS_VALUE\n" + "\n".join(
            f"FRA,Q,{m},PT,{a}-Q{t},{base + 25 * math.sin((a - 1970) / 9):.4f}" for m, base in (("HPI_RPI_AVG", 110), ("HPI_YDH_AVG", 95))
            for a in range(1975, 2027) for t in range(1, 5) if (a, t) <= (2026, 3))).encode()
    if "demandes-de-valeurs-foncieres-geolocalisees" in c:
        t = [f"DVF {a}" for a in range(2021, 2026)] + ["DVF juillet 2021 - juin 2026 - fichier unique"]
        return json.dumps({"resources": [{"title": x, "format": "csv.gz", "url": f"https://static.test/dvf-{x[4:8]}.csv.gz"} for x in t]}).encode()
    if m := re.search(r"dvf-(20\d\d)\.csv\.gz", c):
        return dvf(int(m.group(1)))
    if "statistiques-dvf" in c:
        return json.dumps({"resources": [{"title": "Statistiques totales DVF", "format": "csv", "last_modified": "2026-10-21T10:00", "url": "https://static.test/etalab.csv"}]}).encode()
    if c.endswith("etalab.csv"):
        import construire_donnees as P
        vs = {}
        for a in range(2021, 2026):
            for code, t, v in P.ventes_de(csv.DictReader(io.StringIO(gzip.decompress(dvf(a)).decode()))):
                vs.setdefault(code, {"app": [], "mai": [], "gar": []})[t].append(v[1] / v[2])
        f = lambda l: f"{len(l)},0,{statistics.median(l):.0f}" if l else ",,"  # noqa: E731
        return ("code_geo,echelle_geo,nb_ventes_whole_appartement,x,med_prix_m2_whole_appartement,nb_ventes_whole_maison,y,med_prix_m2_whole_maison\n"
                + "\n".join(f"{k},commune,{f(v['app'])},{f(v['mai'])}" for k, v in vs.items())).encode()
    if "stats.bis.org" in c:
        reel = ".R.628" in c
        niv = lambda x: 60 + 65 / (1 + math.exp(-(x - 2006) / 3)) - (5 if x > 2023.25 else 0) if x >= 1996.25 else 62.4 * 1.055 ** (x - 1996)  # noqa: E731
        return ("FREQ,TIME_PERIOD,OBS_VALUE\n" + "\n".join(f"Q,{a}-Q{t},{niv(a + t / 4) / ((1.035 ** (a + t / 4 - 2010)) if reel else 1):.4f}"
                for a in range(1970, 2027) for t in range(1, 5) if (a, t) <= (2026, 2))).encode()
    if "sdmx.oecd.org" in c:
        return ("TIME_PERIOD,OBS_VALUE\n" + "\n".join(f"{a}-{m:02d},{etat(a):.4f}" for a in range(1960, 2027) for m in range(1, 13) if (a, m) <= (2026, 11))).encode()
    if "a1048.html" in c:
        return b'<a href="IMG/xls/valeur-immobilier-depuis-1800_clex.xls">x</a>'
    if "valeur-immobilier-depuis-1800" in c:
        an = [float(a) for a in range(1965, 2026)]
        return xls([[["Séries"]] + [["Série", "Series", ""] + an]
                    + [["Indice des prix à la consommation (€, base 2000)", "", ""] + [round(1.035 ** (a - 2000), 4) for a in an],
                       ["Revenu disponible des ménages (milliards d'€)", "", ""] + [round(850 * 1.033 ** (a - 2000), 1) for a in an],
                       ["Nombre de ménages (y compris DOM) (milliers)", "", ""] + [24000 + 310 * (a - 2000) for a in an],
                       ["Indice du prix des logements, France (€, base 2000)", "", ""] + [round(1.045 ** (a - 2000), 4) for a in an],
                       ["Nombre de transactions de logements anciens", "", ""] + [700000.0 + 4000 * (a - 1965) for a in an],
                       ["Durée des prêts pour l'achat d'une résidence principale dans l'ancien (années)", "", ""] + [round(13 + (a - 1965) / 6, 2) for a in an]]])
    if "nombre-vente-maison-appartement-ancien" in c:
        base, l = dt.date(1899, 12, 30), [["", "Fin", "", "En milliers"]]
        for a in range(2000, 2030):
            for m in range(1, 13):
                f = (dt.date(a + m // 12, m % 12 + 1, 1) - dt.timedelta(days=1) - base).days
                l.append(["", float(f), float(f), 700.0 + 4 * (a - 1965) + m / 12 if (a, m) <= (2026, 10) else ""])
        return xls([[["Liens"]], l])
    if "geo.api.gouv.fr" in c:
        arr = "arrondissement" in c
        l = [dict(nom=n, code=k, codesPostaux=[cp], population=p, codeDepartement=k[:2],
                  centre=dict(type="Point", coordinates=[lo, la])) for k, n, cp, p, la, lo, _, _, a in COMMUNES if a == arr]
        if not arr:
            l.append(dict(nom="Lyon", code="69123", codesPostaux=["69001", "69003"], population=519127, codeDepartement="69",
                          centre=dict(type="Point", coordinates=[4.8351, 45.758])))
        return json.dumps(l).encode()
    if "dannonce-par-commune-en-2025" in c:
        t = {"Indicateurs de loyer appartement": "a", "Indicateur de loyer appartement de 1 ou 2 pièces": "p",
             "Indicateur de loyer appartement de 3 pièces ou plus": "g", "Indicateurs de loyer maison": "m"}
        return json.dumps({"resources": [{"title": k, "format": "csv", "url": f"https://static.test/loyers-{v}.csv"} for k, v in t.items()]}).encode()
    if m := re.search(r"loyers-(\w)\.csv", c):
        return loyers({"a": 1, "p": 1.12, "g": .9, "m": .82}[m.group(1)])
    if "61816c6e" in c:
        return json.dumps({"resources": [{"title": "LOVAC xlsx", "format": "xlsx", "url": ""}, {"title": "Lovac_opendata_Communes.csv", "format": "csv", "url": "https://static.test/lovac.csv"}]}).encode()
    if c.endswith("lovac.csv"):
        v = {"42218": 7.9, "87085": 5.6, "69381": 1.6, "69383": 1.2, "69266": 1.5, "49007": 1.2, "29019": 2.3, "21231": 1.4}
        return ("CODGEO_26;LIBGEO_26;pp_vacant_26;pp_vacant_plus_2ans_26;ff_pp_total_25;pp_vacant_25;pp_vacant_plus_2ans_25;ff_pp_total_24\n"
                + "\n".join(f"{k};x;900;{round(x * 100)};10 000;1;1;1" for k, x in v.items()) + "\n26190;x;16;s;361;s;s;358").encode()
    if "65671587" in c:
        return json.dumps({"resources": [{"title": "Liste ensemble des communes - Zonage ABC en vigueur 26 juin 2026.csv", "format": "csv", "url": "https://static.test/abc.csv"}]}).encode()
    if c.endswith("abc.csv"):
        z = {"69123": "A", "69266": "A", "42218": "B2", "87085": "B2", "49007": "B1", "29019": "B1", "21231": "B1", "26190": "C", "67482": "A"}
        return ("CODGEO;Département;LIBGEO;Zonage en vigueur\n" + "\n".join(f"{k};{k[:2]};x;{v}" for k, v in z.items())).encode()
    if "657c88da" in c:
        return json.dumps({"resources": [{"title": "Zonage TLV", "format": "csv", "last_modified": "2025-12-30T09:48", "url": "https://static.test/tlv.csv"}]}).encode()
    if c.endswith("tlv.csv"):
        tendues = ["69123", "69266", "29019"] + [f"9{i:04d}" for i in range(900)]
        return ("CODGEO25,LIBGEO,Zonage TLV 2013,Zonage TLV post décret 22/12/2025\n" + "\n".join(f"{k},x,TLV,{'1. Tendue' if k in tendues else '3. Non tendue'}" for k in tendues + ["21231"])).encode()
    if c.endswith("baremes.csv"):
        o = ["commune,insee_code,secteur_id,label,rooms,epoch,furnished,dwelling_type,ref_minore,ref_median,ref_majore,valid_from,valid_to"]
        for k in range(1, 10):
            for p in range(1, 5):
                for i, ep in enumerate(("<1946", "1946-1970", "1971-1990", ">1990")):
                    for m in (0, 1):
                        r = 19 - 2 * p + i * .5 + 2 * m
                        o.append(f"Lyon {k},6938{k},6938{k}01,Lyon {k} zone 1,{p},{ep},{'true' if m else 'false'},,{r * .7:.1f},{r:.1f},{r * 1.2:.2f},2025-11-01,2099-10-31")
        return "\n".join(o).encode()
    if c.endswith("zones.geojson"):
        carre = lambda lo, la: [[[lo - .02, la - .02], [lo + .02, la - .02], [lo + .02, la + .02], [lo - .02, la + .02], [lo - .02, la - .02]]]  # noqa: E731
        return json.dumps({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {"insee_code": f"6938{k}", "secteur_id": f"6938{k}01", "label": f"Lyon {k} zone 1"},
                           "geometry": {"type": "Polygon", "coordinates": carre(4.829 if k == 1 else 4.855, 45.770 if k == 1 else 45.757)}} for k in range(1, 10)]}).encode()
    if "001515333" in c:
        return "".join(f'<Obs TIME_PERIOD="{a}-Q{t}" OBS_VALUE="{117 * 1.013 ** (a + t / 4 - 2008):.2f}"/>' for a in range(2008, 2027) for t in range(1, 5) if (a, t) <= (2026, 3)).encode()
    if "/ECB/YC/" in c:
        j = [dt.date(2026, 12, 22) - dt.timedelta(days=i) for i in range(500, -1, -1)]
        j = [x for x in j if x.weekday() < 5]
        return json.dumps({"series": {"docs": [{"period": [x.isoformat() for x in j], "value": [round(3 + i * .001, 3) for i in range(len(j))]}]}}).encode()
    if "exports/csv" in c:
        return b"insee_com;taux_global_tfb;taux_plein_teom\n69123;32.82;5.19\n69266;37.1;5\n42218;43.4;9\n87085;45.2;9\n49007;53.9;9\n29019;47.7;9"
    if "fiscalite-locale" in c:
        return b'{"results":[{"exercice":"2025"}]}'
    if "bdm.insee.fr" in c:
        x = ""
        for zone in ("FM", "PR", "D75", "R84", "R93", "A_69123"):
            for i, k in enumerate(("IPLA_E", "IPLA_A", "IPLA_M")):
                obs = "".join(f'<Obs TIME_PERIOD="{a}-Q{t}" OBS_VALUE="{60 + 65 / (1 + math.exp(-(a + t / 4 - 2006) / 3)) - (5 if (a, t) > (2023, 1) else 0) + i * .3:.1f}" OBS_STATUS="A"/>'
                              for a in range(1996, 2027) for t in range(1, 5) if (a, t) <= (2026, 3))
                x += f'<Series REF_AREA="{zone}" CORRECTION="CVS" INDICATEUR="{k}" IDBANK="1">{obs}</Series><Series REF_AREA="{zone}" CORRECTION="BRUT" INDICATEUR="{k}" IDBANK="2"></Series>'
        return x.encode()
    if "api.db.nomics.world" in c:
        debut = 1986 if "/IRS/" in c else 2017 if c.endswith(".P?observations=1&metadata=0") else 2003
        p = [(a, m) for a in range(debut, 2027) for m in range(1, 13) if (a, m) <= (2026, 10)]
        taux = lambda a, m: round(4.5 - 3.4 * min(1, max(0, (a - 2008) / 13)) if a < 2022 else min(3.6, 1.1 + (a - 2022) * 1.5 + m * .1) if a < 2024 else 3.1 + (a - 2025) * .25 + m * .01, 2)  # noqa: E731
        val = etat if "/IRS/" in c else (lambda a, m: 9000 + 300 * (a - 2017) + 50 * m) if ".A.B.A." in c else taux
        return json.dumps({"series": {"docs": [{"period": [f"{a}-{m:02d}" for a, m in p], "value": [val(a, m) for a, m in p]}]}}).encode()
    if "taux-dusure-2026-q4" in c:
        r = [("Prêts à taux fixe d&#039;une durée inférieure à 10 ans", "3,07", "4,09"), ("Prêts à taux fixe d'une durée comprise entre 10 ans et moins de 20 ans", "3,51", "4,68"),
             ("Prêts à taux fixe d'une durée de 20 ans et plus", "4,05", "5,40"), ("Prêts à taux fixe d'une durée de 20 ans et plus", "4,37", "5,83")]
        return ("<li>« Prêts à taux fixe d'une durée de 20 ans et plus »</li><table>" + "".join(f"<tr><td>{a}</td>\n<td>{b}</td><td>{d}</td></tr>" for a, b, d in r) + "</table>").encode()
    return None


class Gestion(http.server.BaseHTTPRequestHandler):
    def do_GET(self):                               # noqa: N802
        r = reponse(self.path)
        self.send_response(200 if r is not None else 404)
        self.end_headers()
        self.wfile.write(r or b"")

    def log_message(self, *_):
        pass


def lancer():
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Gestion)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    os.environ["IMMO_MIROIR"] = f"http://127.0.0.1:{s.server_port}"
    os.environ["IMMO_MIN_VENTES"] = "100"
    os.environ["IMMO_MIN_REVENUS"] = "5"
    return s


if __name__ == "__main__":
    lancer()
    d = RACINE / "dist"
    shutil.rmtree(d, ignore_errors=True)
    shutil.copytree(RACINE / "site", d)
    subprocess.run([sys.executable, RACINE / "scripts/construire_donnees.py", "--sortie", d / "data", "--cache", RACINE / ".cache-test", "--dvf", RACINE / ".cache-test/dvf"], check=True)
    print("Aperçu avec données FICTIVES :  python -m http.server -d dist 8000")
