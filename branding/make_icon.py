# Daily Rangoli's icon: an eight-point rangoli in marigold and pink powder with chalk lines and
# dots, on the red-oxide floor.
import cairosvg, math

BG = "#8E2F23"

def art(scale=1.0, mono=False, floor=True):
    s = scale
    X = lambda v: 512 + (v - 512) * s
    p = []
    if floor and not mono:
        p.append('<defs><radialGradient id="f" cx="0.5" cy="0.45" r="0.7"><stop offset="0" stop-color="#A83C2C"/><stop offset="1" stop-color="#6E2016"/></radialGradient></defs><rect width="1024" height="1024" fill="url(#f)"/>')
    R1, R2 = 330 * s, 150 * s
    pts = []
    for i in range(16):
        a = -math.pi / 2 + i * math.pi / 8
        r = R1 if i % 2 == 0 else R2 * 1.55
        pts.append((512 + math.cos(a) * r, 512 + math.sin(a) * r))
    star = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    inner = []
    for i in range(8):
        a = -math.pi / 2 + i * math.pi / 4 + math.pi / 8
        inner.append((512 + math.cos(a) * R2, 512 + math.sin(a) * R2))
    oct_ = " ".join(f"{x:.1f},{y:.1f}" for x, y in inner)
    chalk = "#FFF8EC"
    if mono:
        p.append(f'<polygon points="{star}" fill="none" stroke="#fff" stroke-width="{26 * s}" stroke-linejoin="round"/>')
        p.append(f'<polygon points="{oct_}" fill="#fff"/>')
        return "".join(p)
    p.append(f'<polygon points="{star}" fill="#F59E0B"/>')
    # alternate petals in pink
    for i in range(0, 16, 4):
        a, b, c = pts[i], pts[(i + 1) % 16], pts[(i - 1) % 16]
        p.append(f'<polygon points="{a[0]:.1f},{a[1]:.1f} {b[0]:.1f},{b[1]:.1f} 512,512 {c[0]:.1f},{c[1]:.1f}" fill="#EC4899"/>')
    p.append(f'<polygon points="{oct_}" fill="#FDE047"/>')
    p.append(f'<circle cx="512" cy="512" r="{60 * s}" fill="#16A34A"/>')
    p.append(f'<polygon points="{star}" fill="none" stroke="{chalk}" stroke-width="{16 * s}" stroke-linejoin="round"/>')
    p.append(f'<polygon points="{oct_}" fill="none" stroke="{chalk}" stroke-width="{12 * s}" stroke-linejoin="round"/>')
    for x, y in pts[::2]:
        p.append(f'<line x1="512" y1="512" x2="{x:.1f}" y2="{y:.1f}" stroke="{chalk}" stroke-width="{9 * s}" stroke-linecap="round" opacity="0.85"/>')
    for x, y in pts + inner:
        p.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{17 * s}" fill="{chalk}"/>')
    return "".join(p)

def svg(body, bg=None):
    b = f'<rect width="1024" height="1024" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{b}{body}</svg>'

files = {"icon.svg": svg(art(1.0), BG), "icon-fg.svg": svg(art(0.66, floor=False)), "icon-bg.svg": svg('<defs><radialGradient id="f" cx="0.5" cy="0.45" r="0.7"><stop offset="0" stop-color="#A83C2C"/><stop offset="1" stop-color="#6E2016"/></radialGradient></defs><rect width="1024" height="1024" fill="url(#f)"/>'), "icon-mono.svg": svg(art(0.66, mono=True, floor=False))}
for name, content in files.items():
    open(name, "w").write(content)
    cairosvg.svg2png(bytestring=content.encode(), write_to=name.replace(".svg", ".png"), output_width=1024, output_height=1024)
cairosvg.svg2png(bytestring=files["icon.svg"].encode(), write_to="play-icon-512.png", output_width=512, output_height=512)
print("ok")
