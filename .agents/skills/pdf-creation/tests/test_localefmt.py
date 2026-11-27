import datetime
from decimal import Decimal

import pytest

import localefmt


def test_invoice_total_is_exact():
    result = localefmt.compute_totals(
        [{"description": "Consulting", "quantity": 3, "unit_price": "120.00"}], currency="USD"
    )
    assert result["subtotal"] == Decimal("360.00")
    assert result["total"] == Decimal("360.00")
    assert result["tax"] == Decimal("0.00")


def test_totals_use_decimals_not_floats():
    result = localefmt.compute_totals(
        [
            {"description": "a", "quantity": "0.1", "unit_price": "0.20"},
            {"description": "b", "quantity": "3", "unit_price": "0.10"},
        ],
        tax_rate="0.0825",
        currency="USD",
    )
    assert result["subtotal"] == Decimal("0.32")
    assert result["tax"] == Decimal("0.03")
    assert result["total"] == Decimal("0.35")


def test_totals_round_half_up_per_line():
    result = localefmt.compute_totals(
        [{"description": "a", "quantity": "1.5", "unit_price": "0.35"}], currency="USD"
    )
    assert result["lines"][0]["amount"] == Decimal("0.53")


def test_zero_decimal_currency():
    result = localefmt.compute_totals(
        [{"description": "a", "quantity": 3, "unit_price": 120}], currency="JPY"
    )
    assert result["total"] == Decimal("360")
    assert localefmt.format_money(result["total"], "JPY") == "¥360"


def test_check_total_rejects_wrong_figure():
    assert localefmt.check_total(["120.00", "240.00"], "360.00") == Decimal("360.00")
    with pytest.raises(localefmt.TotalMismatch):
        localefmt.check_total(["120.00", "240.00"], "361.00")


@pytest.mark.parametrize(
    ("value", "currency", "locale", "expected"),
    [
        (360, "USD", "en-US", "$360.00"),
        (1234567.5, "USD", "en-US", "$1,234,567.50"),
        (1234567.5, "INR", "en-IN", "₹12,34,567.50"),
        ("1234.5", "EUR", "de-DE", "1.234,50 €"),
        (-5, "GBP", "en-GB", "-£5.00"),
        (1234.5, "BRL", "pt-BR", "R$ 1.234,50"),
        (10, "CHF", "de-CH", "CHF 10.00"),
    ],
)
def test_money_formats(value, currency, locale, expected):
    assert localefmt.format_money(value, currency, locale) == expected


def test_money_columns_share_decimal_places():
    cells = [localefmt.format_money(v, "USD") for v in (5, "12.5", 1000)]
    assert [c.split(".")[1] for c in cells] == ["00", "50", "00"]


@pytest.mark.parametrize(
    ("locale", "currency", "size"),
    [
        ("en-US", None, localefmt.LETTER),
        ("en_CA", None, localefmt.LETTER),
        ("es-MX", None, localefmt.LETTER),
        ("en-GB", None, localefmt.A4),
        ("de-DE", "USD", localefmt.A4),
        (None, "USD", localefmt.LETTER),
        (None, "EUR", localefmt.A4),
        (None, None, localefmt.LETTER),
    ],
)
def test_page_size(locale, currency, size):
    assert localefmt.page_size_for(locale, currency) == size


def test_numeric_cells():
    for text in ("360.00", "$120.00", "3", "(1,200.50)", "1.234,56 €", "-$5.00", "12%"):
        assert localefmt.looks_numeric(text), text
    for text in ("Acme Bakery", "Consulting services", "", "10 hours"):
        assert not localefmt.looks_numeric(text), text


def test_dates():
    day = datetime.date(2026, 11, 26)
    assert localefmt.format_date(day, "en-US") == "November 26, 2026"
    assert localefmt.format_date(day, "en-GB") == "26 November 2026"
    assert localefmt.format_date(day, "de-DE") == "2026-11-26"


def test_unknown_number_raises():
    with pytest.raises(ValueError):
        localefmt.to_decimal("abc")


def test_independent_check_fires_when_rounding_is_wrong(monkeypatch):
    def truncating(value, places=2):
        from decimal import ROUND_DOWN

        return localefmt.to_decimal(value).quantize(Decimal(1).scaleb(-places), rounding=ROUND_DOWN)

    monkeypatch.setattr(localefmt, "quantize", truncating)
    with pytest.raises(localefmt.TotalMismatch):
        localefmt.compute_totals(
            [{"description": "a", "quantity": "1.5", "unit_price": "0.35"}], currency="USD"
        )


def test_independent_check_agrees_on_discount_and_tax():
    result = localefmt.compute_totals(
        [{"description": "a", "quantity": 3, "unit_price": "120.00"}],
        tax_rate="0.0825",
        currency="USD",
        discount="10.00",
    )
    assert result["tax"] == Decimal("28.88")
    assert result["total"] == Decimal("378.88")
