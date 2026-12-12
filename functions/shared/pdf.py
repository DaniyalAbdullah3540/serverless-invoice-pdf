"""A4 invoice PDF generation with fpdf2.

Why fpdf2: it is pure Python, so it runs on the Azure Functions
Consumption plan. WeasyPrint/HTML-to-PDF needs system libraries
(Pango/Cairo) that are not available there — see docs/plan.md decision D2.

Layout matches the frontend preview sheet: seller top-left, INVOICE
top-right, Billed To, navy table header, right-aligned totals, notes.
No Azure imports here, so this is unit-testable on its own.
"""

from __future__ import annotations

from datetime import date

from fpdf import FPDF

from .validation import compute_totals

NAVY = (10, 37, 64)  # #0A2540, same as the web hero / table header
AZURE = (0, 120, 212)  # #0078D4 accent bar
GREY = (91, 113, 134)
LINE = (217, 228, 238)


def _fmt(amount):
    return f"PKR {amount:,.2f}"


def _fmt_num(amount):
    return f"{amount:,.2f}"


def _pretty_date(iso):
    try:
        return date.fromisoformat(iso).strftime("%d %b %Y")
    except (TypeError, ValueError):
        return str(iso or "")


def _safe(text):
    """Core Helvetica is latin-1; replace anything it cannot encode."""
    return str(text or "").encode("latin-1", "replace").decode("latin-1")


class _InvoicePdf(FPDF):
    def __init__(self):
        super().__init__(orientation="P", unit="mm", format="A4")
        self.set_margins(15, 15, 15)
        self.set_auto_page_break(auto=True, margin=15)

    def table_header(self):
        self.set_fill_color(*NAVY)
        self.set_text_color(255, 255, 255)
        self.set_font("helvetica", "B", 9)
        self.cell(90, 8, "Description", fill=True)
        self.cell(20, 8, "Qty", align="R", fill=True)
        self.cell(35, 8, "Rate (PKR)", align="R", fill=True)
        self.cell(35, 8, "Amount (PKR)", align="R", fill=True)
        self.ln(8)
        self.set_text_color(16, 42, 67)


def generate_invoice_pdf(invoice):
    """Return the invoice PDF as bytes.

    `invoice` is the cleaned dict from validation.validate_invoice(), plus
    an "invoiceId". Totals are recomputed here rather than trusted.
    """
    items = invoice.get("items", [])
    totals = compute_totals(items, invoice.get("discount", 0), invoice.get("taxPercent", 0))
    seller = invoice.get("seller", {})
    buyer = invoice.get("buyer", {})

    pdf = _InvoicePdf()
    pdf.add_page()
    left, right = 15, 195  # A4 width 210mm minus 15mm margins

    # Azure accent bar across the top, like the preview sheet.
    pdf.set_fill_color(*AZURE)
    pdf.rect(0, 0, 210, 3, style="F")

    # --- Header: seller left, INVOICE right -------------------------------
    pdf.set_y(14)
    pdf.set_font("helvetica", "B", 15)
    pdf.set_text_color(16, 42, 67)
    pdf.set_x(left)
    pdf.cell(100, 7, _safe(seller.get("name")), new_x="LEFT", new_y="NEXT")
    pdf.set_font("helvetica", "", 9.5)
    pdf.set_text_color(55, 65, 81)
    for line in [seller.get("address"), seller.get("email"), seller.get("phone")]:
        if line:
            pdf.set_x(left)
            pdf.cell(100, 5, _safe(line), new_x="LEFT", new_y="NEXT")
    seller_bottom = pdf.get_y()

    pdf.set_y(14)
    pdf.set_font("helvetica", "B", 22)
    pdf.set_text_color(16, 42, 67)
    pdf.set_x(115)
    pdf.cell(80, 9, "INVOICE", align="R", new_x="LEFT", new_y="NEXT")
    pdf.set_font("helvetica", "B", 10)
    pdf.set_x(115)
    pdf.cell(80, 5.5, _safe(invoice.get("invoiceId", "")), align="R", new_x="LEFT", new_y="NEXT")
    pdf.set_font("helvetica", "", 9.5)
    pdf.set_text_color(55, 65, 81)
    for label, value in (
        ("Issued", _pretty_date(invoice.get("invoiceDate"))),
        ("Due", _pretty_date(invoice.get("dueDate"))),
    ):
        pdf.set_x(115)
        pdf.cell(80, 5, f"{label}: {value}", align="R", new_x="LEFT", new_y="NEXT")

    # --- Billed To ---------------------------------------------------------
    pdf.set_y(max(seller_bottom, pdf.get_y()) + 10)
    pdf.set_font("helvetica", "B", 8)
    pdf.set_text_color(*GREY)
    pdf.set_x(left)
    pdf.cell(100, 5, "BILLED TO", new_x="LEFT", new_y="NEXT")
    pdf.set_font("helvetica", "B", 12)
    pdf.set_text_color(16, 42, 67)
    pdf.set_x(left)
    pdf.cell(100, 6, _safe(buyer.get("name")), new_x="LEFT", new_y="NEXT")
    pdf.set_font("helvetica", "", 9.5)
    pdf.set_text_color(55, 65, 81)
    for line in [buyer.get("address"), buyer.get("email")]:
        if line:
            pdf.set_x(left)
            pdf.cell(100, 5, _safe(line), new_x="LEFT", new_y="NEXT")

    # --- Items table (header repeats if it spills to page 2) ---------------
    pdf.ln(6)
    pdf.table_header()
    pdf.set_font("helvetica", "", 9.5)
    for item in items:
        qty = item.get("qty", 0)
        rate = item.get("rate", 0)
        amount = qty * rate
        description = _safe(item.get("description"))
        # Row height depends on how many lines the description wraps to.
        lines = pdf.multi_cell(90, 5.5, description, dry_run=True, output="LINES")
        row_h = max(7.5, len(lines) * 5.5 + 2)
        if pdf.get_y() + row_h > 272:  # near the bottom margin: new page
            pdf.add_page()
            pdf.table_header()
            pdf.set_font("helvetica", "", 9.5)
        y = pdf.get_y()
        pdf.set_xy(left, y)
        pdf.multi_cell(90, 5.5, description)
        pdf.set_xy(105, y)
        pdf.cell(20, 5.5, f"{qty:g}", align="R")
        pdf.set_xy(125, y)
        pdf.cell(35, 5.5, _fmt_num(rate), align="R")
        pdf.set_xy(160, y)
        pdf.cell(35, 5.5, _fmt_num(amount), align="R")
        pdf.set_y(y + row_h)
        pdf.set_draw_color(*LINE)
        pdf.line(left, pdf.get_y(), right, pdf.get_y())

    # --- Totals (right-aligned block) --------------------------------------
    pdf.ln(4)
    totals_x = 120

    def total_row(label, value, bold=False, size=10):
        pdf.set_font("helvetica", "B" if bold else "", size)
        pdf.set_text_color(16, 42, 67)
        pdf.set_x(totals_x)
        pdf.cell(40, 6, label)
        pdf.cell(35, 6, value, align="R", new_x="LEFT", new_y="NEXT")

    total_row("Subtotal", _fmt(totals["subtotal"]))
    if totals["discount"] > 0:
        total_row("Discount", f"-{_fmt(totals['discount'])}")
    if totals["taxPercent"] > 0:
        total_row(f"Tax ({totals['taxPercent']:g}%)", _fmt(totals["tax"]))
    pdf.set_draw_color(16, 42, 67)
    pdf.set_line_width(0.4)
    pdf.line(totals_x, pdf.get_y() + 1, right, pdf.get_y() + 1)
    pdf.set_y(pdf.get_y() + 3)
    total_row("Grand Total", _fmt(totals["grand"]), bold=True, size=12)

    # --- Notes + thanks ------------------------------------------------------
    notes = (invoice.get("notes") or "").strip()
    if notes:
        pdf.ln(10)
        pdf.set_font("helvetica", "B", 8)
        pdf.set_text_color(*GREY)
        pdf.set_x(left)
        pdf.cell(100, 5, "NOTES", new_x="LEFT", new_y="NEXT")
        pdf.set_font("helvetica", "", 9.5)
        pdf.set_text_color(55, 65, 81)
        pdf.set_x(left)
        pdf.multi_cell(180, 5.5, _safe(notes))

    pdf.ln(12)
    pdf.set_font("helvetica", "", 10)
    pdf.set_text_color(*GREY)
    pdf.set_x(left)
    pdf.cell(180, 6, "Thank you for your business.", align="C")

    return bytes(pdf.output())
