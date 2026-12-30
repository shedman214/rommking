"""Pool logic of the Smart Game Roulette (handler/roulette.py), no database."""

from random import Random

from handler import roulette
from handler.roulette import RouletteConstraints


def test_single_pool_modes_try_only_their_pool() -> None:
    for mode in ("want_to_play", "unfinished", "never_played", "achievements", "coop"):
        assert roulette.pool_order(mode, Random(1)) == [mode]


def test_smart_order_holds_every_weighted_pool_once() -> None:
    order = roulette.pool_order("smart", Random(7))
    assert sorted(order) == sorted(roulette.SMART_WEIGHTS)
    assert "coop" not in order


def test_smart_order_favours_heavier_pools() -> None:
    rng = Random(3)
    firsts = [roulette.pool_order("smart", rng)[0] for _ in range(4000)]
    assert firsts.count("want_to_play") > firsts.count("achievements") * 2


def test_pool_filters_carry_the_constraints() -> None:
    constraints = RouletteConstraints(platform_ids=(4,), genres=("RPG",), max_hours=3)
    filters = roulette.pool_filters("want_to_play", constraints)
    assert filters is not None
    assert filters.statuses == ["wishlist"]
    assert filters.platform_ids == [4]
    assert filters.genres == ["RPG"]
    assert filters.hltb_main_max_hours == 3


def test_pool_filters_per_pool() -> None:
    none = RouletteConstraints()
    unfinished = roulette.pool_filters("unfinished", none)
    assert unfinished is not None
    assert unfinished.statuses == ["incomplete", "now_playing", "backlogged"]
    never = roulette.pool_filters("never_played", none)
    assert never is not None and never.last_played is False
    ach = roulette.pool_filters("achievements", none)
    assert ach is not None and ach.has_ra is True
    coop = roulette.pool_filters("coop", none)
    assert coop is not None
    assert coop.game_modes == ["Co-operative", "Split screen"]
    assert coop.game_modes_logic == "any"


def test_genre_pool_needs_favourites_and_no_chosen_genres() -> None:
    assert roulette.pool_filters("genre", RouletteConstraints()) is None
    chosen = RouletteConstraints(genres=("Racing",))
    assert roulette.pool_filters("genre", chosen, top_genres=["RPG"]) is None
    filters = roulette.pool_filters("genre", RouletteConstraints(), top_genres=["RPG"])
    assert filters is not None and filters.genres == ["RPG"]


def test_favourite_genres_counts_each_game_once() -> None:
    lists = [["RPG", "RPG", "Adventure"], ["RPG"], ["Racing"], None, ["Adventure"]]
    assert roulette.favourite_genres(lists, 2) == ["RPG", "Adventure"]


def test_matching_genre() -> None:
    assert roulette.matching_genre(["Puzzle", "RPG"], ["RPG", "Puzzle"]) == "RPG"
    assert roulette.matching_genre(None, ["RPG"]) is None


def test_weighted_choice() -> None:
    assert roulette.weighted_choice([], Random(1)) is None
    rng = Random(5)
    picks = [roulette.weighted_choice([(1, 9.0), (2, 1.0)], rng) for _ in range(2000)]
    assert picks.count(1) > picks.count(2) * 4
    assert roulette.weighted_choice([(3, 0.0)], Random(1)) == 3


def _spin(mode: str, pools: dict[str, list[int]], **kwargs):
    calls: list[str] = []

    def pick_from(filters, within):
        if within is not None:
            return [i for i in within if i in pools.get("for_you_allowed", within)]
        key = (
            "want_to_play" if filters.statuses == ["wishlist"]
            else "unfinished" if filters.statuses
            else "never_played" if filters.last_played is False
            else "achievements" if filters.has_ra
            else "coop" if filters.game_modes
            else "genre" if filters.genres
            else "random"
        )
        calls.append(key)
        ids = pools.get(key, [])
        return ids[0] if ids else None

    pick = roulette.spin(
        mode=mode,
        constraints=RouletteConstraints(),
        pick_from=pick_from,
        feed=lambda: kwargs.get("feed", []),
        top_genres=lambda: kwargs.get("top", []),
        rom_genres=lambda rom_id: kwargs.get("rom_genres", []),
        exclude_rom_id=kwargs.get("exclude"),
        rng=Random(kwargs.get("seed", 1)),
    )
    return pick, calls


def test_spin_single_pool() -> None:
    pick, _ = _spin("want_to_play", {"want_to_play": [11]})
    assert pick is not None and (pick.rom_id, pick.pool) == (11, "want_to_play")
    pick, _ = _spin("want_to_play", {"random": [5]})
    assert pick is None


def test_spin_smart_falls_back_to_random() -> None:
    pick, calls = _spin("smart", {"random": [5]})
    assert pick is not None and (pick.rom_id, pick.pool) == (5, "random")
    assert calls[-1] == "random"


def test_spin_genre_reason() -> None:
    pick, _ = _spin("smart", {"genre": [8]}, top=["RPG"], rom_genres=["RPG"])
    assert pick is not None
    assert (pick.rom_id, pick.pool, pick.genre) == (8, "genre", "RPG")


def test_spin_for_you_uses_feed_and_seed_name() -> None:
    feed = [(21, 2.0, "Chrono Trigger"), (22, 1.0, None)]
    pick, _ = _spin("for_you", {}, feed=feed, exclude=22)
    assert pick is not None
    assert (pick.rom_id, pick.pool, pick.seed_rom_name) == (21, "for_you", "Chrono Trigger")


def test_spin_for_you_respects_constraints() -> None:
    feed = [(21, 2.0, None)]
    pick, _ = _spin("for_you", {"for_you_allowed": []}, feed=feed)
    assert pick is None


def test_reroll_avoids_the_current_game_when_it_can() -> None:
    sequence = iter([7, 7, 9])

    def pick_from(filters, within):
        return next(sequence)

    pick = roulette.spin(
        mode="want_to_play",
        constraints=RouletteConstraints(),
        pick_from=pick_from,
        feed=list,
        top_genres=list,
        rom_genres=lambda _: [],
        exclude_rom_id=7,
        rng=Random(1),
    )
    assert pick is not None and pick.rom_id == 9
