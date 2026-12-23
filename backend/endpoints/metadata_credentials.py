"""rommking: enter metadata-source keys in Settings > Metadata sources (admin only).

Saved keys take precedence over the container's environment variables and apply
straight away, with no restart. Secrets are never returned: the response only
says whether each value is set and where it comes from.
"""

from typing import Literal

from fastapi import HTTPException, Request, status
from pydantic import BaseModel

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import assert_admin
from handler.redis_handler import sync_cache
from logger.logger import log
from utils import metadata_credentials as creds
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/rommking", tags=["rommking"])


class CredentialField(BaseModel):
    key: str
    secret: bool
    set: bool
    source: Literal["saved", "env"] | None
    # Only for non-secret fields (account names).
    value: str | None = None


class MetadataCredentials(BaseModel):
    source: str
    fields: list[CredentialField]


class MetadataCredentialsUpdate(BaseModel):
    # A non-empty string saves the value; null or "" clears the saved one, so
    # the environment variable (if any) applies again. Keys left out are kept.
    values: dict[str, str | None]


def _describe(source: str) -> MetadataCredentials:
    saved = creds.load_saved()
    fields: list[CredentialField] = []
    for key in creds.SOURCES[source]:
        origin: Literal["saved", "env"] | None = (
            "saved" if key in saved else ("env" if creds.env_value(key) else None)
        )
        secret = key not in creds.PLAIN_KEYS
        fields.append(
            CredentialField(
                key=key,
                secret=secret,
                set=origin is not None,
                source=origin,
                value=None if secret else creds.effective(key, saved),
            )
        )
    return MetadataCredentials(source=source, fields=fields)


@protected_route(
    router.get,
    "/metadata-credentials",
    [Scope.USERS_READ],
    responses=errors(403),
)
def get_metadata_credentials(request: Request) -> list[MetadataCredentials]:
    """Which keys each metadata source has, and whether they come from here or the environment."""
    assert_admin(request)
    return [_describe(source) for source in creds.SOURCES]


@protected_route(
    router.put,
    "/metadata-credentials/{source}",
    [Scope.USERS_WRITE],
    responses=errors(400, 403, 404),
)
def set_metadata_credentials(
    request: Request, source: str, body: MetadataCredentialsUpdate
) -> MetadataCredentials:
    """Save or clear keys for one metadata source. They apply straight away."""
    assert_admin(request)
    if source not in creds.SOURCES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown metadata source")
    allowed = set(creds.SOURCES[source])
    unknown = set(body.values) - allowed
    if unknown:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Not a setting of this source: {', '.join(sorted(unknown))}",
        )
    for value in body.values.values():
        if value is not None and len(value) > 512:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Value is too long")
    creds.save(body.values)
    # Probe again with the new keys instead of serving a cached result.
    sync_cache.delete(f"metadata-heartbeat:{source}")
    if source == "igdb":
        sync_cache.delete("romm:twitch_token")
    log.info(f"Metadata credentials updated for {source}")
    return _describe(source)
