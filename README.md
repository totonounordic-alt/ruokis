# Lounassivut: yhteinen pohja kaikille toimipisteille

Yksi koodipohja usean toimipisteen lounassivuille:

- **Pinninkadun lounas** (Tampere): https://pinninkatu.aihio.fyi – erillinen sivusto
- **ruokis.aihio.fyi**: Rantakadun lounas (`/kokkola`), Ratinan lounas (`/ratina`) ja
  Vaasanpuistikon lounas (`/vaasa`); juuressa valintasivu

Toimipisteet kuuluvat verkostoihin (`sites.json`: `networks`). Yläpalkin valitsin näyttää vain
saman verkoston toimipisteet, eikä verkostojen välillä linkitetä. Ennen kuin ruokis.aihio.fyi
on otettu käyttöön, sen polut toimivat väliaikaisesti myös osoitteessa pinninkatu.aihio.fyi
(`fallbackHosts`). Vanhat osoitteet rantakadunlounas.aihio.fyi ja ratinanlounas.aihio.fyi
ohjataan uusiin (`legacyHosts`), kun ne on liitetty tähän Workeriin.

## Rakenne

| Tiedosto | Mitä |
|---|---|
| `sites.json` | Toimipisteet: nimi, sijainti, teema, kuvat, palauteprojekti ja ravintolalista. Hakuskripti, sivu ja Worker lukevat tämän. |
| `restaurants.json` | Ravintolarekisteri: kukin ravintola kerran, myös lähde (lounaat.info, Compass, Sodexo, Jamix…). |
| `scraper/parsers.py` | Lähteiden jäsentimet (siirretty kokkola-lounas-reposta). |
| `scraper/update.py` | Hakee kunkin ravintolan kerran ja kirjoittaa tiedostot `data/<toimipiste>.json`. |
| `index.html` | Sivu. Lukee toimipisteen asetukset `sites.json`-tiedostosta. |
| `tools/` | Piirrosten lähteet (esim. Rantakadun aukio talvi- ja kesäversiona). |
| `worker.js` | Cloudflare Worker: valitsee toimipisteen osoitteesta ja kirjoittaa linkin esikatselun tiedot sivuun. |
| `.github/workflows/update-menus.yml` | Päivitysajot arkiaamuisin. |

## Osoitteet

- **oma osoite**: `hosts`, esim. pinninkatu.aihio.fyi
- **polku verkoston osoitteessa**: esim. ruokis.aihio.fyi/vaasa
- tuntemattomassa osoitteessa (paikallinen testaus) näytetään `defaultSite`, ja polut toimivat.
  Ilman Workeria voi käyttää myös `?paikka=vaasa`.

## Toimipisteen lisääminen

1. Lisää ravintolat `restaurants.json`-tiedostoon (koordinaatit esim. OpenStreetMapista).
2. Lisää toimipiste `sites.json`-tiedostoon. Kun `published` on `false`, toimipiste ei näy vielä missään.
3. Lisää teema (`:root[data-theme="…"]`) ja kuvat `assets/`-kansioon. Kuvitus voi vaihtua
   vuodenajan mukaan: `hero.winterImage`, `hero.winterMonths` ja `ogImageWinter`.
4. Lisää aladomain Cloudflaressa Workerin Custom domains -asetuksiin.

## Lähdetyypit (restaurants.json → source.type)

| Tyyppi | Kentät |
|---|---|
| `lounaat_info` | `url`, valinnainen `package_title` |
| `compass` | `url` (Compass Groupin ravintolasivu) |
| `sodexo` | `id` (Sodexon weekly_json-rajapinnan tunniste), `url` |
| `jamix` | `kitchen`, valinnainen `customer` |
| `static` | `items` (kiinteä viikkotarjous), `url` |

Hakuskripti merkitsee epäilyttävät rivit (esim. hinta otsikossa, toimipisteteksti) kenttään
`warnings`. Sivu ei näytä niitä, mutta aamutarkistus raportoi ne.

## Paikallinen testaus

```
pip install requests beautifulsoup4 pypdf
python scraper/update.py            # kaikki toimipisteet
python scraper/update.py pinninkatu # yksi
npx wrangler dev                    # sivu ja Worker osoitteessa http://localhost:8787/pinninkatu
```

## Retrotila (luonnos)

`?retro=1` sivun osoitteen perässä vaihtaa sivun EGA-tyyliin (16 väriä, IBM VGA -kirjasin,
DOS-ikkunat, F-näppäimet), ja `?retro=0` palauttaa normaalin tilan. Valinta muistetaan selaimessa.
Kuvitusten pikseliversiot (`assets/*-ega.png`) tehdään komennolla
`python tools/ega.py assets/<kuva>.svg …`.

## Lisenssit ja tietolähteet

- **Koodi** on MIT-lisenssin alainen (`LICENSE`).
- **Kuvitukset** kansiossa `assets/` (piirrokset, faviconit ja linkin esikatselukuvat) on
  julkaistu lisenssillä [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fi).
  Käyttö on sallittua, kun tekijä ja tämä repo mainitaan.
- **Retrotilan kirjasin** (`assets/fonts/ibm-vga-8x16.woff`) on The Ultimate Oldschool PC Font
  Packista (VileR), lisenssi CC BY-SA 4.0. Ks. `assets/fonts/README.md`.
- **Ruokalistadata ei kuulu projektin lisenssien piiriin.** Kansion `data/` listat, hinnat ja
  muut tiedot kootaan ravintoloiden omilta sivuilta ja lounaslistapalveluista (mm. lounaat.info,
  Compass Group, Sodexo), ja ne kuuluvat ravintoloille ja kyseisille palveluille. Jokaisen
  ravintolan lähde näkyy sivulla ja datan `source`-kentässä. Ks. [`data/README.md`](data/README.md).
- Projekti ei ole minkään ravintolan, kauppakeskuksen tai yrityksen virallinen palvelu.
