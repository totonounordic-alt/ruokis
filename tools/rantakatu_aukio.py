"""Rantakadun aukio ja kangaskatos (Kokkola): piirrosten lähde. Ajo: python tools/rantakatu_aukio.py assets

Tekee tiedostot assets/rantakatu-talvi.svg ja assets/rantakatu-kesa.svg (ja graafisen iltaversion kokeiluja varten).
"""
import math, random, sys

def tree(A, x, y, h, color, seed, leaves=None):
    rnd = random.Random(seed)
    def branch(x1, y1, ang, ln, w, depth):
        x2 = x1 + ln * math.cos(ang); y2 = y1 - ln * math.sin(ang)
        A(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" stroke-width="{w:.2f}" stroke-linecap="round"/>')
        if depth == 0:
            return
        for d in (-1, 1):
            branch(x2, y2, ang + d * rnd.uniform(0.25, 0.55), ln * rnd.uniform(0.62, 0.78), w * 0.68, depth - 1)
        if rnd.random() < 0.5:
            branch(x2, y2, ang + rnd.uniform(-0.15, 0.15), ln * 0.7, w * 0.6, depth - 1)
    if leaves:
        A(f'<line x1="{x}" y1="{y}" x2="{x}" y2="{y-h*0.45}" stroke="{color}" stroke-width="3"/>')
        for i in range(9):
            cx = x + rnd.uniform(-h * 0.28, h * 0.28); cy = y - h * rnd.uniform(0.5, 0.95)
            A(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{h*rnd.uniform(0.14,0.2):.1f}" fill="{leaves[i%len(leaves)]}"/>')
        return
    branch(x, y, math.pi / 2, h * 0.38, 3.2, 5)

def lamp(A, x, y, h, glow, scale=1.0, lit=True):
    s = scale
    A(f'<rect x="{x-1.6*s:.1f}" y="{y-h:.1f}" width="{3.2*s:.1f}" height="{h:.1f}" fill="#2b2d33"/>')
    A(f'<rect x="{x-3.5*s:.1f}" y="{y-3*s:.1f}" width="{7*s:.1f}" height="{3*s:.1f}" fill="#2b2d33"/>')
    top = y - h
    A(f'<path d="M{x-16*s:.1f} {top+6*s:.1f} H{x+16*s:.1f}" stroke="#2b2d33" stroke-width="{2*s:.1f}" fill="none"/>')
    A(f'<path d="M{x-16*s:.1f} {top+6*s:.1f} V{top:.1f} M{x+16*s:.1f} {top+6*s:.1f} V{top:.1f}" stroke="#2b2d33" stroke-width="{2*s:.1f}"/>')
    for dx in (-16, 16):
        cx = x + dx * s
        if lit:
            A(f'<circle cx="{cx:.1f}" cy="{top-6*s:.1f}" r="{22*s:.1f}" fill="url(#glow)" opacity="{glow}"/>')
        A(f'<rect x="{cx-3.2*s:.1f}" y="{top-9*s:.1f}" width="{6.4*s:.1f}" height="{9*s:.1f}" rx="{1.2*s:.1f}" fill="{"#f6b340" if lit else "#c9ccd1"}"/>')
        A(f'<path d="M{cx-11*s:.1f} {top-9*s:.1f} Q{cx:.1f} {top-17*s:.1f} {cx+11*s:.1f} {top-9*s:.1f} Z" fill="{"#f9c75c" if lit else "#d8dbe0"}" stroke="#2b2d33" stroke-width="{0.8*s:.1f}"/>')

def scene(variant):
    winter = variant in ("talvi", "minimal")
    dusk = variant in ("talvi", "minimal")
    out = []; A = out.append
    A('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360" role="img" aria-label="Piirros: Rantakadun aukion kangaskatos, Kokkola">')
    sky = ("#4f6f99", "#8fa9c9", "#b9c9dd") if dusk else ("#4f97d6", "#9cc9ee", "#d6e9f7")
    A(f'''<defs>
 <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{sky[0]}"/><stop offset=".7" stop-color="{sky[1]}"/><stop offset="1" stop-color="{sky[2]}"/></linearGradient>
 <radialGradient id="glow"><stop offset="0" stop-color="#ffd27a" stop-opacity=".9"/><stop offset=".45" stop-color="#ffc35a" stop-opacity=".35"/><stop offset="1" stop-color="#ffc35a" stop-opacity="0"/></radialGradient>
 <linearGradient id="sail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{"#c6cfdb" if dusk else "#dfe5ec"}"/><stop offset=".55" stop-color="#f3f5f8"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
 <linearGradient id="under" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{"#a9b5c6" if dusk else "#c4ccd7"}"/><stop offset="1" stop-color="{"#d7dde6" if dusk else "#e6eaf0"}"/></linearGradient>
 <linearGradient id="pink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c3b5"/><stop offset="1" stop-color="#d9ac9c"/></linearGradient>
 <linearGradient id="lam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9ced6"/><stop offset="1" stop-color="#a9b0ba"/></linearGradient>
 <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{"#e3e8f0" if winter else "#b9b4ad"}"/><stop offset="1" stop-color="{"#cdd5e0" if winter else "#9f9a93"}"/></linearGradient>
 <linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f3156"/><stop offset="1" stop-color="#4d6a98"/></linearGradient>
 <linearGradient id="shop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe2a8"/><stop offset="1" stop-color="#f3b866"/></linearGradient>
</defs>''')
    A('<rect width="600" height="360" fill="url(#sky)"/>')
    if variant == "minimal":
        # Graafinen ilta: tasaiset värit, siluetit ja valot
        A('<rect width="600" height="360" fill="url(#night)"/>')
        A('<circle cx="96" cy="70" r="16" fill="#f6e7c1" opacity=".9"/>')
        for x, w, h in [(0, 70, 150), (64, 46, 112), (106, 58, 136), (160, 40, 96), (196, 70, 124), (300, 300, 110)]:
            A(f'<rect x="{x}" y="{300-h}" width="{w}" height="{h}" fill="#1c2840"/>')
        A('<rect x="300" y="160" width="190" height="30" fill="#24324d"/>')
        rnd = random.Random(2)
        for x0, w, h in [(0, 70, 150), (64, 46, 112), (106, 58, 136), (160, 40, 96), (196, 70, 124), (300, 300, 110)]:
            for yy in range(300 - h + 10, 290, 14):
                for xx in range(x0 + 6, x0 + w - 8, 12):
                    if rnd.random() < 0.45:
                        A(f'<rect x="{xx}" y="{yy}" width="6" height="7" fill="#f4c25e" opacity="{rnd.uniform(.6,1):.2f}"/>')
        A('<rect x="300" y="268" width="300" height="32" fill="#f0b45a" opacity=".85"/>')
        A('<rect x="0" y="300" width="600" height="60" fill="#dfe6f2"/>')
        A('<path d="M0 300 H600 V306 H0 Z" fill="#c4cfe2"/>')
    else:
        # Taustan kadunvarsi (Rantakatu jatkuu vasemmalla)
        for x, w, h, c in [(150, 40, 70, "#9aa6b5"), (185, 30, 92, "#b7a99b"), (212, 36, 64, "#c5c0b4"), (245, 22, 110, "#8c7d70")]:
            A(f'<rect x="{x}" y="{300-h}" width="{w}" height="{h}" fill="{c}" opacity=".9"/>')
            for yy in range(300 - h + 8, 292, 12):
                A(f'<rect x="{x+5}" y="{yy}" width="{w-10}" height="4" fill="{"#f7d58f" if dusk else "#e9eef3"}" opacity=".75"/>')
        # Vaaleanpunainen kulmatalo ja lamelliyläkerta (Mediakulma)
        A('<rect x="300" y="196" width="300" height="104" fill="url(#pink)"/>')
        A('<rect x="300" y="140" width="190" height="58" fill="url(#lam)"/>')
        for yy in range(144, 196, 5):
            A(f'<rect x="300" y="{yy}" width="190" height="1.4" fill="#8e96a1" opacity=".55"/>')
        A('<rect x="298" y="137" width="194" height="4" fill="#7d8592"/>')
        # Kyltit ilman tekstiä
        sign = "#e8f6d8" if dusk else "#ffffff"
        A(f'<rect x="306" y="150" width="54" height="5" rx="1" fill="{sign}" opacity=".95"/>')
        A(f'<rect x="372" y="146" width="26" height="22" rx="3" fill="{sign}" opacity=".7"/>')
        for i, yy in enumerate(range(150, 192, 8)):
            A(f'<rect x="{412 + (i%2)*34}" y="{yy}" width="{28 if i%2 else 30}" height="4" rx="1" fill="{sign}" opacity=".85"/>')
        # Ikkunat
        for x in range(306, 600, 26):
            for yy in (208, 238):
                if x < 490 and yy == 208:
                    continue
                A(f'<rect x="{x}" y="{yy}" width="18" height="18" fill="{"#e7d9b9" if dusk else "#8fa3b6"}" stroke="#fbf7f2" stroke-width="2"/>')
        for x in range(306, 490, 26):
            A(f'<rect x="{x}" y="208" width="18" height="18" fill="{"#e7d9b9" if dusk else "#8fa3b6"}" stroke="#fbf7f2" stroke-width="2"/>')
        # Katutason liikkeet
        A('<rect x="300" y="262" width="300" height="38" fill="#5b4f4c"/>')
        for x in range(306, 600, 34):
            A(f'<rect x="{x}" y="268" width="26" height="30" fill="{"url(#shop)" if dusk else "#7f97ab"}" opacity="{".95" if dusk else ".9"}"/>')
        A('<rect x="300" y="258" width="300" height="5" fill="#efe7e1"/>')
        # Vasemman reunan talo ja ulkoneva katos jouluvaloineen
        A('<rect x="0" y="30" width="54" height="270" fill="#e4e1da"/>')
        A('<rect x="54" y="30" width="6" height="270" fill="#c9c5bc"/>')
        A('<path d="M0 158 L118 168 L118 182 L0 176 Z" fill="#f1efea"/>')
        A('<path d="M0 176 L118 182 L118 186 L0 181 Z" fill="#8f918f"/>')
        if dusk:
            for i in range(34):
                x = 3 + i * 3.4; y = 158 + 10 * (x / 118)
                ln = 6 + (i * 7) % 9
                A(f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{x:.1f}" y2="{y+ln:.1f}" stroke="#ffe7a3" stroke-width=".8" stroke-dasharray="1.2 1.6" opacity=".95"/>')
            for x in (14, 44, 78):
                A(f'<rect x="{x}" y="{178 + x/118*4:.1f}" width="16" height="2.5" fill="#fff4cf"/>')
        A('<rect x="0" y="300" width="600" height="60" fill="url(#ground)"/>')
        # Ladut ja jäljet lumessa
        if winter:
            A('<path d="M60 360 Q200 320 420 318 M120 360 Q260 330 600 326" stroke="#c3ccd9" stroke-width="1.2" fill="none" opacity=".8"/>')
    # Graniittijalusta
    A('<path d="M346 296 L528 290 L532 314 L342 318 Z" fill="#6f7179"/>')
    A('<path d="M346 296 L528 290 L528 293 L346 299 Z" fill="#8a8c94"/>')
    if winter:
        A('<path d="M346 296 L528 290 L528 292 L346 298 Z" fill="#f5f7fb"/>')
    # Kangaskatos: kaksi kärkeä, satulapinta ja kaapeli
    L = (300, 92); R = (520, 172); Fa = (394, 296); Fb = (524, 292)
    A(f'<line x1="{L[0]}" y1="{L[1]}" x2="596" y2="150" stroke="#3a3f47" stroke-width="1.1"/>')
    A(f'<line x1="{L[0]+2}" y1="{L[1]+4}" x2="236" y2="300" stroke="#3a3f47" stroke-width="0.9"/>')
    # Kangas on satulapinta: vasen lohko näyttää varjoisaa alapintaa, oikea valoisaa yläpintaa.
    # Yläreuna notkahtaa kärkien välissä ja alareuna kaartuu ylös, jolloin katoksen alta näkee läpi.
    dip = (420, 191); apex = (458, 237)
    A(f'<path d="M{L[0]} {L[1]} Q365 171 {dip[0]} {dip[1]} L{apex[0]} {apex[1]} Q426 238 {Fa[0]} {Fa[1]} Q350 210 {L[0]} {L[1]} Z" fill="url(#under)"/>')
    A(f'<path d="M{dip[0]} {dip[1]} Q475 211 {R[0]} {R[1]} L{Fb[0]} {Fb[1]} Q491 236 {apex[0]} {apex[1]} Z" fill="url(#sail)"/>')
    A(f'<path d="M{L[0]} {L[1]} Q430 250 {R[0]} {R[1]} L{Fb[0]} {Fb[1]} Q458 180 {Fa[0]} {Fa[1]} Q350 210 {L[0]} {L[1]} Z" fill="none" stroke="#8e99a9" stroke-width="1.3" stroke-linejoin="round"/>')
    A(f'<path d="M{dip[0]} {dip[1]} L{apex[0]} {apex[1]}" stroke="#aeb8c5" stroke-width="1"/>')
    A(f'<circle cx="{R[0]}" cy="{R[1]}" r="1.8" fill="#6d7480"/><circle cx="{Fb[0]}" cy="{Fb[1]-1}" r="2.2" fill="#6d7480"/><circle cx="{Fa[0]}" cy="{Fa[1]-1}" r="2.2" fill="#6d7480"/>')
    # Pollarit
    for x in (360, 376, 522):
        A(f'<rect x="{x}" y="{304 if x < 500 else 300}" width="9" height="{22 if x < 500 else 18}" rx="3" fill="#7a7c84"/>')
        if winter:
            A(f'<rect x="{x}" y="{304 if x < 500 else 300}" width="9" height="3" rx="1.5" fill="#f5f7fb"/>')
    # Puut
    if variant != "minimal":
        trunk = "#3b3936"
        leaves = None if winter else ["#5d8f4e", "#6fa35c", "#4c7d43"]
        tree(A, 120, 304, 150, trunk, 3, leaves)
        tree(A, 560, 300, 130, trunk, 7, leaves)
        tree(A, 196, 300, 90, trunk, 11, leaves)
    # Lyhdyt
    glow = 0.95 if dusk else 0
    lit = dusk
    if variant == "minimal":
        lamp(A, 466, 292, 70, 0.95, 0.5, True)
        lamp(A, 262, 336, 160, 0.95, 1.15, True)
    else:
        lamp(A, 208, 300, 80, glow, 0.55, lit)
        lamp(A, 466, 292, 70, glow, 0.5, lit)
        lamp(A, 268, 336, 160, glow, 1.15, lit)
    # Ihmisiä
    if variant != "minimal":
        for x, c in [(452, "#2c3440"), (180, "#b4473a")]:
            A(f'<circle cx="{x}" cy="{282}" r="3" fill="#2b2d33"/><rect x="{x-3}" y="285" width="6" height="12" rx="2.4" fill="{c}"/><rect x="{x-2.4}" y="297" width="1.8" height="6" fill="#2b2d33"/><rect x="{x+0.6}" y="297" width="1.8" height="6" fill="#2b2d33"/>')
    if winter and variant != "minimal":
        # hiutaleita
        rnd = random.Random(5)
        for _ in range(70):
            A(f'<circle cx="{rnd.uniform(0,600):.1f}" cy="{rnd.uniform(0,300):.1f}" r="{rnd.uniform(0.6,1.5):.1f}" fill="#ffffff" opacity="{rnd.uniform(.4,.85):.2f}"/>')
    A('</svg>')
    return "\n".join(out) + "\n"

if __name__ == "__main__":
    outdir = sys.argv[1]
    for v in ("talvi", "kesa"):
        open(f"{outdir}/rantakatu-{v}.svg", "w").write(scene(v))
