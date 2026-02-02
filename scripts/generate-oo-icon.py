from PIL import Image
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
LOGO_PATH = os.path.join(ROOT, "src", "assets", "logo.png")
OUTPUT_PATH = os.path.join(ROOT, "src", "assets", "icon-oo.png")

img = Image.open(LOGO_PATH).convert("RGBA")
width, height = img.size

# Build mask: prefer alpha, fallback to non-white
alpha = img.split()[-1]
if alpha.getextrema() == (255, 255):
    rgb = img.convert("RGB")
    pixels = rgb.load()
    mask = Image.new("1", (width, height), 0)
    mp = mask.load()
    for y in range(height):
        for x in range(width):
            r, g, b = pixels[x, y]
            if r < 245 or g < 245 or b < 245:
                mp[x, y] = 1
else:
    mask = alpha.point(lambda a: 255 if a > 0 else 0).convert("1")

bbox = mask.getbbox()
if not bbox:
    raise SystemExit("Logo vide ou fond non detecte")

# Crop to content
content = img.crop(bbox)
content_mask = mask.crop(bbox)

cw, ch = content.size

# Column projection to detect letter runs
col_sums = [0] * cw
mp = content_mask.load()
for x in range(cw):
    s = 0
    for y in range(ch):
        if mp[x, y]:
            s += 1
    col_sums[x] = s

runs = []
start = None
for x, s in enumerate(col_sums):
    if s > 0 and start is None:
        start = x
    elif s == 0 and start is not None:
        runs.append((start, x - 1))
        start = None
if start is not None:
    runs.append((start, cw - 1))

# Choose the OO runs (4th and 5th if available)
if len(runs) >= 5:
    target_runs = runs[3:5]
elif len(runs) >= 2:
    mid = len(runs) // 2
    target_runs = runs[max(0, mid - 1):min(len(runs), mid + 1)]
else:
    x0 = int(cw * 0.3)
    x1 = int(cw * 0.7)
    target_runs = [(x0, x1)]

x0 = min(r[0] for r in target_runs)
x1 = max(r[1] for r in target_runs)

pad = int(cw * 0.06)
x0 = max(0, x0 - pad)
x1 = min(cw - 1, x1 + pad)

pad_y = int(ch * 0.06)
y0 = max(0, 0 - pad_y)
y1 = min(ch - 1, ch - 1 + pad_y)

region = content.crop((x0, y0, x1 + 1, y1 + 1))

# Create square canvas with transparent background
rw, rh = region.size
size = max(rw, rh)
canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
canvas.paste(region, ((size - rw) // 2, (size - rh) // 2), region)

# Resize to 1024 for source icon
icon = canvas.resize((1024, 1024), Image.LANCZOS)

os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
icon.save(OUTPUT_PATH)
print(f"OK: {OUTPUT_PATH} ({icon.size[0]}x{icon.size[1]})")
