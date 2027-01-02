"""Simulate Atlas Link (Normal) and write the data behind /research/atlas-link.

Run with the backend's environment, from the server directory:

    python scripts/atlas_link_research.py --out atlasLinkResearch.json

then copy the file to client/src/data/. Every game is seeded, so a rerun on the
same code and fact database gives the same numbers.
"""

from __future__ import annotations

import argparse
import datetime
import json
import math
import random
import sqlite3
import sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, replace
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import atlas_link.engine as engine  # noqa: E402
from version import SERVER_VERSION  # noqa: E402

GUESSES = engine.MAX_CLICKS
PLAYERS = ("random", "careful", "expert")
# Games per target country.
HEADLINE_GAMES = {"random": 500, "careful": 200, "expert": 20}
EXPERIMENT_GAMES = 200
BLIND_EXPERT_GAMES = 8
# Facts a careful player rules out after "No new link found".
DEDUCIBLE = ("continent:", "subregion:", "water:", "river:", "lang:")
CURRENCY_FAMILIES = (
    "dollar", "franc", "peso", "dinar", "pound", "rupee", "shilling", "rial", "krone", "krona",
)
# The worked game shown on the page.
EXAMPLE_ANSWER = "Kenya"
EXAMPLE_CLICKS = ("Brazil", "France", "Cameroon", "Saint Kitts and Nevis", "Kenya")
# How the expert estimates clue likelihoods: imagined games per country.
LIKELIHOOD_SEEDS = 6
LOOKAHEAD_SEEDS = 2


def db_path() -> Path:
    server = Path(__file__).resolve().parents[1]
    local = server / "data"
    return (local if local.exists() else server.parent / "data") / "country_facts.sqlite"


@dataclass(frozen=True)
class Variant:
    remove: tuple[str, ...] = ()
    add: tuple[str, ...] = ()
    late_window: tuple[float, float, float] | None = None
    guesses: int = GUESSES


class World:
    """The clue catalog of one variant, with bitmasks for fast counting."""

    def __init__(self, variant: Variant):
        self.guesses = variant.guesses
        if variant.late_window:
            engine.NORMAL_LATE_WINDOW = variant.late_window
        base = engine.get_atlas_link_index(db_path())
        self.ids = sorted(base.eligible_ids)
        features = {k: v for k, v in base.features.items() if k not in variant.remove}
        proto = base.features["continent:Europe"]
        for group in variant.add:
            for key, members in extra_features(base, group).items():
                if len(members) >= 3:
                    features[key] = replace(
                        proto, key=key, label=key, short_label=key, member_ids=frozenset(members)
                    )
        country_features = {
            cid: frozenset(k for k, f in features.items() if cid in f.member_ids) for cid in self.ids
        }
        self.index = replace(base, features=features, country_features=country_features)
        self.bits = {cid: 1 << n for n, cid in enumerate(self.ids)}
        self.traits = {
            cid: [(k, self.mask(features[k].member_ids), features[k].tier_rank == 3)
                  for k in country_features[cid]]
            for cid in self.ids
        }
        for traits in self.traits.values():
            traits.sort()
        self.borders = {cid: self.mask(self.index.borders[cid]) for cid in self.ids}
        self._openers: dict = {}

    def mask(self, members) -> int:
        return sum(self.bits[c] for c in members if c in self.bits)

    def pick(self, guess, target, pool, remaining, used, flag, click, seed):
        clue, _, _, new_pool, new_remaining, key, new_flag = engine._pick_clue_for_click(
            self.index, guess, target, pool, remaining, used, flag,
            click_number=click, seed=seed, difficulty="normal",
        )
        return clue.label, new_pool, new_remaining, key, new_flag


def extra_features(index, group: str) -> dict[str, set[int]]:
    """Clues that are not in the game, rebuilt for "what if" experiments."""
    found: dict[str, set[int]] = defaultdict(set)
    ids = set(index.eligible_ids)
    if group == "broad":
        greece = index.countries[index.resolve_country_id("Greece")].area_km2
        for cid in ids:
            country = index.countries[cid]
            if "a" in engine.normalize_country_key(country.name):
                found["name:contains_a"].add(cid)
            if 0 < country.area_km2 < greece:
                found["geo:area_smaller_greece"].add(cid)
    elif group == "crops":
        for key, _, _, _, members in engine.CURATED_FEATURE_GROUPS:
            if key in engine.CROP_FEATURES:
                found[key] = {index.resolve_country_id(name) for name in members} & ids
    elif group == "neighbour":
        for cid in ids:
            if len(index.borders[cid]) >= 3:
                found[f"nbr:{cid}"] = set(index.borders[cid]) & ids
    elif group == "currency":
        with sqlite3.connect(db_path()) as conn:
            for cid, name in conn.execute("SELECT country_id, currency_name FROM country_currencies"):
                for family in CURRENCY_FAMILIES:
                    if cid in ids and family in (name or "").lower().split():
                        found[f"money:{family}"].add(cid)
    return found


class Game:
    def __init__(self, world: World, target: int, number: int):
        self.world = world
        self.target = target
        self.seed = f"atlas-research-{number}"
        self.rng = random.Random(number)
        self.pool = frozenset(world.ids)
        self.remaining = set(world.ids)
        self.used: set[str] = set()
        self.flag = False
        self.click = 0
        self.left: list[int] = []
        self.misses_without_link = 0
        self.clicked: list[int] = []

    def guess(self, cid: int):
        """Play one guess. Returns None on a win, else what the player sees."""
        self.click += 1
        self.clicked.append(cid)
        if cid == self.target:
            return None
        self.remaining.discard(cid)
        label, pool, remaining, key, flag = self.world.pick(
            cid, self.target, self.pool, self.remaining, self.used, self.flag, self.click, self.seed
        )
        self.pool, self.remaining = pool, set(remaining)
        self.flag |= flag
        if key:
            self.used.add(key)
        self.left.append(len(remaining))
        self.misses_without_link += label == "No new link found"
        return label


def play_random(world: World, game: Game, _cache) -> int:
    while game.click < world.guesses:
        if game.guess(game.rng.choice(sorted(game.remaining))) is None:
            break
    return len(game.remaining)


def opener(world: World, known: set[int], used: set[str], flag: bool, click: int) -> int:
    """The blue country whose facts split the remaining candidates most evenly."""
    live = world.mask(known)
    state = (live, frozenset(used), flag, click)
    if state in world._openers:
        return world._openers[state]
    n = len(known)
    weights: dict[int, int] = {}

    def weight(mask):
        if mask not in weights:
            k = (mask & live).bit_count()
            weights[mask] = k * (n - k)
        return weights[mask]

    structural_used = bool(used & engine.STRUCTURAL_OPENER_FEATURES)
    best, best_score = None, -1
    for cid in sorted(known):
        score = 0
        for key, mask, is_flag in world.traits[cid]:
            if key in used or (is_flag and (flag or key in engine.PROGRESSIVE_UNIFIED_EXCLUDED_FLAGS)):
                continue
            if key in engine.STRUCTURAL_OPENER_FEATURES and (structural_used or click >= 3):
                continue
            score += weight(mask)
        if click >= 2:
            score += weight(world.borders[cid])
        if score > best_score:
            best, best_score = cid, score
    world._openers[state] = best
    return best


def finish_score(world: World, game: Game, known: set[int], guess: int) -> float:
    """Chance of winning now, or with a random pick among what one more clue leaves."""
    click = game.click + 1
    unguessed = game.remaining - {guess}
    score = 1.0
    for possible in known - {guess}:
        _, _, remaining, _, _ = world.pick(
            guess, possible, game.pool, unguessed, game.used, game.flag, click, "imagined"
        )
        score += min(1, (world.guesses - click) / len(remaining & known))
    return round(score, 12)


def play_careful(world: World, game: Game, cache) -> int:
    known = set(world.ids)
    while game.click < world.guesses:
        click = game.click + 1
        if click == world.guesses:
            choice = game.rng.choice(sorted(known))
        else:
            choice = opener(world, known, game.used, game.flag, click)
            if 1 < len(known) <= 12:
                state = (click, game.pool, frozenset(game.remaining), frozenset(known),
                         frozenset(game.used), game.flag)
                if state not in cache:
                    scores = [(finish_score(world, game, known, c), c) for c in sorted(known)]
                    top = max(score for score, _ in scores)
                    cache[state] = [c for score, c in scores if score == top]
                choice = game.rng.choice(cache[state])
        pool, used = game.pool, set(game.used)
        label = game.guess(choice)
        if label is None:
            break
        known.discard(choice)
        if click < world.guesses and label == "No new link found":
            index = world.index
            border = index.borders[choice]
            if f"__border__{choice}" not in used and len(pool & border) < len(pool):
                known -= border
            for key in index.country_features[choice] - used:
                feat = index.features[key]
                if (key.startswith(DEDUCIBLE) and feat.tier_rank < 3
                        and key not in engine.STRUCTURAL_OPENER_FEATURES
                        and len(pool & feat.member_ids) < len(pool)):
                    known -= feat.member_ids
        known &= game.remaining
    return len(game.remaining)


def play_expert(world: World, game: Game, cache, reasons_about_clues: bool = True) -> int:
    """Weighs every country by how likely it was to produce the clues actually shown."""
    weights = {c: 1 / len(world.ids) for c in world.ids}
    history: tuple = ()
    while game.click < world.guesses:
        if history not in cache:
            cache[history] = expert_choice(world, game, weights)
        choice = cache[history]
        pool, used, flag = game.pool, frozenset(game.used), game.flag
        unguessed = game.remaining - {choice}
        label = game.guess(choice)
        if label is None:
            break
        weights.pop(choice, None)
        seen = (label, frozenset(game.remaining))
        if reasons_about_clues:
            likely = {}
            for c in weights:
                if c in seen[1]:
                    hits = 0
                    for n in range(LIKELIHOOD_SEEDS):
                        imagined, _, remaining, _, _ = world.pick(
                            choice, c, pool, unguessed, used, flag, game.click, f"like-{n}"
                        )
                        hits += (imagined, frozenset(remaining)) == seen
                    likely[c] = weights[c] * (hits + 0.2)
        else:
            likely = {c: 1.0 for c in weights if c in seen[1]}
        total = sum(likely.values())
        weights = {c: w / total for c, w in likely.items()}
        history += ((choice, seen),)
    return len(game.remaining)


def expert_choice(world: World, game: Game, weights: dict[int, float]) -> int:
    click = game.click + 1
    left = world.guesses - click
    if left == 0:
        return max(weights, key=lambda c: (weights[c], -c))
    options = [c for c in world.ids if c not in game.clicked]
    if click > 1:
        mass = [(world.bits[c], w) for c, w in weights.items()]
        memo: dict[int, float] = {}
        scored = []
        for guess in options:
            total = 0.0
            for key, mask, _ in world.traits[guess]:
                if key in game.used:
                    continue
                if mask not in memo:
                    k = sum(w for bit, w in mass if mask & bit)
                    memo[mask] = k * (1 - k)
                total += memo[mask]
            scored.append((-total, guess))
        likeliest = sorted(weights, key=lambda c: (-weights[c], c))[:12]
        options = sorted({g for _, g in sorted(scored)[:20]} | set(likeliest))
    best = None
    for guess in options:
        groups: dict[tuple, list[float]] = defaultdict(list)
        unguessed = game.remaining - {guess}
        for c, w in weights.items():
            if c == guess:
                continue
            for n in range(LOOKAHEAD_SEEDS):
                label, _, remaining, _, _ = world.pick(
                    guess, c, game.pool, unguessed, game.used, game.flag, click, f"look-{n}"
                )
                groups[label, frozenset(remaining)].append(w / LOOKAHEAD_SEEDS)
        hit = weights.get(guess, 0.0)
        reachable, spread = hit, 0.0
        for group in groups.values():
            reachable += sum(sorted(group, reverse=True)[: left * LOOKAHEAD_SEEDS])
            spread += sum(group) * math.log2(len(group) / LOOKAHEAD_SEEDS + 1)
        # Early every country is still reachable, so shrink the field; late, maximise wins.
        score = ((3 * hit - spread,) if len(weights) > 3 * left
                 else (round(reachable, 6), -spread))
        if best is None or score > best[0]:
            best = (score, guess)
    return best[1]


def example_game(world: World) -> dict:
    index = world.index
    game = Game(world, index.resolve_country_id(EXAMPLE_ANSWER), 1)
    steps = []
    for name in EXAMPLE_CLICKS:
        clue = game.guess(index.resolve_country_id(name))
        # The winning click has no clue and leaves only the answer.
        steps.append({"click": name, "clue": clue, "left": len(game.remaining) if clue else 1})
    assert steps[-1]["clue"] is None, "the example game no longer ends on the answer"
    return {"answer": EXAMPLE_ANSWER, "steps": steps}


_WORLD: World | None = None


def _init(variant: Variant):
    global _WORLD
    _WORLD = World(variant)


def _shard(task):
    player, targets, games, reasons = task
    world = _WORLD
    rows = []
    expert_cache: dict = {}
    for target in targets:
        careful_cache: dict = {}
        turns: Counter = Counter()
        left_sum, left_n = [0] * world.guesses, [0] * world.guesses
        clicks: Counter = Counter()
        no_link = misses = bonus = 0
        for n in range(games):
            game = Game(world, target, target * 10007 + n)
            if player == "random":
                play_random(world, game, None)
            elif player == "careful":
                play_careful(world, game, careful_cache)
            else:
                play_expert(world, game, expert_cache, reasons)
            won = game.clicked[-1] == target
            turns[game.click if won else "lost"] += 1
            bonus += not won and len(game.remaining) == 1
            for k, size in enumerate(game.left):
                left_sum[k] += size
                left_n[k] += 1
            misses += len(game.left)
            no_link += game.misses_without_link
            clicks.update(game.clicked)
        rows.append((target, turns, left_sum, left_n, clicks, no_link, misses, bonus))
    return rows


def run(player: str, games: int, variant: Variant = Variant(), reasons: bool = True) -> dict:
    ids = sorted(engine.get_atlas_link_index(db_path()).eligible_ids)
    shards = 8 if player == "expert" else 64
    with ProcessPoolExecutor(8, initializer=_init, initargs=(variant,)) as executor:
        tasks = [(player, ids[k::shards], games, reasons) for k in range(shards)]
        rows = [row for part in executor.map(_shard, tasks) for row in part]
    rows.sort()
    turns: Counter = Counter()
    clicks: Counter = Counter()
    left_sum, left_n = [0] * variant.guesses, [0] * variant.guesses
    for _, t, ls, ln, c, *_ in rows:
        turns.update(t)
        clicks.update(c)
        left_sum = [a + b for a, b in zip(left_sum, ls)]
        left_n = [a + b for a, b in zip(left_n, ln)]
    total = sum(turns.values())
    return {
        "games": total,
        "winRate": 100 * (total - turns["lost"]) / total,
        "bonusWinRate": 100 * (total - turns["lost"] + sum(r[7] for r in rows)) / total,
        "byGuess": [100 * turns[k] / total for k in range(1, variant.guesses + 1)],
        "lost": 100 * turns["lost"] / total,
        "leftAfterMiss": [s / n for s, n in zip(left_sum[:-1], left_n[:-1]) if n],
        "noLinkShare": 100 * sum(r[5] for r in rows) / sum(r[6] for r in rows),
        "clicks": clicks,
        "countries": {r[0]: 100 * (1 - r[1]["lost"] / sum(r[1].values())) for r in rows},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--scale", type=float, default=1.0, help="Fraction of games, for a smoke run")
    args = parser.parse_args()

    def games(n):
        return max(1, round(n * args.scale))

    world = World(Variant())
    index = world.index

    headline = {}
    for player in PLAYERS:
        headline[player] = run(player, games(HEADLINE_GAMES[player]))
        print(player, round(headline[player]["winRate"], 2), flush=True)
    blind = run("expert", games(BLIND_EXPERT_GAMES), reasons=False)
    print("expert without clue reasoning", round(blind["winRate"], 2), flush=True)

    experiments = [
        ("Without Council of Europe and OIC",
         Variant(remove=("org:Council of Europe", "org:OIC (Islamic Cooperation)"))),
        ('With "contains A" and "smaller than Greece"', Variant(add=("broad",))),
        ('Without "Christian"', Variant(remove=("religion:Christian",))),
        ("With rice and wheat", Variant(add=("crops",))),
        ('With "both border the same country"', Variant(add=("neighbour",))),
        ("With currency type (dollar, franc…)", Variant(add=("currency",))),
        ("Old late game (clues keep 25–55%)", Variant(late_window=(0.25, 0.55, 0.40))),
        ("9 guesses instead of 8", Variant(guesses=GUESSES + 1)),
    ]
    baseline = {p: run(p, games(EXPERIMENT_GAMES)) for p in ("random", "careful")}
    results = [{"label": "Current game", **{p: r["winRate"] for p, r in baseline.items()}}]
    for label, variant in experiments:
        results.append({
            "label": label,
            **{p: run(p, games(EXPERIMENT_GAMES), variant)["winRate"] for p in ("random", "careful")},
        })
        print(results[-1], flush=True)
    results.append({
        "label": "Bonus guess when one country is left",
        **{p: r["bonusWinRate"] for p, r in baseline.items()},
    })

    continents = {
        cid: sorted(k.split(":", 1)[1] for k in index.country_features[cid] if k.startswith("continent:"))
        for cid in world.ids
    }

    def by_continent(counts):
        shares: Counter = Counter()
        for cid, count in counts.items():
            for name in continents[cid]:
                shares[name] += count / len(continents[cid])
        total = sum(shares.values())
        return {name: 100 * value / total for name, value in shares.items()}

    catalog = by_continent({cid: 1 for cid in world.ids})
    clicked = {p: by_continent(headline[p]["clicks"]) for p in PLAYERS}

    def country_rows(player):
        rates = headline[player]["countries"]
        return [
            {"name": index.countries[c].name, **{p: headline[p]["countries"][c] for p in PLAYERS}}
            for c in sorted(rates, key=lambda c: (rates[c], index.countries[c].name))[:10]
        ]

    data = {
        "generatedOn": datetime.date.today().isoformat(),
        "version": SERVER_VERSION,
        "countries": len(world.ids),
        "clues": len(index.features),
        "example": example_game(world),
        "players": {
            p: {
                **{k: v for k, v in headline[p].items() if k not in ("clicks", "countries", "bonusWinRate")},
                "perCountry": HEADLINE_GAMES[p],
                # Countries won under 60%, 60–70, 70–80, 80–90, 90–95, 95 and above.
                "countryBands": [
                    sum(lo <= rate < hi for rate in headline[p]["countries"].values())
                    for lo, hi in ((0, 60), (60, 70), (70, 80), (80, 90), (90, 95), (95, 101))
                ],
            }
            for p in PLAYERS
        },
        "continents": [
            {"name": name, "countries": share, **{p: clicked[p].get(name, 0) for p in PLAYERS}}
            for name, share in sorted(catalog.items(), key=lambda item: -item[1])
        ],
        "hardest": {p: country_rows(p) for p in ("random", "careful")},
        "experiments": results,
        "experimentGames": EXPERIMENT_GAMES * len(world.ids),
        "blindExpert": {"winRate": blind["winRate"], "games": blind["games"]},
    }

    def rounded(value):
        if isinstance(value, float):
            return round(value, 2)
        if isinstance(value, dict):
            return {k: rounded(v) for k, v in value.items()}
        if isinstance(value, list):
            return [rounded(v) for v in value]
        return value

    args.out.write_text(json.dumps(rounded(data), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("wrote", args.out)


if __name__ == "__main__":
    main()
