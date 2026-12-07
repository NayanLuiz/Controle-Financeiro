#!/usr/bin/env python3
"""Regenerate the Material Symbols subset used by the app.

Reads the icon names from scripts/material-symbols-icons.txt, prunes the
GSUB ``rlig`` ligature rules of the full variable font to those names, and
subsets the font to the letters those names need. The result is a small
woff2 (tens of KB instead of 4 MB) that still renders every icon used in
src/client — including icons used inside JSX ternaries, which a naive
grep for the icon text would miss (that is how ``category``/``payments``/
``shopping_bag``/``visibility``/``visibility_off`` were left out before).

Usage:
    python3 scripts/subset-material-symbols.py [full-font.woff2]

The full variable font can be downloaded from Google Fonts:
    https://fonts.gstatic.com/s/materialsymbolsoutlined/v389/kJEhBvYX7BgnkSrUwT8OhrdQw4oELdPIeeII9v6oFsI.woff2

Requires: fontTools (pip install fonttools brotli) and uharfbuzz for the
shaping verification step (pip install uharfbuzz).
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ICONS_FILE = ROOT / "scripts" / "material-symbols-icons.txt"
OUTPUT = ROOT / "public" / "fonts" / "material-symbols-outlined.woff2"

LETTER_GLYPHS = set("abcdefghijklmnopqrstuvwxyz_ ")


def read_icon_names() -> list[str]:
    names = [
        line.strip()
        for line in ICONS_FILE.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.startswith("#")
    ]
    return sorted(set(names))


def collect_ligature_names(font) -> set[str]:
    """Reconstruct the icon name of every rlig ligature rule in the font."""
    from fontTools.ttLib import TTFont  # noqa: F401  (typing aid)

    cmap = font.getBestCmap()
    reverse_cmap = {glyph: chr(code) for code, glyph in cmap.items()}
    covered: set[str] = set()

    def walk(subtable) -> None:
        if hasattr(subtable, "ligatures"):
            for first_glyph, ligatures in subtable.ligatures.items():
                for ligature in ligatures:
                    name = reverse_cmap.get(first_glyph, "?") + "".join(
                        reverse_cmap.get(component, "?")
                        for component in ligature.Component
                    )
                    covered.add(name)
        if hasattr(subtable, "ExtSubTable"):
            walk(subtable.ExtSubTable)

    for lookup in font["GSUB"].table.LookupList.Lookup:
        for subtable in lookup.SubTable:
            walk(subtable)
    return covered


def prune_gsub_to_icons(font, wanted: set[str]) -> int:
    """Keep only the rlig rules whose icon name is in ``wanted``."""
    kept = 0

    def prune(subtable) -> None:
        nonlocal kept
        if hasattr(subtable, "ligatures"):
            for first_glyph in list(subtable.ligatures.keys()):
                remaining = [
                    lig
                    for lig in subtable.ligatures[first_glyph]
                    if _ligature_name(font, first_glyph, lig) in wanted
                ]
                if remaining:
                    subtable.ligatures[first_glyph] = remaining
                    kept += len(remaining)
                else:
                    del subtable.ligatures[first_glyph]
        if hasattr(subtable, "ExtSubTable"):
            prune(subtable.ExtSubTable)

    for lookup in font["GSUB"].table.LookupList.Lookup:
        for subtable in lookup.SubTable:
            prune(subtable)
    return kept


def _ligature_name(font, first_glyph: str, ligature) -> str:
    cmap = font.getBestCmap()
    reverse_cmap = {glyph: chr(code) for code, glyph in cmap.items()}
    return reverse_cmap.get(first_glyph, "?") + "".join(
        reverse_cmap.get(component, "?") for component in ligature.Component
    )


def verify_shaping(font_path: Path, wanted: list[str]) -> None:
    """Shape every wanted icon name with HarfBuzz (via a TTF conversion,
    because the uharfbuzz wheel cannot parse woff2) and fail on .notdef."""
    import uharfbuzz as hb
    from fontTools.ttLib import TTFont

    font = TTFont(font_path)
    font.flavor = None
    ttf_path = font_path.with_suffix(".verify.ttf")
    font.save(ttf_path)
    try:
        blob = hb.Blob.from_file_path(str(ttf_path))
        face = hb.Face(blob)
        hb_font = hb.Font(face)
        order = font.getGlyphOrder()
        failures = []
        for name in wanted:
            buf = hb.Buffer()
            buf.add_str(name)
            buf.guess_segment_properties()
            hb.shape(hb_font, buf)
            glyphs = [order[info.codepoint] for info in buf.glyph_infos]
            if len(glyphs) != 1 or glyphs[0] == ".notdef":
                failures.append((name, glyphs))
        if failures:
            raise SystemExit(f"Shaping falhou para: {failures}")
    finally:
        ttf_path.unlink(missing_ok=True)


def main(argv: list[str]) -> None:
    from fontTools import subset
    from fontTools.ttLib import TTFont

    full_path = Path(argv[1]) if len(argv) > 1 else Path("/tmp/ms-full.woff2")
    if not full_path.exists():
        raise SystemExit(
            f"Fonte completa não encontrada em {full_path}. "
            "Baixe-a (ver o docstring) e rode novamente."
        )
    wanted = read_icon_names()
    wanted_set = set(wanted)

    font = TTFont(full_path)
    kept = prune_gsub_to_icons(font, wanted_set)
    print(f"GSUB: {kept} regras rlig mantidas para {len(wanted)} ícones")

    # Subset para as letras dos nomes + espaço + underscore. O subsetter
    # preserva GSUB/GPOS/fvar por padrão.
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(text="".join(sorted(set("".join(wanted)) | LETTER_GLYPHS)))
    subsetter.subset(font)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    font.save(OUTPUT)
    print(f"Escrito {OUTPUT} ({OUTPUT.stat().st_size} bytes)")

    # Verificação: cobertura + shaping de cada ícone.
    out_font = TTFont(OUTPUT)
    covered = collect_ligature_names(out_font)
    missing = wanted_set - covered
    if missing:
        raise SystemExit(f"Ícones sem ligadura no subconjunto: {sorted(missing)}")
    verify_shaping(OUTPUT, wanted)
    print(f"Verificado: {len(wanted)} ícones com ligadura e shaping correto")


if __name__ == "__main__":
    main(sys.argv)
