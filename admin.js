// Ylläpitosivut (/yllapito/): pääsy, arkkitehtuurinäkymän tiedot ja sivun sisältö.
//
// Pääsy (adminMode):
//   - "admin": Cloudflare Access on päästänyt pyynnön läpi ja sen JWT (Cf-Access-Jwt-Assertion)
//     on tarkistettu: allekirjoitus tiimin julkisilla avaimilla, aud = ACCESS_AUD, voimassa.
//     Tarvitsee Workerin muuttujat ACCESS_TEAM_DOMAIN (esim. tiimi.cloudflareaccess.com) ja ACCESS_AUD.
//   - "admin" myös paikallisessa kehityksessä (localhost/127.0.0.1), jos ADMIN_DEV_OPEN=1.
//   - "public": vain jos architecture.json:ssa public: true. Julkisesta näkymästä poistetaan
//     ympäristömuuttujien nimet, osoitteet (domainit), inventaario ja muut sisäiset tiedot.
//   - null: sivua ei ole (404). Oletus, jos Accessia ei ole määritetty.
// Tiedostoon ja sivulle ei koskaan tule salaisuuksien arvoja.

const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const json = (bytes) => JSON.parse(new TextDecoder().decode(bytes));

let keyCache = { domain: null, at: 0, keys: [] };
async function accessKeys(teamDomain, fetchImpl, now) {
  if (keyCache.domain === teamDomain && now - keyCache.at < 3600_000) return keyCache.keys;
  const res = await fetchImpl(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access-avaimet: ${res.status}`);
  const body = await res.json();
  keyCache = { domain: teamDomain, at: now, keys: body.keys || [] };
  return keyCache.keys;
}

// Palauttaa JWT:n sisällön, jos se on kelvollinen, muuten null
export async function verifyAccessJwt(token, { teamDomain, aud }, fetchImpl = fetch, now = Date.now()) {
  try {
    const [h, p, s] = String(token || "").split(".");
    if (!h || !p || !s) return null;
    const header = json(b64url(h));
    const payload = json(b64url(p));
    if (header.alg !== "RS256") return null;
    const jwk = (await accessKeys(teamDomain, fetchImpl, now)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;
    const auds = [].concat(payload.aud || []);
    if (!auds.includes(aud)) return null;
    if (payload.iss !== `https://${teamDomain}`) return null;
    const sec = Math.floor(now / 1000);
    if (typeof payload.exp !== "number" || payload.exp < sec) return null;
    if (typeof payload.nbf === "number" && payload.nbf > sec + 60) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

export function resetKeyCache() {
  keyCache = { domain: null, at: 0, keys: [] };
}

const DEV_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export async function adminMode(request, env, url, arch, fetchImpl = fetch) {
  if (DEV_HOSTS.has(url.hostname) && env.ADMIN_DEV_OPEN === "1") return "admin";
  if (env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD) {
    const token = request.headers.get("cf-access-jwt-assertion");
    if (token && (await verifyAccessJwt(token, { teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD }, fetchImpl))) return "admin";
  }
  return arch.public === true ? "public" : null;
}

// Näkymän tiedot. Julkisessa tilassa vain osat, roolit, kuvaukset ja yhteydet.
export function archView(arch, mode) {
  const groups = (arch.groups || []).map(({ id, name, description }) => ({ id, name, description }));
  const pub = mode !== "admin";
  const connections = (arch.connections || []).map(({ from, to, label, labelPublic }) => ({ from, to, label: pub && labelPublic ? labelPublic : label }));
  const components = (arch.components || []).map((c) => {
    const description = pub && c.descriptionPublic ? c.descriptionPublic : c.description;
    const base = { id: c.id, name: c.name, role: c.role, group: c.group, icon: c.icon, description, confidence: c.confidence };
    if (mode !== "admin") return base;
    return { ...base, evidence: c.evidence || [], env: c.env || [], hosts: c.hosts || [], domains: c.domains || [] };
  });
  const view = { service: arch.service, updated: arch.updated, mode, groups, components, connections };
  if (mode === "admin") view.inventoryCount = (arch.inventory || {}).count || 0;
  return view;
}

// Ympäristö, versio ja julkaisuaika. prod = verkoston oma osoite, muuten dev.
export function deployMeta(env, url, prodHosts) {
  const v = env.CF_VERSION_METADATA || {};
  const sha = /^[0-9a-f]{7,40}$/i.test(env.COMMIT_SHA || "") ? env.COMMIT_SHA.slice(0, 7) : null;
  return {
    environment: prodHosts.includes(url.hostname) ? "prod" : "dev",
    version: v.id ? String(v.id).slice(0, 8) : null,
    tag: v.tag || null,
    commit: sha,
    deployedAt: v.timestamp || null,
  };
}

const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Ylläpidon etusivu
export function adminIndexBody(mode) {
  return `<h1>Ylläpito</h1><p>${mode === "admin" ? "Kirjautunut ylläpitäjänä." : "Julkinen näkymä."}</p>
<a class="card" href="/yllapito/arkkitehtuuri"><span><b>Arkkitehtuuri</b><small>Palvelun osat ja yhteydet, koottu koodista ja infrasta</small></span></a>`;
}

// Arkkitehtuurisivu: laatikot ryhmittäin, nuolet SVG:nä, tiedot klikkaamalla. Ei kirjastoja.
export function archPageBody(view, meta) {
  const data = JSON.stringify({ view, meta }).replace(/</g, "\\u003c");
  const fmt = (iso) => {
    if (!iso) return "ei tiedossa";
    try {
      return new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
    } catch (e) {
      return iso;
    }
  };
  const metaRow = [
    `<span class="pill ${meta.environment}">${escHtml(meta.environment)}</span>`,
    `<span>Versio <code>${escHtml(meta.version || "ei tiedossa")}</code>${meta.tag ? ` (${escHtml(meta.tag)})` : ""}</span>`,
    `<span>Commit <code>${escHtml(meta.commit || "ei tiedossa")}</code></span>`,
    `<span>Julkaistu ${escHtml(fmt(meta.deployedAt))}</span>`,
    `<span>Kuvaus päivitetty ${escHtml(view.updated || "ei tiedossa")}</span>`,
  ].join("");
  return `<style>
main.wide{max-width:1120px}
.arch-meta{display:flex;flex-wrap:wrap;gap:.4rem 1rem;align-items:center;color:var(--muted);font-size:.85rem;margin:0 0 1.2rem}
.arch-meta code{color:var(--text)}.pill{border-radius:999px;padding:.1rem .6rem;font-weight:700;border:1px solid var(--line)}
.pill.prod{background:#dcfce7;color:#14532d;border-color:#86efac}.pill.dev{background:#fef3c7;color:#713f12;border-color:#fcd34d}
.arch{position:relative}.arch svg.links{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.band{position:relative;margin:0 0 1.6rem}.band h2{font-size:.78rem;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:0 0 .5rem}
.boxes{display:flex;flex-wrap:wrap;gap:.7rem}
.box{position:relative;z-index:1;display:flex;gap:.6rem;align-items:flex-start;text-align:left;background:var(--card);color:var(--text);border:1px solid var(--line);border-radius:14px;padding:.6rem .75rem;width:13.5rem;cursor:pointer;font:inherit}
.box:hover,.box:focus-visible{border-color:#60a5fa;outline:none;box-shadow:0 0 0 3px rgba(96,165,250,.25)}
.box[aria-pressed="true"]{border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.3)}
.box svg{flex:none;width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;margin-top:.1rem}
.box b{display:block;font-size:.92rem;line-height:1.25}.box small{color:var(--muted);font-size:.78rem}
.box .guess{display:inline-block;margin-top:.2rem;font-size:.7rem;color:#92400e;background:#fef3c7;border-radius:6px;padding:0 .35rem}
.links path{fill:none;stroke:var(--muted);stroke-width:1.3;opacity:.35}.links path.on{stroke:#2563eb;stroke-width:2.2;opacity:1}
.links marker path{fill:var(--muted);stroke:none;opacity:1}.links marker#arrOn path{fill:#2563eb}
.dim .box:not(.rel)>*{opacity:.4}
.details{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:1rem 1.1rem;margin:0 0 1.5rem}
.details h3{margin:0 0 .2rem}.details p{margin:.3rem 0 .6rem}.details dl{display:grid;grid-template-columns:max-content 1fr;gap:.25rem .8rem;margin:0;font-size:.88rem}
.details dt{color:var(--muted)}.details dd{margin:0;overflow-wrap:anywhere}.details ul{margin:0;padding-left:1.1rem}
table.conn{width:100%;border-collapse:collapse;font-size:.86rem}table.conn th,table.conn td{text-align:left;border-bottom:1px solid var(--line);padding:.35rem .4rem;vertical-align:top}
@media (prefers-color-scheme:dark){.pill.prod{background:#14532d;color:#dcfce7}.pill.dev{background:#713f12;color:#fef3c7}.box .guess{background:#713f12;color:#fef3c7}}
:root[data-retro="1"] .box{border-radius:0;border:2px solid #fff;font-family:inherit}:root[data-retro="1"] .box[aria-pressed="true"]{background:#aaaaaa;color:#000}
:root[data-retro="1"] .details{border-radius:0;border:2px solid #fff}:root[data-retro="1"] .pill{border-radius:0}
@media (max-width:600px){.box{width:100%}}
</style>
<h1>Arkkitehtuuri</h1>
<p>${escHtml(view.service)}: palvelun osat ja yhteydet. Koottu koodista ja infrasta (architecture.json), tarkistetaan jokaisessa CI-ajossa.${view.mode === "public" ? " Julkinen näkymä: sisäiset tiedot on jätetty pois." : ""}</p>
<div class="arch-meta">${metaRow}</div>
<div class="arch" id="arch"></div>
<section class="details" id="details" aria-live="polite"><p>Valitse osa nähdäksesi sen tiedot ja yhteydet.</p></section>
<h2>Kaikki yhteydet</h2>
<table class="conn" id="connTable"><thead><tr><th>Mistä</th><th>Mihin</th><th>Mitä kulkee</th></tr></thead><tbody></tbody></table>
<script type="application/json" id="archData">${data}</script>
<script>${ARCH_SCRIPT}</script>`;
}

// Selaimessa ajettava piirto (merkkijonona, jotta sivu ei tarvitse erillistä tiedostoa)
const ARCH_SCRIPT = String.raw`(function(){
var D=JSON.parse(document.getElementById("archData").textContent),V=D.view;
var ICONS={browser:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>',globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',server:'<rect x="4" y="3" width="16" height="7" rx="1.5"/><rect x="4" y="14" width="16" height="7" rx="1.5"/><path d="M8 6.5h.01M8 17.5h.01"/>',files:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',file:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M9 13h6M9 17h6"/>',database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',git:'<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 8v8M18 11c0 4-6 3-12 5"/>',key:'<circle cx="8" cy="14" r="4"/><path d="M11 11l9-9M17 5l2 2M15 7l2 2"/>',disk:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v5h8V4M8 20v-6h8v6"/>',plug:'<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',map:'<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',rocket:'<path d="M5 15c-1 2-1 4-1 4s2 0 4-1M9 15l-3-3c1-5 5-9 12-9 0 7-4 11-9 12z"/><circle cx="14.5" cy="9.5" r="1.5"/>',check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',refresh:'<path d="M20 11a8 8 0 0 0-14.9-3M4 13a8 8 0 0 0 14.9 3"/><path d="M4 4v4h4M20 20v-4h-4"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',box:'<rect x="4" y="4" width="16" height="16" rx="2"/>'};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
var byId={};V.components.forEach(function(c){byId[c.id]=c});
var root=document.getElementById("arch"),sel=null;
var html='<svg class="links" aria-hidden="true"><defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z"/></marker><marker id="arrOn" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs></svg>';
V.groups.forEach(function(g){
  var items=V.components.filter(function(c){return c.group===g.id});
  html+='<section class="band" aria-label="'+esc(g.name)+'"><h2>'+esc(g.name)+'</h2><div class="boxes">'+items.map(function(c){
    return '<button type="button" class="box" data-id="'+esc(c.id)+'" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true">'+(ICONS[c.icon]||ICONS.box)+'</svg><span><b>'+esc(c.name)+'</b><small>'+esc(c.role)+'</small>'+(c.confidence==="inferred"?'<br><span class="guess">päätelty</span>':'')+'</span></button>';
  }).join("")+'</div></section>';
});
root.innerHTML=html;
var svg=root.querySelector("svg.links"),NS="http://www.w3.org/2000/svg";
function draw(){
  svg.querySelectorAll("path.l").forEach(function(p){p.remove()});
  var R=root.getBoundingClientRect();
  V.connections.forEach(function(l){
    var a=root.querySelector('[data-id="'+l.from+'"]'),b=root.querySelector('[data-id="'+l.to+'"]');if(!a||!b)return;
    var A=a.getBoundingClientRect(),B=b.getBoundingClientRect();
    var ax=A.left+A.width/2-R.left,ay=A.top+A.height/2-R.top,bx=B.left+B.width/2-R.left,by=B.top+B.height/2-R.top;
    var x1,y1,x2,y2,c;
    if(Math.abs(ay-by)<A.height/2){x1=ax<bx?A.right-R.left:A.left-R.left;x2=ax<bx?B.left-R.left:B.right-R.left;y1=ay;y2=by;c="M"+x1+" "+y1+" C"+(x1+x2)/2+" "+y1+" "+(x1+x2)/2+" "+y2+" "+x2+" "+y2}
    else{y1=ay<by?A.bottom-R.top:A.top-R.top;y2=ay<by?B.top-R.top:B.bottom-R.top;x1=ax;x2=bx;var m=(y1+y2)/2;c="M"+x1+" "+y1+" C"+x1+" "+m+" "+x2+" "+m+" "+x2+" "+y2}
    var p=document.createElementNS(NS,"path");p.setAttribute("d",c);p.setAttribute("class","l"+(sel&&(l.from===sel||l.to===sel)?" on":""));
    p.setAttribute("marker-end","url(#"+(sel&&(l.from===sel||l.to===sel)?"arrOn":"arr")+")");svg.appendChild(p);
  });
}
function list(arr){return arr&&arr.length?'<ul>'+arr.map(function(x){return '<li>'+esc(x)+'</li>'}).join("")+'</ul>':''}
function show(id){
  sel=sel===id?null:id;
  root.classList.toggle("dim",!!sel);
  var rel={};if(sel){rel[sel]=1;V.connections.forEach(function(l){if(l.from===sel)rel[l.to]=1;if(l.to===sel)rel[l.from]=1})}
  root.querySelectorAll(".box").forEach(function(b){var on=b.dataset.id===sel;b.setAttribute("aria-pressed",String(on));b.classList.toggle("rel",!!rel[b.dataset.id])});
  draw();
  var d=document.getElementById("details");
  if(!sel){d.innerHTML='<p>Valitse osa nähdäksesi sen tiedot ja yhteydet.</p>';return}
  var c=byId[sel],g=V.groups.filter(function(x){return x.id===c.group})[0]||{};
  var out=V.connections.filter(function(l){return l.from===sel}).map(function(l){return "→ "+byId[l.to].name+": "+l.label});
  var inc=V.connections.filter(function(l){return l.to===sel}).map(function(l){return "← "+byId[l.from].name+": "+l.label});
  var rows=[["Rooli",esc(c.role)],["Ryhmä",esc(g.name)],["Lähde",c.confidence==="inferred"?"päätelty repon ulkopuolelta":"luettu koodista ja infrasta"]];
  if(c.evidence&&c.evidence.length)rows.push(["Tiedostot",list(c.evidence)]);
  if(c.env&&c.env.length)rows.push(["Muuttujat (nimet)",list(c.env)]);
  if(c.domains&&c.domains.length)rows.push(["Osoitteet",list(c.domains)]);
  if(c.hosts&&c.hosts.length)rows.push(["Ulkoiset osoitteet",list(c.hosts)]);
  if(out.length||inc.length)rows.push(["Yhteydet",list(inc.concat(out))]);
  d.innerHTML='<h3>'+esc(c.name)+'</h3><p>'+esc(c.description)+'</p><dl>'+rows.map(function(r){return '<dt>'+r[0]+'</dt><dd>'+r[1]+'</dd>'}).join("")+'</dl>';
}
root.addEventListener("click",function(e){var b=e.target.closest(".box");if(b)show(b.dataset.id)});
document.querySelector("#connTable tbody").innerHTML=V.connections.map(function(l){return '<tr><td>'+esc(byId[l.from].name)+'</td><td>'+esc(byId[l.to].name)+'</td><td>'+esc(l.label)+'</td></tr>'}).join("");
draw();window.addEventListener("resize",draw);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(draw);
})();`;
