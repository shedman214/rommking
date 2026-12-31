"""rommking: `responses=` entries for routes added by the fork, so the API docs
describe every error status a route can return."""

from typing import Any

_DESCRIPTIONS = {
    400: "The request or the uploaded file could not be used.",
    403: "The caller is not an admin.",
    404: "The item does not exist or is hidden from the caller.",
    409: "The item changed since, or the action was already done.",
    413: "The uploaded file is too large.",
    422: "The data could not be validated.",
    500: "The change could not be saved.",
    502: "An upstream service answered with an error.",
    503: "An upstream service is not configured or not reachable.",
}


def errors(*codes: int) -> dict[int | str, dict[str, Any]]:
    return {code: {"description": _DESCRIPTIONS[code]} for code in codes}
