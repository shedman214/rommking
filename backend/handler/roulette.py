"""Smart Game Roulette (rommking): a random pick that says why it was picked.

The ordinary Random Pick draws uniformly from the whole library. The roulette
draws from a *pool* first (Want to play, unfinished, never played, games with
achievements, couch co-op, the personal recommendation feed, or the player's
favourite genres) and reports which pool the game came from, so the widget can
explain the pick. Every pool is narrowed by the same optional constraints:
platforms, genres and the time the player has (HowLongToBeat main story).

Smart mode orders the pools by a weighted random draw and takes the first one
that yields a game, so the pick is personal but never the same few games.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from random import Random, SystemRandom
from typing import Any, Final, Literal, get_args

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from decorators.database import INJECTED_SESSION, begin_session
from handler.database.roms.rom_filters import RomFilterParams
from models.rom import Rom, RomMetadata, RomUser, RomUserStatus

RouletteMode = Literal[
    "smart",
    "want_to_play",
    "unfinished",
    "never_played",
    "achievements",
    "coop",
    "for_you",
]
"""What the player asked the roulette for. `smart` mixes the pools."""

RoulettePool = Literal[
    "want_to_play",
    "unfinished",
    "never_played",
    "achievements",
    "coop",
    "for_you",
    "genre",
    "random",
]
"""Where a pick came from, which is also the reason the widget shows."""

ROULETTE_MODES: Final[tuple[str, ...]] = get_args(RouletteMode)

SMART_WEIGHTS: Final[Mapping[RoulettePool, float]] = {
    "want_to_play": 4.0,
    "unfinished": 3.0,
    "for_you": 3.0,
    "genre": 2.0,
    "never_played": 2.0,
    "achievements": 1.0,
}
"""How strongly smart mode favours each pool. Co-op only plays on request."""

UNFINISHED_STATUSES: Final[tuple[str, ...]] = ("incomplete", "now_playing", "backlogged")
"""Statuses that mean the player started a game or queued it up."""

COOP_GAME_MODES: Final[tuple[str, ...]] = ("Co-operative", "Split screen")
"""Metadata game modes that mean people can play together on one screen."""

EXCLUDED_STATUSES: Final[tuple[RomUserStatus, ...]] = (
    RomUserStatus.RETIRED,
    RomUserStatus.NEVER_PLAYING,
)
"""A game the player retired or will never play is never suggested."""

TOP_GENRES_LIMIT: Final = 3
"""How many favourite genres feed the `genre` pool."""

GENRE_HISTORY_LIMIT: Final = 200
"""How many recently played games the favourite genres are counted over."""

FOR_YOU_FEED_LIMIT: Final = 50
"""How many recommendations the `for_you` pool draws from."""


@dataclass(frozen=True)
class RouletteConstraints:
    """What every pool is narrowed to."""

    platform_ids: tuple[int, ...] = ()
    genres: tuple[str, ...] = ()
    max_hours: float | None = None


@dataclass
class RoulettePick:
    """One roulette result."""

    rom_id: int
    pool: RoulettePool
    genre: str | None = None
    seed_rom_name: str | None = None


def pool_order(mode: str, rng: Random | SystemRandom) -> list[RoulettePool]:
    """The pools to try, in order, for one spin.

    A single-pool mode tries only its own pool. Smart mode draws an order by
    weight (each pool's key is `u ** (1 / weight)`, highest first), which keeps
    every pool reachable while favouring the heavier ones.

    Args:
        mode: The requested mode.
        rng: The random source.

    Returns:
        The pools to try, first to last.
    """
    if mode != "smart":
        return [mode]  # type: ignore[list-item]
    keyed = [
        (rng.random() ** (1.0 / weight), pool) for pool, weight in SMART_WEIGHTS.items()
    ]
    return [pool for _, pool in sorted(keyed, reverse=True)]


def pool_filters(
    pool: RoulettePool,
    constraints: RouletteConstraints,
    *,
    top_genres: Sequence[str] = (),
) -> RomFilterParams | None:
    """The gallery filters that select one pool, or None when it cannot apply.

    Args:
        pool: The pool.
        constraints: The player's platforms, genres and time.
        top_genres: The player's favourite genres, for the `genre` pool.

    Returns:
        The filters, or None for a `genre` pool with nothing to go on (the
        player chose genres already, or has played nothing yet).
    """
    base: dict[str, Any] = {
        "platform_ids": list(constraints.platform_ids) or None,
        "genres": list(constraints.genres) or None,
        "hltb_main_max_hours": constraints.max_hours,
    }
    if pool == "want_to_play":
        base["statuses"] = ["wishlist"]
    elif pool == "unfinished":
        base["statuses"] = list(UNFINISHED_STATUSES)
    elif pool == "never_played":
        base["last_played"] = False
    elif pool == "achievements":
        base["has_ra"] = True
    elif pool == "coop":
        base["game_modes"] = list(COOP_GAME_MODES)
        base["game_modes_logic"] = "any"
    elif pool == "genre":
        if constraints.genres or not top_genres:
            return None
        base["genres"] = list(top_genres)
    return RomFilterParams(**base)


def favourite_genres(genre_lists: Iterable[Sequence[str] | None], limit: int) -> list[str]:
    """The most common genres over a player's recent games, most common first.

    Ties keep first-seen order, so the most recently played genre wins.
    """
    counts: Counter[str] = Counter()
    for genres in genre_lists:
        for genre in dict.fromkeys(genres or ()):
            counts[genre] += 1
    return [genre for genre, _ in counts.most_common(limit)]


def matching_genre(rom_genres: Sequence[str] | None, wanted: Sequence[str]) -> str | None:
    """The first of `wanted` the game has, for the reason line."""
    have = set(rom_genres or ())
    return next((genre for genre in wanted if genre in have), None)


def weighted_choice(
    items: Sequence[tuple[int, float]], rng: Random | SystemRandom
) -> int | None:
    """One id from (id, weight) pairs, heavier more likely; None when empty."""
    if not items:
        return None
    total = sum(max(weight, 0.0) for _, weight in items)
    if total <= 0:
        return rng.choice(items)[0]
    mark = rng.random() * total
    for rom_id, weight in items:
        mark -= max(weight, 0.0)
        if mark <= 0:
            return rom_id
    return items[-1][0]


@begin_session
def recent_genre_lists(
    user_id: int, session: Session = INJECTED_SESSION
) -> list[list[str] | None]:
    """Genre lists of the player's most recently played games, newest first."""
    rows = session.execute(
        select(RomMetadata.genres)
        .join(RomUser, RomUser.rom_id == RomMetadata.rom_id)
        .where(RomUser.user_id == user_id, RomUser.last_played.is_not(None))
        .order_by(RomUser.last_played.desc())
        .limit(GENRE_HISTORY_LIMIT)
    ).all()
    return [row[0] for row in rows]


def not_excluded_status() -> Any:
    """Rows the roulette may suggest: no status, or one the player still plays."""
    return or_(RomUser.status.is_(None), RomUser.status.not_in(EXCLUDED_STATUSES))


def spin(
    *,
    mode: str,
    constraints: RouletteConstraints,
    pick_from: Callable[[RomFilterParams, Sequence[int] | None], list[int] | int | None],
    feed: Callable[[], Sequence[tuple[int, float, str | None]]],
    top_genres: Callable[[], list[str]],
    rom_genres: Callable[[int], Sequence[str] | None],
    exclude_rom_id: int | None = None,
    rng: Random | SystemRandom | None = None,
) -> RoulettePick | None:
    """Spin once: try each pool in order and return the first game found.

    Database access comes in through callables so the pool logic is testable
    on its own.

    Args:
        mode: The requested mode.
        constraints: Platforms, genres and time for every pool.
        pick_from: Given filters (and optionally ids to stay within), returns a
            random matching rom id, or the matching ids among those given.
        feed: The recommendation feed as (rom id, score, seed game name).
        top_genres: The player's favourite genres.
        rom_genres: A rom's genres, for the reason line.
        exclude_rom_id: The game on screen now, so a reroll moves on.
        rng: The random source.

    Returns:
        The pick, or None when no pool (and, for smart mode, not even the whole
        library under the constraints) holds a game.
    """
    rng = rng or SystemRandom()
    genres_cache: list[str] | None = None

    def genres() -> list[str]:
        nonlocal genres_cache
        if genres_cache is None:
            genres_cache = top_genres()
        return genres_cache

    for pool in pool_order(mode, rng):
        if pool == "for_you":
            items = [item for item in feed() if item[0] != exclude_rom_id]
            if not items:
                continue
            filters = pool_filters("for_you", constraints)
            assert filters is not None  # nosec B101
            allowed = pick_from(filters, [rom_id for rom_id, _, _ in items])
            allowed_ids = set(allowed) if isinstance(allowed, list) else set()
            pairs = [(rom_id, score) for rom_id, score, _ in items if rom_id in allowed_ids]
            rom_id = weighted_choice(pairs, rng)
            if rom_id is None:
                continue
            seed = next((s for r, _, s in items if r == rom_id), None)
            return RoulettePick(rom_id=rom_id, pool="for_you", seed_rom_name=seed)

        filters = pool_filters(pool, constraints, top_genres=genres() if pool == "genre" else ())
        if filters is None:
            continue
        rom_id = _pick_other(pick_from, filters, exclude_rom_id)
        if rom_id is None:
            continue
        genre = matching_genre(rom_genres(rom_id), genres()) if pool == "genre" else None
        return RoulettePick(rom_id=rom_id, pool=pool, genre=genre)

    if mode == "smart":
        filters = pool_filters("random", constraints)  # type: ignore[arg-type]
        assert filters is not None  # nosec B101
        rom_id = _pick_other(pick_from, filters, exclude_rom_id)
        if rom_id is not None:
            return RoulettePick(rom_id=rom_id, pool="random")
    return None


def _pick_other(
    pick_from: Callable[[RomFilterParams, Sequence[int] | None], list[int] | int | None],
    filters: RomFilterParams,
    exclude_rom_id: int | None,
    attempts: int = 3,
) -> int | None:
    """A random id from the filters, trying again if it is the excluded one."""
    last: int | None = None
    for _ in range(attempts):
        picked = pick_from(filters, None)
        if not isinstance(picked, int):
            return None
        last = picked
        if picked != exclude_rom_id:
            return picked
    return last


@begin_session
def ids_within(query: Any, rom_ids: Sequence[int], session: Session = INJECTED_SESSION) -> list[int]:
    """Which of `rom_ids` a filtered rom query matches."""
    if not rom_ids:
        return []
    id_query = query.order_by(None).with_only_columns(Rom.id).where(Rom.id.in_(rom_ids))
    return list(session.scalars(id_query).all())


@begin_session
def genres_of(rom_id: int, session: Session = INJECTED_SESSION) -> list[str] | None:
    """A rom's genres from its merged metadata."""
    return session.scalar(select(RomMetadata.genres).where(RomMetadata.rom_id == rom_id))
