// Arkkitehtuurikuvaus ja ylläpidon pääsy. Ajo: node --test tests/architecture.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { detect, compare, stripJsonc } from "../tools/architecture.mjs";
import { verifyAccessJwt, resetKeyCache, adminMode, archView, deployMeta } from "../admin.js";

const arch = JSON.parse(fs.readFileSync(new URL("../architecture.json", import.meta.url)));

test("kuvaus kattaa koodin: ei puuttuvia osia, yhteydet ja ryhmät kunnossa", () => {
  const { errors } = compare(arch, detect());
  assert.deepEqual(errors, []);
  const groups = arch.groups.map((g) => g.id);
  assert.deepEqual(groups, ["core", "data", "external", "ops"]);
  for (const c of arch.components) for (const k of ["id", "name", "role", "group", "icon", "description"]) assert.ok(c[k], `${c.id}.${k}`);
});

test("uusi palvelu koodissa ilman kuvausta on virhe, poistunut osa varoitus", () => {
  const found = detect();
  found.set("binding:d1_databases:DB", new Set(["wrangler.jsonc"]));
  found.set("host:api.example.com", new Set(["worker.js"]));
  found.delete("wrangler:crons");
  const { errors, warnings } = compare(arch, found);
  assert.ok(errors.some((e) => e.startsWith("binding:d1_databases:DB")));
  assert.ok(errors.some((e) => e.startsWith("host:api.example.com")));
  assert.ok(warnings.some((w) => w.startsWith("wrangler:crons")));
});

test("JSONC: kommentit pois, merkkijonon /* säilyy", () => {
  assert.deepEqual(stripJsonc('{ // a\n "x": ["/*", "!/a/*"], /* b */ "y": 1, }'), { x: ["/*", "!/a/*"], y: 1 });
});

test("kuvauksessa ei arvoja: ei tokenin näköisiä merkkijonoja eikä tilitunnisteita", () => {
  const text = fs.readFileSync(new URL("../architecture.json", import.meta.url), "utf8");
  assert.doesNotMatch(text, /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_|[0-9a-f]{32}|dash\.cloudflare\.com\/[0-9a-f]/);
});

test("julkinen näkymä: ei muuttujien nimiä, osoitteita, tiedostopolkuja eikä inventaariota", () => {
  const view = archView({ ...arch, public: true }, "public");
  const text = JSON.stringify(view);
  for (const bad of ["GITHUB_TOKEN", "ACCESS_", "ADMIN_DEV", "COMMIT_SHA", "ruokis.aihio.fyi", "pinninkatu.aihio.fyi", "Kokkola", "Pinninka", "\"env\"", "domains", "hosts", "evidence", "inventory"]) assert.ok(!text.includes(bad), bad);
  assert.equal(view.components.length, arch.components.length);
  const admin = JSON.stringify(archView(arch, "admin"));
  assert.match(admin, /GITHUB_TOKEN/);
});

test("pääsy: oletuksena ei kenellekään, kehitysavaus vain paikallisesti, julkinen vain asetuksella", async () => {
  const req = new Request("https://ruokis.aihio.fyi/yllapito/arkkitehtuuri");
  const off = { ...arch, public: false };
  assert.equal(await adminMode(req, {}, new URL(req.url), off), null);
  assert.equal(await adminMode(req, { ADMIN_DEV_OPEN: "1" }, new URL(req.url), off), null);
  const local = new URL("http://127.0.0.1:8787/yllapito");
  assert.equal(await adminMode(req, { ADMIN_DEV_OPEN: "1" }, local, off), "admin");
  assert.equal(await adminMode(req, {}, local, off), null);
  assert.equal(await adminMode(req, {}, new URL(req.url), { ...arch, public: true }), "public");
});

// ---------------------------------------------------------------- Cloudflare Access -JWT
async function setup() {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1" };
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const sign = async (payload, kid = "k1") => {
    const h = enc({ alg: "RS256", kid });
    const p = enc(payload);
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(`${h}.${p}`));
    return `${h}.${p}.${Buffer.from(sig).toString("base64url")}`;
  };
  const fetchImpl = async (u) => {
    assert.equal(u, "https://tiimi.cloudflareaccess.com/cdn-cgi/access/certs");
    return new Response(JSON.stringify({ keys: [jwk] }));
  };
  return { sign, fetchImpl };
}

test("Access-JWT: kelvollinen hyväksytään, väärä aud, vanhentunut, väärä myöntäjä ja muokattu hylätään", async () => {
  resetKeyCache();
  const { sign, fetchImpl } = await setup();
  const cfg = { teamDomain: "tiimi.cloudflareaccess.com", aud: "aud123" };
  const now = Date.now();
  const sec = Math.floor(now / 1000);
  const good = { aud: ["aud123"], iss: "https://tiimi.cloudflareaccess.com", exp: sec + 600, email: "a@example.com" };
  assert.ok(await verifyAccessJwt(await sign(good), cfg, fetchImpl, now));
  assert.equal(await verifyAccessJwt(await sign({ ...good, aud: ["muu"] }), cfg, fetchImpl, now), null);
  assert.equal(await verifyAccessJwt(await sign({ ...good, exp: sec - 1 }), cfg, fetchImpl, now), null);
  assert.equal(await verifyAccessJwt(await sign({ ...good, iss: "https://muu.cloudflareaccess.com" }), cfg, fetchImpl, now), null);
  assert.equal(await verifyAccessJwt(await sign(good, "tuntematon"), cfg, fetchImpl, now), null);
  const t = await sign(good);
  const forged = t.split(".");
  forged[1] = Buffer.from(JSON.stringify({ ...good, email: "hyokkaaja@example.com" })).toString("base64url");
  assert.equal(await verifyAccessJwt(forged.join("."), cfg, fetchImpl, now), null);
  assert.equal(await verifyAccessJwt("roskaa", cfg, fetchImpl, now), null);
  // adminMode käyttää samaa tarkistusta
  const req = new Request("https://ruokis.aihio.fyi/yllapito", { headers: { "cf-access-jwt-assertion": await sign(good) } });
  const env = { ACCESS_TEAM_DOMAIN: cfg.teamDomain, ACCESS_AUD: cfg.aud };
  assert.equal(await adminMode(req, env, new URL(req.url), { ...arch, public: false }, fetchImpl), "admin");
});

test("julkaisutiedot: ympäristö osoitteesta, versio ja commit vain kelvollisina", () => {
  const prod = ["ruokis.aihio.fyi"];
  const m = deployMeta({ CF_VERSION_METADATA: { id: "0123456789abcdef", tag: "", timestamp: "2026-12-26T10:00:00Z" }, COMMIT_SHA: "abcdef1234567" }, new URL("https://ruokis.aihio.fyi/"), prod);
  assert.deepEqual(m, { environment: "prod", version: "01234567", tag: null, commit: "abcdef1", deployedAt: "2026-12-26T10:00:00Z" });
  assert.equal(deployMeta({ COMMIT_SHA: "<script>" }, new URL("http://127.0.0.1/"), prod).commit, null);
  assert.equal(deployMeta({}, new URL("http://127.0.0.1/"), prod).environment, "dev");
});
