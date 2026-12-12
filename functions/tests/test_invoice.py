"""Unit tests for the Azure-free shared logic (validation, totals, PDF).

Run from the functions/ folder:
    python -m pytest tests/ -q
    # or, with no pytest installed:
    python -m unittest discover -s tests -v
"""

import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from shared.pdf import generate_invoice_pdf  # noqa: E402
from shared.validation import compute_totals, validate_invoice  # noqa: E402

VALID = {
    "seller": {
        "name": "Example Store, Lahore",
        "email": "hello@example.com",
        "phone": "0300-0000000",
        "address": "Main Boulevard, Lahore",
    },
    "buyer": {"name": "Ali Raza", "email": "ali@example.com", "address": "Gulberg, Lahore"},
    "invoiceDate": "2026-12-12",
    "dueDate": "2026-12-26",
    "currency": "PKR",
    "items": [
        {"description": "Logo design", "qty": 1, "rate": 15000},
        {"description": "Business cards printing", "qty": 2, "rate": 2500},
    ],
    "taxPercent": 0,
    "discount": 0,
    "notes": "Please pay by bank transfer and share the receipt.",
}


class TotalsTests(unittest.TestCase):
    def test_sample_invoice_totals_20000(self):
        totals = compute_totals(VALID["items"], discount=0, tax_percent=0)
        self.assertEqual(totals["subtotal"], 20000)
        self.assertEqual(totals["tax"], 0)
        self.assertEqual(totals["grand"], 20000)

    def test_tax_applies_after_discount(self):
        # (20000 - 2000) * 10% = 1800 tax, grand = 19800.
        totals = compute_totals(VALID["items"], discount=2000, tax_percent=10)
        self.assertEqual(totals["tax"], 1800)
        self.assertEqual(totals["grand"], 19800)


class ValidationTests(unittest.TestCase):
    def test_valid_invoice_passes_and_is_cleaned(self):
        cleaned, errors = validate_invoice(copy.deepcopy(VALID))
        self.assertEqual(errors, {})
        self.assertEqual(cleaned["currency"], "PKR")
        self.assertEqual(cleaned["totals"]["grand"], 20000)
        self.assertEqual(cleaned["items"][1]["amount"], 5000)

    def test_missing_buyer_name_and_bad_emails(self):
        data = copy.deepcopy(VALID)
        data["buyer"]["name"] = ""
        data["seller"]["email"] = "not-an-email"
        data["buyer"]["email"] = ""
        _, errors = validate_invoice(data)
        self.assertIn("buyer.name", errors)
        self.assertIn("seller.email", errors)
        self.assertIn("buyer.email", errors)

    def test_due_date_before_invoice_date(self):
        data = copy.deepcopy(VALID)
        data["dueDate"] = "2026-12-01"
        _, errors = validate_invoice(data)
        self.assertIn("dueDate", errors)

    def test_item_rules(self):
        data = copy.deepcopy(VALID)
        data["items"] = [{"description": "", "qty": 0, "rate": ""}]
        _, errors = validate_invoice(data)
        self.assertIn("items[0].description", errors)
        self.assertIn("items[0].qty", errors)
        self.assertIn("items[0].rate", errors)

    def test_too_many_items_discount_and_tax(self):
        data = copy.deepcopy(VALID)
        data["items"] = [{"description": "x", "qty": 1, "rate": 1}] * 21
        data["discount"] = 999999
        data["taxPercent"] = 101
        _, errors = validate_invoice(data)
        self.assertIn("items", errors)
        self.assertIn("discount", errors)
        self.assertIn("taxPercent", errors)


class PdfTests(unittest.TestCase):
    def test_pdf_bytes_are_a_real_pdf(self):
        cleaned, errors = validate_invoice(copy.deepcopy(VALID))
        self.assertEqual(errors, {})
        cleaned["invoiceId"] = "INV-20261212-0001"
        pdf = generate_invoice_pdf(cleaned)
        self.assertTrue(pdf.startswith(b"%PDF"))
        self.assertGreater(len(pdf), 1000)


if __name__ == "__main__":
    unittest.main()
