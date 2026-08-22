"""Bank / e-wallet statement parser: OCR lines -> transaction rows.

Statement layouts differ per bank, but they share a shape: each transaction is
one row starting with a date, followed by a description, followed by one or two
right-aligned money columns (amount, and often a running balance).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date

from .layout import Line, page_width, plain_text
from .patterns import (
    BANK_PROFILES,
    CREDIT_KEYWORDS,
    DEBIT_KEYWORDS,
    MONEY_TOKEN_RE,
    STATEMENT_SKIP_KEYWORDS,
    detect_bank,
    parse_amount,
    parse_date,
)

# A row must begin with something date-like for us to treat it as a transaction.
ROW_DATE_RE = re.compile(
    r"^\s*(\d{1,2}[-/]\d{1,2}(?:[-/]\d{2,4})?"
    r"|20\d{2}[-/]\d{1,2}[-/]\d{1,2}"
    r"|[A-Za-z]{3,9}\.?\s+\d{1,2}(?:,?\s*\d{2,4})?"
    r"|\d{1,2}\s+[A-Za-z]{3,9}\.?(?:,?\s*\d{2,4})?)"
)


@dataclass
class StatementRow:
    transaction_date: date | None
    description: str
    amount: float
    direction: str  # "debit" | "credit"
    balance: float | None = None
    confidence: float = 0.0
    page: int = 1

    def to_dict(self) -> dict:
        return {
            "date": self.transaction_date.isoformat() if self.transaction_date else None,
            "description": self.description,
            "amount": round(abs(self.amount), 2),
            "direction": self.direction,
            "type": "income" if self.direction == "credit" else "expense",
            "balance": round(self.balance, 2) if self.balance is not None else None,
            "confidence": round(self.confidence, 4),
            "page": self.page,
        }


@dataclass
class StatementResult:
    bank: str | None = None
    bank_label: str | None = None
    account_hint: str | None = None
    period_start: date | None = None
    period_end: date | None = None
    currency: str = "PHP"
    rows: list[StatementRow] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def total_credits(self) -> float:
        return round(sum(r.amount for r in self.rows if r.direction == "credit"), 2)

    @property
    def total_debits(self) -> float:
        return round(sum(r.amount for r in self.rows if r.direction == "debit"), 2)

    def to_dict(self) -> dict:
        return {
            "bank": self.bank,
            "bank_label": self.bank_label,
            "account_hint": self.account_hint,
            "period_start": self.period_start.isoformat() if self.period_start else None,
            "period_end": self.period_end.isoformat() if self.period_end else None,
            "currency": self.currency,
            "row_count": len(self.rows),
            "total_credits": self.total_credits,
            "total_debits": self.total_debits,
            "rows": [r.to_dict() for r in self.rows],
            "warnings": self.warnings,
        }


ACCOUNT_RE = re.compile(r"(?:account(?:\s*(?:no|number|#))?|card(?:\s*(?:no|number))?)\s*[:#]?\s*([X\*\d][X\*\d\- ]{5,22})", re.I)


def _row_money(line: Line) -> list[tuple[float, float]]:
    values: list[tuple[float, float]] = []
    for block in line.blocks:
        for match in MONEY_TOKEN_RE.finditer(block.text):
            value = parse_amount(match.group(0))
            if value is not None:
                values.append((value, block.left))
    return values


def _classify(description: str, amount: float, explicit_negative: bool) -> str:
    """Decide whether a row is money in or money out."""
    if explicit_negative or amount < 0:
        return "debit"
    lowered = description.lower()
    credit_hits = sum(1 for kw in CREDIT_KEYWORDS if kw in lowered)
    debit_hits = sum(1 for kw in DEBIT_KEYWORDS if kw in lowered)
    if credit_hits > debit_hits:
        return "credit"
    if debit_hits > credit_hits:
        return "debit"
    # Statements are dominated by spending, so an unlabelled row defaults out.
    return "debit"


def _strip_money(text: str) -> str:
    cleaned = text
    for match in reversed(list(MONEY_TOKEN_RE.finditer(cleaned))):
        cleaned = cleaned[: match.start()] + cleaned[match.end() :]
    return re.sub(r"\s{2,}", " ", cleaned).strip(" -*:|")


def parse_statement(
    lines: list[Line],
    *,
    bank: str | None = None,
    reference_date: date | None = None,
) -> StatementResult:
    """Parse grouped OCR lines into statement rows."""
    result = StatementResult()
    if not lines:
        result.warnings.append("No text was detected in the document.")
        return result

    text = plain_text(lines)
    result.bank = (bank or detect_bank(text) or None)
    if result.bank:
        result.bank = result.bank.upper()
        profile = BANK_PROFILES.get(result.bank)
        result.bank_label = profile["label"] if profile else result.bank
    else:
        result.warnings.append("Bank could not be identified from the document.")

    account_match = ACCOUNT_RE.search(text)
    if account_match:
        result.account_hint = account_match.group(1).strip()[-8:]

    all_blocks = [b for ln in lines for b in ln.blocks]
    width = page_width(all_blocks)

    seen_dates: list[date] = []
    last_date: date | None = None

    for line in lines:
        raw = line.text.strip()
        lowered = raw.lower()
        if not raw or any(kw in lowered for kw in STATEMENT_SKIP_KEYWORDS):
            continue

        date_match = ROW_DATE_RE.match(raw)
        if not date_match:
            continue

        row_date = parse_date(date_match.group(1), reference_date) or last_date
        if row_date:
            last_date = row_date
            seen_dates.append(row_date)

        money = [(v, x) for v, x in _row_money(line) if x >= width * 0.45]
        if not money:
            continue
        money.sort(key=lambda t: t[1])

        balance = None
        if len(money) >= 2:
            # Right-most column is the running balance; the one before it is
            # the transaction amount.
            balance = money[-1][0]
            amount = money[-2][0]
        else:
            amount = money[0][0]

        description = _strip_money(raw)
        description = ROW_DATE_RE.sub("", description, count=1).strip(" -*:|")
        if len(description) < 2:
            continue

        explicit_negative = amount < 0
        direction = _classify(description, amount, explicit_negative)

        result.rows.append(
            StatementRow(
                transaction_date=row_date,
                description=description,
                amount=abs(amount),
                direction=direction,
                balance=balance,
                confidence=line.confidence,
                page=line.page,
            )
        )

    if seen_dates:
        result.period_start = min(seen_dates)
        result.period_end = max(seen_dates)
    if not result.rows:
        result.warnings.append("No transaction rows were recognised; the layout may need a bank profile.")

    return result
