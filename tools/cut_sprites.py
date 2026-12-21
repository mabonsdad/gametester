"""Cut a character sheet (characters on a white background, side by side)
into one transparent image each, 400 px tall, as .webp.

  python3 tools/cut_sprites.py art/greed/carrots-green-courgettes.webp \
      carrot-happy,carrot-smug,carrot-cheeky,courgette-green-angry,courgette-green-scared,courgette-green-grumpy \
      static/img/greed

Names go left to right. The white around the characters is cleared from the
edges inwards (so white inside an outline, such as eyes, stays), with soft
edges; specks under 5000 pixels are ignored.
"""
import sys
from PIL import Image
from collections import deque
src, names, out = sys.argv[1], sys.argv[2].split(','), sys.argv[3]
im = Image.open(src).convert('RGBA'); W, H = im.size; px = im.load()
a = [px[x, y][3] for x in range(0, W, 50) for y in range(0, H, 50)]
print('alpha range', min(a), max(a))
def whiteish(p, t=232): return p[3] < 20 or min(p[:3]) >= t
bg = bytearray(W * H)
q = deque()
for x in range(W):
    for y in (0, H - 1): q.append((x, y))
for y in range(H):
    for x in (0, W - 1): q.append((x, y))
while q:
    x, y = q.popleft(); i = y * W + x
    if bg[i] or not whiteish(px[x, y]): continue
    bg[i] = 1
    for nx, ny in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
        if 0 <= nx < W and 0 <= ny < H and not bg[ny*W+nx]: q.append((nx, ny))
# Components of foreground.
seen = bytearray(W * H); comps = []
for y in range(H):
    for x in range(W):
        i = y*W+x
        if bg[i] or seen[i]: continue
        st=[(x,y)]; seen[i]=1; n=0; x0=x1=x; y0=y1=y
        while st:
            cx,cy=st.pop(); n+=1
            x0=min(x0,cx);x1=max(x1,cx);y0=min(y0,cy);y1=max(y1,cy)
            for nx,ny in ((cx+1,cy),(cx-1,cy),(cx,cy+1),(cx,cy-1)):
                if 0<=nx<W and 0<=ny<H:
                    j=ny*W+nx
                    if not bg[j] and not seen[j]: seen[j]=1; st.append((nx,ny))
        if n > 5000: comps.append((x0,y0,x1,y1,n))
comps.sort()
print(len(comps), comps)
assert len(comps) == len(names)
# Soft edge: background pixels next to the art fade by how light they are.
outim = im.copy(); op = outim.load()
for y in range(H):
    for x in range(W):
        if bg[y*W+x]:
            p = px[x, y]
            edge = any(0<=nx<W and 0<=ny<H and not bg[ny*W+nx] for nx,ny in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)))
            if edge:
                al = max(0, min(255, int((255 - min(p[:3])) / (255 - 232) * 160)))
                op[x, y] = (p[0], p[1], p[2], al)
            else:
                op[x, y] = (255, 255, 255, 0)
for (x0,y0,x1,y1,n), name in zip(comps, names):
    c = outim.crop((x0-2, y0-2, x1+3, y1+3))
    s = 400 / c.size[1]
    c = c.resize((round(c.size[0]*s), 400), Image.LANCZOS)
    c.save(f'{out}/{name}.webp', 'WEBP', quality=88, method=6)
    print(name, c.size)
