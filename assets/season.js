// Vuodenaikateema kaikille ruokis-sivuille (toimipisteet, valintasivu, 404).
// Joulu: 21.12.–6.1. Suomen aikaa joka vuosi, sen jälkeen pois ilman koodimuutosta.
// Koristeet ovat aria-hidden eivätkä ota klikkauksia; tervehdys on luettavaa tekstiä.
// Lumisade piirretään sisällön taakse, pysähtyy taustavälilehdellä eikä näy, jos käyttäjä on
// pyytänyt vähennettyä liikettä. Retrotilassa lumi ja köynnös ovat ASCII-merkkejä.
// Ei ulkoisia tiedostoja, ei palvelinkutsuja, ei URL-parametreja.
(function (root) {
  "use strict";

  // Teemat: alku ja loppu (kuukausi, päivä), voimassa joka vuosi
  var THEMES = [
    {
      id: "joulu",
      from: [12, 21],
      to: [1, 6],
      greeting: "Hyvää joulua ja onnellista uutta vuotta!",
      version: "Jouluteema",
    },
  ];

  // Kalenteripäivä Suomen aikaa, jotta teema vaihtuu keskiyöllä Helsingissä
  function helsinkiDay(date) {
    try {
      var s = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
      var p = s.split("-");
      return { m: Number(p[1]), d: Number(p[2]) };
    } catch (e) {
      return { m: date.getMonth() + 1, d: date.getDate() };
    }
  }

  function inRange(m, d, from, to) {
    var v = m * 100 + d;
    var a = from[0] * 100 + from[1];
    var b = to[0] * 100 + to[1];
    return a <= b ? v >= a && v <= b : v >= a || v <= b;
  }

  function activeTheme(date) {
    var day = helsinkiDay(date || new Date());
    for (var i = 0; i < THEMES.length; i++) if (inRange(day.m, day.d, THEMES[i].from, THEMES[i].to)) return THEMES[i];
    return null;
  }

  // Joulukuusi ASCII-merkkeinä (alle 12 merkkiä leveä, mahtuu tarjoilukuvun viereen mobiilissa)
  var TREE = ["     *", "    /.\\", "   /..'\\", "   /'.'\\", "  /.''.'\\", "  /.'.'.\\", " /'.''.'.\\", " ^^^[_]^^^"].join("\n");

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { THEMES: THEMES, activeTheme: activeTheme, TREE: TREE };
    return;
  }

  var theme = activeTheme(new Date());
  root.RuokisSeason = theme ? { id: theme.id, greeting: theme.greeting, version: theme.version, tree: TREE } : null;
  if (!theme) return;

  var html = document.documentElement;
  html.dataset.season = theme.id;
  var isRetro = function () {
    return html.dataset.retro === "1";
  };

  var CSS =
    // Köynnös: havunvihreä johto ja kulta-, puna- ja vihreät valot (staattinen, ei vilkkumista)
    ".season-garland{pointer-events:none;height:12px;background-image:" +
    "radial-gradient(circle at 50% 8px,#e0b13a 0 3px,transparent 3.6px)," +
    "radial-gradient(circle at 50% 8px,#c8473c 0 3px,transparent 3.6px)," +
    "radial-gradient(circle at 50% 8px,#3f9b63 0 3px,transparent 3.6px)," +
    "linear-gradient(#2f5d43,#2f5d43);" +
    "background-size:66px 12px,66px 12px,66px 12px,100% 1.5px;background-position:0 0,22px 0,44px 0,0 4px;background-repeat:repeat-x}" +
    // Ylätunnisteen sisällä tavallisessa järjestyksessä: ei peitä painikkeita (otsikko on mobiilissa static)
    ".site-header>.season-garland{max-width:900px;margin:.55rem auto -.45rem}" +
    "body>.season-garland{position:relative}" +
    ".season-garland .g-ascii{display:none}" +
    ".season-snow{position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}" +
    ".season-greeting{margin:.9rem 0 0;font-weight:600;text-align:center}" +
    ".season-greeting .s-star{color:#b8860b;margin:0 .35rem}" +
    // Valintasivu: oma rivi otsikon alla, selvä väli (sivun p-tyyli ei saa vetää sitä otsikon päälle)
    ".season-home-greeting{font-weight:600;line-height:1.45;margin:.55rem 0 1.4rem}" +
    ".season-art{display:flex;flex-wrap:wrap;align-items:flex-end;gap:0 1.5rem}" +
    ".season-art pre{margin-bottom:1rem}.season-tree{color:#2f7d4f}" +
    // Kortit ennallaan, vain ohut kultareunus yläreunassa
    ':root[data-season="joulu"]:not([data-retro="1"]) .restaurant-card,:root[data-season="joulu"]:not([data-retro="1"]) a.card{border-top:3px solid #c9a23a}' +
    // Retro: köynnös ASCII-merkkeinä, lumi canvasissa merkkeinä
    ':root[data-retro="1"] .season-garland{background:none;height:auto;overflow:hidden;white-space:nowrap;line-height:1;font-size:14px}' +
    ':root[data-retro="1"] .season-garland .g-ascii{display:block}' +
    ':root[data-retro="1"] .season-garland .g1{color:#ff5555}:root[data-retro="1"] .season-garland .g2{color:#ffff55}:root[data-retro="1"] .season-garland .g3{color:#55ff55}:root[data-retro="1"] .season-garland .gw{color:#00aa00}' +
    ':root[data-retro="1"] .site-header>.season-garland{margin-bottom:-.2rem}' +
    ':root[data-retro="1"] .season-greeting .s-star{color:#ffff55}:root[data-retro="1"] .season-tree{color:#55ff55}' +
    ':root[data-retro="1"] .season-greeting{font-weight:normal}';

  function garland() {
    var g = document.createElement("div");
    g.className = "season-garland";
    g.setAttribute("aria-hidden", "true");
    var ascii = document.createElement("span");
    ascii.className = "g-ascii";
    var parts = [];
    for (var i = 0; i < 80; i++) parts.push('<span class="g' + ((i % 3) + 1) + '">' + (i % 2 ? "o" : "*") + '</span><span class="gw">~~</span>');
    ascii.innerHTML = parts.join("");
    g.appendChild(ascii);
    return g;
  }

  function greeting(cls) {
    var p = document.createElement("p");
    p.className = cls;
    p.innerHTML = '<span class="s-star" aria-hidden="true">*</span><span></span><span class="s-star" aria-hidden="true">*</span>';
    p.children[1].textContent = theme.greeting;
    return p;
  }

  // ---------------------------------------------------------------- lumisade
  var reduceQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var canvas = null;
  var ctx = null;
  var flakes = [];
  var raf = 0;
  var w = 0;
  var h = 0;

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var target = Math.min(70, Math.round((w * h) / 20000));
    while (flakes.length < target) flakes.push(newFlake(true));
    flakes.length = target;
  }
  function newFlake(anywhere) {
    return {
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -10,
      r: 1 + Math.random() * 2.2,
      v: 0.25 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
      ch: Math.random() < 0.5 ? "*" : ".",
    };
  }
  function frame() {
    raf = 0;
    ctx.clearRect(0, 0, w, h);
    var retro = isRetro();
    var color = retro ? "#ffffff" : getComputedStyle(document.body).color;
    ctx.fillStyle = color;
    ctx.globalAlpha = retro ? 0.55 : 0.22;
    if (retro) ctx.font = "14px ui-monospace,monospace";
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.v;
      f.phase += 0.01;
      f.x += Math.sin(f.phase) * 0.3;
      if (f.y > h + 10) flakes[i] = f = newFlake(false);
      if (retro) ctx.fillText(f.ch, Math.round(f.x / 8) * 8, Math.round(f.y / 4) * 4);
      else {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    schedule();
  }
  function schedule() {
    if (!raf && canvas && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function stopSnow() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (canvas) canvas.remove();
    canvas = null;
    flakes = [];
  }
  function startSnow() {
    if (canvas || (reduceQuery && reduceQuery.matches)) return;
    canvas = document.createElement("canvas");
    canvas.className = "season-snow";
    canvas.setAttribute("aria-hidden", "true");
    ctx = canvas.getContext("2d");
    if (!ctx) return (canvas = null);
    document.body.insertBefore(canvas, document.body.firstChild);
    resize();
    schedule();
  }

  function init() {
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);

    var header = document.querySelector(".site-header");
    if (header) header.appendChild(garland());
    else document.body.insertBefore(garland(), document.body.firstChild);

    // Tervehdys alatunnisteeseen (DOS-kehotteen yläpuolelle) ja valintasivun otsikon alle
    document.querySelectorAll("[data-dos-prompt]").forEach(function (row) {
      row.parentNode.insertBefore(greeting("season-greeting"), row);
    });
    var home = document.querySelector("[data-season-home] h1");
    if (home) home.parentNode.insertBefore(greeting("season-home-greeting"), home.nextSibling);

    // 404: joulukuusi tarjoilukuvun rinnalle
    var cloche = document.querySelector("pre.cloche");
    if (cloche) {
      var row = document.createElement("div");
      row.className = "season-art";
      cloche.parentNode.insertBefore(row, cloche);
      row.appendChild(cloche);
      var tree = document.createElement("pre");
      tree.className = "season-tree";
      tree.setAttribute("aria-hidden", "true");
      tree.textContent = TREE;
      row.appendChild(tree);
    }

    startSnow();
    window.addEventListener("resize", function () {
      if (canvas) resize();
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else schedule();
    });
    if (reduceQuery) {
      var onChange = function () {
        if (reduceQuery.matches) stopSnow();
        else startSnow();
      };
      if (reduceQuery.addEventListener) reduceQuery.addEventListener("change", onChange);
      else if (reduceQuery.addListener) reduceQuery.addListener(onChange);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(typeof window !== "undefined" ? window : globalThis);
