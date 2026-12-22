#!/usr/bin/env python3
"""Construit les données du site à partir des sources publiques gratuites.

Aucune clé d'API, aucune dépendance : bibliothèque standard uniquement.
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
import io
import itertools
import json
import os
import re
import shutil
import statistics
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

DVF = "https://files.data.gouv.fr/geo-dvf/latest/csv/"
GEO = "https://geo.api.gouv.fr/communes?fields=nom,code,codesPostaux,population,centre,codeDepartement"
DATAGOUV = "https://www.data.gouv.fr/api/1/datasets/"
FISCAL = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/fiscalite-locale-des-particuliers/"
INSEE = "https://bdm.insee.fr/series/sdmx/data/SERIES_BDM/"
INDICES = {"010567059": "ensemble", "010567057": "app", "010567061": "mai"}
SERIE_TAUX = "M.FR.B.A2C.A.R.A.2250.EUR.N"
USURE = "https://www.banque-france.fr/fr/publications-et-statistiques/statistiques/taux-dusure-{a}-q{t}"

# Bornes larges : elles écartent les erreurs de saisie, pas les biens atypiques.
PM2_MIN, PM2_MAX = 200, 30000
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
                "User-Agent": "prix-plafond/1.0 (open data immobilier)",
                "Accept-Language": "fr"})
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


def charger_dvf(tmp: Path) -> tuple[dict, list[str]]:
    annees = sorted(set(re.findall(r'href="[^"]*?(20\d\d)/"', lire(DVF).decode())))
    if not annees:
        raise RuntimeError("DVF : aucun millésime trouvé dans l'index")
    ventes: dict = defaultdict(lambda: {"app": [], "mai": []})
    total = 0
    for a in annees:
        f = tmp / f"dvf-{a}.csv.gz"
        telecharger(f"{DVF}{a}/full.csv.gz", f)
        n = 0
        with gzip.open(f, "rt", encoding="utf-8", newline="") as flux:
            for code, type_, v in ventes_de(csv.DictReader(flux)):
                ventes[code][type_].append(v)
                ville = arrondissement_vers_ville(code)
                if ville:
                    ventes[ville][type_].append(v)
                n += 1
        f.unlink()
        total += n
        print(f"  DVF {a} : {n:,} ventes retenues", flush=True)
    mini = int(os.environ.get("IMMO_MIN_VENTES", 1_000_000))
    if total < mini:
        raise RuntimeError(f"DVF : {total} ventes seulement (minimum {mini}), données suspectes")
    return ventes, annees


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
    x = lire(INSEE + "+".join(INDICES) + "?startPeriod=2000").decode()
    out = {}
    for bloc in re.findall(r"<Series\b.*?</Series>", x, re.S):
        nom = INDICES.get(re.search(r'IDBANK="(\d+)"', bloc).group(1))
        obs = [(p.replace("Q", "T"), float(v)) for o in re.findall(r"<Obs\b[^>]*>", bloc)
               if (p := re.search(r'TIME_PERIOD="([^"]+)"', o).group(1))
               and re.fullmatch(r"[\d.]+", v := re.search(r'OBS_VALUE="([^"]*)"', o).group(1))]
        out[nom] = sorted(obs)
    if set(out) != set(INDICES.values()) or min(map(len, out.values())) < 20 and not os.environ.get("IMMO_MIROIR"):
        raise RuntimeError("indices INSEE incomplets")
    return {"date": out["ensemble"][-1][0], "v": out}


def source_taux() -> dict:
    try:
        ls = lignes_csv(lire(f"https://data-api.ecb.europa.eu/service/data/MIR/{SERIE_TAUX}?format=csvdata&detail=dataonly"))
        obs = sorted((l["TIME_PERIOD"], float(l["OBS_VALUE"])) for l in ls)
    except Exception as e:                          # noqa: BLE001
        print(f"  BCE directe indisponible ({e}), passage par DBnomics", flush=True)
        d = json.loads(lire(f"https://api.db.nomics.world/v22/series/ECB/MIR/{SERIE_TAUX}?observations=1"))["series"]["docs"][0]
        obs = sorted((p, float(v)) for p, v in zip(d["period"], d["value"]) if v not in (None, "NA"))
    if not obs or not 0 < obs[-1][1] < 20:
        raise RuntimeError("taux de crédit invalide")
    return {"date": obs[-1][0], "v": obs}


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
    "indices": (source_indices, "Indices Notaires-INSEE des prix des logements anciens", "https://www.insee.fr/fr/statistiques/serie/010567059"),
    "taux": (source_taux, "Taux moyen des nouveaux crédits immobiliers en France (BCE)", "https://data.ecb.europa.eu/data/datasets/MIR"),
    "usure": (source_usure, "Taux d'usure (Banque de France)", "https://www.banque-france.fr/fr/statistiques/taux-et-cours"),
}


def charger_secondaires(cache: Path) -> tuple[dict, list]:
    cache.mkdir(parents=True, exist_ok=True)
    donnees, statut = {}, []
    aujourdhui = dt.date.today().isoformat()
    for cle, (fn, nom, url) in SECONDAIRES.items():
        f = cache / f"{cle}.json"
        etat, message = "ok", ""
        try:
            d = fn()
            if not d["v"]:
                raise RuntimeError("réponse vide")
            d["recupere"] = aujourdhui
            # Réécrite seulement si le contenu change : l'historique Git reste léger.
            avant = json.loads(f.read_text("utf-8")) if f.exists() else {}
            if json.loads(json.dumps(d["v"])) != avant.get("v") or d["date"] != avant.get("date"):
                f.write_text(json.dumps(d, separators=(",", ":")), "utf-8")
        except Exception as e:                      # noqa: BLE001
            message = str(e)[:200]
            if f.exists():
                d, etat = json.loads(f.read_text("utf-8")), "ancien"
            else:
                d, etat = {"date": None, "v": {}, "recupere": None}, "absent"
            print(f"::warning::{nom} : {message} ({etat})", flush=True)
        donnees[cle] = d["v"]
        statut.append({"cle": cle, "nom": nom, "url": url, "date": d["date"], "recupere": d["recupere"], "etat": etat})
        print(f"  {cle:<10} {etat:<7} {d['date']}", flush=True)
    return donnees, statut


# ---------------------------------------------------------------- assemblage
def ecrire(chemin: Path, objet) -> None:
    chemin.parent.mkdir(parents=True, exist_ok=True)
    chemin.write_text(json.dumps(objet, ensure_ascii=False, separators=(",", ":")), "utf-8")


COLONNES = ["code", "nom", "dep", "cp", "pop", "lat", "lon",
            "pa", "na", "npa", "e1a", "e5a", "pm", "nm", "npm", "e1m", "e5m",
            "la", "lp", "lg", "lm", "lf", "vac", "tf", "zone"]


def construire(sortie: Path, cache: Path) -> None:
    print("Communes", flush=True)
    communes = json.loads(lire(GEO)) + json.loads(lire(GEO + "&type=arrondissement-municipal"))
    print("Sources secondaires", flush=True)
    sec, statut = charger_secondaires(cache)
    print("Ventes DVF", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        ventes, annees = charger_dvf(Path(tmp))
    fin = max(v[0] for c in ventes.values() for t in c.values() for v in t)

    if sortie.exists():
        shutil.rmtree(sortie)
    lignes, par_dep = [], defaultdict(lambda: {"app": [], "mai": []})
    national = {"app": [], "mai": []}
    for c in communes:
        code, dep = c["code"], c.get("codeDepartement") or c["code"][:2]
        parent = arrondissement_vers_ville(code)
        ville = code in VILLES_A_ARRONDISSEMENTS
        vs = ventes.get(code, {"app": [], "mai": []})
        for t in ("app", "mai"):
            vs[t].sort(key=lambda v: v[0])
            if not ville:
                par_dep[dep][t].extend(vs[t])
                national[t].extend(vs[t])
        ra, rm = resume(vs["app"], fin), resume(vs["mai"], fin)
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
                       vac, prend("fiscalite"), prend("zonage")])
        if vs["app"] or vs["mai"]:
            ecrire(sortie / "communes" / f"{code}.json", {t: series(vs[t]) for t in ("app", "mai")})
            if not ville:
                ecrire(sortie / "ventes" / f"{code}.json", {t: vs[t][-MAX_VENTES:] for t in ("app", "mai")})
    for dep, vs in par_dep.items():
        ecrire(sortie / "departements" / f"{dep}.json",
               {t: {**series(vs[t]), "resume": resume(vs[t], fin)} for t in ("app", "mai")})
    ecrire(sortie / "communes.json", {"colonnes": COLONNES, "lignes": lignes})
    statut.insert(0, {"cle": "dvf", "nom": "Ventes réelles enregistrées par l'État (DVF)", "url": "https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees",
                      "date": fin, "recupere": dt.date.today().isoformat(), "etat": "ok"})
    meta = {"genere": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "dvfAnnees": annees, "dvfFin": fin,
            "nbVentes": sum(map(len, national.values())), "sources": statut,
            "indices": sec["indices"], "taux": sec["taux"], "usure": sec["usure"],
            "france": {t: {**series(national[t]), "resume": resume(national[t], fin)} for t in ("app", "mai")}}
    ecrire(sortie / "meta.json", meta)
    print(f"Terminé : {len(lignes):,} communes, {meta['nbVentes']:,} ventes, jusqu'au {fin}", flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--sortie", type=Path, default=Path("dist/data"))
    p.add_argument("--cache", type=Path, default=Path("secours"))
    a = p.parse_args()
    construire(a.sortie, a.cache)
