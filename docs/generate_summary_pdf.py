#!/usr/bin/env python3
"""Render docs/SHOPYNN_SUMMARY.md as the shareable one-page summary PDF.

Layout matches the original cream one-pager (header band, plain section
titles, bordered two-column table, square bullets). Brand accent is the
marketing sea blue (#0a74da).

Run:
  python3 docs/generate_summary_pdf.py

Requires:
  pip install fpdf2

Bump DOC_VERSION whenever the summary content or layout changes so the
PDF label stays accurate for later revisions.
"""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path

from fpdf import FPDF

DOCS = Path(__file__).resolve().parent
SRC = DOCS / "SHOPYNN_SUMMARY.md"
OUT = DOCS / "Shopynn-summary.pdf"

# Bump when regenerating with material changes.
DOC_VERSION = "2.1"
DOC_UPDATED = date(2026, 12, 5)

# Original one-pager layout, sea blue brand (#0a74da) instead of forest green.
C_BRAND = (10, 116, 218)       # #0a74da sea blue
C_BRAND_SOFT = (236, 244, 252) # pale blue wash for alt table rows
C_PAPER = (250, 248, 244)      # cream page
C_TEXT = (28, 33, 30)
C_MUTED = (90, 98, 92)
C_BORDER = (210, 218, 226)
C_WHITE = (255, 255, 255)

FONT_CANDIDATES = {
    "": [
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ],
    "B": [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ],
}


def _first_existing(paths: list[str]) -> str | None:
    return next((p for p in paths if Path(p).exists()), None)


def _strip_md_comment(text: str) -> str:
    return re.sub(r"<!--.*?-->", "", text, flags=re.S)


def _inline(text: str) -> str:
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    return text.replace("**", "")


class SummaryPDF(FPDF):
    def footer(self):
        self.set_y(-12)
        self.set_font("Body", "", 8)
        self.set_text_color(*C_MUTED)
        self.cell(
            0,
            6,
            f"Shopynn  ·  shopynn.app  ·  hello@shopynn.app  ·  v{DOC_VERSION}",
            align="C",
        )


def _wrap_height(pdf: FPDF, text: str, width: float, line_h: float) -> float:
    pdf.set_font("Body", "", 8)
    lines = pdf.multi_cell(width, line_h, text, dry_run=True, output="LINES")
    return max(line_h, len(lines) * line_h)


def build() -> Path:
    pdf = SummaryPDF(format="A4", unit="mm")
    # Match original ~16 mm side margins (45pt).
    pdf.set_margins(16, 12, 16)
    pdf.set_auto_page_break(auto=False, margin=14)

    regular = _first_existing(FONT_CANDIDATES[""])
    bold = _first_existing(FONT_CANDIDATES["B"]) or regular
    if not regular:
        raise SystemExit("No TrueType font found for PDF body text.")
    pdf.add_font("Body", "", regular)
    pdf.add_font("Body", "B", bold)
    pdf.add_page()

    # Cream page
    pdf.set_fill_color(*C_PAPER)
    pdf.rect(0, 0, pdf.w, pdf.h, style="F")

    width = pdf.epw

    # Header band — brand only, no logo / version chip / accent stripe
    band_h = 24
    pdf.set_fill_color(*C_BRAND)
    pdf.rect(0, 0, pdf.w, band_h, style="F")

    pdf.set_xy(pdf.l_margin, 6)
    pdf.set_font("Body", "B", 18)
    pdf.set_text_color(*C_WHITE)
    pdf.cell(width * 0.55, 7, "SHOPYNN")

    pdf.set_font("Body", "", 10)
    pdf.cell(width * 0.45, 7, "shopynn.app", align="R", new_x="LMARGIN", new_y="NEXT")

    pdf.set_x(pdf.l_margin)
    pdf.set_font("Body", "", 9.5)
    pdf.set_text_color(230, 242, 252)
    pdf.cell(0, 5, "Shop management for retailers in Ghana", new_x="LMARGIN", new_y="NEXT")

    pdf.set_y(band_h + 5)

    raw = _strip_md_comment(SRC.read_text(encoding="utf-8"))
    lines = raw.splitlines()
    i = 0

    def section_title(title: str):
        pdf.ln(2.2)
        pdf.set_font("Body", "B", 11)
        pdf.set_text_color(*C_BRAND)
        pdf.cell(0, 5.5, title, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(0.8)

    def body(text: str, size: float = 9):
        pdf.set_font("Body", "", size)
        pdf.set_text_color(*C_TEXT)
        pdf.multi_cell(width, 4.3, _inline(text), new_x="LMARGIN", new_y="NEXT")

    def bullet(text: str):
        # Small filled square, as in the original
        x0 = pdf.l_margin
        y0 = pdf.get_y()
        pdf.set_fill_color(*C_BRAND)
        pdf.rect(x0 + 0.4, y0 + 1.35, 1.6, 1.6, style="F")
        pdf.set_xy(x0 + 4.2, y0)
        pdf.set_font("Body", "", 9)
        pdf.set_text_color(*C_TEXT)
        pdf.multi_cell(width - 4.2, 4.2, _inline(text), new_x="LMARGIN", new_y="NEXT")

    while i < len(lines):
        line = lines[i].rstrip()
        if not line:
            i += 1
            continue
        if line.startswith("# "):
            i += 1
            continue
        if line.startswith("**") and line.endswith("**") and line.count("**") == 2:
            i += 1
            continue
        if line.startswith("## "):
            section_title(line[3:])
        elif line.startswith("|"):
            rows: list[list[str]] = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-+|:?", c) for c in cells if c):
                    rows.append(cells)
                i += 1
            i -= 1
            if not rows:
                i += 1
                continue
            col0 = width * 0.40
            col1 = width - col0
            line_h = 3.7
            pdf.set_draw_color(*C_BORDER)
            pdf.set_line_width(0.2)
            header = rows[0]
            pdf.set_fill_color(*C_BRAND)
            pdf.set_text_color(*C_WHITE)
            pdf.set_font("Body", "B", 8)
            pdf.cell(col0, 7.2, "  " + _inline(header[0]), border=1, fill=True, align="L")
            pdf.cell(col1, 7.2, "  " + _inline(header[1]), border=1, fill=True, align="L")
            pdf.ln(7.2)
            for r_i, cells in enumerate(rows[1:]):
                left = _inline(cells[0] if len(cells) > 0 else "")
                right = _inline(cells[1] if len(cells) > 1 else "")
                h = max(
                    _wrap_height(pdf, left, col0 - 4, line_h),
                    _wrap_height(pdf, right, col1 - 4, line_h),
                ) + 2.4
                if pdf.get_y() + h > pdf.h - 16:
                    break
                fill = C_BRAND_SOFT if r_i % 2 == 0 else C_WHITE
                y0 = pdf.get_y()
                pdf.set_fill_color(*fill)
                pdf.set_draw_color(*C_BORDER)
                pdf.rect(pdf.l_margin, y0, width, h, style="FD")
                # Column divider
                pdf.line(pdf.l_margin + col0, y0, pdf.l_margin + col0, y0 + h)
                pdf.set_xy(pdf.l_margin + 2, y0 + 1.1)
                pdf.set_font("Body", "B", 7.8)
                pdf.set_text_color(*C_TEXT)
                pdf.multi_cell(col0 - 4, line_h, left, new_x="RIGHT", new_y="TOP")
                pdf.set_xy(pdf.l_margin + col0 + 2, y0 + 1.1)
                pdf.set_font("Body", "", 7.8)
                pdf.set_text_color(*C_TEXT)
                pdf.multi_cell(col1 - 4, line_h, right, new_x="LMARGIN", new_y="NEXT")
                pdf.set_y(y0 + h)
            pdf.ln(1.5)
        elif line.startswith("- "):
            bullet(line[2:])
        else:
            body(line)
        i += 1

    pdf.output(str(OUT))
    return OUT


if __name__ == "__main__":
    path = build()
    print(f"{path}  (v{DOC_VERSION} · {DOC_UPDATED.isoformat()})")
