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
test("domainit: pinninkatu.aihio.fyi näyttää vain Pinninkadun", { skip }, async () => {
  assert.equal(siteOf((await get(BASE, "/", "pinninkatu.aihio.fyi")).body), "pinninkatu");
  for (const id of ["kokkola", "ratina", "vaasa"]) {
    assert.equal((await get(BASE, "/" + id, "pinninkatu.aihio.fyi")).status, 404, id);
    assert.equal((await get(BASE, `/data/${id}.json`, "pinninkatu.aihio.fyi")).status, 404, id);
  }
  const p = JSON.parse((await get(BASE, "/sites.json", "pinninkatu.aihio.fyi")).body);
  assert.deepEqual(Object.keys(p.sites), ["pinninkatu"]);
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
});

test("domainit: valintasivulla sama DOS-kehote", { skip }, async () => {
  const home = await get(BASE, "/", "ruokis.aihio.fyi");
  assert.match(home.body, /data-dos-prompt/);
  assert.match(home.body, /\/assets\/dos-prompt\.js/);
  assert.equal((await get(BASE, "/assets/dos-prompt.js", "ruokis.aihio.fyi")).status, 200);
});

test("404: oma sivu oikealla statuksella, vain oman verkoston toimipisteet", { skip }, async () => {
  const html = { accept: "text/html" };
  const r = await get(BASE, "/ei/ole/olemassa", "ruokis.aihio.fyi", html);
  assert.equal(r.status, 404);
  assert.match(r.body, /Tätä sivua ei löydy/);
  assert.match(r.body, /Bad command or file name/);
  for (const id of ["kokkola", "ratina", "vaasa"]) assert.match(r.body, new RegExp(`href="/${id}"`));
  assert.doesNotMatch(r.body, /pinninkatu/i);
  assert.match(r.body, /data-dos-prompt/);
  // Toisen verkoston toimipiste ruokis-osoitteessa: sama 404
  const other = await get(BASE, "/pinninkatu", "ruokis.aihio.fyi", html);
  assert.equal(other.status, 404);
  assert.doesNotMatch(other.body, /pinninkatu"/i);
  // Pinninkadun 404 ei mainitse ruokis-sivuja
  const p = await get(BASE, "/kokkola", "pinninkatu.aihio.fyi", html);
  assert.equal(p.status, 404);
  assert.match(p.body, /href="\/"/);
  assert.doesNotMatch(p.body, /kokkola"|ratina|vaasa|ruokis\.aihio/i);
  // Data: koneluettava virhe
  for (const [host, path] of [["ruokis.aihio.fyi", "/data/pinninkatu.json"], ["ruokis.aihio.fyi", "/data/eiole.json"]]) {
    const d = await get(BASE, path, host);
    assert.equal(d.status, 404, path);
    assert.match(d.headers["content-type"], /application\/json/);
    assert.equal(JSON.parse(d.body).error, "not_found");
  }
});

test("domainit: vanhat osoitteet ohjataan pysyvästi kanoniseen osoitteeseen", { skip }, async () => {
  const cases = [
    ["rantakadunlounas.aihio.fyi", "/", "/kokkola"],
    ["rantakadunlounas.aihio.fyi", "/?paiva=ti&retro=1", "/kokkola?paiva=ti&retro=1"],
    ["rantakadunlounas.aihio.fyi", "/lounasdata.json", "/data/kokkola.json"],
    ["rantakadunlounas.aihio.fyi", "/vaasa", "/vaasa"],
    ["rantakadunlounas.aihio.fyi", "/pinninkatu", "/kokkola"],
    ["ratinanlounas.aihio.fyi", "/", "/ratina"],
    ["ratinanlounas.aihio.fyi", "/tampere", "/ratina"],
    ["ratinanlounas.aihio.fyi", "/lounasdata-tampere.json", "/data/ratina.json"],
    ["ratinanlounas.aihio.fyi", "/data/ratina.json", "/data/ratina.json"],
  ];
  for (const [host, path, target] of cases) {
    const r = await get(BASE, path, host);
    assert.equal(r.status, 301, host + path);
    assert.equal(r.headers.location, `https://ruokis.aihio.fyi${target}`, host + path);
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

test("selain: ei JavaScript-virheitä", { skip }, () => {
  assert.deepEqual(errors, []);
});
