"""
Shared utilities for rapidcircuitry_core.

All functions here are side-effect-free and operate only on the arguments
passed to them. Frappe context (frappe.db, frappe.get_doc, etc.) is
accessed only where explicitly noted.
"""

from __future__ import annotations

import re
from typing import Any


# ---------------------------------------------------------------------------
# Amount in words (Indian numbering system)
# ---------------------------------------------------------------------------

_ONES = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
]
_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]


def _words_below_hundred(n: int) -> str:
    if n < 20:
        return _ONES[n]
    return (_TENS[n // 10] + (" " + _ONES[n % 10] if n % 10 else "")).strip()


def _words_below_thousand(n: int) -> str:
    if n < 100:
        return _words_below_hundred(n)
    return _ONES[n // 100] + " Hundred" + (
        " " + _words_below_hundred(n % 100) if n % 100 else ""
    )


def amount_in_words(amount: float, currency: str = "INR") -> str:
    """
    Convert a numeric amount to Indian-style words.

    Examples:
        amount_in_words(1234.56)
        -> "Rupees One Thousand Two Hundred Thirty Four and Paise Fifty Six Only"
        amount_in_words(1000000)
        -> "Rupees Ten Lakh Only"
    """
    rupees = int(amount)
    paise = round((amount - rupees) * 100)

    def _convert(n: int) -> str:
        if n == 0:
            return "Zero"
        parts: list[str] = []
        if n >= 10_000_000:
            parts.append(_words_below_thousand(n // 10_000_000) + " Crore")
            n %= 10_000_000
        if n >= 100_000:
            parts.append(_words_below_thousand(n // 100_000) + " Lakh")
            n %= 100_000
        if n >= 1_000:
            parts.append(_words_below_thousand(n // 1_000) + " Thousand")
            n %= 1_000
        if n > 0:
            parts.append(_words_below_thousand(n))
        return " ".join(parts)

    prefix = "Rupees" if currency == "INR" else currency
    result = f"{prefix} {_convert(rupees)}"
    if paise:
        result += f" and Paise {_convert(paise)}"
    return result + " Only"


# ---------------------------------------------------------------------------
# GSTIN formatting / validation
# ---------------------------------------------------------------------------

_GSTIN_RE = re.compile(
    r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$"
)


def format_gstin(gstin: str | None) -> str:
    """Return GSTIN uppercased and stripped; empty string if None."""
    if not gstin:
        return ""
    return gstin.strip().upper()


def is_valid_gstin(gstin: str | None) -> bool:
    """Regex-level GSTIN format check (does not call GSTN API)."""
    if not gstin:
        return False
    return bool(_GSTIN_RE.match(format_gstin(gstin)))


# ---------------------------------------------------------------------------
# Company defaults (read from Frappe site config at runtime)
# ---------------------------------------------------------------------------

def get_company_defaults() -> dict[str, Any]:
    """
    Return a dict of Caropet company defaults for use in Jinja print templates.

    Called by hooks.py -> jinja -> methods at print-format render time.
    Frappe context is required; do not call this outside a request/job context.
    """
    import frappe  # deferred import; Frappe context required at call time

    company = (
        frappe.get_single("Company")
        if frappe.db.exists("Company", {"is_default": 1})
        else None
    )

    return {
        "legal_name": "Caropet Technologies Private Limited",
        "trade_name": "RAPID CIRCUITRY",
        "gstin": "36AAJCC4328F1ZR",
        "state_code": "36",
        "pan": "AAJCC4328F",
        "address_line1": "6-3-628/7/1, Anand Nagar Colony",
        "city": "Hyderabad",
        "state": "Telangana",
        "pincode": "500004",
        "phone": "+91-6301406645",
        "email": "accounts@rapidcircuitry.com",
        "website": "https://www.rapidcircuitry.com",
        "bank_name": "Kotak Mahindra Bank",
        "account_number": "5545498909",
        "ifsc": "KKBK0007461",
        "primary_color": "#10B981",
        "footer_text": (
            "This is a computer-generated document and does not require "
            "a physical signature."
        ),
        "company_doc": company,
    }
