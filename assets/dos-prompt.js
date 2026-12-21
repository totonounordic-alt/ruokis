// DOS-kehote ja -konsoli alalaidassa: C:\RUOKIS>_ (vilkkuva kohdistin).
// Kehote avaa konsolin, jossa on valmiina RETRO (tai retrotilassa EXIT): Enter vaihtaa tilan
// käynnistysanimaation kera. Muut komennot: HELP, DIR, TYPE, CD, KOLIKKO, CLS, VER
// (ja jouluteeman aikana JOULU).
// Rajat: vain sivulla jo oleva data (window.RuokisDos tai #dosSites), ei palvelinkutsuja.
// Sama kaikilla ruokis-sivuilla, valintasivulla ja 404-sivulla: elementti [data-dos-prompt].
// Vähennetty liike: ei vilkkumista eikä animaatiota.
(function () {
  // Teema (assets/season.js) näkyy versiossa ja tuo JOULU-komennon teeman ajaksi
  var season = function () {
    return window.RuokisSeason || null;
  };
  var version = function () {
    return "RUOKIS versio 1.1" + (season() ? " + " + season().version : " (12/2026)");
  };
  // IBM VGA -kirjasin vain retrotilassa (siellä näkyy kirjasimen CC BY-SA -maininta)
  var MONO = 'ui-monospace,Consolas,"Courier New",monospace';
  var CSS =
    '@font-face{font-family:"IBM VGA";src:url("/assets/fonts/ibm-vga-8x16.woff") format("woff");font-display:swap}' +
    ".dos-prompt-row{display:flex;justify-content:flex-end;margin-top:.8rem}" +
    ".dos-prompt{font:15px/1 " + MONO + ";background:transparent;color:inherit;opacity:.7;" +
    "border:0;border-radius:0;padding:.35rem .5rem;cursor:pointer;letter-spacing:0}" +
    ".dos-prompt:hover,.dos-prompt:focus-visible{opacity:1;background:#000;color:#aaaaaa;outline:2px solid #aaaaaa;outline-offset:0}" +
    ".dos-cursor{display:inline-block;animation:dos-blink 1.06s steps(1) infinite}" +
    "@keyframes dos-blink{50%{opacity:0}}" +
    ".dos-boot{position:fixed;inset:0;z-index:10000;background:#000;color:#aaaaaa;padding:1.2rem;" +
    "font:16px/1.4 " + MONO + ";white-space:pre-wrap}" +
    ".dos-console{position:fixed;left:0;right:0;bottom:0;z-index:9000;background:#000;color:#aaaaaa;" +
    "border-top:2px solid #aaaaaa;font:14px/1.45 " + MONO + ";max-height:min(55vh,26rem);display:flex;flex-direction:column}" +
    ".dos-console[hidden]{display:none}" +
    ".dos-out{overflow-y:auto;padding:.6rem .8rem 0;white-space:pre-wrap;word-break:break-word;flex:1}" +
    ".dos-out .dos-ok{color:#ffffff}.dos-out .dos-err{color:#ff5555}" +
    ".dos-line{display:flex;align-items:center;padding:.3rem .8rem .7rem}" +
    ".dos-line label{white-space:nowrap}" +
    ".dos-in{flex:1;min-width:0;background:transparent;border:0;outline:0;color:#ffffff;font:inherit;padding:0 0 0 .1rem;" +
    "caret-color:#ffffff;text-transform:uppercase}" +
    ".dos-close{background:transparent;border:1px solid #555555;color:#aaaaaa;font:inherit;cursor:pointer;margin-left:.6rem;padding:0 .45rem}" +
    ".dos-close:focus-visible,.dos-in:focus-visible{outline:1px dashed #aaaaaa}" +
    ':root[data-retro="1"] .dos-prompt,:root[data-retro="1"] .dos-boot,:root[data-retro="1"] .dos-console' +
    '{font-family:"IBM VGA",ui-monospace,monospace;font-size:16px}' +
    "@media (prefers-reduced-motion:reduce){.dos-cursor{animation:none}}";

  var reduce = function () {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  };
  var isRetro = function () {
    return document.documentElement.dataset.retro === "1";
  };

  // Osoite kertoo aina tilan: retro=1 tai ei parametria
  function go(on) {
    try {
      localStorage.setItem("ruokis_retro", on ? "1" : "0");
    } catch (e) {}
    var p = new URLSearchParams(location.search);
    if (on) p.set("retro", "1");
    else p.delete("retro");
    var q = p.toString();
    location.href = location.pathname + (q ? "?" + q : "") + location.hash;
  }

  var switching = false;
  function switchMode(on) {
    if (switching) return;
    switching = true;
    if (reduce()) return go(on);
    var boot = document.createElement("div");
    boot.className = "dos-boot";
    boot.setAttribute("role", "status");
    boot.textContent =
      "C:\\RUOKIS>" + (on ? "RETRO" : "EXIT") + "\n\n" + (on ? "Ladataan RUOKIS.EXE..." : "Palataan nykyaikaan...") + "\n";
    var cur = document.createElement("span");
    cur.className = "dos-cursor";
    cur.textContent = "_";
    boot.appendChild(cur);
    document.body.appendChild(boot);
    setTimeout(function () {
      go(on);
    }, 450);
  }

  // ---------------------------------------------------------------- tietolähteet
  var provider = function () {
    return window.RuokisDos || null;
  };
  function pageSites() {
    var p = provider();
    if (p && p.sites) return p.sites();
    try {
      return JSON.parse(document.getElementById("dosSites").textContent);
    } catch (e) {
      return [];
    }
  }
  var norm = function (s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9åäö]+/g, " ")
      .trim();
  };
  // Sumea haku: koko haku nimessä, sanojen alut tai tunniste. Palauttaa osumat parhaasta alkaen.
  function fuzzy(list, query) {
    var q = norm(query);
    if (!q) return [];
    var words = q.split(" ");
    return list
      .map(function (x) {
        var n = norm(x.name);
        var id = norm(x.id);
        var nw = n.split(" ");
        var score =
          n === q || id === q ? 0
          : n.indexOf(q) === 0 || id.indexOf(q) === 0 ? 1
          : n.indexOf(q) > 0 ? 2
          : words.every(function (w) {
              return nw.some(function (v) {
                return v.indexOf(w) === 0;
              });
            }) ? 3
          : id.indexOf(q.replace(/ /g, "-")) >= 0 ? 4
          : -1;
        return { x: x, score: score };
      })
      .filter(function (r) {
        return r.score >= 0;
      })
      .sort(function (a, b) {
        return a.score - b.score;
      })
      .map(function (r) {
        return r.x;
      });
  }
  var pad = function (s, n) {
    s = String(s);
    return s.length > n ? s.slice(0, n - 1) + "…" : s + new Array(n - s.length + 1).join(" ");
  };

  // ---------------------------------------------------------------- komennot
  var HELP = [
    "HELP           tämä ohje",
    "DIR            päivän ravintolat (päivä ja suodattimet kuten sivulla)",
    "TYPE <nimi>    ravintolan päivän lista, esim. TYPE hilda",
    "CD <paikka>    toinen toimipiste, esim. CD vaasa (CD .. = alkuun)",
    "KOLIKKO        heitä kolikkoa",
    "RETRO / EXIT   retrotila päälle / pois",
    "CLS            tyhjennä ruutu",
    "VER            versio",
  ];
  var HELP_JOULU = "JOULU          joulutervehdys";

  function cmdDir(out) {
    var p = provider();
    if (p && p.dir) {
      var rows = p.dir();
      out("Hakemisto C:\\RUOKIS\\" + p.place() + "   " + p.dayLabel());
      out("");
      if (!rows.length) out("Ei ravintoloita näillä ehdoilla.");
      rows.forEach(function (r) {
        var info =
          r.status === "closed" ? "suljettu"
          : r.status === "nolist" ? "ei listaa"
          : r.status === "notice" ? "tiedote"
          : pad(r.count + " ann.", 8) + (r.price ? r.price : "");
        out(pad(r.name, 20) + " " + info);
      });
      out("");
      out("     " + rows.length + (rows.length === 1 ? " ravintola" : " ravintolaa") + "   (TYPE <nimi> näyttää listan)");
      return;
    }
    var sites = pageSites();
    out("Hakemisto C:\\RUOKIS");
    out("");
    sites.forEach(function (s) {
      out(pad(s.id.toUpperCase(), 12) + " <DIR>   " + s.name);
    });
    out("");
    out("     " + sites.length + (sites.length === 1 ? " hakemisto" : " hakemistoa") + "   (CD <nimi> avaa)");
  }

  function cmdType(arg, out, err) {
    var p = provider();
    if (!p || !p.restaurants) return err("Valitse ensin toimipiste: CD <nimi>");
    if (!arg) return err("Anna ravintolan nimi, esim. TYPE " + norm((p.restaurants()[0] || {}).name).split(" ")[0]);
    var hits = fuzzy(p.restaurants(), arg);
    if (!hits.length) return err("File not found - " + arg.toUpperCase());
    var r = p.type(hits[0].id);
    out(r.name.toUpperCase() + "   " + p.dayLabel() + (r.hours ? "   lounas " + r.hours : ""));
    out("");
    var shown = 0;
    r.items.forEach(function (it) {
      if (it.kind === "nolist") return out("Listaa ei saatu ravintolan sivuilta.");
      if (it.kind === "closed") return out(it.title);
      var diets = (it.diets || []).concat(it.derived || []).join(" ");
      var line = (it.kind === "extra" ? "+ " : "") + it.title + (diets ? "  [" + diets + "]" : "") + (it.price ? "   " + it.price : "");
      out(line);
      shown++;
      (it.parts || []).forEach(function (pt) {
        var d = (pt.diets || []).concat(pt.derived || []).join(" ");
        out("   - " + pt.title + (d ? "  [" + d + "]" : ""));
      });
    });
    if (!shown && !r.items.length) out("Ei listaa tälle päivälle.");
    if (hits.length > 1) {
      out("");
      out("Muita osumia: " + hits.slice(1, 4).map(function (h) { return h.name; }).join(", "));
    }
  }

  function cmdCd(arg, out, err) {
    var sites = pageSites();
    if (!arg) {
      var cur = sites.filter(function (s) { return s.current; })[0];
      return out("C:\\RUOKIS" + (cur ? "\\" + cur.id.toUpperCase() : ""));
    }
    if (arg === ".." || arg === "\\" || arg === "/") {
      out("Siirrytään alkuun...");
      return (location.href = "/");
    }
    var hits = fuzzy(sites, arg);
    if (!hits.length) return err("Invalid directory - " + arg.toUpperCase());
    out("Siirrytään: " + hits[0].name + "...");
    location.href = hits[0].href;
  }

  function cmdCoin(out, err) {
    var p = provider();
    if (!p || !p.coin) return err("Valitse ensin toimipiste: CD <nimi>");
    var name = p.coin();
    var holiday = p.holiday ? p.holiday() : null;
    if (name) out("Kolikko valitsi: " + name + (holiday ? "   (" + holiday.name.toLowerCase() + ": tarkista aukiolo)" : ""));
    else err("Ei arvottavaa tälle päivälle.");
  }

  function run(line, ui) {
    var out = ui.out, err = ui.err;
    var parts = line.trim().split(/\s+/);
    var cmd = (parts.shift() || "").toUpperCase();
    var arg = parts.join(" ");
    if (!cmd) return;
    switch (cmd) {
      case "HELP": case "?": case "/?":
        HELP.forEach(function (l) { out(l); });
        if (season()) out(HELP_JOULU);
        return;
      case "DIR": case "LS": return cmdDir(out);
      case "TYPE": case "CAT": return cmdType(arg, out, err);
      case "CD": case "CHDIR": case "CD..": return cmdCd(cmd === "CD.." ? ".." : arg, out, err);
      case "KOLIKKO": case "COIN": return cmdCoin(out, err);
      case "CLS": case "CLEAR": return ui.clear();
      case "VER": return out(version());
      case "JOULU":
        if (!season()) return err("Bad command or file name");
        season().tree.split("\n").forEach(function (l) { out(l); });
        out("");
        return out(season().greeting);
      case "RETRO":
        if (isRetro()) return out("Retrotila on jo päällä. EXIT palaa tavalliseen tilaan.");
        return switchMode(true);
      case "EXIT":
        if (isRetro()) return switchMode(false);
        return ui.close();
      case "DEL": case "ERASE": case "DELTREE": case "FORMAT": case "RD": case "RMDIR": case "RM":
        return err("Access denied. Lounaslistat ovat turvassa.");
      default:
        return err("Bad command or file name");
    }
  }

  // ---------------------------------------------------------------- konsoli
  var consoleEl = null;
  function buildConsole(promptBtn) {
    var box = document.createElement("div");
    box.className = "dos-console";
    box.hidden = true;
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "DOS-konsoli");
    box.innerHTML =
      '<div class="dos-out" role="log" aria-live="polite"></div>' +
      '<form class="dos-line"><label for="dosIn">C:\\RUOKIS&gt;</label>' +
      '<input class="dos-in" id="dosIn" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-label="Komento (HELP näyttää komennot)">' +
      '<button type="button" class="dos-close" aria-label="Sulje konsoli">X</button></form>';
    document.body.appendChild(box);
    var outEl = box.querySelector(".dos-out");
    var input = box.querySelector(".dos-in");
    var history = [];
    var hIndex = 0;
    function write(text, cls) {
      var div = document.createElement("div");
      if (cls) div.className = cls;
      div.textContent = text;
      outEl.appendChild(div);
      outEl.scrollTop = outEl.scrollHeight;
    }
    var ui = {
      out: function (t) { write(t); },
      err: function (t) { write(t, "dos-err"); },
      clear: function () { outEl.textContent = ""; },
      close: close,
    };
    function close() {
      box.hidden = true;
      promptBtn.setAttribute("aria-expanded", "false");
      promptBtn.focus();
    }
    function place() {
      var bar = document.querySelector(".retro-bar");
      box.style.bottom = isRetro() && bar ? bar.getBoundingClientRect().height + "px" : "0";
    }
    box.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var line = input.value;
      input.value = "";
      write("C:\\RUOKIS>" + line.toUpperCase(), "dos-ok");
      if (line.trim()) {
        history.push(line);
        hIndex = history.length;
      }
      run(line, ui);
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowUp" && history.length) {
        e.preventDefault();
        hIndex = Math.max(0, hIndex - 1);
        input.value = history[hIndex];
      } else if (e.key === "ArrowDown" && history.length) {
        e.preventDefault();
        hIndex = Math.min(history.length, hIndex + 1);
        input.value = history[hIndex] || "";
      }
    });
    box.querySelector(".dos-close").addEventListener("click", close);
    return {
      open: function () {
        place();
        if (!outEl.childNodes.length) {
          write(version());
          write("HELP näyttää komennot. " + (isRetro() ? "EXIT palaa tavalliseen tilaan." : "Enter: RETRO."));
          write("");
        }
        box.hidden = false;
        promptBtn.setAttribute("aria-expanded", "true");
        input.value = isRetro() ? "EXIT" : "RETRO";
        input.focus();
        input.select();
      },
      el: box,
    };
  }

  function init() {
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    document.querySelectorAll("[data-dos-prompt]").forEach(function (row) {
      row.classList.add("dos-prompt-row");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dos-prompt";
      btn.setAttribute("aria-label", "Avaa DOS-konsoli (" + (isRetro() ? "EXIT palaa tavalliseen tilaan" : "RETRO vaihtaa retrotilaan") + ")");
      btn.setAttribute("aria-expanded", "false");
      btn.title = "C:\\RUOKIS>";
      btn.innerHTML = 'C:\\RUOKIS&gt;<span class="dos-cursor" aria-hidden="true">_</span>';
      btn.addEventListener("click", function () {
        if (!consoleEl) consoleEl = buildConsole(btn);
        consoleEl.open();
      });
      row.appendChild(btn);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
