"""Shared lexical patterns for Philippine receipts and bank statements.

Kept free of any PaddleOCR import so the parsing layer stays unit-testable
without the inference stack installed.
"""

from __future__ import annotations

import re
from datetime import date, datetime

# --- Amounts --------------------------------------------------------------

PESO_MARKER = r"(?:PHP|Php|php|PhP|₱|P)"

# A "money-looking" token needs either thousands separators or exactly two
# decimal places, so quantities and reference numbers are not mistaken for
# amounts. Parentheses or a trailing DR mark the value negative.
MONEY_TOKEN_RE = re.compile(
    r"(?:(?P<open>\()\s*)?"
    rf"(?:{PESO_MARKER}\s*)?"
    r"(?P<amount>\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\d+\.\d{2})"
    r"(?:\s*(?P<close>\)))?"
    r"(?:\s*(?P<sign>CR|DR|cr|dr)\b)?"
)

# Looser form used when a field is already known to hold an amount.
AMOUNT_RE = re.compile(
    r"(?:(?P<open>\()\s*)?"
    rf"(?:{PESO_MARKER}\s*)?"
    r"(?P<amount>\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)"
    r"(?:\s*(?P<close>\)))?"
    r"(?:\s*(?P<sign>CR|DR|cr|dr)\b)?"
)

# --- Dates ----------------------------------------------------------------

MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
    "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}

_MONTH_ALT = "|".join(sorted(MONTHS, key=len, reverse=True))

DATE_PATTERNS: tuple[tuple[re.Pattern, str], ...] = (
    # 2026-01-05 / 2026/01/05
    (re.compile(r"\b(?P<y>20\d{2})[-/](?P<m>\d{1,2})[-/](?P<d>\d{1,2})\b"), "ymd"),
    # Jan 05, 2026 / January 5 2026
    (re.compile(rf"\b(?P<mon>{_MONTH_ALT})\.?\s+(?P<d>\d{{1,2}})(?:st|nd|rd|th)?,?\s+(?P<y>\d{{2,4}})\b", re.I), "mdy_text"),
    # 05 Jan 2026
    (re.compile(rf"\b(?P<d>\d{{1,2}})\s+(?P<mon>{_MONTH_ALT})\.?,?\s+(?P<y>\d{{2,4}})\b", re.I), "dmy_text"),
    # 01/05/2026 - Philippine receipts and card slips are month-first.
    (re.compile(r"\b(?P<m>\d{1,2})[-/](?P<d>\d{1,2})[-/](?P<y>\d{2,4})\b"), "mdy"),
    # 05 Jan / Jan 05 - statement rows often omit the year.
    (re.compile(rf"\b(?P<mon>{_MONTH_ALT})\.?\s+(?P<d>\d{{1,2}})\b", re.I), "md_text"),
    (re.compile(rf"\b(?P<d>\d{{1,2}})\s*(?P<mon>{_MONTH_ALT})\b", re.I), "dm_text"),
)

TIME_RE = re.compile(r"\b([01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\s*(?:[AaPp]\.?[Mm]\.?)?\b")

# --- Receipt keywords -----------------------------------------------------

# Ordered most specific first; the first keyword that matches a line wins.
TOTAL_KEYWORDS = (
    "total amount due", "amount due", "grand total", "total due",
    "net amount", "amount paid", "total payment", "total sales", "total",
)

# Lines that look like a total but are not the one we want.
TOTAL_NEGATIVE_KEYWORDS = (
    "subtotal", "sub total", "sub-total", "vatable", "vat sales", "vat amount",
    "vat exempt", "zero rated", "zero-rated", "less", "discount", "change",
    "cash tendered", "tendered", "tender", "previous", "balance", "senior",
    "pwd", "total items", "total qty", "total quantity",
)

VAT_KEYWORDS = ("vat amount", "12% vat", "vat (12%)", "value added tax", "vat")
TIN_RE = re.compile(r"\bTIN[:#\s]*\s*(\d{3}[-\s]?\d{3}[-\s]?\d{3}(?:[-\s]?\d{3,5})?)\b", re.I)
INVOICE_RE = re.compile(
    r"\b(?:OR|O\.R\.|SI|S\.I\.|INVOICE|INV|RECEIPT|REF|REFERENCE|TRACE)\s*"
    # The separator may be a word ("NO"), punctuation (":"), or both ("NO:").
    r"(?:(?:NO\.?|NUMBER|#)\s*[:#]?|[:#])\s*"
    r"([A-Z0-9][A-Z0-9\-]{3,24})\b",
    re.I,
)

# Noise that never belongs in a merchant name.
MERCHANT_NOISE = (
    "official receipt", "sales invoice", "welcome", "thank you", "customer copy",
    "vat reg", "non-vat", "tin", "permit", "accreditation", "serial", "min ",
    "www.", "http", "tel", "cell", "mobile", "branch", "date", "cashier",
)

# --- Bank / wallet profiles ----------------------------------------------

BANK_PROFILES: dict[str, dict] = {
    "BPI": {
        "label": "Bank of the Philippine Islands",
        "keywords": ("bank of the philippine islands", "bpi express", "bpi online", "bpi.com.ph", " bpi "),
    },
    "BDO": {
        "label": "BDO Unibank",
        "keywords": ("bdo unibank", "banco de oro", "bdo network", "bdo.com.ph", " bdo "),
    },
    "UNIONBANK": {
        # Citibank PH consumer accounts moved to UnionBank in Aug 2022, so
        # legacy Citi statements parse under this profile.
        "label": "UnionBank of the Philippines",
        "keywords": ("unionbank", "union bank", "citibank", "citi card", " ubp "),
    },
    "METROBANK": {
        "label": "Metropolitan Bank & Trust Co.",
        "keywords": ("metrobank", "metropolitan bank"),
    },
    "RCBC": {
        "label": "Rizal Commercial Banking Corporation",
        "keywords": ("rcbc", "rizal commercial"),
    },
    "SECURITYBANK": {
        "label": "Security Bank Corporation",
        "keywords": ("security bank", "securitybank"),
    },
    "GCASH": {
        "label": "GCash",
        "keywords": ("gcash", "g-cash", "globe fintech"),
    },
    "MAYA": {
        "label": "Maya",
        "keywords": ("maya bank", "paymaya", "maya wallet", " maya "),
    },
}

# Statement rows carrying these are running totals, not transactions.
STATEMENT_SKIP_KEYWORDS = (
    "beginning balance", "ending balance", "balance forward", "previous balance",
    "statement of account", "total debits", "total credits", "credit limit",
    "average daily balance", "minimum amount due", "available balance",
    "closing balance", "opening balance", "statement date", "due date",
    "account number", "page ",
)

# Words that mark a statement row as money coming in / going out.
CREDIT_KEYWORDS = (
    "deposit", "credit memo", "salary", "allotment", "remittance", "refund",
    "reversal", "interest earned", "cash in", "received from", "incoming",
    "payment received", "credit adj", "payment - thank you", "payment thank you",
)
DEBIT_KEYWORDS = (
    "withdrawal", "debit memo", "purchase", "atm", "fee", "charge", "bills pay",
    "billspay", "transfer to", "cash out", "sent to", "payment to", "loan",
    "amortization",
)


def parse_amount(token: str, *, loose: bool = False) -> float | None:
    """Parse a peso amount token into a float. Parentheses or DR mean negative.

    Strict by default: the token must carry thousands separators or two decimal
    places, so quantities like "Qty 3" are not read as money. Pass loose=True
    for fields already known to hold an amount.
    """
    if not token:
        return None
    m = MONEY_TOKEN_RE.search(token)
    if m is None and loose:
        m = AMOUNT_RE.search(token)
    if not m:
        return None
    raw = m.group("amount")
    if raw is None:
        return None
    try:
        value = float(raw.replace(",", ""))
    except ValueError:
        return None
    groups = m.groupdict()
    negative = bool(groups.get("open") and groups.get("close")) or (groups.get("sign") or "").upper() == "DR"
    return -value if negative else value


def _normalise_year(year: str, reference: date) -> int:
    y = int(year)
    if y >= 1000:
        return y
    # Two-digit years: assume the current century, stepping back a century if
    # that would place the document in the future.
    candidate = (reference.year // 100) * 100 + y
    if candidate > reference.year + 1:
        candidate -= 100
    return candidate


def parse_date(text: str, reference: date | None = None) -> date | None:
    """Extract the first plausible date from `text`."""
    if not text:
        return None
    ref = reference or date.today()
    for pattern, kind in DATE_PATTERNS:
        m = pattern.search(text)
        if not m:
            continue
        groups = m.groupdict()
        try:
            if kind == "ymd":
                y, mo, d = int(groups["y"]), int(groups["m"]), int(groups["d"])
            elif kind in ("mdy_text", "dmy_text"):
                mo = MONTHS[groups["mon"].lower().rstrip(".")]
                d = int(groups["d"])
                y = _normalise_year(groups["y"], ref)
            elif kind in ("md_text", "dm_text"):
                mo = MONTHS[groups["mon"].lower().rstrip(".")]
                d = int(groups["d"])
                y = ref.year
            else:  # mdy
                mo, d = int(groups["m"]), int(groups["d"])
                y = _normalise_year(groups["y"], ref)
                # A month-first read that is impossible is day-first.
                if mo > 12 and d <= 12:
                    mo, d = d, mo
            return datetime(y, mo, d).date()
        except (ValueError, KeyError):
            continue
    return None


def detect_bank(text: str) -> str | None:
    """Return the bank profile key that issued the document.

    Ranked by earliest mention rather than by hit count: the issuer brands the
    header, while rival banks appear in the body as counterparties. Counting
    hits alone would read a GCash export full of "Cash In via BPI" rows as a
    BPI statement. Hit count only breaks ties.
    """
    haystack = f" {text.lower()} "
    best: tuple[int, int, str] | None = None
    for key, profile in BANK_PROFILES.items():
        positions = [haystack.find(kw) for kw in profile["keywords"]]
        positions = [p for p in positions if p >= 0]
        if not positions:
            continue
        candidate = (min(positions), -len(positions), key)
        if best is None or candidate < best:
            best = candidate
    return best[2] if best else None
