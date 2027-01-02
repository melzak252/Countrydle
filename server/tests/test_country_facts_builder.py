from contextlib import closing
import sqlite3
import sys

import pytest

from scripts import build_country_facts_sqlite as builder
from scripts.build_country_facts_sqlite import init_db, insert_country
from scripts import populate_country_flags_and_history


@pytest.fixture
def country_facts_db(tmp_path):
    with closing(init_db(tmp_path / "country_facts.sqlite")) as connection:
        yield connection


def rest_country(cca3, borders=(), *, landlocked=False):
    return {
        "name": {"common": cca3, "official": cca3},
        "cca2": cca3[:2],
        "cca3": cca3,
        "region": "Test region",
        "subregion": "Test subregion",
        "capital": ["Capital"],
        "population": 1,
        "area": 1,
        "latlng": [0, 0],
        "landlocked": landlocked,
        "borders": list(borders),
        "car": {"side": "right"},
    }


@pytest.fixture
def build_snapshot(monkeypatch):
    def build(path, source, *extra_args):
        monkeypatch.setattr(sys, "argv", ["build_country_facts_sqlite", "--output", str(path), *extra_args])
        monkeypatch.setattr(builder, "read_app_countries", lambda *_: ["Testland"])
        monkeypatch.setattr(builder, "fetch_rest_countries", lambda: [source])
        monkeypatch.setattr(builder, "fetch_factbook_profiles", lambda: {})
        return builder.main()

    return build


def test_rebuild_stages_fresh_lists_without_overwriting_curated_database(tmp_path, build_snapshot, capsys):
    live = tmp_path / "live.sqlite"
    staged = tmp_path / "candidate.sqlite"
    first = rest_country("ZZZ", ["OLD"])
    second = rest_country("ZZZ", ["NEW"])
    first.update(name={"common": "Testland"}, continents=["Old continent"], unMember=True,
                 currencies={"ZZD": {"name": "Old dollar"}}, languages={"old": "Old language"})
    second.update(name={"common": "Testland"}, continents=["New continent"], unMember=False,
                  region="New region", subregion="New subregion",
                  currencies={"ZZD": {"name": "New dollar", "symbol": "$"}}, languages={"new": "New language"})

    assert build_snapshot(live, first) == 0
    with closing(sqlite3.connect(live)) as conn, conn:
        conn.execute("INSERT INTO country_memberships VALUES (1, 'Curated organization')")
        conn.execute("UPDATE countries SET capital='Curated capital' WHERE id=1")
    original = live.read_bytes()

    with pytest.raises(SystemExit) as exc:
        build_snapshot(live, second)
    assert exc.value.code == 2
    assert "choose a fresh --output path" in capsys.readouterr().err
    assert live.read_bytes() == original

    assert build_snapshot(staged, second) == 0
    assert live.read_bytes() == original
    with closing(sqlite3.connect(staged)) as conn:
        for query, expected in {
            "SELECT region_name FROM country_regions": [("New region",)],
            "SELECT subregion_name FROM country_subregions": [("New subregion",)],
            "SELECT continent FROM country_continents": [("New continent",)],
            "SELECT border_country_name, border_cca3 FROM country_borders": [("NEW", "NEW")],
            "SELECT currency_code, currency_name, currency_symbol FROM country_currencies": [("ZZD", "New dollar", "$")],
            "SELECT language_code, language_name FROM country_languages": [("new", "New language")],
            "SELECT organization FROM country_memberships": [],
        }.items():
            assert conn.execute(query).fetchall() == expected


def test_failed_staged_build_does_not_publish_partial_database(tmp_path, build_snapshot):
    output = tmp_path / "candidate.sqlite"
    source = rest_country("ZZZ")
    source["name"] = {"common": "Testland"}
    provenance = tmp_path / "malformed.json"
    provenance.write_text("[", encoding="utf-8")

    with pytest.raises(ValueError):
        build_snapshot(output, source, "--provenance-source", str(provenance))

    assert not output.exists()


@pytest.mark.parametrize(
    ("name", "cca3", "borders"),
    [
        ("Brunei", "BRN", ("MYS",)),
        ("Dominican Republic", "DOM", ("HTI",)),
        ("Haiti", "HTI", ("DOM",)),
        ("Indonesia", "IDN", ("MYS", "PNG", "TLS")),
        ("Ireland", "IRL", ("GBR",)),
        ("Papua New Guinea", "PNG", ("IDN",)),
        ("East Timor", "TLS", ("IDN",)),
        ("United Kingdom", "GBR", ("IRL",)),
    ],
)
def test_builder_keeps_shared_island_border_countries_island_countries(
    country_facts_db, name, cca3, borders
):
    country = rest_country(cca3, borders)
    country["name"]["common"] = name
    country["name"]["official"] = name
    insert_country(country_facts_db, name, country, {}, None)

    row = country_facts_db.execute(
        "SELECT is_island FROM countries WHERE app_country_name = ?", (name,)
    ).fetchone()
    assert row == (1,)


@pytest.mark.parametrize(
    ("name", "cca3", "borders", "landlocked"),
    [
        ("Austria", "AUT", ("CZE", "DEU"), True),
        ("Portugal", "PRT", ("ESP",), False),
        ("Australia", "AUS", (), False),
    ],
)
def test_builder_does_not_classify_landlocked_or_continental_countries_as_islands(
    country_facts_db, name, cca3, borders, landlocked
):
    country = rest_country(cca3, borders, landlocked=landlocked)
    country["name"]["common"] = name
    country["name"]["official"] = name
    insert_country(country_facts_db, name, country, {}, None)

    row = country_facts_db.execute(
        "SELECT is_island FROM countries WHERE app_country_name = ?", (name,)
    ).fetchone()
    assert row == (0,)


@pytest.mark.parametrize(
    ("name", "cca3"),
    [("Belgium", "BEL"), ("Luxembourg", "LUX"), ("Netherlands", "NLD")],
)
def test_builder_persists_active_benelux_membership(country_facts_db, name, cca3):
    country = rest_country(cca3)
    country["name"]["common"] = name
    country["name"]["official"] = name
    insert_country(country_facts_db, name, country, {}, None)

    memberships = country_facts_db.execute(
        "SELECT organization FROM country_memberships WHERE country_id = "
        "(SELECT id FROM countries WHERE app_country_name = ?)",
        (name,),
    ).fetchall()
    assert ("Benelux",) in memberships


def test_active_benelux_membership_is_not_written_as_a_historical_union(tmp_path, monkeypatch):
    db_path = tmp_path / "country_facts.sqlite"
    with closing(init_db(db_path)) as connection:
        for name, cca3 in (("Belgium", "BEL"), ("Luxembourg", "LUX"), ("Netherlands", "NLD")):
            country = rest_country(cca3)
            country["name"]["common"] = name
            country["name"]["official"] = name
            insert_country(connection, name, country, {}, None)
        connection.commit()

    monkeypatch.setattr(populate_country_flags_and_history, "DB_PATH", db_path)
    populate_country_flags_and_history.main()

    with sqlite3.connect(db_path) as connection:
        membership = {
            row[0]
            for row in connection.execute(
                "SELECT c.app_country_name FROM country_memberships m "
                "JOIN countries c ON c.id = m.country_id WHERE m.organization = 'Benelux'"
            )
        }
        historical_union = {
            row[0]
            for row in connection.execute(
                "SELECT c.app_country_name FROM country_historical_unions h "
                "JOIN countries c ON c.id = h.country_id WHERE h.union_name = 'Benelux'"
            )
        }

    assert membership == {"Belgium", "Luxembourg", "Netherlands"}
    assert historical_union == set()
