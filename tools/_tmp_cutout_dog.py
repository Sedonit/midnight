import sys, os
from collections import deque
from PIL import Image, ImageFilter
import numpy as np

def cutout(src, dst):
    img = Image.open(src).convert("RGB")
    w, h = img.size
    arr = np.asarray(img).astype(np.int16)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    # «пурпурность»: насколько зелёный канал ниже красного и синего
    mag = np.minimum(r, b) - g
    cand = (mag > 45) & (r > 90) & (b > 90)
    # заливка от краёв, чтобы не трогать внутренние розовые детали (язык)
    bg = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and cand[ny, nx] and not bg[ny, nx]:
                bg[ny, nx] = True
                q.append((ny, nx))
    # мягкий край: слегка размываем маску и расширяем фон на 1 px
    mask = Image.fromarray(((~bg) * 255).astype(np.uint8))
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    alpha = np.asarray(mask).astype(np.float32)
    # гасим пурпурную кайму у полупрозрачных пикселей
    edge = (alpha > 0) & (alpha < 250)
    out = arr.astype(np.float32).copy()
    for c, other in ((0, 1), (2, 1)):
        ch = out[..., c]
        ch[edge] = np.minimum(ch[edge], out[..., other][edge] + 38)
    out = np.clip(out, 0, 255).astype(np.uint8)
    rgba = np.dstack([out, alpha.astype(np.uint8)])
    res = Image.fromarray(rgba, "RGBA")
    bbox = res.getbbox()
    if bbox:
        res = res.crop(bbox)
    # вписываем в квадрат с полями
    side = max(res.size) + 60
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(res, ((side - res.size[0]) // 2, (side - res.size[1]) // 2), res)
    canvas.thumbnail((640, 640), Image.LANCZOS)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    canvas.save(dst, "WEBP", quality=90, method=6)
    print(dst, canvas.size, os.path.getsize(dst))

if __name__ == "__main__":
    cutout(sys.argv[1], sys.argv[2])
