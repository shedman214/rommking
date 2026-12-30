from datetime import datetime

from pydantic import BaseModel


class GamingNewsArticle(BaseModel):
    title: str
    url: str
    published_at: datetime | None


class GamingNewsSource(BaseModel):
    id: str
    name: str
    website: str
    articles: list[GamingNewsArticle]
    fetched_at: datetime | None
    stale: bool
