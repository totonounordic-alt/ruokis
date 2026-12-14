// Selain- ja osoitetestit paikallista Workeria vasten.
//   npx wrangler@4 dev --port 8787 --ip 127.0.0.1
//   BASE=http://127.0.0.1:8787 node --test tests/e2e.test.mjs
// Vanhojen osoitteiden silta (repo kokkola-lounas) testataan, kun BRIDGE on annettu:
//   npx wrangler@4 dev -c ../kokkola-lounas/wrangler.jsonc -c wrangler.jsonc --port 8788
//   BRIDGE=http://127.0.0.1:8788 ...
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const BASE = process.env.BASE;
const BRIDGE = process.env.BRIDGE;
const skip = !BASE && "BASE puuttuu (käynnistä wrangler dev)";

// HTTP-pyyntö valitulla Host-otsakkeella (selain ei salli Hostin vaihtamista)
function get(base, path, host) {
  return new Promise((resolve, reject) => {
    const u = new URL(path, base);
    const req = http.get({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: { host } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
  });
}
const siteOf = (body) => (body.match(/data-site="([a-z]+)"/) || [])[1];

// ---------------------------------------------------------------- domainit
test("domainit: pinninkatu.aihio.fyi juuressa Pinninkatu, polkuina ruokis-toimipisteet (väliaikainen)", { skip }, async () => {
  assert.equal(siteOf((await get(BASE, "/", "pinninkatu.aihio.fyi")).body), "pinninkatu");
  for (const id of ["kokkola", "ratina", "vaasa"]) {
    const r = await get(BASE, "/" + id, "pinninkatu.aihio.fyi");
    assert.equal(r.status, 200, id);
    assert.equal(siteOf(r.body), id);
  }
});

test("domainit: ruokis.aihio.fyi näyttää vain oman verkostonsa (ei Pinninkatua)", { skip }, async () => {
  const home = await get(BASE, "/", "ruokis.aihio.fyi");
  assert.equal(home.status, 200);
  for (const id of ["kokkola", "ratina", "vaasa"]) assert.match(home.body, new RegExp(`href="/${id}"`));
  assert.doesNotMatch(home.body, /pinninkatu/i);
  assert.equal((await get(BASE, "/pinninkatu", "ruokis.aihio.fyi")).status, 404);
});

test("domainit: asetukset ja data vain osoitteen omasta verkostosta", { skip }, async () => {
  const r = await get(BASE, "/sites.json", "ruokis.aihio.fyi");
  assert.equal(r.status, 200);
  const conf = JSON.parse(r.body);
  assert.deepEqual(Object.keys(conf.sites).sort(), ["kokkola", "ratina", "vaasa"]);
  assert.doesNotMatch(r.body, /pinninkatu/i);
  assert.equal((await get(BASE, "/data/pinninkatu.json", "ruokis.aihio.fyi")).status, 404);
  assert.equal((await get(BASE, "/data/vaasa.json", "ruokis.aihio.fyi")).status, 200);
  // Pinninkadun omassa osoitteessa näkyy Pinninkatu (ja väliaikaisesti ruokis-polut)
  const p = JSON.parse((await get(BASE, "/sites.json", "pinninkatu.aihio.fyi")).body);
  assert.ok(p.sites.pinninkatu);
  assert.ok(!(await get(BASE, "/sites.json", "pinninkatu.aihio.fyi")).body.includes("fallbackHosts"));
});

test("domainit: vanhat osoitteet ohjataan pysyvästi kanoniseen osoitteeseen", { skip }, async () => {
  for (const [host, id] of [["ratinanlounas.aihio.fyi", "ratina"], ["rantakadunlounas.aihio.fyi", "kokkola"]]) {
    const r = await get(BASE, "/", host);
    assert.equal(r.status, 301, host);
    assert.equal(r.headers.location, `https://ruokis.aihio.fyi/${id}`);
  }
});

test("domainit: silta – vanhat osoitteet näyttävät saman sivun ja saman datan kuin ruokis", { skip: !BRIDGE && "BRIDGE puuttuu" }, async () => {
  for (const [host, id, oldData] of [
    ["ratinanlounas.aihio.fyi", "ratina", "/lounasdata-tampere.json"],
    ["rantakadunlounas.aihio.fyi", "kokkola", "/lounasdata.json"],
  ]) {
    const page = await get(BRIDGE, "/?retro=1", host);
    assert.equal(page.status, 200);
    assert.equal(siteOf(page.body), id);
    const viaOld = await get(BRIDGE, oldData, host);
    const viaNew = await get(BRIDGE, `/data/${id}.json`, host);
    const canonical = await get(BRIDGE, `/data/${id}.json`, "pinninkatu.aihio.fyi");
    assert.equal(viaOld.body, viaNew.body);
    assert.equal(JSON.parse(viaNew.body).contentHash, JSON.parse(canonical.body).contentHash);
    // toimipisteen valitsin toimii vanhassa osoitteessa
    assert.equal(siteOf((await get(BRIDGE, "/vaasa", host)).body), "vaasa");
  }
});

// ---------------------------------------------------------------- selain
let browser;
let page;
const errors = [];
before(async () => {
  if (skip) return;
  const { chromium, devices } = require("playwright");
  browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
});
after(async () => {
  if (browser) await browser.close();
});

async function open(path) {
  await page.goto(BASE + path);
  await page.waitForSelector(".restaurant-card, .notice-box h2, .empty-box", { timeout: 15000 });
}

test("selain: päivänapeissa päivämäärät ja otsikossa koko päivämäärä", { skip }, async () => {
  await open("/ratina?paiva=ti");
  const days = await page.$$eval(".day-btn", (bs) => bs.map((b) => b.textContent.replace(/\s+/g, " ").trim()));
  days.forEach((d) => assert.match(d, /^(Ma|Ti|Ke|To|Pe) \d{1,2}\.\d{1,2}\.$/));
  assert.match(await page.textContent("#heroSub"), /^Tiistai \d{1,2}\.\d{1,2}\.\d{4}/);
  assert.match(await page.textContent("#lastUpdatedStatus"), /\d{2}\.\d{2}\.\d{4} klo/);
});

test("selain: monivalinta – jokainen näkyvä annos täyttää kaikki valitut ruokavaliot", { skip }, async () => {
  await open("/kokkola?paiva=ma&ruoka=G,M");
  const rows = await page.$$eval(".menu-item:not(.has-parts), .part-item.match", (els) =>
    els.map((el) => [...el.querySelectorAll(".diet-badge")].map((b) => b.textContent.trim()))
  );
  assert.ok(rows.length > 0, "osumia pitäisi olla");
  for (const badges of rows) {
    assert.ok(badges.includes("G") || badges.includes("(G)"), JSON.stringify(badges));
    assert.ok(badges.includes("M") || badges.includes("Veg"), JSON.stringify(badges));
  }
  assert.match(await page.textContent("#resultCount"), /\d+ ravintola/);
});

test("selain: Veg-suodatin ei näytä liha- tai kala-annoksia", { skip }, async () => {
  for (const site of ["vaasa", "ratina", "kokkola", "pinninkatu"]) {
    for (const day of ["ma", "ti", "ke", "to", "pe"]) {
      await open(`/${site}?paiva=${day}&ruoka=Veg`);
      const texts = await page.$$eval(".menu-item:not(.has-parts) .dish-text, .part-item.match .part-title", (els) =>
        els.map((e) => e.textContent.toLowerCase())
      );
      for (const t of texts) {
        assert.doesNotMatch(t, /\b(pekon|bacon|jauhel|liha|kana\b|broiler|lohi|lohta|katkarav|räkor|chicken|pork\b|salmon)/, `${site} ${day}: ${t}`);
      }
    }
  }
});

test("selain: kolikko arpoo vain näkyvistä, listallisista ja kaikille avoimista", { skip }, async () => {
  await open("/ratina?paiva=pe");
  const allowed = await page.$$eval(".restaurant-card:not(.card-muted)", (cs) =>
    cs.filter((c) => !c.querySelector(".staff-pill")).map((c) => c.id)
  );
  const picks = new Set();
  for (let i = 0; i < 25; i++) {
    await page.click("#coinBtn");
    const id = await page.$eval(".restaurant-card.coin-winner", (c) => c.id);
    assert.ok(allowed.includes(id), id);
    picks.add(id);
  }
  assert.ok(picks.size > 1);
  assert.match(await page.textContent(".coin-winner-badge"), /perjantain valinta/);
  // Heitä uudelleen vaihtaa valinnan
  const before = await page.$eval(".restaurant-card.coin-winner", (c) => c.id);
  await page.click(".coin-again");
  assert.notEqual(await page.$eval(".restaurant-card.coin-winner", (c) => c.id), before);
  // Suosikkinäkymässä arvotaan vain suosikeista
  await page.evaluate(() => localStorage.setItem("ruokis_favs_ratina", JSON.stringify(["aloha-ramen"])));
  await open("/ratina?paiva=pe&suosikit=1");
  await page.click("#coinBtn");
  assert.equal(await page.$eval(".restaurant-card.coin-winner", (c) => c.id), "card-aloha-ramen");
  await page.evaluate(() => localStorage.removeItem("ruokis_favs_ratina"));
});

test("selain: henkilöstöravintola ja listattomat paikat listan lopussa", { skip }, async () => {
  await open("/ratina?paiva=pe");
  const order = await page.$$eval(".restaurant-card", (cs) => cs.map((c) => (c.classList.contains("card-muted") || c.querySelector(".staff-pill") ? 1 : 0)));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test("selain: haku – taivutus, ei osumaa sanan keskeltä, tulosmäärä ja yksi tyhjennysnappi", { skip }, async () => {
  await open("/ratina?paiva=ti&haku=lohi");
  const marks = await page.$$eval("mark", (ms) => ms.map((m) => m.textContent.toLowerCase()));
  assert.ok(marks.length > 0);
  marks.forEach((m) => assert.match(m, /^(lohi|lohta|lohen|salmon|lohifile|lohifileetä|savulohi|lax)/));
  assert.match(await page.textContent("#resultCount"), /ravintola/);
  assert.equal(await page.getAttribute("#searchInput", "type"), "text");
  assert.equal(await page.$$eval(".clear-search-btn.visible", (b) => b.length), 1);
  await page.fill("#searchInput", "kana");
  const kana = await page.$$eval("mark", (ms) => ms.map((m) => m.textContent.toLowerCase()));
  kana.forEach((m) => assert.doesNotMatch(m, /porkkana/));
});

test("selain: tila säilyy osoitteessa ja retro säilyy toimipistettä vaihdettaessa", { skip }, async () => {
  await open("/vaasa?retro=1");
  await page.click('.day-btn[data-day="2"]');
  await page.click('.diet-pill[data-diet="G"]');
  await page.fill("#searchInput", "keitto");
  const url = new URL(page.url());
  assert.equal(url.searchParams.get("paiva"), "ke");
  assert.equal(url.searchParams.get("ruoka"), "G");
  assert.equal(url.searchParams.get("haku"), "keitto");
  assert.equal(url.searchParams.get("retro"), "1");
  await page.reload();
  await page.waitForSelector(".restaurant-card, .empty-box");
  assert.equal(await page.getAttribute('.diet-pill[data-diet="G"]', "aria-pressed"), "true");
  assert.equal(await page.inputValue("#searchInput"), "keitto");
  await Promise.all([page.waitForNavigation(), page.selectOption("#siteSwitch", "ratina")]);
  const next = new URL(page.url());
  assert.equal(next.pathname, "/ratina");
  assert.equal(next.searchParams.get("retro"), "1");
  assert.equal(await page.getAttribute("html", "data-retro"), "1");
  await page.goto(BASE + "/vaasa?retro=0");
});

test("selain: ulkoiset linkit avautuvat uuteen välilehteen ja ne on merkitty", { skip }, async () => {
  await open("/vaasa");
  const links = await page.$$eval(".restaurant-card a[href^='http'], .footer-sources a", (as) =>
    as.map((a) => [a.target, Boolean(a.querySelector(".ext-icon"))])
  );
  assert.ok(links.length > 10);
  links.forEach(([target, icon]) => {
    assert.equal(target, "_blank");
    assert.ok(icon);
  });
  // lähdeluettelo ei toista "lounaat.info" jokaisen ravintolan perässä
  const footer = await page.textContent("#footerSources");
  assert.ok((footer.match(/lounaat\.info/g) || []).length <= 1, footer);
});

test("selain: suosikkinappi kertoo tilansa, tyhjä suosikkinäkymä opastaa", { skip }, async () => {
  await open("/vaasa?suosikit=1");
  assert.match(await page.textContent(".empty-box"), /Napauta sydäntä/);
  await page.click("#resetFiltersBtn");
  const btn = page.locator(".fav-btn").first();
  assert.equal(await btn.getAttribute("aria-pressed"), "false");
  await btn.click();
  assert.equal(await page.locator(".fav-btn").first().getAttribute("aria-pressed"), "true");
  await page.locator(".fav-btn").first().click();
  await page.evaluate(() => localStorage.removeItem("ruokis_favs_vaasa"));
});

test("selain: Lähimmät-nappi vastaa tilaa ja etäisyydet ovat realistisia", { skip }, async () => {
  await open("/ratina");
  await page.click("#geoBtn");
  assert.equal(await page.getAttribute("#geoBtn", "aria-pressed"), "true");
  await page.click("#geoBtn");
  assert.equal(await page.getAttribute("#geoBtn", "aria-pressed"), "false");
  const pills = await page.$$eval(".distance-pill", (ps) => ps.map((p) => p.textContent));
  pills.forEach((p) => assert.match(p, /^(alle 50 m|\d+0 m|\d+,\d km)$/));
});

test("selain: palautelomakkeen laskuri ja virheilmoituksen esitäyttö", { skip }, async () => {
  await open("/ratina?paiva=ke");
  await page.locator(".report-btn").first().click();
  assert.equal(await page.textContent("#feedbackCount"), "0 / 400");
  assert.match(await page.textContent("#feedbackContext"), /Koskee: .+ · ke \d{1,2}\.\d{1,2}\./);
  await page.click("#feedbackClose");
});

test("selain: retrotilan kontrasti – otsikolla oma paneeli ja näkyvä sulkunappi", { skip }, async () => {
  await open("/kokkola?retro=1");
  const heroBg = await page.$eval(".hero-text", (e) => getComputedStyle(e).backgroundColor);
  assert.equal(heroBg, "rgb(0, 0, 0)");
  await page.click("#feedbackBtn");
  const close = await page.$eval("#feedbackClose", (e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]);
  assert.notEqual(close[0], close[1]);
  assert.notEqual(close[0], "rgb(0, 0, 0)");
  await page.click("#feedbackClose");
  const bar = await page.$eval(".retro-bar", (e) => e.getBoundingClientRect().height);
  assert.ok(bar < 40, `F-palkki ${bar}px`);
  await page.goto(BASE + "/kokkola?retro=0");
});

test("selain: haku ja ruokavalio kohdistuvat samaan annokseen", { skip }, async () => {
  for (const site of ["vaasa", "ratina", "kokkola"]) {
    for (const day of ["ma", "ti", "ke", "to", "pe"]) {
      await open(`/${site}?paiva=${day}&haku=lohi&ruoka=G,M`);
      const rows = await page.$$eval(".menu-item:not(.has-parts), .part-item.match", (els) =>
        els.map((el) => {
          const pkg = el.closest(".menu-item.has-parts");
          const head = pkg ? pkg.querySelector(".package-title, .dish-title")?.textContent || "" : "";
          return {
            text: (head + " " + el.textContent).toLowerCase(),
            badges: [...el.querySelectorAll(".diet-badge")].map((b) => b.textContent.trim()),
          };
        })
      );
      for (const r of rows) {
        assert.match(r.text, /loh|lax|salmon/, `${site} ${day}: ${r.text}`);
        assert.ok(r.badges.some((b) => b === "G" || b === "(G)"), `${site} ${day}: ${r.text}`);
        assert.ok(r.badges.some((b) => b === "M" || b === "Veg"), `${site} ${day}: ${r.text}`);
      }
    }
  }
});

test("selain: suljetut ja listattomat ovat aina listan lopussa", { skip }, async () => {
  for (const site of ["vaasa", "ratina", "kokkola"]) {
    for (const day of ["ma", "ti", "ke", "to", "pe"]) {
      await open(`/${site}?paiva=${day}`);
      const muted = await page.$$eval(".restaurant-card", (cs) => cs.map((c) => c.classList.contains("card-muted")));
      const firstMuted = muted.indexOf(true);
      if (firstMuted >= 0) assert.ok(muted.slice(firstMuted).every(Boolean), `${site} ${day}: ${muted.join(",")}`);
    }
  }
});

test("selain: muistettu retrotila ei kirjoita retro=1 suoraan linkkiin", { skip }, async () => {
  await open("/kokkola?retro=1");
  await open("/kokkola?paiva=ti");
  assert.equal(await page.getAttribute("html", "data-retro"), "1");
  assert.equal(new URL(page.url()).searchParams.get("retro"), null);
  // Mobiilissa kuvitus näkyy kokonaan tekstipaneelin yläpuolella
  const [photo, text] = await page.$$eval(".hero-photo, .hero-text", (els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  assert.ok(photo.height >= 120, `kuva ${photo.height}px`);
  assert.ok(photo.bottom <= text.top + 1, `kuva ${photo.bottom} / teksti ${text.top}`);
  await page.goto(BASE + "/kokkola?retro=0");
});

test("selain: ravintolan lisätiedot kortin levyisenä, eivät otsikkosarakkeessa", { skip }, async () => {
  await open("/vaasa?paiva=ma");
  const info = await page.$$eval(".restaurant-info", (els) => els.map((e) => [Boolean(e.closest(".card-top")), e.getBoundingClientRect().width, e.closest(".restaurant-card").getBoundingClientRect().width]));
  assert.ok(info.length > 0);
  for (const [inTop, w, cw] of info) {
    assert.equal(inTop, false);
    assert.ok(w > cw * 0.7, `${w} / ${cw}`);
  }
});

test("selain: ei JavaScript-virheitä", { skip }, () => {
  assert.deepEqual(errors, []);
});
