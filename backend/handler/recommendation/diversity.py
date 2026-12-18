"""Keeps a recommendation list from collapsing into one series.

Similarity ranking alone puts every Metroid game above every Metroidvania,
which makes "Similar games" a duplicate of a franchise filter. Applied when
serving rather than when building, so the policy can change without a rebuild.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Iterable, Mapping, Sequence
from typing import Final, TypeVar

from models.rom import Rom

# Neighbours allowed from any one series before the rest are dropped. Low
# enough that a deep franchise cannot fill the section on its own, high enough
# that a close same-series match is not traded for a far weaker unrelated one.
MAX_PER_SERIES: Final = 3

# Entries to rank per entry returned, since the caps below drop candidates.
OVERFETCH_FACTOR: Final = 5

T = TypeVar("T")


def series_keys(rom: Rom) -> set[str]:
    """Every series a game belongs to, franchises and collections alike.

    All of them, not just the first: IGDB lists franchises in no stable order,
    so keying on one splits a single real series across several counters.
    """
    metadatum = rom.metadatum
    if metadatum is None:
        return set()

    return {
        str(value)
        for values in (metadatum.franchises, metadatum.collections)
        for value in (values or [])
        if value
    }


def collapse_sibling_groups(
    items: Iterable[T],
    rom_id_of: Callable[[T], int],
    group_keys: Mapping[int, int],
    seen: set[int] | None = None,
) -> list[T]:
    """Keep the first item from each sibling group, so a game shows once.

    Groups already in `seen` are dropped, and `seen` gains the groups kept.
    """
    seen = set() if seen is None else seen
    kept: list[T] = []
    for item in items:
        rom_id = rom_id_of(item)
        group_key = group_keys.get(rom_id, rom_id)
        if group_key not in seen:
            seen.add(group_key)
            kept.append(item)
    return kept


def cap_by_series(
    items: Iterable[T],
    resolve_rom: Callable[[T], Rom | None],
    *,
    limit: int,
    max_per_series: int = MAX_PER_SERIES,
    max_per_platform: int | None = None,
) -> list[T]:
    """Take items in order, allowing at most `max_per_series` from each series.

    Games with no series are never capped: treating them as one group would
    suppress most of an unmatched shelf. `max_per_platform` additionally stops
    one platform owning the result, which only the personalised feed wants.
    """
    # Positions are tracked so backfilled entries slot back into score order
    # rather than being appended after lower-scoring ones.
    selected: list[tuple[int, T]] = []
    overflow: list[tuple[int, T]] = []
    counts: dict[str, int] = {}
    platform_counts: dict[int, int] = {}

    for position, item in enumerate(items):
        rom = resolve_rom(item)
        if rom is None:
            continue

        keys = series_keys(rom)
        # Saturated on any one of its series is enough: whichever franchise it
        # is, a third entry from it is the repetition the cap exists to stop.
        if keys and any(counts.get(key, 0) >= max_per_series for key in keys):
            overflow.append((position, item))
            continue

        if (
            max_per_platform is not None
            and platform_counts.get(rom.platform_id, 0) >= max_per_platform
        ):
            overflow.append((position, item))
            continue

        for key in keys:
            counts[key] = counts.get(key, 0) + 1
        platform_counts[rom.platform_id] = platform_counts.get(rom.platform_id, 0) + 1

        selected.append((position, item))
        if len(selected) >= limit:
            return [item for _, item in selected]

    # A shelf deep in one franchise can cap away nearly everything, and a
    # slightly repetitive row beats an empty one.
    for entry in overflow:
        if len(selected) >= limit:
            break
        selected.append(entry)

    selected.sort(key=lambda entry: entry[0])
    return [item for _, item in selected]


# The personalised feed is stricter than "Similar games": it should read as a
# spread of things to try, not the next three entries of each series.
FEED_MAX_PER_SERIES: Final = 2
FEED_MAX_PER_SEED: Final = 2
# Share of the row reserved for games outside their seed's series, found
# through shared genres, themes and gameplay tags.
FEED_CROSS_SERIES_SHARE: Final = 1 / 3


def diversify_feed(
    items: Sequence[T],
    resolve_rom: Callable[[T], Rom | None],
    seed_of: Callable[[T], int | None],
    seed_series: Mapping[int, set[str]],
    *,
    limit: int,
    max_per_platform: int | None = None,
) -> list[T]:
    """Pick the feed in score order under per-series, per-seed and per-platform caps,
    keeping about a third of the row for games from other series than their seed.

    When the caps leave the row short they relax in steps (seed, then series,
    then everything), since a slightly repetitive row beats an empty one.
    """
    cross_quota = math.ceil(limit * FEED_CROSS_SERIES_SHARE)

    def is_cross(item: T, rom: Rom) -> bool:
        seed = seed_of(item)
        return not (series_keys(rom) & seed_series.get(seed or -1, set()))

    selected: list[tuple[int, T]] = []
    taken: set[int] = set()

    def fill(max_series: int, max_seed: int, platform_cap: int | None, reserve: bool) -> None:
        series_counts: dict[str, int] = {}
        seed_counts: dict[int, int] = {}
        platform_counts: dict[int, int] = {}
        same_series = 0
        for _, item in selected:
            rom = resolve_rom(item)
            if rom is None:
                continue
            for key in series_keys(rom):
                series_counts[key] = series_counts.get(key, 0) + 1
            seed = seed_of(item)
            if seed is not None:
                seed_counts[seed] = seed_counts.get(seed, 0) + 1
            platform_counts[rom.platform_id] = platform_counts.get(rom.platform_id, 0) + 1
            same_series += 0 if is_cross(item, rom) else 1

        for position, item in enumerate(items):
            if len(selected) >= limit:
                return
            if position in taken:
                continue
            rom = resolve_rom(item)
            if rom is None:
                continue
            keys = series_keys(rom)
            seed = seed_of(item)
            cross = is_cross(item, rom)
            if keys and any(series_counts.get(k, 0) >= max_series for k in keys):
                continue
            if seed is not None and seed_counts.get(seed, 0) >= max_seed:
                continue
            if platform_cap is not None and platform_counts.get(rom.platform_id, 0) >= platform_cap:
                continue
            # Leave room for cross-series picks until the quota could still be met.
            if reserve and not cross and same_series >= limit - cross_quota:
                continue
            taken.add(position)
            selected.append((position, item))
            for k in keys:
                series_counts[k] = series_counts.get(k, 0) + 1
            if seed is not None:
                seed_counts[seed] = seed_counts.get(seed, 0) + 1
            platform_counts[rom.platform_id] = platform_counts.get(rom.platform_id, 0) + 1
            same_series += 0 if cross else 1

    fill(FEED_MAX_PER_SERIES, FEED_MAX_PER_SEED, max_per_platform, reserve=True)
    fill(FEED_MAX_PER_SERIES, FEED_MAX_PER_SEED, max_per_platform, reserve=False)
    fill(FEED_MAX_PER_SERIES, FEED_MAX_PER_SEED + 1, max_per_platform, reserve=False)
    fill(MAX_PER_SERIES, FEED_MAX_PER_SEED + 2, None, reserve=False)
    fill(limit, limit, None, reserve=False)

    selected.sort(key=lambda entry: entry[0])
    return [item for _, item in selected]
