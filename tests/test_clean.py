"""Hyväksymistestit datan siivoukselle ja merkintöjen tarkistukselle (scraper/clean.py).

Ajo: python -m unittest discover -s tests
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scraper"))

import clean  # noqa: E402


def day(items, **source):
    out, warnings = clean.clean_day(items, {"source": source})
    return out, warnings


class VegData(unittest.TestCase):
    """Veg = vegaaninen, K = kasvisruoka. Ristiriitainen merkintä poistetaan."""

    def test_liha_ja_kala_poistavat_veg_ja_k_merkinnan(self):
        # Kodan löydökset Vaasasta (WasaFiikan V-merkintä) ja Food & Co Hermesin yhdistetty rivi
        for title in [
            "Pinaattikeitto pekonilla ja kananmunalla",
            "Jauhelihakeitto",
            "Mustajuurikeitto katkaravuilla",
            "Chili con carnea jauhelihasta",
            "Spenatsoppa med bacon och ägg",
            "Paahdettua kananpoikaa",
            "Grillattu lohi",
            "Savulohikeitto",
        ]:
            for mark in ("Veg", "K"):
                out, warnings = day([{"title": title, "diets": ["G", "L", mark]}])
                self.assertNotIn(mark, out[0]["diets"], title)
                self.assertTrue(warnings, title)

    def test_maito_muna_hunaja_muuttavat_vegin_kasvisruoaksi(self):
        out, w = day([{"title": "Metsäsienilasagne", "desc": "juustokastike", "diets": ["L", "Veg"]}])
        self.assertEqual(out[0]["diets"], ["L", "K"])
        self.assertTrue(w)

    def test_vegaaniset_korvikkeet_eivat_ole_maitoa(self):
        for desc in ["Inari tofu // soy milk broth", "kauramaitoa ja soijajugurttia", "Vegan Ranch -majoneesi"]:
            out, w = day([{"title": "Vegan ramen", "desc": desc, "diets": ["L", "M", "Veg"]}])
            self.assertIn("Veg", out[0]["diets"], desc)

    def test_sanat_jotka_vain_nayttavat_lihalta(self):
        for title in ["Paahdettua porkkanaa", "Lohkoperunat", "Munakoisopata", "Härkäpapua tikka masala", "Kalamata-oliivit"]:
            out, w = day([{"title": title, "diets": ["G", "Veg"]}])
            self.assertIn("Veg", out[0]["diets"], title)
            self.assertFalse(w, title)

    def test_nimesta_paatelty_merkinta_erikseen(self):
        out, _ = day([{"title": "Kasvislounas", "diets": ["L"]}])
        self.assertEqual(out[0]["diets"], ["L"])
        self.assertEqual(out[0]["derived"], ["K"])
        out, _ = day([{"title": "Vegaaninen lounas", "diets": []}])
        self.assertEqual(out[0]["derived"], ["Veg"])
        out, _ = day([{"title": "Cheese & parmesan veggie burger", "desc": "Monterey Jack -juusto", "diets": []}])
        self.assertEqual(out[0].get("derived"), ["K"])

    def test_ei_arvailua(self):
        # Tofu tai pelkkä kasvis-sana annoksen keskellä ei riitä merkinnäksi
        for title in ["Tofu-wokki", "Broileria ja kasviksia", "Lohta ja satokauden kasviksia"]:
            out, _ = day([{"title": title, "diets": []}])
            self.assertNotIn("derived", out[0], title)

    def test_epaselva_v_voidaan_ohittaa_ravintolakohtaisesti(self):
        out, _ = day([{"title": "Porkkanakeitto", "diets": ["G", "L", "K"]}], diet_v="ignore")
        self.assertEqual(out[0]["diets"], ["G", "L"])

    def test_intialainen_veg_on_kasvisruokaa(self):
        out, _ = day([{"title": "Aloo gobi masala", "diets": ["Veg"]}], veg_means="K")
        self.assertEqual(out[0]["diets"], ["K"])

    def test_osan_merkinnat_kuvauksessa_eivat_koske_koko_annosta(self):
        out, w = day([{"title": "Viikon kana", "desc": "Grillattu broilerin rintafile ja paholaisenhillo M,G,Veg", "diets": []}])
        self.assertEqual(out[0]["diets"], [])
        self.assertNotIn("M,G,Veg", out[0]["desc"])


class RawLeaks(unittest.TestCase):
    def test_liimatut_merkinnat(self):
        out, _ = day([{"title": "Kasvislounasgve", "desc": "Vegaanileike ja piripirimajoneesi ve , g", "diets": []}])
        self.assertEqual(out[0]["title"], "Kasvislounas")
        self.assertEqual(out[0]["diets"], ["G", "Veg"])
        self.assertEqual(out[0]["desc"], "Vegaanileike ja piripirimajoneesi")

    def test_liimatut_merkinnat_ravintolakohtaisesti(self):
        out, _ = day([{"title": "Friteerattua halloumia ja grillattuja kasviksial", "diets": []}], glued_diets=True)
        self.assertEqual(out[0]["title"], "Friteerattua halloumia ja grillattuja kasviksia")
        self.assertEqual(out[0]["diets"], ["L"])
        out, _ = day([{"title": "Paahdettua kananpoikaal", "diets": []}])
        self.assertEqual(out[0]["title"], "Paahdettua kananpoikaa")

    def test_hinta_kiinni_merkinnassa(self):
        out, _ = day([{"title": "Maman joululounas 20eg", "diets": []}])
        self.assertEqual(out[0]["title"], "Maman joululounas")
        self.assertEqual(out[0]["price"], "20,00 €")
        self.assertEqual(out[0]["diets"], ["G"])

    def test_lisatietojen_valimerkit(self):
        self.assertEqual(
            clean.fix_info_line("Opiskelijakorttia näyttämällä hinta 14,00 €.on , eläkeläishinta"),
            "Opiskelijakorttia näyttämällä hinta 14,00 €, eläkeläishinta",
        )

    def test_allergiamerkit_ja_tahdet_pois(self):
        out, _ = day([{"title": "Chili con carnea jauhelihasta a, * Tummaa riisiä", "diets": []}])
        self.assertNotIn("*", out[0]["title"])
        self.assertNotIn(" a,", out[0]["title"])


class DayStatus(unittest.TestCase):
    def test_suljettu_paiva(self):
        out, _ = day([{"title": "Ei lounasta, avaamme kello 15.00", "diets": [], "price": "15,00 €"}])
        self.assertEqual(out[0]["kind"], "closed")
        self.assertIsNone(out[0]["price"])

    def test_puuttuva_lista(self):
        out, _ = day([{"title": clean.PLACEHOLDER_TITLE, "diets": [], "price": None}])
        self.assertEqual(out[0]["kind"], "nolist")

    def test_lisamyynti_ja_toistot(self):
        combo = {"title": "Lunch combo with dumplings", "diets": [], "price": "4,50 €", "desc": "Add 3 dumplings"}
        out, _ = day([{"title": "Pork ramen", "diets": [], "price": "12,90 €"}, combo, dict(combo), dict(combo)])
        self.assertEqual([it.get("kind") for it in out], [None, "extra"])
        out, _ = day([{"title": "Lounas tarjoilun aikaan jälkiherkkuna tiramisu", "diets": [], "price": "5,90 €"}])
        self.assertEqual(out[0]["kind"], "extra")

    def test_samannimiset_eri_sisaltoiset_kokonaisuudet_sailyvat(self):
        a = {"title": "Cozy", "diets": [], "parts": [{"title": "Lihapullat", "diets": ["L"]}]}
        b = {"title": "Cozy", "diets": [], "parts": [{"title": "Kalaa", "diets": ["G"]}]}
        out, _ = day([a, b])
        self.assertEqual(len(out), 2)


class Languages(unittest.TestCase):
    def test_fi_sv_parit_yhdistetaan(self):
        items = [
            {"title": "Italiensk kycklinggryta", "diets": ["G", "L"], "price": "13,50 €"},
            {"title": "Morotssoppa", "diets": ["G", "L"], "price": "12,00 €"},
            {"title": "Italialainen kanapata", "diets": ["G", "L"], "price": "13,50 €"},
            {"title": "Porkkanakeitto", "diets": ["G", "L"], "price": "12,00 €"},
        ]
        out, _ = day(items, bilingual=True)
        self.assertEqual([it["title"] for it in out], ["Italialainen kanapata", "Porkkanakeitto"])
        self.assertEqual(out[0]["alt"], "Italiensk kycklinggryta")

    def test_epatasainen_jako_jatetaan_ennalleen(self):
        items = [{"title": "Morotssoppa", "diets": []}, {"title": "Porkkanakeitto", "diets": []}, {"title": "Lohikeitto", "diets": []}]
        out, _ = day(items, bilingual=True)
        self.assertEqual(len(out), 3)


class Timestamp(unittest.TestCase):
    def test_tiiviste_muuttuu_vain_sisallon_mukana(self):
        a = [{"id": "x", "name": "X", "menus": {"0": [{"title": "Lohi"}]}, "distance": 10}]
        b = [{"id": "x", "name": "X", "menus": {"0": [{"title": "Lohi"}]}, "distance": 99}]
        c = [{"id": "x", "name": "X", "menus": {"0": [{"title": "Kana"}]}, "distance": 10}]
        self.assertEqual(clean.content_signature(a), clean.content_signature(b))
        self.assertNotEqual(clean.content_signature(a), clean.content_signature(c))


if __name__ == "__main__":
    unittest.main()
