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


class Pipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.serveur = miroir.lancer()
        cls.tmp = tempfile.TemporaryDirectory()
        cls.d = Path(cls.tmp.name)
        P.construire(cls.d / "data", cls.d / "cache")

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
        self.assertTrue(all(s["etat"] == "ok" for s in m["sources"]), m["sources"])
        self.assertTrue(m["france"]["app"]["m"])

    def test_source_en_panne_reprend_la_copie(self):
        def panne():
            raise RuntimeError("panne")
        with mock.patch.dict(P.SECONDAIRES, {"taux": (panne, "Taux", "")}):
            d, s = P.charger_secondaires(self.d / "cache")
        self.assertEqual(next(x["etat"] for x in s if x["cle"] == "taux"), "ancien")
        self.assertTrue(d["taux"])

    def test_dvf_vide_arrete_tout(self):
        with mock.patch.dict(os.environ, {"IMMO_MIN_VENTES": "999999999"}), self.assertRaises(RuntimeError):
            P.charger_dvf(self.d)


if __name__ == "__main__":
    unittest.main()
