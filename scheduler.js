// --------------------------------------------------------------------------
// Ajastettu päivitys: GitHubin omat ajastukset myöhästyvät tunteja, joten Worker käynnistää
// päivitysajon (update-menus.yml) täsmällisesti Cloudflaren Cron Triggereillä (wrangler.jsonc).
// Tarvitsee salaisuuden GITHUB_TOKEN: fine-grained token vain tähän repoon, oikeus Actions: read and write.
// Ilman tokenia ajastus epäonnistuu näkyvästi (Past Events), eikä mitään muuta tapahdu.
// --------------------------------------------------------------------------
export const DISPATCH = {
  repo: "totonounordic-alt/ruokis",
  workflow: "update-menus.yml",
  ref: "main",
};

export async function dispatchUpdate(env, fetchImpl = fetch) {
  if (!env.GITHUB_TOKEN) {
    // Virhe, jotta Cloudflaren Past Events näyttää ajon epäonnistuneena eikä Success-tilassa.
    // Huom: salaisuus kuuluu Workerin ajonaikaisiin salaisuuksiin (Settings → Variables and Secrets),
    // ei Builds-osan muuttujiin, joita ajastus ei näe.
    throw new Error("Ajastus: GITHUB_TOKEN puuttuu ajonaikaisista salaisuuksista, päivitysajoa ei käynnistetty");
  }
  const res = await fetchImpl(
    `https://api.github.com/repos/${DISPATCH.repo}/actions/workflows/${DISPATCH.workflow}/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "ruokis-ajastin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: DISPATCH.ref }),
    }
  );
  if (res.status === 204) {
    console.log("Ajastus: päivitysajo käynnistetty");
    return { ok: true };
  }
  const text = (await res.text()).slice(0, 300);
  // Virhe näkyy Cloudflaren Cron-tapahtumissa epäonnistuneena ajona
  throw new Error(`Ajastus: GitHub vastasi ${res.status}: ${text}`);
}
