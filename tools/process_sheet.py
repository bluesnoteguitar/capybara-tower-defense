# 用法: process_sheet.py in.jpg cols rows out.png scale
import sys, json, numpy as np
from PIL import Image, ImageFilter
src, cols, rows, out, scale = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4], float(sys.argv[5])
im = Image.open(src).convert('RGB'); a = np.array(im).astype(float)
H, W = a.shape[:2]
d = np.sqrt((a[...,0]-255)**2 + (a[...,1]-0)**2 + (a[...,2]-255)**2)
alpha = np.clip((d - 90) / 60, 0, 1)
hard = (alpha > 0.5)
# 去掉孤立雜點：3x3 多數決
m = Image.fromarray((hard*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3))
hard = np.array(m) > 127
rgb = a.copy()
# 去洋紅溢色：邊緣像素 R/B 不得比 G 高太多
edge = hard & (alpha < 1)
spill = np.minimum(rgb[...,0], rgb[...,2]) - rgb[...,1]
fix = hard & (spill > 40)
rgb[fix,0] = np.minimum(rgb[fix,0], rgb[fix,1] + 40)
rgb[fix,2] = np.minimum(rgb[fix,2], rgb[fix,1] + 40)
rgba = np.dstack([rgb, hard*255]).astype(np.uint8)
cw, ch = W / cols, H / rows
cells = [rgba[int(r*ch):int((r+1)*ch), int(c*cw):int((c+1)*cw)].copy() for r in range(rows) for c in range(cols)]
# 清除越界碎片：碰到格子邊緣、且面積小於主體 8% 的連通塊，視為鄰格溢出
from scipy import ndimage
for cell in cells:
    lab, n = ndimage.label(cell[...,3] > 0)
    if n < 2: continue
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    main = sizes.max()
    h, w = lab.shape
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    for i in edge:
        if sizes[i - 1] < main * 0.08: cell[lab == i, 3] = 0
# 全部格子共用的外框，保留動畫對位
ys, xs = [], []
for cell in cells:
    yy, xx = np.nonzero(cell[...,3])
    if len(yy): ys += [yy.min(), yy.max()]; xs += [xx.min(), xx.max()]
y0, y1, x0, x1 = min(ys), max(ys) + 1, min(xs), max(xs) + 1
fw, fh = x1 - x0, y1 - y0
ow, oh = round(fw * scale), round(fh * scale)
sheet = Image.new('RGBA', (ow * cols, oh * rows), (0, 0, 0, 0))
for i, cell in enumerate(cells):
    c = Image.fromarray(cell[y0:y1, x0:x1])
    # 先用 LANCZOS 縮，再把 alpha 二值化，保持硬邊
    c = c.resize((ow, oh), Image.LANCZOS)
    arr = np.array(c); arr[...,3] = np.where(arr[...,3] > 128, 255, 0)
    sheet.paste(Image.fromarray(arr), ((i % cols) * ow, (i // cols) * oh))
sheet.save(out, optimize=True)
print(json.dumps({'out': out, 'frameWidth': ow, 'frameHeight': oh, 'cols': cols, 'rows': rows}))
