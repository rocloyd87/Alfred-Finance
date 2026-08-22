"""API key authentication.

The service is reachable from the public internet on the VPS, so every route
except /health requires a key. Comparison is constant time to avoid leaking
key material through timing.
"""

from __future__ import annotations

import secrets

from fastapi import Depends, Header, HTTPException, status

from .config import Settings, get_settings


def require_api_key(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    authorization: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> str:
    if settings.allow_anonymous:
        return "anonymous"

    presented = x_api_key
    if not presented and authorization and authorization.lower().startswith("bearer "):
        presented = authorization[7:].strip()

    if not presented:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing API key. Send it as X-API-Key or Authorization: Bearer.",
        )

    for known in settings.api_key_set:
        if secrets.compare_digest(presented, known):
            return known

    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid API key.")
