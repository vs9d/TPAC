"""Generate Android launcher icons and splash screens from the mrcar brand images in web/public/img.
Run from markar/mobile:  python3 make-assets.py"""
import glob, os
from PIL import Image, ImageDraw

IMG = os.path.join("..", "web", "public", "img")
RES = os.path.join("android", "app", "src", "main", "res")
YELLOW = (254, 202, 2, 255)
square = Image.open(os.path.join(IMG, "logo-icon-square-512.png")).convert("RGBA")
rounded = Image.open(os.path.join(IMG, "logo-icon.png")).convert("RGBA")

def circle(im):
    m = Image.new("L", (im.width * 4, im.height * 4), 0)
    ImageDraw.Draw(m).ellipse((0, 0, m.width - 1, m.height - 1), fill=255)
    out = im.copy(); out.putalpha(m.resize(im.size, Image.LANCZOS)); return out

for d, legacy, fg in [("mdpi", 48, 108), ("hdpi", 72, 162), ("xhdpi", 96, 216), ("xxhdpi", 144, 324), ("xxxhdpi", 192, 432)]:
    folder = os.path.join(RES, f"mipmap-{d}")
    rounded.resize((legacy, legacy), Image.LANCZOS).save(os.path.join(folder, "ic_launcher.png"))
    circle(square.resize((legacy, legacy), Image.LANCZOS)).save(os.path.join(folder, "ic_launcher_round.png"))
    # Adaptive foreground: the full-bleed icon at 75% of the 108dp canvas, so the launcher mask (72dp) never clips the wordmark.
    canvas = Image.new("RGBA", (fg, fg), (0, 0, 0, 0))
    s = round(fg * 0.75); o = (fg - s) // 2
    canvas.paste(square.resize((s, s), Image.LANCZOS), (o, o))
    canvas.save(os.path.join(folder, "ic_launcher_foreground.png"))

with open(os.path.join(RES, "values", "ic_launcher_background.xml"), "w") as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FECA02</color>\n</resources>\n')

for path in glob.glob(os.path.join(RES, "drawable*", "splash.png")):
    w, h = Image.open(path).size
    sp = Image.new("RGBA", (w, h), YELLOW)
    s = round(min(w, h) * 0.34)
    sp.alpha_composite(rounded.resize((s, s), Image.LANCZOS), ((w - s) // 2, (h - s) // 2))
    sp.convert("RGB").save(path)
print("icons and splash screens written")
