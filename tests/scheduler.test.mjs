// Ajastettu päivitys (scheduler.js): Worker käynnistää GitHubin päivitysajon. Ajo: node --test tests/scheduler.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { dispatchUpdate, DISPATCH } from "../scheduler.js";

test("ajastus käynnistää päivitysajon oikealla pyynnöllä", async () => {
  let call;
  const fake = async (url, init) => {
    call = { url, init };
    return new Response(null, { status: 204 });
  };
  const out = await dispatchUpdate({ GITHUB_TOKEN: "testi" }, fake);
  assert.deepEqual(out, { ok: true });
  assert.equal(call.url, `https://api.github.com/repos/${DISPATCH.repo}/actions/workflows/update-menus.yml/dispatches`);
  assert.equal(call.init.method, "POST");
  assert.equal(call.init.headers.Authorization, "Bearer testi");
  assert.ok(call.init.headers["User-Agent"]);
  assert.deepEqual(JSON.parse(call.init.body), { ref: "main" });
});

test("ilman tokenia ei tehdä pyyntöä ja ajo näkyy epäonnistuneena", async () => {
  let called = false;
  await assert.rejects(
    dispatchUpdate({}, async () => {
      called = true;
    }),
    /GITHUB_TOKEN puuttuu/
  );
  assert.equal(called, false);
});

test("GitHubin virhe näkyy epäonnistuneena ajona", async () => {
  await assert.rejects(
    dispatchUpdate({ GITHUB_TOKEN: "x" }, async () => new Response("Bad credentials", { status: 401 })),
    /401: Bad credentials/
  );
});
