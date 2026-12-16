import math, random, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/assets_out'
os.makedirs(OUT, exist_ok=True)

W = 480
S = 2
N = W * S
C = N // 2
rng = random.Random(7)
nrng = np.random.default_rng(7)

ORB = '/home/claude/fonts/Orbitron.ttf'
RAJ = '/home/claude/fonts/Rajdhani-Bold.ttf'


def F(path, size, wght=None, scale=S):
    f = ImageFont.truetype(path, int(size * scale))
    if wght:
        try:
            f.set_variation_by_axes([wght])
        except Exception:
            pass
    return f


def P(pts, k=S):
    return [(x * k, y * k) for x, y in pts]


def blur_img(img, r):
    return img.filter(ImageFilter.GaussianBlur(r))


def neon(base, fn, blur=3, gain=1.5, crisp=True):
    L = Image.new('RGB', base.size, (0, 0, 0))
    d = ImageDraw.Draw(L)
    fn(d)
    g = blur_img(L, blur * S).point(lambda v: min(255, int(v * gain)))
    base = ImageChops.screen(base, g)
    if crisp:
        base = ImageChops.screen(base, L)
    return base


def fill_poly(base, pts, color, alpha=0.88):
    m = Image.new('L', base.size, 0)
    ImageDraw.Draw(m).polygon(P(pts), fill=int(255 * alpha))
    solid = Image.new('RGB', base.size, color)
    return Image.composite(solid, base, m)


def fill_round(base, box, rad, color, alpha=0.88):
    m = Image.new('L', base.size, 0)
    x1, y1, x2, y2 = box
    ImageDraw.Draw(m).rounded_rectangle([x1 * S, y1 * S, x2 * S, y2 * S], radius=rad * S, fill=int(255 * alpha))
    solid = Image.new('RGB', base.size, color)
    return Image.composite(solid, base, m)


def text_neon(base, x, y, txt, font, color, glow=3, anchor='mm'):
    def fn(d):
        d.text((x * S, y * S), txt, font=font, fill=color, anchor=anchor)
    return neon(base, fn, blur=glow, gain=1.2)


def text_plain(base, x, y, txt, font, color, anchor='mm'):
    d = ImageDraw.Draw(base)
    d.text((x * S, y * S), txt, font=font, fill=color, anchor=anchor)
    return base


def gradient_text(base, x, y, txt, font, c1, c2, glow=5, anchor='mm'):
    m = Image.new('L', base.size, 0)
    ImageDraw.Draw(m).text((x * S, y * S), txt, font=font, fill=255, anchor=anchor)
    bbox = m.getbbox()
    if not bbox:
        return base
    x0, y0, x1, y1 = bbox
    xs = np.linspace(0, 1, N, dtype=np.float32)[None, :, None]
    ys = np.linspace(0, 1, N, dtype=np.float32)[:, None, None]
    t = np.clip(((xs - x0 / N) / max(1e-3, (x1 - x0) / N)) * 0.6 + ((ys - y0 / N) / max(1e-3, (y1 - y0) / N)) * 0.4, 0, 1)
    arr = np.array(c1, np.float32) * (1 - t) + np.array(c2, np.float32) * t
    arr = np.broadcast_to(arr, (N, N, 3))
    grad = Image.fromarray(arr.astype(np.uint8))
    black = Image.new('RGB', base.size, (0, 0, 0))
    txt_img = Image.composite(grad, black, m)
    g = blur_img(txt_img, glow * S).point(lambda v: min(255, int(v * 1.3)))
    base = ImageChops.screen(base, g)
    base = Image.composite(grad, base, m)
    return base


# ---------------------------------------------------------------- background

def add_planet(img, cx, cy, r):
    a = np.asarray(img).astype(np.float32)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    dx = xx - cx * S
    dy = yy - cy * S
    rr = r * S
    dist = np.hypot(dx, dy) / rr
    inside = dist < 1
    nz = np.sqrt(np.clip(1 - dist ** 2, 0, 1))
    nx = dx / rr
    ny = dy / rr
    L = np.array([0.65, -0.55, 0.52], np.float32)
    L /= np.linalg.norm(L)
    lam = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    tex = np.zeros((N, N), np.float32)
    for sc, amp in ((8, 1.0), (24, 0.5), (64, 0.25)):
        n = nrng.random((N // sc + 1, N // sc + 1)).astype(np.float32)
        n = np.array(Image.fromarray((n * 255).astype(np.uint8)).resize((N, N), Image.BICUBIC)).astype(np.float32) / 255.0
        tex += (n - 0.5) * amp
    base = np.array([48, 56, 86], np.float32)
    colp = base[None, None, :] * (0.16 + 1.0 * lam[..., None] ** 0.9) * (1 + 0.3 * tex[..., None])
    rim = (1 - nz) ** 3
    colp += rim[..., None] * np.array([60, 140, 255], np.float32) * 0.9 * (0.25 + lam[..., None])
    edge = np.clip((1 - dist) * rr / 1.5, 0, 1)
    m = (edge * inside)[..., None]
    a = a * (1 - m) + colp * m
    halo = np.exp(-np.clip(dist - 1, 0, None) * 12) * (dist >= 1)
    a += halo[..., None] * np.array([30, 80, 190], np.float32) * 0.45
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def add_asteroid(img, cx, cy, r, seed):
    rg = random.Random(seed)
    pts = []
    n = 9
    for i in range(n):
        ang = i / n * 2 * math.pi
        rad = r * (0.78 + rg.random() * 0.4)
        pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
    d = ImageDraw.Draw(img)
    d.polygon(P(pts), fill=(30, 26, 44))
    inner = [(cx + (x - cx) * 0.78 - r * 0.12, cy + (y - cy) * 0.78 - r * 0.12) for x, y in pts]
    d.polygon(P(inner), fill=(46, 40, 66))
    # lit edges (upper-left)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        mx, my = (x1 + x2) / 2 - cx, (y1 + y2) / 2 - cy
        if mx + my < 0:
            d.line(P([(x1, y1), (x2, y2)]), fill=(120, 105, 170), width=S)
    for k in range(2):
        a = rg.random() * 2 * math.pi
        rr = r * 0.4 * rg.random()
        px, py = cx + math.cos(a) * rr, cy + math.sin(a) * rr
        d.ellipse(P([(px - r * 0.14, py - r * 0.14), (px + r * 0.14, py + r * 0.14)]), fill=(24, 20, 36))
    return img


def space():
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    d = np.hypot(xx - C, yy - C * 1.05) / C
    t = np.clip(d, 0, 1.2)[..., None]
    col = np.array([7, 13, 42], np.float32) * (1 - t) + np.array([1, 2, 10], np.float32) * t

    def blob(cx, cy, r, color, amt):
        nonlocal col
        g = np.exp(-(((xx - cx * S) ** 2 + (yy - cy * S) ** 2) / (2 * (r * S) ** 2)))[..., None]
        col = col + g * np.array(color, np.float32) * amt

    blob(405, 405, 110, (110, 40, 200), 0.55)
    blob(95, 165, 100, (20, 60, 170), 0.35)
    blob(250, 330, 160, (30, 30, 110), 0.25)
    blob(335, 115, 90, (40, 20, 110), 0.25)
    n = nrng.random((N // 16 + 1, N // 16 + 1)).astype(np.float32)
    n = np.array(Image.fromarray((n * 255).astype(np.uint8)).resize((N, N), Image.BICUBIC).filter(ImageFilter.GaussianBlur(10 * S))).astype(np.float32) / 255.0
    col += ((n - 0.5)[..., None]) * np.array([30, 20, 60], np.float32) * 0.8
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(img)
    bright = []
    for i in range(260):
        ang = rng.random() * 2 * math.pi
        rr = math.sqrt(rng.random()) * 232
        x = 240 + math.cos(ang) * rr
        y = 240 + math.sin(ang) * rr
        b = rng.choice([90, 130, 170, 220, 255])
        tint = rng.choice([(1, 1, 1), (0.8, 0.9, 1), (1, 0.9, 0.8)])
        s = rng.choice([0.5, 0.5, 0.7, 1.0])
        c = tuple(int(b * k) for k in tint)
        dr.ellipse(P([(x - s, y - s), (x + s, y + s)]), fill=c)
        if b == 255 and s == 1.0:
            bright.append((x, y))
    for x, y in bright[:8]:
        dr.line(P([(x - 4, y), (x + 4, y)]), fill=(150, 190, 255), width=1)
        dr.line(P([(x, y - 4), (x, y + 4)]), fill=(150, 190, 255), width=1)
    img = add_planet(img, 30, 525, 190)
    for (x, y, r, sd) in ((52, 292, 17, 1), (418, 428, 20, 2), (446, 400, 9, 3), (372, 446, 8, 4), (112, 418, 7, 5)):
        img = add_asteroid(img, x, y, r, sd)
    return img


def ring_frame(base):
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    dx = xx - C
    dy = yy - C
    d = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)
    t = (0.5 + 0.5 * np.cos(ang - math.radians(60)))[..., None]
    c1 = np.array([60, 210, 255], np.float32)
    c2 = np.array([170, 70, 255], np.float32)
    col = c1 * t + c2 * (1 - t)

    def band(R, hw):
        return np.clip(1 - np.abs(d - R * S) / (hw * S), 0, 1)[..., None]

    ring = band(235.0, 2.4) * col
    inner = band(228.5, 1.0) * col * 0.55
    layer = np.clip(ring + inner, 0, 255).astype(np.uint8)
    layer_img = Image.fromarray(layer)
    glow = blur_img(layer_img, 4 * S).point(lambda v: min(255, int(v * 1.8)))
    base = ImageChops.screen(base, glow)
    base = ImageChops.screen(base, layer_img)
    # black outside the disc
    m = Image.new('L', base.size, 0)
    ImageDraw.Draw(m).ellipse([C - 240 * S, C - 240 * S, C + 240 * S, C + 240 * S], fill=255)
    return Image.composite(base, Image.new('RGB', base.size, (0, 0, 0)), m)


def finish(img, name):
    img.resize((W, W), Image.LANCZOS).save(os.path.join(OUT, name), optimize=True)


# ---------------------------------------------------------------- HUD pieces

def heart_pts(cx, cy, s):
    pts = []
    for i in range(60):
        t = i / 60 * 2 * math.pi
        x = 16 * math.sin(t) ** 3
        y = -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))
        pts.append((cx + x * s / 16, cy + y * s / 16))
    return pts


def chamfer(x1, y1, x2, y2, c, corners=(1, 1, 1, 1)):
    tl, tr, br, bl = corners
    pts = []
    pts += [(x1 + c, y1), (x2 - (c if tr else 0), y1)] if tl else [(x1, y1), (x2 - (c if tr else 0), y1)]
    if tr:
        pts.append((x2, y1 + c))
    pts += [(x2, y2 - (c if br else 0))]
    if br:
        pts.append((x2 - c, y2))
    pts += [(x1 + (c if bl else 0), y2)]
    if bl:
        pts.append((x1, y2 - c))
    if tl:
        pts.append((x1, y1 + c))
    return pts


def hud_panel(base, pts, col=(70, 170, 255)):
    base = fill_poly(base, pts, (6, 14, 40), 0.86)
    closed = P(pts) + [P(pts)[0]]

    def fn(d):
        d.line(closed, fill=col, width=int(2 * S), joint='curve')
    return neon(base, fn, blur=3, gain=1.3)


def arrow(base, ang_deg, direction):
    a = math.radians(ang_deg)
    R = 205
    px, py = 240 + math.cos(a) * R, 240 + math.sin(a) * R
    tx, ty = -math.sin(a) * direction, math.cos(a) * direction
    nx, ny = math.cos(a), math.sin(a)
    tip = (px + tx * 17, py + ty * 17)
    b1 = (px + nx * 11 - tx * 2, py + ny * 11 - ty * 2)
    b2 = (px - nx * 11 - tx * 2, py - ny * 11 - ty * 2)
    tail1 = (px - tx * 20, py - ty * 20)

    def fn(d):
        d.line(P([tail1, (px - tx * 2, py - ty * 2)]), fill=(255, 205, 40), width=int(5 * S))
        d.polygon(P([tip, b1, b2]), fill=(255, 200, 40))
    return neon(base, fn, blur=4, gain=1.2)


def game_bg():
    base = space()
    base = ring_frame(base)

    # orbit track
    def track(d):
        pts = []
        for a in np.linspace(36, 144, 60):
            r = math.radians(a)
            pts.append((240 + math.cos(r) * 205, 240 + math.sin(r) * 205))
        d.line(P(pts), fill=(35, 100, 190), width=S)
    base = neon(base, track, blur=3, gain=0.9)
    base = arrow(base, 152, +1)
    base = arrow(base, 28, -1)

    # score panel
    score_pts = [(196, 22), (284, 22), (322, 48), (302, 76), (178, 76), (158, 48)]
    base = hud_panel(base, score_pts, (90, 190, 255))
    base = text_plain(base, 240, 34, 'SCORE', F(RAJ, 15), (120, 205, 255))

    # lives panel
    lives = chamfer(112, 56, 184, 100, 9, (1, 0, 1, 0))
    base = hud_panel(base, lives, (255, 110, 130))
    hp = heart_pts(130, 78, 15)
    base = neon(base, lambda d: d.polygon(P(hp), fill=(255, 40, 60)), blur=3, gain=1.0)
    hl = heart_pts(127, 74, 5)
    ImageDraw.Draw(base).polygon(P(hl), fill=(255, 150, 160))

    # level panel
    level = chamfer(296, 56, 368, 100, 9, (0, 1, 0, 1))
    base = hud_panel(base, level, (255, 220, 80))
    base = text_plain(base, 332, 68, 'LEVEL', F(RAJ, 14), (150, 215, 255))

    # pause button
    cx, cy, r = 388, 96, 17

    def pb(d):
        d.ellipse(P([(cx - r, cy - r), (cx + r, cy + r)]), outline=(70, 190, 255), width=int(2.5 * S))
    base = fill_poly(base, [(cx - r, cy - r), (cx + r, cy - r), (cx + r, cy + r), (cx - r, cy + r)], (0, 0, 0), 0.0)
    m = Image.new('L', base.size, 0)
    ImageDraw.Draw(m).ellipse(P([(cx - r, cy - r), (cx + r, cy + r)]), fill=210)
    base = Image.composite(Image.new('RGB', base.size, (6, 14, 40)), base, m)
    base = neon(base, pb, blur=3, gain=1.3)
    d = ImageDraw.Draw(base)
    d.rounded_rectangle(P([(cx - 7, cy - 8), (cx - 2.5, cy + 8)]), radius=S, fill=(220, 245, 255))
    d.rounded_rectangle(P([(cx + 2.5, cy - 8), (cx + 7, cy + 8)]), radius=S, fill=(220, 245, 255))
    return base


# ---------------------------------------------------------------- overlays

def capsule(base, box, col, fill=(8, 16, 42), width=2.5, alpha=0.9):
    base = fill_round(base, box, (box[3] - box[1]) / 2, fill, alpha)
    x1, y1, x2, y2 = box

    def fn(d):
        d.rounded_rectangle([x1 * S, y1 * S, x2 * S, y2 * S], radius=(y2 - y1) / 2 * S, outline=col, width=int(width * S))
    return neon(base, fn, blur=4, gain=1.3)


def panel_value(base, box, label, col=(90, 190, 255)):
    base = capsule(base, box, col, width=2)
    x1, y1, x2, y2 = box
    base = text_plain(base, (x1 + x2) / 2, y1 + 13, label, F(RAJ, 14), (130, 210, 255))
    return base


def menu_img():
    base = ring_frame(space())
    base = gradient_text(base, 240, 100, 'ORBITAL', F(ORB, 50, 800), (110, 235, 255), (150, 120, 255), glow=5)
    base = gradient_text(base, 240, 156, 'BLASTER', F(ORB, 50, 800), (255, 190, 70), (255, 80, 150), glow=5)
    base = panel_value(base, (140, 200, 340, 260), 'BEST SCORE')
    base = capsule(base, (120, 280, 360, 344), (80, 240, 190), width=3)
    base = text_neon(base, 240, 312, 'START', F(ORB, 30, 800), (210, 255, 240), glow=3)
    base = text_plain(base, 240, 388, 'TURN CROWN TO MOVE', F(RAJ, 18), (110, 170, 230))
    return base


def pause_img():
    base = ring_frame(space())
    base = text_neon(base, 240, 135, 'PAUSED', F(ORB, 38, 800), (220, 245, 255), glow=4)
    items = [
        (185, 'RESUME', (60, 235, 140)),
        (253, 'MAIN MENU', (80, 170, 255)),
        (321, 'EXIT GAME', (255, 80, 120)),
    ]
    for y, label, col in items:
        base = capsule(base, (90, y, 390, y + 56), col, width=3)
        base = text_neon(base, 240, y + 28, label, F(ORB, 22, 700), (235, 248, 255), glow=3)
    return base


def over_img(victory=False):
    base = ring_frame(space())
    if victory:
        base = gradient_text(base, 240, 118, 'VICTORY!', F(ORB, 40, 900), (120, 255, 150), (255, 215, 70), glow=5)
        btn = 'PLAY AGAIN'
        bcol = (255, 205, 70)
    else:
        base = gradient_text(base, 240, 118, 'GAME OVER', F(ORB, 38, 900), (255, 90, 90), (255, 60, 170), glow=5)
        btn = 'TAP TO RETRY'
        bcol = (80, 220, 255)
    base = panel_value(base, (140, 168, 340, 224), 'SCORE')
    base = panel_value(base, (140, 234, 340, 290), 'BEST', (255, 205, 80))
    base = capsule(base, (110, 318, 370, 378), bcol, width=3)
    base = text_neon(base, 240, 348, btn, F(ORB, 22, 800), (235, 250, 255), glow=3)
    return base


# ---------------------------------------------------------------- bonus icons (44x44 RGBA)

K = 6
SZ = 44


def icon_base(ring):
    im = Image.new('RGBA', (SZ * K, SZ * K), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = SZ * K / 2
    d.ellipse([2 * K, 2 * K, (SZ - 2) * K, (SZ - 2) * K], fill=(8, 12, 32, 235))
    glow = Image.new('RGBA', im.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([2.5 * K, 2.5 * K, (SZ - 2.5) * K, (SZ - 2.5) * K], outline=ring + (255,), width=int(2.4 * K))
    g2 = glow.filter(ImageFilter.GaussianBlur(2.2 * K))
    im = Image.alpha_composite(im, g2)
    im = Image.alpha_composite(im, glow)
    return im


def ic_double():
    im = icon_base((70, 170, 255))
    d = ImageDraw.Draw(im)
    for dx in (-6, 6):
        x = 22 + dx
        d.rounded_rectangle([(x - 3.6) * K, 18 * K, (x + 3.6) * K, 33 * K], radius=1.5 * K, fill=(90, 160, 255, 255))
        d.polygon([((x - 3.6) * K, 18.5 * K), ((x + 3.6) * K, 18.5 * K), (x * K, 9 * K)], fill=(210, 235, 255, 255))
        d.rectangle([(x - 3.6) * K, 29 * K, (x + 3.6) * K, 31 * K], fill=(40, 90, 190, 255))
    return im


def ic_power():
    im = icon_base((255, 165, 40))
    d = ImageDraw.Draw(im)
    # barrel (rotated rectangle pointing up-right)
    ang = math.radians(-35)
    cx, cy = 21 * K, 21 * K
    L, Wd = 17 * K, 8 * K
    ux, uy = math.cos(ang), math.sin(ang)
    vx, vy = -uy, ux
    pts = [(cx - ux * L / 2 + vx * Wd / 2, cy - uy * L / 2 + vy * Wd / 2),
           (cx + ux * L / 2 + vx * Wd / 2, cy + uy * L / 2 + vy * Wd / 2),
           (cx + ux * L / 2 - vx * Wd / 2, cy + uy * L / 2 - vy * Wd / 2),
           (cx - ux * L / 2 - vx * Wd / 2, cy - uy * L / 2 - vy * Wd / 2)]
    d.polygon(pts, fill=(80, 130, 200, 255))
    ex, ey = cx + ux * L / 2, cy + uy * L / 2
    d.ellipse([ex - 5 * K, ey - 5 * K, ex + 5 * K, ey + 5 * K], fill=(255, 190, 60, 255))
    d.ellipse([ex - 2.8 * K, ey - 2.8 * K, ex + 2.8 * K, ey + 2.8 * K], fill=(40, 40, 70, 255))
    d.ellipse([12 * K, 20 * K, 26 * K, 34 * K], fill=(60, 100, 170, 255), outline=(180, 215, 255, 255), width=int(1.2 * K))
    d.ellipse([17 * K, 25 * K, 21 * K, 29 * K], fill=(255, 190, 60, 255))
    return im


def ic_wide():
    im = icon_base((170, 110, 255))
    d = ImageDraw.Draw(im)
    d.arc([8 * K, 8 * K, 36 * K, 40 * K], 215, 325, fill=(120, 150, 255, 255), width=int(5 * K))
    d.arc([8 * K, 8 * K, 36 * K, 40 * K], 220, 320, fill=(190, 225, 255, 255), width=int(2 * K))
    for off in (0, 6):
        d.line([(15 * K, (24 + off) * K), (22 * K, (17 + off) * K), (29 * K, (24 + off) * K)], fill=(190, 140, 255, 255), width=int(2.6 * K), joint='curve')
    return im


def ic_shield():
    im = icon_base((70, 230, 120))
    d = ImageDraw.Draw(im)
    pts = [(22, 8), (33, 12), (33, 23), (22, 36), (11, 23), (11, 12)]
    d.polygon([(x * K, y * K) for x, y in pts], fill=(40, 120, 230, 255), outline=(190, 230, 255, 255))
    d.line([(x * K, y * K) for x, y in pts + [pts[0]]], fill=(200, 235, 255, 255), width=int(1.6 * K), joint='curve')
    d.polygon([(22 * K, 11 * K), (30 * K, 14 * K), (30 * K, 22 * K), (22 * K, 32 * K)], fill=(90, 170, 255, 255))
    return im


def ic_magnet():
    im = icon_base((255, 190, 50))
    d = ImageDraw.Draw(im)
    d.arc([10 * K, 10 * K, 34 * K, 34 * K], 0, 180, fill=(235, 50, 60, 255), width=int(7 * K))
    for x in (10, 27):
        d.rectangle([x * K, 15 * K, (x + 7) * K, 22 * K], fill=(235, 50, 60, 255))
        d.rectangle([x * K, 11 * K, (x + 7) * K, 15.5 * K], fill=(230, 235, 245, 255))
    return im


def save_icon(im, name):
    im.resize((SZ, SZ), Image.LANCZOS).save(os.path.join(OUT, name), optimize=True)


if __name__ == '__main__':
    finish(game_bg(), 'bg_game.png')
    finish(menu_img(), 'ui_menu.png')
    finish(pause_img(), 'ui_pause.png')
    finish(over_img(False), 'ui_over.png')
    finish(over_img(True), 'ui_victory.png')
    save_icon(ic_double(), 'ic_double.png')
    save_icon(ic_power(), 'ic_power.png')
    save_icon(ic_wide(), 'ic_wide.png')
    save_icon(ic_shield(), 'ic_shield.png')
    save_icon(ic_magnet(), 'ic_magnet.png')
    print('done', os.listdir(OUT))
