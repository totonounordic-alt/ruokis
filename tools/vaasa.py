"""Vaasan kuvitukset (SVG 600x360). Ajo: python tools/vaasa.py assets

A = Kauppatorin laidan talorivi, B = Esplanadin valopallot (talvi) / lehmuskuja (kesä),
C = rautatieasema. Tekee tiedostot vaasa-a.svg, vaasa-talvi.svg (B), vaasa-kesa.svg (B) ja vaasa-c.svg.
"""
import math
import random
import sys


def head(A, aria, sky):
    A(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360" role="img" aria-label="{aria}">')
    A(f'''<defs>
 <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">{"".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in sky)}</linearGradient>
 <radialGradient id="glow"><stop offset="0" stop-color="#ffe08a" stop-opacity=".95"/><stop offset=".4" stop-color="#ffcf5a" stop-opacity=".4"/><stop offset="1" stop-color="#ffcf5a" stop-opacity="0"/></radialGradient>
 <radialGradient id="glowW"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".35" stop-color="#e6f2ff" stop-opacity=".35"/><stop offset="1" stop-color="#e6f2ff" stop-opacity="0"/></radialGradient>
 <linearGradient id="snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef2f7"/><stop offset="1" stop-color="#d6dde8"/></linearGradient>
 <linearGradient id="win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3a3"/><stop offset="1" stop-color="#f2b55c"/></linearGradient>
</defs>''')
    A('<rect width="600" height="360" fill="url(#sky)"/>')


def branches(A, x, y, h, color, seed, width=3.0, depth=5):
    rnd = random.Random(seed)

    def br(x1, y1, ang, ln, w, d):
        x2 = x1 + ln * math.cos(ang)
        y2 = y1 - ln * math.sin(ang)
        A(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" stroke-width="{w:.2f}" stroke-linecap="round"/>')
        if d:
            for s in (-1, 1):
                br(x2, y2, ang + s * rnd.uniform(0.25, 0.6), ln * rnd.uniform(0.62, 0.8), w * 0.66, d - 1)
    br(x, y, math.pi / 2, h * 0.4, width, depth)


def light_ball(A, cx, cy, r, gold=True, seed=0):
    rnd = random.Random(seed)
    A(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r*2.6:.1f}" fill="url(#{"glow" if gold else "glowW"})"/>')
    col = "#ffe9a8" if gold else "#f4f7fb"
    A(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="none" stroke="{col}" stroke-width="{max(r*0.12,0.8):.1f}" opacity=".95"/>')
    for k in (0.45, 0.85):
        A(f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{r*k:.1f}" ry="{r:.1f}" fill="none" stroke="{col}" stroke-width="{max(r*0.09,0.6):.1f}" opacity=".8"/>')
    for _ in range(int(r * 1.6)):
        a = rnd.uniform(0, 2 * math.pi); d = rnd.uniform(0, r)
        A(f'<circle cx="{cx + d*math.cos(a):.1f}" cy="{cy + d*math.sin(a):.1f}" r="{max(r*0.07,0.5):.1f}" fill="#fff6d6"/>')


def scene_a():
    """Kauppatorin laidan talorivi talvi-iltapäivänä."""
    out = []; A = out.append
    head(A, "Piirros: Vaasan kauppatorin laidan talorivi", [(0, "#6f7f99"), (.55, "#c9b9b5"), (1, "#f0d2b5")])
    for x, y, w in [(60, 60, 120), (300, 40, 160), (480, 90, 90)]:
        A(f'<ellipse cx="{x}" cy="{y}" rx="{w}" ry="14" fill="#8e9bb0" opacity=".45"/>')
    # Vasemman reunan moderni toimistotalo
    A('<rect x="0" y="150" width="120" height="160" fill="#8b8f94"/>')
    for yy in range(160, 300, 16):
        for xx in range(6, 116, 14):
            A(f'<rect x="{xx}" y="{yy}" width="9" height="9" fill="#5f646b"/>')
    # Okrankeltainen talo päätykolmiolla
    A('<rect x="118" y="168" width="112" height="142" fill="#d8a066"/>')
    A('<path d="M118 168 L230 168 L230 160 L118 160 Z" fill="#c38b55"/>')
    A('<path d="M140 160 L174 138 L208 160 Z" fill="#d8a066" stroke="#b07d4b" stroke-width="1.5"/>')
    A('<path d="M112 160 L236 160 L224 146 L124 146 Z" fill="#e4e9ef"/>')
    for yy in (182, 212, 242, 272):
        for xx in range(128, 222, 18):
            A(f'<rect x="{xx}" y="{yy}" width="9" height="16" fill="#f3e7d4" stroke="#a87545" stroke-width="1"/>')
    # Valkoinen uusklassinen talo keskellä (päätykolmio, pilasterit)
    A('<rect x="230" y="150" width="190" height="160" fill="#f3efe7"/>')
    A('<path d="M224 150 L426 150 L408 130 L242 130 Z" fill="#e7ecf2"/>')
    A('<path d="M282 150 L325 116 L368 150 Z" fill="#f3efe7" stroke="#c7bfb2" stroke-width="1.6"/>')
    A('<circle cx="325" cy="138" r="5" fill="#d6cfc3"/>')
    for x in (236, 282, 368, 414):
        A(f'<rect x="{x-2}" y="152" width="4" height="150" fill="#e2dbd0"/>')
    for yy in (160, 192, 224, 256):
        for xx in range(244, 414, 17):
            if 276 < xx < 284 or 360 < xx < 370:
                continue
            A(f'<rect x="{xx}" y="{yy}" width="9" height="18" fill="#c9d4df" stroke="#d9d2c6" stroke-width="1"/>')
    A('<rect x="230" y="286" width="190" height="24" fill="#e8e2d8"/>')
    # Vaaleanpunertava kivitalo oikealla
    A('<rect x="420" y="140" width="180" height="170" fill="#c9b2a6"/>')
    A('<path d="M414 140 L600 140 L600 124 L428 124 Z" fill="#e6ebf1"/>')
    for yy in (152, 184, 216, 248):
        for xx in range(430, 600, 20):
            A(f'<rect x="{xx}" y="{yy}" width="10" height="18" fill="#b8c3cf" stroke="#ad968b" stroke-width="1"/>')
    for xx in range(426, 600, 34):
        A(f'<rect x="{xx}" y="282" width="26" height="28" fill="url(#win)"/>')
    # Liput katoilla
    for x, y in [(325, 116), (540, 124)]:
        A(f'<line x1="{x}" y1="{y}" x2="{x}" y2="{y-34}" stroke="#d6dbe2" stroke-width="1.4"/>')
        A(f'<path d="M{x} {y-34} q10 2 18 8 q-8 4 -18 6 Z" fill="#f5f7fa"/>')
    # Lumi ja tori, puut, jouluvalonauha
    A('<rect x="0" y="306" width="600" height="54" fill="url(#snow)"/>')
    A('<rect x="0" y="316" width="600" height="10" fill="#7f8792" opacity=".55"/>')
    for x in (150, 205, 470):
        branches(A, x, 310, 120, "#3b3a38", x)
    A('<path d="M0 238 Q150 250 300 236 T600 238" fill="none" stroke="#6b6f76" stroke-width=".8"/>')
    for i in range(60):
        x = i * 10 + 3
        y = 238 + 6 * math.sin(i / 3) + 4
        A(f'<circle cx="{x}" cy="{y:.1f}" r="1.3" fill="#fff0b8"/>')
    # Vaaleanpunainen kaupunkibussi (ilman logoja)
    A('<rect x="300" y="276" width="150" height="40" rx="5" fill="#c43d7a"/>')
    A('<rect x="300" y="276" width="150" height="6" rx="3" fill="#e9edf2"/>')
    for xx in range(306, 446, 18):
        A(f'<rect x="{xx}" y="285" width="14" height="13" fill="#2c3440"/>')
    A('<circle cx="326" cy="318" r="6" fill="#222"/><circle cx="424" cy="318" r="6" fill="#222"/>')
    A('<circle cx="356" cy="304" r="5" fill="#f2c6dc" opacity=".8"/>')
    A('</svg>')
    return "\n".join(out) + "\n"


def scene_b(winter=True):
    """Esplanadi: puukuja ja valopallot (talvi-ilta) tai vehreä lehmuskuja (kesä)."""
    out = []; A = out.append
    sky = [(0, "#0d1a33"), (.7, "#1c2f52"), (1, "#2a4068")] if winter else [(0, "#4f9ad8"), (.7, "#9fcbee"), (1, "#d4e8f7")]
    head(A, "Piirros: Vaasan esplanadi", sky)
    vx, vy = 360, 214  # pakopiste
    # Taustan talot ja pakopisteen matala rakennus
    bld = [(0, 120, 150, 230, "#1b2438" if winter else "#8b8f96"), (470, 90, 130, 230, "#232c44" if winter else "#b9a79c"),
           (520, 150, 80, 230, "#2c3550" if winter else "#a8b0b9")]
    for x, y, w, b, c in bld:
        A(f'<rect x="{x}" y="{y}" width="{w}" height="{b-y}" fill="{c}"/>')
        for yy in range(y + 10, b - 8, 14):
            for xx in range(x + 6, x + w - 8, 12):
                if random.Random(xx * yy).random() < (0.55 if winter else 0.9):
                    A(f'<rect x="{xx}" y="{yy}" width="6" height="7" fill="{"#f3c76a" if winter else "#dfe7ef"}" opacity="{".9" if winter else ".8"}"/>')
    if winter:
        A('<rect x="470" y="96" width="130" height="3" fill="#ff5f8a" opacity=".8"/>')
    A(f'<rect x="{vx-30}" y="{vy-18}" width="60" height="22" fill="{"#e9d9b4" if winter else "#efe3c6"}"/>')
    A(f'<path d="M{vx-36} {vy-18} L{vx} {vy-30} L{vx+36} {vy-18} Z" fill="{"#8a8f98" if winter else "#9aa1aa"}"/>')
    # Maa: kivetty kävelykatu suppenee pakopisteeseen
    ground = "#3a3f4a" if winter else "#b9b3aa"
    A(f'<path d="M0 360 L0 {vy+10} L600 {vy+10} L600 360 Z" fill="{ground}"/>')
    A(f'<path d="M150 360 L{vx-8} {vy+4} L{vx+8} {vy+4} L470 360 Z" fill="{"#5a5f69" if winter else "#d3cdc3"}"/>')
    for i in range(1, 14):
        t = (i / 14) ** 1.7
        y = vy + 4 + (360 - vy - 4) * t
        xl = vx - 8 + (150 - vx + 8) * t; xr = vx + 8 + (470 - vx - 8) * t
        A(f'<line x1="{xl:.1f}" y1="{y:.1f}" x2="{xr:.1f}" y2="{y:.1f}" stroke="{"#4a4f59" if winter else "#c2bcb2"}" stroke-width="{0.5+t:.1f}"/>')
    if winter:
        A(f'<path d="M0 360 L0 300 Q120 296 150 360 Z" fill="#cfd8e4" opacity=".5"/>')
    # Puurivit molemmin puolin, kauempana pienempiä
    trunk = "#2a2622" if winter else "#4a3c30"
    for side in (-1, 1):
        for i in range(9):
            t = 1 - i / 9
            x = vx + side * (30 + 230 * t ** 1.4) - (60 if side > 0 else 0) * t
            base = vy + 8 + 140 * t ** 1.4
            h = 30 + 230 * t ** 1.3
            w = 1.2 + 6 * t
            A(f'<rect x="{x - w/2:.1f}" y="{base - h*0.45:.1f}" width="{w:.1f}" height="{h*0.45:.1f}" fill="{trunk}"/>')
            if winter:
                branches(A, x, base - h * 0.4, h * 0.9, "#2c2824", i * 7 + side, width=w * 0.5, depth=4)
            else:
                rnd = random.Random(i * 11 + side)
                for k in range(7):
                    A(f'<circle cx="{x + rnd.uniform(-h*.22, h*.22):.1f}" cy="{base - h*rnd.uniform(.5,.95):.1f}" r="{h*rnd.uniform(.12,.18):.1f}" fill="{["#4f7d43","#5f9050","#6ea35c"][k%3]}"/>')
    if winter:
        rnd = random.Random(9)
        for i in range(26):
            t = rnd.uniform(0.05, 1)
            side = rnd.choice((-1, 1))
            x = vx + side * (20 + 200 * t ** 1.3) + rnd.uniform(-30, 30) * t
            y = vy - 20 - 150 * t ** 1.2 + rnd.uniform(-20, 30) * t
            light_ball(A, x, y, 3 + 13 * t, gold=rnd.random() > 0.18, seed=i)
        # pyöriä ja ihmisiä
        for x in (430, 448):
            A(f'<g fill="none" stroke="#1a1d24" stroke-width="1.6"><circle cx="{x}" cy="300" r="7"/><circle cx="{x+16}" cy="300" r="7"/><path d="M{x} 300 L{x+8} 290 L{x+16} 300 M{x+8} 290 L{x+11} 285"/></g>')
    for x, c in [(330, "#7a2e3a"), (346, "#26324a")]:
        A(f'<circle cx="{x}" cy="{vy+10}" r="2.4" fill="#141720"/><rect x="{x-2.4}" y="{vy+12}" width="4.8" height="9" rx="2" fill="{c}"/>')
    A('</svg>')
    return "\n".join(out) + "\n"


def scene_c():
    """Rautatieasema: keltainen puinen asemarakennus talviyönä."""
    out = []; A = out.append
    head(A, "Piirros: Vaasan rautatieasema", [(0, "#060a14"), (.8, "#0f1a2e"), (1, "#1a2840")])
    A('<circle cx="390" cy="96" r="13" fill="#f7f3e3"/><circle cx="390" cy="96" r="34" fill="url(#glowW)" opacity=".7"/>')
    # Asemarakennus: pitkä matala runko, keskipääty, oikealla siipi
    A('<path d="M150 214 L180 186 L520 186 L560 214 Z" fill="#4a4f58"/>')
    A('<path d="M150 214 L180 186 L520 186 L560 214 Z" fill="#f3f6fa" opacity=".35"/>')
    for x in (230, 300, 420, 480):
        A(f'<rect x="{x}" y="174" width="8" height="16" fill="#3a3f47"/>')
    A('<rect x="156" y="214" width="400" height="88" fill="#efd99a"/>')
    A('<rect x="156" y="214" width="400" height="6" fill="#f6e7b8"/>')
    for yy in range(224, 300, 5):
        A(f'<rect x="156" y="{yy}" width="400" height=".8" fill="#d8bf7c" opacity=".7"/>')
    A('<path d="M300 214 L340 192 L380 214 Z" fill="#efd99a" stroke="#c9b277" stroke-width="1.4"/>')
    A('<path d="M334 206 L340 200 L346 206 Z" fill="#fff6d6"/>')
    A('<rect x="156" y="292" width="400" height="10" fill="#c9b277"/>')
    for x in (176, 216, 256, 400, 440, 480, 520):
        A('<rect x="{0}" y="236" width="20" height="34" fill="#cbd5e1" stroke="#9aa3ad" stroke-width="2"/>'.format(x))
        A(f'<rect x="{x+9}" y="236" width="2" height="34" fill="#9aa3ad"/>')
    # Keskiovi punaisena
    A('<path d="M316 238 L340 226 L364 238 Z" fill="#efd99a" stroke="#c9b277" stroke-width="1.2"/>')
    A('<rect x="322" y="240" width="36" height="52" fill="#a8322c"/><rect x="339" y="240" width="2" height="52" fill="#7c221e"/>')
    A('<rect x="326" y="244" width="12" height="16" fill="#f6dfa2"/><rect x="342" y="244" width="12" height="16" fill="#f6dfa2"/>')
    A('<circle cx="340" cy="230" r="14" fill="url(#glow)"/>')
    for i in range(3):
        A(f'<rect x="{312 + i*4}" y="{292 + i*3}" width="{56 - i*8}" height="3" fill="#b8a46f"/>')
    # Oikea siipi ja kello
    A('<path d="M556 214 L578 196 L600 196 L600 214 Z" fill="#4a4f58"/><rect x="556" y="214" width="44" height="88" fill="#ead391"/>')
    A('<circle cx="586" cy="226" r="5" fill="#f8f8f2" stroke="#7a7f88"/>')
    # Lumi, tie, lyhty valoköynnöksellä
    A('<rect x="0" y="302" width="600" height="58" fill="url(#snow)"/>')
    A('<rect x="0" y="318" width="600" height="16" fill="#2b2f37"/>')
    A('<rect x="0" y="325" width="600" height="1.2" fill="#e8ecf2" opacity=".5"/>')
    A('<rect x="128" y="120" width="4" height="200" fill="#5a5f68"/>')
    A('<circle cx="130" cy="118" r="44" fill="url(#glowW)"/><rect x="122" y="114" width="16" height="5" rx="2" fill="#ffffff"/>')
    for k in range(10):
        y = 132 + k * 6
        w = 8 + 4 * math.sin(k / 9 * math.pi)
        A(f'<ellipse cx="130" cy="{y}" rx="{w:.1f}" ry="2" fill="none" stroke="#f4f8ff" stroke-width=".9" stroke-dasharray="1 1.4"/>')
    # Polkupyöräilijä
    A('<g fill="none" stroke="#141720" stroke-width="1.6"><circle cx="262" cy="300" r="7"/><circle cx="282" cy="300" r="7"/><path d="M262 300 L271 290 L282 300 M271 290 L274 284"/></g>')
    A('<circle cx="272" cy="279" r="2.6" fill="#141720"/><path d="M272 282 L272 290" stroke="#d6476a" stroke-width="3"/>')
    A('</svg>')
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    outdir = sys.argv[1]
    for name, svg in [("vaasa-a", scene_a()), ("vaasa-talvi", scene_b(True)), ("vaasa-kesa", scene_b(False)), ("vaasa-c", scene_c())]:
        open(f"{outdir}/{name}.svg", "w").write(svg)
