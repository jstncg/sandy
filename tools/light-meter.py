# Summarise tools/light-meter.mjs frames per room: mean luminance (0-255), dark share (<18), lit share (>90).
# Usage: python3 tools/light-meter.py <outdir>
import sys, os, collections
from PIL import Image
d = sys.argv[1]; rows = collections.defaultdict(list)
for f in sorted(os.listdir(d)):
    if not f.endswith('.png'): continue
    im = Image.open(os.path.join(d, f)).convert('L'); px = list(im.crop((0, 12, im.width, im.height)).getdata()); n = len(px)
    rows[f.split('_')[0]].append((sum(px) / n, sum(1 for v in px if v < 18) / n, sum(1 for v in px if v > 90) / n))
print(f"{'room':8} {'spots':>5} {'mean':>6} {'min':>6} {'dark%':>6} {'lit%':>6}")
for k, v in rows.items():
    print(f"{k:8} {len(v):5} {sum(a for a,_,_ in v)/len(v):6.1f} {min(a for a,_,_ in v):6.1f} {100*sum(b for _,b,_ in v)/len(v):6.1f} {100*sum(c for _,_,c in v)/len(v):6.1f}")
