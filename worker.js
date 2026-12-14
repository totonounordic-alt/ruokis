// Palvelee kaikkia toimipisteiden lounassivuja samasta koodista (sites.json).
//
// Toimipisteet kuuluvat verkostoihin (sites.json: networks):
//   - toimipiste omassa osoitteessaan: hosts, esim. pinninkatu.aihio.fyi/
//   - verkoston toimipisteet polkuina: esim. ruokis.aihio.fyi/kokkola, juuressa valintasivu
//   - vanhat osoitteet (legacyHosts) ohjataan uuteen osoitteeseen
//   - fallbackHosts: väliaikaiset osoitteet, joissa verkoston polut toimivat ennen oman
//     osoitteen käyttöönottoa
// Toimipistettä ei näytetä toisen verkoston osoitteessa, joten verkostot pysyvät erillään.
//
// Somepalvelut (WhatsApp, Facebook, Slack ym.) lukevat linkin esikatselun HTML:stä ilman
// JavaScriptiä, joten toimipisteen otsikko, kuvaus ja kuva kirjoitetaan sivuun jo täällä.
// Samalla <html>-elementti saa data-site- ja data-theme-attribuutit ja vuodenajan mukaisen
// kuvituksen, jolloin oikea teema näkyy heti ilman välähdystä.
import conf from "./sites.json";
import { dispatchUpdate } from "./scheduler.js";

const published = (id) => Boolean(conf.sites[id]) && conf.sites[id].published !== false;
const networks = conf.networks || {};

// Verkostot, joiden toimipisteitä tässä osoitteessa saa näyttää (null = tuntematon osoite,
// esim. paikallinen testaus tai workers.dev, jossa kaikki toimipisteet näytetään)
function networksFor(host) {
  const found = Object.entries(networks)
    .filter(([, n]) => (n.hosts || []).includes(host) || (n.fallbackHosts || []).includes(host))
    .map(([id]) => id);
  return found.length ? found : null;
}

// Vanhan osoitteen polku uudessa osoitteessa. Kysely (?paiva=ti ym.) säilyy.
const LEGACY_DATA = /^\/lounasdata(-[a-z]+)?\.json$/;
function legacyPath(id, pathname) {
  if (LEGACY_DATA.test(pathname)) return `/data/${id}.json`; // vanhan sivun data-osoite
  if (/^\/(data|assets)\//.test(pathname) || pathname === "/sites.json") return pathname;
  const m = pathname.match(/^\/([a-z0-9-]+)\/?$/);
  if (m && conf.sites[m[1]] && conf.sites[m[1]].network === conf.sites[id].network) return "/" + m[1];
  return "/" + id; // juuri, /tampere, /index.html ja muut vanhat polut
}

function legacyRedirect(url) {
  for (const [id, site] of Object.entries(conf.sites)) {
    if (published(id) && (site.legacyHosts || []).includes(url.hostname)) {
      const home = (networks[site.network] || {}).hosts || [];
      if (home.length) return Response.redirect(`https://${home[0]}${legacyPath(id, url.pathname)}${url.search}`, 301);
    }
  }
  return null;
}

function siteFor(url) {
  const allowed = networksFor(url.hostname);
  const ok = (id) => published(id) && (!allowed || allowed.includes(conf.sites[id].network));
  const m = url.pathname.match(/^\/([a-z0-9-]+)\/?$/);
  if (m && m[1] !== "index.html") return ok(m[1]) ? m[1] : null;
  for (const [id, site] of Object.entries(conf.sites)) {
    if (ok(id) && (site.hosts || []).includes(url.hostname)) return id;
  }
  return allowed ? null : conf.defaultSite;
}

function siteAllowedHere(id, url) {
  const allowed = networksFor(url.hostname);
  if (!allowed || !conf.sites[id]) return true;
  return allowed.includes(conf.sites[id].network);
}

async function filteredSites(request, env, url) {
  const res = await env.ASSETS.fetch(request);
  const allowed = networksFor(url.hostname);
  if (!allowed || !res.ok) return res;
  const data = await res.json();
  const sites = Object.fromEntries(Object.entries(data.sites).filter(([, s]) => allowed.includes(s.network)));
  const nets = Object.fromEntries(
    Object.entries(data.networks || {})
      .filter(([id]) => allowed.includes(id))
      .map(([id, n]) => {
        const { fallbackHosts, ...rest } = n; // väliaikaiset osoitteet eivät kuulu julkiseen tietoon
        return [id, rest];
      })
  );
  const { _ohje, ...pub } = data; // sisäinen ohje ei kuulu julkiseen tiedostoon
  const out = { ...pub, sites, networks: nets };
  if (!sites[out.defaultSite]) out.defaultSite = Object.keys(sites)[0];
  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" },
  });
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Verkoston juurisivu: lista toimipisteistä
function networkHome(networkId) {
  const n = networks[networkId];
  const sites = Object.entries(conf.sites).filter(([id, s]) => published(id) && s.network === networkId);
  const cards = sites
    .map(
      ([id, s]) => `<a class="card" href="/${id}"><img src="/${esc(s.icons.svg)}" alt="" width="48" height="48">
      <span><b>${esc(s.brandMain)} lounas</b><small>${esc(s.kicker)}</small></span></a>`
    )
    .join("");
  return new Response(
    `<!DOCTYPE html><html lang="fi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(n.title || "Lounaslistat")}</title><meta name="description" content="${esc(n.description || "")}">
<meta name="color-scheme" content="light dark">
<script>try{var q=new URLSearchParams(location.search).get("retro");if(q==="1"||q==="0")localStorage.setItem("ruokis_retro",q);if(localStorage.getItem("ruokis_retro")==="1")document.documentElement.dataset.retro="1"}catch(e){}</script>
<script src="/assets/dos-prompt.js" defer></script><style>
:root{--bg:#f2f6fc;--card:#fff;--text:#0f172a;--muted:#64748b;--line:#e2e8f0}
@media (prefers-color-scheme:dark){:root{--bg:#0b1220;--card:#131c2e;--text:#e2e8f0;--muted:#8a99b0;--line:#2a3852}}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:560px;margin:0 auto;padding:2.5rem 1rem}h1{font-size:1.7rem;margin:0 0 .3rem}p{color:var(--muted);margin:0 0 1.6rem}
.card{display:flex;align-items:center;gap:1rem;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:1rem 1.1rem;margin-bottom:.8rem;color:inherit;text-decoration:none}
.card:hover{border-color:#93c5fd}.card img{border-radius:12px}.card b{display:block;font-size:1.1rem}.card small{color:var(--muted)}
footer{color:var(--muted);margin-top:2rem}footer a{color:inherit}.credit{display:none}:root[data-retro="1"] .credit{display:block}
:root[data-retro="1"]{--bg:#0000aa;--card:#000;--text:#ffff55;--muted:#aaaaaa;--line:#fff}
:root[data-retro="1"] body{font-family:"IBM VGA",ui-monospace,monospace}
:root[data-retro="1"] h1{font-weight:normal;color:#fff}:root[data-retro="1"] .card{border-radius:0;border:2px solid #fff;box-shadow:6px 6px 0 #000}
:root[data-retro="1"] .card b{font-weight:normal}:root[data-retro="1"] .card small{color:#55ffff}:root[data-retro="1"] .card img{border-radius:0;image-rendering:pixelated}
</style></head><body><main><h1>${esc(n.title || "Lounaslistat")}</h1><p>${esc(n.description || "")}</p>${cards}<footer><small class="credit">Kirjasin: IBM VGA 8×16, <a href="https://int10h.org/oldschool-pc-fonts/">The Ultimate Oldschool PC Font Pack</a> (VileR), <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.fi">CC BY-SA 4.0</a>.</small><div data-dos-prompt></div></footer></main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } }
  );
}

const abs = (origin, p) => (/^https?:\/\//.test(p) ? p : origin + "/" + p.replace(/^\//, ""));

class SetAttr {
  constructor(attrs) {
    this.attrs = attrs;
  }
  element(el) {
    for (const [k, v] of Object.entries(this.attrs)) el.setAttribute(k, v);
  }
}

// Huom: kentän nimi ei saa olla "text", koska HTMLRewriter tulkitsee sen tekstinkäsittelijäksi
class SetText {
  constructor(value) {
    this.value = value;
  }
  element(el) {
    el.setInnerContent(this.value);
  }
}

export default {
  async scheduled(controller, env) {
    await dispatchUpdate(env);
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const redirect = legacyRedirect(url);
    if (redirect) return redirect;

    // Asetukset ja data vain tämän osoitteen verkostoista, jotta verkostot eivät näy toisissaan
    if (url.pathname === "/sites.json") return filteredSites(request, env, url);
    const dataId = url.pathname.match(/^\/data\/([a-z0-9-]+)\.json$/);
    if (dataId && !siteAllowedHere(dataId[1], url)) return new Response("Not found", { status: 404 });

    const isPage = url.pathname === "/" || url.pathname === "/index.html" || /^\/[a-z0-9-]+\/?$/.test(url.pathname);
    if (!isPage) return env.ASSETS.fetch(request);

    const siteId = siteFor(url);
    if (!siteId) {
      const allowed = networksFor(url.hostname) || [];
      const home = allowed.find((n) => (networks[n].hosts || []).includes(url.hostname));
      if ((url.pathname === "/" || url.pathname === "/index.html") && home) return networkHome(home);
      return env.ASSETS.fetch(request); // tavallinen tiedosto tai 404
    }

    const site = conf.sites[siteId];
    // Assets-palvelu ohjaa /index.html-osoitteen juureen, joten haetaan sivu juuresta
    const page = await env.ASSETS.fetch(new Request(new URL("/", url), request));
    // Vuodenajan mukainen kuvitus ja esikatselukuva (Suomen aika), sama sääntö kuin sivulla
    const month = Number(new Intl.DateTimeFormat("en", { timeZone: "Europe/Helsinki", month: "numeric" }).format(new Date()));
    const winter = Boolean(site.hero.winterImage) && (site.hero.winterMonths || []).includes(month);
    const heroImage = winter ? site.hero.winterImage : site.hero.image;
    const ogImage = winter && site.ogImageWinter ? site.ogImageWinter : site.ogImage;
    const origin = url.origin;

    return new HTMLRewriter()
      .on("html", new SetAttr({
        "data-site": siteId,
        "data-theme": site.theme || "",
        style: `--hero-image: url("/${heroImage.replace(/^\//, "")}")`,
      }))
      .on("title", new SetText(site.title))
      .on("#metaDescription", new SetAttr({ content: site.description }))
      .on("#ogTitle", new SetAttr({ content: site.title }))
      .on("#ogDescription", new SetAttr({ content: site.description }))
      .on("#ogImage", new SetAttr({ content: abs(origin, ogImage) }))
      .on("#themeColor", new SetAttr({ content: site.themeColor }))
      .on("#faviconSvg", new SetAttr({ href: "/" + site.icons.svg }))
      .on("#faviconPng", new SetAttr({ href: "/" + site.icons.png }))
      .on("#touchIcon", new SetAttr({ href: "/" + site.icons.touch }))
      .transform(page);
  },
};
