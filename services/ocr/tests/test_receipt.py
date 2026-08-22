from datetime import date

from app.parsers import parse_receipt
from helpers import render

REF = date(2026, 8, 22)

# A typical Philippine supermarket receipt: merchant banner, BIR block,
# itemised body with right-aligned prices, VAT breakdown, then the total.
SUPERMARKET = [
    (0, 12, "SM SUPERMARKET"),
    (1, 10, "SM City General Santos"),
    (2, 12, "VAT REG TIN: 123-456-789-0001"),
    (3, 10, "OFFICIAL RECEIPT NO: OR-889231"),
    (4, 10, "Date: 08/14/2026  14:32"),
    (6, 2, "Bear Brand Milk 1L"),
    (6, 40, "289.00"),
    (7, 2, "2 x Lucky Me Pancit Canton"),
    (7, 40, "36.00"),
    (8, 2, "Bounty Fresh Eggs Tray"),
    (8, 40, "245.50"),
    (10, 2, "SUBTOTAL"),
    (10, 40, "570.50"),
    (11, 2, "VAT AMOUNT"),
    (11, 40, "61.13"),
    (12, 2, "TOTAL AMOUNT DUE"),
    (12, 40, "570.50"),
    (13, 2, "CASH TENDERED"),
    (13, 40, "1,000.00"),
    (14, 2, "CHANGE"),
    (14, 40, "429.50"),
    (16, 8, "THANK YOU FOR SHOPPING"),
]


class TestSupermarketReceipt:
    def setup_method(self):
        self.result = parse_receipt(render(SUPERMARKET), reference_date=REF)

    def test_merchant(self):
        assert self.result.merchant == "SM SUPERMARKET"

    def test_date(self):
        assert self.result.transaction_date == date(2026, 8, 14)

    def test_total_prefers_labelled_line_over_cash_tendered(self):
        # 1,000.00 is the larger number on the receipt but it is the cash given.
        assert self.result.total == 570.50

    def test_subtotal_and_vat(self):
        assert self.result.subtotal == 570.50
        assert self.result.vat == 61.13

    def test_tin(self):
        assert self.result.tin == "123-456-789-0001"

    def test_invoice_number(self):
        assert self.result.invoice_number == "OR-889231"

    def test_line_items_exclude_totals_and_change(self):
        descriptions = [i.description for i in self.result.line_items]
        assert "Bear Brand Milk 1L" in descriptions
        assert "Bounty Fresh Eggs Tray" in descriptions
        assert not any("CHANGE" in d.upper() for d in descriptions)
        assert not any("SUBTOTAL" in d.upper() for d in descriptions)

    def test_quantity_and_unit_price(self):
        pancit = next(i for i in self.result.line_items if "Pancit" in i.description)
        assert pancit.quantity == 2
        assert pancit.unit_price == 18.00

    def test_confidence_reported(self):
        assert self.result.field_confidence["total"] > 0.5


GCASH = [
    (0, 14, "GCash"),
    (1, 10, "Payment Successful"),
    (3, 4, "Amount"),
    (3, 30, "PHP 1,250.00"),
    (4, 4, "Sent to"),
    (4, 30, "MERALCO"),
    (5, 4, "Date"),
    (5, 30, "Aug 03, 2026"),
    (6, 4, "Ref No: 9012345678901"),
    (8, 4, "Total Amount Due"),
    (8, 30, "1,250.00"),
]


class TestWalletReceipt:
    def setup_method(self):
        self.result = parse_receipt(render(GCASH), reference_date=REF)

    def test_total(self):
        assert self.result.total == 1250.00

    def test_date(self):
        assert self.result.transaction_date == date(2026, 8, 3)

    def test_payment_method_detected(self):
        assert self.result.payment_method == "GCash"


class TestDegradedInput:
    def test_empty_document(self):
        result = parse_receipt([], reference_date=REF)
        assert result.total is None
        assert result.warnings

    def test_total_inferred_when_unlabelled(self):
        spec = [
            (0, 10, "TINDAHAN NI ALING NENA"),
            (2, 2, "Softdrinks"),
            (2, 30, "35.00"),
            (3, 2, "Chicharon"),
            (3, 30, "120.00"),
        ]
        result = parse_receipt(render(spec), reference_date=REF)
        assert result.total == 120.00
        assert any("inferred" in w for w in result.warnings)
        # The caller must be able to see that this figure is a guess.
        assert result.field_confidence["total"] < 0.5
