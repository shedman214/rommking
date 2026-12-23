"""rommking: applies metadata credentials saved from the UI before each request."""

from starlette.types import ASGIApp, Receive, Scope, Send

from utils.metadata_credentials import refresh_if_changed


class CredentialsRefreshMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] in ("http", "websocket"):
            refresh_if_changed()
        await self.app(scope, receive, send)
