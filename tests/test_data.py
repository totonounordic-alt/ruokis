"""Julkaisun tarkistus: julkaistu data ja osoitteet (sites.json).

Ajetaan sekä testeissä että hakuajossa ennen tallennusta (.github/workflows/update-menus.yml),
joten virheellistä dataa ei julkaista.
"""
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scraper"))

import clean  # noqa: E402

with open(os.path.join(ROOT, "sites.json"), encoding="utf-8") as f:
    CONF = json.load(f)
with open(os.path.join(ROOT, "restaurants.json"), encoding="utf-8") as f:
    REGISTRY = json.load(f)["restaurants"]

DATA = {}
for site_id, site in CONF["sites"].items():
    path = os.path.join(ROOT, site["data"])
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            DATA[site_id] = json.load(f)

KNOWN_DIETS = set(clean.DIET_ORDER)
STAMP_RE = re.compile(r"^\d{2}\.\d{2}\.\d{4} klo \d{2}\.\d{2}$")
# Raakatekstin vuodot, joita ei saa julkaista
LEAK_RES = [
    (re.compile(r"[a-zåäö]{4}(gve|lve|gveg)\b"), "liimattu merkintä"),
    (re.compile(r"€\.\s*on\b"), "irrallinen €.on"),
    (re.compile(r"\s(?:G|L|M|VL|Veg|VE)(?:\s*,\s*(?:G|L|M|VL|Veg|VE)){1,}\s*$"), "merkinnät tekstinä"),
    (re.compile(r"\(\s*(?:G|L|M)(?:\s*,\s*(?:G|L|M))*\s+[A-ZÅÄÖ]"), "sulkematon merkintäsulku"),
]


def entries():
    for site_id, data in DATA.items():
        for rest in data["restaurants"]:
            for day, items in rest["menus"].items():
                for item in items:
                    for entry in [item, *(item.get("parts") or [])]:
                        yield site_id, rest, day, item, entry


class PublishedData(unittest.TestCase):
    def test_rakenne_ja_aikaleimat(self):
        for site_id, data in DATA.items():
            with self.subTest(site=site_id):
                self.assertEqual(data["site"], site_id)
                self.assertRegex(data["week"], r"^\d{4}-W\d{2}$")
                self.assertRegex(data["updated"], STAMP_RE)
                self.assertRegex(data.get("checked", ""), STAMP_RE)
                self.assertEqual(data.get("contentHash"), clean.content_signature(data["restaurants"]))
                ids = [r["id"] for r in data["restaurants"]]
                self.assertEqual(sorted(ids), sorted(CONF["sites"][site_id]["restaurants"]))
                for rest in data["restaurants"]:
                    self.assertEqual(sorted(rest["menus"]), ["0", "1", "2", "3", "4"], rest["id"])

    def test_merkinnat_ovat_tunnettuja(self):
        for site_id, rest, day, item, entry in entries():
            unknown = set(entry.get("diets") or []) - KNOWN_DIETS
            self.assertFalse(unknown, f"{site_id}/{rest['id']}/{day}: {entry['title']} {unknown}")
            unknown = set(entry.get("derived") or []) - KNOWN_DIETS
            self.assertFalse(unknown, f"{site_id}/{rest['id']}/{day}: {entry['title']} {unknown}")

    def test_veg_ja_k_eivat_ole_liha_tai_kala_annoksessa(self):
        for site_id, rest, day, item, entry in entries():
            marks = set(entry.get("diets") or []) | set(entry.get("derived") or [])
            if marks & {"Veg", "K"}:
                text = " ".join(filter(None, [entry.get("title"), entry.get("desc")]))
                self.assertFalse(clean.has_meat(text), f"{site_id}/{rest['id']}/{day}: {text}")

    def test_veg_ei_ole_maitoa_munaa_tai_hunajaa(self):
        for site_id, rest, day, item, entry in entries():
            if "Veg" in (entry.get("diets") or []) or "Veg" in (entry.get("derived") or []):
                text = " ".join(filter(None, [entry.get("title"), entry.get("desc")]))
                self.assertFalse(clean.has_animal_product(text), f"{site_id}/{rest['id']}/{day}: {text}")

    def test_ei_raakatekstin_vuotoja(self):
        for site_id, rest, day, item, entry in entries():
            for field in ("title", "desc"):
                text = entry.get(field) or ""
                for rx, name in LEAK_RES:
                    self.assertIsNone(rx.search(text), f"{name}: {site_id}/{rest['id']}/{day}: {text}")
        for site_id, data in DATA.items():
            for rest in data["restaurants"]:
                for line in rest.get("info") or []:
                    self.assertNotRegex(line, r"€\.\s*on\b")

    def test_paivan_tila_on_merkitty(self):
        for site_id, rest, day, item, entry in entries():
            if entry is item and item.get("title") == clean.PLACEHOLDER_TITLE:
                self.assertEqual(item.get("kind"), "nolist")
            if entry is item and re.match(r"^ei lounasta\b", item.get("title") or "", re.IGNORECASE):
                self.assertEqual(item.get("kind"), "closed")

    def test_henkilostoravintola_on_merkitty(self):
        for site_id, data in DATA.items():
            for rest in data["restaurants"]:
                self.assertEqual(rest.get("access"), REGISTRY[rest["id"]].get("access"), rest["id"])


class Domains(unittest.TestCase):
    """Yksi kanoninen osoite per toimipiste, vanhat osoitteet ohjataan, verkostot erillään."""

    def test_jokaisella_toimipisteella_on_verkosto_jolla_on_osoite(self):
        for site_id, site in CONF["sites"].items():
            net = CONF["networks"].get(site.get("network"))
            self.assertIsNotNone(net, site_id)
            self.assertTrue(net.get("hosts"), site_id)

    def test_osoite_kuuluu_vain_yhdelle_toimipisteelle_tai_verkostolle(self):
        seen = {}
        for site_id, site in CONF["sites"].items():
            for host in site.get("hosts", []) + site.get("legacyHosts", []):
                self.assertNotIn(host, seen, f"{host}: {site_id} ja {seen.get(host)}")
                seen[host] = site_id
        net_hosts = [h for n in CONF["networks"].values() for h in n.get("hosts", [])]
        self.assertEqual(len(net_hosts), len(set(net_hosts)))
        for host in seen:
            if host not in net_hosts:
                continue
            owner = CONF["sites"][seen[host]]["network"]
            self.assertIn(host, CONF["networks"][owner]["hosts"])

    def test_vanha_osoite_ei_ole_minkaan_verkoston_osoite(self):
        legacy = {h for s in CONF["sites"].values() for h in s.get("legacyHosts", [])}
        for net in CONF["networks"].values():
            self.assertFalse(legacy & set(net.get("hosts", []) + net.get("fallbackHosts", [])))

    def test_tulli_ruokis_verkostossa_pinninkatu_vanhana_osoitteena(self):
        # Pinninkatu nimettiin Tulliksi ja yhdistettiin ruokis-verkostoon (28.12.2026)
        self.assertNotIn("pinninkatu", CONF["sites"])
        tulli = CONF["sites"]["tulli"]
        self.assertEqual(tulli["network"], "ruokis")
        self.assertEqual(tulli["hosts"], [])
        self.assertEqual(tulli["legacyHosts"], ["pinninkatu.aihio.fyi"])
        self.assertEqual(tulli["legacyIds"], ["pinninkatu"])
        self.assertEqual(tulli["data"], "data/tulli.json")
        self.assertEqual(tulli["feedbackProject"], "lounas-pinninkatu")  # palautteiden jatkuvuus
        self.assertEqual(list(CONF["networks"]), ["ruokis"])
        self.assertEqual(list(CONF["sites"]), ["kokkola", "ratina", "tulli", "vaasa"])
        self.assertEqual(CONF["defaultSite"], "tulli")

    def test_samat_toimipisteet_kaikissa_osoitteissa(self):
        # Ratina ja Kokkola tulevat vain ruokis-datasta (data/<id>.json); vanha repo ei enää julkaise omaa dataansa
        for site_id in ("ratina", "kokkola"):
            self.assertEqual(CONF["sites"][site_id]["data"], f"data/{site_id}.json")
            self.assertEqual(CONF["sites"][site_id]["network"], "ruokis")


if __name__ == "__main__":
    unittest.main()
