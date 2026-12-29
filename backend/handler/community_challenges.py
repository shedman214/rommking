"""Count distinct first unlocks from shared RetroAchievements snapshots."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from models.user import User

WEEKLY_GOAL = 50
MONTHLY_GOAL = 200


@dataclass
class ChallengeProgress:
    start: date
    end: date
    goal: int
    contributions: list[tuple[User, int]]


def _utc_date(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is None:
            return parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except (ValueError, OverflowError):
        return None


def _first_unlocks(user: User) -> dict[int, datetime]:
    unlocks: dict[int, datetime] = {}
    results = (user.ra_progression or {}).get("results")
    if not isinstance(results, list):
        return unlocks
    for game in results:
        if not isinstance(game, dict):
            continue
        earned = game.get("earned_achievements")
        if not isinstance(earned, list):
            continue
        for achievement in earned:
            if not isinstance(achievement, dict):
                continue
            ra_id = achievement.get("ra_id")
            if type(ra_id) is not int or ra_id <= 0:
                continue
            dates = [
                parsed
                for key in ("date", "date_hardcore")
                if (parsed := _utc_date(achievement.get(key))) is not None
            ]
            if not dates:
                continue
            first = min(dates)
            if ra_id not in unlocks or first < unlocks[ra_id]:
                unlocks[ra_id] = first
    return unlocks


def community_challenges(
    users: Iterable[User], now: datetime
) -> tuple[ChallengeProgress, ChallengeProgress, int]:
    """Combine public snapshots by RA username, never counting an ID twice."""
    now = now.astimezone(timezone.utc)
    today = now.date()
    monday = today - timedelta(days=today.weekday())
    month_start = today.replace(day=1)
    next_month = (month_start.replace(day=28) + timedelta(days=4)).replace(day=1)

    # Keep a stable public RomKing representative for each linked RA identity.
    accounts: dict[str, tuple[User, dict[int, datetime]]] = {}
    for user in sorted(users, key=lambda u: u.id):
        name = (user.ra_username or "").strip().casefold()
        if not name:
            continue
        _, unlocks = accounts.setdefault(name, (user, {}))
        for ra_id, first in _first_unlocks(user).items():
            if ra_id not in unlocks or first < unlocks[ra_id]:
                unlocks[ra_id] = first

    def progress(start: date, end: date, goal: int) -> ChallengeProgress:
        contributions = []
        for representative, unlocks in accounts.values():
            count = sum(
                start <= earned.date() < end and earned <= now
                for earned in unlocks.values()
            )
            if count:
                contributions.append((representative, count))
        contributions.sort(
            key=lambda entry: (-entry[1], entry[0].username.casefold(), entry[0].id)
        )
        return ChallengeProgress(start, end, goal, contributions)

    return (
        progress(monday, monday + timedelta(days=7), WEEKLY_GOAL),
        progress(month_start, next_month, MONTHLY_GOAL),
        len(accounts),
    )
