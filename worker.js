// Palvelee kaikkia toimipisteiden lounassivuja samasta koodista (sites.json).
//
// Toimipisteet kuuluvat verkostoihin (sites.json: networks):
//   - verkoston toimipisteet polkuina: esim. ruokis.aihio.fyi/kokkola, juuressa valintasivu
//   - toimipiste omassa osoitteessaan: hosts (tällä hetkellä ei käytössä)
//   - vanhat osoitteet (legacyHosts) ohjataan uuteen osoitteeseen (301)
//   - vanhat toimipisteavaimet (legacyIds, esim. pinninkatu -> tulli): /<avain> ja
//     /data/<avain>.json ohjataan uuteen avaimeen
//   - fallbackHosts: väliaikaiset osoitteet, joissa verkoston polut toimivat ennen oman
//     osoitteen käyttöönottoa
// Toimipistettä ei näytetä toisen verkoston osoitteessa (jos verkostoja on useampi).
//
// Somepalvelut (WhatsApp, Facebook, Slack ym.) lukevat linkin esikatselun HTML:stä ilman
// JavaScriptiä, joten toimipisteen otsikko, kuvaus ja kuva kirjoitetaan sivuun jo täällä.
// Samalla <html>-elementti saa data-site- ja data-theme-attribuutit ja vuodenajan mukaisen
// kuvituksen, jolloin oikea teema näkyy heti ilman välähdystä.
import conf from "./sites.json";
import { dispatchUpdate } from "./scheduler.js";
import arch from "./architecture.json";
import { adminMode, archView, deployMeta, adminIndexBody, archPageBody } from "./admin.js";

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
  const oldData = pathname.match(/^\/data\/([a-z0-9-]+)\.json$/);
  if (oldData && (conf.sites[id].legacyIds || []).includes(oldData[1])) return `/data/${id}.json`;
  if (/^\/(data|assets)\//.test(pathname) || pathname === "/sites.json") return pathname;
  const m = pathname.match(/^\/([a-z0-9-]+)\/?$/);
  if (m && conf.sites[m[1]] && conf.sites[m[1]].network === conf.sites[id].network) return "/" + m[1];
  return "/" + id; // juuri, /tampere, /index.html ja muut vanhat polut
}

// Vanhan avaimen polut samassa osoitteessa: /pinninkatu -> /tulli, /data/pinninkatu.json -> /data/tulli.json
function legacyIdPath(pathname) {
  const m = pathname.match(/^\/(?:data\/([a-z0-9-]+)\.json|([a-z0-9-]+)\/?)$/);
  if (!m) return null;
  const old = m[1] || m[2];
  if (conf.sites[old]) return null;
  const id = Object.keys(conf.sites).find((k) => published(k) && (conf.sites[k].legacyIds || []).includes(old));
  if (!id) return null;
  return m[1] ? `/data/${id}.json` : `/${id}`;
}

function legacyRedirect(request, url) {
  for (const [id, site] of Object.entries(conf.sites)) {
    if (published(id) && (site.legacyHosts || []).includes(url.hostname)) {
      const home = (networks[site.network] || {}).hosts || [];
      if (!home.length) continue;
      const target = `https://${home[0]}${legacyPath(id, url.pathname)}${url.search}`;
      // Selaimen tallennetut valinnat (suosikit, alue, retro) ovat osoitekohtaisia, joten sivun
      // avaus vanhassa osoitteessa käy kerran siirtosivun kautta. Muut pyynnöt: suora 301.
      if ((site.legacyIds || []).length && isPagePath(url.pathname) && request.method === "GET" && wantsHtml(request)) {
        return storageHandoff(id, site.legacyIds, target);
      }
      return Response.redirect(target, 301);
    }
  }
  const moved = legacyIdPath(url.pathname);
  if (moved && siteAllowedHere(moved.replace(/^\/(data\/)?|\.json$/g, ""), url)) return Response.redirect(`${url.origin}${moved}${url.search}`, 301);
  return null;
}

const isPagePath = (p) => p === "/" || p === "/index.html" || /^\/[a-z0-9-]+\/?$/.test(p);

// Siirtosivu: lukee vanhan osoitteen tallennetut valinnat ja vie ne uuteen osoitteeseen
// (#siirto=…, index.html tallentaa ne, jos uudessa osoitteessa ei vielä ole omia). Kerran.
function storageHandoff(id, oldIds, target) {
  const cfg = JSON.stringify({ id, oldIds, target }).replace(/</g, "\\u003c");
  const t = esc(target);
  return new Response(
    `<!DOCTYPE html><html lang="fi"><head><meta charset="UTF-8"><meta name="robots" content="noindex">
<link rel="canonical" href="${t}"><title>Siirretty</title><noscript><meta http-equiv="refresh" content="0;url=${t}"></noscript>
<script>(function(){var c=${cfg},to=c.target;try{if(!localStorage.getItem("ruokis_siirretty")){var d={site:c.id},any=false;
c.oldIds.forEach(function(o){var f=localStorage.getItem("ruokis_favs_"+o),g=localStorage.getItem("ruokis_group_"+o);
if(f&&!d.favs){try{d.favs=JSON.parse(f);any=true}catch(e){}}if(g&&!d.group){d.group=g;any=true}});
var r=localStorage.getItem("ruokis_retro");if(r==="1"||r==="0"){d.retro=r;any=true}
if(any)to+="#siirto="+btoa(unescape(encodeURIComponent(JSON.stringify(d)))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
localStorage.setItem("ruokis_siirretty","1")}}catch(e){}location.replace(to)})();</script>
</head><body><p>Sivu on siirtynyt: <a href="${t}">${t}</a></p></body></html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } }
  );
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

// Toimipisteet, joihin tästä osoitteesta saa linkittää (vain oman verkoston). Tuntematon osoite: kaikki.
function sitesHere(url) {
  const allowed = networksFor(url.hostname);
  return Object.entries(conf.sites)
    .filter(([id, s]) => published(id) && (!allowed || allowed.includes(s.network)))
    .map(([id, s]) => ({
      id,
      name: `${s.brandMain} lounas`,
      kicker: s.kicker || "",
      icon: s.icons.svg,
      href: (s.hosts || []).includes(url.hostname) ? "/" : `/${id}`,
    }));
}

// Retrotila ennen piirtoa; osoite kertoo aina tilan (retro=1 tai ei parametria)
const RETRO_BOOT = `<script>try{var u=new URL(location.href),q=u.searchParams.get("retro");if(q==="1"||q==="0")localStorage.setItem("ruokis_retro",q);var on=localStorage.getItem("ruokis_retro")==="1";if(on)document.documentElement.dataset.retro="1";if(on)u.searchParams.set("retro","1");else u.searchParams.delete("retro");if(u.href!==location.href)history.replaceState(null,"",u.pathname+u.search+u.hash)}catch(e){}</script>`;

const FONT_CREDIT = `<small class="credit">Kirjasin: IBM VGA 8×16, <a href="https://int10h.org/oldschool-pc-fonts/">The Ultimate Oldschool PC Font Pack</a> (VileR), <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.fi">CC BY-SA 4.0</a>.</small>`;

// Yhteinen pohja valintasivulle ja 404-sivulle: tavallinen ja retroulkoasu, DOS-kehote ja -konsoli
function pageShell({ title, description = "", body, status = 200, sites, wide = false, noindex = false }) {
  const dosSites = JSON.stringify(sites.map(({ id, name, href }) => ({ id, name, href }))).replace(/</g, "\\u003c");
  return new Response(
    `<!DOCTYPE html><html lang="fi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
<meta name="color-scheme" content="light dark">${noindex ? '\n<meta name="robots" content="noindex, nofollow">' : ""}
${RETRO_BOOT}
<script type="application/json" id="dosSites">${dosSites}</script>
<script src="/assets/season.js" defer></script>
<script src="/assets/dos-prompt.js" defer></script><style>
:root{--bg:#f2f6fc;--card:#fff;--text:#0f172a;--muted:#64748b;--line:#e2e8f0}
@media (prefers-color-scheme:dark){:root{--bg:#0b1220;--card:#131c2e;--text:#e2e8f0;--muted:#8a99b0;--line:#2a3852}}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:560px;margin:0 auto;padding:2.5rem 1rem}h1{font-size:1.7rem;margin:0 0 .3rem}p{color:var(--muted);margin:0 0 1.6rem}
.card{display:flex;align-items:center;gap:1rem;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:1rem 1.1rem;margin-bottom:.8rem;color:inherit;text-decoration:none}
.card:hover{border-color:#93c5fd}.card img{border-radius:12px}.card b{display:block;font-size:1.1rem}.card small{color:var(--muted)}
pre{font:14px/1.35 ui-monospace,Consolas,"Courier New",monospace;margin:0 0 1rem;white-space:pre;overflow-x:auto}
.err{color:var(--muted)}.dir{list-style:none;padding:0;margin:0 0 1rem;font:15px/1.5 ui-monospace,Consolas,"Courier New",monospace}
.dir a{display:flex;gap:.6rem;padding:.35rem .5rem;color:inherit;text-decoration:none;border-radius:8px}
.dir span{flex:none}.dir .k{color:var(--muted);width:3ch}.dir .i{width:8ch}.dir .d{color:var(--muted);width:5ch}.dir .n{flex:1;min-width:0}
.dir a:hover,.dir a:focus-visible{background:var(--card);outline:1px solid var(--line)}
footer{color:var(--muted);margin-top:2rem}footer a{color:inherit}.credit{display:none}:root[data-retro="1"] .credit{display:block}
:root[data-retro="1"]{--bg:#0000aa;--card:#000;--text:#ffff55;--muted:#aaaaaa;--line:#fff}
:root[data-retro="1"] body,:root[data-retro="1"] pre,:root[data-retro="1"] .dir{font-family:"IBM VGA",ui-monospace,monospace}
:root[data-retro="1"] h1{font-weight:normal;color:#fff}:root[data-retro="1"] .card{border-radius:0;border:2px solid #fff;box-shadow:6px 6px 0 #000}
:root[data-retro="1"] .card b{font-weight:normal}:root[data-retro="1"] .card small{color:#55ffff}:root[data-retro="1"] .card img{border-radius:0;image-rendering:pixelated}
:root[data-retro="1"] pre{color:#fff}:root[data-retro="1"] .dir a{border-radius:0}:root[data-retro="1"] .dir a:hover,:root[data-retro="1"] .dir a:focus-visible{background:#aaaaaa;color:#000;outline:0}
</style></head><body><main${wide ? ' class="wide"' : ""}>${body}<footer>${FONT_CREDIT}<div data-dos-prompt></div></footer></main></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...(noindex ? { "x-robots-tag": "noindex, nofollow" } : {}) } }
  );
}

// Verkoston juurisivu: lista toimipisteistä
function networkHome(networkId, url) {
  const n = networks[networkId];
  const sites = sitesHere(url).filter((s) => conf.sites[s.id].network === networkId);
  const cards = sites
    .map(
      (s) => `<a class="card" href="${esc(s.href)}"><img src="/${esc(s.icon)}" alt="" width="48" height="48">
      <span><b>${esc(s.name)}</b><small>${esc(s.kicker)}</small></span></a>`
    )
    .join("");
  const title = n.title || "Lounaslistat";
  return pageShell({
    title,
    description: n.description || "",
    sites,
    body: `<div data-season-home><h1>${esc(title)}</h1><p>${esc(n.description || "")}</p>${cards}</div>`,
  });
}

// Tyhjä tarjoilukupu: mahtuu mobiiliin (alle 30 merkkiä leveä)
const CLOCHE = String.raw`         _
      .-' '-.
     /       \
    |    ?    |
 ___|_________|___
 \_______________/`;

// 404: oikea status, saman verkoston toimipisteet DIR-listauksena (numerot 1–9 näppäiminä)
function notFoundPage(url) {
  const sites = sitesHere(url);
  const rows = sites
    .map(
      (s, i) =>
        `<li><a href="${esc(s.href)}"${i < 9 ? ` data-key="${i + 1}"` : ""}><span class="k">${i < 9 ? `[${i + 1}]` : ""}</span><span class="i">${esc(s.id.toUpperCase().slice(0, 8))}</span><span class="d">&lt;DIR&gt;</span><span class="n">${esc(s.name)}</span></a></li>`
    )
    .join("");
  return pageShell({
    title: "Sivua ei löydy",
    status: 404,
    sites,
    body: `<pre class="cloche" aria-hidden="true">${esc(CLOCHE)}</pre>
<p class="err">C:\\RUOKIS&gt;${esc(url.pathname.slice(1, 40).toUpperCase())}<br>Bad command or file name</p>
<h1>Tätä sivua ei löydy</h1>
<p>Lounas on ehkä jo syöty. Valitse toimipiste:</p>
<p class="err">Hakemisto C:\\RUOKIS</p>
<ul class="dir">${rows}</ul>
<p class="err">${sites.length} ${sites.length === 1 ? "hakemisto" : "hakemistoa"}</p>
<script>document.addEventListener("keydown",function(e){if(e.target.closest&&e.target.closest("input,textarea"))return;var a=document.querySelector('.dir a[data-key="'+e.key+'"]');if(a&&!e.ctrlKey&&!e.metaKey&&!e.altKey)location.href=a.getAttribute("href")});</script>`,
  });
}

// Ylläpito (/yllapito/): vain ylläpitäjälle (Cloudflare Access), ks. admin.js. Muuten 404.
async function adminPage(request, env, url) {
  const mode = await adminMode(request, env, url, arch);
  if (!mode) return notFoundPage(url);
  const path = url.pathname.replace(/\/+$/, "");
  const prodHosts = Object.values(networks).flatMap((n) => n.hosts || []);
  const common = { sites: sitesHere(url), noindex: true };
  if (path === "/yllapito") return pageShell({ ...common, title: "Ylläpito", body: adminIndexBody(mode) });
  if (path === "/yllapito/arkkitehtuuri") {
    return pageShell({ ...common, wide: true, title: "Arkkitehtuuri – ylläpito", body: archPageBody(archView(arch, mode), deployMeta(env, url, prodHosts)) });
  }
  if (path === "/yllapito/arkkitehtuuri.json") {
    return new Response(JSON.stringify({ ...archView(arch, mode), deploy: deployMeta(env, url, prodHosts) }, null, 2), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
    });
  }
  return notFoundPage(url);
}

// Puuttuva data: koneluettava virhe
const dataNotFound = () =>
  new Response(JSON.stringify({ error: "not_found", message: "Tätä dataa ei löydy." }), {
    status: 404,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

const wantsHtml = (request) => (request.headers.get("accept") || "").includes("text/html");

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
    const redirect = legacyRedirect(request, url);
    if (redirect) return redirect;

    // Asetukset ja data vain tämän osoitteen verkostoista, jotta verkostot eivät näy toisissaan
    if (url.pathname === "/sites.json") return filteredSites(request, env, url);
    if (/^\/yllapito(\/|$)/.test(url.pathname)) return adminPage(request, env, url);
    const dataId = url.pathname.match(/^\/data\/([a-z0-9-]+)\.json$/);
    if (dataId && !siteAllowedHere(dataId[1], url)) return dataNotFound();

    const isPage = isPagePath(url.pathname);
    if (!isPage) {
      const res = await env.ASSETS.fetch(request);
      if (res.status !== 404) return res;
      if (url.pathname.startsWith("/data/")) return dataNotFound();
      return wantsHtml(request) ? notFoundPage(url) : res;
    }

    const siteId = siteFor(url);
    if (!siteId) {
      const allowed = networksFor(url.hostname) || [];
      const home = allowed.find((n) => (networks[n].hosts || []).includes(url.hostname));
      if ((url.pathname === "/" || url.pathname === "/index.html") && home) return networkHome(home, url);
      const res = await env.ASSETS.fetch(request); // tavallinen tiedosto (esim. /robots.txt) tai 404
      return res.status === 404 ? notFoundPage(url) : res;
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
