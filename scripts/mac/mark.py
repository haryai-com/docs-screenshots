"""Marks on a macOS screenshot, the same look as mark.mjs on Windows.

  python3 scripts/mac/mark.py <in.png> <out.png> <boxes.json> [crop.json]

boxes.json: [{"x","y","width","height"}] in the image's pixels; crop.json:
the region to keep (arrows start inside it). A red box around each target,
a red arrow pointing at it, and when there are several, their order.
"""
import json, math, sys
from PIL import Image, ImageDraw, ImageFont

RED = (239, 35, 35)
src, dst, boxes = sys.argv[1], sys.argv[2], json.load(open(sys.argv[3]))
crop = json.load(open(sys.argv[4])) if len(sys.argv) > 4 else None
im = Image.open(src).convert("RGB")
W, H = im.size
fx, fy, fw, fh = (crop["x"], crop["y"], crop["width"], crop["height"]) if crop else (0, 0, W, H)
d = ImageDraw.Draw(im)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 13)
except OSError:
    font = ImageFont.load_default()
pad = 4
for i, b in enumerate(boxes):
    x0, y0, x1, y1 = b["x"] - pad, b["y"] - pad, b["x"] + b["width"] + pad, b["y"] + b["height"] + pad
    d.rounded_rectangle([x0, y0, x1, y1], radius=6, outline=RED, width=3)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    sx = 1 if cx < fx + fw / 2 else -1
    sy = 1 if cy < fy + fh / 2 else -1
    tail = (min(fx + fw - 16, max(fx + 16, (x1 if sx > 0 else x0) + sx * 70)), min(fy + fh - 16, max(fy + 16, (y1 if sy > 0 else y0) + sy * 55)))
    head = (min(max(tail[0], x0), x1), min(max(tail[1], y0), y1))
    ang = math.atan2(head[1] - tail[1], head[0] - tail[0])
    end = (head[0] - 4 * math.cos(ang), head[1] - 4 * math.sin(ang))
    d.line([tail, end], fill=RED, width=3)
    L = 11
    d.polygon([end, (end[0] - L * math.cos(ang - 0.45), end[1] - L * math.sin(ang - 0.45)), (end[0] - L * math.cos(ang + 0.45), end[1] - L * math.sin(ang + 0.45))], fill=RED)
    if len(boxes) > 1:
        r = 10
        d.ellipse([tail[0] - r, tail[1] - r, tail[0] + r, tail[1] + r], fill=RED)
        d.text(tail, str(i + 1), font=font, fill="white", anchor="mm")
if crop:
    im = im.crop((fx, fy, fx + fw, fy + fh))
im.save(dst)
