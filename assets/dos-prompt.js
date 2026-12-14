// DOS-kehote alalaidassa: C:\RUOKIS>_ (vilkkuva kohdistin). Painettaessa "kirjoittaa" komennon,
// näyttää hetken käynnistysruudun ja vaihtaa retrotilaan (tai retrotilasta takaisin).
// Sama kaikilla ruokis-sivuilla ja verkoston valintasivulla: elementti [data-dos-prompt].
// Vähennetty liike: ei vilkkumista eikä animaatiota, vaihto suoraan.
(function () {
  // IBM VGA -kirjasin vain retrotilassa (siellä näkyy kirjasimen CC BY-SA -maininta)
  var CSS =
    '@font-face{font-family:"IBM VGA";src:url("/assets/fonts/ibm-vga-8x16.woff") format("woff");font-display:swap}' +
    ".dos-prompt-row{display:flex;justify-content:flex-end;margin-top:.8rem}" +
    '.dos-prompt{font:15px/1 ui-monospace,Consolas,"Courier New",monospace;background:transparent;color:inherit;opacity:.7;' +
    "border:0;border-radius:0;padding:.35rem .5rem;cursor:pointer;letter-spacing:0}" +
    ".dos-prompt:hover,.dos-prompt:focus-visible{opacity:1;background:#000;color:#aaaaaa;outline:2px solid #aaaaaa;outline-offset:0}" +
    ".dos-cursor{display:inline-block;animation:dos-blink 1.06s steps(1) infinite}" +
    "@keyframes dos-blink{50%{opacity:0}}" +
    ".dos-boot{position:fixed;inset:0;z-index:9999;background:#000;color:#aaaaaa;padding:1.2rem;" +
    'font:16px/1.4 ui-monospace,Consolas,"Courier New",monospace;white-space:pre-wrap}' +
    ':root[data-retro="1"] .dos-prompt,:root[data-retro="1"] .dos-boot{font-family:"IBM VGA",ui-monospace,monospace;font-size:16px}' +
    "@media (prefers-reduced-motion:reduce){.dos-cursor{animation:none}}";

  var reduce = function () {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  };
  var isRetro = function () {
    return document.documentElement.dataset.retro === "1";
  };

  function go(on) {
    try {
      localStorage.setItem("ruokis_retro", on ? "1" : "0");
    } catch (e) {}
    var p = new URLSearchParams(location.search);
    p.set("retro", on ? "1" : "0");
    location.href = location.pathname + "?" + p.toString() + location.hash;
  }

  function run(btn) {
    if (btn.dataset.busy) return;
    btn.dataset.busy = "1";
    var on = !isRetro();
    var cmd = on ? "RETRO" : "EXIT";
    if (reduce()) return go(on);
    var typed = btn.querySelector(".dos-typed");
    var i = 0;
    var timer = setInterval(function () {
      typed.textContent = cmd.slice(0, ++i);
      if (i < cmd.length) return;
      clearInterval(timer);
      setTimeout(function () {
        var boot = document.createElement("div");
        boot.className = "dos-boot";
        boot.setAttribute("role", "status");
        boot.textContent =
          "C:\\RUOKIS>" + cmd + "\n\n" + (on ? "Ladataan RUOKIS.EXE..." : "Palataan nykyaikaan...") + "\n";
        var cur = document.createElement("span");
        cur.className = "dos-cursor";
        cur.textContent = "_";
        boot.appendChild(cur);
        document.body.appendChild(boot);
        setTimeout(function () {
          go(on);
        }, 450);
      }, 150);
    }, 70);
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
      btn.setAttribute("aria-label", isRetro() ? "Palaa tavalliseen tilaan" : "Vaihda retrotilaan");
      btn.title = isRetro() ? "EXIT" : "RETRO";
      btn.innerHTML = 'C:\\RUOKIS&gt;<span class="dos-typed"></span><span class="dos-cursor" aria-hidden="true">_</span>';
      btn.addEventListener("click", function () {
        run(btn);
      });
      row.appendChild(btn);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
