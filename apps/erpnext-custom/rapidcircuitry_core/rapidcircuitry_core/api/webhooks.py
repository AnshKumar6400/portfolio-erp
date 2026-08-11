"""
Signed webhook dispatcher for rapidcircuitry_core.

Dispatches doc-event payloads to the Next.js backend at NEXTJS_BASE_URL.
Payloads are signed with HMAC-SHA256 using the site config key
`frappe_webhook_secret`. The signature is sent in header
`X-RapidCircuitry-Signature` as a lowercase hex digest.

The Next.js receiver MUST verify this header before processing any event.

Site config keys required (sites/<site>/site_config.json):
    frappe_webhook_secret  -- random 32-byte hex string
    nextjs_base_url        -- e.g. "https://accounting.rapidcircuitry.com"
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
from typing import Any

import frappe
import requests

logger = logging.getLogger(__name__)

_TIMEOUT_SECONDS = 10


def dispatch_webhook(doc: Any, method: str | None = None) -> None:
    """
    Build and POST a signed webhook payload for a document event.

    Called as a Frappe doc_event handler; `doc` is the Frappe Document
    and `method` is the event name (e.g. 'on_update').

    Failures are logged but do NOT raise -- a webhook failure must never
    block the user's save/submit action.
    """
    base_url: str = frappe.conf.get("nextjs_base_url", "")
    secret: str = frappe.conf.get("frappe_webhook_secret", "")

    if not base_url:
        logger.warning(
            "rapidcircuitry_core.webhooks: nextjs_base_url not configured; "
            "skipping webhook for %s %s",
            doc.doctype,
            doc.name,
        )
        return

    payload = _build_payload(doc, method)
    payload_bytes = json.dumps(payload, separators=(",", ":"), default=str).encode()
    signature = _sign(payload_bytes, secret)

    url = f"{base_url.rstrip('/')}/api/frappe/events"
    headers = {
        "Content-Type": "application/json",
        "X-RapidCircuitry-Signature": signature,
    }

    try:
        response = requests.post(
            url, data=payload_bytes, headers=headers, timeout=_TIMEOUT_SECONDS
        )
        response.raise_for_status()
        logger.debug(
            "rapidcircuitry_core.webhooks: dispatched %s %s -> %s %s",
            doc.doctype,
            doc.name,
            response.status_code,
            url,
        )
    except requests.RequestException as exc:
        logger.error(
            "rapidcircuitry_core.webhooks: failed to dispatch webhook for %s %s: %s",
            doc.doctype,
            doc.name,
            exc,
        )
        _store_failed_webhook(payload, signature, url, str(exc))


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _build_payload(doc: Any, method: str | None) -> dict[str, Any]:
    return {
        "event": method or "on_update",
        "doctype": doc.doctype,
        "name": doc.name,
        "data": doc.as_dict(),
    }


def _sign(payload_bytes: bytes, secret: str) -> str:
    """Return HMAC-SHA256 hex digest. Returns empty string if no secret."""
    if not secret:
        logger.warning(
            "rapidcircuitry_core.webhooks: frappe_webhook_secret not set; "
            "sending unsigned webhook"
        )
        return ""
    return hmac.new(secret.encode(), payload_bytes, hashlib.sha256).hexdigest()


def _store_failed_webhook(
    payload: dict[str, Any],
    signature: str,
    url: str,
    error: str,
) -> None:
    """Persist a failed webhook for retry by the hourly scheduler."""
    try:
        frappe.get_doc(
            {
                "doctype": "Webhook Log",
                "url": url,
                "data": json.dumps(payload, default=str),
                "error": error,
                "status": "Error",
            }
        ).insert(ignore_permissions=True)
        frappe.db.commit()
    except Exception:
        logger.exception(
            "rapidcircuitry_core.webhooks: could not persist failed webhook log"
        )
