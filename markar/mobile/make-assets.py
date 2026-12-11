"""Generate Android launcher icons and splash screens from the mrcar brand images in web/public/img.
Run from markar/mobile:  python3 make-assets.py"""
import glob, os
from PIL import Image, ImageDraw

IMG = os.path.join("..", "web", "public", "img")
RES = os.path.join("android", "app", "src", "main", "res")
YELLOW = (254, 202, 2, 255)
square = Image.open(os.path.join(IMG, "logo-icon-square-512.png")).convert("RGBA")
rounded = Image.open(os.path.join(IMG, "logo-icon.png")).convert("RGBA")
wordmark = Image.open(os.path.join(IMG, "wordmark.png")).convert("RGBA")  # "mrcar" with the smile, 473px wide

def splash(w, h, ww=0):
    """Launch screen: mrcar yellow, with the black wordmark (ww px wide) in the middle when ww > 0.
    The apps use plain yellow: the web opening then draws the wordmark letter by letter on the same yellow."""
    sp = Image.new("RGBA", (w, h), YELLOW)
    if not ww:
        return sp.convert("RGB")
    wm = wordmark if ww == wordmark.width else wordmark.resize((ww, round(wordmark.height * ww / wordmark.width)), Image.LANCZOS)
    sp.alpha_composite(wm, ((w - wm.width) // 2, (h - wm.height) // 2))
    return sp.convert("RGB")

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

# Captain app: the same icon with a black CAPTAIN label (icons/captain-1024.png), as Android flavor resources.
cap = Image.open(os.path.join("icons", "captain-1024.png")).convert("RGBA")
CAP_RES = os.path.join("android", "app", "src", "captain", "res")
def rounded_corners(im, r=0.2237):
    m = Image.new("L", (im.width * 4, im.height * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, m.width - 1, m.height - 1), radius=round(m.width * r), fill=255)
    out = im.copy(); out.putalpha(m.resize(im.size, Image.LANCZOS)); return out
for d, legacy, fg in [("mdpi", 48, 108), ("hdpi", 72, 162), ("xhdpi", 96, 216), ("xxhdpi", 144, 324), ("xxxhdpi", 192, 432)]:
    folder = os.path.join(CAP_RES, f"mipmap-{d}"); os.makedirs(folder, exist_ok=True)
    small = cap.resize((legacy, legacy), Image.LANCZOS)
    rounded_corners(small).save(os.path.join(folder, "ic_launcher.png"))
    circle(small).save(os.path.join(folder, "ic_launcher_round.png"))
    canvas = Image.new("RGBA", (fg, fg), (0, 0, 0, 0))
    s = round(fg * 0.75); o = (fg - s) // 2
    canvas.paste(cap.resize((s, s), Image.LANCZOS), (o, o))
    canvas.save(os.path.join(folder, "ic_launcher_foreground.png"))

with open(os.path.join(RES, "values", "ic_launcher_background.xml"), "w") as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FECA02</color>\n</resources>\n')

for path in glob.glob(os.path.join(RES, "drawable*", "splash.png")):
    w, h = Image.open(path).size
    splash(w, h).save(path)
print("icons and splash screens written")

# ---- iOS: App Store icon (1024, square, no transparency: iOS applies its own mask) and launch images.
IOS = os.path.join("ios", "App", "App", "Assets.xcassets")
if os.path.isdir(IOS):
    full = Image.open(os.path.join(IMG, "logo-icon.png")).convert("RGBA")
    d = 34  # trim the artwork's own dark rim; the corners left transparent are filled with the neighbouring brand colour
    full = full.crop((d, d, full.width - d, full.height - d)).resize((1024, 1024), Image.LANCZOS)
    icon = Image.new("RGBA", (1024, 1024), YELLOW)
    icon.paste((6, 166, 179, 255), (0, 620, 1024, 1024))
    icon.alpha_composite(full)
    icon.convert("RGB").save(os.path.join(IOS, "AppIcon.appiconset", "AppIcon-512@2x.png"))
    for path in glob.glob(os.path.join(IOS, "Splash.imageset", "*.png")):
        splash(2732, 2732).save(path)
    print("iOS icon and launch images written")
