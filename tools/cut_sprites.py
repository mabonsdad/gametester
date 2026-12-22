"""Cut a character sheet (characters on a white background) into one
transparent image each, as .webp.

  python3 tools/cut_sprites.py SHEET NAMES OUTDIR [--height 400] [--quality 88] [--flip NAME=NEWNAME ...]

  python3 tools/cut_sprites.py art/greed/carrots-green-courgettes.webp \\
      carrot-happy,carrot-smug,carrot-cheeky,courgette-green-angry,courgette-green-scared,courgette-green-grumpy \\
      static/img/greed
  python3 tools/cut_sprites.py art/greed/peas-sprouts.webp @art/greed/peas-sprouts.names \
      static/img/greed --height 160 --quality 75 $(cat art/greed/peas-sprouts.flips)

NAMES go row by row, left to right in each row ('-' skips one; a file of
names, one per line, works too: @names.txt). The white round the
characters is cleared from the edges inwards (so white inside an outline,
such as eyes, stays), with soft edges; specks under 2% of the biggest
character are ignored. Each image is --height pixels tall (or wide, if
wider than tall). --flip saves a mirrored copy of a named character too
(one looking left becomes one looking right). --sheet FILE writes a
numbered contact sheet to check the order.
"""
import argparse
from collections import deque

from PIL import Image, ImageDraw, ImageOps

ap = argparse.ArgumentParser()
ap.add_argument('sheet')
ap.add_argument('names')
ap.add_argument('out')
ap.add_argument('--height', type=int, default=400)
ap.add_argument('--quality', type=int, default=88)
ap.add_argument('--flip', action='append', default=[])
ap.add_argument('--sheet', dest='contact')
args = ap.parse_args()

names = open(args.names[1:]).read().split() if args.names.startswith('@') else args.names.split(',')
im = Image.open(args.sheet).convert('RGBA')
W, H = im.size
px = im.load()
WHITE = 232


def whiteish(p):
    return p[3] < 20 or min(p[:3]) >= WHITE


# The background: white reached from the edges.
bg = bytearray(W * H)
q = deque([(x, y) for x in range(W) for y in (0, H - 1)] + [(x, y) for y in range(H) for x in (0, W - 1)])
while q:
    x, y = q.popleft()
    i = y * W + x
    if bg[i] or not whiteish(px[x, y]):
        continue
    bg[i] = 1
    for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
        if 0 <= nx < W and 0 <= ny < H and not bg[ny * W + nx]:
            q.append((nx, ny))

# The characters: everything else, in connected pieces.
seen = bytearray(W * H)
comps = []
for y in range(H):
    for x in range(W):
        i = y * W + x
        if bg[i] or seen[i]:
            continue
        st = [(x, y)]
        seen[i] = 1
        n = 0
        x0 = x1 = x
        y0 = y1 = y
        while st:
            cx, cy = st.pop()
            n += 1
            x0, x1, y0, y1 = min(x0, cx), max(x1, cx), min(y0, cy), max(y1, cy)
            for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                if 0 <= nx < W and 0 <= ny < H:
                    j = ny * W + nx
                    if not bg[j] and not seen[j]:
                        seen[j] = 1
                        st.append((nx, ny))
        comps.append((x0, y0, x1, y1, n))
big = max(c[4] for c in comps)
comps = [c for c in comps if c[4] > big * 0.02]
# Row by row: a character starts a new row when it is below the last row's middle.
comps.sort(key=lambda c: (c[1] + c[3]) / 2)
rows = []
for c in comps:
    mid = (c[1] + c[3]) / 2
    if rows and mid < max(r[3] for r in rows[-1]):
        rows[-1].append(c)
    else:
        rows.append([c])
comps = [c for r in rows for c in sorted(r)]
print(f'{len(comps)} characters in {len(rows)} rows: {[len(r) for r in rows]}')
if len(comps) != len(names):
    raise SystemExit(f'{len(names)} names for {len(comps)} characters')

# Soft edges: background next to a character fades by how light it is.
out = im.copy()
op = out.load()
for y in range(H):
    for x in range(W):
        if not bg[y * W + x]:
            continue
        p = px[x, y]
        edge = any(0 <= nx < W and 0 <= ny < H and not bg[ny * W + nx] for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
        op[x, y] = (p[0], p[1], p[2], max(0, min(255, int((255 - min(p[:3])) / (255 - WHITE) * 160)))) if edge else (255, 255, 255, 0)

flips = dict(f.split('=') for f in args.flip)
cut = {}
for (x0, y0, x1, y1, n), name in zip(comps, names):
    c = out.crop((x0 - 2, y0 - 2, x1 + 3, y1 + 3))
    k = args.height / max(c.size)
    c = c.resize((max(1, round(c.size[0] * k)), max(1, round(c.size[1] * k))), Image.LANCZOS)
    cut[name] = c
    if name != '-':
        c.save(f'{args.out}/{name}.webp', 'WEBP', quality=args.quality, method=6)
    if name in flips:
        ImageOps.mirror(c).save(f'{args.out}/{flips[name]}.webp', 'WEBP', quality=args.quality, method=6)

if args.contact:
    cell = args.height + 30
    per = max(len(r) for r in rows)
    sheet = Image.new('RGBA', (cell * per, cell * len(rows)), (40, 60, 40, 255))
    d = ImageDraw.Draw(sheet)
    k = 0
    for ri, r in enumerate(rows):
        for ci in range(len(r)):
            name = names[k]
            sheet.alpha_composite(cut[name], (ci * cell + 5, ri * cell + 5))
            d.text((ci * cell + 5, ri * cell + args.height + 8), f'{k} {name}', fill=(255, 255, 255, 255))
            k += 1
    sheet.save(args.contact)
