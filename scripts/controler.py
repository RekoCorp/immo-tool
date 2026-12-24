#!/usr/bin/env python3
"""Refuse la publication si les données collectées sont incohérentes.

    python scripts/controler.py donnees
"""
import datetime as dt
import json
import sys
from pathlib import Path

# Bornes très larges : elles repèrent une erreur de calcul, pas un mouvement de marché.
REPERES = {"75056": (6000, 16000), "69123": (2800, 7500), "13055": (2000, 6000), "33063": (2800, 7500),
           "31555": (2200, 6000), "87085": (900, 3000), "42218": (700, 2200), "49007": (1900, 5000), "21231": (1700, 4500)}
# Vacance : le secret statistique masque la plupart des petites communes.
COUVERTURE = {"la": 95, "lm": 95, "zone": 90, "tf": 90, "vac": 25, "rev": 40}


def controler(d: Path) -> list[str]:
    c = json.loads((d / "communes.json").read_text("utf-8"))
    v = [dict(zip(c["colonnes"], l)) for l in c["lignes"]]
    par, pb = {x["code"]: x for x in v}, []
    if len(v) < 34000:
        pb.append(f"{len(v)} communes seulement")
    for code, (bas, haut) in REPERES.items():
        x = par.get(code)
        if not x:
            pb.append(f"commune {code} absente")
            continue
        print(f"  {x['nom']:<14} {x['pa']} €/m² ({x['na']} ventes, {x['e1a']} % sur 1 an), maison {x['pm']} €/m², loyer {x['la']}, "
              f"vacance {x['vac']} %, taxe foncière {x['tf']} %, zone {x['zone']}, revenu médian {x.get('rev')} €")
        if x["vac"] is None:
            pb.append(f"{x['nom']} : vacance absente")
        if not x["pa"] or not bas <= x["pa"] <= haut:
            pb.append(f"{x['nom']} : {x['pa']} €/m² hors de {bas}-{haut}")
    for code in ("21231", "69123"):
        x = par.get(code) or {}
        print(f"  garages {x.get('nom')} : {x.get('pg')} € ({x.get('ng')} ventes), zone tendue {x.get('tendue')}, loyers plafonnés {x.get('enc')}")
        if x.get("pg") and not 4000 <= x["pg"] <= 60000:
            pb.append(f"{x['nom']} : garage médian à {x['pg']} €")
    for col, mini in COUVERTURE.items():
        p = 100 * sum(x[col] is not None for x in v) / len(v)
        print(f"  couverture {col:<5} {p:.0f} %")
        # Une source entièrement absente est déjà signalée sur le site ; une source à moitié lue est une erreur.
        if 0 < p < mini:
            pb.append(f"{col} : {p:.0f} % des communes (minimum {mini})")
    avec = sum(bool(x["pa"] or x["pm"]) for x in v)
    print(f"  {avec} communes avec un prix médian")
    for x in v:
        if (x["pa"] or x["pm"]) and not (d / "ventes" / f"{x['code']}.json").exists() and x["code"] not in ("75056", "69123", "13055"):
            pb.append(f"ventes manquantes pour {x['code']}")
            break
    m = json.loads((d / "meta.json").read_text("utf-8"))
    age = (dt.date.today() - dt.date.fromisoformat(m["dvfFin"])).days
    print(f"  ventes jusqu'au {m['dvfFin']} ({age} jours)")
    if age > 400:
        pb.append(f"ventes vieilles de {age} jours : l'adresse de la source a-t-elle changé ?")
    ma = json.loads((d / "marche.json").read_text("utf-8"))
    for nom, serie, mois in (("taux des crédits", m["taux"], 5), ("taux de l'État", ma["etat"], 4), ("prix au m²", ma["prix"]["serie"], 9), ("ventes", ma["ventes"], 7)):
        p = serie[-1][0]
        fin = int(p[:4]) * 12 + (int(p[6]) * 3 if "T" in p else int(p[5:7]))
        retard = dt.date.today().year * 12 + dt.date.today().month - fin
        print(f"  {nom:<18} {serie[0][0]} à {p} ({retard} mois), dernier : {serie[-1][1]}")
        if retard > mois:
            print(f"::warning::{nom} : dernier point vieux de {retard} mois")
    if ma["prix"]["serie"][0][0] != "1970-T1" or not 2500 <= ma["prixMoyen"] <= 5000:
        pb.append(f"historique des prix incohérent : {ma['prix']['serie'][0]}, {ma['prixMoyen']}")
    for x in m["controles"]:
        print(f"  contrôle {x['nom']} : écart {x['ecart']} %, {'conforme' if x['ok'] else 'À VÉRIFIER'}. {x['aide']}")
    v20 = sorted((x for x in v if x["pop"] >= 10000 and x["pa"] and x["na"] >= 30), key=lambda x: -x["pa"])[:12]
    print("  plus chères : " + ", ".join(f"{x['nom']} {x['pa']}" for x in v20))
    for s in m["sources"]:
        print(f"  {s['cle']:<10} {s['etat']:<7} {s['date']}")
    return pb


if __name__ == "__main__":
    erreurs = controler(Path(sys.argv[1]))
    for e in erreurs:
        print(f"::error::{e}")
    sys.exit(bool(erreurs))
