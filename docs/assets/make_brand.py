# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow==11.3.0"]
# ///
"""Build unbox's mark, logos and social preview SVG from the evidence screenshots.

Run from the repo root: uv run --script docs/assets/make_brand.py
"""

import base64
import io
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "assets"
EVIDENCE = ROOT / "docs" / "evidence"

INK = "#17151F"
PAPER = "#EDEDF0"
ACCENT = "#6AB0AF"
GROUND = "#151417"
FONT = "Geist, Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"


def mark(ink: str, scale: float = 1.0, x: float = 0, y: float = 0) -> str:
    return (
        f'<g transform="translate({x} {y}) scale({scale})">'
        f'<rect x="21.5" y="4" width="21" height="28" rx="3.5" fill="{ACCENT}" transform="rotate(-7 32 18)"/>'
        f'<path d="M9 31L2.6 21.4a1.6 1.6 0 0 1 1-2.5L17 16.5L24.5 31Z" fill="{ink}"/>'
        f'<path d="M55 31L61.4 21.4a1.6 1.6 0 0 0-1-2.5L47 16.5L39.5 31Z" fill="{ink}"/>'
        f'<path d="M8 31H56V54.5a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4Z" fill="{ink}"/>'
        "</g>"
    )


def mark_svg(ink: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="unbox">'
        f"{mark(ink)}</svg>\n"
    )


def logo_svg(ink: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 64" width="200" height="64" role="img" aria-label="unbox">'
        f"{mark(ink)}"
        f'<text x="76" y="44" fill="{ink}" font-family="{FONT}" font-size="38" font-weight="600" letter-spacing="-1">unbox</text>'
        "</svg>\n"
    )


def shot(rel: str, box: tuple[int, int, int, int], width: int) -> tuple[str, int, int]:
    im = Image.open(EVIDENCE / rel).convert("RGB").crop(box)
    h = round(im.height * width / im.width)
    im = im.resize((width, h), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=86, optimize=True)
    return base64.b64encode(buf.getvalue()).decode(), width, h


def card(i: int, rel: str, box: tuple[int, int, int, int], x: int, y: int, w: int, tilt: float, ext: str, lead: bool = False) -> str:
    data, w, h = shot(rel, box, w * 2)
    w, h = w // 2, h // 2
    return (
        f'<g transform="rotate({tilt} {x + w / 2} {y + h / 2})">'
        f'<rect x="{x + 10}" y="{y + 14}" width="{w}" height="{h}" rx="14" fill="#000" opacity=".45"/>'
        f'<clipPath id="c{i}"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14"/></clipPath>'
        f'<image href="data:image/jpeg;base64,{data}" x="{x}" y="{y}" width="{w}" height="{h}" clip-path="url(#c{i})" preserveAspectRatio="none"/>'
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="none" stroke="{ACCENT if lead else '#3A3942'}" stroke-width="{3 if lead else 1.5}"/>'
        f'<g data-bg="{ACCENT if lead else PAPER}"><rect x="{x + 14}" y="{y + h - 50}" width="{22 + 17 * len(ext)}" height="36" rx="18" fill="{ACCENT if lead else PAPER}"/>'
        f'<text x="{x + 25}" y="{y + h - 25}" fill="{INK}" font-family="{FONT}" font-size="24" font-weight="650">{ext}</text></g>'
        "</g>"
    )


def social_svg() -> str:
    cards = [
        card(0, "0.3.0/01-sql-preview.png", (40, 96, 640, 392), 624, 92, 370, -4, ".sql"),
        card(1, "0.3.0/11-audio.png", (40, 96, 760, 352), 744, 462, 380, 3, ".aif"),
        card(2, "0.1.0/view-05-mushroom-fbx.png", (380, 200, 1060, 790), 826, 124, 390, 2, ".fbx", lead=True),
    ]
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640" width="1280" height="640" data-bg="{GROUND}" role="img" aria-label="unbox: preview 210 file types in Obsidian.">'
        f'<defs><radialGradient id="g" cx="0.74" cy="0.5" r="0.55"><stop offset="0" stop-color="{ACCENT}" stop-opacity=".18"/><stop offset="1" stop-color="{ACCENT}" stop-opacity="0"/></radialGradient></defs>'
        f'<rect width="1280" height="640" fill="{GROUND}"/><rect width="1280" height="640" fill="url(#g)"/>'
        + "".join(cards)
        + '<g data-zone="core">'
        + mark(PAPER, 2.1, 70, 150)
        + f'<text x="72" y="386" fill="#F4F2F8" font-family="{FONT}" font-size="112" font-weight="650" letter-spacing="-4">unbox</text>'
        + f'<text x="78" y="454" fill="#8FD0CB" font-family="{FONT}" font-size="42" font-weight="600">Preview 210 file types in Obsidian.</text>'
        + "</g></svg>\n"
    )


def main() -> None:
    files = {
        "mark.svg": mark_svg(INK),
        "mark-dark.svg": mark_svg(PAPER),
        "logo-light.svg": logo_svg(INK),
        "logo-dark.svg": logo_svg(PAPER),
        "social-preview.svg": social_svg(),
    }
    for name, text in files.items():
        (OUT / name).write_text(text)
        print(name, len(text))


if __name__ == "__main__":
    main()
