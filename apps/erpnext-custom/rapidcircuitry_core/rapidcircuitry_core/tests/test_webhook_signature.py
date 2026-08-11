"""
Unit tests for HMAC-SHA256 webhook signing (_sign helper).

No Frappe context required -- pure function tests.
"""

from __future__ import annotations

import hashlib
import hmac
import sys
import types
import unittest
from unittest.mock import MagicMock


# ---------------------------------------------------------------------------
# Minimal stubs for import
# ---------------------------------------------------------------------------

def _install_stubs() -> None:
    if "frappe" not in sys.modules:
        frappe = types.ModuleType("frappe")
        frappe.conf = {}
        sys.modules["frappe"] = frappe

    if "requests" not in sys.modules:
        req = types.ModuleType("requests")
        req.post = MagicMock()
        req.RequestException = Exception
        sys.modules["requests"] = req


_install_stubs()

from rapidcircuitry_core.rapidcircuitry_core.api.webhooks import _sign  # noqa: E402


class TestWebhookSignature(unittest.TestCase):

    def test_known_signature_matches_stdlib(self) -> None:
        secret = "test-secret-key"
        payload = b'{"event":"on_update","doctype":"Project Plus","name":"PRJ-0001"}'
        expected = hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()
        self.assertEqual(_sign(payload, secret), expected)

    def test_empty_secret_returns_empty_string(self) -> None:
        self.assertEqual(_sign(b"anything", ""), "")

    def test_different_payloads_produce_different_signatures(self) -> None:
        secret = "s3cr3t"
        self.assertNotEqual(_sign(b"payload-A", secret), _sign(b"payload-B", secret))

    def test_different_secrets_produce_different_signatures(self) -> None:
        payload = b"same-payload"
        self.assertNotEqual(_sign(payload, "secret-1"), _sign(payload, "secret-2"))

    def test_signature_is_64_char_hex(self) -> None:
        sig = _sign(b"data", "key")
        self.assertRegex(sig, r"^[0-9a-f]{64}$")

    def test_hmac_compare_digest_works_for_receiver_check(self) -> None:
        secret = "receiver-secret"
        payload = b'{"event":"test"}'
        sig = _sign(payload, secret)
        self.assertTrue(hmac.compare_digest(sig, sig))
        tampered = sig[:-1] + ("0" if sig[-1] != "0" else "1")
        self.assertFalse(hmac.compare_digest(sig, tampered))
