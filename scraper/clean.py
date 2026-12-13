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
   "derived", jotta sivu voi näyttää sen erikseen. Arvauksia (esim. "tofu") ei tehdä.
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
    r"|pulled pork|nyhtöpossu|lihapul)",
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
EXTRA_RE = re.compile(
    r"(^add\b|^lisä(?:ksi|tilaus|annos)?\b|^extra\b|\bjälkiherkku\w*|\bjälkiruoka\w*\s+\d|\blunch combo\b"
    r"|viinilasi|\bwine\b.*\d+\s*cl|^kahvi\s*\+|^\+)",
    re.IGNORECASE,
)

# Ruotsinkieliset rivit (WasaFiika, Scandic Vaasa)
SV_RE = re.compile(
    r"(\boch\b|\bmed\b|\bpå\b|soppa|gryta|\bsås|potatis|kyckling|fläsk|\blax\b|\bris\b|bollar|\bstek|stekt"
    r"|grönsak|frestelse|kött|räkor|svamp|blomkål|rödbet|rostad|örter|vegetarisk|marockansk|italiensk"
    r"|klyft|\bsallad|jullunch|\bfisk|biff|korv|\bskink|\bsill|torsk|kål\b)",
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


def has_meat(text: str) -> bool:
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


def validate_diets(entry: dict, context: str = "") -> list:
    """Poistaa ristiriitaiset Veg/K-merkinnät ja lisää nimestä pääteltävät. Palauttaa varoitukset."""
    warnings = []
    diets = set(entry.get("diets") or [])
    derived = set(entry.get("derived") or [])
    text = _text(entry, context)
    name = entry.get("title") or ""

    if not diets & {"Veg", "K"}:
        if NAME_VEGAN_RE.search(name):
            derived.add("Veg")
        elif NAME_VEGETARIAN_RE.search(name):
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
    if not sv or len(sv) != len(fi):
        return items
    pairs = {id(f): s for f, s in zip(fi, sv) if f.get("price") == s.get("price")}
    if len(pairs) != len(fi):
        return items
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
        if CLOSED_RE.search(item.get("title") or ""):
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
        key = repr(sorted((k, repr(v)) for k, v in item.items()))
        if key in seen:
            continue
        seen.add(key)

        if item.get("parts"):
            parts = []
            for part in item["parts"]:
                part = dict(part)
                fix_text(part, source.get("glued_diets", False))
                warnings += validate_diets(part)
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
