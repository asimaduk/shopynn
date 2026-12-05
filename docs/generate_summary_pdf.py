#!/usr/bin/env python3
"""Render docs/SHOPYNN_SUMMARY.md as the shareable one-page summary PDF.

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
LOGO = DOCS.parent / "apps" / "site" / "public" / "logo" / "shopynn-logo.png"

# Bump when regenerating with material changes.
DOC_VERSION = "2.0"
DOC_UPDATED = date(2026, 12, 5)

# App theme (Fuse default): slate primary + cyan secondary.
C_PRIMARY = (37, 47, 62)       # #252f3e
C_ACCENT = (34, 211, 238)      # #22d3ee
C_ACCENT_DARK = (12, 183, 226) # #0cb7e2
C_TEXT = (17, 24, 39)          # #111827
C_MUTED = (107, 114, 128)      # #6b7280
C_BORDER = (226, 232, 240)     # slate-200
C_PAPER = (255, 255, 255)
C_SURFACE = (246, 247, 249)    # #f6f7f9
C_HEAD_BG = (232, 249, 253)    # soft cyan wash
C_ROW_ALT = (250, 251, 252)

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
        self.set_y(-11)
        self.set_draw_color(*C_BORDER)
        self.set_line_width(0.2)
        self.line(self.l_margin, self.get_y(), self.w - self.r_margin, self.get_y())
        self.ln(1.5)
        self.set_font("Body", "", 7.5)
        self.set_text_color(*C_MUTED)
        left = f"Shopynn summary  ·  v{DOC_VERSION}  ·  {DOC_UPDATED.strftime('%-d %b %Y')}"
        right = "shopynn.app  ·  hello@shopynn.app"
        self.cell(self.epw * 0.58, 5, left, align="L")
        self.cell(self.epw * 0.42, 5, right, align="R")


def _wrap_height(pdf: FPDF, text: str, width: float, line_h: float) -> float:
    pdf.set_font("Body", "", 8)
    lines = pdf.multi_cell(width, line_h, text, dry_run=True, output="LINES")
    return max(line_h * 1.15, len(lines) * line_h)


def build() -> Path:
    pdf = SummaryPDF(format="A4", unit="mm")
    pdf.set_margins(12, 10, 12)
    pdf.set_auto_page_break(auto=False, margin=14)

    regular = _first_existing(FONT_CANDIDATES[""])
    bold = _first_existing(FONT_CANDIDATES["B"]) or regular
    if not regular:
        raise SystemExit("No TrueType font found for PDF body text.")
    pdf.add_font("Body", "", regular)
    pdf.add_font("Body", "B", bold)
    pdf.add_page()
    pdf.set_fill_color(*C_SURFACE)
    pdf.rect(0, 0, pdf.w, pdf.h, style="F")

    width = pdf.epw

    # Hero band
    band_h = 28
    pdf.set_fill_color(*C_PRIMARY)
    pdf.rect(0, 0, pdf.w, band_h, style="F")
    pdf.set_fill_color(*C_ACCENT)
    pdf.rect(0, band_h - 2.2, pdf.w, 2.2, style="F")

    if LOGO.exists():
        # White-friendly logo space on dark band
        pdf.image(str(LOGO), x=pdf.l_margin, y=5.5, h=9)

    pdf.set_xy(pdf.l_margin + (36 if LOGO.exists() else 0), 5.2)
    pdf.set_font("Body", "B", 18)
    pdf.set_text_color(255, 255, 255)
    pdf.cell(0, 8, "SHOPYNN", new_x="LMARGIN", new_y="NEXT")

    pdf.set_x(pdf.l_margin + (36 if LOGO.exists() else 0))
    pdf.set_font("Body", "", 9.5)
    pdf.set_text_color(189, 242, 250)  # secondary light
    pdf.cell(0, 5, "Shop management for retailers in Ghana", new_x="LMARGIN", new_y="NEXT")

    # Version chip (top-right of band)
    chip = f"v{DOC_VERSION}"
    pdf.set_font("Body", "B", 8)
    chip_w = pdf.get_string_width(chip) + 8
    chip_x = pdf.w - pdf.r_margin - chip_w
    pdf.set_fill_color(*C_ACCENT)
    pdf.set_xy(chip_x, 8)
    pdf.set_text_color(*C_PRIMARY)
    pdf.cell(chip_w, 6, chip, align="C", fill=True)

    pdf.set_y(band_h + 4)

    raw = _strip_md_comment(SRC.read_text(encoding="utf-8"))
    lines = raw.splitlines()
    i = 0

    def section_title(title: str):
        pdf.ln(1.2)
        pdf.set_font("Body", "B", 10.5)
        pdf.set_text_color(*C_PRIMARY)
        pdf.cell(0, 5.5, title, new_x="LMARGIN", new_y="NEXT")
        y = pdf.get_y()
        pdf.set_draw_color(*C_ACCENT)
        pdf.set_line_width(0.6)
        pdf.line(pdf.l_margin, y, pdf.l_margin + 14, y)
        pdf.set_draw_color(*C_BORDER)
        pdf.set_line_width(0.2)
        pdf.line(pdf.l_margin + 15, y, pdf.w - pdf.r_margin, y)
        pdf.ln(2)

    def body(text: str, size: float = 8.4, color=C_TEXT):
        pdf.set_font("Body", "", size)
        pdf.set_text_color(*color)
        pdf.multi_cell(width, 4.1, _inline(text), new_x="LMARGIN", new_y="NEXT")

    def bullet(text: str):
        pdf.set_font("Body", "", 8.2)
        pdf.set_text_color(*C_ACCENT_DARK)
        x0 = pdf.l_margin
        pdf.set_x(x0)
        pdf.cell(3.5, 4.0, "•")
        pdf.set_text_color(*C_TEXT)
        pdf.multi_cell(width - 3.5, 4.0, _inline(text), new_x="LMARGIN", new_y="NEXT")

    while i < len(lines):
        line = lines[i].rstrip()
        if not line:
            i += 1
            continue
        if line.startswith("# "):
            # Title already drawn in hero.
            i += 1
            continue
        if line.startswith("**") and line.endswith("**") and line.count("**") == 2:
            # Tagline under H1 — already in hero.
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
            col0 = width * 0.36
            col1 = width - col0
            line_h = 3.55
            pdf.set_draw_color(*C_BORDER)
            # Header
            header = rows[0]
            pdf.set_fill_color(*C_PRIMARY)
            pdf.set_text_color(255, 255, 255)
            pdf.set_font("Body", "B", 7.5)
            pdf.cell(col0, 5.2, _inline(header[0]), border=0, fill=True, align="L")
            pdf.cell(col1, 5.2, _inline(header[1]), border=0, fill=True, align="L")
            pdf.ln(5.2)
            for r_i, cells in enumerate(rows[1:]):
                left = _inline(cells[0] if len(cells) > 0 else "")
                right = _inline(cells[1] if len(cells) > 1 else "")
                h = max(
                    _wrap_height(pdf, left, col0 - 2.5, line_h),
                    _wrap_height(pdf, right, col1 - 2.5, line_h),
                ) + 1.2
                if pdf.get_y() + h > pdf.h - 16:
                    break
                fill = C_HEAD_BG if r_i % 2 == 0 else C_ROW_ALT
                y0 = pdf.get_y()
                pdf.set_fill_color(*fill)
                pdf.rect(pdf.l_margin, y0, width, h, style="F")
                pdf.set_xy(pdf.l_margin + 1.2, y0 + 0.6)
                pdf.set_font("Body", "B", 7.3)
                pdf.set_text_color(*C_PRIMARY)
                pdf.multi_cell(col0 - 2.5, line_h, left, new_x="RIGHT", new_y="TOP")
                pdf.set_xy(pdf.l_margin + col0 + 1.2, y0 + 0.6)
                pdf.set_font("Body", "", 7.3)
                pdf.set_text_color(*C_TEXT)
                pdf.multi_cell(col1 - 2.5, line_h, right, new_x="LMARGIN", new_y="NEXT")
                pdf.set_y(y0 + h)
            pdf.ln(1)
        elif line.startswith("- "):
            bullet(line[2:])
        else:
            body(line)
        i += 1

    pdf.output(str(OUT))
    return OUT


if __name__ == "__main__":
    path = build()
    print(f"{path}  (v{DOC_VERSION})")
