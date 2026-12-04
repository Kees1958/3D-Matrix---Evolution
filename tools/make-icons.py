#!/usr/bin/env python3
# 3D Matrix Evolution — toolbar icon generator.
# Draws a 3 × 3 matrix of straight (square, aligned) cells in the level colour on a dark grid.
# Output: icons/<stem>_<size>.png for every level and size (stems and sizes match data/constants.js).
# Usage: python3 tools/make-icons.py   (from the extension root; needs Pillow)

from pathlib import Path
from PIL import Image, ImageDraw

# ---- Settings (single place) -------------------------------------------------------------------
ICON_DIR   = Path(__file__).resolve().parent.parent / "icons"   # = ICON_DIR in data/constants.js
SIZES      = (16, 32, 48, 128)                                 # = ICON_SIZES in data/constants.js
GRID_CELLS = 3                                                 # cells per row and per column
# Line width = size / LINE_DIVISOR. With 3 cells and 4 lines, 16 makes every cell exactly 4 lines wide,
# so all sizes are pixel-exact (16 → 1 px lines, 128 → 8 px lines). Change both together.
LINE_DIVISOR = 16
GRID_COLOUR  = (55, 60, 72, 255)                               # dark grid lines (same as the old wall's grout)
# Level colours (unchanged from the previous icons); stem = LEVEL_INFO[].icon in data/constants.js.
LEVEL_ICONS = {
    "icon_0": (74, 222, 128, 255),    # level 1 Off    — green
    "icon_1": (147, 197, 253, 255),   # level 2 Mild   — light blue (#93C5FD, as 3P Matrix; owner 2026-12-04)
    "icon_2": (255, 230, 80, 255),    # level 3 Smart  — yellow
    "icon_3": (251, 146, 60, 255),    # level 4 High   — orange
    "icon_4": (192, 57, 43, 255),     # level 5 Strict — red
}
# -------------------------------------------------------------------------------------------------


def draw_icon(size: int, cell_colour: tuple) -> Image.Image:
    line = size // LINE_DIVISOR
    cell = (size - (GRID_CELLS + 1) * line) // GRID_CELLS
    if line < 1 or cell * GRID_CELLS + (GRID_CELLS + 1) * line != size:
        raise ValueError(f"size {size} does not divide into a pixel-exact {GRID_CELLS}x{GRID_CELLS} grid")
    img = Image.new("RGBA", (size, size), GRID_COLOUR)
    pen = ImageDraw.Draw(img)
    for row in range(GRID_CELLS):
        for col in range(GRID_CELLS):
            x = line + col * (cell + line)
            y = line + row * (cell + line)
            pen.rectangle((x, y, x + cell - 1, y + cell - 1), fill=cell_colour)
    return img


def main() -> None:
    ICON_DIR.mkdir(exist_ok=True)
    for stem, colour in LEVEL_ICONS.items():
        for size in SIZES:
            img = draw_icon(size, colour)
            try:
                img.save(ICON_DIR / f"{stem}_{size}.png", optimize=True)
            finally:
                img.close()                                   # release the image buffer
    print(f"make-icons: {len(LEVEL_ICONS) * len(SIZES)} icons written to {ICON_DIR}")


if __name__ == "__main__":
    main()
