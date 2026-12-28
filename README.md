# Lounassivut: yhteinen pohja kaikille toimipisteille

Yksi koodipohja usean toimipisteen lounassivuille:

- **ruokis.aihio.fyi**: Rantakadun lounas (`/kokkola`), Ratinan lounas (`/ratina`), Tullin lounas
  (`/tulli`) ja Vaasanpuistikon lounas (`/vaasa`); juuressa valintasivu

Kaikki toimipisteet ovat samassa verkostossa (`sites.json`: `networks`), ja yläpalkin valitsin
näyttää ne kaikki. Vanhat osoitteet ohjataan pysyvästi (301) ruokis.aihio.fyi:hin (`legacyHosts`);
polku ja kysely säilyvät, ja vanhat data-osoitteet (`/lounasdata*.json`) ohjataan `/data/<id>.json`:iin:

- rantakadunlounas.aihio.fyi → `/kokkola`, ratinanlounas.aihio.fyi → `/ratina`
- pinninkatu.aihio.fyi → `/tulli` (Pinninkatu nimettiin Tulliksi 28.12.2026). Vanha avain on
  `legacyIds`-listassa, joten myös `/pinninkatu` ja `/data/pinninkatu.json` ohjataan uuteen.
  Selaimen sivupyyntö vanhaan osoitteeseen saa kerran siirtosivun, joka vie tallennetut
  valinnat (suosikit, alue, retro) uuteen osoitteeseen (`#siirto=…`), koska selaimen tallennus on
  osoitekohtainen. Muut pyynnöt saavat suoran 301:n. Palauteprojekti on yhä `lounas-pinninkatu`.

Verkostoja voi olla useampia: silloin toimipistettä, `sites.json`-tietoja ja dataa ei näytetä toisen
verkoston osoitteessa. Toimipisteen oma osoite (`hosts`) on tuettu, mutta ei käytössä.
`fallbackHosts` (verkoston polut väliaikaisesti toisessa osoitteessa) on tuettu, mutta ei käytössä.

## Rakenne

| Tiedosto | Mitä |
|---|---|
| `sites.json` | Toimipisteet: nimi, sijainti, teema, kuvat, palauteprojekti ja ravintolalista. Hakuskripti, sivu ja Worker lukevat tämän. |
| `restaurants.json` | Ravintolarekisteri: kukin ravintola kerran, myös lähde (lounaat.info, Compass, Sodexo, Jamix…). |
| `scraper/parsers.py` | Lähteiden jäsentimet (siirretty kokkola-lounas-reposta). |
| `scraper/update.py` | Hakee kunkin ravintolan kerran ja kirjoittaa tiedostot `data/<toimipiste>.json`. |
| `scraper/clean.py` | Siivous ja merkintöjen tarkistus ennen julkaisua (ks. alla). |
| `assets/logic.js` | Sivun logiikka ilman DOMia: suodattimet, haku, päivämäärät, kolikko, hinnat, URL-tila. |
| `assets/dos-prompt.js` | Alalaidan DOS-kehote `C:\RUOKIS>_` ja konsoli (HELP, DIR, TYPE, CD, KOLIKKO, RETRO/EXIT, CLS, VER, teeman aikana JOULU): vain sivulla jo oleva data. Kaikilla sivuilla, valintasivulla ja 404-sivulla. |
| `assets/season.js` | Vuodenaikateema kaikille sivuille: joulu 21.12.–6.1. Suomen aikaa joka vuosi (lumisade, köynnös, tervehdys, 404-kuusi). Ei lumisadetta, jos käyttäjä on pyytänyt vähennettyä liikettä; retrossa ASCII-koristeet. Uusi teema lisätään `THEMES`-taulukkoon. |
| `tests/` | Hyväksymistestit (ks. Testit). |
| `index.html` | Sivu. Lukee toimipisteen asetukset `sites.json`-tiedostosta. |
| `tools/` | Piirrosten lähteet (esim. Rantakadun aukio talvi- ja kesäversiona). |
| `worker.js` | Cloudflare Worker: valitsee toimipisteen osoitteesta ja kirjoittaa linkin esikatselun tiedot sivuun. |
| `scheduler.js` | Workerin ajastus: käynnistää päivitysajot arkiaamuisin (ajat: `wrangler.jsonc`), koska GitHubin omat ajastukset myöhästyvät tunteja. Tarvitsee Workerin salaisuuden `GITHUB_TOKEN`. |
| `admin.js` | Ylläpitosivut `/yllapito/`: Cloudflare Access -tarkistus, arkkitehtuurinäkymä (julkaistaan Workerin koodina, ei tiedostona). |
| `architecture.json` | Arkkitehtuurikuvaus: osat, ryhmät ja yhteydet. Tarkistetaan koodista (`tools/architecture.mjs`). Ei julkaista tiedostona. |
| `.github/workflows/update-menus.yml` | Päivitysajo; data tarkistetaan ennen tallennusta. GitHubin oma ajastus on varalla. |
| `.github/workflows/tests.yml` | Testit jokaisesta muutoksesta. |

## Ajastettu päivitys

Cloudflaren Cron Triggerit (`wrangler.jsonc` → `triggers`) kutsuvat `scheduler.js`:ää, joka käynnistää
GitHubin päivitysajon (`update-menus.yml`). Käyttöönotto kerran:

1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token:
   vain repo `ruokis`, Repository permissions → Actions: Read and write. Muita oikeuksia ei tarvita.
2. Cloudflare → Workers & Pages → `ruokis` → Settings → **Variables and Secrets** (ajonaikaiset,
   Production) → Add → tyyppi Secret, nimi `GITHUB_TOKEN`, arvo = token.
   Ei Builds-osan "Variables and secrets" -kohtaan: build-muuttujat näkyvät vain julkaisun
   rakentamisessa, eivät ajastukselle.
3. Tarkistus: Cloudflare → `ruokis` → Settings → Trigger Events näyttää neljä ajastusta, ja
   seuraavan ajastuksen jälkeen GitHubin Actions-listassa näkyy `workflow_dispatch`-ajo.

Ilman tokenia ajastus epäonnistuu ja näkyy virheenä (Past Events, lokit). Tokenin vanhetessa ajot epäonnistuvat (näkyy
Cloudflaren Cron-tapahtumissa); uusi token vaihdetaan samaan salaisuuteen.

## Osoitteet

- **oma osoite**: `hosts`, esim. tulli.example.fi (ei käytössä)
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

## Ruokavaliomerkinnät

Merkinnät tarkoittavat samaa kaikilla sivuilla: **G** gluteeniton, **(G)** gluteeniton pyydettäessä,
**L** laktoositon, **VL** vähälaktoosinen, **M** maidoton, **K** kasvisruoka (voi sisältää maitoa
tai munaa), **Veg** vegaaninen. `scraper/clean.py` tarkistaa merkinnät ennen julkaisua:

- Veg- tai K-merkintä poistetaan, jos annoksen tekstissä on lihaa tai kalaa, ja Veg muuttuu K:ksi,
  jos tekstissä on maitotuotteita, kananmunaa tai hunajaa (vegaaniset korvikkeet huomioidaan).
- Annoksen nimestä päätellään vain selvät tapaukset ("Vegaaninen lounas", "Kasvislounas"); ne
  tallennetaan kenttään `derived` ja näytetään sivulla katkoviivalla.
- Ravintolakohtaiset poikkeukset (`restaurants.json`, `source`): `diet_v: "ignore"` (lähteen V ei
  tarkoita kasvisruokaa), `veg_means: "K"` (lähteen veg = kasvisruoka), `glued_diets: true`
  (merkinnät kiinni sanassa), `bilingual: true` (fi/sv-rivit yhdistetään).
- Päivän tila: `kind: "closed"` (ei lounasta), `"nolist"` (listaa ei saatu), `"extra"` (lisämyynti).
- `access: "staff"`: henkilöstöravintola (ei kolikon arvontaan, listan loppuun).

Sivulla suodattimet ovat monivalinta: kaikkien valittujen on sovittava samaan annokseen. Päätelmät
M ⇒ L ⇒ VL ja Veg ⇒ M, L, K näytetään katkoviivalla. Ravintolat, joiden päivän listassa ei ole
merkintöjä, näytetään suodatettaessa erillisessä "Ei ruokavaliomerkintöjä" -laatikossa.

Datassa `checked` on viimeisimmän hakuajon aika ja `updated` aika, jolloin listojen sisältö
(`contentHash`) viimeksi muuttui.

Hakuskripti merkitsee epäilyttävät rivit (esim. hinta otsikossa, toimipisteteksti) kenttään
`warnings`. Sivu ei näytä niitä, mutta aamutarkistus raportoi ne.

## Paikallinen testaus

```
pip install requests beautifulsoup4 pypdf
python scraper/update.py            # kaikki toimipisteet
python scraper/update.py tulli      # yksi
npx wrangler dev                    # sivu ja Worker osoitteessa http://localhost:8787/tulli
```

## Testit

```
node --test tests/logic.test.mjs                 # suodattimet, haku, päivämäärät, kolikko, URL-tila
python -m unittest discover -s tests             # siivous, Veg-data, julkaistu data, osoitteet
npx wrangler@4 dev --port 8787 --ip 127.0.0.1 &  # selain- ja osoitetestit (Playwright)
BASE=http://127.0.0.1:8787 node --test tests/e2e.test.mjs
```

Sivun tila on osoitteessa: `?paiva=ti&haku=lohi&ruoka=G,M&suosikit=1&alue=Tullintori&lahimmat=1&retro=1`.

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

## Pyhäpäivät

`assets/logic.js` (`holidayFor`) tuntee Suomen pyhät ja aatot yleisellä säännöllä: kiinteät päivät
(uusivuosi, loppiainen, vappu, itsenäisyyspäivä, jouluaatto, joulu- ja tapaninpäivä, uudenvuodenaatto),
pääsiäiseen sidotut (pitkäperjantai, 2. pääsiäispäivä, helatorstai) sekä juhannus ja pyhäinpäivä.
Pyhä lisätään taulukkoon `FIXED_HOLIDAYS` tai `EASTER_HOLIDAYS`. Pyhäpäivänä sivu näyttää nimen
päivänapissa ja otsikossa, ilmoituksen listojen yläpuolella ja viikkomenun tai vakiolounaiden kortissa
huomautuksen, ettei aukioloa ole varmistettu. Yksittäistä paikkaa ei väitetä kiinni ilman lähdettä.

## Arkkitehtuuri-sivu (ylläpito)

`/yllapito/arkkitehtuuri` näyttää palvelun osat ryhmittäin (Ydin, Tiedot, Ulkoiset palvelut,
Julkaisu, ajastus ja valvonta) ja niiden yhteydet nuolina. Osaa klikkaamalla näkyvät sen tiedot.
Yläreunassa ovat ympäristö (prod/dev), Workerin versio, commit, julkaisuaika ja kuvauksen
päivityspäivä. Lähde on `architecture.json`, ei käsin piirretty kuva.

**Ajan tasalla pitäminen**

- `node tools/architecture.mjs --check` (ajetaan CI:ssä joka pushissa ja PR:ssä) lukee
  `wrangler.jsonc`:n (sidokset, ajastukset, lokit), työnkulut (`.github/workflows`, niiden salaisuudet ja
  riippuvuudet), Workerin ympäristömuuttujien nimet, `sites.json`:n osoitteet, `restaurants.json`:n
  listalähteet, koodin ulkoiset osoitteet sekä mahdolliset Dockerfile-, Terraform/OpenTofu- ja
  muut infratiedostot. Jos koodissa on jotain, jota mikään osa ei luettele `detects`-kentässään,
  CI epäonnistuu. Poistunut osa näkyy varoituksena.
- Kun lisäät tai poistat palvelun, salaisuuden, ajastuksen tai ulkoisen osoitteen, päivitä
  `architecture.json` samassa muutoksessa. `node tools/architecture.mjs --write` lisää puuttuvat
  osat luonnoksina (täydennä nimi, rooli, ryhmä ja yhteydet) ja päivittää inventaarion.
  Pelkkä linkki tai lisenssiosoite lisätään `ignoreHosts`-listaan.
- Tiedostoon kirjoitetaan vain nimiä ja julkisia osoitteita, ei koskaan arvoja. Testi
  (`tests/architecture.test.mjs`) tarkistaa, ettei tiedostossa ole tokenin tai tilitunnisteen näköisiä merkkijonoja.

**Näkyvyys**

- Oletuksena (`"public": false`) sivu näkyy vain ylläpitäjälle Cloudflare Accessin takana. Muille se
  on tavallinen 404. Käyttöönotto Cloudflaressa: Zero Trust → Access → Applications → uusi
  self-hosted-sovellus polulle `ruokis.aihio.fyi/yllapito*`, sallittuina ylläpitäjien sähköpostit. Lisää sitten Workerin
  ajonaikaisiin muuttujiin `ACCESS_TEAM_DOMAIN` (esim. `tiimi.cloudflareaccess.com`) ja `ACCESS_AUD`
  (sovelluksen Application Audience -tunniste). Worker tarkistaa Accessin JWT:n allekirjoituksen.
  Ilman näitä muuttujia sivu on piilossa kaikilta.
- `"public": true` näyttää sivun kaikille ilman muuttujien nimiä, osoitteita, tiedostopolkuja ja
  inventaariota (`descriptionPublic`/`labelPublic` korvaavat tekstit, joissa on sisäisiä nimiä).
- Paikallisesti: `npx wrangler dev --var ADMIN_DEV_OPEN:1` avaa sivun vain localhost-osoitteessa.

**Commit-tunniste**: Workerin versio ja julkaisuaika tulevat `CF_VERSION_METADATA`-sidoksesta.
Commit näkyy, jos Workers Buildsin julkaisukomento asettaa sen, esim.
`npx wrangler deploy --var COMMIT_SHA:$WORKERS_CI_COMMIT_SHA` (Cloudflare → ruokis → Settings → Build).
Muuten kohdassa lukee "ei tiedossa".
