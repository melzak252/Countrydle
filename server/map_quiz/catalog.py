"""Data-driven registry and entity loader for regional and world-city Map Quiz modes."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import json
import math
from pathlib import Path
from typing import Literal

from fastapi import HTTPException

MapQuizSource = Literal["regional_symbols", "us_states", "city_data"]
CITY_DATA_DIR = Path(__file__).resolve().parent / "data"


@dataclass(frozen=True)
class MapQuizScopeConfig:
    scope: str
    slug: str
    title: str
    target_label: str
    scale_km: float
    max_km: float
    source: MapQuizSource = "city_data"
    win_threshold: int = 7
    round_count: int = 10


MAP_QUIZ_CATALOG: tuple[MapQuizScopeConfig, ...] = (
    MapQuizScopeConfig(
        scope="london_boroughs",
        slug="london-boroughs",
        title="London Boroughs Map Quiz",
        target_label="10 London boroughs",
        scale_km=10.0,
        max_km=35.0,
        source="regional_symbols",
    ),
    MapQuizScopeConfig(
        scope="england_counties",
        slug="england-counties",
        title="English Counties Map Quiz",
        target_label="10 English counties",
        scale_km=100.0,
        max_km=400.0,
        source="regional_symbols",
    ),
    MapQuizScopeConfig(
        scope="us_states",
        slug="us-states",
        title="US States Map Quiz",
        target_label="10 US states",
        scale_km=700.0,
        max_km=2800.0,
        source="us_states",
    ),
    MapQuizScopeConfig(
        scope="warsaw_districts",
        slug="warsaw-districts",
        title="Warsaw Districts Map Quiz",
        target_label="10 Warsaw districts",
        scale_km=7.0,
        max_km=24.0,
    ),
    MapQuizScopeConfig(
        scope="krakow_districts",
        slug="krakow-districts",
        title="Krakow Districts Map Quiz",
        target_label="10 Krakow districts",
        scale_km=5.5,
        max_km=18.0,
    ),
    MapQuizScopeConfig(
        scope="paris_arrondissements",
        slug="paris-arrondissements",
        title="Paris Arrondissements Map Quiz",
        target_label="10 Paris arrondissements",
        scale_km=2.5,
        max_km=9.0,
    ),
    MapQuizScopeConfig(
        scope="berlin_boroughs",
        slug="berlin-boroughs",
        title="Berlin Boroughs Map Quiz",
        target_label="10 Berlin boroughs",
        scale_km=9.0,
        max_km=32.0,
    ),
    MapQuizScopeConfig(
        scope="rome_rioni",
        slug="rome-rioni",
        title="Rome Rioni Map Quiz",
        target_label="10 Rome historic rioni",
        scale_km=1.5,
        max_km=5.0,
    ),
    MapQuizScopeConfig(
        scope="madrid_districts",
        slug="madrid-districts",
        title="Madrid Districts Map Quiz",
        target_label="10 Madrid districts",
        scale_km=6.5,
        max_km=22.0,
    ),
    MapQuizScopeConfig(
        scope="barcelona_districts",
        slug="barcelona-districts",
        title="Barcelona Districts Map Quiz",
        target_label="10 Barcelona districts",
        scale_km=3.5,
        max_km=12.0,
    ),
    MapQuizScopeConfig(
        scope="manhattan_neighborhoods",
        slug="manhattan-neighborhoods",
        title="Manhattan Neighborhoods Map Quiz",
        target_label="10 Manhattan neighborhoods",
        scale_km=4.0,
        max_km=14.0,
    ),
    MapQuizScopeConfig(
        scope="tokyo_wards",
        slug="tokyo-wards",
        title="Tokyo 23 Wards Map Quiz",
        target_label="10 Tokyo special wards",
        scale_km=7.5,
        max_km=26.0,
    ),
    MapQuizScopeConfig(
        scope="vienna_districts",
        slug="vienna-districts",
        title="Vienna Districts Map Quiz",
        target_label="10 Vienna districts",
        scale_km=6.0,
        max_km=20.0,
    ),
    MapQuizScopeConfig(
        scope="seoul_districts",
        slug="seoul-districts",
        title="Seoul Districts Map Quiz",
        target_label="10 Seoul districts",
        scale_km=8.0,
        max_km=28.0,
    ),
    MapQuizScopeConfig(
        scope="istanbul_districts",
        slug="istanbul-districts",
        title="Istanbul Districts Map Quiz",
        target_label="10 Istanbul districts",
        scale_km=20.0,
        max_km=75.0,
    ),
    MapQuizScopeConfig(
        scope="hong_kong_districts",
        slug="hong-kong-districts",
        title="Hong Kong Districts Map Quiz",
        target_label="10 Hong Kong districts",
        scale_km=11.0,
        max_km=38.0,
    ),
    MapQuizScopeConfig(
        scope="budapest_districts",
        slug="budapest-districts",
        title="Budapest Districts Map Quiz",
        target_label="10 Budapest districts",
        scale_km=6.5,
        max_km=22.0,
    ),
    MapQuizScopeConfig(
        scope="sf_neighborhoods",
        slug="sf-neighborhoods",
        title="San Francisco Neighborhoods Map Quiz",
        target_label="10 San Francisco neighborhoods",
        scale_km=3.0,
        max_km=11.0,
    ),
)

MAP_QUIZ_CONFIG_BY_SCOPE: dict[str, MapQuizScopeConfig] = {
    cfg.scope: cfg for cfg in MAP_QUIZ_CATALOG
}
MAP_QUIZ_SCOPES = frozenset(MAP_QUIZ_CONFIG_BY_SCOPE.keys())
CITY_MAP_QUIZ_SCOPES: tuple[MapQuizScopeConfig, ...] = tuple(
    cfg for cfg in MAP_QUIZ_CATALOG if cfg.source == "city_data"
)


@lru_cache(maxsize=None)
def load_city_entities(scope: str) -> dict[int, dict]:
    cfg = MAP_QUIZ_CONFIG_BY_SCOPE.get(scope)
    if cfg is None or cfg.source != "city_data":
        raise HTTPException(status_code=404, detail="Unknown map quiz scope.")
    path = CITY_DATA_DIR / f"{scope}.json"
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        records = payload["entities"]
        if not isinstance(records, list) or not records:
            raise ValueError()
        entities: dict[int, dict] = {}
        for rec in records:
            eid = rec["id"]
            name = rec["name"]
            aliases = rec.get("aliases") or []
            lat = rec["latitude"]
            lon = rec["longitude"]
            if (
                type(eid) is not int
                or eid <= 0
                or eid in entities
                or not isinstance(name, str)
                or not name.strip()
                or not isinstance(aliases, list)
                or type(lat) not in (int, float)
                or type(lon) not in (int, float)
                or not math.isfinite(lat)
                or not math.isfinite(lon)
                or not -90.0 <= float(lat) <= 90.0
                or not -180.0 <= float(lon) <= 180.0
            ):
                raise ValueError()
            entities[eid] = {
                "id": eid,
                "name": name.strip(),
                "aliases": [str(a).strip() for a in aliases if str(a).strip()],
                "latitude": float(lat),
                "longitude": float(lon),
            }
        return entities
    except (OSError, ValueError, TypeError, KeyError):
        raise HTTPException(status_code=503, detail="City map quiz catalog unavailable.")
