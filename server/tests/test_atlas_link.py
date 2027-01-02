"""Unit and API tests for Atlas Link (/atlas-link) detective map mode."""

from __future__ import annotations

import base64
import itertools
import json
import pathlib
from dataclasses import replace
from unittest.mock import AsyncMock

import pytest

from atlas_link.engine import (
    CATEGORY_SLOTS,
    CROP_FEATURES,
    CURATED_FEATURE_GROUPS,
    CURATED_FLAG_FEATURES,
    CURATED_MAJOR_RIVERS,
    EXCLUDED_COUNTRY_FEATURES,
    EXCLUDED_RIVERS,
    HARD_MODE_EXCLUDED_FEATURES,
    MAX_CLICKS,
    PROGRESSIVE_EXCLUDED_FEATURES,
    AtlasLinkIndex,
    CountryEntry,
    _pick_clue_for_click,
    _true_power_tier,
    build_target_dossier,
    evaluate_turn,
    generate_atlas_link_token,
    get_atlas_link_index,
    replay_state,
    select_target_country_id,
    verify_atlas_link_token,
)
from schemas.atlas_link import AtlasLinkCountryOption

_TEST_DIR = pathlib.Path(__file__).resolve().parent
_DATA_DIR = (
    _TEST_DIR.parent / "data"
    if (_TEST_DIR.parent / "data").exists()
    else _TEST_DIR.parents[1] / "data"
)
DB_PATH = _DATA_DIR / "country_facts.sqlite"
GEOJSON_PATH = _TEST_DIR.parents[1] / "client" / "public" / "countries_50m.geojson"


def _idx():
    if not DB_PATH.exists():
        pytest.skip("Countrydle local SQLite KB is missing")
    return get_atlas_link_index(DB_PATH)


@pytest.fixture
def minimal_atlas_index():
    countries = {
        1: CountryEntry(1, "France", "French Republic", "FR", 46, 2, 68_000_000, 551_000),
        2: CountryEntry(2, "Japan", "Japan", "JP", 36, 138, 124_000_000, 378_000),
    }
    return AtlasLinkIndex(
        countries=countries,
        eligible_ids=list(countries),
        name_to_id={entry.name.lower(): entry.id for entry in countries.values()},
        features={},
        country_features={},
        borders={},
        country_options=[
            AtlasLinkCountryOption(name=entry.name, iso2=entry.iso2)
            for entry in countries.values()
        ],
        dossier_facts={},
    )


def test_kb_guardrails_and_min_size():
    index = _idx()
    assert len(index.eligible_ids) >= 180

    # Every indexed feature must be shared by at least 3 countries
    for key, feat in index.features.items():
        assert len(feat.member_ids) >= 3, f"Feature {key} has < 3 members"

    # Negative/broad water traits are excluded; positive traits remain
    assert "geo:mainland" not in index.features
    assert "geo:coastal" not in index.features
    assert "geo:island" in index.features
    assert "geo:landlocked" in index.features

    # Duplicate/noisy subregions are excluded; clean canonical counterparts remain
    assert "subregion:Mediterranean" not in index.features
    assert "subregion:Transcaucasia" not in index.features
    assert "subregion:GCC" not in index.features
    assert "subregion:Southern Asia" not in index.features
    assert "water:Mediterranean Sea" in index.features
    assert "subregion:Caucasus" in index.features
    assert "subregion:South Asia" in index.features
    assert "org:GCC" in index.features


@pytest.mark.parametrize(
    ("key", "label", "included", "excluded"),
    [
        (
            # Norway and South Africa only qualify via remote islands; Germany's
            # and the Netherlands' last eruptions predate 1800; the UK's
            # volcanoes are all in separate overseas territories.
            "geo:volcano_since_1800", "Has a volcano that erupted since 1800",
            ("Iceland", "Italy", "Cameroon", "India", "Tonga"),
            ("Ireland", "United Kingdom", "Norway", "South Africa", "Germany", "Netherlands"),
        ),
        (
            # France counts via French Guiana; East Timor's only monkey is
            # probably an ancient introduction.
            "nature:monkeys", "Has native monkey species",
            ("Japan", "Morocco", "France"),
            ("Ireland", "United Kingdom", "United States", "East Timor"),
        ),
        (
            "nature:tropical_forest", "Has tropical forest",
            ("Brazil", "Australia", "East Timor", "Sao Tome and Principe"),
            ("Nepal", "Japan", "Somalia", "Cape Verde", "Egypt"),
        ),
        (
            "lang:two_official", "Has two or more official languages",
            ("Canada", "Finland", "Mali", "Guinea", "Iraq"),
            ("Spain", "Norway", "Peru", "Poland"),
        ),
        (
            # Kurdish counts for Iraq, Swedish for Finland, Dhivehi for Maldives.
            "lang:indo_european", "Has an official Indo-European language",
            ("Poland", "Iran", "India", "Iraq", "Finland", "Maldives"),
            ("Hungary", "Estonia", "Turkey", "Mali", "Japan"),
        ),
    ],
)
def test_curated_clue_membership(key, label, included, excluded):
    index = _idx()
    feature = index.features[key]
    assert feature.label == label
    for name in included:
        cid = index.resolve_country_id(name)
        assert cid is not None and cid in feature.member_ids
    for name in excluded:
        cid = index.resolve_country_id(name)
        assert cid is not None and cid not in feature.member_ids


@pytest.mark.parametrize(
    ("key", "target_name", "guess_name", "difficulty", "allowed"),
    [
        ("geo:volcano_since_1800", "Iceland", "Italy", "normal", True),
        ("geo:volcano_since_1800", "Iceland", "Italy", "hard", True),
        ("nature:monkeys", "Japan", "Morocco", "normal", True),
        ("nature:monkeys", "Japan", "Morocco", "hard", False),
        ("nature:tropical_forest", "Brazil", "Malaysia", "hard", True),
        ("lang:two_official", "Canada", "Kenya", "hard", True),
    ],
)
def test_curated_clue_difficulty(key, target_name, guess_name, difficulty, allowed):
    index = _idx()
    target = index.resolve_country_id(target_name)
    guess = index.resolve_country_id(guess_name)
    shared = index.country_features[target] & index.country_features[guess]
    clue, _, _, pool, _, chosen, _ = _pick_clue_for_click(
        index, guess, target, set(index.eligible_ids), set(index.eligible_ids) - {guess},
        shared - {key}, False, seed="wildlife-volcano", difficulty=difficulty,
    )
    assert chosen == (key if allowed else None)
    if allowed:
        assert pool == index.features[key].member_ids
        assert clue.matching_countries == (
            [] if difficulty == "hard"
            else sorted(index.countries[cid].name for cid in pool)
        )
    else:
        assert clue.is_dry_fallback


@pytest.mark.parametrize(
    ("key", "label", "included", "excluded"),
    [
        (
            "org:Council of Europe", "Council of Europe member",
            ("Montenegro", "Turkey", "United Kingdom"), ("Russia", "Belarus", "Kosovo"),
        ),
        (
            "org:OIC (Islamic Cooperation)", "OIC (Islamic Cooperation) member",
            ("Turkmenistan", "Turkey", "Guyana"), ("India", "Russia"),
        ),
    ],
)
def test_council_of_europe_and_oic_membership(key, label, included, excluded):
    index = _idx()
    feature = index.features[key]
    assert feature.label == label
    for name in included:
        assert index.resolve_country_id(name) in feature.member_ids
    for name in excluded:
        cid = index.resolve_country_id(name)
        assert cid is not None and cid not in feature.member_ids


def test_disabled_clues_are_absent_from_the_active_catalog():
    index = _idx()
    disabled = {"agri:rice", "agri:wheat", "name:contains_a", "geo:area_smaller_greece"}
    assert disabled.isdisjoint(index.features)
    assert all(disabled.isdisjoint(keys) for keys in index.country_features.values())


def test_curated_groups_resolve_cleanly_and_boost_sparse_countries():
    from country_eligibility import is_country_eligible

    index = _idx()
    for fkey, _cat, _lbl, _short, members in CURATED_FEATURE_GROUPS:
        for name in members:
            if not is_country_eligible(name):
                continue
            cid = index.resolve_country_id(name)
            assert cid is not None and cid in index.countries, (
                f"Curated group {fkey} has unresolved country {name!r}"
            )
        if fkey not in CROP_FEATURES:
            assert fkey in index.features, f"Curated group {fkey} missing from index"

    for key, _, _, members in CURATED_FLAG_FEATURES:
        feature = index.features[key]
        assert (feature.tier_rank, feature.tier, feature.category) == (3, "flag", "flag")
        for country in members:
            if is_country_eligible(country):
                assert index.resolve_country_id(country) in feature.member_ids

    for key, included, excluded in (
        ("geo:borders_one_country", ("Portugal", "Lesotho"), ("Lebanon",)),
        ("sport:no_olympic_medal", ("Bangladesh", "Bolivia", "Tuvalu"),
         ("Albania", "Dominica", "Saint Lucia", "Cape Verde", "Cameroon", "Burkina Faso")),
        ("flag_symbol:weapon", ("Mozambique", "Saudi Arabia"), ()),
        ("flag_symbol:animal", ("Bhutan", "Mexico"), ()),
        ("nature:tigers", ("India", "Thailand"), ("Cambodia", "Laos", "Vietnam")),
    ):
        for country in (*included, *excluded):
            country_id = index.resolve_country_id(country)
            assert country_id is not None
            assert (country_id in index.features[key].member_ids) == (country in included)

    customary = index.features["geo:imperial_system"]
    assert customary.label == "Uses customary units alongside or instead of metric"
    assert customary.short_label == "Customary units"

    for key in (
        "geo:prime_meridian",
        "geo:borders_one_country",
        "geo:imperial_system",
        "geo:capital_not_largest",
        "geo:multi_timezone",
        "geo:peak_4000m",
        "power:citizen_in_space",
        "sport:no_olympic_medal",
        "sport:f1_gp",
        "nature:penguins",
        "nature:tigers",
        "nature:elephants",
        "flag_symbol:weapon",
        "flag_symbol:animal",
        "hist:ww2_allies",
        "hist:ww2_axis",
        "mtn:himalayas",
        "geo:equator",
        "geo:microstate",
        "geo:pop_100m",
        "power:nuclear",
        "script:cyrillic",
        "sport:world_cup_winner",
        "flag_color:orange",
        "hist:silk_road",
        "hist:persian_empire",
        "hist:maya_civilization",
        "geo:tropic_of_cancer",
        "geo:tropic_of_capricorn",
    ):
        assert key in index.features, f"Expected feature {key} in index"

    arctic_names = {
        index.countries[cid].name for cid in index.features["water:Arctic Ocean"].member_ids
    }
    assert arctic_names == {"Canada", "Denmark", "Iceland", "Norway", "Russia", "United States"}

    assert "religion:Christian" in index.features
    assert "religion:Christianity" not in index.features
    christian_names = {
        index.countries[cid].name for cid in index.features["religion:Christian"].member_ids
    }
    assert len(christian_names) >= 95
    assert {"Poland", "Greece", "Denmark", "Canada", "Brazil"}.issubset(christian_names)
    assert "religion:Catholic" in index.features
    assert "religion:Protestant" in index.features
    assert "religion:Orthodox" in index.features

    # Sparse countries gain meaningful non-filler clues
    for cname, min_feats in (
        ("Mongolia", 6),
        ("Nepal", 7),
        ("North Korea", 8),
        ("San Marino", 7),
    ):
        cid = index.resolve_country_id(cname)
        assert cid is not None
        non_filler = [
            fk
            for fk in index.country_features[cid]
            if index.features[fk].tier_rank in (1, 2)
            and fk not in PROGRESSIVE_EXCLUDED_FEATURES
        ]
        assert len(non_filler) >= min_feats, (
            f"{cname} only has {len(non_filler)} non-filler features: {non_filler}"
        )

    # Known noisy facts are excluded
    for cname, fkey in EXCLUDED_COUNTRY_FEATURES:
        cid = index.resolve_country_id(cname)
        if cid is not None and fkey in index.features:
            assert cid not in index.features[fkey].member_ids, (
                f"{cname} should not have {fkey}"
            )


def test_curated_rivers_clean_and_homonyms_excluded():
    index = _idx()
    for river_name, members in CURATED_MAJOR_RIVERS.items():
        fkey = f"river:{river_name}"
        assert fkey in index.features, f"Curated river {fkey} missing from index"
        actual_names = {index.countries[cid].name for cid in index.features[fkey].member_ids}
        for name in members:
            cid = index.resolve_country_id(name)
            assert cid is not None and cid in index.countries, (
                f"Curated river {river_name} has unresolved country {name!r}"
            )
            assert index.countries[cid].name in actual_names, (
                f"Expected {name!r} in {fkey}"
            )
        assert actual_names == set(members), (
            f"{fkey} mismatch: got {sorted(actual_names)}, expected {sorted(members)}"
        )

    danube_names = {index.countries[cid].name for cid in index.features["river:Danube"].member_ids}
    assert len(danube_names) == 10
    assert "Moldova" in danube_names
    assert "Montenegro" not in danube_names

    rhine_names = {index.countries[cid].name for cid in index.features["river:Rhine"].member_ids}
    assert "Netherlands" in rhine_names and "Austria" in rhine_names

    nile_names = {index.countries[cid].name for cid in index.features["river:Nile"].member_ids}
    assert {"Uganda", "South Sudan", "Ethiopia"}.issubset(nile_names)
    assert "Central African Republic" not in nile_names

    amazon_names = {index.countries[cid].name for cid in index.features["river:Amazon"].member_ids}
    assert "Colombia" in amazon_names and "Venezuela" not in amazon_names

    for excluded in EXCLUDED_RIVERS:
        assert f"river:{excluded}" not in index.features, (
            f"Excluded river {excluded!r} should not be indexed"
        )


def test_true_tier_ladder_progresses_cleanly_and_avoids_click1_op_or_rw_flag():
    index = _idx()
    assert "subregion:South America" not in index.features
    assert "continent:South America" in index.features

    assert _true_power_tier("flag_color:red", index.features["flag_color:red"]) == 0
    assert _true_power_tier("flag_color:white", index.features["flag_color:white"]) == 0
    assert _true_power_tier("continent:Europe", index.features["continent:Europe"]) == 1
    assert _true_power_tier("org:EU", index.features["org:EU"]) == 2
    assert _true_power_tier("river:Danube", index.features["river:Danube"]) == 3
    assert _true_power_tier("mtn:carpathians", index.features["mtn:carpathians"]) == 4

    poland = index.resolve_country_id("Poland")
    assert poland is not None

    # Poland click-1 against countries sharing only red/white flags never emits red/white on Normal
    for other_name in ("China", "Japan"):
        other = index.resolve_country_id(other_name)
        assert other is not None
        clue, *_ = _pick_clue_for_click(
            index,
            guess_id=poland,
            target_id=other,
            clue_pool=set(index.eligible_ids),
            rem_unguessed=set(index.eligible_ids) - {poland},
            used_feats=set(),
            flag_used=False,
            click_number=1,
            seed=f"rw-check-{other_name}",
            difficulty="normal",
        )
        assert clue.label not in ("Flag contains red", "Flag contains white")

    # Poland click-1 across European targets returns diverse categories & never OP (<=7) when broader clues exist
    eu_targets = [
        cid for cid in index.features["continent:Europe"].member_ids if cid != poland
    ]
    seen_labels: set[str] = set()
    for tid in eu_targets:
        clue, *_ = _pick_clue_for_click(
            index,
            guess_id=poland,
            target_id=tid,
            clue_pool=set(index.eligible_ids),
            rem_unguessed=set(index.eligible_ids) - {poland},
            used_feats=set(),
            flag_used=False,
            click_number=1,
            seed=f"eu-var-{tid}",
            difficulty="normal",
        )
        seen_labels.add(clue.label)
        assert clue.tier != "border"
        if clue.shared_count is not None:
            assert clue.shared_count >= 10, f"Unexpected OP click-1 clue: {clue.label} ({clue.shared_count})"
    assert len(seen_labels) >= 4, f"Expected diverse Poland click-1 clues in [40%, 75%], got {seen_labels}"
    assert "Religion: Christian" in seen_labels

    # Once 1 structural opener has been used, Click 2 must never emit another structural opener
    italy = index.resolve_country_id("Italy")
    assert italy is not None
    clue_c2, _h2, _s2, _cp2, _rem2, fk_c2, _uf2 = _pick_clue_for_click(
        index,
        guess_id=poland,
        target_id=italy,
        clue_pool=set(index.features["drive:right"].member_ids),
        rem_unguessed=set(index.features["drive:right"].member_ids) - {poland},
        used_feats={"drive:right"},
        flag_used=False,
        click_number=2,
        seed="struct-cap-check",
        difficulty="normal",
    )
    assert fk_c2 not in PROGRESSIVE_EXCLUDED_FEATURES, (
        f"Expected at most 1 structural opener per game, got {fk_c2} ({clue_c2.label})"
    )


def test_geojson_country_names_resolve():
    if not GEOJSON_PATH.exists():
        pytest.skip("countries_50m.geojson missing")
    index = _idx()
    data = json.loads(GEOJSON_PATH.read_text(encoding="utf-8"))
    missing = []
    for feat in data["features"]:
        props = feat.get("properties") or {}
        sov = props.get("SOVEREIGNT") or props.get("NAME") or ""
        if not sov:
            continue
        if index.resolve_country_id(sov) is None:
            # Ignore territories/micro-dependencies that are intentionally ineligible
            from country_eligibility import is_country_eligible

            if is_country_eligible(sov):
                missing.append(sov)
    # Allow tiny territories not in country_facts.sqlite (e.g. Hong Kong, Macao, dependencies)
    assert len(missing) <= 5, f"Unresolved eligible GeoJSON countries: {missing}"


def test_border_clue_wins_even_when_only_two_unguessed_candidates_remain():
    index = _idx()
    kz = index.resolve_country_id("Kazakhstan")
    uz = index.resolve_country_id("Uzbekistan")
    assert kz is not None and uz is not None
    assert uz in index.borders[kz]

    # Simulate clue_pool containing {Kazakhstan, Uzbekistan} (prior clues already narrowed to 2)
    # Wrong guess Kazakhstan is removed from rem_unguessed (leaving only Uzbekistan),
    # BUT clue_pool still contains both -> non-redundant check must still emit Borders Kazakhstan!
    clue, heat, _short, _cp, _rem, fk, used_flag = _pick_clue_for_click(
        index,
        guess_id=kz,
        target_id=uz,
        clue_pool={kz, uz},
        rem_unguessed={uz},
        used_feats=set(),
        flag_used=False,
        difficulty="easy",
    )
    assert clue.tier == "border"
    assert clue.tier_rank == 1
    assert heat == "border"
    assert fk == f"__border__{kz}"
    assert used_flag is False


def test_flag_clue_strictly_capped_at_one_per_game():
    index = _idx()
    # Pick Palau vs Ecuador: after exhausting higher tiers, a flag clue is permitted once
    palau = index.resolve_country_id("Palau")
    ecuador = index.resolve_country_id("Ecuador")
    assert palau is not None and ecuador is not None

    # Force only flag features to remain unused by adding all tier 1 & 2 features to used_feats
    used_non_flag = {
        k for k, feat in index.features.items() if feat.tier_rank in (1, 2)
    }
    used_non_flag.add(f"__border__{ecuador}")

    clue1, _h1, _s1, _cp1, _r1, _fk1, used_flag1 = _pick_clue_for_click(
        index,
        guess_id=ecuador,
        target_id=palau,
        clue_pool=set(index.eligible_ids),
        rem_unguessed=set(index.eligible_ids) - {ecuador},
        used_feats=used_non_flag,
        flag_used=False,
    )
    assert clue1.tier == "flag"
    assert clue1.tier_rank == 3
    assert used_flag1 is True

    # On subsequent click with flag_used=True, must NOT return another flag clue — must fall back to dry/none
    clue2, heat2, short2, _cp2, _r2, _fk2, used_flag2 = _pick_clue_for_click(
        index,
        guess_id=ecuador,
        target_id=palau,
        clue_pool=set(index.eligible_ids),
        rem_unguessed=set(index.eligible_ids) - {ecuador},
        used_feats=used_non_flag,
        flag_used=True,
    )
    assert clue2.tier == "none"
    assert clue2.tier_rank == 4
    assert clue2.is_dry_fallback is True
    assert heat2 == "dry"
    assert short2 == ""
    assert clue2.label in (
        "Nothing in common (except obvious ones like the UN)",
        "No new link found",
    )
    assert used_flag2 is False


def test_dry_click_nothing_in_common_and_no_slot_pollution():
    index = _idx()
    pair = None
    for cid in index.eligible_ids:
        t12_a = {fk for fk in index.country_features[cid] if index.features[fk].tier_rank in (1, 2)}
        for other in index.eligible_ids:
            if other <= cid or other in index.borders[cid]:
                continue
            t12_b = {
                fk for fk in index.country_features[other] if index.features[fk].tier_rank in (1, 2)
            }
            if not (t12_a & t12_b):
                pair = (cid, other)
                break
        if pair is not None:
            break

    assert pair is not None, "Expected at least one disjoint country pair without Tier 1/2 overlap"
    guess_id, target_id = pair

    clue, heat, short_label, _cp, _rem, fk, used_flag = _pick_clue_for_click(
        index,
        guess_id=guess_id,
        target_id=target_id,
        clue_pool=set(index.eligible_ids),
        rem_unguessed=set(index.eligible_ids) - {guess_id},
        used_feats=set(),
        flag_used=True,
    )
    assert clue.tier == "none"
    assert clue.tier_rank == 4
    assert clue.is_dry_fallback is True
    assert clue.label == "Nothing in common (except obvious ones like the UN)"
    assert heat == "dry"
    assert short_label == ""
    assert fk is None
    assert used_flag is False

    # Verify via replay_state + evaluate_turn that dry clicks do NOT pollute discovered category slots
    guess_name = index.countries[guess_id].name
    # Check with a direct disjoint pair where no flag clue exists either
    disjoint_no_flag = None
    for cid in index.eligible_ids:
        feats_a = index.country_features[cid]
        for other in index.eligible_ids:
            if other <= cid or other in index.borders[cid]:
                continue
            if not (feats_a & index.country_features[other]):
                disjoint_no_flag = (cid, other)
                break
        if disjoint_no_flag is not None:
            break

    if disjoint_no_flag is not None:
        g2, t2 = disjoint_no_flag
        g2_name = index.countries[g2].name
        rec, board = evaluate_turn(index, t2, [], g2_name, max_clicks=MAX_CLICKS)
        cats, cand = board.ordered_slots(), board.candidate_names()
        assert rec.clue is not None
        assert rec.clue.is_dry_fallback is True
        assert rec.clue.label == "Nothing in common (except obvious ones like the UN)"
        assert rec.clue.matching_countries == []
        assert cand == []
        assert all(len(slot.clues) == 0 for slot in cats)

        # Replay of that dry turn also leaves all slots empty
        replayed = replay_state(index, t2, [g2_name], max_clicks=MAX_CLICKS)
        assert all(len(slot.clues) == 0 for slot in replayed.slots.values())
    else:
        # Exhaust Tier 3 with a single click and verify the second disjoint click does not add a geo pill
        assert guess_name
        # At least confirm evaluate_turn returns empty slots when flag_used is already set in _pick_clue_for_click
        rec, board = evaluate_turn(
            index, target_id, [], guess_name, max_clicks=MAX_CLICKS
        )
        cats, cand = board.ordered_slots(), board.candidate_names()
        assert rec.clue is not None
        if rec.clue.is_dry_fallback:
            assert rec.clue.matching_countries == []
            assert cand == []
            assert all(len(slot.clues) == 0 for slot in cats)
        else:
            assert board.flag_used is True
            assert rec.clue.tier == "flag"
            assert all(len(slot.clues) == 0 for k, slot in enumerate(cats) if slot.id == "geo")


def test_tier_hierarchy_prefers_tier1_over_tier2_and_flag():
    index = _idx()
    france = index.resolve_country_id("France")
    spain = index.resolve_country_id("Spain")
    assert france is not None and spain is not None

    # Direct neighbors -> Tier 1 border beats everything on Easy
    clue, _heat, _short, _cp, _rem, _fk, _uf = _pick_clue_for_click(
        index,
        guess_id=france,
        target_id=spain,
        clue_pool=set(index.eligible_ids),
        rem_unguessed=set(index.eligible_ids) - {france},
        used_feats=set(),
        flag_used=False,
        difficulty="easy",
    )
    assert clue.tier == "border"
    assert clue.tier_rank == 1

    # Non-neighbors sharing Tier 1 core facts -> must pick Tier 1 core, not Tier 2/3
    brazil = index.resolve_country_id("Brazil")
    portugal = index.resolve_country_id("Portugal")
    assert brazil is not None and portugal is not None
    clue_np, *_ = _pick_clue_for_click(
        index,
        guess_id=brazil,
        target_id=portugal,
        clue_pool=set(index.eligible_ids),
        rem_unguessed=set(index.eligible_ids) - {brazil},
        used_feats=set(),
        flag_used=False,
        difficulty="easy",
    )
    assert clue_np.tier == "core"
    assert clue_np.tier_rank == 1


def test_progressive_difficulty_holds_back_border_on_click_1_and_hard_disables_highlights():
    index = _idx()
    france = index.resolve_country_id("France")
    spain = index.resolve_country_id("Spain")
    assert france is not None and spain is not None

    # Click 1 on Normal holds back direct land border and never returns red/white flag filler
    clue_norm_1, *_ = _pick_clue_for_click(
        index,
        guess_id=france,
        target_id=spain,
        clue_pool=set(index.eligible_ids),
        rem_unguessed=set(index.eligible_ids) - {france},
        used_feats=set(),
        flag_used=False,
        click_number=1,
        seed="det-seed-1",
        difficulty="normal",
    )
    assert clue_norm_1.tier != "border"
    assert clue_norm_1.tier_rank in (1, 2)
    assert clue_norm_1.label not in ("Flag contains red", "Flag contains white")

    # Deterministic replay: same seed + click_number yields identical clue
    clue_norm_1_repeat, *_ = _pick_clue_for_click(
        index,
        guess_id=france,
        target_id=spain,
        clue_pool=set(index.eligible_ids),
        rem_unguessed=set(index.eligible_ids) - {france},
        used_feats=set(),
        flag_used=False,
        click_number=1,
        seed="det-seed-1",
        difficulty="normal",
    )
    assert clue_norm_1_repeat == clue_norm_1

    # Easy and Normal both return combined candidate_countries; Hard omits both.
    _rec_easy, easy = evaluate_turn(
        index, spain, [], "France", max_clicks=MAX_CLICKS, seed="det-seed-1", difficulty="easy"
    )
    rec_norm, norm = evaluate_turn(
        index, spain, [], "France", max_clicks=MAX_CLICKS, seed="det-seed-1", difficulty="normal"
    )
    rec_hard, _hard = evaluate_turn(
        index, spain, [], "France", max_clicks=MAX_CLICKS, seed="det-seed-1", difficulty="hard"
    )
    assert easy.candidate_names()
    assert rec_norm.clue is not None and rec_hard.clue is not None
    assert rec_norm.clue.matching_countries
    assert norm.candidate_names()
    assert rec_norm.candidates_before == len(index.eligible_ids)
    assert rec_norm.candidates_after == len(norm.candidate_names())
    assert rec_hard.clue.matching_countries == []
    assert rec_hard.candidates_before is None
    assert rec_hard.candidates_after is None


@pytest.mark.parametrize(
    ("difficulty", "click", "size", "wide_size", "want_wide"),
    [
        ("normal", 5, 20, 9, True),   # 45% lower bound
        ("normal", 5, 20, 14, True),  # 70% upper bound
        ("normal", 8, 20, 14, True),
        ("normal", 4, 20, 14, False),
        ("normal", 5, 21, 14, False),
        ("hard", 5, 20, 14, False),
    ],
)
def test_wider_late_retention_only_for_small_normal_pools(difficulty, click, size, wide_size, want_wide):
    index = _idx()
    guess = index.resolve_country_id("Japan")
    target = index.resolve_country_id("Morocco")
    fillers = sorted(set(index.eligible_ids) - {guess, target})[:size - 2]
    pool = {guess, target, *fillers}
    unguessed = pool - {guess}
    narrow = "nature:tropical_forest"
    wide = "geo:volcano_since_1800"
    members = {
        narrow: frozenset({guess, target, *fillers[:6]}),
        wide: frozenset({guess, target, *fillers[:wide_size - 2]}),
    }
    index = replace(
        index,
        features={key: replace(index.features[key], member_ids=ids) for key, ids in members.items()},
        country_features={guess: frozenset(members), target: frozenset(members)},
    )

    _, _, _, _, remaining, chosen, _ = _pick_clue_for_click(
        index, guess, target, pool, unguessed, set(), False,
        click_number=click, seed="wider-late", difficulty=difficulty,
    )
    expected = wide if want_wide else narrow
    assert chosen == expected
    assert remaining == members[expected] - {guess}


def test_trivia_only_link_is_playable_in_easy_and_normal_but_dry_in_hard():
    index = _idx()
    eligible = set(index.eligible_ids)
    for guess in sorted(eligible):
        for target in sorted(eligible - {guess} - index.borders[guess]):
            shared = index.country_features[guess] & index.country_features[target]
            core = {
                key for key in shared - PROGRESSIVE_EXCLUDED_FEATURES
                if index.features[key].tier_rank in (1, 2)
            }
            if core and core <= HARD_MODE_EXCLUDED_FEATURES:
                break
        else:
            continue
        break
    else:
        pytest.fail("No non-neighbor pair sharing only trivia clues")

    def pick(difficulty):
        return _pick_clue_for_click(
            index, guess, target, eligible, eligible - {guess},
            used_feats=shared - core, flag_used=True, difficulty=difficulty,
        )

    for difficulty in ("easy", "normal"):
        assert pick(difficulty)[5] in core
    clue, heat, _, _, _, key, _ = pick("hard")
    assert key is None
    assert heat == "dry"
    assert clue.label.startswith("Nothing in common")


def test_hard_mode_never_emits_filtered_clues_across_country_pairs():
    index = _idx()
    eligible = sorted(index.eligible_ids)
    pool = set(eligible)
    pairs = [
        ("Bangladesh", "Bolivia"), ("Argentina", "Brazil"), ("Poland", "Hungary"),
        ("Ecuador", "Namibia"), ("Mozambique", "Saudi Arabia"),
    ]
    matchups = [(index.resolve_country_id(a), index.resolve_country_id(b)) for a, b in pairs]
    matchups += [(eligible[i], eligible[-1 - i]) for i in range(50)]
    for seed, (guess, target) in enumerate(matchups):
        assert guess is not None and target is not None
        for click in (1, 4, 8):
            result = _pick_clue_for_click(
                index, guess, target, pool, pool - {guess}, set(), False,
                click_number=click, seed=str(seed), difficulty="hard",
            )
            assert result[5] not in HARD_MODE_EXCLUDED_FEATURES


def test_target_selection_depends_on_secret(monkeypatch, minimal_atlas_index):
    index = minimal_atlas_index
    seeds = [f"daily-2026-12-{day}" for day in range(10, 31)] + ["endless-public-seed"]
    monkeypatch.setenv("SECRET_KEY", "atlas-link-test-secret")
    targets = [select_target_country_id(index, seed, mode="daily") for seed in seeds]
    assert all(target in index.eligible_ids for target in targets)
    assert [select_target_country_id(index, seed, mode="daily") for seed in seeds] == targets
    assert [select_target_country_id(index, seed, mode="endless") for seed in seeds] != targets

    monkeypatch.setenv("SECRET_KEY", "another-atlas-link-test-secret")
    assert [select_target_country_id(index, seed, mode="daily") for seed in seeds] != targets


def test_token_is_confidential_and_authenticated(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "atlas-link-test-secret")
    payload = dict(
        seed="endless-public-seed",
        mode="endless",
        target_id=123,
        max_clicks=8,
        difficulty="hard",
    )
    token = generate_atlas_link_token(**payload)
    assert generate_atlas_link_token(**payload) != token
    version, ciphertext = token.split(".")
    assert version == "v2"
    encoded = base64.urlsafe_b64decode(ciphertext)
    assert payload["seed"].encode() not in encoded
    assert b'"t":123' not in encoded

    parsed = verify_atlas_link_token(token)
    assert parsed is not None
    assert vars(parsed) == payload

    modified = bytearray(encoded)
    modified[-1] ^= 1
    tampered = "v2." + base64.urlsafe_b64encode(modified).decode()
    assert verify_atlas_link_token(tampered) is None

    monkeypatch.setenv("SECRET_KEY", "another-atlas-link-test-secret")
    assert verify_atlas_link_token(token) is None


def test_evaluate_turn_win_duplicate_and_loss_reveal():
    index = _idx()
    target = index.resolve_country_id("Japan")
    wrong1 = index.resolve_country_id("Brazil")
    assert target is not None and wrong1 is not None

    rec1, board1 = evaluate_turn(
        index, target, [], "Brazil", max_clicks=MAX_CLICKS, difficulty="easy"
    )
    cand1 = board1.candidate_names()
    assert rec1.click_number == 1
    assert rec1.correct is False
    assert rec1.clue is not None
    assert rec1.clue.short_label
    assert "Brazil" in rec1.clue.matching_countries
    assert "Japan" in rec1.clue.matching_countries
    assert "Japan" in cand1
    assert "Brazil" not in cand1
    assert rec1.candidates_before == len(index.eligible_ids)
    assert rec1.candidates_after == len(cand1)
    assert board1.is_over is False
    assert board1.won is False
    assert board1.points == 0
    assert len(board1.ordered_slots()) == len(CATEGORY_SLOTS)

    # Duplicate guess raises ValueError
    with pytest.raises(ValueError, match="already checked"):
        evaluate_turn(index, target, ["Brazil"], "Brazil", max_clicks=MAX_CLICKS)

    # Correct guess on click 2 awards 1100 - 2*100 = 900 pts
    rec2, board2 = evaluate_turn(
        index, target, ["Brazil"], "Japan", max_clicks=MAX_CLICKS, difficulty="easy"
    )
    assert rec2.click_number == 2
    assert rec2.correct is True
    assert rec2.heat == "win"
    assert rec2.candidates_before == len(cand1)
    assert rec2.candidates_after == 1
    assert board2.is_over is True
    assert board2.won is True
    assert board2.points == 900

    # Already-won game rejects further guesses
    with pytest.raises(ValueError, match="already won"):
        evaluate_turn(index, target, ["Brazil", "Japan"], "France", max_clicks=MAX_CLICKS)

    # Loss on final click (8)
    wrong_names = [
        index.countries[cid].name
        for cid in index.eligible_ids
        if cid != target
    ][:8]
    rec8, board8 = evaluate_turn(
        index, target, wrong_names[:7], wrong_names[7], max_clicks=MAX_CLICKS
    )
    assert rec8.click_number == 8
    assert board8.is_over is True
    assert board8.won is False
    assert board8.points == 0

    dossier = build_target_dossier(index, target)
    assert dossier.name == "Japan"
    assert dossier.summary_facts


@pytest.fixture
def record_atlas_completion(monkeypatch):
    import atlas_link.routes as routes

    recorder = AsyncMock()
    monkeypatch.setattr(routes, "_record_daily_completion", recorder)
    return recorder


@pytest.fixture
def atlas_route_client(monkeypatch, record_atlas_completion):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    import atlas_link.routes as routes

    monkeypatch.setenv("SECRET_KEY", "atlas-link-test-secret")

    async def dummy_db():
        yield None

    test_app = FastAPI()
    test_app.include_router(routes.router)
    test_app.dependency_overrides[routes.get_db] = dummy_db

    with TestClient(test_app) as client:
        yield client


@pytest.fixture
def atlas_client(atlas_route_client, monkeypatch):
    import atlas_link.routes as routes

    index = _idx()
    monkeypatch.setattr(routes, "get_atlas_link_index", lambda: index)
    return atlas_route_client


def test_atlas_link_api_routes(atlas_client):
    from stats.registry import MODE_STATS_REGISTRY

    assert MODE_STATS_REGISTRY["atlas_link"].max_guesses == 8

    res = atlas_client.get("/atlas-link/session?mode=daily&difficulty=hard")
    assert res.status_code == 200
    sess = res.json()
    assert sess["mode"] == "daily"
    assert sess["difficulty"] == "normal"
    assert sess["seed"] == f"daily-{sess['date']}"
    assert sess["max_clicks"] == 8
    assert len(sess["categories"]) == 8
    assert len(sess["countries"]) >= 180
    assert not {"target_country", "target_id", "pick"} & sess.keys()

    # Endless mode respects requested difficulty
    endless_res = atlas_client.get("/atlas-link/session?mode=endless&difficulty=hard")
    assert endless_res.status_code == 200
    endless_sess = endless_res.json()
    assert endless_sess["mode"] == "endless"
    assert endless_sess["difficulty"] == "hard"

    # Give up returns full dossier
    gu = atlas_client.post("/atlas-link/give-up", json={"token": sess["token"]})
    assert gu.status_code == 200
    data = gu.json()
    assert data["is_game_over"] is True
    assert data["won"] is False
    assert data["target_country"]["name"]
    assert data["target_country"]["summary_facts"]

    # Bad token rejected with 403
    bad = atlas_client.post(
        "/atlas-link/guess",
        json={"token": "invalid.token", "guess": "France", "previous_guesses": []},
    )
    assert bad.status_code == 403


@pytest.fixture
def minimal_atlas_client(atlas_route_client, monkeypatch, minimal_atlas_index):
    import atlas_link.routes as routes

    monkeypatch.setattr(routes, "get_atlas_link_index", lambda: minimal_atlas_index)
    return atlas_route_client


def test_atlas_link_fails_closed_without_secret(minimal_atlas_client, monkeypatch):
    client = minimal_atlas_client
    session = client.get("/atlas-link/session")
    assert session.status_code == 200
    token = session.json()["token"]

    monkeypatch.delenv("SECRET_KEY")
    assert client.get("/atlas-link/session").status_code == 503
    assert client.post("/atlas-link/give-up", json={"token": token}).status_code == 403
    guess = client.post(
        "/atlas-link/guess", json={"token": token, "guess": "France"}
    )
    assert guess.status_code == 403


def test_give_up_after_win_does_not_record_loss(
    minimal_atlas_client, minimal_atlas_index, record_atlas_completion
):
    client = minimal_atlas_client
    response = client.get("/atlas-link/session")
    assert response.status_code == 200
    token = response.json()["token"]
    payload = verify_atlas_link_token(token)
    assert payload is not None
    target = minimal_atlas_index.countries[payload.target_id].name

    win = client.post("/atlas-link/guess", json={"token": token, "guess": target})
    assert win.status_code == 200
    assert win.json()["won"] is True
    assert win.json()["points"] == 1000

    give_up = client.post(
        "/atlas-link/give-up", json={"token": token, "previous_guesses": [target]}
    )
    assert give_up.status_code == 400
    assert give_up.json()["detail"] == "Game is already won."
    record_atlas_completion.assert_awaited_once()
    assert record_atlas_completion.await_args.kwargs["won"] is True
    assert record_atlas_completion.await_args.kwargs["points"] == 1000


def test_postgame_reveal_exposes_under_the_hood_pool_on_hard_mode_only_at_game_over(atlas_client):
    index = _idx()
    sess_res = atlas_client.get(
        "/atlas-link/session?mode=endless&difficulty=hard&seed=reveal-test-hard"
    )
    assert sess_res.status_code == 200
    sess = sess_res.json()
    assert sess["difficulty"] == "hard"

    # Active Hard-mode guess must NOT leak the target, candidate pool or reveal steps.
    payload = verify_atlas_link_token(sess["token"])
    assert payload is not None
    wrong_guess = "Japan" if index.countries[payload.target_id].name == "France" else "France"
    guess_res = atlas_client.post(
        "/atlas-link/guess",
        json={"token": sess["token"], "guess": wrong_guess},
    )
    assert guess_res.status_code == 200
    guess_data = guess_res.json()
    assert guess_data["is_game_over"] is False
    assert guess_data["target_country"] is None
    assert guess_data["candidate_countries"] == []
    assert guess_data["final_candidates"] == []
    assert guess_data["reveal_steps"] == []

    # Giving up reveals the exact under-the-hood pool and narrowing counts.
    gu_res = atlas_client.post(
        "/atlas-link/give-up",
        json={"token": sess["token"], "previous_guesses": [wrong_guess]},
    )
    assert gu_res.status_code == 200
    gu_data = gu_res.json()
    assert gu_data["is_game_over"] is True
    target_name = gu_data["target_country"]["name"]
    assert target_name in gu_data["final_candidates"]
    assert wrong_guess not in gu_data["final_candidates"]
    assert len(gu_data["reveal_steps"]) == 1
    step = gu_data["reveal_steps"][0]
    assert step["click_number"] == 1
    assert step["candidates_before"] == len(index.eligible_ids)
    assert step["candidates_after"] == len(gu_data["final_candidates"])
