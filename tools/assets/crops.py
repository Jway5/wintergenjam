"""Sheet of crops from several screenshots: python crops.py out.jpg cols x0,y0,x1,y1 scale img1 img2 ..."""
import sys, os
from PIL import Image, ImageDraw

out, cols, box, scale = sys.argv[1], int(sys.argv[2]), [int(v) for v in sys.argv[3].split(',')], float(sys.argv[4])
files = sys.argv[5:]
w, h = int((box[2] - box[0]) * scale), int((box[3] - box[1]) * scale)
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * h), (30, 34, 44))
d = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').crop(box).resize((w, h), Image.LANCZOS)
    x, y = (i % cols) * w, (i // cols) * h
    sheet.paste(im, (x, y))
    d.text((x + 6, y + 4), os.path.splitext(os.path.basename(f))[0], fill=(255, 255, 0))
sheet.save(out, quality=90)
print(out, sheet.size)
