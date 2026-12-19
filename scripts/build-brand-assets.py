#!/usr/bin/env python
"""Legacy generator for the Vino a Rodriguez brand PNG assets.

WARNING: build_logo() reproduces the OLD pink/beige poster crop and would
overwrite the final high-contrast public/assets/brand/logo-vino-a-rodriguez.png.
An existing logo is protected: it is only overwritten when --force is passed.
The final high-contrast logo is maintained manually as a production asset;
do not regenerate it from the old poster.

Sources (odd/references/):
  - feria-6ta-poster.jpg  -> script lockup "Vino A Rodriguez" + circular seal
  - ig-profile-150.jpg    -> VR monogram (upscaled 4x, background removed)

Outputs (public/assets/brand/):
  - logo-vino-a-rodriguez.png  (protected; legacy crop ~488x180)
  - sello-feria.png            (transparent line-art seal, ~250x250)
  - logo-vr.png                (transparent monogram, 600x600)

Run: python scripts/build-brand-assets.py [--force]
"""
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
REF = ROOT / "odd" / "references"
OUT = ROOT / "public" / "assets" / "brand"
OUT.mkdir(parents=True, exist_ok=True)


def chroma_key(img, bg, lo=14.0, hi=78.0, feather=0.35):
    """Make the cream paper background transparent and un-premultiply edges."""
    img = img.convert("RGBA")
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            d = ((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2) ** 0.5
            a = max(0.0, min(1.0, (d - lo) / (hi - lo)))
            if a <= 0.0:
                px[x, y] = (0, 0, 0, 0)
                continue
            denom = max(a, feather)
            nr = int(max(0, min(255, bg[0] + (r - bg[0]) / denom)))
            ng = int(max(0, min(255, bg[1] + (g - bg[1]) / denom)))
            nb = int(max(0, min(255, bg[2] + (b - bg[2]) / denom)))
            px[x, y] = (nr, ng, nb, int(a * 255))
    return img


def build_logo():
    poster = Image.open(REF / "feria-6ta-poster.jpg").convert("RGB")
    logo_out = OUT / "logo-vino-a-rodriguez.png"
    if logo_out.exists() and "--force" not in sys.argv:
        print(
            "logo-vino-a-rodriguez.png protected: keeping the final high-contrast asset "
            "(pass --force to overwrite it with the legacy poster crop)"
        )
    else:
        # lockup rows measured at y 31..186, keep margin and exclude "Sexta Edicion" (y>=214)
        lockup = poster.crop((26, 22, 520, 200))
        logo = chroma_key(lockup, (247, 241, 229), lo=16.0, hi=76.0)
        logo.save(logo_out)
        print("logo-vino-a-rodriguez.png", logo.size)

    # circular seal (bbox measured 147..387 x 294..534)
    seal = poster.crop((141, 288, 393, 540))
    seal_img = chroma_key(seal, (247, 241, 229), lo=18.0, hi=80.0)
    seal_img.save(OUT / "sello-feria.png")
    print("sello-feria.png", seal_img.size)


def build_monogram():
    avatar = Image.open(REF / "ig-profile-150.jpg").convert("RGB")
    big = avatar.resize((avatar.width * 4, avatar.height * 4), Image.LANCZOS)
    mono = chroma_key(big, (246, 237, 222), lo=18.0, hi=70.0)
    mono.save(OUT / "logo-vr.png")
    print("logo-vr.png", mono.size)


if __name__ == "__main__":
    build_logo()
    build_monogram()
    print("Brand assets written to", OUT)
