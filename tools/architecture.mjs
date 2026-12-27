#!/usr/bin/env node
// Arkkitehtuurikuvauksen (architecture.json) tarkistus ja päivitys koodista ja infrasta.
//
//   node tools/architecture.mjs --check   CI: virhe, jos koodissa on osa, jota kuvauksessa ei ole
//   node tools/architecture.mjs --write   lisää puuttuvat osat luonnoksina ja päivittää inventaarion
//   node tools/architecture.mjs --list    tulostaa koodista löydetyt tunnisteet
//
// Jokainen koodista löydetty asia saa tunnisteen (esim. "env:GITHUB_TOKEN", "host:api.github.com",
// "workflow:tests.yml", "wrangler:crons"). Kuvauksen osat luettelevat omat tunnisteensa
// detects-kentässä. Tarkistus vertaa näitä:
//   - koodissa, ei kuvauksessa  -> virhe (uusi palvelu, salaisuus, ajastus tai ulkoinen osoite)
//   - kuvauksessa, ei koodissa  -> varoitus (poistunut osa, päivitä kuvaus)
//   - riippuvuudet (dep:)       -> vain varoitus
// Tiedostoon kirjoitetaan vain nimiä ja julkisia osoitteita, ei koskaan arvoja.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARCH = path.join(ROOT, "architecture.json");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const exists = (p) => fs.existsSync(path.join(ROOT, p));

// JSONC: kommentit pois merkkijonojen ulkopuolelta ("/*" voi olla merkkijonossa)
export function stripJsonc(text) {
  let out = "";
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (inStr) {
      out += c;
      if (c === "\\") out += text[++i] ?? "";
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === "/" && n === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && n === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

// Tiedostot, joista ulkoiset osoitteet ja ympäristömuuttujat etsitään
function listFiles(dir, exts, skip = /node_modules|\.git\/|\.wrangler|__pycache__/) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      const rel = path.posix.join(d, e.name);
      if (skip.test(rel + (e.isDirectory() ? "/" : ""))) continue;
      if (e.isDirectory()) walk(rel);
      else if (exts.some((x) => rel.endsWith(x))) out.push(rel);
    }
  };
  if (exists(dir)) walk(dir);
  return out;
}

const HOST_RE = /https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi;
const hostsIn = (text) => [...text.matchAll(HOST_RE)].map((m) => m[1].toLowerCase());

// ---------------------------------------------------------------- tunnistus
export function detect() {
  const found = new Map(); // tunniste -> [lähteet]
  const add = (key, where) => {
    if (!found.has(key)) found.set(key, new Set());
    found.get(key).add(where);
  };

  // Cloudflare Worker (wrangler.jsonc / wrangler.toml)
  const wranglerFile = ["wrangler.jsonc", "wrangler.json", "wrangler.toml"].find(exists);
  const bindingNames = new Set();
  if (wranglerFile) {
    if (wranglerFile.endsWith(".toml")) add("file:wrangler.toml", wranglerFile);
    else {
      const w = stripJsonc(read(wranglerFile));
      add("wrangler:worker", wranglerFile);
      if (w.assets) {
        add("wrangler:assets", wranglerFile);
        if (w.assets.binding) bindingNames.add(w.assets.binding);
      }
      if (w.triggers && (w.triggers.crons || []).length) add("wrangler:crons", wranglerFile);
      if (w.observability && w.observability.enabled) add("wrangler:observability", wranglerFile);
      for (const r of [].concat(w.routes || [], w.route ? [w.route] : [])) add(`domain:${typeof r === "string" ? r : r.pattern}`, wranglerFile);
      // Muut sidokset: tietokannat, tallennus, jonot, AI ym.
      const BINDINGS = ["kv_namespaces", "d1_databases", "r2_buckets", "durable_objects", "queues", "services", "vectorize", "hyperdrive", "analytics_engine_datasets", "ai", "browser", "version_metadata", "send_email", "workflows", "secrets_store_secrets"];
      for (const t of BINDINGS) {
        const v = w[t];
        if (!v) continue;
        const list = Array.isArray(v) ? v : v.bindings ? v.bindings : v.producers ? v.producers : [v];
        for (const b of list) {
          const name = b.binding || b.name || t;
          bindingNames.add(name);
          add(`binding:${t}:${name}`, wranglerFile);
        }
      }
      for (const k of Object.keys(w.vars || {})) add(`env:${k}`, wranglerFile);
    }
  }

  // Muu infrakoodi: jos tällaisia ilmestyy, ne on kuvattava
  for (const f of ["Dockerfile", "docker-compose.yml", "docker-compose.yaml", "compose.yml", "firebase.json", "netlify.toml", "vercel.json", "fly.toml", "render.yaml", "package.json", "requirements.txt", "pyproject.toml"]) {
    if (exists(f)) add(`file:${f}`, f);
  }
  for (const f of listFiles(".", [".tf", ".tofu"])) add(`file:${f}`, f);

  // Worker-koodin ympäristömuuttujat ja salaisuudet (nimet, ei arvoja)
  for (const f of ["worker.js", "scheduler.js", "admin.js"].filter(exists)) {
    for (const m of read(f).matchAll(/\benv\.([A-Z][A-Z0-9_]*)/g)) {
      if (!bindingNames.has(m[1])) add(`env:${m[1]}`, f);
    }
  }

  // CI/CD-työnkulut, niiden ajastukset, salaisuudet ja asennettavat riippuvuudet
  for (const f of listFiles(".github/workflows", [".yml", ".yaml"])) {
    const text = read(f);
    add(`workflow:${path.posix.basename(f)}`, f);
    for (const m of text.matchAll(/\bsecrets\.([A-Z][A-Z0-9_]*)/g)) add(`secret:${m[1]}`, f);
    for (const m of text.matchAll(/\bvars\.([A-Z][A-Z0-9_]*)/g)) add(`env:${m[1]}`, f);
    for (const m of text.matchAll(/pip install ([^\n]+)/g)) for (const d of m[1].split(/\s+/).filter((x) => x && !x.startsWith("-"))) add(`dep:pip:${d.replace(/[<>=].*$/, "")}`, f);
    for (const m of text.matchAll(/npm install ([^\n&]+)/g)) for (const d of m[1].split(/\s+/).filter((x) => x && !x.startsWith("-"))) add(`dep:npm:${d.replace(/@[^@/]*$/, "")}`, f);
    for (const m of text.matchAll(/npx -y ([a-z@/.-]+?)(@[\w.]+)?\s/g)) add(`dep:npm:${m[1]}`, f);
  }

  // Ulkoiset osoitteet: selain, Worker ja hakuskripti
  for (const f of ["index.html", "worker.js", "scheduler.js", "admin.js", ...listFiles("assets", [".js"]), ...listFiles("scraper", [".py"])].filter(exists)) {
    for (const h of hostsIn(read(f))) add(`host:${h}`, f);
  }
  // Ravintoloiden listalähteet: lähdetyyppi ja haettava osoite
  if (exists("restaurants.json")) {
    const r = JSON.parse(read("restaurants.json"));
    // restaurants: { toimipiste: [ravintolat] } tai lista
    const all = Array.isArray(r.restaurants) ? r.restaurants : Object.values(r.restaurants || {}).flat();
    for (const rest of all) {
      const s = rest.source || {};
      if (s.type) add(`source:${s.type}`, "restaurants.json");
      for (const h of hostsIn(s.url || "")) add(`host:${h}`, "restaurants.json");
    }
  }
  // Omat osoitteet (sites.json): verkostojen ja vanhojen osoitteiden domainit
  if (exists("sites.json")) {
    const s = JSON.parse(read("sites.json"));
    for (const n of Object.values(s.networks || {})) for (const h of [...(n.hosts || []), ...(n.fallbackHosts || [])]) add(`domain:${h}`, "sites.json");
    for (const site of Object.values(s.sites || {})) for (const h of [...(site.hosts || []), ...(site.legacyHosts || [])]) add(`domain:${h}`, "sites.json");
  }
  // Tiedot repossa: lounasdata ja asetukset
  if (listFiles("data", [".json"]).length) add("data:lounasdata", "data/*.json");
  for (const f of ["sites.json", "restaurants.json"]) if (exists(f)) add(`config:${f}`, f);
  // Selaimen paikallinen tallennus
  for (const f of ["index.html", ...listFiles("assets", [".js"])].filter(exists)) {
    if (/localStorage\.(get|set)Item/.test(read(f))) add("storage:localStorage", f);
  }
  return found;
}

// ---------------------------------------------------------------- vertailu
export function compare(arch, found) {
  const ignore = new Set((arch.ignoreHosts || []).map((h) => `host:${h}`));
  const declared = new Map();
  for (const c of arch.components || []) for (const k of c.detects || []) declared.set(k, c.id);
  const errors = [];
  const warnings = [];
  for (const [key, where] of found) {
    if (declared.has(key) || ignore.has(key)) continue;
    const msg = `${key} (${[...where].join(", ")}) puuttuu kuvauksesta`;
    if (key.startsWith("dep:")) warnings.push(msg);
    else errors.push(msg);
  }
  for (const [key, id] of declared) {
    if (!found.has(key)) warnings.push(`${key} on kuvattu osassa "${id}", mutta sitä ei enää löydy koodista`);
  }
  const ids = new Set((arch.components || []).map((c) => c.id));
  const groups = new Set((arch.groups || []).map((g) => g.id));
  for (const c of arch.components || []) {
    if (!groups.has(c.group)) errors.push(`osan "${c.id}" ryhmää "${c.group}" ei ole`);
  }
  for (const l of arch.connections || []) {
    if (!ids.has(l.from) || !ids.has(l.to)) errors.push(`yhteys ${l.from} -> ${l.to}: tuntematon osa`);
  }
  return { errors, warnings };
}

// Inventaario kuvaukseen: mitä koodista löytyi (vain nimet ja julkiset osoitteet)
function inventory(found) {
  const keys = [...found.keys()].sort();
  return { keys, count: keys.length };
}

const GUESS_GROUP = (key) =>
  key.startsWith("workflow:") || key.startsWith("wrangler:crons") || key.startsWith("wrangler:observability") ? "ops"
  : key.startsWith("env:") || key.startsWith("secret:") || key.startsWith("binding:") || key.startsWith("storage:") ? "data"
  : key.startsWith("host:") || key.startsWith("source:") ? "external"
  : "core";

function main() {
  const mode = process.argv[2] || "--check";
  const found = detect();
  if (mode === "--list") {
    for (const [k, w] of [...found].sort()) console.log(`${k}  <- ${[...w].join(", ")}`);
    return;
  }
  const arch = JSON.parse(fs.readFileSync(ARCH, "utf8"));
  if (mode === "--write") {
    const { errors } = compare(arch, found);
    const missing = errors.map((e) => e.split(" ")[0]).filter((k) => found.has(k));
    for (const key of missing) {
      arch.components.push({
        id: key.replace(/[^a-z0-9]+/gi, "-").toLowerCase(),
        name: key,
        role: "TODO: kuvaa rooli",
        group: GUESS_GROUP(key),
        icon: "box",
        description: "Lisätty automaattisesti: täydennä kuvaus ja yhteydet.",
        evidence: [...found.get(key)],
        detects: [key],
        confidence: "code",
      });
    }
    const inv = inventory(found);
    const changed = JSON.stringify(inv) !== JSON.stringify(arch.inventory) || missing.length;
    arch.inventory = inv;
    if (changed) arch.updated = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(ARCH, JSON.stringify(arch, null, 2) + "\n");
    console.log(missing.length ? `Lisättiin ${missing.length} luonnosta: ${missing.join(", ")}` : "Kuvaus kattaa koodin.");
    return;
  }
  const { errors, warnings } = compare(arch, found);
  const inv = inventory(found);
  if (JSON.stringify(inv) !== JSON.stringify(arch.inventory)) warnings.push("inventaario on vanha: aja node tools/architecture.mjs --write");
  const gh = process.env.GITHUB_ACTIONS === "true";
  for (const w of warnings) console.log(gh ? `::warning file=architecture.json::${w}` : `VAROITUS: ${w}`);
  for (const e of errors) console.log(gh ? `::error file=architecture.json::${e}` : `VIRHE: ${e}`);
  if (errors.length) {
    console.log("\nPäivitä architecture.json samassa muutoksessa (node tools/architecture.mjs --write lisää luonnokset).");
    process.exit(1);
  }
  console.log(`Arkkitehtuurikuvaus kattaa koodin (${found.size} tunnistetta, ${warnings.length} varoitusta).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
