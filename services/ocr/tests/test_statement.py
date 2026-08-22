from datetime import date

from app.parsers import parse_statement
from helpers import render

REF = date(2026, 8, 22)

# BPI-style savings statement: date, description, amount column, balance column.
BPI_STATEMENT = [
    (0, 8, "BANK OF THE PHILIPPINE ISLANDS"),
    (1, 8, "Statement of Account"),
    (2, 8, "Account Number: 1234-5678-90"),
    (3, 8, "Statement Date: 08/20/2026"),
    (5, 2, "DATE"),
    (5, 20, "DESCRIPTION"),
    (5, 48, "AMOUNT"),
    (5, 62, "BALANCE"),
    (6, 2, "08/01/2026"),
    (6, 20, "BEGINNING BALANCE"),
    (6, 62, "25,000.00"),
    (7, 2, "08/03/2026"),
    (7, 20, "SALARY CREDIT ELINK"),
    (7, 48, "85,000.00"),
    (7, 62, "110,000.00"),
    (8, 2, "08/05/2026"),
    (8, 20, "ATM WITHDRAWAL GENSAN"),
    (8, 48, "5,000.00"),
    (8, 62, "105,000.00"),
    (9, 2, "08/09/2026"),
    (9, 20, "BILLS PAY MERALCO"),
    (9, 48, "3,450.75"),
    (9, 62, "101,549.25"),
    (10, 2, "08/15/2026"),
    (10, 20, "TRANSFER TO SAVINGS"),
    (10, 48, "20,000.00"),
    (10, 62, "81,549.25"),
    (12, 2, "08/20/2026"),
    (12, 20, "ENDING BALANCE"),
    (12, 62, "81,549.25"),
]


class TestBpiStatement:
    def setup_method(self):
        self.result = parse_statement(render(BPI_STATEMENT), reference_date=REF)

    def test_bank_detected(self):
        assert self.result.bank == "BPI"
        assert self.result.bank_label == "Bank of the Philippine Islands"

    def test_balance_rows_are_not_transactions(self):
        descriptions = [r.description.upper() for r in self.result.rows]
        assert not any("BEGINNING BALANCE" in d for d in descriptions)
        assert not any("ENDING BALANCE" in d for d in descriptions)

    def test_row_count(self):
        assert len(self.result.rows) == 4

    def test_amount_column_not_balance_column(self):
        salary = next(r for r in self.result.rows if "SALARY" in r.description.upper())
        assert salary.amount == 85000.00
        assert salary.balance == 110000.00

    def test_salary_classified_as_credit(self):
        salary = next(r for r in self.result.rows if "SALARY" in r.description.upper())
        assert salary.direction == "credit"

    def test_withdrawal_classified_as_debit(self):
        atm = next(r for r in self.result.rows if "ATM" in r.description.upper())
        assert atm.direction == "debit"

    def test_dates(self):
        assert self.result.period_start == date(2026, 8, 3)
        assert self.result.period_end == date(2026, 8, 15)

    def test_totals(self):
        assert self.result.total_credits == 85000.00
        assert self.result.total_debits == 28450.75

    def test_account_hint_is_truncated(self):
        # Only the tail is kept - the full number should never be echoed back.
        assert self.result.account_hint is not None
        assert len(self.result.account_hint) <= 8


# GCash export style: no balance column, day-month dates, forced profile.
GCASH_STATEMENT = [
    (0, 8, "GCash Transaction History"),
    (2, 2, "Date"),
    (2, 24, "Description"),
    (2, 50, "Amount"),
    (3, 2, "05 Aug"),
    (3, 24, "Cash In via BPI"),
    (3, 50, "3,000.00"),
    (4, 2, "07 Aug"),
    (4, 24, "Payment to Jollibee"),
    (4, 50, "480.00"),
    (5, 2, "11 Aug"),
    (5, 24, "Send Money to Juan Dela Cruz"),
    (5, 50, "1,200.00"),
]


class TestWalletStatement:
    def setup_method(self):
        self.result = parse_statement(render(GCASH_STATEMENT), reference_date=REF)

    def test_bank(self):
        assert self.result.bank == "GCASH"

    def test_missing_year_filled_from_reference(self):
        assert all(r.transaction_date.year == 2026 for r in self.result.rows)

    def test_single_money_column_is_the_amount(self):
        cash_in = next(r for r in self.result.rows if "Cash In" in r.description)
        assert cash_in.amount == 3000.00
        assert cash_in.balance is None

    def test_cash_in_is_credit(self):
        cash_in = next(r for r in self.result.rows if "Cash In" in r.description)
        assert cash_in.direction == "credit"

    def test_unlabelled_row_defaults_to_debit(self):
        send = next(r for r in self.result.rows if "Send Money" in r.description)
        assert send.direction == "debit"


class TestStatementEdgeCases:
    def test_empty_document(self):
        result = parse_statement([], reference_date=REF)
        assert result.rows == []
        assert result.warnings

    def test_unknown_bank_warns_but_still_parses(self):
        spec = [
            (0, 8, "Some Cooperative Passbook"),
            (2, 2, "08/04/2026"),
            (2, 20, "Deposit"),
            (2, 50, "1,000.00"),
        ]
        result = parse_statement(render(spec), reference_date=REF)
        assert result.bank is None
        assert any("Bank could not be identified" in w for w in result.warnings)
        assert len(result.rows) == 1

    def test_forced_bank_profile_overrides_detection(self):
        spec = [
            (0, 2, "08/04/2026"),
            (0, 20, "Deposit"),
            (0, 50, "1,000.00"),
        ]
        result = parse_statement(render(spec), bank="RCBC", reference_date=REF)
        assert result.bank == "RCBC"

    def test_parenthesised_amount_is_a_debit(self):
        spec = [
            (0, 2, "08/04/2026"),
            (0, 20, "Adjustment"),
            (0, 50, "(750.00)"),
        ]
        result = parse_statement(render(spec), reference_date=REF)
        assert result.rows[0].direction == "debit"
        assert result.rows[0].amount == 750.00
