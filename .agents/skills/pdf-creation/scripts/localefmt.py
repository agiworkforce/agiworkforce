import calendar
import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from fractions import Fraction

LETTER_REGIONS = frozenset(
    {"US", "CA", "MX", "PH", "CL", "CO", "VE", "CR", "DO", "GT", "PA", "PR", "NI", "SV", "HN", "BO", "CU"}
)
LETTER_CURRENCIES = frozenset({"USD", "CAD", "MXN", "PHP", "CLP", "COP"})
LETTER = (8.5, 11.0)
A4 = (210 / 25.4, 297 / 25.4)

CURRENCIES = {
    "USD": ("$", 2),
    "EUR": ("€", 2),
    "GBP": ("£", 2),
    "INR": ("₹", 2),
    "JPY": ("¥", 0),
    "CNY": ("CN¥", 2),
    "KRW": ("₩", 0),
    "CAD": ("CA$", 2),
    "AUD": ("A$", 2),
    "NZD": ("NZ$", 2),
    "MXN": ("MX$", 2),
    "BRL": ("R$", 2),
    "CHF": ("CHF", 2),
    "SEK": ("kr", 2),
    "NOK": ("kr", 2),
    "DKK": ("kr", 2),
    "PLN": ("zł", 2),
    "ZAR": ("R", 2),
    "SGD": ("S$", 2),
    "AED": ("AED", 2),
}

NUMBER_STYLES = {
    "en-US": (",", ".", "prefix", False, "3"),
    "en-GB": (",", ".", "prefix", False, "3"),
    "en-IN": (",", ".", "prefix", False, "indian"),
    "hi-IN": (",", ".", "prefix", False, "indian"),
    "de-DE": (".", ",", "suffix", True, "3"),
    "de-CH": ("’", ".", "prefix", True, "3"),
    "fr-FR": (" ", ",", "suffix", True, "3"),
    "es-ES": (".", ",", "suffix", True, "3"),
    "es-MX": (",", ".", "prefix", False, "3"),
    "it-IT": (".", ",", "suffix", True, "3"),
    "pt-PT": (" ", ",", "suffix", True, "3"),
    "pt-BR": (".", ",", "prefix", True, "3"),
    "nl-NL": (".", ",", "prefix", True, "3"),
    "ja-JP": (",", ".", "prefix", False, "3"),
    "zh-CN": (",", ".", "prefix", False, "3"),
    "ko-KR": (",", ".", "prefix", False, "3"),
}
LANGUAGE_DEFAULT_TAG = {
    "en": "en-US",
    "de": "de-DE",
    "fr": "fr-FR",
    "es": "es-ES",
    "it": "it-IT",
    "pt": "pt-BR",
    "nl": "nl-NL",
    "ja": "ja-JP",
    "zh": "zh-CN",
    "ko": "ko-KR",
    "hi": "hi-IN",
}
DEFAULT_LOCALE = "en-US"
NUMERIC_CELL = re.compile(r"^[\s(+\-−]*[^\d\s]{0,4}[\s ]*[\d.,  ’]+[\s ]*[^\d\s]{0,4}\)?%?$")


class TotalMismatch(ValueError):
    pass


def normalize_locale(locale):
    if not locale:
        return DEFAULT_LOCALE
    parts = re.split(r"[-_.@]", str(locale).strip())
    language = parts[0].lower()
    region = next((p.upper() for p in parts[1:] if len(p) == 2 and p.isalpha()), None)
    tag = f"{language}-{region}" if region else None
    if tag in NUMBER_STYLES:
        return tag
    if language == "en":
        return "en-US" if region in LETTER_REGIONS else "en-GB" if region else DEFAULT_LOCALE
    return LANGUAGE_DEFAULT_TAG.get(language, DEFAULT_LOCALE)


def region_of(locale):
    if not locale:
        return None
    parts = re.split(r"[-_.@]", str(locale).strip())
    return next((p.upper() for p in parts[1:] if len(p) == 2 and p.isalpha()), None)


def page_size_for(locale=None, currency=None):
    region = region_of(locale)
    if region:
        return LETTER if region in LETTER_REGIONS else A4
    if currency:
        return LETTER if currency.upper() in LETTER_CURRENCIES else A4
    return LETTER


def to_decimal(value):
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value).strip().replace(",", "")) if isinstance(value, str) else Decimal(str(value))
    except InvalidOperation as error:
        raise ValueError(f"not a number: {value!r}") from error


def quantize(value, places=2):
    return to_decimal(value).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def currency_places(currency):
    return CURRENCIES.get(currency.upper(), ("", 2))[1]


def _group(integer_digits, group, style):
    if style == "indian" and len(integer_digits) > 3:
        head, tail = integer_digits[:-3], integer_digits[-3:]
        pieces = []
        while len(head) > 2:
            pieces.insert(0, head[-2:])
            head = head[:-2]
        if head:
            pieces.insert(0, head)
        return group.join(pieces + [tail])
    pieces = []
    digits = integer_digits
    while len(digits) > 3:
        pieces.insert(0, digits[-3:])
        digits = digits[:-3]
    pieces.insert(0, digits)
    return group.join(pieces)


def format_number(value, places=2, locale=None):
    group, decimal, _, _, style = NUMBER_STYLES[normalize_locale(locale)]
    number = quantize(value, places)
    sign = "-" if number < 0 else ""
    text = f"{abs(number):f}"
    integer, _, fraction = text.partition(".")
    out = _group(integer, group, style)
    if places:
        out += decimal + fraction.ljust(places, "0")[:places]
    return sign + out


def format_money(value, currency="USD", locale=None, places=None, symbol=True):
    code = currency.upper()
    glyph, default_places = CURRENCIES.get(code, (code, 2))
    places = default_places if places is None else places
    _, _, position, spaced, _ = NUMBER_STYLES[normalize_locale(locale)]
    body = format_number(abs(to_decimal(value)), places, locale)
    sign = "-" if quantize(value, places) < 0 else ""
    if not symbol:
        return sign + body
    gap = " " if spaced or len(glyph) > 2 and glyph.isalpha() else ""
    if position == "suffix":
        return f"{sign}{body} {glyph}"
    return f"{sign}{glyph}{gap}{body}"


def looks_numeric(text):
    return bool(NUMERIC_CELL.match(str(text).strip())) if str(text).strip() else False


def format_date(value, locale=None):
    tag = normalize_locale(locale)
    month = calendar.month_name[value.month]
    if tag == "en-US":
        return f"{month} {value.day}, {value.year}"
    if tag.startswith("en"):
        return f"{value.day} {month} {value.year}"
    return value.isoformat()


def today():
    return date.today()


def _round_half_up(fraction):
    return int((fraction * 2 + 1) // 2) if fraction >= 0 else -_round_half_up(-fraction)


def _minor_units(quantity, unit_price, places):
    exact = Fraction(str(quantity)) * Fraction(str(unit_price)) * 10**places
    return _round_half_up(exact)


def compute_totals(lines, tax_rate=0, currency="USD", discount=0):
    places = currency_places(currency)
    priced = []
    for line in lines:
        quantity = to_decimal(line["quantity"])
        unit_price = to_decimal(line["unit_price"])
        amount = quantize(quantity * unit_price, places)
        priced.append({**line, "quantity": quantity, "unit_price": unit_price, "amount": amount})
    subtotal = sum((line["amount"] for line in priced), Decimal(0))
    discount_amount = quantize(discount, places)
    taxable = subtotal - discount_amount
    tax = quantize(taxable * to_decimal(tax_rate), places)
    total = taxable + tax

    scale = 10**places
    minor_subtotal = sum(_minor_units(line["quantity"], line["unit_price"], places) for line in priced)
    minor_taxable = minor_subtotal - _round_half_up(Fraction(str(to_decimal(discount))) * scale)
    minor_tax = _round_half_up(Fraction(minor_taxable) * Fraction(str(to_decimal(tax_rate))))
    if Fraction(minor_taxable + minor_tax, scale) != Fraction(total):
        raise TotalMismatch(f"total {total} does not match the independent check {Fraction(minor_taxable + minor_tax, scale)}")
    return {
        "lines": priced,
        "subtotal": subtotal,
        "discount": discount_amount,
        "tax": tax,
        "total": total,
        "places": places,
    }


def check_total(parts, stated, places=2):
    computed = sum((quantize(part, places) for part in parts), Decimal(0))
    if computed != quantize(stated, places):
        raise TotalMismatch(f"parts add to {computed}, stated {quantize(stated, places)}")
    return computed
