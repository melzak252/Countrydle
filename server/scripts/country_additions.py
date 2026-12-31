"""Provision versioned country additions into persisted datasets and RAG storage.

The source bundle is tracked outside the ignored/mounted data directory. Existing
country facts and articles are never overwritten, so admin edits survive startup.
"""
from __future__ import annotations

import asyncio
import csv
import json
import os
import sqlite3
import sys
from pathlib import Path

SOURCE_DIR = Path(__file__).with_name("country_sources")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


COUNTRY_ADDITION_SEEDS = (
    ("Kosovo", "kosovo.json", "Kosovo.md"),
    ("Taiwan", "taiwan.json", "Taiwan.md"),
)

CULTURAL_GROUP_MEMBERS: dict[str, tuple[str, ...]] = {
    "Slavic": (
        "Belarus",
        "Bosnia and Herzegovina",
        "Bulgaria",
        "Croatia",
        "Czech Republic",
        "Montenegro",
        "North Macedonia",
        "Poland",
        "Russia",
        "Serbia",
        "Slovakia",
        "Slovenia",
        "Ukraine",
    ),
    "Arab": (
        "Algeria",
        "Bahrain",
        "Comoros",
        "Djibouti",
        "Egypt",
        "Iraq",
        "Jordan",
        "Kuwait",
        "Lebanon",
        "Libya",
        "Mauritania",
        "Morocco",
        "Oman",
        "Palestine",
        "Qatar",
        "Saudi Arabia",
        "Somalia",
        "Sudan",
        "Syria",
        "Tunisia",
        "United Arab Emirates",
        "Yemen",
    ),
    "Turkic": (
        "Azerbaijan",
        "Kazakhstan",
        "Kyrgyzstan",
        "Turkey",
        "Turkmenistan",
        "Uzbekistan",
    ),
}

ADDITIONAL_SUBREGION_GROUPS: dict[str, tuple[str, ...]] = {
    "Latin America": (
        "Argentina",
        "Bolivia",
        "Brazil",
        "Chile",
        "Colombia",
        "Costa Rica",
        "Cuba",
        "Dominican Republic",
        "Ecuador",
        "El Salvador",
        "Guatemala",
        "Haiti",
        "Honduras",
        "Mexico",
        "Nicaragua",
        "Panama",
        "Paraguay",
        "Peru",
        "Uruguay",
        "Venezuela",
    ),
    "Sub-Saharan Africa": (
        "Angola",
        "Benin",
        "Botswana",
        "Burkina Faso",
        "Burundi",
        "Cameroon",
        "Cape Verde",
        "Central African Republic",
        "Chad",
        "Comoros",
        "Democratic Republic of the Congo",
        "Djibouti",
        "Equatorial Guinea",
        "Eritrea",
        "Eswatini",
        "Ethiopia",
        "Gabon",
        "Gambia",
        "Ghana",
        "Guinea",
        "Guinea-Bissau",
        "Ivory Coast",
        "Kenya",
        "Lesotho",
        "Liberia",
        "Madagascar",
        "Malawi",
        "Mali",
        "Mauritania",
        "Mauritius",
        "Mozambique",
        "Namibia",
        "Niger",
        "Nigeria",
        "Republic of the Congo",
        "Rwanda",
        "Senegal",
        "Seychelles",
        "Sierra Leone",
        "Somalia",
        "South Africa",
        "South Sudan",
        "São Tomé and Príncipe",
        "Tanzania",
        "Togo",
        "Uganda",
        "Zambia",
        "Zimbabwe",
    ),
    "Visegrad Group": (
        "Czech Republic",
        "Hungary",
        "Poland",
        "Slovakia",
    ),
    "GCC": (
        "Bahrain",
        "Kuwait",
        "Oman",
        "Qatar",
        "Saudi Arabia",
        "United Arab Emirates",
    ),
    "DACH": (
        "Austria",
        "Germany",
        "Switzerland",
    ),
}


def provision_country_sources(data_dir: Path) -> None:
    """Add the CSV entries and source articles without replacing the existing corpus."""
    data_dir = Path(data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)
    csv_path = data_dir / "countries.csv"
    existing_names: set[str] | None = None
    if csv_path.exists():
        with csv_path.open(encoding="utf-8", newline="") as file:
            existing_names = {row["name"].strip() for row in csv.DictReader(file)}
    for country_name, _json_name, md_name in COUNTRY_ADDITION_SEEDS:
        article = data_dir / "countries" / md_name
        article.parent.mkdir(parents=True, exist_ok=True)
        if not article.exists():
            article.write_text((SOURCE_DIR / md_name).read_text(encoding="utf-8"), encoding="utf-8")
        if existing_names is None or country_name in existing_names:
            continue
        with csv_path.open("a", encoding="utf-8", newline="") as file:
            # Existing distributed CSVs do not necessarily have a terminal newline.
            if csv_path.stat().st_size and not csv_path.read_bytes().endswith((b"\n", b"\r")):
                file.write("\n")
            csv.writer(file).writerow([country_name, f"data/countries/{md_name}"])
        existing_names.add(country_name)


def _add_seeded_country_facts(connection: sqlite3.Connection, country_name: str, json_filename: str) -> bool:
    """Insert a complete sourced country record once, in the caller's transaction."""
    if connection.execute(
        "SELECT 1 FROM countries WHERE app_country_name = ?",
        (country_name,),
    ).fetchone():
        return False
    seed = json.loads((SOURCE_DIR / json_filename).read_text(encoding="utf-8"))
    country = seed["country"]
    existing_cols = {row[1] for row in connection.execute("PRAGMA table_info(countries)").fetchall()}
    has_bbox = {"min_latitude", "max_latitude", "min_longitude", "max_longitude"}.issubset(existing_cols)
    if has_bbox and "min_latitude" in country:
        country_id = connection.execute(
            "INSERT INTO countries ("
            "app_country_name, official_name, cca2, cca3, region, subregion, capital, "
            "population, area_km2, latitude, longitude, min_latitude, max_latitude, "
            "min_longitude, max_longitude, is_island, driving_side, "
            "government_type, dominant_religion, source"
            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                country["app_country_name"],
                country["official_name"],
                country["cca2"],
                country["cca3"],
                country["region"],
                country["subregion"],
                country["capital"],
                country["population"],
                country["area_km2"],
                country["latitude"],
                country["longitude"],
                country["min_latitude"],
                country["max_latitude"],
                country["min_longitude"],
                country["max_longitude"],
                country["is_island"],
                country["driving_side"],
                country["government_type"],
                country["dominant_religion"],
                country["source"],
            ),
        ).lastrowid
    else:
        country_id = connection.execute(
            "INSERT INTO countries ("
            "app_country_name, official_name, cca2, cca3, region, subregion, capital, "
            "population, area_km2, latitude, longitude, is_island, driving_side, "
            "government_type, dominant_religion, source"
            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                country["app_country_name"],
                country["official_name"],
                country["cca2"],
                country["cca3"],
                country["region"],
                country["subregion"],
                country["capital"],
                country["population"],
                country["area_km2"],
                country["latitude"],
                country["longitude"],
                country["is_island"],
                country["driving_side"],
                country["government_type"],
                country["dominant_religion"],
                country["source"],
            ),
        ).lastrowid
    # The base schema predates these enrichment tables.
    for ddl in (
        "CREATE TABLE IF NOT EXISTS country_flag_colors ("
        "country_id INTEGER NOT NULL REFERENCES countries(id), color TEXT NOT NULL, "
        "PRIMARY KEY (country_id, color))",
        "CREATE TABLE IF NOT EXISTS country_flag_symbols ("
        "country_id INTEGER NOT NULL REFERENCES countries(id), symbol TEXT NOT NULL, "
        "PRIMARY KEY (country_id, symbol))",
        "CREATE TABLE IF NOT EXISTS country_historical_unions ("
        "country_id INTEGER NOT NULL REFERENCES countries(id), union_name TEXT NOT NULL, "
        "PRIMARY KEY (country_id, union_name))",
        "CREATE TABLE IF NOT EXISTS country_hemispheres ("
        "country_id INTEGER NOT NULL REFERENCES countries(id), hemisphere TEXT NOT NULL, "
        "PRIMARY KEY (country_id, hemisphere))",
    ):
        connection.execute(ddl)
    for key, sql in (
        ("continents", "INSERT OR IGNORE INTO country_continents (country_id, continent) VALUES (?, ?)"),
        ("regions", "INSERT OR IGNORE INTO country_regions (country_id, region_name) VALUES (?, ?)"),
        ("subregions", "INSERT OR IGNORE INTO country_subregions (country_id, subregion_name) VALUES (?, ?)"),
        ("hemispheres", "INSERT OR IGNORE INTO country_hemispheres (country_id, hemisphere) VALUES (?, ?)"),
        ("borders", "INSERT OR IGNORE INTO country_borders (country_id, border_country_name, border_cca3) VALUES (?, ?, ?)"),
        ("currencies", "INSERT OR IGNORE INTO country_currencies (country_id, currency_code, currency_name, currency_symbol) VALUES (?, ?, ?, ?)"),
        ("languages", "INSERT OR IGNORE INTO country_languages (country_id, language_code, language_name) VALUES (?, ?, ?)"),
        ("memberships", "INSERT OR IGNORE INTO country_memberships (country_id, organization) VALUES (?, ?)"),
        ("water_access", "INSERT OR IGNORE INTO country_water_access (country_id, water_body) VALUES (?, ?)"),
        ("major_rivers", "INSERT OR IGNORE INTO country_major_rivers (country_id, river_name) VALUES (?, ?)"),
        ("flag_colors", "INSERT OR IGNORE INTO country_flag_colors (country_id, color) VALUES (?, ?)"),
        ("flag_symbols", "INSERT OR IGNORE INTO country_flag_symbols (country_id, symbol) VALUES (?, ?)"),
        ("historical_unions", "INSERT OR IGNORE INTO country_historical_unions (country_id, union_name) VALUES (?, ?)"),
    ):
        for value in seed.get(key, []):
            values = value if isinstance(value, list) else [value]
            connection.execute(sql, (country_id, *values))
    cca3 = country["cca3"]
    for border_name, _ in seed.get("borders", []):
        connection.execute(
            "INSERT INTO country_borders (country_id, border_country_name, border_cca3) "
            "SELECT id, ?, ? FROM countries WHERE app_country_name = ? "
            "ON CONFLICT (country_id, border_country_name) DO UPDATE SET border_cca3 = excluded.border_cca3",
            (country_name, cca3, border_name),
        )
    from country_fact_provenance import ensure_schema
    ensure_schema(connection)
    return True


def add_kosovo_facts(connection: sqlite3.Connection) -> bool:
    """Insert the complete sourced Kosovo record once, in the caller's transaction."""
    return _add_seeded_country_facts(connection, "Kosovo", "kosovo.json")


def add_taiwan_facts(connection: sqlite3.Connection) -> bool:
    """Insert the complete sourced Taiwan record once, in the caller's transaction."""
    return _add_seeded_country_facts(connection, "Taiwan", "taiwan.json")

def add_turkey_sea_of_marmara(connection: sqlite3.Connection) -> bool:
    """Ensure Turkey includes Sea of Marmara in country_water_access."""
    row = connection.execute(
        "SELECT id FROM countries WHERE app_country_name = 'Turkey'"
    ).fetchone()
    if not row:
        return False
    connection.execute(
        "INSERT OR IGNORE INTO country_water_access (country_id, water_body) VALUES (?, 'Sea of Marmara')",
        (row[0],),
    )
    return True


CURATED_OFFICIAL_LANGUAGE_REMOVALS: dict[str, tuple[str, ...]] = {
    # Constitution of Belize / Ministry of Foreign Affairs of Belize:
    # English is the sole official language; Spanish and Belizean Creole are
    # widely spoken/vernacular languages, not legally official.
    "BLZ": ("Spanish", "Belizean Creole"),
}


def fix_curated_official_languages(connection: sqlite3.Connection) -> int:
    """Idempotently remove non-official languages imported into country_languages."""
    before = connection.total_changes
    for cca3, languages in CURATED_OFFICIAL_LANGUAGE_REMOVALS.items():
        row = connection.execute(
            "SELECT id FROM countries WHERE cca3 = ?",
            (cca3,),
        ).fetchone()
        if not row:
            continue
        country_id = row[0]
        for language_name in languages:
            connection.execute(
                "DELETE FROM country_languages WHERE country_id = ? AND language_name = ?",
                (country_id, language_name),
            )
    return connection.total_changes - before


CURATED_DOMINANT_RELIGION_CORRECTIONS: dict[str, str] = {
    "UKR": "Orthodox",       # Ukraine: Factbook lacked %, parser matched trailing "Muslim"
    "PRK": "No religion",    # North Korea: Factbook lacked %, parser matched "Christian" before "Buddhist"
    "ERI": "Mixed",          # Eritrea: ~50/50 Christian/Muslim, parser matched trailing "Muslim"
    "AND": "Catholic",       # Andorra: Factbook omitted % after 89.5 Roman Catholic
    "DMA": "Catholic",       # Dominica: 52.7% Roman Catholic (Protestant sub-breakdown double-counted)
    "VEN": "Catholic",       # Venezuela: 48.1% Roman Catholic vs 31.6% Protestant (double-counted)
    "PLW": "Catholic",       # Palau: 46.9% Roman Catholic vs 30.9% Protestant (double-counted)
    "BLZ": "Catholic",       # Belize: 40.1% Roman Catholic plurality vs 31.5% Protestant (double-counted)
    "SLV": "Catholic",       # El Salvador: 43.9% Roman Catholic plurality vs 39.6% Protestant (double-counted)
    "PAN": "Catholic",       # Panama: upstream Factbook copied Honduras text
    "DOM": "Catholic",       # Dominican Republic: majority/plurality Roman Catholic
    "RUS": "Orthodox",       # Russia: Factbook only counted 15-20% practicing worshipers
    "ITA": "Catholic",       # Italy: 80.8% Christian, overwhelmingly Roman Catholic
    "BGR": "Orthodox",       # Bulgaria: predominantly Eastern Orthodox
    # Europe: split-denomination Christian countries misclassified as Mixed / No religion
    "DEU": "Christianity",   # Germany: ~46-48% combined Christian (Catholic ~24%, Protestant ~22%, Orthodox ~2%)
    "FRA": "Christianity",   # France: ~47-51% Christian plurality (mostly Catholic) vs ~33% unaffiliated
    "BLR": "Orthodox",       # Belarus: Eastern Orthodox dominant (~48-80%) + Catholic (~7%)
    "LVA": "Christianity",   # Latvia: ~75% combined Christian (Lutheran ~36%, Catholic ~20%, Orthodox ~19%)
    "CHE": "Christianity",   # Switzerland: ~53% combined Christian (Catholic ~32%, Protestant ~21%)
    "MKD": "Orthodox",       # North Macedonia: ~60% Orthodox Christian vs ~32% Islam
    # Africa: split-denomination Christian countries misclassified as Mixed
    "AGO": "Christianity",   # Angola: ~93% Christian (Catholic + Protestant)
    "COD": "Christianity",   # DR Congo: ~95% Christian (Protestant + Catholic)
    "COG": "Christianity",   # Republic of the Congo: ~86% Christian (Protestant + Catholic)
    "RWA": "Christianity",   # Rwanda: ~93% Christian (Protestant + Catholic)
    "CAF": "Christianity",   # Central African Republic: ~89% Christian (Protestant + Catholic)
    "MDG": "Christianity",   # Madagascar: ~85% Christian (Catholic + Protestant)
    "CMR": "Christianity",   # Cameroon: ~70% Christian (Catholic + Protestant) vs ~24% Islam
    "ETH": "Christianity",   # Ethiopia: ~67% Christian (Ethiopian Orthodox ~44%, Protestant ~23%) vs ~31% Islam
    "MOZ": "Christianity",   # Mozambique: ~60% Christian (Catholic + Protestant/Zionist) vs ~19% Islam
    "BEN": "Christianity",   # Benin: ~52% Christian (Catholic + Protestant/Celestial) vs ~28% Islam
    "TGO": "Christianity",   # Togo: ~48% Christian plurality vs ~33% Traditional, ~18% Islam
    # Americas: split-denomination Christian countries misclassified as Mixed
    "GTM": "Christianity",   # Guatemala: ~88% Christian (Catholic ~45%, Protestant ~42%)
    "NIC": "Christianity",   # Nicaragua: ~84% Christian (Catholic ~43%, Protestant ~41%)
    # Oceania
    "AUS": "Christianity",   # Australia: ~44% Christian plurality vs ~39% No religion (2021 census)
    "NZL": "No religion",    # New Zealand: ~52% No religion vs ~32% Christian (2023 census)
}


def fix_curated_dominant_religions(connection: sqlite3.Connection) -> int:
    """Idempotently repair dominant_religion values affected by Factbook parser bugs."""
    before = connection.total_changes
    for cca3, religion in CURATED_DOMINANT_RELIGION_CORRECTIONS.items():
        connection.execute(
            "UPDATE countries SET dominant_religion = ? "
            "WHERE cca3 = ? AND COALESCE(dominant_religion, '') != ?",
            (religion, cca3, religion),
        )
    return connection.total_changes - before


CURATED_HISTORICAL_UNION_ADDITIONS: dict[str, tuple[str, ...]] = {
    "British Empire": (
        "SDN",  # Sudan (Anglo-Egyptian Sudan, 1899-1956)
        "SSD",  # South Sudan (Anglo-Egyptian Sudan, 1899-1956)
        "USA",  # United States (Thirteen Colonies, 1607-1783)
        "SLE",  # Sierra Leone (British Colony & Protectorate, 1808-1961)
        "GMB",  # Gambia (British Colony & Protectorate, 1816-1965)
        "LSO",  # Lesotho (Basutoland, 1868-1966)
        "SWZ",  # Eswatini (Swaziland Protectorate, 1903-1968)
        "BRN",  # Brunei (British Protectorate, 1888-1984)
        "BHR",  # Bahrain (British Protectorate, 1861-1971)
        "QAT",  # Qatar (British Protectorate, 1916-1971)
        "ARE",  # United Arab Emirates (Trucial States, 1820-1971)
        "IRQ",  # Iraq (British League of Nations Mandate, 1920-1932)
        "JOR",  # Jordan (Emirate of Transjordan Mandate, 1921-1946)
        "ISR",  # Israel (Mandatory Palestine, 1920-1948)
        "PSE",  # Palestine (Mandatory Palestine, 1920-1948)
        "YEM",  # Yemen (Colony & Protectorate of Aden, 1839-1967)
        "SOM",  # Somalia (British Somaliland, 1884-1960)
        "CMR",  # Cameroon (British Cameroons Mandate, 1922-1961)
        "OMN",  # Oman (Muscat and Oman informal protectorate, 1891-1971)
    ),
}


def fix_curated_historical_unions(connection: sqlite3.Connection) -> int:
    """Idempotently ensure curated historical union memberships exist."""
    connection.execute(
        "CREATE TABLE IF NOT EXISTS country_historical_unions ("
        "country_id INTEGER NOT NULL, "
        "union_name TEXT NOT NULL, "
        "PRIMARY KEY (country_id, union_name), "
        "FOREIGN KEY (country_id) REFERENCES countries(id))"
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_historical_unions "
        "ON country_historical_unions(union_name)"
    )
    before = connection.total_changes
    for union_name, cca3_codes in CURATED_HISTORICAL_UNION_ADDITIONS.items():
        for cca3 in cca3_codes:
            row = connection.execute(
                "SELECT id FROM countries WHERE cca3 = ?",
                (cca3,),
            ).fetchone()
            if row is not None:
                connection.execute(
                    "INSERT OR IGNORE INTO country_historical_unions (country_id, union_name) "
                    "VALUES (?, ?)",
                    (row[0], union_name),
                )
    return connection.total_changes - before


def provision_country_groups(connection: sqlite3.Connection) -> int:
    """Idempotently ensure cultural_group and additional subregion group memberships exist."""
    before = connection.total_changes
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS country_cultural_groups (
            country_id INTEGER NOT NULL,
            group_name TEXT NOT NULL,
            PRIMARY KEY (country_id, group_name),
            FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE CASCADE
        )
        """
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_country_cultural_groups ON country_cultural_groups(group_name)"
    )
    country_ids = {
        row[0]: row[1]
        for row in connection.execute("SELECT app_country_name, id FROM countries")
    }
    for group_name, members in CULTURAL_GROUP_MEMBERS.items():
        for member in members:
            country_id = country_ids.get(member)
            if country_id is not None:
                connection.execute(
                    "INSERT OR IGNORE INTO country_cultural_groups (country_id, group_name) VALUES (?, ?)",
                    (country_id, group_name),
                )
    for subregion_name, members in ADDITIONAL_SUBREGION_GROUPS.items():
        for member in members:
            country_id = country_ids.get(member)
            if country_id is not None:
                connection.execute(
                    "INSERT OR IGNORE INTO country_subregions (country_id, subregion_name) VALUES (?, ?)",
                    (country_id, subregion_name),
                )
    return connection.total_changes - before


def provision_country_additions(data_dir: Path) -> None:
    """Apply additions to an existing mounted corpus without rebuilding other facts."""
    data_dir = Path(data_dir)
    provision_country_sources(data_dir)
    db_path = data_dir / "country_facts.sqlite"
    if not db_path.exists():
        return
    with sqlite3.connect(db_path) as connection:
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("BEGIN IMMEDIATE")
        add_kosovo_facts(connection)
        add_taiwan_facts(connection)
        add_turkey_sea_of_marmara(connection)
        fix_curated_official_languages(connection)
        fix_curated_dominant_religions(connection)
        fix_curated_historical_unions(connection)
        provision_country_groups(connection)


async def provision_country_addition_fragments(session) -> None:
    """Embed seeded country additions once and upsert their real fragments using existing Qdrant IDs.

    Run separately after migrations and Qdrant collection initialization so an
    external embedding quota cannot prevent the game server from starting.
    Committed embeddings are reused when retrying a failed Qdrant upload.
    """
    from sqlalchemy import select, text
    from db.models import Country, CountryFragment
    import qdrant
    from qdrant_client.models import PointStruct
    from qdrant.utils import get_bulk_embedding, split_document

    await session.execute(text("SELECT pg_advisory_xact_lock(20260923, 1)"))
    all_points: list[PointStruct] = []
    for country_name, _json_name, md_name in COUNTRY_ADDITION_SEEDS:
        country = (await session.execute(select(Country).where(Country.name == country_name))).scalar_one_or_none()
        if country is None:
            continue
        fragments = list((await session.execute(
            select(CountryFragment).where(CountryFragment.country_id == country.id).order_by(CountryFragment.id)
        )).scalars())
        if not fragments:
            article = (SOURCE_DIR / md_name).read_text(encoding="utf-8")
            texts = [fragment.page_content for fragment in split_document(article)]
            embeddings = await asyncio.to_thread(
                get_bulk_embedding, texts, os.getenv("EMBEDDING_MODEL", "text-embedding-3-small")
            )
            if len(embeddings) != len(texts):
                raise ValueError(f"{country_name} embedding count does not match source fragments")
            fragments = [
                CountryFragment(country_id=country.id, text=content, embedding=embedding)
                for content, embedding in zip(texts, embeddings)
            ]
            session.add_all(fragments)
            await session.flush()
        all_points.extend(
            PointStruct(id=int(fragment.id), vector=list(fragment.embedding), payload={
                "country_id": country.id, "fragment_text": fragment.text,
            })
            for fragment in fragments
        )
    await session.commit()
    if all_points:
        await asyncio.to_thread(qdrant.client.upsert, collection_name="countries", points=all_points, wait=True)


async def main() -> None:
    """Run with `python -m scripts.country_additions` from the server directory."""
    from db import AsyncSessionLocal, get_engine
    from qdrant import close_qdrant_client

    try:
        async with AsyncSessionLocal() as session:
            await provision_country_addition_fragments(session)
    finally:
        close_qdrant_client()
        await get_engine().dispose()


if __name__ == "__main__":
    asyncio.run(main())
