from fastapi import Request

from decorators.auth import protected_route
from endpoints.responses.gaming_news import GamingNewsSource
from handler.auth.constants import Scope
from handler.gaming_news import gaming_news_cache
from utils.router import APIRouter

router = APIRouter(prefix="/gaming-news", tags=["gaming news"])


@protected_route(router.get, "", [Scope.ME_READ])
async def get_gaming_news(request: Request) -> list[GamingNewsSource]:
    """Latest public gaming headlines from approved publishers."""
    return await gaming_news_cache.get()
