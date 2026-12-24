import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ICI = Path(__file__).resolve().parent
sys.path[:0] = [str(ICI), str(ICI.parent / "scripts")]
import construire_donnees as P  # noqa: E402
import miroir  # noqa: E402

BASE = dict(id_mutation="1", date_mutation="2025-03-01", nature_mutation="Vente", valeur_fonciere="200000", code_commune="69266",
            id_parcelle="A", adresse_nom_voie="RUE X", longitude="4.8", latitude="45.7")


def L(**k):
    return {**dict.fromkeys(miroir.ENTETE, ""), **BASE, **k}


APP = dict(type_local="Appartement", surface_reelle_bati="50", nombre_pieces_principales="2", lot1_numero="7")


class Ventes(unittest.TestCase):
    def v(self, *l):
        return list(P.ventes_de(l))

    def test_appartement_avec_cave(self):
        r = self.v(L(**APP), L(type_local="Dépendance", lot1_numero="8"))
        self.assertEqual(len(r), 1)
        self.assertEqual(r[0][2][1:4], (200000, 50, 2))

    def test_deux_appartements_ecartes(self):
        self.assertEqual(self.v(L(**APP), L(**{**APP, "lot1_numero": "9"})), [])

    def test_maison_repetee_compte_une_fois_et_terrain_additionne(self):
        m = dict(type_local="Maison", surface_reelle_bati="100", nombre_pieces_principales="4")
        r = self.v(L(**m, code_nature_culture="S", surface_terrain="300"), L(**m, code_nature_culture="J", surface_terrain="200"))
        self.assertEqual(len(r), 1)
        self.assertEqual(r[0][2][4], 500)

    def test_ecarte_neuf_commerce_et_prix_symbolique(self):
        self.assertEqual(self.v(L(**{**APP, "nature_mutation": "Vente en l'état futur d'achèvement"})), [])
        self.assertEqual(self.v(L(**APP), L(type_local="Local industriel. commercial ou assimilé")), [])
        self.assertEqual(self.v(L(**{**APP, "valeur_fonciere": "1"})), [])


class Garages(unittest.TestCase):
    def v(self, *l):
        return list(P.ventes_de(l))

    def test_garage_seul(self):
        r = self.v(L(type_local="Dépendance", lot1_numero="12", valeur_fonciere="15000"))
        self.assertEqual((r[0][1], r[0][2][1], r[0][2][2]), ("gar", 15000, 1))

    def test_deux_garages_ou_prix_absurde_ecartes(self):
        g = dict(type_local="Dépendance", valeur_fonciere="15000")
        self.assertEqual(self.v(L(**g, lot1_numero="1"), L(**g, lot1_numero="2")), [])
        self.assertEqual(self.v(L(**{**g, "valeur_fonciere": "100"}, lot1_numero="1")), [])
        self.assertEqual(self.v(L(**g, lot1_numero="1", nombre_lots="3")), [])


class Chasse(unittest.TestCase):
    def test_repartition_par_secteur_et_taille(self):
        vs = [(f"2026-0{1 + i % 6}-10", (1000 + 10 * i) * 60, 60, 3, 0, 47.32, 5.04, "Rue A") for i in range(101)]
        c = P.chasse(vs, "2026-06-30")
        self.assertEqual((c["n"], c["q"][9], c["tailles"][0][:3], c["secteurs"][0][0]), (101, 1500, [50, 80, 101], "Rue A"))
        self.assertIsNone(P.chasse(vs[:30], "2026-06-30"))


class Pipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.serveur = miroir.lancer()
        cls.tmp = tempfile.TemporaryDirectory()
        cls.d = Path(cls.tmp.name)
        P.construire(cls.d / "data", cls.d / "cache", cls.d / "dvf")

    @classmethod
    def tearDownClass(cls):
        cls.serveur.shutdown()
        cls.tmp.cleanup()

    def lire(self, n):
        return json.loads((self.d / "data" / n).read_text("utf-8"))

    def com(self, code):
        c = self.lire("communes.json")
        return dict(zip(c["colonnes"], next(l for l in c["lignes"] if l[0] == code)))

    def test_commune(self):
        v = self.com("69266")
        self.assertAlmostEqual(v["pa"], 3500 * .98, delta=250)
        self.assertEqual((v["la"], v["lp"], v["vac"], v["tf"], v["zone"]), (14.9, 16.7, 1.5, 37.1, "A"))

    def test_lyon_agrege_ses_arrondissements(self):
        ville, arr = self.com("69123"), self.com("69381")
        self.assertGreater(ville["na"], arr["na"])
        self.assertEqual(arr["tf"], 32.8)
        self.assertEqual(ville["la"], 17.4)
        self.assertEqual(ville["vac"], 1.4)
        self.assertFalse((self.d / "data/ventes/69123.json").exists())

    def test_alsace_moselle_sans_prix(self):
        self.assertIsNone(self.com("67482")["pa"])

    def test_meta(self):
        m = self.lire("meta.json")
        self.assertEqual(m["usure"]["99"], {"moyen": 4.05, "usure": 5.4})
        self.assertEqual(m["indices"]["ensemble"][-1][0], "2026-T3")
        self.assertIn("A_69123", m["indicesLocaux"])
        self.assertEqual(m["taux"][0][0], "2003-01")
        self.assertTrue(all(c["ok"] for c in m["controles"]), m["controles"])
        self.assertEqual(len(m["controles"]), 5)
        self.assertTrue(all(s["etat"] == "ok" for s in m["sources"]), m["sources"])
        self.assertTrue(m["france"]["app"]["m"])

    def test_historique_depuis_1970(self):
        m = self.lire("marche.json")
        s = m["prix"]["serie"]
        self.assertEqual((s[0][0], s[-1][0], m["etat"][0][0]), ("1970-T1", "2026-T3", "1970-01"))
        # Au dernier point connu de l'inflation, euros courants et euros constants coïncident.
        p = next(x for x in s if x[0] == m["prix"]["eurosDe"])
        self.assertEqual(p[1], p[2])
        self.assertGreater(s[0][2], s[0][1])
        # La moyenne des quatre trimestres de référence redonne le prix moyen observé.
        ref = [x[1] for x in s if x[0].startswith("2025")]
        self.assertAlmostEqual(sum(ref) / 4, m["prixMoyen"], delta=2)
        self.assertEqual(m["ventes"][-1][0], "2026-10")
        self.assertEqual(m["igedd"]["duree"][-1][0], 2025)

    def test_surcote_des_studios(self):
        vs = [["2026-05-01", 100 * 3000, 100]] * 60 + [["2026-05-01", 20 * 3600, 20]] * 20
        self.assertEqual(P.surcote_studio(vs, "2026-06-30"), 120)
        self.assertIsNone(P.surcote_studio(vs[:70], "2026-06-30"))
        self.assertIn("pt", self.lire("communes.json")["colonnes"])

    def test_revenus_et_valeur(self):
        r = P.source_revenus()
        self.assertEqual((r["date"], r["v"]["21231"], r["v"]["49007"], "26190" in r["v"]), ("2023", 25140, 23100, False))   # deux pages, secret ignoré
        v = P.source_valeur()["v"]
        self.assertEqual(v["revenu"][-1][0], "2026-T3")
        self.assertGreater(v["loyer"][-1][1], v["revenu"][-1][1])
        self.assertEqual((self.com("21231")["rev"], self.com("26190")["rev"], self.com("69383")["rev"]), (25140, None, 26500))

    def test_controle_bloque_si_medianes_fausses(self):
        faux = {"etalab": {"1": [500, 2000, 0, None]}, "etat": {}, "bri": [], "indices": {}, "ventes": [], "igedd": {}}
        with self.assertRaises(RuntimeError):
            P.controles({"1": {"app": [("2025-01-01", 150000, 50, 2, 0, 0, 0, "")] * 200, "mai": []}}, faux)

    def test_source_en_panne_reprend_la_copie(self):
        def panne():
            raise RuntimeError("panne")
        with mock.patch.dict(P.SECONDAIRES, {"taux": (panne, "Taux", "")}):
            for dernier, etat in ((None, "recent"), ("2020-01-01", "ancien")):   # au-delà de dix jours, on prévient
                if dernier:
                    f = self.d / "cache" / "reussites.json"
                    f.write_text(json.dumps({**json.loads(f.read_text()), "taux": dernier}))
                with contextlib.redirect_stdout(io.StringIO()):   # sinon GitHub affiche la fausse panne
                    d, s = P.charger_secondaires(self.d / "cache")
                self.assertEqual(next(x["etat"] for x in s if x["cle"] == "taux"), etat)
        self.assertTrue(d["taux"])

    def test_panne_sans_journal_se_fie_a_la_date_de_la_copie(self):
        import datetime as dt
        def panne():
            raise OSError("délai dépassé")
        for vu, etat in ((dt.date.today().isoformat(), "recent"), ("2020-01-01", "ancien")):
            with tempfile.TemporaryDirectory() as t, mock.patch.dict(P.SECONDAIRES, {"ventes": (panne, "Ventes", "")}, clear=True):
                Path(t, "ventes.json").write_text(json.dumps({"date": "2026-10", "v": [1], "recupere": vu}))
                with contextlib.redirect_stdout(io.StringIO()):
                    s = P.charger_secondaires(Path(t))[1]
                self.assertEqual(s[0]["etat"], etat)

    def test_usure_saisie_a_la_main_valable_son_trimestre(self):
        import datetime as dt
        j = dt.date.today()
        def panne():
            raise OSError("403")
        for date, etat in ((f"{j.year}-T{(j.month - 1) // 3 + 1}", "ok"), ("2020-T1", "ancien")):
            with tempfile.TemporaryDirectory() as t, mock.patch.dict(P.SECONDAIRES, {"usure": (panne, "Usure", "")}, clear=True):
                Path(t, "usure.json").write_text(json.dumps({"date": date, "v": {"99": 1}, "recupere": "2020-01-01"}))
                with contextlib.redirect_stdout(io.StringIO()):
                    s = P.charger_secondaires(Path(t))[1]
                self.assertEqual(s[0]["etat"], etat)

    def test_dvf_vide_arrete_tout(self):
        with mock.patch.dict(os.environ, {"IMMO_MIN_VENTES": "999999999"}), self.assertRaises(RuntimeError):
            P.charger_dvf(self.d / "dvf")


if __name__ == "__main__":
    unittest.main()
