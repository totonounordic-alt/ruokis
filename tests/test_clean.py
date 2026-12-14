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
        # Pelkkä kasvis-sana annoksen keskellä ei riitä merkinnäksi
        for title in ["Broileria ja kasviksia", "Lohta ja satokauden kasviksia", "Phở-keitto: nauta / kana / tofu",
                      "Lounassalaatti, valitse: halloumi tai broilerin sisäfilee", "Currywurst saatavilla myös vegaanisena"]:
            out, _ = day([{"title": title, "diets": []}])
            self.assertNotIn("derived", out[0], title)

    def test_kasviproteiini_on_paateltya_kasvisruokaa(self):
        for title in ["Tofu-wokki", "Soija-seesammarinoitua tofua, wokattuja kasviksia", "Friteerattua halloumia",
                      "Halloum burger", "Palak Paneer"]:
            out, _ = day([{"title": title, "diets": ["G", "L"]}])
            self.assertEqual(out[0].get("derived"), ["K"], title)
            self.assertEqual(out[0]["diets"], ["G", "L"], title)

    def test_kasvislounas_paketin_osat_ovat_kasvisruokaa(self):
        out, _ = day([{"title": "Kasvislounas buffasta", "diets": ["L"], "parts": [
            {"title": "Tortilloja kotijuusto-pähkinätäytteellä", "diets": ["L"]},
            {"title": "Ranskalaisia perunoita", "diets": ["G", "L", "M", "Veg"]}]}])
        self.assertEqual(out[0]["parts"][0].get("derived"), ["K"])
        self.assertNotIn("derived", out[0]["parts"][1])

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


class RetestFixes(unittest.TestCase):
    def test_lihaton_ei_ole_lihaa(self):
        for title in ["Kanatonta pinaattikasvispataa", "Lihaton lasagne", "Kalaton sushi"]:
            self.assertFalse(clean.has_meat(title), title)
        out, w = day([{"title": "Kanatonta pinaattikasvispataa", "diets": ["G", "M", "Veg"]}])
        self.assertEqual(out[0]["diets"], ["G", "M", "Veg"])
        self.assertEqual(w, [])
        self.assertTrue(clean.has_meat("Kanaa ja lihatonta kastiketta"))

    def test_suljettu_ilmoitus_muodossa_kuin_tahansa(self):
        for title in ["Ravintolamme on tänään suljettu", "HOLA AMIGOS, TODAY WE ARE CLOSED"]:
            out, _ = day([{"title": title, "diets": [], "price": None, "desc": "BUT HERE IS OUR WEEKLY LUNCH"},
                          {"title": "BBQ BURRITO", "diets": [], "price": "14,50 €"}])
            self.assertEqual(out[0]["kind"], "closed", title)
            self.assertNotIn("kind", out[1])

    def test_merkintojen_selitysrivi_ei_ole_annos(self):
        out, _ = day([{"title": "= Laktoositon | = Gluteeniton | V = Vegaaninen", "diets": ["G", "L"]},
                      {"title": "Aloo Gobi", "diets": ["G", "L", "K"]}])
        self.assertEqual([x["title"] for x in out], ["Aloo Gobi"])

    def test_sama_lisamyynti_kerran(self):
        out, _ = day([{"title": "Lunch combo with dumplings", "price": "4,50 €", "desc": "Add 3 dumplings // chicken or vegan", "diets": []},
                      {"title": "Lunch combo with dumplings", "price": "4,50 €", "desc": "Add 3 dumplings // chicken or veggie", "diets": []}])
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["kind"], "extra")

    def test_kieliparit_puoliskoina(self):
        fi = [("Intialainen butter chicken", ["G", "L"]), ("Kebabia ja tomaattikastiketta", ["G", "L"]),
              ("Vege kebab", ["K"]), ("Riisiä", ["G", "K"])]
        sv = [("Indisk butter chicken", ["G", "L"]), ("Kebab och tomatsås", ["G", "L"]),
              ("Vegetarisk kebab", ["K"]), ("Ris", ["G", "K"])]
        out, _ = day([{"title": t, "diets": d, "price": None} for t, d in fi + sv], bilingual=True)
        self.assertEqual([x["title"] for x in out], [t for t, _ in fi])
        self.assertEqual(out[0]["alt"], "Indisk butter chicken")
        # BBQ ribsit / BBQ ribs: kumpikaan ei tunnistu ruotsiksi, mutta puoliskot täsmäävät
        fi2 = [("BBQ ribsit", ["G", "L"]), ("Lohkoperunat", ["G", "K"])]
        sv2 = [("BBQ ribs", ["G", "L"]), ("Klyftpotatis", ["G", "K"])]
        out, _ = day([{"title": t, "diets": d, "price": None} for t, d in fi2 + sv2], bilingual=True)
        self.assertEqual([x.get("alt") for x in out], ["BBQ ribs", "Klyftpotatis"])

    def test_kuvauksen_merkinnat_osiksi(self):
        out, _ = day([{"title": "Lounasbuffet", "diets": ["L"], "price": "14,90 €",
                       "desc": "Cajun marinoitu broilerin paistileike g , l Ylikypsä häränrintag , l tomaatti-oliivikastike g , l Yrttilohkotg , l Sokeriherne-paprikag"}],
                     desc_parts=True)
        parts = out[0]["parts"]
        self.assertEqual([p["title"] for p in parts], ["Cajun marinoitu broilerin paistileike", "Ylikypsä häränrinta",
                                                       "Tomaatti-oliivikastike", "Yrttilohkot", "Sokeriherne-paprika"])
        self.assertEqual(parts[1]["diets"], ["G", "L"])
        self.assertEqual(parts[4]["diets"], ["G"])
        self.assertNotIn("desc", out[0])

    def test_numeroidut_kaannokset(self):
        out, _ = day([{"title": "4. Tofuchili intialais-nepalilaiseen tapaan", "diets": ["G", "L", "K"]},
                      {"title": "Tofu Chilli – Indo-Nepali Style", "diets": []}], numbered_translations=True)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["title"], "Tofuchili intialais-nepalilaiseen tapaan")
        self.assertEqual(out[0]["alt"], "Tofu Chilli – Indo-Nepali Style")

    def test_hinta_lisatiedoista(self):
        rest = {"menus": {"0": [{"title": "Butter Chicken", "diets": [], "price": None}]},
                "info": ["Hinta: 10,90 joulutarjous norm / henkilö"], "price": None}
        clean.clean_restaurant(rest, {"source": {}})
        self.assertEqual(rest["price"], "10,90 €")


if __name__ == "__main__":
    unittest.main()
