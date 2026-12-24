#!/usr/bin/env python3
"""Construit les données du site à partir des sources publiques gratuites.

Aucune clé d'API. Une seule dépendance, xlrd, pour les fichiers .xls de l'IGEDD.
    python scripts/construire_donnees.py --sortie dist/data --cache secours

Règle de fiabilité : si DVF (les prix) échoue, le script s'arrête et le site
reste sur sa version précédente. Si une source secondaire échoue, la dernière
copie connue est réutilisée et signalée comme telle sur le site.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import gzip
import hashlib
import io
import itertools
import json
import math
import os
import re
import shutil
import statistics
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

JEU_DVF = "demandes-de-valeurs-foncieres-geolocalisees"
GEO = "https://geo.api.gouv.fr/communes?fields=nom,code,codesPostaux,population,centre,codeDepartement"
DATAGOUV = "https://www.data.gouv.fr/api/1/datasets/"
FISCAL = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/fiscalite-locale-des-particuliers/"
INSEE = "https://bdm.insee.fr/series/sdmx/data/IPLA-IPLNA-2015?startPeriod=1996-Q1"
# Zones pour lesquelles l'INSEE publie un indice local, utilisées pour actualiser les ventes passées.
ZONES_INSEE = {"FM", "PR", "D75", "D77", "D78", "D91", "D92", "D93", "D94", "D95", "R32", "R84", "R93", "A_69123", "FR-D976"}
# P = nouveaux prêts purs. N, plus ancienne, inclut les renégociations et sous-estime le taux d'un achat.
SERIE_TAUX = "M.FR.B.A2C.A.R.A.2250.EUR.P"
SERIE_TAUX_ANCIENNE = "M.FR.B.A2C.A.R.A.2250.EUR.N"
SERIE_PRODUCTION = "M.FR.B.A2C.A.B.A.2250.EUR.P"
BRI = "https://stats.bis.org/api/v2/data/dataflow/BIS/WS_SPP/1.0/Q.FR.{}.628?format=csv"
OCDE = ("https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_FINMARK,4.0/"
        "FRA.M.IRLT.PA.....?startPeriod=1960-01&format=csvfile")
OCDE_VALEUR = ("https://sdmx.oecd.org/public/rest/data/OECD.ECO.MPD,DSD_AN_HOUSE_PRICES@DF_HOUSE_PRICES,1.0/"
               "FRA.Q.HPI_RPI_AVG+HPI_YDH_AVG.?startPeriod=1970-Q1&format=csvfile")
REVENUS = "https://api.insee.fr/melodi/data/DS_FILOSOFI_CC?GEO=COM&FILOSOFI_MEASURE=MED_SL&maxResult=10000&page={}"
IGEDD = "https://www.igedd.developpement-durable.gouv.fr/"
VENTES_12 = "https://www.cgedd.fr/nombre-vente-maison-appartement-ancien.xls"
IRL = "https://bdm.insee.fr/series/sdmx/data/SERIES_BDM/001515333?startPeriod=2008-Q1"
ENCADREMENT = "https://raw.githubusercontent.com/barany852/encadrement-loyers-open/main/data/"
USURE = "https://www.banque-france.fr/fr/publications-et-statistiques/statistiques/taux-dusure-{a}-q{t}"

# Bornes larges : elles écartent les erreurs de saisie, pas les biens atypiques.
PM2_MIN, PM2_MAX = 200, 30000
GARAGE_MIN, GARAGE_MAX = 2000, 150000   # vente d'un garage ou d'un parking seul
TYPES = ("app", "mai", "gar")
MAX_VENTES = 6000          # par commune et par type, les plus récentes
MIN_MOIS, MIN_TRIM, MIN_AN = 15, 8, 5   # ventes minimales pour publier une médiane
VILLES_A_ARRONDISSEMENTS = ("75056", "69123", "13055")


def arrondissement_vers_ville(code: str) -> str | None:
    if "75101" <= code <= "75120":
        return "75056"
    if "69381" <= code <= "69389":
        return "69123"
    if "13201" <= code <= "13216":
        return "13055"
    return None


# ---------------------------------------------------------------- réseau
def _url(url: str) -> str:
    """Redirige vers un miroir local pendant les tests."""
    miroir = os.environ.get("IMMO_MIROIR")
    return url.replace("https://", miroir.rstrip("/") + "/") if miroir else url


def ouvrir(url: str, essais: int = 4):
    for i in range(essais):
        try:
            req = urllib.request.Request(_url(url), headers={
                "User-Agent": "immo-tool/1.0 (open data immobilier)",
                "Accept-Language": "fr", **({"Accept": "application/json"} if "/melodi/" in url else {})})
            return urllib.request.urlopen(req, timeout=120)
        except Exception as e:                      # noqa: BLE001
            code = getattr(e, "code", None)
            if i == essais - 1 or code in (400, 401, 403, 404):
                raise
            time.sleep(0 if os.environ.get("IMMO_MIROIR") else 5 * 2 ** i)


def lire(url: str) -> bytes:
    with ouvrir(url) as r:
        return r.read()


def telecharger(url: str, cible: Path) -> None:
    with ouvrir(url) as r, open(cible, "wb") as f:
        shutil.copyfileobj(r, f, 1 << 20)


def lignes_csv(brut: bytes) -> list[dict]:
    try:
        texte = brut.decode("utf-8-sig")
    except UnicodeDecodeError:
        texte = brut.decode("cp1252")
    entete = texte.split("\n", 1)[0]
    sep = max(";,\t|", key=entete.count)
    return list(csv.DictReader(io.StringIO(texte), delimiter=sep))


def nombre(v) -> float | None:
    if v is None:
        return None
    v = str(v).replace("\u202f", "").replace("\xa0", "").replace(" ", "").replace(",", ".")
    try:
        return float(v)
    except ValueError:
        return None


# ---------------------------------------------------------------- DVF
def ventes_de(lignes):
    """Transforme les lignes DVF en ventes exploitables.

    Une mutation DVF occupe plusieurs lignes (lots, dépendances, natures de
    culture) qui répètent toutes le prix TOTAL. Diviser ligne à ligne donne des
    prix au m² faux. On ne garde que les ventes d'un seul logement.
    """
    for _, groupe in itertools.groupby(lignes, key=lambda r: r["id_mutation"]):
        rangs = list(groupe)
        if any(r["nature_mutation"] != "Vente" for r in rangs):
            continue
        prix = {r["valeur_fonciere"] for r in rangs if r["valeur_fonciere"]}
        if len(prix) != 1:
            continue
        if any(r["type_local"].startswith("Local industriel") for r in rangs):
            continue
        logements = {}
        terrain_par_parcelle: dict = defaultdict(dict)
        for r in rangs:
            if r["type_local"] in ("Appartement", "Maison"):
                cle = (r["id_parcelle"], r["type_local"], r["surface_reelle_bati"],
                       r["nombre_pieces_principales"], r["lot1_numero"])
                logements.setdefault(cle, r)
            t = nombre(r["surface_terrain"])
            if t:
                nature = (r["code_nature_culture"], r.get("code_nature_culture_speciale", ""))
                terrain_par_parcelle[r["id_parcelle"]][nature] = t
        if not logements:
            # Garage, parking ou box vendu seul. DVF range aussi quelques caves sous « Dépendance » : on ne peut pas les distinguer.
            lots = {(r["id_parcelle"], r["lot1_numero"]) for r in rangs if r["type_local"] == "Dépendance"}
            p, r = nombre(next(iter(prix))), rangs[0]
            if len(lots) != 1 or any(x["type_local"] not in ("Dépendance", "") or nombre(x["surface_terrain"]) for x in rangs) \
                    or any((nombre(x["nombre_lots"]) or 0) > 1 for x in rangs) or not p or not GARAGE_MIN <= p <= GARAGE_MAX:
                continue
            lat, lon = nombre(r["latitude"]), nombre(r["longitude"])
            # Surface fixée à 1 : « prix au m² » vaut alors prix du garage, et tous les calculs restent communs.
            yield r["code_commune"], "gar", (r["date_mutation"], round(p), 1, 0, 0, round(lat, 5) if lat else None, round(lon, 5) if lon else None, sys.intern(r["adresse_nom_voie"].title()))
            continue
        if len(logements) != 1:
            continue
        r = next(iter(logements.values()))
        p, s = nombre(next(iter(prix))), nombre(r["surface_reelle_bati"])
        if not p or not s or s < 9 or p < 5000 or not PM2_MIN <= p / s <= PM2_MAX:
            continue
        type_ = "app" if r["type_local"] == "Appartement" else "mai"
        terrain = sum(sum(n.values()) for n in terrain_par_parcelle.values()) if type_ == "mai" else 0
        lat, lon = nombre(r["latitude"]), nombre(r["longitude"])
        yield r["code_commune"], type_, (
            r["date_mutation"], round(p), round(s),
            int(nombre(r["nombre_pieces_principales"]) or 0), round(terrain),
            round(lat, 5) if lat else None, round(lon, 5) if lon else None,
            # Rue sans numéro : assez pour se repérer, sans exposer un vendeur.
            sys.intern(r["adresse_nom_voie"].title()))


def fichiers_dvf() -> list[dict]:
    """Fichiers annuels et semestriels de l'édition en cours, trouvés dans le catalogue officiel."""
    res = [r for r in ressources(JEU_DVF) if re.fullmatch(r"DVF 20\d\d( \(.*semestre\))?", r["title"].strip())]
    if len(res) < 5:
        raise RuntimeError(f"DVF : {len(res)} fichiers trouvés, catalogue modifié ?")
    return sorted(res, key=lambda r: r["title"])


def signature_dvf() -> str:
    return hashlib.sha256("".join(r["url"] for r in fichiers_dvf()).encode()).hexdigest()[:16]


def charger_dvf(dossier: Path) -> tuple[dict, list[str]]:
    ventes: dict = defaultdict(lambda: {t: [] for t in TYPES})
    total, annees = 0, set()
    dossier.mkdir(parents=True, exist_ok=True)
    for r in fichiers_dvf():
        f = dossier / hashlib.sha256(r["url"].encode()).hexdigest()[:16]
        if not f.exists():
            telecharger(r["url"], f.with_suffix(".partiel"))
            f.with_suffix(".partiel").rename(f)
        n = 0
        with gzip.open(f, "rt", encoding="utf-8", newline="") as flux:
            for code, type_, v in ventes_de(csv.DictReader(flux)):
                ventes[code][type_].append(v)
                ville = arrondissement_vers_ville(code)
                if ville:
                    ventes[ville][type_].append(v)
                annees.add(v[0][:4])
                n += type_ != "gar"
        total += n
        print(f"  {r['title']} : {n:,} ventes retenues", flush=True)
    mini = int(os.environ.get("IMMO_MIN_VENTES", 3_000_000))
    if total < mini:
        raise RuntimeError(f"DVF : {total} ventes seulement (minimum {mini}), données suspectes")
    return ventes, sorted(annees)


# ---------------------------------------------------------------- statistiques
def trimestre(d: str) -> str:
    return f"{d[:4]}-T{(int(d[5:7]) + 2) // 3}"


def series(vs: list) -> dict:
    """Médianes €/m² par mois, trimestre et année, seulement si l'effectif suffit."""
    sortie = {}
    for nom, cle, mini in (("m", lambda d: d[:7], MIN_MOIS), ("t", trimestre, MIN_TRIM),
                           ("a", lambda d: d[:4], MIN_AN)):
        g = defaultdict(list)
        for v in vs:
            g[cle(v[0])].append(v[1] / v[2])
        sortie[nom] = [[k, round(statistics.median(x)), len(x)]
                       for k, x in sorted(g.items()) if len(x) >= mini]
    return sortie


def moins_mois(d: str, n: int) -> str:
    a, m = int(d[:4]), int(d[5:7]) - n
    while m <= 0:
        a, m = a - 1, m + 12
    return f"{a}-{m:02d}-{d[8:10]}"


def resume(vs: list, fin: str) -> dict:
    """Médiane des 12 derniers mois, évolution sur 1 an et depuis le début."""
    d1, d2 = moins_mois(fin, 12), moins_mois(fin, 24)
    r = [v[1] / v[2] for v in vs if v[0] > d1]
    p = [v[1] / v[2] for v in vs if d2 < v[0] <= d1]
    premiere = min((v[0] for v in vs), default=fin)
    d0 = moins_mois(premiere, -12) if premiere else fin
    o = [v[1] / v[2] for v in vs if v[0] < d0]
    med = statistics.median
    evol = lambda x, y, n: round(100 * (med(x) / med(y) - 1), 1) if min(len(x), len(y)) >= n else None  # noqa: E731
    return {"pm2": round(med(r)) if len(r) >= MIN_AN else None, "n": len(r), "np": len(p),
            "e1": evol(r, p, 20), "e5": evol(r, o, 20) if d0 < d1 else None}


def quantiles(l: list, pas: int) -> list:
    """Répartition des prix : une valeur tous les `pas` pour cent, sans les extrêmes."""
    return [round(x) for x in statistics.quantiles(l, n=100 // pas, method="inclusive")]


TAILLES = ((0, 30), (30, 50), (50, 80), (80, 120), (120, 10_000))


def chasse(vs: list, fin: str) -> dict | None:
    """À quels prix se vend-on vraiment depuis deux ans, par taille et par secteur ?"""
    d = moins_mois(fin, 24)
    vs = [v for v in vs if v[0] > d]
    if len(vs) < 40:
        return None
    pm2 = lambda l: [v[1] / v[2] for v in l]  # noqa: E731
    tailles = []
    for a, b in TAILLES:
        l = [v for v in vs if a <= v[2] < b]
        if len(l) >= 20:
            tailles.append([a, b if b < 10_000 else None, len(l), quantiles(pm2(l), 10)])
    mailles = defaultdict(list)
    for v in vs:
        if v[5]:
            mailles[(round(v[5] / .0045), round(v[6] / .0045 * math.cos(math.radians(v[5]))))].append(v)
    secteurs = []
    for l in sorted(mailles.values(), key=len, reverse=True)[:40]:
        if len(l) < 20:
            break
        rues = Counter(v[7] for v in l if v[7]).most_common(2)
        secteurs.append([", ".join(r for r, _ in rues), round(statistics.fmean(v[5] for v in l), 4), round(statistics.fmean(v[6] for v in l), 4), len(l), quantiles(pm2(l), 10)])
    return {"n": len(vs), "q": quantiles(pm2(vs), 5), "tailles": tailles, "secteurs": secteurs}


def surcote_studio(vs: list, fin: str) -> int | None:
    """Prix au m² des appartements de moins de 30 m², pour 100 dans l'ensemble de la ville, depuis deux ans."""
    d = moins_mois(fin, 24)
    tous = [v[1] / v[2] for v in vs if v[0] > d]
    petits = [v[1] / v[2] for v in vs if v[0] > d and v[2] < 30]
    return round(100 * statistics.median(petits) / statistics.median(tous)) if len(petits) >= 20 else None


# ---------------------------------------------------------------- sources secondaires
def ressources(jeu: str) -> list[dict]:
    return json.loads(lire(f"{DATAGOUV}{jeu}/"))["resources"]


def source_loyers() -> dict:
    an = dt.date.today().year
    for a in range(an, an - 4, -1):
        try:
            res = ressources(f"carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-{a}")
            break
        except Exception:                           # noqa: BLE001
            continue
    else:
        raise RuntimeError("aucun millésime de la carte des loyers")
    out: dict = defaultdict(dict)
    vus = set()
    for r in res:
        if r["format"] != "csv":
            continue
        t = r["title"].lower()
        cle = ("m" if "maison" in t else "p" if "1 ou 2" in t else "g" if "3 pi" in t
               else "a" if "appartement" in t else None)
        if not cle:
            continue
        vus.add(cle)
        for l in lignes_csv(lire(r["url"])):
            v = nombre(l["loypredm2"])
            if v:
                out[l["INSEE_C"].zfill(5)][cle] = round(v, 1)
                if cle == "a":
                    out[l["INSEE_C"].zfill(5)]["f"] = int(l["TYPPRED"] == "commune")
    if not {"a", "m"} <= vus:
        raise RuntimeError(f"carte des loyers incomplète : {vus}")
    return {"date": str(a), "v": out}


def source_vacance() -> dict:
    r = next(r for r in ressources("61816c6e23197bb34835228e")
             if r["format"] == "csv" and "communes" in r["title"].lower())
    ls = lignes_csv(lire(r["url"]))
    cols = ls[0].keys()
    dernier = lambda motif: max((m.group(1), c) for c in cols if (m := re.fullmatch(motif, c)))  # noqa: E731
    an, longue = dernier(r"pp_vacant_plus_2ans_(\d\d)")
    _, total = dernier(r"ff_pp_total_(\d\d)")
    _, code = dernier(r"CODGEO_(\d\d)")
    out = {}
    for l in ls:
        v, t = nombre(l[longue]), nombre(l[total])
        if v is not None and t:
            out[l[code].zfill(5)] = round(100 * v / t, 1)
    return {"date": f"20{an}", "v": out}


def source_zonage() -> dict:
    r = next(r for r in ressources("656715871172d08f8f680063")
             if r["format"] == "csv" and "ensemble des communes" in r["title"].lower())
    ls = lignes_csv(lire(r["url"]))
    zones = {"ABIS": "A bis", "A": "A", "B1": "B1", "B2": "B2", "C": "C"}
    net = lambda v: (v or "").upper().replace(" ", "").replace("ZONE", "")  # noqa: E731
    ech = ls[:300]
    # Les intitulés changent d'un arrêté à l'autre : on reconnaît les colonnes à leur contenu.
    part = lambda c, f: sum(bool(f(l.get(c))) for l in ech) / len(ech)  # noqa: E731
    cols = [c for c in ls[0] if c]
    cc = max(cols, key=lambda c: part(c, lambda v: re.fullmatch(r"\d[\dAB]?\d{3}", v or "")) + 0.1 * ("insee" in c.lower() or "codgeo" in c.lower()))
    cz = max((c for c in cols if c != cc), key=lambda c: (part(c, lambda v: net(v) in zones), cols.index(c)))
    if part(cz, lambda v: net(v) in zones) < 0.9:
        raise RuntimeError("zonage ABC : colonne de zone introuvable")
    m = re.search(r"en vigueur (?:au )?(.+?)(?:\.csv)?$", r["title"], re.I)
    return {"date": m.group(1) if m else "", "v": {l[cc].zfill(5): zones[net(l[cz])] for l in ls if net(l[cz]) in zones}}


def source_fiscalite() -> dict:
    an = json.loads(lire(FISCAL + "records?select=exercice&order_by=exercice%20desc&limit=1"))["results"][0]["exercice"][:4]
    q = urllib.parse.urlencode({"where": f'exercice="{an}"', "delimiter": ";",
                                "select": "insee_com,taux_global_tfb,taux_plein_teom"})
    out = {}
    for l in lignes_csv(lire(FISCAL + "exports/csv?" + q)):
        v = nombre(l["taux_global_tfb"])
        if v:
            out[l["insee_com"].zfill(5)] = round(v, 1)
    return {"date": an, "v": out}


def source_indices() -> dict:
    x = lire(INSEE).decode()
    out: dict = defaultdict(dict)
    for bloc in re.findall(r"<Series\b.*?</Series>", x, re.S):
        att = dict(re.findall(r'(\w+)="([^"]*)"', bloc.split(">", 1)[0]))
        type_ = {"IPLA_A": "app", "IPLA_M": "mai", "IPLA_E": "ensemble"}.get(att.get("INDICATEUR"))
        if att.get("CORRECTION") != "CVS" or not type_ or att["REF_AREA"] not in ZONES_INSEE:
            continue
        obs = []
        for o in re.findall(r"<Obs\b[^>]*>", bloc):
            d = dict(re.findall(r'(\w+)="([^"]*)"', o))
            if re.fullmatch(r"[\d.]+", d.get("OBS_VALUE", "")):
                obs.append([d["TIME_PERIOD"].replace("Q", "T"), float(d["OBS_VALUE"])])
        obs.sort()
        # Hors France entière, seules les années couvertes par DVF servent.
        out[att["REF_AREA"]][type_] = obs if att["REF_AREA"] == "FM" else [o for o in obs if o[0] >= "2020"]
    if set(out.get("FM", {})) != {"app", "mai", "ensemble"} or len(out["FM"]["ensemble"]) < 90:
        raise RuntimeError("indices INSEE incomplets")
    return {"date": out["FM"]["ensemble"][-1][0], "v": out}


def bce(serie: str, jeu: str = "MIR") -> list:
    """Lit une série de la BCE en direct, sinon sa copie chez DBnomics."""
    try:
        with urllib.request.urlopen(urllib.request.Request(_url(
                f"https://data-api.ecb.europa.eu/service/data/{jeu}/{serie}?format=csvdata&detail=dataonly"),
                headers={"User-Agent": "immo-tool/1.0"}), timeout=20) as f:
            obs = sorted([l["TIME_PERIOD"], float(l["OBS_VALUE"])] for l in lignes_csv(f.read()))
    except Exception as e:                          # noqa: BLE001
        print(f"  BCE {serie} : {e}, copie DBnomics", flush=True)
        d = json.loads(lire(f"https://api.db.nomics.world/v22/series/ECB/{jeu}/{serie}?observations=1&metadata=0"))["series"]["docs"][0]
        obs = sorted([p, float(v)] for p, v in zip(d["period"], d["value"]) if v not in (None, "NA"))
    if len(obs) < 12:
        raise RuntimeError(f"série BCE {serie} vide")
    return obs


def source_taux() -> dict:
    neuf = bce(SERIE_TAUX)
    ancien = [o for o in bce(SERIE_TAUX_ANCIENNE) if o[0] < neuf[0][0]]
    obs = ancien + neuf
    if not 0 < obs[-1][1] < 20:
        raise RuntimeError("taux de crédit invalide")
    return {"date": obs[-1][0], "v": {"serie": obs, "bascule": neuf[0][0]}}


def source_production() -> dict:
    obs = bce(SERIE_PRODUCTION)
    return {"date": obs[-1][0], "v": obs}


def source_etat() -> dict:
    ls = lignes_csv(lire(OCDE))
    obs = sorted([l["TIME_PERIOD"], round(float(l["OBS_VALUE"]), 2)] for l in ls if nombre(l["OBS_VALUE"]) is not None)
    if len(obs) < 600:
        raise RuntimeError("taux d'État : série trop courte")
    # Contrôle croisé avec la BCE, source indépendante.
    autre = dict(bce("M.FR.L.L40.CI.0000.EUR.N.Z", "IRS"))
    m = max(set(autre) & {o[0] for o in obs})
    return {"date": obs[-1][0], "v": {"serie": obs, "controle": [m, dict(map(tuple, obs))[m], autre[m]]}}


def source_bri() -> dict:
    lit = lambda k: {l["TIME_PERIOD"].replace("Q", "T"): float(l["OBS_VALUE"]) for l in lignes_csv(lire(BRI.format(k)))}  # noqa: E731
    nominal, reel = lit("N"), lit("R")
    obs = [[p, nominal[p], round(nominal[p] / reel[p], 5)] for p in sorted(nominal) if p in reel]
    if obs[0][0] > "1970-T4":
        raise RuntimeError("série BRI incomplète")
    return {"date": obs[-1][0], "v": obs}


def feuille_xls(brut: bytes, n: int) -> list[list]:
    import xlrd
    f = xlrd.open_workbook(file_contents=brut).sheet_by_index(n)
    return [f.row_values(i) for i in range(f.nrows)]


LIGNES_IGEDD = {"prixConso": "Indice des prix à la consommation (€", "revenu": "Revenu disponible des ménages (milliards d'€",
                "menages": "Nombre de ménages (y compris DOM)", "prix": "Indice du prix des logements, France",
                "transactions": "Nombre de transactions de logements anciens", "duree": "Durée des prêts pour l'achat"}


def source_igedd() -> dict:
    page = lire(IGEDD + "prix-immobilier-evolution-a-long-terme-a1048.html").decode("utf-8", "replace")
    lien = re.search(r'href="([^"]*valeur-immobilier-depuis-1800[^"]*\.xls)"', page).group(1)
    lignes = feuille_xls(lire(urllib.parse.urljoin(IGEDD, lien)), 0)
    annees = next(l for l in lignes if str(l[0]).strip() == "Série")
    out = {}
    for cle, titre in LIGNES_IGEDD.items():
        l = next(l for l in lignes if str(l[0]).startswith(titre))   # la première est la France
        out[cle] = [[int(a), round(v, 5)] for a, v in zip(annees, l) if isinstance(a, float) and isinstance(v, float) and a >= 1965]
    return {"date": str(out["revenu"][-1][0]), "v": out}


def source_ventes() -> dict:
    lignes = feuille_xls(lire(VENTES_12), 1)
    base = dt.date(1899, 12, 30)
    obs = sorted([(base + dt.timedelta(days=int(l[1]))).isoformat()[:7], l[3]] for l in lignes
                 if isinstance(l[1], float) and isinstance(l[3], float) and l[1] > 20000)
    if len(obs) < 200 or not 300 < obs[-1][1] < 2000:
        raise RuntimeError("nombre de ventes illisible")
    return {"date": obs[-1][0], "v": obs}


def source_etalab() -> dict:
    """Statistiques officielles calculées par Etalab, utilisées pour vérifier nos propres médianes."""
    r = next(r for r in ressources("statistiques-dvf") if r["format"] == "csv" and "totales" in r["title"].lower())
    out = {}
    for l in csv.DictReader(io.StringIO(lire(r["url"]).decode("utf-8-sig"))):
        if l["echelle_geo"] in ("commune", "nation"):
            out[l["code_geo"]] = [int(nombre(l["nb_ventes_whole_appartement"]) or 0), nombre(l["med_prix_m2_whole_appartement"]),
                                  int(nombre(l["nb_ventes_whole_maison"]) or 0), nombre(l["med_prix_m2_whole_maison"])]
    return {"date": r["last_modified"][:10], "v": out}


def source_tlv() -> dict:
    """Communes en zone tendue : préavis d'un mois et honoraires d'agence plafonnés plus haut."""
    r = next(r for r in ressources("657c88da2947e13be0597058") if r["format"] == "csv")
    ls = lignes_csv(lire(r["url"]))
    code = next(c for c in ls[0] if c.startswith("CODGEO"))
    zone = [c for c in ls[0] if "TLV" in c][-1]           # la dernière colonne est le décret le plus récent
    v = sorted(l[code].zfill(5) for l in ls if l[zone].strip().startswith("1"))
    if not 800 < len(v) < 4000 or "69123" not in v and "69381" not in v:
        raise RuntimeError(f"zones tendues : {len(v)} communes, format modifié ?")
    return {"date": r["last_modified"][:10], "v": v}


def source_revenus() -> dict:
    """Niveau de vie médian par commune (INSEE, Filosofi), en euros par an et par équivalent adulte."""
    par_an: dict = defaultdict(dict)
    for page in range(1, 40):
        d = json.loads(lire(REVENUS.format(page)))
        for o in d.get("observations") or []:
            v = ((o.get("measures") or {}).get("OBS_VALUE_NIVEAU") or {}).get("value")
            code = o["dimensions"]["GEO"].split("-")[-1]
            if v and len(code) == 5:
                par_an[o["dimensions"]["TIME_PERIOD"]][code] = round(float(v))
        if not (d.get("paging") or {}).get("next"):
            break
    an = max(par_an)
    if len(par_an[an]) < int(os.environ.get("IMMO_MIN_REVENUS", 15000)) or not 12000 < statistics.median(par_an[an].values()) < 45000:
        raise RuntimeError(f"revenus par commune incomplets : {len(par_an[an])}")
    return {"date": an, "v": par_an[an]}


def source_valeur() -> dict:
    """Prix comparés aux loyers et aux revenus, 100 = moyenne de long terme (OCDE)."""
    out: dict = {"loyer": [], "revenu": []}
    for l in lignes_csv(lire(OCDE_VALEUR)):
        v = nombre(l["OBS_VALUE"])
        if v:
            out["loyer" if l["MEASURE"] == "HPI_RPI_AVG" else "revenu"].append([l["TIME_PERIOD"].replace("Q", "T"), round(v, 1)])
    for s in out.values():
        s.sort()
        if len(s) < 100 or not 40 < s[-1][1] < 250:
            raise RuntimeError("repères de valeur incomplets")
    return {"date": out["revenu"][-1][0], "v": out}


def source_irl() -> dict:
    obs = sorted([m[0].replace("Q", "T"), float(m[1])] for m in re.findall(r'TIME_PERIOD="(\d{4}-Q\d)"[^>]*?OBS_VALUE="([\d.]+)"', lire(IRL).decode()))
    if len(obs) < 20 or not 100 < obs[-1][1] < 250:
        raise RuntimeError("indice des loyers illisible")
    return {"date": obs[-1][0], "v": obs}


def source_jour() -> dict:
    """Taux à 10 ans des États de la zone euro, publié chaque jour ouvré : il annonce la direction des crédits."""
    obs = bce("B.U2.EUR.4F.G_N_C.SV_C_YM.SR_10Y", "YC")[-400:]
    if not -2 < obs[-1][1] < 15:
        raise RuntimeError("taux quotidien invalide")
    return {"date": obs[-1][0], "v": [[d, round(v, 2)] for d, v in obs]}


EPOQUES = {"<1946": (0, 1945), "1946-1970": (1946, 1970), "1971-1990": (1971, 1990), ">1990": (1991, 9999), "1991-2005": (1991, 2005), ">2005": (2006, 9999)}


def source_encadrement() -> dict:
    """Loyers plafonds légaux, par quartier et par date. Compilation ouverte des arrêtés préfectoraux."""
    j = dt.date.today().isoformat()
    grilles: dict = defaultdict(dict)
    dates: dict = {}
    for l in csv.DictReader(io.StringIO(lire(ENCADREMENT + "baremes.csv").decode("utf-8-sig"))):
        if l["valid_from"] > j or (l["valid_to"] and l["valid_to"] < j) or l["epoch"] not in EPOQUES:
            continue
        med, maj = nombre(l["ref_median"]), nombre(l["ref_majore"])
        # Le plafond vaut par la loi le loyer de référence plus 20 %.
        if not med or not maj or not 4 < med < 70 or abs(maj / med - 1.2) > 0.02:
            raise RuntimeError(f"loyer de référence incohérent : {l['commune']} {med} {maj}")
        c = (l["insee_code"], l["secteur_id"])
        cle = f"{l['rooms']}|{EPOQUES[l['epoch']][0]}|{int(l['furnished'] == 'true')}|{ {'maison': 'mai', 'appartement': 'app'}.get(l['dwelling_type'], '')}"
        grilles[c][cle] = [med, maj]
        dates[c] = l["valid_to"]
    out: dict = defaultdict(lambda: {"grilles": [], "zones": []})
    for f in json.loads(lire(ENCADREMENT + "zones.geojson"))["features"]:
        q, geo = f["properties"], f["geometry"]
        g = grilles.get((q["insee_code"], str(q["secteur_id"])))
        if not g:
            continue
        o = out[q["insee_code"]]
        if g not in o["grilles"]:
            o["grilles"].append(g)
        polys = geo["coordinates"] if geo["type"] == "MultiPolygon" else [geo["coordinates"]]
        o["zones"].append({"nom": q["label"].replace(" — ", ", "), "fin": dates[(q["insee_code"], str(q["secteur_id"]))] or None, "g": o["grilles"].index(g),
                           "p": [[[round(x, 5), round(y, 5)] for x, y, *_ in p[0]] for p in polys]})
    if sum(k.startswith("6938") for k in out) != 9:
        raise RuntimeError("encadrement des loyers : Lyon incomplet")
    return {"date": max(d for d in dates.values() if d), "v": out}


def source_usure() -> dict:
    j = dt.date.today()
    a, t = j.year, (j.month + 2) // 3
    erreur = None
    for _ in range(3):
        try:
            html = lire(USURE.format(a=a, t=t)).decode("utf-8", "replace")
            txt = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html)).replace("&#039;", "'").replace("’", "'")
            txt = txt.replace("&nbsp;", " ")
            val = {}
            for cle, motif in (("10", r"durée inférieure à 10 ans"),
                               ("20", r"durée comprise entre 10 ans et moins de 20 ans"),
                               ("99", r"durée de 20 ans et plus")):
                m = re.search(motif + r"\s*(\d+,\d+)\s*(\d+,\d+)", txt)
                val[cle] = {"moyen": nombre(m.group(1)), "usure": nombre(m.group(2))}
            return {"date": f"{a}-T{t}", "v": val}
        except Exception as e:                      # noqa: BLE001
            erreur = e
            a, t = (a, t - 1) if t > 1 else (a - 1, 4)
    raise RuntimeError(f"taux d'usure : {erreur}")


SECONDAIRES = {
    "loyers": (source_loyers, "Loyers d'annonce par commune (ANIL, ministère du Logement)", "https://www.data.gouv.fr/datasets/carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-2025"),
    "vacance": (source_vacance, "Logements vacants depuis plus de 2 ans (LOVAC)", "https://www.data.gouv.fr/datasets/61816c6e23197bb34835228e/"),
    "zonage": (source_zonage, "Zonage ABC, tension du logement", "https://www.data.gouv.fr/datasets/liste-des-communes-selon-le-zonage-abc"),
    "fiscalite": (source_fiscalite, "Taux de taxe foncière (DGFiP)", "https://data.economie.gouv.fr/explore/dataset/fiscalite-locale-des-particuliers/"),
    "etalab": (source_etalab, "Statistiques DVF officielles (Etalab), contrôle de nos médianes", "https://www.data.gouv.fr/datasets/statistiques-dvf"),
    "encadrement": (source_encadrement, "Loyers plafonds légaux par quartier (arrêtés préfectoraux compilés en données ouvertes par Logio)", "https://github.com/barany852/encadrement-loyers-open"),
    "tlv": (source_tlv, "Communes en zone tendue (ministère de la Transition écologique)", "https://www.data.gouv.fr/datasets/liste-des-communes-selon-le-zonage-tlv-1"),
    "irl": (source_irl, "Indice de référence des loyers (INSEE)", "https://www.insee.fr/fr/statistiques/serie/001515333"),
    "jour": (source_jour, "Taux à 10 ans des États de la zone euro, chaque jour (BCE)", "https://data.ecb.europa.eu/data/datasets/YC"),
    "revenus": (source_revenus, "Niveau de vie médian par commune (INSEE, Filosofi)", "https://www.insee.fr/fr/statistiques/8984752"),
    "valeur": (source_valeur, "Prix comparés aux loyers et aux revenus, France (OCDE)", "https://www.oecd.org/en/data/indicators/housing-prices.html"),
    "indices": (source_indices, "Indices Notaires-INSEE des prix des logements anciens", "https://www.insee.fr/fr/statistiques/serie/010567059"),
    "taux": (source_taux, "Taux moyen des nouveaux crédits immobiliers, hors renégociations (BCE, Banque de France)", "https://data.ecb.europa.eu/data/datasets/MIR"),
    "production": (source_production, "Montant des nouveaux crédits immobiliers (BCE, Banque de France)", "https://data.ecb.europa.eu/data/datasets/MIR"),
    "etat": (source_etat, "Taux d'emprunt de l'État à 10 ans depuis 1960 (OCDE)", "https://data-explorer.oecd.org/"),
    "bri": (source_bri, "Prix des logements depuis 1970, courants et corrigés de l'inflation (BRI)", "https://data.bis.org/topics/RPP"),
    "igedd": (source_igedd, "Revenus, ménages, durée des prêts depuis 1965 (IGEDD, J. Friggit)", "https://www.igedd.developpement-durable.gouv.fr/prix-immobilier-evolution-a-long-terme-a1048.html"),
    "ventes": (source_ventes, "Nombre de ventes de logements anciens (IGEDD, Insee, notaires)", "https://www.igedd.developpement-durable.gouv.fr/prix-immobilier-evolution-a-long-terme-a1048.html"),
    "usure": (source_usure, "Taux d'usure (Banque de France)", "https://www.banque-france.fr/fr/statistiques/taux-et-cours"),
}


def charger_secondaires(cache: Path) -> tuple[dict, list]:
    cache.mkdir(parents=True, exist_ok=True)
    donnees, statut = {}, []
    journal = cache / "reussites.json"               # dernier jour où chaque source a répondu
    reussites = json.loads(journal.read_text("utf-8")) if journal.exists() else {}
    aujourdhui = dt.date.today().isoformat()
    for cle, (fn, nom, url) in SECONDAIRES.items():
        f = cache / f"{cle}.json"
        etat, message = "ok", ""
        try:
            d = fn()
            if not d["v"]:
                raise RuntimeError("réponse vide")
            d["recupere"] = reussites[cle] = aujourdhui
            # Réécrite seulement si le contenu change : l'historique Git reste léger.
            avant = json.loads(f.read_text("utf-8")) if f.exists() else {}
            if json.loads(json.dumps(d["v"])) != avant.get("v") or d["date"] != avant.get("date"):
                f.write_text(json.dumps(d, separators=(",", ":")), "utf-8")
        except Exception as e:                      # noqa: BLE001
            message = str(e)[:200]
            if f.exists():
                d, etat = json.loads(f.read_text("utf-8")), "ancien"
                # Le taux d'usure se saisit à la main : tant que son trimestre court, la valeur est la bonne.
                j = dt.date.today()
                if cle == "usure" and d["date"] == f"{j.year}-T{(j.month - 1) // 3 + 1}":
                    etat = "ok"
                elif (j - dt.date.fromisoformat(reussites.get(cle) or d["recupere"])).days <= 10:
                    etat = "recent"                 # panne passagère : la copie a moins de dix jours
            else:
                d, etat = {"date": None, "v": {}, "recupere": None}, "absent"
            if etat not in ("ok", "recent"):
                print(f"::warning::{nom} : {message} ({etat})", flush=True)
        donnees[cle] = d["v"]
        statut.append({"cle": cle, "nom": nom, "url": url, "date": d["date"], "recupere": reussites.get(cle) or d["recupere"], "etat": etat})
        print(f"  {cle:<10} {etat:<7} {d['date']}", flush=True)
    journal.write_text(json.dumps(reussites, sort_keys=True), "utf-8")
    return donnees, statut


# ---------------------------------------------------------------- assemblage
def ecrire(chemin: Path, objet) -> None:
    chemin.parent.mkdir(parents=True, exist_ok=True)
    chemin.write_text(json.dumps(objet, ensure_ascii=False, separators=(",", ":")), "utf-8")


def historique_m2(prix_moyen: float, periode_dvf: list[str], fm: list, bri: list) -> dict:
    """Prix moyen du m² depuis 1970 : le niveau vient des ventes réelles des 12 derniers mois connus,
    l'évolution des indices officiels (INSEE depuis 1996, BRI avant)."""
    insee, b = dict(map(tuple, fm)), {p: n for p, n, _ in bri}
    raccord = min(p for p in insee if p in b)
    indice = {p: v * insee[raccord] / b[raccord] for p, v in b.items() if p < raccord} | insee
    ref = statistics.mean(indice[p] for p in periode_dvf if p in indice)
    deflateur = {p: d for p, _, d in bri}
    dernier = deflateur[max(deflateur)]
    return {"serie": [[p, round(prix_moyen * v / ref), round(prix_moyen * v / ref * dernier / deflateur.get(p, dernier))]
                      for p, v in sorted(indice.items())], "raccord": raccord, "eurosDe": max(deflateur)}


def controles(ventes: dict, sec: dict) -> list[dict]:
    """Compare nos résultats à une seconde source. Affiché sur le site, et bloquant au-delà du seuil."""
    out = []

    def ajouter(nom, a, b, unite, tolerance, bloquant=False, aide=""):
        ecart = round(100 * (a / b - 1), 1)
        out.append({"nom": nom, "a": a, "b": b, "unite": unite, "ecart": ecart, "ok": abs(ecart) <= tolerance, "aide": aide})
        if bloquant and abs(ecart) > tolerance:
            raise RuntimeError(f"contrôle croisé échoué : {nom}, {a} contre {b}")

    et = sec["etalab"]
    for i, t in ((0, "app"), (2, "mai")):
        ecarts = []
        for code, vs in ventes.items():
            o = et.get(code)
            if o and o[i] >= 100 and len(vs[t]) >= 100 and o[i + 1]:
                ecarts.append(abs(100 * (statistics.median(v[1] / v[2] for v in vs[t]) / o[i + 1] - 1)))
        if ecarts:
            nom = "appartements" if t == "app" else "maisons"
            med, part = round(statistics.median(ecarts), 1), round(100 * sum(e <= 5 for e in ecarts) / len(ecarts))
            out.append({"nom": f"Prix médian des {nom}, commune par commune", "ecart": med, "ok": med <= 5, "aide":
                        f"{len(ecarts)} communes comparées aux statistiques officielles d'Etalab. {part} % ont moins de 5 % d'écart."})
            if med > 10:
                raise RuntimeError(f"médianes DVF incohérentes avec Etalab : {med} %")
    if sec["etat"]:
        m, a, b = sec["etat"]["controle"]
        ajouter("Taux de l'État à 10 ans", a, b, "%", 3, aide=f"OCDE contre BCE, {m}")
    if sec["bri"] and sec["indices"]:
        fm, br = dict(map(tuple, sec["indices"]["FM"]["ensemble"])), {p: n for p, n, _ in sec["bri"]}
        p = max(set(fm) & set(br))
        q = f"{int(p[:4]) - 5}{p[4:]}"
        ajouter("Évolution des prix sur 5 ans", round(100 * (fm[p] / fm[q] - 1), 1) + 100, round(100 * (br[p] / br[q] - 1), 1) + 100, "indice", 2,
                aide=f"INSEE contre BRI, {q} à {p}, base 100")
    if sec["ventes"] and sec["igedd"]:
        an, n = sec["igedd"]["transactions"][-1]
        d = dict(map(tuple, sec["ventes"])).get(f"{an}-12")
        if d:
            ajouter("Nombre de ventes par an", d * 1000, n, "ventes", 3, aide=f"série mensuelle contre série annuelle, {an}")
    return out


COLONNES = ["code", "nom", "dep", "cp", "pop", "lat", "lon",
            "pa", "na", "npa", "e1a", "e5a", "pm", "nm", "npm", "e1m", "e5m",
            "la", "lp", "lg", "lm", "lf", "vac", "tf", "zone", "ca", "cm",
            "pg", "ng", "npg", "e1g", "e5g", "tendue", "enc", "rev", "pt"]


def ecart_etalab(vs: list, officiel, i: int):
    """Écart en % entre notre médiane sur toute la période et celle d'Etalab."""
    if not officiel or not officiel[i + 1] or officiel[i] < 30 or len(vs) < 30:
        return None
    return round(100 * (statistics.median(v[1] / v[2] for v in vs) / officiel[i + 1] - 1), 1)


def construire(sortie: Path, cache: Path, dossier_dvf: Path) -> None:
    print("Communes", flush=True)
    communes = json.loads(lire(GEO)) + json.loads(lire(GEO + "&type=arrondissement-municipal"))
    print("Sources secondaires", flush=True)
    sec, statut = charger_secondaires(cache)
    print("Ventes DVF", flush=True)
    ventes, annees = charger_dvf(dossier_dvf)
    verifs = controles(ventes, sec)
    fin = max(v[0] for c in ventes.values() for t in c.values() for v in t)

    if sortie.exists():
        shutil.rmtree(sortie)
    lignes, par_dep = [], defaultdict(lambda: {t: [] for t in TYPES})
    national, tendues = {t: [] for t in TYPES}, set(sec["tlv"])
    for c in communes:
        code, dep = c["code"], c.get("codeDepartement") or c["code"][:2]
        parent = arrondissement_vers_ville(code)
        ville = code in VILLES_A_ARRONDISSEMENTS
        vs = ventes.get(code, {t: [] for t in TYPES})
        for t in TYPES:
            vs[t].sort(key=lambda v: v[0])
            if not ville:
                par_dep[dep][t].extend(vs[t])
                national[t].extend(vs[t])
        ra, rm, rg = (resume(vs[t], fin) for t in TYPES)
        lo = sec["loyers"].get(code) or sec["loyers"].get(parent) or {}
        if not lo and ville:
            arr = [v for k, v in sec["loyers"].items() if arrondissement_vers_ville(k) == code]
            lo = {k: round(statistics.median(x[k] for x in arr if k in x), 1)
                  for k in ("a", "p", "g", "m") if any(k in x for x in arr)}
        prend = lambda s: sec[s].get(code, sec[s].get(parent))  # noqa: E731
        vac = prend("vacance")
        if vac is None and ville:       # LOVAC ne publie que les arrondissements
            arr = [v for k, v in sec["vacance"].items() if arrondissement_vers_ville(k) == code]
            vac = round(statistics.median(arr), 1) if arr else None
        lon, lat = (c.get("centre") or {"coordinates": [None, None]})["coordinates"]
        lignes.append([code, c["nom"], dep, (c.get("codesPostaux") or [""])[0], c.get("population") or 0,
                       round(lat, 3) if lat else None, round(lon, 3) if lon else None,
                       ra["pm2"], ra["n"], ra["np"], ra["e1"], ra["e5"], rm["pm2"], rm["n"], rm["np"], rm["e1"], rm["e5"],
                       lo.get("a"), lo.get("p"), lo.get("g"), lo.get("m"), lo.get("f"),
                       vac, prend("fiscalite"), prend("zonage"),
                       ecart_etalab(vs["app"], sec["etalab"].get(code), 0), ecart_etalab(vs["mai"], sec["etalab"].get(code), 2),
                       rg["pm2"], rg["n"], rg["np"], rg["e1"], rg["e5"], int(code in tendues or parent in tendues or (ville and any(arrondissement_vers_ville(x) == code for x in tendues))),
                       int(code in sec["encadrement"] or (ville and any(arrondissement_vers_ville(x) == code for x in sec["encadrement"]))), prend("revenus"), surcote_studio(vs["app"], fin)])
        if any(vs.values()):
            ecrire(sortie / "communes" / f"{code}.json", {t: {**series(vs[t]), **({"chasse": x} if t != "gar" and (x := chasse(vs[t], fin)) else {})} for t in TYPES})
            if not ville:
                ecrire(sortie / "ventes" / f"{code}.json", {t: vs[t][-MAX_VENTES:] for t in TYPES})
    for dep, vs in par_dep.items():
        ecrire(sortie / "departements" / f"{dep}.json",
               {t: {**series(vs[t]), "resume": resume(vs[t], fin)} for t in ("app", "mai")})
    for code, e in sec["encadrement"].items():
        ecrire(sortie / "encadrement" / f"{code}.json", e)
    ecrire(sortie / "communes.json", {"colonnes": COLONNES, "lignes": lignes})
    statut.insert(0, {"cle": "dvf", "nom": "Ventes réelles enregistrées par l'État (DVF)", "url": "https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees",
                      "date": fin, "recupere": dt.date.today().isoformat(), "etat": "ok"})
    d1 = moins_mois(fin, 12)
    recents = [v for t in ("app", "mai") for v in national[t] if v[0] > d1]
    prix_moyen = statistics.fmean(v[1] / v[2] for v in recents)
    marche = {"prix": historique_m2(prix_moyen, sorted({trimestre(v[0]) for v in recents}), sec["indices"]["FM"]["ensemble"], sec["bri"]),
              "prixMoyen": round(prix_moyen), "etat": [o for o in sec["etat"]["serie"] if o[0] >= "1970"],
              "production": sec["production"], "ventes": sec["ventes"], "igedd": sec["igedd"], "bascule": sec["taux"]["bascule"]}
    ecrire(sortie / "marche.json", marche)
    fm = sec["indices"].pop("FM")
    meta = {"genere": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "dvfAnnees": annees, "dvfFin": fin,
            "dvfDebut": min(v[0] for t in national.values() for v in t), "controles": verifs, "prixMoyen": round(prix_moyen),
            "nbVentes": len(national["app"]) + len(national["mai"]), "nbGarages": len(national["gar"]), "sources": statut,
            "indices": fm, "indicesLocaux": sec["indices"], "taux": sec["taux"]["serie"], "usure": sec["usure"], "irl": sec["irl"], "jour": sec["jour"], "valeur": sec["valeur"] or None,
            "france": {t: {**series(national[t]), "resume": resume(national[t], fin)} for t in ("app", "mai")}}
    ecrire(sortie / "meta.json", meta)
    print(f"Terminé : {len(lignes):,} communes, {meta['nbVentes']:,} ventes, jusqu'au {fin}", flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--sortie", type=Path, default=Path("dist/data"))
    p.add_argument("--cache", type=Path, default=Path("secours"))
    p.add_argument("--dvf", type=Path, default=Path("dvf-brut"), help="dossier où garder les fichiers DVF téléchargés")
    p.add_argument("--signature", action="store_true", help="affiche l'empreinte de l'édition DVF en cours")
    a = p.parse_args()
    if a.signature:
        print(signature_dvf())
    else:
        construire(a.sortie, a.cache, a.dvf)
