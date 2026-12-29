#!/usr/bin/env python3
"""Turn PNG screenshots in Images/ into WebP (at most 1600 px wide) and point games.json at them.

    python3 -I scripts/shrink_images.py

A 2560x1600 PNG is up to 6 MB; the WebP is about 0.1 MB and looks the same on a card. All 173
screenshots went from 119 MB to 11 MB on 2026-12-28. screenshot_receiver.py already saves WebP, so
this is only for PNGs added some other way. Needs cwebp (`brew install webp`). Each PNG is deleted
once its WebP exists; originals from before 2026-12-28 are in git history.
"""
import json
import struct
import subprocess
from pathlib import Path

VIBES = Path(__file__).resolve().parent.parent
MAX_WIDTH = 1600
QUALITY = 85


def to_webp(png):
    """Write <name>.webp next to a PNG, delete the PNG, and return the new path."""
    png = Path(png)
    out = png.with_suffix(".webp")
    width = struct.unpack(">I", png.read_bytes()[16:20])[0]
    resize = ["-resize", str(MAX_WIDTH), "0"] if width > MAX_WIDTH else []
    subprocess.run(["cwebp", "-quiet", "-q", str(QUALITY), *resize, str(png), "-o", str(out)], check=True)
    png.unlink()
    return out


def main():
    games_json = VIBES / "games.json"
    pngs = sorted((VIBES / "Images").glob("*.png"))
    before = sum(p.stat().st_size for p in pngs)
    after = sum(to_webp(p).stat().st_size for p in pngs)
    data = json.loads(games_json.read_text())
    for p in data["projects"]:
        p["images"] = [i[:-4] + ".webp" if i.startswith("Images/") and i.endswith(".png")
                       and (VIBES / i).with_suffix(".webp").exists() else i for i in p.get("images") or []]
    games_json.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print(f"Converted {len(pngs)} screenshots: {before / 1e6:.1f} MB -> {after / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
