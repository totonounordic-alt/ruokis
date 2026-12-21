// Ruokis: sivun puhdas logiikka (ei DOM-viittauksia), jotta sen voi testata Node.js:llä.
// Selaimessa käytössä globaalina window.Ruokis, Nodessa module.exports.
(function (root) {
  "use strict";

  // ------------------------------------------------------------------------
  // Ruokavaliomerkinnät
  // ------------------------------------------------------------------------
  // Veg = vegaaninen, K = kasvisruoka (voi sisältää maitoa tai munaa), PG = gluteeniton pyydettäessä
  const DIET_ORDER = ["G", "PG", "L", "VL", "M", "K", "Veg"];
  const DIET_TITLES = {
    G: "Gluteeniton",
    PG: "Gluteeniton pyydettäessä",
    L: "Laktoositon",
    VL: "Vähälaktoosinen",
    M: "Maidoton",
    K: "Kasvisruoka",
    Veg: "Vegaaninen",
  };
  const DIET_LABELS = { PG: "(G)" };
  // Perustellut päätelmät: maidoton on laktoositon ja vähälaktoosinen, vegaaninen on kasvisruokaa,
  // maidotonta ja laktoositonta. Muuta ei päätellä.
  const IMPLIES = { M: ["L", "VL"], L: ["VL"], Veg: ["K", "M", "L", "VL"] };
  const IMPLY_REASON = {
    M: "maidoton on myös laktoositon",
    L: "laktoositon on myös vähälaktoosinen",
    Veg: "vegaaninen on myös maidoton ja kasvisruoka",
  };

  // Annoksen merkinnät + päätellyt. explicit = lähteen merkinnät, derived = päätelty nimestä tai toisesta merkinnästä.
  function expandDiets(diets, derived) {
    const explicit = new Set(diets || []);
    const all = new Set(explicit);
    const reasons = {};
    (derived || []).forEach((d) => {
      if (!all.has(d)) {
        all.add(d);
        reasons[d] = "päätelty annoksen nimestä";
      }
    });
    let changed = true;
    while (changed) {
      changed = false;
      for (const d of [...all]) {
        for (const imp of IMPLIES[d] || []) {
          if (!all.has(imp)) {
            all.add(imp);
            reasons[imp] = IMPLY_REASON[d];
            changed = true;
          }
        }
      }
    }
    return { explicit, all, reasons };
  }

  function satisfies(all, filter) {
    if (filter === "G") return all.has("G") || all.has("PG");
    return all.has(filter);
  }

  function hasDietInfo(entry) {
    return Boolean((entry.diets && entry.diets.length) || (entry.derived && entry.derived.length));
  }

  // Kaikkien valittujen suodattimien on täytyttävä samassa annoksessa (JA-logiikka)
  function entryMatches(entry, filters) {
    if (!filters || !filters.length) return true;
    const { all } = expandDiets(entry.diets, entry.derived);
    return filters.every((f) => satisfies(all, f));
  }

  // Näytettävät merkit: lähteen merkit + nimestä päätellyt aina, muut päätellyt vain kun niillä suodatetaan.
  function badgesFor(entry, filters) {
    const { explicit, all, reasons } = expandDiets(entry.diets, entry.derived);
    const active = new Set(filters || []);
    const out = [];
    DIET_ORDER.forEach((code) => {
      if (!all.has(code)) return;
      if (explicit.has(code)) {
        out.push({ code, inferred: false });
      } else if ((entry.derived || []).includes(code) || active.has(code)) {
        if (code === "K" && all.has("Veg")) return; // Veg kertoo jo kasvisruoasta
        out.push({ code, inferred: true, reason: reasons[code] });
      }
    });
    return out;
  }

  // Päivän rivien tila: menu | closed | nolist | notice
  // notice = pelkkiä ravintolan omia viestejä ilman annoksia (esim. "Hyvää joulua!")
  function dayStatus(items) {
    const real = (items || []).filter((it) => it.kind !== "extra");
    if (!real.length) return (items || []).length ? "notice" : "nolist";
    if (real.every((it) => it.kind === "nolist")) return "nolist";
    // Suljettu-ilmoitus koskee koko päivää, vaikka sen perässä olisi viikon lista ("TODAY WE ARE CLOSED")
    if (real.some((it) => it.kind === "closed")) return "closed";
    return "menu";
  }

  // Yksi annosrivi suodattimien läpi. Palauttaa null tai rivin (kokonaisuuden osat merkittyinä).
  function filterItem(item, filters) {
    const active = filters && filters.length;
    if (item.kind === "nolist" || item.kind === "closed") return active ? null : item;
    if (item.kind === "extra") return active ? null : item;
    if (Array.isArray(item.parts) && item.parts.length) {
      const parts = item.parts.map((p) => ({ ...p, match: !active || entryMatches(p, filters) }));
      if (active && !parts.some((p) => p.match)) return null;
      return { ...item, parts };
    }
    return entryMatches(item, filters) ? item : null;
  }

  // Haku ja ruokavaliot samaan annokseen: kokonaisuuden osan on täytettävä molemmat.
  // Paketin nimi ja kuvaus kuuluvat jokaisen osan hakutekstiin ("Kasvislounas" + "tortillat").
  // restMatches = ravintolan nimi osui hakuun, jolloin hakusana ei rajaa annoksia.
  function matchItem(item, filters, terms, restMatches) {
    const dietActive = Boolean(filters && filters.length);
    const textActive = Boolean(terms && terms.length) && !restMatches;
    if (item.kind === "nolist" || item.kind === "closed") return dietActive || textActive ? null : item;
    if (item.kind === "extra") return dietActive || (terms && terms.length) ? null : item;
    const head = [item.title, item.desc, item.alt].filter(Boolean).join(" ");
    if (Array.isArray(item.parts) && item.parts.length) {
      const parts = item.parts.map((p) => ({
        ...p,
        match: entryMatches(p, filters) && (!textActive || textMatches(head + " " + (p.title || "") + " " + (p.desc || ""), terms)),
      }));
      if ((dietActive || textActive) && !parts.some((p) => p.match)) return null;
      if (!dietActive && !textActive) parts.forEach((p) => (p.match = true));
      return { ...item, parts };
    }
    if (!entryMatches(item, filters)) return null;
    if (textActive && !textMatches(head, terms)) return null;
    return item;
  }

  // Osumien määrä: kokonaisuudesta lasketaan sopivat osat, muuten rivi on yksi annos
  function matchCount(item) {
    if (Array.isArray(item.parts) && item.parts.length) return item.parts.filter((p) => p.match).length || 1;
    return 1;
  }

  function restaurantHasDietInfo(items) {
    return (items || []).some(
      (it) => hasDietInfo(it) || (Array.isArray(it.parts) && it.parts.some(hasDietInfo))
    );
  }

  // ------------------------------------------------------------------------
  // Päivämäärät
  // ------------------------------------------------------------------------
  const DAY_SHORT = ["Ma", "Ti", "Ke", "To", "Pe"];
  const DAY_LONG = ["Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai"];
  const DAY_GENITIVE = ["maanantain", "tiistain", "keskiviikon", "torstain", "perjantain"];
  const DAY_ESSIVE = ["maanantaina", "tiistaina", "keskiviikkona", "torstaina", "perjantaina"];
  const DAY_PARAM = ["ma", "ti", "ke", "to", "pe"];

  function isoWeekKey(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
  }

  // "2026-W50" -> viikon ma–pe päivämäärät (paikallinen aika, klo 12 kesäaikasiirtymien varalta)
  function weekDates(weekKey, now) {
    const m = /^(\d{4})-W(\d{2})$/.exec(weekKey || "");
    let monday;
    if (m) {
      const year = Number(m[1]);
      const week = Number(m[2]);
      const jan4 = new Date(year, 0, 4, 12);
      const jan4Day = jan4.getDay() || 7;
      monday = new Date(year, 0, 4 - jan4Day + 1 + (week - 1) * 7, 12);
    } else {
      const base = now ? new Date(now) : new Date();
      monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() - ((base.getDay() + 6) % 7), 12);
    }
    return [0, 1, 2, 3, 4].map((i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i, 12));
  }

  const dm = (d) => `${d.getDate()}.${d.getMonth() + 1}.`;
  function formatDayShort(date, idx) {
    return `${DAY_SHORT[idx]} ${dm(date)}`;
  }
  function formatDayLong(date, idx) {
    return `${DAY_LONG[idx]} ${dm(date)}${date.getFullYear()}`;
  }
  function formatRange(dates) {
    const a = dates[0];
    const b = dates[dates.length - 1];
    return a.getMonth() === b.getMonth() ? `${a.getDate()}.–${dm(b)}${b.getFullYear()}` : `${dm(a)}–${dm(b)}${b.getFullYear()}`;
  }

  // Viikonpäivä 0–4 tai null viikonloppuna
  function weekdayIndex(date) {
    const d = date.getDay();
    return d >= 1 && d <= 5 ? d - 1 : null;
  }

  // Mitä näytetään: "live" (tämän viikon listat arkena), "weekend" tai "stale" (data on vanhalta viikolta)
  function viewMode(dataWeek, now) {
    if (weekdayIndex(now) === null) return "weekend";
    if (dataWeek && dataWeek !== isoWeekKey(now)) return "stale";
    return "live";
  }

  // Oletuspäivä: arkena tämä päivä, viikonloppuna kuluneen viikon perjantai
  function defaultDay(now) {
    const idx = weekdayIndex(now);
    return idx === null ? 4 : idx;
  }

  // ------------------------------------------------------------------------
  // Pyhäpäivät (paikallinen kalenteri, ei palvelinkutsuja)
  // ------------------------------------------------------------------------
  // kind: "holiday" = pyhäpäivä, "eve" = aatto (monet sulkevat aikaisin tai ovat kiinni).
  // Uuden pyhän voi lisätä taulukkoon: kiinteä päivä (kk, pv) tai siirtyvä (päiviä pääsiäisestä).
  const FIXED_HOLIDAYS = [
    { m: 1, d: 1, name: "Uudenvuodenpäivä", kind: "holiday" },
    { m: 1, d: 6, name: "Loppiainen", kind: "holiday" },
    { m: 5, d: 1, name: "Vappu", kind: "holiday" },
    { m: 12, d: 6, name: "Itsenäisyyspäivä", kind: "holiday" },
    { m: 12, d: 24, name: "Jouluaatto", kind: "eve" },
    { m: 12, d: 25, name: "Joulupäivä", kind: "holiday" },
    { m: 12, d: 26, name: "Tapaninpäivä", kind: "holiday" },
    { m: 12, d: 31, name: "Uudenvuodenaatto", kind: "eve" },
  ];
  const EASTER_HOLIDAYS = [
    { offset: -2, name: "Pitkäperjantai", kind: "holiday" },
    { offset: 0, name: "Pääsiäispäivä", kind: "holiday" },
    { offset: 1, name: "Toinen pääsiäispäivä", kind: "holiday" },
    { offset: 39, name: "Helatorstai", kind: "holiday" },
  ];

  // Pääsiäispäivä (gregoriaaninen kalenteri, Meeus/Jones/Butcher)
  function easterSunday(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day, 12);
  }

  // Päivän pyhä tai aatto: { name, kind } tai null
  function holidayFor(date) {
    if (!date) return null;
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    const d = date.getDate();
    const fixed = FIXED_HOLIDAYS.find((h) => h.m === m && h.d === d);
    if (fixed) return { name: fixed.name, kind: fixed.kind };
    const easter = easterSunday(y);
    const diff = Math.round((new Date(y, m - 1, d, 12) - easter) / 86400000);
    const moving = EASTER_HOLIDAYS.find((h) => h.offset === diff);
    if (moving) return { name: moving.name, kind: moving.kind };
    // Juhannusaatto: perjantai 19.–25.6., juhannuspäivä: lauantai 20.–26.6.
    if (m === 6 && date.getDay() === 5 && d >= 19 && d <= 25) return { name: "Juhannusaatto", kind: "eve" };
    if (m === 6 && date.getDay() === 6 && d >= 20 && d <= 26) return { name: "Juhannuspäivä", kind: "holiday" };
    // Pyhäinpäivä: lauantai 31.10.–6.11.
    if (date.getDay() === 6 && ((m === 10 && d === 31) || (m === 11 && d <= 6))) return { name: "Pyhäinpäivä", kind: "holiday" };
    return null;
  }

  // Pyhäpäivän ilmoitus listojen yläpuolelle. Ei väitetä yksittäistä paikkaa kiinni.
  function holidayNotice(holiday) {
    if (!holiday) return null;
    const lead =
      holiday.kind === "eve"
        ? `${holiday.name} – monet lounaspaikat sulkevat aikaisin tai ovat kiinni.`
        : `${holiday.name} – useimmat lounaspaikat ovat kiinni.`;
    return `${lead} Listat perustuvat ravintoloiden omiin tietoihin, tarkista aukiolo ravintolan sivuilta.`;
  }

  // Viikkomenu: sama lista vähintään kolmena arkipäivänä eikä yhtään poikkeavaa listapäivää
  function isWeeklyMenu(menus) {
    const days = [0, 1, 2, 3, 4].map((i) => (menus && menus[i]) || []);
    const sigs = days
      .filter((items) => dayStatus(items) === "menu")
      .map((items) =>
        JSON.stringify(items.filter((it) => !it.kind).map((it) => [it.title, it.desc || "", it.price || "", (it.parts || []).map((p) => p.title)]))
      );
    return sigs.length >= 3 && sigs.every((s) => s === sigs[0]);
  }

  // Päiväotsikko pyhän nimellä: "To 24.12. · Jouluaatto"
  function withHoliday(label, date) {
    const h = holidayFor(date);
    return h ? `${label} · ${h.name}` : label;
  }

  // ------------------------------------------------------------------------
  // Haku
  // ------------------------------------------------------------------------
  // Hakusanojen ryhmät: kirjoitetut muodot (keys) ja sanan alusta osuvat vastineet (match, regex).
  // "\p{L}*" alussa sallii yhdyssanan loppuosan (lohikeitto), muuten osuma vain sanan alusta,
  // jotta "kana" ei osu "porkkanaan".
  const L = "\\p{L}*";
  const SYNONYMS = [
    { keys: ["lohi", "lohta", "lohen", "lohet", "lohesta", "lax", "salmon"], match: ["lohi", "lohta", "lohen", "lohes", `${L}lohi`, `${L}lohta`, "lax", "salmon"] },
    { keys: ["kana", "kanaa", "kanan", "kanat", "kanaa", "broileri", "broileria", "broilerin", "broiler", "kyckling", "chicken"], match: ["kana(?!nmun)", "broiler", `${L}broiler`, "kyckling", "chicken"] },
    { keys: ["nauta", "naudan", "naudanliha", "härkä", "härän", "häränliha", "beef", "nöt"], match: ["nauta", "naud", "härkä(?!pap)", "härän", "beef", "nöt", "hanger"] },
    { keys: ["possu", "porsas", "porsaan", "sika", "sian", "pork", "fläsk"], match: ["possu", `${L}possu`, "porsa", "sian", "sika", "pork", "fläsk"] },
    { keys: ["kala", "kalaa", "kalan", "fisk", "fish"], match: ["kala(?!mata)", `${L}kala`, "fisk", "fish", "lohi", "lohta", "lohen", `${L}lohi`, "seiti", "turska", "ahven", `${L}ahven`, "kuha", "siika", "muikku", "silak", "kampela", "lax"] },
    { keys: ["kasvis", "kasvisruoka", "kasvisruokaa", "vege", "vegaani", "vegaaninen", "vegaanista", "vegan", "vegetaarinen", "veggie"], match: ["kasvis", `${L}kasvis`, "vege", `${L}vege`, "vegaan", "vegan", "vegetar", "veggie", "tofu", "härkis", "falafel"] },
    { keys: ["katkarapu", "katkarapuja", "katkaravut", "katkaravuilla", "räkor", "shrimp", "prawn"], match: ["katkara", "räk", "shrimp", "prawn", "scampi"] },
    { keys: ["keitto", "keittoa", "keittoja", "soppa", "soup"], match: [`${L}keit(?:to|toa|ot|toja)`, `${L}soppa`, "soup"] },
    { keys: ["peruna", "perunaa", "perunat", "potatis", "potato"], match: [`${L}perun`, `${L}potatis`, "potato"] },
    { keys: ["pizza", "pizzaa", "pitsa", "pitsaa"], match: [`${L}pizz`, `${L}pits`] },
    { keys: ["burger", "burgeri", "burgeria", "hampurilainen", "hampurilaista"], match: [`${L}burger`, "hampurilai"] },
    { keys: ["salaatti", "salaattia", "sallad", "salad"], match: [`${L}salaat`, `${L}sallad`, `${L}salad`] },
    { keys: ["pasta", "pastaa"], match: [`${L}pasta`, "lasagne", "spaghett", "spagett", "linguin", "penne", "tagliatel", "ravioli", "gnocch"] },
    { keys: ["riisi", "riisiä", "ris", "rice"], match: [`${L}riisi`, "ris\\b", "rice"] },
    { keys: ["juusto", "juustoa", "ost", "cheese"], match: [`${L}juust`, "ost\\b", "cheese", "halloum", "feta", "mozzarel", "cheddar", "parmesa"] },
  ];
  const ENDINGS = ["ineen", "ssa", "ssä", "sta", "stä", "lla", "llä", "lta", "ltä", "lle", "ksi", "tta", "ttä", "ita", "itä", "ja", "jä", "ta", "tä", "na", "nä", "en", "a", "ä", "n", "t"];

  function normalize(text) {
    return String(text || "").toLocaleLowerCase("fi").normalize("NFC");
  }

  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // Kevyt suomen päätteiden karsinta: "lohikeittoa" -> "lohikeitto", "kiusausta" -> "kiusaus"
  function stem(token) {
    if (token.length < 6) return token;
    for (const end of ENDINGS) {
      if (token.endsWith(end) && token.length - end.length >= 4) return token.slice(0, -end.length);
    }
    return token;
  }

  // Hakulause -> termit; jokainen termi on lista regex-vastineita (sanan alusta)
  function parseQuery(query) {
    const tokens = normalize(query)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length >= 2);
    return tokens.map((t) => {
      const group = SYNONYMS.find((g) => g.keys.includes(t) || (t.length >= 4 && g.keys.some((k) => k.length >= 4 && k.startsWith(t))));
      if (group) return { token: t, variants: group.match };
      const s = stem(t);
      // Pitkä sana voi olla myös yhdyssanan loppuosa ("kiusaus" -> "kinkkukiusaus")
      return { token: t, variants: s.length >= 6 ? [escapeRe(s), `${L}${escapeRe(s)}`] : [escapeRe(s)] };
    });
  }

  function termRegex(term, flags) {
    return new RegExp(`(^|[^\\p{L}\\p{N}])((?:${term.variants.join("|")})\\p{L}*)`, flags || "iu");
  }

  // Kaikkien termien on osuttava tekstiin (JA)
  function textMatches(text, terms) {
    if (!terms.length) return true;
    const t = normalize(text);
    return terms.every((term) => termRegex(term).test(t));
  }

  // Korostus: palauttaa HTML:n, jossa osumat <mark>-tageissa. esc = HTML-suojaus.
  function highlight(text, terms, esc) {
    const raw = String(text || "");
    if (!terms || !terms.length) return esc(raw);
    const ranges = [];
    terms.forEach((term) => {
      const re = termRegex(term, "giu");
      let m;
      while ((m = re.exec(raw))) {
        const start = m.index + m[1].length;
        ranges.push([start, start + m[2].length]);
        if (re.lastIndex === m.index) re.lastIndex++;
      }
    });
    if (!ranges.length) return esc(raw);
    ranges.sort((a, b) => a[0] - b[0]);
    let out = "";
    let pos = 0;
    ranges.forEach(([s, e]) => {
      if (s < pos) return;
      out += esc(raw.slice(pos, s)) + "<mark>" + esc(raw.slice(s, e)) + "</mark>";
      pos = e;
    });
    return out + esc(raw.slice(pos));
  }

  function itemText(item) {
    return [item.title, item.desc, item.alt, ...(item.parts || []).map((p) => p.title)].filter(Boolean).join(" ");
  }

  // ------------------------------------------------------------------------
  // Kolikko
  // ------------------------------------------------------------------------
  // Arvontajoukko: näkyvät kortit, joilla on valitulle päivälle lista ja jotka ovat avoimia kaikille
  function coinPool(cards) {
    return cards.filter((c) => c.status === "menu" && c.access !== "staff").map((c) => c.id);
  }

  // Arpoo joukosta, mieluiten eri ravintolan kuin edellinen (Heitä uudelleen)
  function pickCoin(pool, previous, random) {
    const rnd = random || Math.random;
    if (!pool.length) return null;
    const choices = pool.length > 1 && previous ? pool.filter((id) => id !== previous) : pool;
    return choices[Math.floor(rnd() * choices.length)];
  }

  // ------------------------------------------------------------------------
  // Hinnat ja etäisyys
  // ------------------------------------------------------------------------
  function priceValue(price) {
    const m = /(\d{1,3})(?:[.,](\d{1,2}))?/.exec(price || "");
    return m ? Number(m[1]) + Number((m[2] || "0").padEnd(2, "0")) / 100 : null;
  }

  function formatEuro(v) {
    return v.toFixed(2).replace(".", ",") + " €";
  }

  // Päivän annosten hintahaarukka; ilman hintoja ravintolan ilmoittama hinta; muuten null
  function priceRange(items, fallback) {
    const values = (items || [])
      .filter((it) => !it.kind)
      .map((it) => priceValue(it.price))
      .filter((v) => v !== null && v > 0);
    if (values.length) {
      const lo = Math.min(...values);
      const hi = Math.max(...values);
      return lo === hi ? formatEuro(lo) : `${formatEuro(lo).replace(" €", "")}–${formatEuro(hi)}`;
    }
    return fallback || null;
  }

  function formatDistance(m) {
    if (typeof m !== "number" || isNaN(m)) return null;
    if (m < 50) return "alle 50 m";
    if (m < 1000) return `${Math.round(m / 10) * 10} m`;
    return `${(m / 1000).toFixed(1).replace(".", ",")} km`;
  }

  // ------------------------------------------------------------------------
  // URL-tila: ?paiva=ti&haku=lohi&ruoka=G,M&suosikit=1&alue=Tullintori&lahimmat=1&retro=1
  // ------------------------------------------------------------------------
  const FILTER_CODES = ["G", "L", "VL", "M", "K", "Veg"];

  function decodeState(search) {
    const p = new URLSearchParams(search || "");
    const day = DAY_PARAM.indexOf((p.get("paiva") || "").toLowerCase());
    return {
      day: day >= 0 ? day : null,
      query: p.get("haku") || "",
      filters: (p.get("ruoka") || "")
        .split(",")
        .map((s) => FILTER_CODES.find((c) => c.toLowerCase() === s.trim().toLowerCase()))
        .filter(Boolean),
      favOnly: p.get("suosikit") === "1",
      group: p.get("alue") || null,
      nearest: p.get("lahimmat") === "1",
      retro: p.has("retro") ? p.get("retro") === "1" : null,
      past: p.get("viikko") === "edellinen",
    };
  }

  // Säilyttää tuntemattomat parametrit (esim. paikka=) ja kirjoittaa tilan
  function encodeState(state, search) {
    const p = new URLSearchParams(search || "");
    const set = (k, v) => (v ? p.set(k, v) : p.delete(k));
    set("paiva", state.day === null || state.day === undefined || state.dayIsDefault ? "" : DAY_PARAM[state.day]);
    set("haku", (state.query || "").trim());
    set("ruoka", (state.filters || []).join(","));
    set("suosikit", state.favOnly ? "1" : "");
    set("alue", state.group && state.group !== "ALL" ? state.group : "");
    set("lahimmat", state.nearest ? "1" : "");
    // Retro ja alue kirjoitetaan vain, jos ne tulivat osoitteesta tai käyttäjä valitsi ne (null = ei kirjoiteta)
    set("retro", state.retro === true ? "1" : state.retro === false ? "0" : "");
    const s = p.toString();
    return s ? "?" + s : "";
  }

  const api = {
    DIET_ORDER,
    DIET_TITLES,
    DIET_LABELS,
    FILTER_CODES,
    DAY_SHORT,
    DAY_LONG,
    DAY_GENITIVE,
    DAY_ESSIVE,
    expandDiets,
    entryMatches,
    badgesFor,
    hasDietInfo,
    dayStatus,
    filterItem,
    matchItem,
    matchCount,
    restaurantHasDietInfo,
    isoWeekKey,
    weekDates,
    formatDayShort,
    formatDayLong,
    formatRange,
    weekdayIndex,
    viewMode,
    defaultDay,
    easterSunday,
    holidayFor,
    holidayNotice,
    isWeeklyMenu,
    withHoliday,
    normalize,
    stem,
    parseQuery,
    textMatches,
    highlight,
    itemText,
    coinPool,
    pickCoin,
    priceValue,
    priceRange,
    formatDistance,
    decodeState,
    encodeState,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Ruokis = api;
})(typeof window !== "undefined" ? window : globalThis);
