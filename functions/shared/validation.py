"""Invoice validation + totals.

Mirrors the frontend rules in frontend/src/lib/invoice.js. The HTTP trigger
runs this before anything is queued, so a bad invoice never reaches the
worker. Pure standard library — no Azure imports.
"""

from __future__ import annotations

import re
from datetime import date

MAX_ITEMS = 20
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _num(value, default=None):
    """Coerce to float, returning `default` for missing/non-numeric input."""
    if value is None or value == "":
        return default
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def compute_totals(items, discount=0, tax_percent=0):
    """Totals are always derived, never trusted from the client.

    Tax applies to (subtotal - discount), matching the frontend and the
    PDF layout. Amounts are rounded to 2 decimals for display/storage.
    """
    subtotal = sum(_num(i.get("qty"), 0) * _num(i.get("rate"), 0) for i in items)
    discount_value = max(0.0, _num(discount, 0))
    tax_pct = max(0.0, _num(tax_percent, 0))
    taxable = max(0.0, subtotal - discount_value)
    tax = taxable * tax_pct / 100
    return {
        "subtotal": round(subtotal, 2),
        "discount": round(discount_value, 2),
        "taxPercent": tax_pct,
        "tax": round(tax, 2),
        "grand": round(taxable + tax, 2),
    }


def _parse_date(value):
    if not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def validate_invoice(data):
    """Validate a POST /api/invoices body.

    Returns (cleaned, errors). `cleaned` is the normalised invoice dict to
    enqueue (only meaningful when errors is empty); `errors` maps dotted
    field names to messages, e.g. {"buyer.name": "Client name is required."}
    """
    errors = {}
    if not isinstance(data, dict):
        return None, {"body": "Request body must be a JSON object."}

    seller = data.get("seller") or {}
    buyer = data.get("buyer") or {}
    if not isinstance(seller, dict):
        seller, errors["seller"] = {}, "Seller must be an object."
    if not isinstance(buyer, dict):
        buyer, errors["buyer"] = {}, "Buyer must be an object."

    def text(obj, key):
        value = obj.get(key, "")
        return value.strip() if isinstance(value, str) else ""

    seller_name = text(seller, "name")
    seller_email = text(seller, "email")
    buyer_name = text(buyer, "name")
    buyer_email = text(buyer, "email")

    if not (2 <= len(seller_name) <= 100):
        errors["seller.name"] = "Business name is required."
    if not _EMAIL_RE.match(seller_email):
        errors["seller.email"] = "Enter a valid email address."
    if not (2 <= len(buyer_name) <= 100):
        errors["buyer.name"] = "Client name is required."
    if not _EMAIL_RE.match(buyer_email):
        errors["buyer.email"] = "Enter a valid email address."

    invoice_date_raw = data.get("invoiceDate", "")
    due_date_raw = data.get("dueDate", "")
    invoice_date = _parse_date(invoice_date_raw)
    due_date = _parse_date(due_date_raw)
    if invoice_date is None:
        errors["invoiceDate"] = "Invoice date is required."
    if due_date is None:
        errors["dueDate"] = "Due date is required."
    elif invoice_date is not None and due_date < invoice_date:
        errors["dueDate"] = "Due date cannot be before the invoice date."

    currency = data.get("currency", "PKR")
    if currency != "PKR":
        errors["currency"] = "Only PKR is supported."

    raw_items = data.get("items")
    items = []
    if not isinstance(raw_items, list) or not (1 <= len(raw_items) <= MAX_ITEMS):
        errors["items"] = f"Add between 1 and {MAX_ITEMS} items."
        raw_items = raw_items if isinstance(raw_items, list) else []
    for index, raw in enumerate(raw_items):
        raw = raw if isinstance(raw, dict) else {}
        description = text(raw, "description")
        qty = _num(raw.get("qty"))
        rate = _num(raw.get("rate"))
        if not (1 <= len(description) <= 120):
            errors[f"items[{index}].description"] = "Description is required."
        if qty is None or not (0 < qty <= 10000):
            errors[f"items[{index}].qty"] = "Qty must be more than 0."
        if rate is None or not (0 <= rate <= 10000000):
            errors[f"items[{index}].rate"] = "Enter a valid rate."
        items.append(
            {
                "description": description,
                "qty": qty or 0,
                "rate": rate or 0,
                "amount": round((qty or 0) * (rate or 0), 2),
            }
        )

    discount = _num(data.get("discount"), 0)
    tax_percent = _num(data.get("taxPercent"), 0)
    totals = compute_totals(items, discount, tax_percent)
    if discount is None or discount < 0:
        errors["discount"] = "Discount cannot be negative."
    elif discount > totals["subtotal"]:
        errors["discount"] = "Discount cannot be more than the subtotal."
    if tax_percent is None or not (0 <= tax_percent <= 100):
        errors["taxPercent"] = "Tax must be between 0 and 100%."

    notes = data.get("notes", "")
    notes = notes.strip() if isinstance(notes, str) else ""
    if len(notes) > 500:
        errors["notes"] = "Notes must be 500 characters or fewer."

    cleaned = {
        "seller": {
            "name": seller_name,
            "email": seller_email,
            "phone": text(seller, "phone"),
            "address": text(seller, "address"),
        },
        "buyer": {
            "name": buyer_name,
            "email": buyer_email,
            "address": text(buyer, "address"),
        },
        "invoiceDate": invoice_date_raw,
        "dueDate": due_date_raw,
        "currency": "PKR",
        "items": items,
        "taxPercent": tax_percent or 0,
        "discount": discount or 0,
        "notes": notes,
        "totals": totals,
    }
    return cleaned, errors
