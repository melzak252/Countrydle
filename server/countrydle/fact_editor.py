"""Read and edit the Countrydle local SQLite knowledge base.

This module intentionally keeps the editor deterministic and small: it exposes
only the relations used by the local Countrydle answerer and writes directly to
the local knowledge bases. Admin edits and their audit records share a SQLite
transaction.
"""

from __future__ import annotations

from contextlib import closing, contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
import json
from pathlib import Path
import re
import sqlite3
from typing import Any

from countrydle.local_answering import DEFAULT_DB_PATH
import country_fact_provenance as fact_provenance
from version import SERVER_VERSION


@dataclass(frozen=True)
class FactAudit:
    user_id: int
    note: str | None = None


@dataclass(frozen=True)
class ScalarRelation:
    relation: str
    column: str
    value_type: str = "text"


@dataclass(frozen=True)
class ListRelation:
    relation: str
    table: str
    value_column: str
    metadata_columns: tuple[str, ...] = ()


@dataclass(frozen=True)
class FactModeConfig:
    game_type: str
    db_path: Path
    entity_table: str
    name_column: str
    fk_column: str
    scalar_relations: dict[str, ScalarRelation]
    list_relations: dict[str, ListRelation]


SCALAR_RELATIONS: dict[str, ScalarRelation] = {
    "official_name": ScalarRelation("official_name", "official_name"),
    "cca2": ScalarRelation("cca2", "cca2"),
    "cca3": ScalarRelation("cca3", "cca3"),
    "region": ScalarRelation("region", "region"),
    "subregion": ScalarRelation("subregion", "subregion"),
    "capital": ScalarRelation("capital", "capital"),
    "population": ScalarRelation("population", "population", "integer"),
    "area_km2": ScalarRelation("area_km2", "area_km2", "float"),
    "latitude": ScalarRelation("latitude", "latitude", "float"),
    "longitude": ScalarRelation("longitude", "longitude", "float"),
    "is_island": ScalarRelation("is_island", "is_island", "boolean"),
    "driving_side": ScalarRelation("driving_side", "driving_side"),
    "government_type": ScalarRelation("government_type", "government_type"),
    "dominant_religion": ScalarRelation("dominant_religion", "dominant_religion"),
}


LIST_RELATIONS: dict[str, ListRelation] = {
    "continent": ListRelation("continent", "country_continents", "continent"),
    "region": ListRelation("region", "country_regions", "region_name"),
    "subregion": ListRelation("subregion", "country_subregions", "subregion_name"),
    "borders_country": ListRelation("borders_country", "country_borders", "border_country_name", ("border_cca3",)),
    "water_access": ListRelation("water_access", "country_water_access", "water_body"),
    "currency": ListRelation("currency", "country_currencies", "currency_name", ("currency_code", "currency_symbol")),
    "official_language": ListRelation("official_language", "country_languages", "language_name", ("language_code",)),
    "membership": ListRelation("membership", "country_memberships", "organization"),
    "hemisphere": ListRelation("hemisphere", "country_hemispheres", "hemisphere"),
    "major_rivers": ListRelation("major_rivers", "country_major_rivers", "river_name"),
    "cultural_group": ListRelation("cultural_group", "country_cultural_groups", "group_name"),
}


def _typed_scalar_relations(mapping: dict[str, str]) -> dict[str, ScalarRelation]:
    typed: dict[str, ScalarRelation] = {}
    for relation, column in mapping.items():
        if relation == "name":
            continue
        value_type = "text"
        if relation in {
            "population",
            "admission_year",
            "admission_order",
            "gmina_count",
            "urban_gmina_count",
            "rural_gmina_count",
            "urban_rural_gmina_count",
            "powiat_count",
            "city_count",
            "city_count_with_powiat_rights",
        }:
            value_type = "integer"
        elif relation in {"area", "latitude", "longitude", "population_density", "urbanization"}:
            value_type = "float"
        elif relation.startswith("is_"):
            value_type = "boolean"
        typed[relation] = ScalarRelation(relation, column, value_type)
    return typed


ROOT_DIR = DEFAULT_DB_PATH.parents[1] if DEFAULT_DB_PATH.parent.name == "data" else DEFAULT_DB_PATH.parent


FACT_MODE_CONFIGS: dict[str, FactModeConfig] = {
    "countrydle": FactModeConfig(
        game_type="countrydle",
        db_path=DEFAULT_DB_PATH,
        entity_table="countries",
        name_column="app_country_name",
        fk_column="country_id",
        scalar_relations=SCALAR_RELATIONS,
        list_relations=LIST_RELATIONS,
    ),
    "powiatdle": FactModeConfig(
        game_type="powiatdle",
        db_path=ROOT_DIR / "data" / "powiat_facts.sqlite",
        entity_table="powiats",
        name_column="name",
        fk_column="powiat_id",
        scalar_relations=_typed_scalar_relations(
            {
                "voivodeship": "voivodeship",
                "is_city_county": "is_city_county",
                "seat": "seat",
                "population": "population",
                "area": "area_km2",
                "population_density": "population_density",
                "urbanization": "urbanization_percent",
                "gmina_count": "gmina_count",
                "urban_gmina_count": "urban_gmina_count",
                "rural_gmina_count": "rural_gmina_count",
                "urban_rural_gmina_count": "urban_rural_gmina_count",
            }
        ),
        list_relations={
            "borders_powiat": ListRelation("borders_powiat", "powiat_borders_powiats", "border_powiat_name"),
            "borders_voivodeship": ListRelation("borders_voivodeship", "powiat_borders_voivodeships", "voivodeship"),
            "borders_country": ListRelation("borders_country", "powiat_borders_countries", "country_name"),
            "registration_plates": ListRelation("registration_plates", "powiat_registration_plates", "plate_code"),
            "major_rivers": ListRelation("major_rivers", "powiat_major_rivers", "river_name"),
            "major_roads": ListRelation("major_roads", "powiat_major_roads", "road_name"),
            "landform_regions": ListRelation("landform_regions", "powiat_landform_regions", "region_name"),
            "regional_labels": ListRelation("regional_labels", "powiat_landform_regions", "region_name"),
        },
    ),
    "us_statedle": FactModeConfig(
        game_type="us_statedle",
        db_path=ROOT_DIR / "data" / "us_state_facts.sqlite",
        entity_table="us_states",
        name_column="name",
        fk_column="state_id",
        scalar_relations=_typed_scalar_relations(
            {
                "region": "region",
                "division": "division",
                "is_coastal": "is_coastal",
                "population": "population",
                "area": "area_sq_mi",
                "latitude": "latitude",
                "longitude": "longitude",
                "admission_year": "admission_year",
                "admission_order": "admission_order",
                "nickname": "nickname",
                "civil_war_side": "civil_war_side",
            }
        ),
        list_relations={
            "borders_state": ListRelation("borders_state", "us_state_borders_states", "border_state_name", ("border_state_code",)),
            "borders_country": ListRelation("borders_country", "us_state_borders_countries", "country_name"),
            "water_access": ListRelation("water_access", "us_state_water_access", "water_body"),
            "major_rivers": ListRelation("major_rivers", "us_state_major_rivers", "river_name"),
            "mountain_ranges": ListRelation("mountain_ranges", "us_state_mountain_ranges", "range_name"),
            "major_highways": ListRelation("major_highways", "us_state_major_highways", "highway_name"),
            "regional_labels": ListRelation("regional_labels", "us_state_regional_labels", "label"),
        },
    ),
    "wojewodztwodle": FactModeConfig(
        game_type="wojewodztwodle",
        db_path=ROOT_DIR / "data" / "voivodeship_facts.sqlite",
        entity_table="voivodeships",
        name_column="name",
        fk_column="voivodeship_id",
        scalar_relations=_typed_scalar_relations(
            {
                "seat": "seat",
                "macroregion": "macroregion",
                "is_coastal": "is_coastal",
                "population": "population",
                "area": "area_km2",
                "latitude": "latitude",
                "longitude": "longitude",
                "urbanization": "urbanization_percent",
                "powiat_count": "powiat_count",
                "city_count": "city_count",
                "city_count_with_powiat_rights": "city_count_with_powiat_rights",
            }
        ),
        list_relations={
            "borders_voivodeship": ListRelation("borders_voivodeship", "voivodeship_borders_voivodeships", "border_voivodeship_name"),
            "borders_country": ListRelation("borders_country", "voivodeship_borders_countries", "country_name"),
            "water_access": ListRelation("water_access", "voivodeship_water_access", "water_body"),
            "major_rivers": ListRelation("major_rivers", "voivodeship_major_rivers", "river_name"),
            "mountain_ranges": ListRelation("mountain_ranges", "voivodeship_mountain_ranges", "range_name"),
            "historical_region": ListRelation("historical_region", "voivodeship_historical_regions", "region_name"),
            "landform_regions": ListRelation("landform_regions", "voivodeship_landform_regions", "region_name"),
            "regional_labels": ListRelation("regional_labels", "voivodeship_regional_labels", "label"),
        },
    ),
}


_SQL_IDENTIFIER_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
ALLOWED_ENTITY_TABLES: frozenset[str] = frozenset(cfg.entity_table for cfg in FACT_MODE_CONFIGS.values())
ALLOWED_LIST_TABLES: frozenset[str] = frozenset(
    rel.table for cfg in FACT_MODE_CONFIGS.values() for rel in cfg.list_relations.values()
)
ALLOWED_COLUMNS: frozenset[str] = frozenset(
    {
        *(cfg.name_column for cfg in FACT_MODE_CONFIGS.values()),
        *(cfg.fk_column for cfg in FACT_MODE_CONFIGS.values()),
        *(rel.column for cfg in FACT_MODE_CONFIGS.values() for rel in cfg.scalar_relations.values()),
        *(rel.value_column for cfg in FACT_MODE_CONFIGS.values() for rel in cfg.list_relations.values()),
        *(col for cfg in FACT_MODE_CONFIGS.values() for rel in cfg.list_relations.values() for col in rel.metadata_columns),
    }
)


def _safe_identifier(name: str, allowed: frozenset[str]) -> str:
    if name not in allowed or not _SQL_IDENTIFIER_RE.fullmatch(name):
        raise ValueError(f"Disallowed SQL identifier: {name}")
    return name


def _connect(db_path: Path | str | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path or DEFAULT_DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


@contextmanager
def _edit(db_path: Path | str | None = None):
    with closing(_connect(db_path)) as conn, conn:
        # Reserve the write transaction before reading the previous fact value.
        conn.execute("BEGIN IMMEDIATE")
        yield conn


def _record_change(
    conn: sqlite3.Connection,
    audit: FactAudit | None,
    config: FactModeConfig,
    entity_id: int,
    relation: str,
    storage: tuple[str, str],
    change: tuple[Any, Any, str],
) -> None:
    if audit is None:
        return
    table = _safe_identifier(config.entity_table, ALLOWED_ENTITY_TABLES)
    name = _safe_identifier(config.name_column, ALLOWED_COLUMNS)
    entity_name = conn.execute(f"SELECT {name} FROM {table} WHERE id=?", (entity_id,)).fetchone()[0]
    conn.execute("""
        CREATE TABLE IF NOT EXISTS admin_fact_audit (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL,
            entity_id INTEGER NOT NULL,
            entity_name TEXT NOT NULL,
            relation TEXT NOT NULL,
            operation TEXT NOT NULL,
            old_value TEXT,
            new_value TEXT,
            sqlite_table TEXT NOT NULL,
            sqlite_column TEXT NOT NULL,
            note TEXT,
            server_version TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
    """)
    old, new, operation = change
    conn.execute("""
        INSERT INTO admin_fact_audit (
            user_id, entity_id, entity_name, relation, operation, old_value,
            new_value, sqlite_table, sqlite_column, note, server_version, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        audit.user_id, entity_id, entity_name, relation, operation,
        json.dumps(old, ensure_ascii=False) if old is not None else None,
        json.dumps(new, ensure_ascii=False) if new is not None else None,
        *storage, audit.note, SERVER_VERSION, datetime.now(UTC).isoformat(),
    ))


# Keep IDs unique across local files and distinct from historic Postgres IDs.
_AUDIT_MODE_SLOTS = {"countrydle": 1, "powiatdle": 2, "us_statedle": 3, "wojewodztwodle": 4}


def get_recent_local_fact_changes(limit: int) -> list[dict[str, Any]]:
    changes = []
    for mode, slot in _AUDIT_MODE_SLOTS.items():
        path = DEFAULT_DB_PATH if mode == "countrydle" else FACT_MODE_CONFIGS[mode].db_path
        if not path.exists():
            continue
        with closing(sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)) as conn:
            conn.row_factory = sqlite3.Row
            if conn.execute(
                "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='admin_fact_audit'"
            ).fetchone() is None:
                continue
            for row in conn.execute(
                "SELECT * FROM admin_fact_audit ORDER BY created_at DESC, id DESC LIMIT ?", (limit,)
            ):
                change = dict(row)
                change.update(
                    id=-(row["id"] * 100 + slot),
                    game_type=mode,
                    country_id=row["entity_id"],
                    country_name=row["entity_name"],
                    created_at=datetime.fromisoformat(row["created_at"]),
                )
                changes.append(change)
    return changes


def get_fact_mode_config(game_type: str) -> FactModeConfig:
    config = FACT_MODE_CONFIGS.get(game_type)
    if config is None:
        raise KeyError(f"Unsupported local facts game type: {game_type}")
    return config


def _normalize_text(value: str) -> str:
    return " ".join(value.strip().split())


def _convert_scalar_value(value: Any, value_type: str):
    if value is None or value == "":
        return None
    if value_type == "integer":
        return int(value)
    if value_type == "float":
        return float(value)
    if value_type == "boolean":
        if isinstance(value, bool):
            return 1 if value else 0
        if isinstance(value, int):
            return 1 if value else 0
        lowered = str(value).strip().lower()
        if lowered in {"1", "true", "yes", "y", "tak"}:
            return 1
        if lowered in {"0", "false", "no", "n", "nie"}:
            return 0
        raise ValueError("Boolean value must be true/false")
    return _normalize_text(str(value))


def find_country_fact_id(country_name: str, db_path: Path | str | None = None) -> int:
    wanted = _normalize_text(country_name).lower()
    with _connect(db_path) as conn:
        direct = conn.execute(
            "SELECT id FROM countries WHERE lower(app_country_name)=lower(?)",
            (country_name,),
        ).fetchone()
        if direct is not None:
            return direct["id"]
        for row in conn.execute("SELECT id, app_country_name FROM countries"):
            if _normalize_text(row["app_country_name"]).lower() == wanted:
                return row["id"]
    raise KeyError(f"Country facts not found for name={country_name}")


def find_entity_fact_id(config: FactModeConfig, entity_name: str) -> int:
    wanted = _normalize_text(entity_name).lower()
    table = _safe_identifier(config.entity_table, ALLOWED_ENTITY_TABLES)
    name_col = _safe_identifier(config.name_column, ALLOWED_COLUMNS)
    with _connect(config.db_path) as conn:
        direct = conn.execute(
            " ".join(["SELECT id FROM", table, "WHERE", "".join(["lower(", name_col, ")=lower(?)"])]),
            (entity_name,),
        ).fetchone()
        if direct is not None:
            return direct["id"]
        for row in conn.execute(" ".join(["SELECT id,", name_col, "FROM", table])):
            if _normalize_text(row[config.name_column]).lower() == wanted:
                return row["id"]
    raise KeyError(f"Facts not found for name={entity_name}")


def get_local_facts(game_type: str, entity_id: int | None = None, entity_name: str | None = None) -> dict[str, Any]:
    config = get_fact_mode_config(game_type)
    if entity_name:
        entity_id = find_entity_fact_id(config, entity_name)
    if entity_id is None:
        raise ValueError("entity_id or entity_name is required")
    entity_table = _safe_identifier(config.entity_table, ALLOWED_ENTITY_TABLES)
    fk_col = _safe_identifier(config.fk_column, ALLOWED_COLUMNS)
    with _connect(config.db_path) as conn:
        entity = conn.execute(" ".join(["SELECT * FROM", entity_table, "WHERE id=?"]), (entity_id,)).fetchone()
        if entity is None:
            raise KeyError(f"Facts not found for id={entity_id}")
        scalars = [
            {
                "relation": relation.relation,
                "column": relation.column,
                "value_type": relation.value_type,
                "value": entity[relation.column],
            }
            for relation in config.scalar_relations.values()
        ]
        lists: list[dict[str, Any]] = []
        for relation in config.list_relations.values():
            list_table = _safe_identifier(relation.table, ALLOWED_LIST_TABLES)
            val_col = _safe_identifier(relation.value_column, ALLOWED_COLUMNS)
            columns = [_safe_identifier(col, ALLOWED_COLUMNS) for col in (relation.value_column, *relation.metadata_columns)]
            rows = conn.execute(
                " ".join(["SELECT", ", ".join(columns), "FROM", list_table, "WHERE", fk_col, "=?", "ORDER BY", val_col]),
                (entity_id,),
            ).fetchall()
            lists.append(
                {
                    "relation": relation.relation,
                    "table": relation.table,
                    "value_column": relation.value_column,
                    "metadata_columns": list(relation.metadata_columns),
                    "values": [
                        {
                            "value": row[relation.value_column],
                            "metadata": {column: row[column] for column in relation.metadata_columns},
                        }
                        for row in rows
                    ],
                }
            )
        return {
            "game_type": config.game_type,
            "entity": {
                "id": entity["id"],
                "name": entity[config.name_column],
            },
            "country": {
                "id": entity["id"],
                "name": entity[config.name_column],
                "official_name": entity["official_name"] if "official_name" in entity.keys() else None,
            },
            "scalar_facts": scalars,
            "list_facts": lists,
        }


def update_local_scalar_fact(
    game_type: str, entity_id: int, relation_name: str, value: Any, *, audit: FactAudit | None = None
) -> tuple[Any, Any, str]:
    config = get_fact_mode_config(game_type)
    relation = config.scalar_relations.get(relation_name)
    if relation is None:
        raise KeyError(f"Unsupported scalar relation: {relation_name}")
    entity_table = _safe_identifier(config.entity_table, ALLOWED_ENTITY_TABLES)
    col = _safe_identifier(relation.column, ALLOWED_COLUMNS)
    converted = _convert_scalar_value(value, relation.value_type)
    with _edit(config.db_path) as conn:
        row = conn.execute(" ".join(["SELECT", col, "FROM", entity_table, "WHERE id=?"]), (entity_id,)).fetchone()
        if row is None:
            raise KeyError(f"Facts not found for id={entity_id}")
        change = (row[relation.column], converted, "update")
        conn.execute(" ".join(["UPDATE", entity_table, "SET", col, "=? WHERE id=?"]), (converted, entity_id))
        _record_change(conn, audit, config, entity_id, relation_name, (entity_table, col), change)
        return change


def add_local_list_fact(
    game_type: str, entity_id: int, relation_name: str, value: str, metadata: dict[str, Any] | None = None,
    *, audit: FactAudit | None = None,
) -> tuple[None, str, str]:
    config = get_fact_mode_config(game_type)
    relation = config.list_relations.get(relation_name)
    if relation is None:
        raise KeyError(f"Unsupported list relation: {relation_name}")
    clean_value = _normalize_text(value)
    if not clean_value:
        raise ValueError("Value cannot be empty")
    metadata = metadata or {}
    entity_table = _safe_identifier(config.entity_table, ALLOWED_ENTITY_TABLES)
    list_table = _safe_identifier(relation.table, ALLOWED_LIST_TABLES)
    columns = [_safe_identifier(col, ALLOWED_COLUMNS) for col in (config.fk_column, relation.value_column, *relation.metadata_columns)]
    values = [entity_id, clean_value, *[metadata.get(column) for column in relation.metadata_columns]]
    placeholders = ", ".join("?" for _ in columns)
    with _edit(config.db_path) as conn:
        conn.execute(" ".join(["SELECT 1 FROM", entity_table, "WHERE id=?"]), (entity_id,)).fetchone() or (_ for _ in ()).throw(
            KeyError(f"Facts not found for id={entity_id}")
        )
        try:
            conn.execute(
                " ".join(["INSERT INTO", list_table, "".join(["(", ", ".join(columns), ")"]), "VALUES", "".join(["(", placeholders, ")"])]),
                values,
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError(f"Value already exists for this relation: {clean_value}") from exc
        change = (None, clean_value, "add")
        _record_change(conn, audit, config, entity_id, relation_name, (list_table, relation.value_column), change)
        return change


def delete_local_list_fact(
    game_type: str, entity_id: int, relation_name: str, value: str, *, audit: FactAudit | None = None
) -> tuple[str, None, str]:
    config = get_fact_mode_config(game_type)
    relation = config.list_relations.get(relation_name)
    if relation is None:
        raise KeyError(f"Unsupported list relation: {relation_name}")
    list_table = _safe_identifier(relation.table, ALLOWED_LIST_TABLES)
    fk_col = _safe_identifier(config.fk_column, ALLOWED_COLUMNS)
    val_col = _safe_identifier(relation.value_column, ALLOWED_COLUMNS)
    clean_value = _normalize_text(value)
    with _edit(config.db_path) as conn:
        cursor = conn.execute(
            " ".join(["DELETE FROM", list_table, "WHERE", fk_col, "=? AND", val_col, "=?"]),
            (entity_id, clean_value),
        )
        if cursor.rowcount == 0:
            raise KeyError(f"Value not found for this relation: {clean_value}")
        change = (clean_value, None, "delete")
        _record_change(conn, audit, config, entity_id, relation_name, (list_table, val_col), change)
        return change


def get_country_facts(country_id: int, db_path: Path | str | None = None) -> dict[str, Any]:
    with _connect(db_path) as conn:
        country = conn.execute("SELECT * FROM countries WHERE id=?", (country_id,)).fetchone()
        if country is None:
            raise KeyError(f"Country facts not found for id={country_id}")

        scalars = [
            {
                "relation": relation.relation,
                "column": relation.column,
                "value_type": relation.value_type,
                "value": country[relation.column],
            }
            for relation in SCALAR_RELATIONS.values()
        ]

        lists: list[dict[str, Any]] = []
        for relation in LIST_RELATIONS.values():
            list_table = _safe_identifier(relation.table, ALLOWED_LIST_TABLES)
            val_col = _safe_identifier(relation.value_column, ALLOWED_COLUMNS)
            columns = [_safe_identifier(col, ALLOWED_COLUMNS) for col in (relation.value_column, *relation.metadata_columns)]
            rows = conn.execute(
                " ".join(["SELECT", ", ".join(columns), "FROM", list_table, "WHERE country_id=? ORDER BY", val_col]),
                (country_id,),
            ).fetchall()
            lists.append(
                {
                    "relation": relation.relation,
                    "table": relation.table,
                    "value_column": relation.value_column,
                    "metadata_columns": list(relation.metadata_columns),
                    "values": [
                        {
                            "value": row[relation.value_column],
                            "metadata": {column: row[column] for column in relation.metadata_columns},
                        }
                        for row in rows
                    ],
                }
            )

        return {
            "country": {
                "id": country["id"],
                "name": country["app_country_name"],
                "official_name": country["official_name"],
            },
            "scalar_facts": scalars,
            "fact_provenance": fact_provenance.read_all(conn, country_id),
            "list_facts": lists,
        }


def get_country_facts_by_name(country_name: str, db_path: Path | str | None = None) -> dict[str, Any]:
    return get_country_facts(find_country_fact_id(country_name, db_path=db_path), db_path=db_path)


def update_scalar_fact(
    country_id: int, relation_name: str, value: Any, db_path: Path | str | None = None,
    *, audit: FactAudit | None = None,
) -> tuple[Any, Any, str]:
    relation = SCALAR_RELATIONS.get(relation_name)
    if relation is None:
        raise KeyError(f"Unsupported scalar relation: {relation_name}")
    col = _safe_identifier(relation.column, ALLOWED_COLUMNS)
    converted = _convert_scalar_value(value, relation.value_type)
    with _edit(db_path) as conn:
        row = conn.execute(" ".join(["SELECT", col, "FROM countries WHERE id=?"]), (country_id,)).fetchone()
        if row is None:
            raise KeyError(f"Country facts not found for id={country_id}")
        fact_provenance.ensure_schema(conn)
        change = (row[relation.column], converted, "update")
        conn.execute(
            " ".join(["UPDATE countries SET", col, "=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"]),
            (converted, country_id),
        )
        _record_change(conn, audit, FACT_MODE_CONFIGS["countrydle"], country_id, relation_name, ("countries", col), change)
        return change


def add_list_fact(
    country_id: int,
    relation_name: str,
    value: str,
    metadata: dict[str, Any] | None = None,
    db_path: Path | str | None = None,
    *,
    audit: FactAudit | None = None,
) -> tuple[None, str, str]:
    relation = LIST_RELATIONS.get(relation_name)
    if relation is None:
        raise KeyError(f"Unsupported list relation: {relation_name}")
    clean_value = _normalize_text(value)
    if not clean_value:
        raise ValueError("Value cannot be empty")
    metadata = metadata or {}
    list_table = _safe_identifier(relation.table, ALLOWED_LIST_TABLES)
    columns = [_safe_identifier(col, ALLOWED_COLUMNS) for col in ("country_id", relation.value_column, *relation.metadata_columns)]
    values = [country_id, clean_value, *[metadata.get(column) for column in relation.metadata_columns]]
    placeholders = ", ".join("?" for _ in columns)
    with _edit(db_path) as conn:
        conn.execute("SELECT 1 FROM countries WHERE id=?", (country_id,)).fetchone() or (_ for _ in ()).throw(
            KeyError(f"Country facts not found for id={country_id}")
        )
        fact_provenance.ensure_schema(conn)
        previous = fact_provenance.values(conn, country_id, relation_name) if relation_name in fact_provenance.RELATIONS else None
        provenance = metadata.get("provenance")
        if provenance is not None:
            if previous is None:
                raise ValueError("Provenance is supported only for membership and hemisphere")
            provenance = fact_provenance.FactProvenance.model_validate(provenance).model_dump(mode="json")
        try:
            conn.execute(
                " ".join(["INSERT INTO", list_table, "".join(["(", ", ".join(columns), ")"]), "VALUES", "".join(["(", placeholders, ")"])]),
                values,
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError(f"Value already exists for this relation: {clean_value}") from exc
        if previous is not None:
            fact_provenance.reconcile(conn, country_id, relation_name, previous)
            if provenance is not None:
                fact_provenance.put(conn, country_id, relation_name, clean_value, provenance)
        conn.execute("UPDATE countries SET updated_at=CURRENT_TIMESTAMP WHERE id=?", (country_id,))
        change = (None, clean_value, "add")
        _record_change(
            conn, audit, FACT_MODE_CONFIGS["countrydle"], country_id, relation_name,
            (list_table, relation.value_column), change,
        )
        return change


def delete_list_fact(
    country_id: int, relation_name: str, value: str, db_path: Path | str | None = None,
    *, audit: FactAudit | None = None,
) -> tuple[str, None, str]:
    relation = LIST_RELATIONS.get(relation_name)
    if relation is None:
        raise KeyError(f"Unsupported list relation: {relation_name}")
    list_table = _safe_identifier(relation.table, ALLOWED_LIST_TABLES)
    val_col = _safe_identifier(relation.value_column, ALLOWED_COLUMNS)
    clean_value = _normalize_text(value)
    with _edit(db_path) as conn:
        fact_provenance.ensure_schema(conn)
        previous = fact_provenance.values(conn, country_id, relation_name) if relation_name in fact_provenance.RELATIONS else None
        cursor = conn.execute(
            " ".join(["DELETE FROM", list_table, "WHERE country_id=? AND", val_col, "=?"]),
            (country_id, clean_value),
        )
        if cursor.rowcount == 0:
            raise KeyError(f"Value not found for this relation: {clean_value}")
        if previous is not None:
            fact_provenance.reconcile(conn, country_id, relation_name, previous)
        conn.execute("UPDATE countries SET updated_at=CURRENT_TIMESTAMP WHERE id=?", (country_id,))
        change = (clean_value, None, "delete")
        _record_change(conn, audit, FACT_MODE_CONFIGS["countrydle"], country_id, relation_name, (list_table, val_col), change)
        return change


def update_fact_provenance(
    country_id: int, relation: str, value: str | None, provenance: dict, db_path: Path | str | None = None,
    *, audit: FactAudit | None = None,
):
    if relation not in fact_provenance.RELATIONS:
        raise ValueError("Provenance is supported only for membership and hemisphere")
    with _edit(db_path) as conn:
        if not conn.execute("SELECT 1 FROM countries WHERE id=?", (country_id,)).fetchone():
            raise KeyError(f"Country facts not found for id={country_id}")
        if value is not None and value not in fact_provenance.values(conn, country_id, relation):
            raise KeyError("Fact value not found")
        fact_provenance.ensure_schema(conn)
        old = fact_provenance.read_record(conn, country_id, relation, value)["provenance"]
        fact_provenance.put(conn, country_id, relation, value, provenance)
        change = (old, fact_provenance.read_record(conn, country_id, relation, value)["provenance"], "provenance")
        _record_change(
            conn, audit, FACT_MODE_CONFIGS["countrydle"], country_id, relation,
            ("country_fact_provenance", "provenance_json"), change,
        )
        return change
