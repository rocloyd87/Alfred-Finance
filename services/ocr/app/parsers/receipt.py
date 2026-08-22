"""Receipt parser: OCR lines -> a transaction-shaped record.

Tuned for Philippine POS receipts (BIR official receipts, mall POS slips,
GCash/Maya payment confirmations), which put the merchant at the top, an
itemised body in the middle, and a right-aligned total near the bottom.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date

from .layout import Line, page_width, plain_text
from .patterns import (
    INVOICE_RE,
    MERCHANT_NOISE,
    MONEY_TOKEN_RE,
    TIN_RE,
    TOTAL_KEYWORDS,
    TOTAL_NEGATIVE_KEYWORDS,
    VAT_KEYWORDS,
    parse_amount,
    parse_date,
)

QTY_RE = re.compile(r"^\s*(?P<qty>\d{1,3})\s*(?:x|X|@|pcs?\.?|pc\.?)\s*", re.I)
_DIGIT_HEAVY_RE = re.compile(r"^[\d\s\W]+$")


@dataclass
class LineItem:
    description: str
    amount: float
    quantity: float | None = None
    unit_price: float | None = None
    confidence: float = 0.0

    def to_dict(self) -> dict:
        return {
            "description": self.description,
            "amount": round(self.amount, 2),
            "quantity": self.quantity,
            "unit_price": round(self.unit_price, 2) if self.unit_price is not None else None,
            "confidence": round(self.confidence, 4),
        }


@dataclass
class ReceiptResult:
    merchant: str | None = None
    transaction_date: date | None = None
    total: float | None = None
    subtotal: float | None = None
    vat: float | None = None
    currency: str = "PHP"
    tin: str | None = None
    invoice_number: str | None = None
    payment_method: str | None = None
    line_items: list[LineItem] = field(default_factory=list)
    field_confidence: dict[str, float] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "merchant": self.merchant,
            "date": self.transaction_date.isoformat() if self.transaction_date else None,
            "total": round(self.total, 2) if self.total is not None else None,
            "subtotal": round(self.subtotal, 2) if self.subtotal is not None else None,
            "vat": round(self.vat, 2) if self.vat is not None else None,
            "currency": self.currency,
            "tin": self.tin,
            "invoice_number": self.invoice_number,
            "payment_method": self.payment_method,
            "line_items": [item.to_dict() for item in self.line_items],
            "field_confidence": {k: round(v, 4) for k, v in self.field_confidence.items()},
            "warnings": self.warnings,
        }


PAYMENT_HINTS = {
    "gcash": "GCash",
    "maya": "Maya",
    "paymaya": "Maya",
    "grabpay": "GrabPay",
    "credit card": "Credit Card",
    "debit card": "Debit Card",
    "mastercard": "Credit Card",
    "visa": "Credit Card",
    "cash": "Cash",
}


def _money_tokens(line: Line) -> list[tuple[float, float]]:
    """(value, left_x) for every money-looking token on a line."""
    out: list[tuple[float, float]] = []
    for block in line.blocks:
        for match in MONEY_TOKEN_RE.finditer(block.text):
            value = parse_amount(match.group(0))
            if value is not None:
                out.append((value, block.left))
    return out


def _is_noise(text: str) -> bool:
    lowered = text.lower()
    if len(text.strip()) < 3:
        return True
    if _DIGIT_HEAVY_RE.match(text):
        return True
    return any(noise in lowered for noise in MERCHANT_NOISE)


def _extract_merchant(lines: list[Line]) -> tuple[str | None, float]:
    """The merchant is normally the tallest non-noise text near the top."""
    candidates = []
    for index, line in enumerate(lines[:6]):
        if _is_noise(line.text):
            continue
        height = max((b.height for b in line.blocks), default=1.0)
        # Prefer big text, then earlier lines.
        candidates.append((height, -index, line))
    if not candidates:
        return None, 0.0
    candidates.sort(reverse=True, key=lambda c: (c[0], c[1]))
    best = candidates[0][2]
    return re.sub(r"\s{2,}", " ", best.text).strip(" -*:"), best.confidence


def _find_labelled_amount(
    lines: list[Line],
    keywords: tuple[str, ...],
    width: float,
    *,
    reject: tuple[str, ...] = (),
) -> tuple[float | None, float]:
    """Find the amount on the last line whose label matches `keywords`.

    Receipts repeat the word "total" (total items, subtotal, total due), so the
    search runs bottom-up and rejects lines carrying a disqualifying word.
    """
    for idx in range(len(lines) - 1, -1, -1):
        line = lines[idx]
        lowered = line.text.lower()
        if any(bad in lowered for bad in reject):
            continue
        matched = next((kw for kw in keywords if kw in lowered), None)
        if not matched:
            continue

        tokens = _money_tokens(line)
        if tokens:
            # The value is the right-most number on the label's row.
            value = max(tokens, key=lambda t: t[1])[0]
            return abs(value), line.confidence

        # Some layouts push the figure onto the following line.
        for following in lines[idx + 1 : idx + 3]:
            tokens = _money_tokens(following)
            if tokens:
                value = max(tokens, key=lambda t: t[1])[0]
                return abs(value), min(line.confidence, following.confidence)
    return None, 0.0


def _extract_line_items(lines: list[Line], width: float, total: float | None) -> list[LineItem]:
    items: list[LineItem] = []
    for line in lines:
        lowered = line.text.lower()
        if any(kw in lowered for kw in TOTAL_KEYWORDS) or any(kw in lowered for kw in TOTAL_NEGATIVE_KEYWORDS):
            continue
        if any(kw in lowered for kw in VAT_KEYWORDS):
            continue

        tokens = _money_tokens(line)
        if not tokens:
            continue

        # The price must sit in the right-hand column; otherwise this is prose
        # that happens to contain a number.
        value, left = max(tokens, key=lambda t: t[1])
        if left < width * 0.5:
            continue

        description = line.text
        for match in reversed(list(MONEY_TOKEN_RE.finditer(description))):
            description = description[: match.start()] + description[match.end() :]
        description = re.sub(r"\s{2,}", " ", description).strip(" -*:x@")

        quantity = None
        unit_price = None
        qty_match = QTY_RE.match(line.text)
        if qty_match:
            quantity = float(qty_match.group("qty"))
            description = QTY_RE.sub("", description).strip(" -*:")
            if quantity:
                unit_price = round(abs(value) / quantity, 2)

        if len(description) < 2 or _DIGIT_HEAVY_RE.match(description):
            continue
        if total is not None and abs(value) > abs(total) + 0.01:
            continue

        items.append(
            LineItem(
                description=description,
                amount=abs(value),
                quantity=quantity,
                unit_price=unit_price,
                confidence=line.confidence,
            )
        )
    return items


def _detect_payment_method(text: str) -> str | None:
    lowered = text.lower()
    for hint, label in PAYMENT_HINTS.items():
        if hint in lowered:
            return label
    return None


def parse_receipt(lines: list[Line], *, reference_date: date | None = None) -> ReceiptResult:
    """Parse grouped OCR lines into a structured receipt."""
    result = ReceiptResult()
    if not lines:
        result.warnings.append("No text was detected in the image.")
        return result

    all_blocks = [b for ln in lines for b in ln.blocks]
    width = page_width(all_blocks)
    text = plain_text(lines)

    result.merchant, merchant_conf = _extract_merchant(lines)
    result.field_confidence["merchant"] = merchant_conf

    result.transaction_date = parse_date(text, reference_date)
    result.field_confidence["date"] = 0.9 if result.transaction_date else 0.0
    if not result.transaction_date:
        result.warnings.append("No date found; defaulting is left to the client.")

    total, total_conf = _find_labelled_amount(
        lines, TOTAL_KEYWORDS, width, reject=TOTAL_NEGATIVE_KEYWORDS
    )
    if total is None:
        # Last resort: the biggest peso figure on the receipt is almost always
        # the amount charged.
        amounts = [abs(v) for ln in lines for v, _ in _money_tokens(ln)]
        if amounts:
            total = max(amounts)
            total_conf = 0.4
            result.warnings.append("Total was inferred from the largest amount, not a labelled line.")
    result.total = total
    result.field_confidence["total"] = total_conf

    subtotal, subtotal_conf = _find_labelled_amount(lines, ("subtotal", "sub total", "sub-total"), width)
    result.subtotal = subtotal
    if subtotal is not None:
        result.field_confidence["subtotal"] = subtotal_conf

    vat, vat_conf = _find_labelled_amount(lines, VAT_KEYWORDS, width, reject=("vatable", "vat exempt", "zero rated"))
    result.vat = vat
    if vat is not None:
        result.field_confidence["vat"] = vat_conf

    tin_match = TIN_RE.search(text)
    if tin_match:
        result.tin = re.sub(r"[\s]", "-", tin_match.group(1).strip())

    invoice_match = INVOICE_RE.search(text)
    if invoice_match:
        result.invoice_number = invoice_match.group(1)

    result.payment_method = _detect_payment_method(text)
    result.line_items = _extract_line_items(lines, width, result.total)

    if result.total is None:
        result.warnings.append("No total could be determined; review before saving.")
    if result.merchant is None:
        result.warnings.append("No merchant name could be determined.")

    return result
