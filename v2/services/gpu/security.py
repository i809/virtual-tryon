"""Job tokens and callback signatures.

GPU compute is shared across brands, so the job token is the isolation
boundary: it names exactly one brand and one job and is signed with that
brand's `COMPUTE_SECRET`. A token minted for brand A must be rejected when it
is presented to a container serving brand B.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time


class TokenError(ValueError):
    """A job token is missing, forged, expired, or for another brand or job."""


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def mint_job_token(
    *,
    brand_id: str,
    job_id: str,
    secret: str,
    ttl_seconds: int = 900,
    now: int | None = None,
) -> str:
    """Create a short-lived token. Used by the control plane and by smoke tests."""
    issued = int(time.time() if now is None else now)
    body = {"brand_id": brand_id, "job_id": job_id, "exp": issued + ttl_seconds}
    raw = json.dumps(body, separators=(",", ":"), sort_keys=True).encode("utf-8")
    signature = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).digest()
    return f"{_b64encode(raw)}.{_b64encode(signature)}"


def verify_job_token(
    token: str,
    secret: str,
    *,
    brand_id: str | None = None,
    job_id: str | None = None,
    now: int | None = None,
) -> dict:
    """Verify a token and return its claims, or raise TokenError."""
    if not token or token.count(".") != 1:
        raise TokenError("malformed token")
    raw_b64, signature_b64 = token.split(".")
    try:
        raw = _b64decode(raw_b64)
        signature = _b64decode(signature_b64)
    except Exception as exc:  # noqa: BLE001 - any decode failure is the same error
        raise TokenError("malformed token") from exc

    expected = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).digest()
    if not hmac.compare_digest(signature, expected):
        raise TokenError("bad signature")

    try:
        claims = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise TokenError("malformed token body") from exc

    if int(claims.get("exp", 0)) < int(time.time() if now is None else now):
        raise TokenError("expired token")
    if brand_id is not None and claims.get("brand_id") != brand_id:
        raise TokenError("token is for another brand")
    if job_id is not None and claims.get("job_id") != job_id:
        raise TokenError("token is for another job")
    return claims


def sign_callback(secret: str, timestamp: str, body: bytes) -> str:
    """HMAC for the result callback: sha256(timestamp + "." + body)."""
    message = timestamp.encode("utf-8") + b"." + body
    digest = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
    return f"sha256={digest}"
