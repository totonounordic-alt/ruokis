// Hyväksymistestit sivun logiikalle (assets/logic.js). Ajo: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const R = require("../assets/logic.js");

// ---------------------------------------------------------------- suodattimet
test("suodattimet: monivalinta on JA samassa annoksessa", () => {
  assert.equal(R.entryMatches({ diets: ["G", "L"] }, ["G", "L"]), true);
  assert.equal(R.entryMatches({ diets: ["G"] }, ["G", "L"]), false);
  assert.equal(R.entryMatches({ diets: ["L"] }, ["G", "L"]), false);
  assert.equal(R.entryMatches({ diets: [] }, []), true);
});

test("suodattimet: M-suodatin ei näytä pelkkää G/L-annosta (Kodan löydös)", () => {
  assert.equal(R.entryMatches({ diets: ["G", "L"] }, ["M"]), false);
  assert.equal(R.entryMatches({ diets: ["K"] }, ["M"]), false);
  assert.equal(R.entryMatches({ diets: ["M"] }, ["M"]), true);
});

test("suodattimet: perustellut päätelmät M ⇒ L ⇒ VL ja Veg ⇒ M, L, K", () => {
  assert.equal(R.entryMatches({ diets: ["M"] }, ["L"]), true);
  assert.equal(R.entryMatches({ diets: ["M"] }, ["VL"]), true);
  assert.equal(R.entryMatches({ diets: ["L"] }, ["VL"]), true);
  assert.equal(R.entryMatches({ diets: ["Veg"] }, ["M", "L", "K"]), true);
  // kasvisruoka ei ole maidoton eikä vegaaninen
  assert.equal(R.entryMatches({ diets: ["K"] }, ["Veg"]), false);
  assert.equal(R.entryMatches({ diets: ["K", "L"] }, ["M"]), false);
  // laktoositon ei ole maidoton
  assert.equal(R.entryMatches({ diets: ["L"] }, ["M"]), false);
});

test("suodattimet: (G) eli gluteeniton pyydettäessä kelpaa G-suodattimeen", () => {
  assert.equal(R.entryMatches({ diets: ["PG", "L"] }, ["G"]), true);
  assert.equal(R.entryMatches({ diets: ["PG"] }, ["G", "M"]), false);
});

test("suodattimet: nimestä päätelty merkintä on mukana mutta näytetään päätelmänä", () => {
  const entry = { diets: ["L"], derived: ["K"] };
  assert.equal(R.entryMatches(entry, ["K"]), true);
  const badges = R.badgesFor(entry, ["K"]);
  assert.deepEqual(badges.map((b) => [b.code, b.inferred]), [["L", false], ["K", true]]);
});

test("suodattimet: päätelty merkki näkyy vain, kun sillä suodatetaan", () => {
  assert.deepEqual(R.badgesFor({ diets: ["M"] }, []).map((b) => b.code), ["M"]);
  const withL = R.badgesFor({ diets: ["M"] }, ["L"]);
  assert.deepEqual(withL.map((b) => [b.code, b.inferred]), [["L", true], ["M", false]]);
  assert.match(withL[0].reason, /maidoton/);
});

test("suodattimet: ilman merkintöjä oleva annos ei koskaan osu suodattimeen (ei arvailua)", () => {
  assert.equal(R.entryMatches({ diets: [] }, ["Veg"]), false);
  assert.equal(R.entryMatches({ title: "Kasvislounas", diets: [] }, ["K"]), false);
  assert.equal(R.restaurantHasDietInfo([{ title: "Viikon pasta", diets: [] }]), false);
  assert.equal(R.restaurantHasDietInfo([{ title: "x", diets: [], parts: [{ title: "y", diets: ["G"] }] }]), true);
});

test("suodattimet: kokonaisuus näkyy, jos jokin osa sopii; osat merkitään", () => {
  const item = { title: "Buffet", diets: [], parts: [{ title: "a", diets: ["G"] }, { title: "b", diets: ["M"] }] };
  const f = R.filterItem(item, ["M"]);
  assert.deepEqual(f.parts.map((p) => p.match), [false, true]);
  assert.equal(R.filterItem(item, ["Veg"]), null);
});

test("suodattimet: lisämyynti, suljettu ja puuttuva lista eivät näy suodatettaessa", () => {
  for (const kind of ["extra", "closed", "nolist"]) {
    assert.equal(R.filterItem({ title: "x", diets: [], kind }, ["G"]), null);
    assert.ok(R.filterItem({ title: "x", diets: [], kind }, []));
  }
});

// ---------------------------------------------------------------- päivän tila
test("päivän tila: lista, suljettu ja puuttuva lista", () => {
  assert.equal(R.dayStatus([{ title: "Lohi", diets: [] }]), "menu");
  assert.equal(R.dayStatus([{ title: "Ei lounasta", kind: "closed" }, { title: "Tiramisu", kind: "extra" }]), "closed");
  assert.equal(R.dayStatus([{ title: "Päivän lista ei ole saatavilla", kind: "nolist" }]), "nolist");
  assert.equal(R.dayStatus([]), "nolist");
});

// ---------------------------------------------------------------- kolikko
test("kolikko: arvontajoukko = näkyvät, listalliset ja kaikille avoimet", () => {
  const cards = [
    { id: "a", status: "menu" },
    { id: "elisa", status: "menu", access: "staff" },
    { id: "kiinni", status: "closed" },
    { id: "eilistaa", status: "nolist" },
    { id: "b", status: "menu" },
  ];
  assert.deepEqual(R.coinPool(cards), ["a", "b"]);
  assert.deepEqual(R.coinPool([]), []);
});

test("kolikko: Heitä uudelleen valitsee eri ravintolan, kun vaihtoehtoja on", () => {
  for (let i = 0; i < 50; i++) {
    assert.notEqual(R.pickCoin(["a", "b", "c"], "a"), "a");
  }
  assert.equal(R.pickCoin(["a"], "a"), "a");
  assert.equal(R.pickCoin([], null), null);
  assert.equal(R.pickCoin(["a", "b"], null, () => 0.99), "b");
});

// ---------------------------------------------------------------- päivämäärät
test("päivämäärät: viikon 2026-W50 päivät ja muotoilu", () => {
  const dates = R.weekDates("2026-W50");
  assert.deepEqual(dates.map((d, i) => R.formatDayShort(d, i)), ["Ma 7.12.", "Ti 8.12.", "Ke 9.12.", "To 10.12.", "Pe 11.12."]);
  assert.equal(R.formatDayLong(dates[0], 0), "Maanantai 7.12.2026");
  assert.equal(R.formatRange(dates), "7.–11.12.2026");
});

test("päivämäärät: vuodenvaihde ja ISO-viikot", () => {
  assert.equal(R.formatDayShort(R.weekDates("2026-W53")[0], 0), "Ma 28.12.");
  assert.equal(R.formatDayLong(R.weekDates("2027-W01")[4], 4), "Perjantai 8.1.2027");
  assert.equal(R.isoWeekKey(new Date(2026, 11, 13)), "2026-W50");
  assert.equal(R.isoWeekKey(new Date(2027, 0, 1)), "2026-W53");
});

test("päivämäärät: viikonloppuna kuluneen viikon perjantai, ei maanantaita", () => {
  const sunday = new Date(2026, 11, 13, 12);
  assert.equal(R.viewMode("2026-W50", sunday), "weekend");
  assert.equal(R.defaultDay(sunday), 4);
  assert.equal(R.weekdayIndex(sunday), null);
  const tuesday = new Date(2026, 11, 15, 9);
  assert.equal(R.viewMode("2026-W51", tuesday), "live");
  assert.equal(R.viewMode("2026-W50", tuesday), "stale");
  assert.equal(R.defaultDay(tuesday), 1);
});

// ---------------------------------------------------------------- haku
const hits = (q, text) => R.textMatches(text, R.parseQuery(q));

test("haku: taivutusmuodot ja synonyymit", () => {
  assert.ok(hits("lohi", "Metsästäjän lohta"));
  assert.ok(hits("lohta", "Grillattu lohi"));
  assert.ok(hits("lohi", "Savulohikeitto"));
  assert.ok(hits("lohi", "Salmon poke"));
  assert.ok(hits("kana", "Paholaisen broileria"));
  assert.ok(hits("broileri", "Italialainen kanapata"));
  assert.ok(hits("keitto", "Kermainen lohikeitto"));
  assert.ok(hits("kiusaus", "Janssonin kiusaus tai kinkkukiusaus"));
});

test("haku: sanan alusta, ei osumaa sanan keskeltä", () => {
  assert.equal(hits("kana", "Paahdettua porkkanaa"), false);
  assert.equal(hits("kana", "Pinaattikeitto kananmunalla"), false);
  assert.equal(hits("lohi", "Lohkoperunat"), false);
});

test("haku: useampi sana = kaikkien osuttava", () => {
  assert.ok(hits("lohi keitto", "Kermainen lohikeitto"));
  assert.equal(hits("lohi pizza", "Kermainen lohikeitto"), false);
});

test("haku: korostus suojaa HTML:n ja merkitsee osuman", () => {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  assert.equal(R.highlight("Lohta & <b>", R.parseQuery("lohi"), esc), "<mark>Lohta</mark> &amp; &lt;b>");
  assert.equal(R.highlight("Porkkanaa", R.parseQuery("kana"), esc), "Porkkanaa");
});

// ---------------------------------------------------------------- hinnat ja etäisyys
test("hinnat: haarukka lasketaan päivän annoksista, lisämyynti ei vaikuta", () => {
  const items = [{ price: "13,70 €" }, { price: "16,00 €" }, { price: "15,00 €" }, { price: "4,50 €", kind: "extra" }];
  assert.equal(R.priceRange(items, "13,70–14,00 €"), "13,70–16,00 €");
  assert.equal(R.priceRange([{ price: "14,00 €" }], null), "14,00 €");
  assert.equal(R.priceRange([{ title: "x" }], "11,90 €"), "11,90 €");
  assert.equal(R.priceRange([{ title: "x" }], null), null);
});

test("etäisyys: alle 50 m ei näy metreinä, muuten pyöristys", () => {
  assert.equal(R.formatDistance(4), "alle 50 m");
  assert.equal(R.formatDistance(123), "120 m");
  assert.equal(R.formatDistance(1234), "1,2 km");
  assert.equal(R.formatDistance(null), null);
});

// ---------------------------------------------------------------- URL-tila
test("URL-tila: päivä, haku, suodattimet, suosikit, retro säilyvät", () => {
  const search = R.encodeState(
    { day: 1, query: "lohi", filters: ["G", "M"], favOnly: true, group: "Tullintori", nearest: true, retro: true },
    "?paikka=vaasa"
  );
  const back = R.decodeState(search);
  assert.equal(back.day, 1);
  assert.equal(back.query, "lohi");
  assert.deepEqual(back.filters, ["G", "M"]);
  assert.equal(back.favOnly, true);
  assert.equal(back.group, "Tullintori");
  assert.equal(back.nearest, true);
  assert.equal(back.retro, true);
  assert.match(search, /paikka=vaasa/);
});

test("URL-tila: oletuspäivää ei kirjoiteta, tuntemattomat suodattimet hylätään", () => {
  assert.equal(R.encodeState({ day: 2, dayIsDefault: true, filters: [] }, ""), "");
  assert.deepEqual(R.decodeState("?ruoka=g,xx,veg").filters, ["G", "Veg"]);
  assert.equal(R.decodeState("?retro=0").retro, false);
  assert.equal(R.decodeState("").retro, null);
});

// Kodan uusintatesti 13.12.2026
test("haku ja ruokavalio osuvat samaan annokseen (lohikeitto G,L ei osu hakuun lohi + G,M)", () => {
  const pkg = {
    title: "Lounas",
    parts: [
      { title: "Lohikeitto", diets: ["G", "L"] },
      { title: "Broileria ja riisiä", diets: ["G", "M"] },
    ],
  };
  const terms = R.parseQuery("lohi");
  assert.equal(R.matchItem(pkg, ["G", "M"], terms, false), null);
  const ok = R.matchItem(pkg, ["G"], terms, false);
  assert.deepEqual(ok.parts.map((p) => p.match), [true, false]);
  assert.equal(R.matchCount(ok), 1);
  // Paketin nimi kuuluu osien hakutekstiin
  const veg = { title: "Kasvislounas", parts: [{ title: "Tortilloja", diets: ["L"] }, { title: "Salsaa", diets: ["M"] }] };
  assert.equal(R.matchCount(R.matchItem(veg, [], R.parseQuery("kasvislounas"), false)), 2);
  // Tavallinen rivi: molempien on osuttava samaan riviin
  assert.equal(R.matchItem({ title: "Lohikeitto", diets: ["G", "L"] }, ["M"], terms, false), null);
  assert.ok(R.matchItem({ title: "Lohikeitto", diets: ["G", "M"] }, ["M"], terms, false));
  // Ravintolan nimi osui: hakusana ei rajaa, ruokavalio rajaa
  assert.ok(R.matchItem({ title: "Pasta", diets: ["M"] }, ["M"], terms, true));
  assert.equal(R.matchItem({ title: "Pasta", diets: ["L"] }, ["M"], terms, true), null);
  // Lisämyynti ei näy haussa
  assert.equal(R.matchItem({ title: "Add lohi", kind: "extra" }, [], terms, false), null);
});

test("suljettu-ilmoitus tekee koko päivästä suljetun, vaikka perässä olisi viikon lista", () => {
  assert.equal(
    R.dayStatus([
      { title: "HOLA AMIGOS, TODAY WE ARE CLOSED", kind: "closed" },
      { title: "BBQ BURRITO", price: "14,50 €" },
    ]),
    "closed"
  );
  assert.equal(R.dayStatus([{ title: "Lisäksi kahvi", kind: "extra" }, { title: "Keitto" }]), "menu");
});

test("muistettu retro tai alue ei ilmesty osoitteeseen itsestään", () => {
  assert.equal(R.encodeState({ day: 1, retro: null, group: null }, ""), "?paiva=ti");
  assert.equal(R.encodeState({ retro: false }, ""), "?retro=0");
  assert.equal(R.encodeState({ retro: null }, "?retro=1"), "");
});

// ---------------------------------------------------------------- pyhäpäivät
const day = (y, m, d) => new Date(y, m - 1, d, 12);

test("pyhäpäivät: joulu, uusivuosi ja loppiainen yleisellä säännöllä", () => {
  assert.deepEqual(R.holidayFor(day(2026, 12, 24)), { name: "Jouluaatto", kind: "eve" });
  assert.deepEqual(R.holidayFor(day(2026, 12, 25)), { name: "Joulupäivä", kind: "holiday" });
  assert.deepEqual(R.holidayFor(day(2026, 12, 26)), { name: "Tapaninpäivä", kind: "holiday" });
  assert.deepEqual(R.holidayFor(day(2026, 12, 31)), { name: "Uudenvuodenaatto", kind: "eve" });
  assert.deepEqual(R.holidayFor(day(2027, 1, 1)), { name: "Uudenvuodenpäivä", kind: "holiday" });
  assert.deepEqual(R.holidayFor(day(2027, 1, 6)), { name: "Loppiainen", kind: "holiday" });
  assert.deepEqual(R.holidayFor(day(2030, 12, 24)), { name: "Jouluaatto", kind: "eve" });
  assert.equal(R.holidayFor(day(2026, 12, 21)), null);
  assert.equal(R.holidayFor(day(2027, 1, 7)), null);
  assert.equal(R.holidayFor(day(2026, 12, 23)), null);
});

test("pyhäpäivät: pääsiäiseen sidotut ja juhannus lasketaan vuoden mukaan", () => {
  assert.equal(R.easterSunday(2026).toDateString(), day(2026, 4, 5).toDateString());
  assert.equal(R.easterSunday(2027).toDateString(), day(2027, 3, 28).toDateString());
  assert.equal(R.holidayFor(day(2027, 3, 26)).name, "Pitkäperjantai");
  assert.equal(R.holidayFor(day(2027, 3, 29)).name, "Toinen pääsiäispäivä");
  assert.equal(R.holidayFor(day(2027, 5, 6)).name, "Helatorstai");
  assert.deepEqual(R.holidayFor(day(2027, 6, 25)), { name: "Juhannusaatto", kind: "eve" });
  assert.equal(R.holidayFor(day(2027, 6, 24)), null);
  assert.equal(R.holidayFor(day(2027, 5, 1)).name, "Vappu");
  assert.equal(R.holidayFor(day(2027, 12, 6)).name, "Itsenäisyyspäivä");
});

test("pyhäpäivät: otsikko ja ilmoitus eivät väitä yksittäistä paikkaa kiinni", () => {
  assert.equal(R.withHoliday("To 24.12.", day(2026, 12, 24)), "To 24.12. · Jouluaatto");
  assert.equal(R.withHoliday("Ma 21.12.", day(2026, 12, 21)), "Ma 21.12.");
  assert.match(R.holidayNotice({ name: "Joulupäivä", kind: "holiday" }), /^Joulupäivä – useimmat lounaspaikat ovat kiinni\. .*tarkista aukiolo/);
  assert.match(R.holidayNotice({ name: "Jouluaatto", kind: "eve" }), /sulkevat aikaisin tai ovat kiinni/);
  assert.equal(R.holidayNotice(null), null);
});

test("viikkomenu tunnistetaan, päiväkohtainen lista ei", () => {
  const week = [{ title: "Possua talon tapaan", price: "13,90 €" }, { title: "Lehtipihvi" }];
  const same = { 0: week, 1: week, 2: week, 3: week, 4: week };
  assert.equal(R.isWeeklyMenu(same), true);
  assert.equal(R.isWeeklyMenu({ ...same, 2: [{ title: "Lohikeitto" }] }), false);
  assert.equal(R.isWeeklyMenu({ 0: week, 1: week, 2: [{ title: "Ei listaa", kind: "nolist" }], 3: [], 4: [] }), false);
  assert.equal(R.isWeeklyMenu({ 0: [{ title: "A" }], 1: [{ title: "B" }], 2: [{ title: "C" }], 3: [{ title: "D" }], 4: [{ title: "E" }] }), false);
});

test("pelkät ravintolan viestit (tervehdys) ovat oma tilansa eivätkä mene kolikkoon", () => {
  assert.equal(R.dayStatus([{ title: "Hyvää joulua!", kind: "extra" }, { title: "Lisäksi glögi", kind: "extra" }]), "notice");
  assert.deepEqual(R.coinPool([{ id: "a", status: "notice" }, { id: "b", status: "menu" }]), ["b"]);
});

// ---------------------------------------------------------------- jouluteema
const S = require("../assets/season.js");
const hki = (iso) => new Date(iso);

test("jouluteema: voimassa 21.12.–6.1. Suomen aikaa ja toistuu vuosittain", () => {
  assert.equal(S.activeTheme(hki("2026-12-20T21:59:00Z")), null); // 20.12. klo 23.59 Helsinki
  assert.equal(S.activeTheme(hki("2026-12-20T22:00:00Z")).id, "joulu"); // 21.12. klo 0.00
  assert.equal(S.activeTheme(hki("2026-12-24T10:00:00Z")).id, "joulu");
  assert.equal(S.activeTheme(hki("2027-01-01T10:00:00Z")).id, "joulu");
  assert.equal(S.activeTheme(hki("2027-01-06T21:59:00Z")).id, "joulu"); // 6.1. klo 23.59
  assert.equal(S.activeTheme(hki("2027-01-06T22:00:00Z")), null); // 7.1. klo 0.00
  assert.equal(S.activeTheme(hki("2027-06-15T10:00:00Z")), null);
  assert.equal(S.activeTheme(hki("2027-12-22T10:00:00Z")).id, "joulu");
});

test("jouluteema: ASCII-kuusi mahtuu kapeaan näkymään", () => {
  S.TREE.split("\n").forEach((l) => assert.ok(l.length <= 12, l));
});
