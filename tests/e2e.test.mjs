// Selain- ja osoitetestit paikallista Workeria vasten.
//   npx wrangler@4 dev --port 8787 --ip 127.0.0.1
//   BASE=http://127.0.0.1:8787 node --test tests/e2e.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const BASE = process.env.BASE;
const skip = !BASE && "BASE puuttuu (käynnistä wrangler dev)";

// HTTP-pyyntö valitulla Host-otsakkeella (selain ei salli Hostin vaihtamista)
function get(base, path, host, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(path, base);
    const req = http.get({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: { host, ...headers } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
  });
}
const siteOf = (body) => (body.match(/data-site="([a-z]+)"/) || [])[1];

// ---------------------------------------------------------------- domainit
test("domainit: ruokis.aihio.fyi näyttää kaikki neljä toimipistettä", { skip }, async () => {
  const home = await get(BASE, "/", "ruokis.aihio.fyi");
  assert.equal(home.status, 200);
  const order = [...home.body.matchAll(/class="card" href="\/([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ["kokkola", "ratina", "tulli", "vaasa"]);
  assert.match(home.body, /Tullin lounas/);
  assert.doesNotMatch(home.body, /pinninka/i);
  const t = await get(BASE, "/tulli", "ruokis.aihio.fyi");
  assert.equal(t.status, 200);
  assert.equal(siteOf(t.body), "tulli");
  assert.match(t.body, /<title>Tullin lounas – Tampere<\/title>/);
  assert.match(t.body, /data-theme="tullintori"/);
});

test("domainit: asetukset ja data", { skip }, async () => {
  const r = await get(BASE, "/sites.json", "ruokis.aihio.fyi");
  assert.equal(r.status, 200);
  const conf = JSON.parse(r.body);
  assert.deepEqual(Object.keys(conf.sites), ["kokkola", "ratina", "tulli", "vaasa"]);
  assert.equal(conf.sites.tulli.data, "data/tulli.json");
  for (const id of ["kokkola", "ratina", "tulli", "vaasa"]) assert.equal((await get(BASE, `/data/${id}.json`, "ruokis.aihio.fyi")).status, 200, id);
  assert.equal(JSON.parse((await get(BASE, "/data/tulli.json", "ruokis.aihio.fyi")).body).site, "tulli");
});

test("domainit: valintasivulla sama DOS-kehote", { skip }, async () => {
  const home = await get(BASE, "/", "ruokis.aihio.fyi");
  assert.match(home.body, /data-dos-prompt/);
  assert.match(home.body, /\/assets\/dos-prompt\.js/);
  assert.equal((await get(BASE, "/assets/dos-prompt.js", "ruokis.aihio.fyi")).status, 200);
});

test("404: oma sivu oikealla statuksella, kaikki toimipisteet", { skip }, async () => {
  const html = { accept: "text/html" };
  const r = await get(BASE, "/ei/ole/olemassa", "ruokis.aihio.fyi", html);
  assert.equal(r.status, 404);
  assert.match(r.body, /Tätä sivua ei löydy/);
  assert.match(r.body, /Bad command or file name/);
  for (const id of ["kokkola", "ratina", "tulli", "vaasa"]) assert.match(r.body, new RegExp(`href="/${id}"`));
  const dos = JSON.parse(r.body.match(/<script type="application\/json" id="dosSites">([^<]*)<\/script>/)[1]);
  assert.deepEqual(dos.map((s) => s.id), ["kokkola", "ratina", "tulli", "vaasa"]);
  assert.doesNotMatch(r.body, /pinninka/i);
  assert.match(r.body, /data-dos-prompt/);
  // Data: koneluettava virhe
  const d = await get(BASE, "/data/eiole.json", "ruokis.aihio.fyi");
  assert.equal(d.status, 404);
  assert.match(d.headers["content-type"], /application\/json/);
  assert.equal(JSON.parse(d.body).error, "not_found");
});

test("domainit: vanhat osoitteet ohjataan pysyvästi kanoniseen osoitteeseen", { skip }, async () => {
  const cases = [
    ["rantakadunlounas.aihio.fyi", "/", "/kokkola"],
    ["rantakadunlounas.aihio.fyi", "/?paiva=ti&retro=1", "/kokkola?paiva=ti&retro=1"],
    ["rantakadunlounas.aihio.fyi", "/lounasdata.json", "/data/kokkola.json"],
    ["rantakadunlounas.aihio.fyi", "/vaasa", "/vaasa"],
    ["rantakadunlounas.aihio.fyi", "/tulli", "/tulli"],
    ["ratinanlounas.aihio.fyi", "/", "/ratina"],
    ["ratinanlounas.aihio.fyi", "/tampere", "/ratina"],
    ["ratinanlounas.aihio.fyi", "/lounasdata-tampere.json", "/data/ratina.json"],
    ["ratinanlounas.aihio.fyi", "/data/ratina.json", "/data/ratina.json"],
    // Pinninkatu -> Tulli: juuri, kysely säilyy, vanha data-osoite, muut polut
    ["pinninkatu.aihio.fyi", "/", "/tulli"],
    ["pinninkatu.aihio.fyi", "/?paiva=pe&retro=1", "/tulli?paiva=pe&retro=1"],
    ["pinninkatu.aihio.fyi", "/data/pinninkatu.json", "/data/tulli.json"],
    ["pinninkatu.aihio.fyi", "/data/pinninkatu.json?v=2", "/data/tulli.json?v=2"],
    ["pinninkatu.aihio.fyi", "/kokkola", "/kokkola"],
    ["pinninkatu.aihio.fyi", "/ei-ole", "/tulli"],
    ["pinninkatu.aihio.fyi", "/sites.json", "/sites.json"],
    ["ruokis.aihio.fyi", "/pinninkatu", "/tulli"],
    ["ruokis.aihio.fyi", "/pinninkatu/?paiva=ke", "/tulli?paiva=ke"],
    ["ruokis.aihio.fyi", "/data/pinninkatu.json", "/data/tulli.json"],
  ];
  for (const [host, path, target] of cases) {
    const r = await get(BASE, path, host);
    assert.equal(r.status, 301, host + path);
    // Saman osoitteen ohjaus käyttää pyynnön protokollaa (paikallisesti http, tuotannossa https)
    const loc = new URL(r.headers.location);
    assert.equal(loc.host + loc.pathname + loc.search, `ruokis.aihio.fyi${target}`, host + path);
    if (host !== "ruokis.aihio.fyi") assert.equal(loc.protocol, "https:", host + path);
  }
  // Selaimen sivupyyntö vanhassa osoitteessa: kertaluonteinen siirtosivu (valintojen siirto), sama kohde
  const h = await get(BASE, "/?paiva=pe", "pinninkatu.aihio.fyi", { accept: "text/html" });
  assert.equal(h.status, 200);
  assert.match(h.body, /<link rel="canonical" href="https:\/\/ruokis\.aihio\.fyi\/tulli\?paiva=pe">/);
  assert.match(h.body, /http-equiv="refresh" content="0;url=https:\/\/ruokis\.aihio\.fyi\/tulli\?paiva=pe"/);
  assert.equal(h.headers["cache-control"], "no-store");
  // Data ja muut kuin sivupyynnöt: suora 301 myös selaimelta
  assert.equal((await get(BASE, "/data/pinninkatu.json", "pinninkatu.aihio.fyi", { accept: "text/html" })).status, 301);
});

// ---------------------------------------------------------------- selain
let browser;
let page;
const errors = [];
before(async () => {
  if (skip) return;
  const { chromium, devices } = require("playwright");
  // ruokis.aihio.fyi ja vanha pinninkatu.aihio.fyi paikalliseen Workeriin (valintasivu ja ohjaukset)
  const u = new URL(BASE);
  browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ruokis.aihio.fyi ${u.hostname}:${u.port}, MAP pinninkatu.aihio.fyi ${u.hostname}:${u.port}`] });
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

test("pinninkatu -> tulli: suosikit, alue ja retro siirtyvät vanhasta osoitteesta uuteen", { skip }, async () => {
  // https-osoitteet paikalliseen Workeriin (Host säilyy), jotta ohjaukset ja osoitekohtainen tallennus ovat kuten tuotannossa
  const ctx = await browser.newContext();
  await ctx.route(/^https:\/\/(ruokis|pinninkatu)\.aihio\.fyi\//, async (r) => {
    const u = new URL(r.request().url());
    const headers = { ...r.request().headers(), host: u.host };
    try {
      await r.fulfill({ response: await r.fetch({ url: BASE + u.pathname + u.search, headers, maxRedirects: 0 }) });
    } catch (e) {
      // konteksti suljettu kesken latauksen (testin loppu)
    }
  });
  try {
    // Vanhan osoitteen tallennetut valinnat
    const old = await ctx.newPage();
    await old.route("https://pinninkatu.aihio.fyi/**", (r) => r.fulfill({ contentType: "text/html", body: "<!DOCTYPE html><title>vanha</title>" }));
    await old.goto("https://pinninkatu.aihio.fyi/__seed");
    await old.evaluate(() => {
      localStorage.setItem("ruokis_favs_pinninkatu", JSON.stringify(["aloha-ramen", "2hk"]));
      localStorage.setItem("ruokis_group_pinninkatu", "Muut");
      localStorage.setItem("ruokis_retro", "1");
    });
    await old.unroute("https://pinninkatu.aihio.fyi/**");
    await old.close();
    const p = await ctx.newPage();
    await p.goto("https://pinninkatu.aihio.fyi/?paiva=ma", { waitUntil: "commit" });
    await p.waitForURL(/ruokis\.aihio\.fyi\/tulli/);
    await p.waitForSelector(".restaurant-card");
    assert.equal(new URL(p.url()).pathname, "/tulli");
    assert.equal(new URL(p.url()).hash, "");
    const st = await p.evaluate(() => ({ favs: localStorage.getItem("ruokis_favs_tulli"), group: localStorage.getItem("ruokis_group_tulli"), retro: localStorage.getItem("ruokis_retro"), mode: document.documentElement.dataset.retro }));
    assert.deepEqual(JSON.parse(st.favs), ["aloha-ramen", "2hk"]);
    assert.equal(st.group, "Muut");
    assert.equal(st.retro, "1");
    assert.equal(st.mode, "1");
    assert.equal(await p.$$eval(".restaurant-card .fav-btn.active, .restaurant-card [aria-pressed=\"true\"]", (e) => e.length) >= 1, true);
    // Uuden osoitteen omia valintoja ei ylikirjoiteta
    await p.evaluate(() => localStorage.setItem("ruokis_favs_tulli", JSON.stringify(["semafori"])));
    await p.goto("https://ruokis.aihio.fyi/tulli#siirto=" + Buffer.from(JSON.stringify({ site: "tulli", favs: ["delhi-house"] })).toString("base64url"));
    assert.deepEqual(JSON.parse(await p.evaluate(() => localStorage.getItem("ruokis_favs_tulli"))), ["semafori"]);
  } finally {
    await ctx.unrouteAll({ behavior: "ignoreErrors" });
    await ctx.close();
  }
});

test("selain: päivänapeissa päivämäärät ja otsikossa koko päivämäärä", { skip }, async () => {
  await open("/ratina?paiva=ti");
  const days = await page.$$eval(".day-btn", (bs) => bs.map((b) => b.textContent.replace(/\s+/g, " ").trim()));
  days.forEach((d) => assert.match(d, /^(Ma|Ti|Ke|To|Pe) \d{1,2}\.\d{1,2}\.( aatto| pyhä)?$/));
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
  for (const site of ["vaasa", "ratina", "kokkola", "tulli"]) {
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
  // Yhdyssanan loppuosa osuu tarkoituksella (savulohi, kirjolohi)
  marks.forEach((m) => assert.match(m, /^(\p{L}*lohi|\p{L}*lohta|lohen|salmon|lax)/u));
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

test("selain: osoite kertoo aina retrotilan; DOS-kehote vaihtaa tilaa", { skip }, async () => {
  await open("/kokkola?retro=0");
  assert.equal(new URL(page.url()).searchParams.get("retro"), null, "tavallinen tila: ei retro-parametria");
  await open("/kokkola?paiva=ti");
  assert.equal(new URL(page.url()).searchParams.get("retro"), null);
  // Kehote avaa konsolin, jossa RETRO valmiina; Enter vaihtaa retroon käynnistysanimaation kera
  const prompt = page.locator(".dos-prompt");
  assert.equal((await prompt.textContent()).trim(), "C:\\RUOKIS>_");
  await prompt.click();
  assert.equal(await page.inputValue(".dos-in"), "RETRO");
  await Promise.all([page.waitForURL(/retro=1/), page.press(".dos-in", "Enter")]);
  await page.waitForSelector(".restaurant-card");
  assert.equal(await page.getAttribute("html", "data-retro"), "1");
  // Muistettu retro näkyy osoitteessa, jotta jaettu linkki on retroversio
  await open("/kokkola?paiva=ti");
  assert.equal(new URL(page.url()).searchParams.get("retro"), "1");
  // Mobiilissa kuvitus näkyy kokonaan tekstipaneelin yläpuolella
  const [photo, text] = await page.$$eval(".hero-photo, .hero-text", (els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  assert.ok(photo.height >= 120, `kuva ${photo.height}px`);
  assert.ok(photo.bottom <= text.top + 1, `kuva ${photo.bottom} / teksti ${text.top}`);
  // Sama kehote vie takaisin (EXIT valmiina; vähennetty liike: suoraan ilman animaatiota)
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.click(".dos-prompt");
  assert.equal(await page.inputValue(".dos-in"), "EXIT");
  await Promise.all([page.waitForURL((u) => !u.searchParams.has("retro")), page.press(".dos-in", "Enter")]);
  await page.waitForSelector(".restaurant-card");
  assert.equal(await page.getAttribute("html", "data-retro"), null);
  assert.equal(new URL(page.url()).searchParams.get("retro"), null);
  await page.emulateMedia({ reducedMotion: "no-preference" });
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

test("selain: DOS-konsolin komennot", { skip }, async () => {
  await open("/kokkola?paiva=ma");
  await page.click(".dos-prompt");
  const run = async (cmd) => {
    const before = await page.$$eval(".dos-out > div", (d) => d.length);
    await page.fill(".dos-in", cmd);
    await page.press(".dos-in", "Enter");
    return (await page.$$eval(".dos-out > div", (d) => d.map((x) => x.textContent))).slice(before).join("\n");
  };
  assert.match(await run("help"), /DIR[\s\S]*TYPE[\s\S]*KOLIKKO/);
  const dir = await run("dir");
  assert.match(dir, /Hakemisto C:\\RUOKIS\\KOKKOLA/);
  assert.match(dir, /\d+ ravintola/);
  const cards = await page.$$eval(".restaurant-card", (c) => c.length);
  assert.match(dir, new RegExp(`${cards} ravintola`));
  assert.match(await run("type hilda"), /HILDA/i);
  assert.match(await run("type eiolemassa"), /File not found/);
  assert.match(await run("del *.*"), /Access denied\. Lounaslistat ovat turvassa\./);
  assert.match(await run("abc"), /Bad command or file name/);
  assert.match(await run("ver"), /RUOKIS versio/);
  assert.match(await run("kolikko"), /Kolikko valitsi: /);
  await run("cls");
  assert.equal(await page.$$eval(".dos-out > div", (d) => d.length), 0);
  // Historia nuolella ja Esc sulkee
  await page.press(".dos-in", "ArrowUp");
  assert.equal(await page.inputValue(".dos-in"), "cls");
  await page.press(".dos-in", "ArrowUp");
  assert.equal(await page.inputValue(".dos-in"), "kolikko");
  await page.press(".dos-in", "Escape");
  assert.equal(await page.isHidden(".dos-console"), true);
  // CD vain saman verkoston sisällä
  await page.click(".dos-prompt");
  await page.fill(".dos-in", "cd vaasa");
  await Promise.all([page.waitForURL(/\/vaasa/), page.press(".dos-in", "Enter")]);
});

// ---------------------------------------------------------------- pyhäpäivät ja jouluteema
// Päivämäärä mockataan selaimen kellolla; datan viikko asetetaan samaksi, jotta listat ovat "tämän viikon".
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const n = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - n);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - y) / 864e5 + 1) / 7)).padStart(2, "0")}`;
}
async function openAt(iso, path, opts = {}) {
  const { devices } = require("playwright");
  const ctx = await browser.newContext({ ...devices["Pixel 7"], reducedMotion: opts.reduce ? "reduce" : "no-preference" });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date(iso));
  const wk = isoWeek(new Date(iso));
  await p.route(/\/data\/[a-z0-9-]+\.json/, async (route) => {
    const r = await route.fetch();
    const j = await r.json();
    j.week = wk;
    await route.fulfill({ response: r, json: j });
  });
  if (opts.retro) await p.addInitScript(() => localStorage.setItem("ruokis_retro", "1"));
  await p.goto(BASE + path);
  // Sivun h1 on valmiina heti; odotetaan, että listat on piirretty (404-sivulla h1)
  await p.waitForSelector(opts.wait || ".restaurant-card, .notice-box h2", { timeout: 15000 });
  return { p, ctx };
}
const heroOf = (p) => p.textContent("#heroSub");

test("pyhät: jouluaatto merkitty päivänappiin, otsikkoon ja ilmoitukseen", { skip }, async () => {
  const { p, ctx } = await openAt("2026-12-24T10:00:00+02:00", "/ratina");
  assert.match(await heroOf(p), /Torstai 24\.12\.2026 · Jouluaatto/);
  assert.match(await p.getAttribute('.day-btn[data-day="3"]', "aria-label"), /Jouluaatto/);
  assert.match(await p.textContent(".holiday-banner"), /Jouluaatto – monet lounaspaikat sulkevat aikaisin tai ovat kiinni/);
  // Listattomasta ei väitetä suljettua
  const nolist = await p.$$eval(".restaurant-card .status-line", (els) => els.map((e) => e.textContent));
  assert.ok(nolist.some((t) => /^Pyhäpäivän listaa ei saatu/.test(t)));
  assert.ok(nolist.every((t) => !/suljettu/i.test(t) || /Ei lounasta/.test(t)));
  // Viikkomenu saa huomautuksen, jos datassa on viikkomenu
  const weekly = await p.$$eval(".holiday-note", (els) => els.map((e) => e.textContent));
  weekly.forEach((t) => assert.match(t, /aukiolo pyhäpäivänä ei ole varmistettu/));
  // Teema päällä: koristeet piilossa ruudunlukijalta, tervehdys tekstinä
  assert.equal(await p.getAttribute("html", "data-season"), "joulu");
  assert.equal(await p.getAttribute(".season-snow", "aria-hidden"), "true");
  assert.equal(await p.getAttribute(".season-garland", "aria-hidden"), "true");
  assert.match(await p.textContent(".season-greeting"), /Hyvää joulua/);
  assert.equal(await p.$eval(".season-snow", (c) => getComputedStyle(c).pointerEvents), "none");
  // Kolikko huomauttaa aukiolosta
  await p.click("#coinBtn");
  assert.match(await p.textContent(".coin-winner-badge"), /tarkista aukiolo/);
  await ctx.close();
});

test("pyhät: otsikon luku vastaa kortteja, myös pelkän tervehdyksen ravintola näkyy", { skip }, async () => {
  const { p, ctx } = await openAt("2026-12-25T10:00:00+02:00", "/ratina");
  for (const path of ["/kokkola", "/ratina", "/vaasa", "/tulli"]) {
    for (const day of ["ma", "ke", "pe"]) {
      await p.goto(`${BASE}${path}?paiva=${day}`);
      await p.waitForSelector(".restaurant-card");
      const cards = await p.$$eval(".restaurant-card", (c) => c.length);
      const n = Number(((await heroOf(p)).match(/(\d+) lounaspaikan/) || [])[1]);
      assert.equal(n, cards, `${path} ${day}`);
    }
  }
  await ctx.close();
});

test("pyhät: uusivuosi ja loppiainen merkitty, 7.1. ei pyhää eikä teemaa", { skip }, async () => {
  for (const [iso, re] of [
    ["2026-12-31T10:00:00+02:00", /Uudenvuodenaatto/],
    ["2027-01-01T10:00:00+02:00", /Uudenvuodenpäivä/],
    ["2027-01-06T10:00:00+02:00", /Loppiainen/],
  ]) {
    const { p, ctx } = await openAt(iso, "/kokkola");
    assert.match(await heroOf(p), re);
    assert.match(await p.textContent(".holiday-banner"), re);
    assert.equal(await p.getAttribute("html", "data-season"), "joulu");
    await ctx.close();
  }
  const { p, ctx } = await openAt("2027-01-07T10:00:00+02:00", "/kokkola");
  assert.doesNotMatch(await heroOf(p), /·/);
  const has = (sel) => p.$$eval(sel, (els) => els.length);
  assert.equal(await has(".holiday-banner"), 0);
  assert.equal(await p.getAttribute("html", "data-season"), null);
  assert.equal(await has(".season-snow, .season-garland, .season-greeting"), 0);
  // Saman viikon loppiainen (ke 6.1.) näkyy yhä päivänapissa, torstaissa ei merkintää
  assert.equal(await has('.day-btn[data-day="2"] .day-holiday'), 1);
  assert.equal(await has('.day-btn[data-day="3"] .day-holiday'), 0);
  await ctx.close();
});

test("pyhät: tavallinen arkipäivä ilman pyhämerkintää", { skip }, async () => {
  const { p, ctx } = await openAt("2026-12-21T10:00:00+02:00", "/ratina");
  assert.equal(await p.$$eval(".holiday-banner, .holiday-note", (e) => e.length), 0);
  assert.equal(await p.$$eval('.day-btn[data-day="0"] .day-holiday', (e) => e.length), 0);
  assert.match(await heroOf(p), /^Maanantai 21\.12\.2026 \(tänään\)/);
  await ctx.close();
});

test("teema: retro ja DOS – JOULU, VER, EXIT, 404 kuusi", { skip }, async () => {
  const { p, ctx } = await openAt("2026-12-24T10:00:00+02:00", "/vaasa", { retro: true });
  assert.equal(await p.getAttribute("html", "data-retro"), "1");
  await p.click(".dos-prompt");
  const run = async (c) => {
    await p.fill(".dos-in", c);
    await p.press(".dos-in", "Enter");
    return p.textContent(".dos-out");
  };
  assert.match(await run("dir"), /Hakemisto C:\\RUOKIS\\VAASA {3}To 24\.12\. · Jouluaatto/);
  assert.match(await run("ver"), /versio 1\.1 \+ Jouluteema/);
  assert.match(await run("joulu"), /\^\^\^\[_\]\^\^\^[\s\S]*Hyvää joulua/);
  assert.match(p.url(), /retro=1/);
  await Promise.all([p.waitForURL((u) => !/retro=/.test(u.href)), run("exit")]);
  await ctx.close();
  const n = await openAt("2026-12-24T10:00:00+02:00", "/ei-ole", { wait: "pre.season-tree" });
  assert.equal(await n.p.$$eval("pre.season-tree, pre.cloche", (e) => e.length), 2);
  await n.ctx.close();
  // Teeman ulkopuolella JOULU ei ole komento
  const o = await openAt("2027-01-07T10:00:00+02:00", "/vaasa");
  await o.p.click(".dos-prompt");
  await o.p.fill(".dos-in", "joulu");
  await o.p.press(".dos-in", "Enter");
  assert.match(await o.p.textContent(".dos-out"), /Bad command or file name/);
  await o.ctx.close();
});

test("teema: valintasivun tervehdys ei osu otsikkoon; pyhämerkintä erottuu valitussa napissa", { skip }, async () => {
  for (const retro of [false, true]) {
    const { p, ctx } = await openAt("2026-12-24T10:00:00+02:00", "/ratina?paiva=to", { retro });
    // Valittu ja valitsematon pyhämerkintä: näkyvä, väri eri kuin oma tausta
    const labels = await p.$$eval(".day-btn .day-holiday", (els) =>
      els.map((s) => {
        let e = s.parentElement;
        while (e && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(e).backgroundColor)) e = e.parentElement;
        const r = s.getBoundingClientRect();
        return { color: getComputedStyle(s).color, bg: e ? getComputedStyle(e).backgroundColor : "", w: r.width, active: s.parentElement.classList.contains("active") };
      })
    );
    assert.equal(labels.length, 2);
    assert.ok(labels.some((l) => l.active));
    labels.forEach((l) => {
      assert.ok(l.w > 0, JSON.stringify(l));
      assert.notEqual(l.color, l.bg, JSON.stringify(l));
    });
    assert.match(await p.getAttribute('.day-btn[data-day="3"]', "aria-label"), /Jouluaatto/);
    await p.goto(`http://ruokis.aihio.fyi:${new URL(BASE).port}/`);
    await p.waitForSelector(".season-home-greeting");
    const gap = await p.evaluate(() => document.querySelector(".season-home-greeting").getBoundingClientRect().top - document.querySelector("[data-season-home] h1").getBoundingClientRect().bottom);
    assert.ok(gap >= 4, `väli ${gap}px (retro ${retro})`);
    await ctx.close();
  }
});

test("teema: vähennetty liike – ei lumisadetta eikä vilkkumista", { skip }, async () => {
  const { p, ctx } = await openAt("2026-12-24T10:00:00+02:00", "/ratina", { reduce: true });
  assert.equal(await p.$$eval(".season-snow", (e) => e.length), 0);
  assert.equal(await p.$$eval(".season-garland", (e) => e.length), 1);
  assert.equal(await p.$eval(".dos-cursor", (e) => getComputedStyle(e).animationName), "none");
  await ctx.close();
});

// ---------------------------------------------------------------- ylläpito
test("ylläpito: arkkitehtuurisivu piilossa ilman kirjautumista", { skip }, async () => {
  for (const host of ["ruokis.aihio.fyi"]) {
    for (const path of ["/yllapito", "/yllapito/arkkitehtuuri", "/yllapito/arkkitehtuuri.json"]) {
      const r = await get(BASE, path, host, { accept: "text/html" });
      assert.equal(r.status, 404, host + path);
      assert.doesNotMatch(r.body, /GITHUB_TOKEN|Arkkitehtuuri/);
    }
  }
  // Kuvaus ei ole julkinen tiedosto
  assert.equal((await get(BASE, "/architecture.json", "ruokis.aihio.fyi")).status, 404);
  assert.equal((await get(BASE, "/admin.js", "ruokis.aihio.fyi")).status, 404);
});

test("ylläpito: arkkitehtuurisivu ryhmittäin, nuolet ja tiedot klikkaamalla (paikallinen kehitys)", { skip }, async () => {
  await page.goto(BASE + "/yllapito/arkkitehtuuri");
  await page.waitForSelector(".box");
  const bands = await page.$$eval(".band h2", (h) => h.map((x) => x.textContent));
  assert.deepEqual(bands, ["Ydin", "Tiedot", "Ulkoiset palvelut", "Julkaisu, ajastus ja valvonta"]);
  assert.ok((await page.$$eval("svg.links path.l", (p) => p.length)) >= 15);
  assert.match(await page.textContent(".arch-meta"), /dev/);
  assert.match(await page.textContent(".arch-meta"), /Versio/);
  assert.match(await page.textContent(".arch-meta"), /Commit/);
  assert.match(await page.textContent(".arch-meta"), /Kuvaus päivitetty \d{4}-\d{2}-\d{2}/);
  await page.click('.box[data-id="worker"]');
  assert.equal(await page.getAttribute('.box[data-id="worker"]', "aria-pressed"), "true");
  assert.match(await page.textContent("#details"), /Rajapinta ja reititys/);
  assert.match(await page.textContent("#details"), /GitHub API: workflow_dispatch/);
  assert.ok((await page.$$eval("svg.links path.on", (p) => p.length)) >= 4);
  assert.equal(await page.getAttribute('meta[name="robots"]', "content"), "noindex, nofollow");
  const j = JSON.parse(await (await page.request.get(BASE + "/yllapito/arkkitehtuuri.json")).text());
  assert.equal(j.mode, "admin");
  assert.equal(j.deploy.environment, "dev");
});

test("selain: ei JavaScript-virheitä", { skip }, () => {
  assert.deepEqual(errors, []);
});
