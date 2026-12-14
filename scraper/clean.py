"""Datan siivous ja tarkistus ennen julkaisua.

Ajetaan jokaiselle ravintolalle hakemisen jälkeen (update.py). Tehtävät:

1. Raakatekstin vuodot: sanaan liimatut merkinnät ("Kasvislounasgve"), tekstinä jääneet
   merkinnät ("Paholaisenhillo M,G,Veg"), irtoavat välimerkit ("14,00 €.on").
2. Merkintöjen merkitys on sama kaikkialla:
     Veg = vegaaninen (ei eläinperäisiä aineita)
     K   = kasvisruoka (voi sisältää maitoa tai kananmunaa)
   Ristiriitainen merkintä poistetaan: Veg tai K ei jää annokselle, jonka tekstissä on lihaa
   tai kalaa, ja Veg muuttuu K:ksi, jos tekstissä on maitotuotteita, kananmunaa tai hunajaa.
   Jokaisesta korjauksesta tulee varoitus aamutarkistukselle.
3. Nimestä päätelty merkintä ("Vegaaninen lounas", "Kasvislounas") tallennetaan kenttään
   "derived", jotta sivu voi näyttää sen erikseen. Samoin kasviproteiini (tofu, halloumi, falafel,
   paneer...) ilman lihaa tai kalaa tekstissä ja "Kasvislounas"-paketin osat ovat päätelty K.
4. Päivän tila: "Ei lounasta" -rivit merkitään kind = "closed", puuttuva lista kind = "nolist".
5. Lisämyynti ("Add 3 dumplings 4,50 €", "jälkiherkkuna tiramisu 5,90 €") kind = "extra",
   ja saman päivän toistuvat rivit yhdistetään.
6. Kaksikieliset listat (fi/sv): ruotsinkielinen rivi liitetään suomenkielisen pariksi (kenttä "alt").
"""
import re

DIET_ORDER = ["G", "PG", "L", "VL", "M", "K", "Veg"]

# Liha, kala ja äyriäiset (fi / sv / en). Sanan alusta, jotta "porkkana" ei ole kanaa
# ja "lohkoperuna" ei ole lohta. Yhdyssanat, joissa liha on keskellä, luetellaan erikseen.
MEAT_RE = re.compile(
    r"\b(liha|jauhel|pekon|bacon|kinkku|kinkun|skink|kana(?!da)|broiler|kalkkun|nauta|naudan|nöt|härkä(?!pap)"
    r"|härän|possu|porsa|sian\b|sianl|sika|fläsk|lammas|lampaan|makkar|korv(?!apuust)|nakki|chorizo|salami|meetvur"
    r"|lohi|lohta|lohen|lohes|lax|kala(?!mata)|fisk|tonnikal|katkarap|katkarav|räk"
    r"|simpuk|musl|muiku|muikku|silak|siika|siian|kuha|ahven|turska|torsk|sei\b|seiti|kampela|rapu|ravun"
    r"|scampi|prawns?\b|shrimps?\b|tuna\b|salmon\b|chicken\b|kyckling|beef\b|pork\b|ham\b|duck\b|ankka|lamb\b|meat\b|kött|carne\b"
    r"|karaage|chashu|char siu|tonkotsu|anjov|sardiin|poro|poron|hirvi|hirven|peura|villisi|vasikan|riista"
    r"|pulled pork|nyhtöpossu|lihapul|\w*wurst)",
    re.IGNORECASE,
)
MEAT_INSIDE_RE = re.compile(
    r"(savulohi|kirjolohi|graavilohi|lohikeit|jauheliha|naudanliha|porsaanliha|broilerin|kananpoik"
    r"|sianliha|tonnikala|kalakeit|kalapuikk|savuporo|lihaliemi|kanaliemi|chicken broth|kycklingbuljong"
    r"|kananliemi|naudanliemi|lihakeit|lihamureke|lihapata|lihakastik)",
    re.IGNORECASE,
)
# Eläinperäiset, joita kasvisruoassa voi olla, mutta vegaanisessa ei
ANIMAL_RE = re.compile(
    r"(\bmuna(?!koiso)|kananmun|munak(?!oiso)|\bägg|\begg\b|juust|\bost\b|cheese|cheddar|parmesa|mozzarel|mascarpon"
    r"|ricotta|halloum|feta\b|fetaa|fetal|paneer|vuohenj|kerm|grädd|cream\b|smetan|creme fra|crème fra"
    r"|maito|mjölk|milk\b|voissa|voilla\b|voi-|voikast|smör|butter(?! chicken)|jogurt|jugurt|yoghurt|yogurt"
    r"|rahka|kvarg|tzatzik|hunaj|honey|\bhonung|bearnaise|hollandaise|béarnaise)",
    re.IGNORECASE,
)
# Vegaaniseksi merkitty valmiste ("vegaaninen majoneesi", "soijajugurtti") ei ole eläinperäinen
VEGAN_PRODUCT_RE = re.compile(
    r"(vega\w*\s+\w+|kaura\w*|soija\w*|soy\s*\w+|kookos\w*|coconut\s*\w+|vegan\s+\w+|oat\w*|almond\s*\w+|mantelimai\w*"
    r"|riisimai\w*|plant[- ]based\s*\w+|härkis|mö\s*chavre|kasvisjuust\w*|kasvisrahk\w*|vegejuust\w*)",
    re.IGNORECASE,
)
# Annoksen nimi, joka itse kertoo ruokavalion
NAME_VEGAN_RE = re.compile(r"\b(vegaan\w*|vegan\b|vegansk\w*)", re.IGNORECASE)
NAME_VEGETARIAN_RE = re.compile(
    r"^(kasvis\w*|vege\b|vege\w*|vegetar\w*|veggie\w*|grönsak\w*)|\b(kasvislounas|kasvisannos|kasvisruoka"
    r"|kasvispihv\w*|kasvispyöryk\w*|kasviskeit\w*|kasvispizz\w*|kasvispannupizz\w*|vegeburger\w*|veggie\s+burger"
    r"|vegetarisk\w*|vegetarian|päivän kasvis)\b",
    re.IGNORECASE,
)

# Tekstiin jääneet merkinnät, esim. "Paholaisenhillo M,G,Veg" tai "... piripirimajoneesi ve , g"
INLINE_DIETS_RE = re.compile(
    r"(?<=[\wåäö\)])\s*[\(,]?\s*\b((?:g|l|m|vl|veg|ve|pg|k)(?:\s*[,/]\s*(?:g|l|m|vl|veg|ve|pg|k)|\s+(?:g|l|m|vl|veg|ve|pg|k))*)\s*\)?\s*(?=$|[.;])",
    re.IGNORECASE,
)
INLINE_MAP = {"G": "G", "L": "L", "M": "M", "VL": "VL", "VEG": "Veg", "VE": "Veg", "PG": "PG", "K": "K"}
# Sanaan liimatut merkinnät, joissa on vegaanimerkki: "Kasvislounasgve" -> "Kasvislounas" G, Veg
GLUED_VE_RE = re.compile(r"(?<=[a-zåäö]{4})(gve|lve|mve|gmve|glve|gveg|lveg|mveg)$")
# Kaksoisvokaalin perään liimattu merkintä: "kananpoikaal" -> "kananpoikaa" L
GLUED_AFTER_LONG_VOWEL_RE = re.compile(r"(?<=[a-zåäö]{3}(?:aa|ää|ee|ii|oo|uu|yy|öö))(l|m|lm|ml|gl|lg)$")

CLOSED_RE = re.compile(r"^\s*(ei lounasta|ravintola suljettu|suljettu|kiinni tänään|stängt|ingen lunch)\b", re.IGNORECASE)
# Lyhyt ilmoitus ilman hintaa ja merkintöjä: "Ravintolamme on tänään suljettu", "TODAY WE ARE CLOSED"
CLOSED_NOTICE_RE = re.compile(r"\b(suljettu|suljet\w+|closed|stängt|stängd|kiinni)\b", re.IGNORECASE)
# Merkintöjen selitysrivi: "= Laktoositon | = Gluteeniton | V = Vegaaninen"
LEGEND_RE = re.compile(r"=\s*(laktoositon|gluteeniton|maidoton|vegaaninen|kasvis\w*|lactose|gluten|vegan)", re.IGNORECASE)
# Kasviproteiinit, joista annos on kasvisruokaa, jos tekstissä ei ole lihaa tai kalaa
VEG_PROTEIN_RE = re.compile(
    r"\b(tofu\w*|\w*tofu\w*|halloum\w*|falafel\w*|paneer\w*|tempeh\w*|seitan\w*|härkis\w*|nyhtökaura\w*)",
    re.IGNORECASE,
)
# Paketin nimi, joka kertoo osien ruokavalion ("Kasvislounas buffasta")
PACKAGE_VEGAN_RE = re.compile(r"\b(vegaan\w* (?:kasvis)?lounas|vegaanilounas|vegan lunch)\b", re.IGNORECASE)
# "Currywurst ... saatavilla myös vegaanisena": vaihtoehto, ei annoksen oma merkintä
ALSO_VEGAN_RE = re.compile(r"\b(myös|saatavilla|available|also|även|finns)\b[^,.]{0,20}\bvega", re.IGNORECASE)
PACKAGE_VEG_RE = re.compile(r"^(kasvislounas|kasvisannos|kasvisbuffet|vegetarian lunch)\b", re.IGNORECASE)
# Kuvaukseen kirjoitetut osat merkintöineen: "Broilerin paistileike g , l Ylikypsä häränrintag , l ..."
_CODE = r"(?:g|l|m|ve|veg)"
DESC_PART_RE = re.compile(
    rf"(?:\s+|(?<=[a-zåäö]))({_CODE}(?:\s*,\s*{_CODE})+)(?=\s|$)|(?:\s+|(?<=[a-zåäö]{{3}}))({_CODE})(?=\s+[A-ZÅÄÖ]|\s*$)"
)
EXTRA_RE = re.compile(
    r"(^add\b|^lisä(?:ksi|tilaus|annos)?\b|^extra\b|\bjälkiherkku\w*|\bjälkiruoka\w*\s+\d|\blunch combo\b"
    r"|viinilasi|\bwine\b.*\d+\s*cl|^kahvi\s*\+|^\+)",
    re.IGNORECASE,
)

# Ruotsinkieliset rivit (WasaFiika, Scandic Vaasa)
SV_RE = re.compile(
    r"(\boch\b|\bmed\b|\bpå\b|soppa|gryta|\bsås|potatis|kyckling|fläsk|\blax\b|\bris\b|bollar|\bstek|stekt"
    r"|grönsak|frestelse|kött|räkor|svamp|blomkål|rödbet|rostad|örter|vegetarisk|marockansk|italiensk"
    r"|klyft|indisk|kebab och|\bsallad|jullunch|\bfisk|biff|korv|\bskink|\bsill|torsk|kål\b)",
    re.IGNORECASE,
)

PLACEHOLDER_TITLE = "Päivän lista ei ole saatavilla – katso ravintolan omilta sivuilta"


def order(diets) -> list:
    s = set(diets)
    if "G" in s:
        s.discard("PG")
    if "Veg" in s:
        s.discard("K")  # vegaaninen on aina myös kasvisruokaa; näytetään vain Veg
    return [d for d in DIET_ORDER if d in s]


def _text(entry: dict, extra: str = "") -> str:
    return " ".join(filter(None, [entry.get("title"), entry.get("desc"), extra]))


# "Kanatonta", "lihaton", "kalaton": ilman lihaa, ei lihaa
MEAT_FREE_RE = re.compile(r"\b\w*(kana|liha|kala|possu|nauta|lohi|kinkku|pekoni|makkara)t(o|ö)n\w*", re.IGNORECASE)


def has_meat(text: str) -> bool:
    text = MEAT_FREE_RE.sub(" ", text)
    return bool(MEAT_RE.search(text) or MEAT_INSIDE_RE.search(text))


def has_animal_product(text: str) -> bool:
    cleaned = VEGAN_PRODUCT_RE.sub(" ", text)
    return bool(ANIMAL_RE.search(cleaned))


def _strip_inline_diets(text: str):
    """'Paholaisenhillo M,G,Veg' -> ('Paholaisenhillo', ['M', 'G', 'Veg'])."""
    if not text:
        return text, []
    found = []

    def repl(m):
        tokens = re.split(r"[\s,/]+", m.group(1).strip())
        mapped = [INLINE_MAP.get(t.upper()) for t in tokens]
        # Yksittäinen "k" tai "l" voi olla sanan osa; hyväksytään vain, jos kaikki ovat merkintöjä
        if not all(mapped) or (len(tokens) == 1 and tokens[0].lower() in ("k",) ):
            return m.group(0)
        found.extend(mapped)
        return ""

    out = INLINE_DIETS_RE.sub(repl, text)
    return re.sub(r"\s{2,}", " ", out).strip(" ,"), found


def fix_text(entry: dict, glued: bool = False) -> list:
    """Korjaa raakatekstin vuodot paikallaan ja lisää tekstistä löytyneet merkinnät.

    Kuvauksen lopun merkinnät ("... piripirimajoneesi ve , g") koskevat annosta vain, jos
    annoksella ei ole muita merkintöjä; ne voivat koskea myös vain yhtä osaa
    ("paholaisenhilloa M,G,Veg"), joten ristiriidan sattuessa ne poistetaan (validate_diets).
    """
    found = []
    title = entry.get("title") or ""
    m = GLUED_VE_RE.search(title)
    if m:
        codes = m.group(1)
        found += ["Veg"] + [c.upper() for c in codes.replace("veg", "").replace("ve", "")]
        title = title[: m.start()]
    m = GLUED_AFTER_LONG_VOWEL_RE.search(title)
    if m:
        found += [c.upper() for c in m.group(1)]
        title = title[: m.start()]
    # "Maman joululounas 20eg" -> hinta 20,00 € ja merkintä G
    m = re.search(r"\s(\d{1,3})(?:[,.](\d{1,2}))?\s*(?:e|€|eur)([glm]{0,3})$", title, re.IGNORECASE)
    if m and not entry.get("price"):
        entry["price"] = f"{m.group(1)},{(m.group(2) or '00').ljust(2, '0')} €"
        found += [c.upper() for c in m.group(3)]
        title = title[: m.start()]
    if glued:
        # Ravintola kirjoittaa merkinnät kiinni sanaan: "kasviksial" -> "kasviksia" L
        m = re.search(r"(?<=[a-zåäö]{4}[aeiouyäö])([lgm]{1,3})$", title)
        if m and len(set(m.group(1))) == len(m.group(1)):
            found += [c.upper() for c in m.group(1)]
            title = title[: m.start()]
    title, inline = _strip_inline_diets(title)
    found += inline
    # "Chili con carnea jauhelihasta a, *" -> allergiaohjelman merkit ja tähdet pois
    title = re.sub(r"(\s+[a*](?:\s*,\s*[a*])*\s*,?\s*\*?)+$", "", title)
    title = re.sub(r"\s+\*+(\s|$)", r"\1", title).strip(" ,")
    title = re.sub(r"\s+[a*](?:\s*,\s*[a*])*\s*,\s*(?=[A-ZÅÄÖ])", ", ", title)
    entry["title"] = title
    if found:
        entry["diets"] = order(set(entry.get("diets") or []) | set(found))
    if entry.get("desc"):
        desc, inline = _strip_inline_diets(entry["desc"])
        desc = re.sub(r"€\.\s*on\b", "€ on", desc)
        entry["desc"] = desc.strip()
        if inline and not entry.get("diets"):
            entry["diets"] = order(inline)
            entry["_fromDesc"] = order(inline)
    return found


def fix_info_line(line: str) -> str:
    """Lisätietorivit: "hinta 14,00 €.on , eläkeläishinta" -> "hinta 14,00 €, eläkeläishinta"."""
    line = re.sub(r"€\.\s*on\s*,", "€,", line)
    line = re.sub(r"€\.\s*on\b", "€", line)
    line = re.sub(r"\s+,", ",", line)
    return re.sub(r"\s{2,}", " ", line).strip()


def validate_diets(entry: dict, context: str = "", package_hint: str = None) -> list:
    """Poistaa ristiriitaiset Veg/K-merkinnät ja lisää nimestä pääteltävät. Palauttaa varoitukset."""
    warnings = []
    diets = set(entry.get("diets") or [])
    derived = set(entry.get("derived") or [])
    text = _text(entry, context)
    name = entry.get("title") or ""

    if not diets & {"Veg", "K"}:
        if ALSO_VEGAN_RE.search(name):
            pass
        elif NAME_VEGAN_RE.search(name):
            derived.add("Veg")
        elif NAME_VEGETARIAN_RE.search(name):
            derived.add("K")
        elif package_hint:
            # Osa paketista, jonka nimi on esim. "Kasvislounas buffasta"
            derived.add(package_hint)
        elif VEG_PROTEIN_RE.search(text):
            # Tofu, halloumi, falafel...: kasvisruokaa, jos tekstissä ei ole lihaa (tarkistetaan alla)
            derived.add("K")
    meat = has_meat(text)
    if meat:
        if diets & {"Veg", "K"}:
            warnings.append(f"Veg/K poistettu, tekstissä lihaa tai kalaa: {name[:70]}")
        diets -= {"Veg", "K"}
        derived -= {"Veg", "K"}
    elif has_animal_product(text):
        if "Veg" in diets:
            warnings.append(f"Veg -> K, tekstissä maitoa, munaa tai hunajaa: {name[:70]}")
            diets.discard("Veg")
            diets.add("K")
        if "Veg" in derived:
            derived.discard("Veg")
            derived.add("K")
    from_desc = entry.pop("_fromDesc", None)
    if from_desc and warnings:
        # Kuvauksen merkinnät olivat ristiriidassa annoksen kanssa: ne koskivat vain osaa annoksesta
        diets -= set(from_desc)
        warnings.append(f"kuvauksen merkinnät {','.join(from_desc)} eivät koske koko annosta: {name[:60]}")
    derived -= diets
    if "Veg" in diets:
        derived.discard("K")
    entry["diets"] = order(diets)
    if derived:
        entry["derived"] = order(derived)
    else:
        entry.pop("derived", None)
    return warnings


def _is_swedish(title: str) -> bool:
    return bool(SV_RE.search(title)) and not re.search(r"[a-zåäö]+(ssa|ssä|lla|llä|sta|stä|ineen|tta|ttä)\b", title, re.IGNORECASE)


def merge_languages(items: list) -> list:
    """fi/sv-parit: jos päivän rivit jakautuvat tasan kahteen kieleen, sv-rivi liitetään fi-rivin pariksi."""
    regular = [it for it in items if not it.get("kind")]
    sv = [it for it in regular if _is_swedish(it["title"])]
    fi = [it for it in regular if not _is_swedish(it["title"])]
    pairs = {}
    if sv and len(sv) == len(fi):
        pairs = {id(f): s for f, s in zip(fi, sv) if f.get("price") == s.get("price")}
    if not sv or len(pairs) != len(fi):
        # Kieli ei aina tunnistu ("Indisk butter chicken"): jos rivit ovat kahtena samanlaisena
        # puoliskona (fi ensin, sv perässä) ja hinnat sekä merkinnät täsmäävät pareittain, ne yhdistetään.
        half = len(regular) // 2
        first, second = regular[:half], regular[half:]
        if not half or len(regular) % 2 or not any(_is_swedish(it["title"]) for it in second):
            return items
        if any(_is_swedish(it["title"]) for it in first):
            return items
        if any(f.get("price") != s.get("price") or f.get("diets") != s.get("diets") for f, s in zip(first, second)):
            return items
        fi, sv = first, second
        pairs = {id(f): s for f, s in zip(fi, sv)}
    out = []
    for it in items:
        if any(it is s for s in sv):
            continue
        if id(it) in pairs:
            s = pairs[id(it)]
            it = dict(it)
            it["alt"] = s["title"]
            it["diets"] = order(set(it.get("diets") or []) & set(s.get("diets") or []) or it.get("diets") or [])
        out.append(it)
    return out


def split_desc_parts(item: dict) -> bool:
    """Kuvaukseen kirjoitetut osat merkintöineen omiksi osikseen (source.desc_parts).

    "Cajun broilerin paistileike g , l Ylikypsä häränrintag , l Yrttilohkotg" ->
    osat "Cajun broilerin paistileike" (G, L), "Ylikypsä häränrinta" (G, L), "Yrttilohkot" (G).
    """
    desc = item.get("desc") or ""
    if item.get("parts") or not desc:
        return False
    parts, pos = [], 0
    for m in DESC_PART_RE.finditer(desc):
        text = desc[pos:m.start()].strip(" ,")
        codes = re.split(r"\s*,\s*", (m.group(1) or m.group(2)).strip())
        pos = m.end()
        if not text:
            continue
        parts.append({"title": text[:1].upper() + text[1:], "diets": order(INLINE_MAP[c.upper()] for c in codes)})
    rest = desc[pos:].strip(" ,")
    if len(parts) < 2:
        return False
    if rest:
        parts.append({"title": rest[:1].upper() + rest[1:], "diets": []})
    item["parts"] = parts
    item.pop("desc", None)
    return True


def merge_numbered_translations(items: list) -> list:
    """Numeroitu rivi ja sen käännös perässä (Sunsari):
    "4. Tofuchili intialais-nepalilaiseen tapaan" G, L, K + "Tofu Chilli – Indo-Nepali Style"
    -> yksi rivi, käännös kenttään "alt". Otsikkorivi, jonka kuvaus alkaa numerolla, saa kuvauksen otsikoksi."""
    out = []
    for it in items:
        if it.get("kind"):
            out.append(it)
            continue
        if re.match(r"^\d+\.\s", it.get("desc") or "") and not re.search(r"\d", it.get("title") or ""):
            it = dict(it)
            it["title"] = it.pop("desc")
        prev = out[-1] if out else None
        if (
            prev is not None and not prev.get("kind") and "alt" not in prev
            and re.match(r"^\d+\.\s", prev.get("title") or "")
            and not re.match(r"^\d+\.\s", it.get("title") or "")
            and not it.get("diets") and not it.get("price")
        ):
            prev["alt"] = it["title"]
            continue
        out.append(it)
    for it in out:
        if re.match(r"^\d+\.\s", it.get("title") or ""):
            it["title"] = re.sub(r"^\d+\.\s+", "", it["title"])
    return out


def _price_value(price):
    m = re.search(r"(\d{1,3})(?:[.,](\d{1,2}))?", price or "")
    return float(f"{m.group(1)}.{(m.group(2) or '0')}") if m else None


def clean_day(items: list, spec: dict) -> tuple:
    """Siivoaa yhden päivän rivit. Palauttaa (rivit, varoitukset)."""
    warnings = []
    source = spec.get("source") or {}
    out = []
    seen = set()
    for item in items:
        item = dict(item)
        if item.get("title") == PLACEHOLDER_TITLE:
            item["kind"] = "nolist"
            out.append(item)
            continue
        fix_text(item, source.get("glued_diets", False))
        if source.get("diet_v") == "ignore":
            # Lähteen "V" ei tarkoita kasvisruokaa (WasaFiika), joten siitä tullut K jätetään pois
            item["diets"] = [d for d in item.get("diets") or [] if d != "K"]
        if source.get("veg_means") == "K":
            # Intialaisten ravintoloiden "veg" = kasvisruoka, ei välttämättä vegaaninen
            for entry in [item, *(item.get("parts") or [])]:
                entry["diets"] = order(["K" if d == "Veg" else d for d in entry.get("diets") or []])
        title = item.get("title") or ""
        if LEGEND_RE.search(title):
            continue
        if any(re.search(rx, title, re.IGNORECASE) for rx in source.get("drop_lines") or []):
            continue
        if source.get("desc_parts"):
            split_desc_parts(item)
        notice = (
            len(title) < 80 and not item.get("price") and not item.get("diets") and not item.get("parts")
            and CLOSED_NOTICE_RE.search(title)
        )
        if CLOSED_RE.search(title) or notice:
            item["kind"] = "closed"
            item["price"] = None
            item["diets"] = []
            item.pop("parts", None)
        if not item.get("kind"):
            price = _price_value(item.get("price"))
            if EXTRA_RE.search(item.get("title") or "") or (
                price is not None and price < 7 and EXTRA_RE.search(item.get("desc") or "")
            ):
                item["kind"] = "extra"
        if item.get("kind") == "extra":
            # Sama lisämyynti eri sanoin ("chicken or vegan" / "chicken or veggie") näytetään kerran
            key = repr(("extra", title.lower(), item.get("price")))
        else:
            key = repr(sorted((k, repr(v)) for k, v in item.items()))
        if key in seen:
            continue
        seen.add(key)

        if item.get("parts"):
            parts = []
            hint = "Veg" if PACKAGE_VEGAN_RE.search(title) else "K" if PACKAGE_VEG_RE.search(title) else None
            for part in item["parts"]:
                part = dict(part)
                fix_text(part, source.get("glued_diets", False))
                warnings += validate_diets(part, package_hint=hint)
                parts.append(part)
            item["parts"] = parts
            if item.get("diets"):
                common = set.intersection(*(set(p.get("diets") or []) for p in parts)) if parts else set()
                item["diets"] = order(set(item["diets"]) & common) if common else []
        elif not item.get("kind"):
            warnings += validate_diets(item)
        item.pop("_fromDesc", None)
        for part in item.get("parts") or []:
            part.pop("_fromDesc", None)
        out.append(item)

    if source.get("numbered_translations"):
        out = merge_numbered_translations(out)
    if source.get("bilingual"):
        out = merge_languages(out)
    # Suljettu-ilmoitus yksinään: päivällä ei ole lounasta
    return out, warnings


def clean_restaurant(rest: dict, spec: dict) -> list:
    """Siivoaa ravintolan kaikki päivät ja lisätiedot paikallaan. Palauttaa varoitukset."""
    warnings = []
    for key in sorted(rest.get("menus") or {}):
        items, w = clean_day(rest["menus"][key], spec)
        rest["menus"][key] = items
        day = ["ma", "ti", "ke", "to", "pe"][int(key)]
        warnings += [f"{day}: {x}" for x in w]
    if rest.get("info"):
        rest["info"] = list(dict.fromkeys(fix_info_line(x) for x in rest["info"]))
    if not rest.get("price") and not any(
        it.get("price") for items in (rest.get("menus") or {}).values() for it in items
    ):
        # Hinta vain lisätiedoissa: "Hinta: 10,90 joulutarjous norm / henkilö"
        for line in rest.get("info") or []:
            m = re.search(r"\bhinta\b\D{0,12}(\d{1,2})[,.](\d{2})", line, re.IGNORECASE)
            if m:
                rest["price"] = f"{m.group(1)},{m.group(2)} €"
                break
    return warnings


def content_signature(restaurants: list) -> str:
    """Tiiviste listojen sisällöstä (ei aikaleimoja), jolla tunnistetaan todellinen muutos."""
    import hashlib
    import json

    keep = [
        {k: r.get(k) for k in ("id", "name", "menus", "info", "staticNote", "price", "hours")}
        for r in restaurants
    ]
    raw = json.dumps(keep, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
