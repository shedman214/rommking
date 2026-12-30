from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from endpoints.responses.gaming_news import GamingNewsSource


def test_gaming_news_requires_auth(client: TestClient):
    assert client.get("/api/gaming-news").status_code == 401


def test_gaming_news_returns_publisher_status(client: TestClient, access_token: str):
    source = GamingNewsSource(
        id="retro",
        name="RetroAchievements",
        website="https://news.retroachievements.org/",
        articles=[],
        fetched_at=None,
        stale=True,
    )
    with patch(
        "endpoints.gaming_news.gaming_news_cache.get", AsyncMock(return_value=[source])
    ):
        response = client.get(
            "/api/gaming-news", headers={"Authorization": f"Bearer {access_token}"}
        )
    assert response.status_code == 200
    assert response.json() == [source.model_dump(mode="json")]
