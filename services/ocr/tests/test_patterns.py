from datetime import date

from app.parsers.patterns import detect_bank, parse_amount, parse_date

REF = date(2026, 8, 22)


class TestParseAmount:
    def test_peso_sign_and_thousands(self):
        assert parse_amount("₱1,234.56") == 1234.56

    def test_php_prefix(self):
        assert parse_amount("PHP 12,000.00") == 12000.00

    def test_bare_decimal(self):
        assert parse_amount("450.00") == 450.00

    def test_parentheses_mean_negative(self):
        assert parse_amount("(1,500.00)") == -1500.00

    def test_dr_suffix_means_negative(self):
        assert parse_amount("2,000.00 DR") == -2000.00

    def test_cr_suffix_stays_positive(self):
        assert parse_amount("2,000.00 CR") == 2000.00

    def test_rejects_non_money(self):
        assert parse_amount("Qty 3") is None
        assert parse_amount("") is None


class TestParseDate:
    def test_iso(self):
        assert parse_date("Date: 2026-01-05", REF) == date(2026, 1, 5)

    def test_month_first_slash(self):
        # Philippine receipts are month-first.
        assert parse_date("01/05/2026", REF) == date(2026, 1, 5)

    def test_impossible_month_falls_back_to_day_first(self):
        assert parse_date("25/12/2026", REF) == date(2026, 12, 25)

    def test_textual_month(self):
        assert parse_date("Jan 05, 2026", REF) == date(2026, 1, 5)
        assert parse_date("5 February 2026", REF) == date(2026, 2, 5)

    def test_two_digit_year_uses_current_century(self):
        assert parse_date("03/15/26", REF) == date(2026, 3, 15)

    def test_two_digit_future_year_steps_back(self):
        assert parse_date("03/15/99", REF) == date(1999, 3, 15)

    def test_missing_year_uses_reference(self):
        assert parse_date("05 Mar", REF) == date(2026, 3, 5)

    def test_none_when_absent(self):
        assert parse_date("no date here", REF) is None


class TestDetectBank:
    def test_bpi(self):
        assert detect_bank("BANK OF THE PHILIPPINE ISLANDS\nStatement") == "BPI"

    def test_bdo(self):
        assert detect_bank("BDO Unibank, Inc.") == "BDO"

    def test_legacy_citi_maps_to_unionbank(self):
        # Citi PH consumer banking was acquired by UnionBank in 2022.
        assert detect_bank("Citibank Card Statement") == "UNIONBANK"

    def test_gcash(self):
        assert detect_bank("GCash Transaction History") == "GCASH"

    def test_unknown(self):
        assert detect_bank("Some random document") is None
