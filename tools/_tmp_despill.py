import sys
from PIL import Image
import numpy as np

def fix(path):
    im = Image.open(path).convert("RGBA")
    a = np.asarray(im).astype(np.int16)
    r, g, b, al = a[...,0], a[...,1], a[...,2], a[...,3]
    mag = np.minimum(r, b) - g
    # сильная пурпурная кайма -> прозрачность (это остатки фона)
    kill = (mag > 88) & (r > 150) & (b > 150) & (al > 0)
    # мягкая засветка пурпуром -> приглушаем в тёмно-серый
    spill = (mag > 35) & (al > 0) & ~kill
    r2 = r.copy(); b2 = b.copy(); g2 = g.copy()
    base = np.minimum(r, b)
    target = np.minimum(r, g + 48)
    r2[spill] = np.minimum(r[spill], g[spill] + 42)
    b2[spill] = np.minimum(b[spill], g[spill] + 42)
    al2 = al.copy()
    al2[kill] = 0
    out = np.dstack([np.clip(r2,0,255), np.clip(g2,0,255), np.clip(b2,0,255), al2]).astype(np.uint8)
    Image.fromarray(out, "RGBA").save(path, "WEBP", quality=90, method=6)
    print("fixed", path)

fix(sys.argv[1]); fix(sys.argv[2])
