#!/usr/bin/env python3
"""Fetch, simplify, and validate GeoJSON boundaries & entity catalogs for 15 city map quizzes.

Generates:
  - client/public/map-quiz/<slug>.geojson
  - server/map_quiz/data/<scope>.json

All files are generated deterministically from official Open Data portals and OpenStreetMap
Overpass boundaries without consuming any LLM tokens.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import io
import json
import math
import os
from pathlib import Path
import re
import struct
import sys
import time
from typing import Any
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import zipfile

REPO_ROOT = Path(__file__).resolve().parents[2]
SERVER_DATA_ROOT = REPO_ROOT / "server" / "map_quiz" / "data"
CLIENT_MAP_QUIZ_DIR = REPO_ROOT / "client" / "public" / "map-quiz"
CACHE_DIR = Path("/tmp/countrydle-city-raw")

OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
USER_AGENT = "Countrydle-City-MapQuiz-Builder/1.0 (+https://countrydle.online)"

PARIS_URL = "https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/arrondissements/exports/geojson"
MANHATTAN_URL = "https://data.cityofnewyork.us/resource/9nt8-h7nd.geojson?boroname=Manhattan&ntatype=0&$limit=100"
VIENNA_URL = (
    "https://data.wien.gv.at/daten/geo?service=WFS&request=GetFeature&version=1.1.0"
    "&typeName=ogdwien:BEZIRKSGRENZEOGD&srsName=EPSG:4326&outputFormat=json"
)
SF_URL = "https://raw.githubusercontent.com/blackmad/neighborhoods/master/san-francisco.geojson"
WARSAW_URL = "https://raw.githubusercontent.com/andilabs/warszawa-dzielnice-geojson/master/warszawa-dzielnice.geojson"
KRAKOW_URL = "https://raw.githubusercontent.com/andilabs/krakow-dzielnice-geojson/master/krakow-dzielnice.geojson"
BERLIN_URL = "https://raw.githubusercontent.com/funkeinteraktiv/Berlin-Geodaten/master/berlin_bezirke.geojson"
ROME_RIONI_URL = "https://raw.githubusercontent.com/blackmad/neighborhoods/master/rome-rioni.geojson"
MADRID_URL = "https://raw.githubusercontent.com/codeforgermany/click_that_hood/main/public/data/madrid-districts.geojson"
BARCELONA_URL = "https://raw.githubusercontent.com/martgnz/bcn-geodata/master/districtes/districtes.geojson"
TOKYO_URL = "https://raw.githubusercontent.com/dataofjapan/land/master/tokyo.geojson"
SEOUL_URL = "https://raw.githubusercontent.com/southkorea/seoul-maps/master/kostat/2013/json/seoul_municipalities_geo_simple.json"
ISTANBUL_URL = "https://raw.githubusercontent.com/ozanyerli/istanbul-districts-geojson/master/istanbul-districts.json"
HK_BASE_URL = "https://raw.githubusercontent.com/Paulkit/HKMap/master/json/"
GDANSK_ZIP_URL = "https://ckan.multimediagdansk.pl/dataset/6a7eb20f-7b5a-478c-a5c6-385ff0c4247d/resource/9ebca2d2-7771-49c3-9321-2165cc61e3a3/download/dzielnice.zip"
POZNAN_SIP_URL = "https://sip.poznan.pl/sip/api/g2?api_name=jp_osiedla&id_api=135&geom="
LUBLIN_BASE_URL = "https://raw.githubusercontent.com/KSi3m/dzielnice-lublina-geojson/master/"


@dataclass(frozen=True)
class CityBuildSpec:
    scope: str
    slug: str
    bounds: tuple[float, float, float, float]  # min_lon, min_lat, max_lon, max_lat
    expected_count: int
    precision: int = 5
    epsilon: float = 0.00012
    min_island_area: float = 1e-7


CITY_SPECS: tuple[CityBuildSpec, ...] = (
    CityBuildSpec("warsaw_districts", "warsaw-districts", (20.80, 52.05, 21.35, 52.40), 18, precision=4, epsilon=0.00020),
    CityBuildSpec("krakow_districts", "krakow-districts", (19.75, 49.94, 20.25, 50.15), 18, precision=4, epsilon=0.00020),
    CityBuildSpec("paris_arrondissements", "paris-arrondissements", (2.20, 48.80, 2.50, 48.92), 20, precision=5, epsilon=0.00008),
    CityBuildSpec("berlin_boroughs", "berlin-boroughs", (13.05, 52.32, 13.78, 52.70), 12, precision=4, epsilon=0.00022),
    CityBuildSpec("rome_rioni", "rome-rioni", (12.43, 41.86, 12.53, 41.93), 22, precision=5, epsilon=0.00005),
    CityBuildSpec("madrid_districts", "madrid-districts", (-3.92, 40.29, -3.50, 40.66), 21, precision=4, epsilon=0.00020),
    CityBuildSpec("barcelona_districts", "barcelona-districts", (2.03, 41.30, 2.25, 41.48), 10, precision=5, epsilon=0.00012),
    CityBuildSpec("manhattan_neighborhoods", "manhattan-neighborhoods", (-74.06, 40.67, -73.89, 40.90), 32, precision=5, epsilon=0.00008),
    CityBuildSpec("tokyo_wards", "tokyo-wards", (139.54, 35.50, 139.95, 35.84), 23, precision=4, epsilon=0.00018),
    CityBuildSpec("vienna_districts", "vienna-districts", (16.16, 48.10, 16.60, 48.34), 23, precision=4, epsilon=0.00016),
    CityBuildSpec("seoul_districts", "seoul-districts", (126.74, 37.41, 127.20, 37.72), 25, precision=4, epsilon=0.00018),
    CityBuildSpec("istanbul_districts", "istanbul-districts", (27.95, 40.78, 29.98, 41.62), 39, precision=4, epsilon=0.00045),
    CityBuildSpec("hong_kong_districts", "hong-kong-districts", (113.80, 22.13, 114.52, 22.58), 18, precision=4, epsilon=0.00025),
    CityBuildSpec("budapest_districts", "budapest-districts", (18.90, 47.33, 19.36, 47.63), 23, precision=4, epsilon=0.00018),
    CityBuildSpec("sf_neighborhoods", "sf-neighborhoods", (-122.55, 37.69, -122.34, 37.85), 37, precision=5, epsilon=0.00008),
    CityBuildSpec("olsztyn_districts", "olsztyn-districts", (20.36, 53.71, 20.59, 53.84), 23, precision=5, epsilon=0.00010),
    CityBuildSpec("gdansk_districts", "gdansk-districts", (18.41, 54.27, 18.96, 54.46), 35, precision=5, epsilon=0.00012),
    CityBuildSpec("poznan_districts", "poznan-districts", (16.72, 52.28, 17.09, 52.52), 42, precision=5, epsilon=0.00010),
    CityBuildSpec("lublin_districts", "lublin-districts", (22.42, 51.13, 22.69, 51.31), 27, precision=5, epsilon=0.00010),
    CityBuildSpec("silesia_cities", "silesia-cities", (18.40, 49.70, 19.55, 50.92), 19, precision=4, epsilon=0.00035),
)
SPEC_BY_SCOPE = {spec.scope: spec for spec in CITY_SPECS}


def fold_text(value: str) -> str:
    value = value.replace("ł", "l").replace("Ł", "L").replace("ø", "o").replace("ß", "ss")
    for ch, rep in (("ı", "i"), ("İ", "I"), ("ş", "s"), ("Ş", "S"), ("ğ", "g"), ("Ğ", "G"), ("ç", "c"), ("Ç", "C"), ("ö", "o"), ("Ö", "O"), ("ü", "u"), ("Ü", "U"), ("ő", "o"), ("Ő", "O"), ("ű", "u"), ("Ű", "U")):
        value = value.replace(ch, rep)
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")
    return " ".join(re.sub(r"[-–—_/]+", " ", value.casefold()).split())


def fetch_cached_json(cache_name: str, url: str, post_data: bytes | None = None) -> dict[str, Any]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = CACHE_DIR / f"{cache_name}.json"
    if cache_path.is_file() and cache_path.stat().st_size > 100:
        return json.loads(cache_path.read_text(encoding="utf-8"))

    headers = {"User-Agent": USER_AGENT}
    if post_data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded; charset=utf-8"
    last_err: Exception | None = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, data=post_data, headers=headers)
            with urllib.request.urlopen(req, timeout=150) as resp:
                raw = resp.read().decode("utf-8")
            parsed = json.loads(raw)
            cache_path.write_text(raw, encoding="utf-8")
            return parsed
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_err = exc
            time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"Failed fetching {url}: {last_err}")


def fetch_overpass(cache_name: str, query: str) -> dict[str, Any]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = CACHE_DIR / f"{cache_name}.json"
    if cache_path.is_file() and cache_path.stat().st_size > 100:
        return json.loads(cache_path.read_text(encoding="utf-8"))

    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err: Exception | None = None
    for attempt in range(5):
        url = OVERPASS_URLS[attempt % len(OVERPASS_URLS)]
        try:
            req = urllib.request.Request(
                url,
                data=data,
                headers={
                    "User-Agent": USER_AGENT,
                    "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
                },
            )
            with urllib.request.urlopen(req, timeout=180) as resp:
                raw = resp.read().decode("utf-8")
            parsed = json.loads(raw)
            if "elements" not in parsed:
                raise RuntimeError(f"Overpass unexpected payload: {raw[:200]}")
            cache_path.write_text(raw, encoding="utf-8")
            return parsed
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, RuntimeError) as exc:
            last_err = exc
            time.sleep(4 * (attempt + 1))
    raise RuntimeError(f"Overpass query {cache_name} failed: {last_err}")


# ---------------------------------------------------------------------------
# Geometry stitching, Douglas-Peucker simplification & area-weighted centroids
# ---------------------------------------------------------------------------

def _ring_signed_area_and_centroid(ring: list[list[float]]) -> tuple[float, float, float]:
    if len(ring) < 4:
        return 0.0, 0.0, 0.0
    cross_sum = 0.0
    cx_sum = 0.0
    cy_sum = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[i + 1][0], ring[i + 1][1]
        cross = x1 * y2 - x2 * y1
        cross_sum += cross
        cx_sum += (x1 + x2) * cross
        cy_sum += (y1 + y2) * cross
    area = 0.5 * cross_sum
    if abs(area) < 1e-16:
        lon = sum(p[0] for p in ring[:-1]) / max(1, len(ring) - 1)
        lat = sum(p[1] for p in ring[:-1]) / max(1, len(ring) - 1)
        return 0.0, lon, lat
    return area, cx_sum / (6.0 * area), cy_sum / (6.0 * area)


def _point_in_ring(x: float, y: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-18) + xi):
            inside = not inside
        j = i
    return inside


def _perp_distance(pt: list[float], start: list[float], end: list[float]) -> float:
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    if dx == 0.0 and dy == 0.0:
        return math.hypot(pt[0] - start[0], pt[1] - start[1])
    t = ((pt[0] - start[0]) * dx + (pt[1] - start[1]) * dy) / (dx * dx + dy * dy)
    proj_x = start[0] + t * dx
    proj_y = start[1] + t * dy
    return math.hypot(pt[0] - proj_x, pt[1] - proj_y)


def _douglas_peucker(pts: list[list[float]], epsilon: float) -> list[list[float]]:
    if len(pts) <= 3 or epsilon <= 0:
        return pts
    max_dist = 0.0
    index = 0
    end = len(pts) - 1
    for i in range(1, end):
        d = _perp_distance(pts[i], pts[0], pts[end])
        if d > max_dist:
            index = i
            max_dist = d
    if max_dist > epsilon:
        left = _douglas_peucker(pts[: index + 1], epsilon)
        right = _douglas_peucker(pts[index:], epsilon)
        return left[:-1] + right
    return [pts[0], pts[end]]


def _simplify_closed_ring(ring: list[list[float]], epsilon: float, precision: int) -> list[list[float]]:
    if len(ring) < 4:
        return ring
    base = ring[:-1] if ring[0] == ring[-1] else list(ring)
    if len(base) > 4 and epsilon > 0:
        mid = len(base) // 2
        part1 = _douglas_peucker(base[: mid + 1], epsilon)
        part2 = _douglas_peucker(base[mid:] + [base[0]], epsilon)
        simplified = part1[:-1] + part2[:-1]
        if len(simplified) >= 3:
            base = simplified

    rounded: list[list[float]] = []
    for pt in base:
        coord = [round(float(pt[0]), precision), round(float(pt[1]), precision)]
        if not rounded or rounded[-1] != coord:
            rounded.append(coord)
    if len(rounded) >= 3 and rounded[0] != rounded[-1]:
        rounded.append(rounded[0])
    if len(rounded) < 4:
        # Retry with zero simplification if ring got too small
        rounded = []
        for pt in ring:
            coord = [round(float(pt[0]), precision), round(float(pt[1]), precision)]
            if not rounded or rounded[-1] != coord:
                rounded.append(coord)
        if len(rounded) >= 3 and rounded[0] != rounded[-1]:
            rounded.append(rounded[0])
    return rounded


def _pt_key(pt: list[float]) -> tuple[int, int]:
    return (round(pt[0] * 1_000_000), round(pt[1] * 1_000_000))


def _stitch_segments(segments: list[list[list[float]]]) -> list[list[list[float]]]:
    rings: list[list[list[float]]] = []
    open_chains: list[list[list[float]]] = []
    for seg in segments:
        if len(seg) < 2:
            continue
        if len(seg) >= 4 and _pt_key(seg[0]) == _pt_key(seg[-1]):
            closed = list(seg)
            closed[-1] = closed[0]
            rings.append(closed)
        else:
            open_chains.append(list(seg))

    while open_chains:
        chain = open_chains.pop(0)
        changed = True
        while changed and _pt_key(chain[0]) != _pt_key(chain[-1]):
            changed = False
            tail_key = _pt_key(chain[-1])
            for idx, cand in enumerate(open_chains):
                if _pt_key(cand[0]) == tail_key:
                    chain.extend(cand[1:])
                    open_chains.pop(idx)
                    changed = True
                    break
                if _pt_key(cand[-1]) == tail_key:
                    rev = list(reversed(cand))
                    chain.extend(rev[1:])
                    open_chains.pop(idx)
                    changed = True
                    break
            if changed:
                continue
            head_key = _pt_key(chain[0])
            for idx, cand in enumerate(open_chains):
                if _pt_key(cand[-1]) == head_key:
                    chain = cand[:-1] + chain
                    open_chains.pop(idx)
                    changed = True
                    break
                if _pt_key(cand[0]) == head_key:
                    rev = list(reversed(cand))
                    chain = rev[:-1] + chain
                    open_chains.pop(idx)
                    changed = True
                    break

        if _pt_key(chain[0]) != _pt_key(chain[-1]):
            # Check tiny float gap (< ~50m)
            gap = math.hypot(chain[0][0] - chain[-1][0], chain[0][1] - chain[-1][1])
            if gap > 0.001 or len(chain) < 3:
                continue
        if len(chain) >= 3:
            if chain[0] != chain[-1]:
                chain.append(chain[0])
            if len(chain) >= 4:
                rings.append(chain)
    return rings


def _relation_to_geojson_geometry(rel: dict[str, Any]) -> dict[str, Any]:
    outer_segs: list[list[list[float]]] = []
    inner_segs: list[list[list[float]]] = []
    for member in rel.get("members") or []:
        if member.get("type") != "way" or not member.get("geometry"):
            continue
        coords = [[float(p["lon"]), float(p["lat"])] for p in member["geometry"]]
        role = (member.get("role") or "outer").strip()
        if role == "inner":
            inner_segs.append(coords)
        else:
            outer_segs.append(coords)

    outer_rings = _stitch_segments(outer_segs)
    if not outer_rings:
        raise ValueError(f"No valid outer rings for relation {rel.get('id')} ({rel.get('tags', {}).get('name')})")
    inner_rings = _stitch_segments(inner_segs)

    # Sort outer rings largest-first so holes attach to smallest containing outer ring cleanly
    outer_with_area = [
        (abs(_ring_signed_area_and_centroid(r)[0]), r)
        for r in outer_rings
    ]
    outer_with_area.sort(key=lambda item: item[0])  # smallest-first for hole containment check
    polys: list[list[list[list[float]]]] = [[r] for _, r in outer_with_area]
    for hole in inner_rings:
        pt = hole[0]
        for idx, (_, outer_ring) in enumerate(outer_with_area):
            if _point_in_ring(pt[0], pt[1], outer_ring):
                polys[idx].append(hole)
                break

    if len(polys) == 1:
        return {"type": "Polygon", "coordinates": polys[0]}
    return {"type": "MultiPolygon", "coordinates": polys}


def clean_geometry(geometry: dict[str, Any], precision: int, epsilon: float, min_island_area: float) -> dict[str, Any]:
    gtype = geometry.get("type")
    coords = geometry.get("coordinates")
    if gtype == "Polygon":
        polygons = [coords]
    elif gtype == "MultiPolygon":
        polygons = list(coords)
    else:
        raise ValueError(f"Unsupported geometry type: {gtype}")

    poly_areas: list[tuple[float, list[list[list[float]]]]] = []
    for poly in polygons:
        if not poly:
            continue
        outer = _simplify_closed_ring(poly[0], epsilon, precision)
        if len(outer) < 4:
            continue
        area = abs(_ring_signed_area_and_centroid(outer)[0])
        holes = []
        for hole in poly[1:]:
            sh = _simplify_closed_ring(hole, epsilon, precision)
            if len(sh) >= 4 and abs(_ring_signed_area_and_centroid(sh)[0]) >= min_island_area:
                holes.append(sh)
        poly_areas.append((area, [outer, *holes]))

    if not poly_areas:
        raise ValueError("Geometry collapsed to empty after cleaning")

    poly_areas.sort(key=lambda item: item[0], reverse=True)
    largest_area, largest_poly = poly_areas[0]
    cleaned = [largest_poly]
    for area, poly in poly_areas[1:]:
        if area >= min_island_area and area >= largest_area * 0.002:
            cleaned.append(poly)

    if len(cleaned) == 1:
        return {"type": "Polygon", "coordinates": cleaned[0]}
    return {"type": "MultiPolygon", "coordinates": cleaned}


def compute_centroid(geometry: dict[str, Any]) -> tuple[float, float]:
    polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    total_area = 0.0
    weighted_lon = 0.0
    weighted_lat = 0.0
    fallback_lon, fallback_lat = 0.0, 0.0
    for poly in polygons:
        outer = poly[0]
        signed_a, cx, cy = _ring_signed_area_and_centroid(outer)
        poly_area = abs(signed_a)
        poly_cx_a = cx * poly_area
        poly_cy_a = cy * poly_area
        for hole in poly[1:]:
            hs, hx, hy = _ring_signed_area_and_centroid(hole)
            ha = abs(hs)
            poly_area -= ha
            poly_cx_a -= hx * ha
            poly_cy_a -= hy * ha
        if poly_area > 0:
            total_area += poly_area
            weighted_lon += poly_cx_a
            weighted_lat += poly_cy_a
        fallback_lon, fallback_lat = cx, cy
    if total_area > 0:
        return round(weighted_lat / total_area, 5), round(weighted_lon / total_area, 5)
    return round(fallback_lat, 5), round(fallback_lon, 5)


# ---------------------------------------------------------------------------
# City builders
# ---------------------------------------------------------------------------

def _relation_candidates(rel: dict[str, Any]) -> list[str]:
    tags = rel.get("tags") or {}
    out: list[str] = []
    for k in ("name", "name:en", "name:pl", "official_name", "short_name", "ref"):
        val = tags.get(k)
        if isinstance(val, str) and val.strip():
            out.append(val.strip())
    return out


def _match_overpass_relations(
    cache_name: str,
    query: str,
    canonical_entries: list[tuple[str, list[str]]],
    spec: CityBuildSpec,
    *,
    allow_substring: bool = False,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    payload = fetch_overpass(cache_name, query)
    rels = [e for e in payload.get("elements", []) if e.get("type") == "relation"]

    # Build lookup from normalized candidate -> canonical (idx, name, aliases)
    by_norm: dict[str, int] = {}
    for idx, (canon, extra_aliases) in enumerate(canonical_entries):
        for form in [canon, *extra_aliases]:
            by_norm[fold_text(form)] = idx

    matched: dict[int, dict[str, Any]] = {}
    for rel in rels:
        if not any(m.get("type") == "way" and m.get("geometry") for m in rel.get("members") or []):
            continue
        matched_idx: int | None = None
        for cand in _relation_candidates(rel):
            norm = fold_text(cand)
            if norm in by_norm:
                matched_idx = by_norm[norm]
                break
        if matched_idx is None and allow_substring:
            for cand in _relation_candidates(rel):
                norm = fold_text(cand)
                for form_norm, idx in by_norm.items():
                    if form_norm and (norm == form_norm or norm.startswith(form_norm + " ") or norm.endswith(" " + form_norm)):
                        matched_idx = idx
                        break
                if matched_idx is not None:
                    break
        if matched_idx is None:
            continue
        # Check relation centroid roughly falls inside city bounds (avoids namesake districts elsewhere)
        try:
            geom = _relation_to_geojson_geometry(rel)
            lat, lon = compute_centroid(geom)
        except Exception:
            continue
        min_lon, min_lat, max_lon, max_lat = spec.bounds
        if not (min_lon <= lon <= max_lon and min_lat <= lat <= max_lat):
            continue
        if matched_idx in matched:
            continue
        matched[matched_idx] = geom

    missing = [canonical_entries[i][0] for i in range(len(canonical_entries)) if i not in matched]
    if missing:
        found_debug = [r.get("tags", {}).get("name") for r in rels[:45]]
        raise RuntimeError(f"{spec.scope}: missing {len(missing)}/{len(canonical_entries)} regions: {missing}. Sample OSM names={found_debug}")

    return _finalize_features(spec, canonical_entries, matched)


def _finalize_features(
    spec: CityBuildSpec,
    canonical_entries: list[tuple[str, list[str]]],
    geoms_by_idx: dict[int, dict[str, Any]],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    features: list[dict[str, Any]] = []
    entities: list[dict[str, Any]] = []
    for idx, (canon_name, extra_aliases) in enumerate(canonical_entries):
        eid = idx + 1
        cleaned = clean_geometry(geoms_by_idx[idx], spec.precision, spec.epsilon, spec.min_island_area)
        lat, lon = compute_centroid(cleaned)
        features.append(
            {
                "type": "Feature",
                "id": eid,
                "properties": {"id": eid, "name": canon_name},
                "geometry": cleaned,
            }
        )
        seen_alias = {fold_text(canon_name)}
        aliases: list[str] = []
        for al in extra_aliases:
            if al and fold_text(al) not in seen_alias:
                seen_alias.add(fold_text(al))
                aliases.append(al)
        entities.append(
            {
                "id": eid,
                "name": canon_name,
                "aliases": aliases,
                "latitude": lat,
                "longitude": lon,
            }
        )
    return {"type": "FeatureCollection", "features": features}, entities


def _collect_polygons(geom: dict[str, Any], out: list[Any]) -> None:
    gtype = geom.get("type")
    if gtype == "Polygon":
        out.append(geom["coordinates"])
    elif gtype == "MultiPolygon":
        out.extend(geom["coordinates"])
    elif gtype == "GeometryCollection":
        for child in geom.get("geometries") or []:
            _collect_polygons(child, out)


def _merge_geometries(geoms: list[dict[str, Any]]) -> dict[str, Any]:
    polygons: list[Any] = []
    for geom in geoms:
        _collect_polygons(geom, polygons)
    if len(polygons) == 1:
        return {"type": "Polygon", "coordinates": polygons[0]}
    return {"type": "MultiPolygon", "coordinates": polygons}


def _match_geojson_features(
    cache_name: str,
    url: str,
    canonical_entries: list[tuple[str, list[str]]],
    spec: CityBuildSpec,
    *,
    name_keys: tuple[str, ...] = ("name",),
    filter_fn: Any = None,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    payload = fetch_cached_json(cache_name, url)
    by_norm: dict[str, int] = {}
    for idx, (canon, extra_aliases) in enumerate(canonical_entries):
        for form in [canon, *extra_aliases]:
            by_norm[fold_text(form)] = idx

    grouped: dict[int, list[dict[str, Any]]] = {}
    seen_names: list[str] = []
    for feat in payload.get("features") or []:
        props = feat.get("properties") or {}
        if filter_fn is not None and not filter_fn(props):
            continue
        geom = feat.get("geometry")
        if not geom:
            continue
        matched_idx: int | None = None
        for key in name_keys:
            val = props.get(key)
            if isinstance(val, str) and val.strip():
                seen_names.append(val.strip())
                matched_idx = by_norm.get(fold_text(val.strip()))
                if matched_idx is not None:
                    break
        if matched_idx is not None:
            grouped.setdefault(matched_idx, []).append(geom)

    missing = [canonical_entries[i][0] for i in range(len(canonical_entries)) if i not in grouped]
    if missing:
        raise RuntimeError(f"{spec.scope}: missing {len(missing)} regions {missing}; sample source={seen_names[:20]}")

    geoms = {idx: _merge_geometries(lst) for idx, lst in grouped.items()}
    return _finalize_features(spec, canonical_entries, geoms)


def build_warsaw() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    canon = [(n, []) for n in (
        "Bemowo", "Białołęka", "Bielany", "Mokotów", "Ochota", "Praga-Południe",
        "Praga-Północ", "Rembertów", "Śródmieście", "Targówek", "Ursus", "Ursynów",
        "Wawer", "Wesoła", "Wilanów", "Włochy", "Wola", "Żoliborz",
    )]
    return _match_geojson_features(
        "warsaw_gh",
        WARSAW_URL,
        canon,
        SPEC_BY_SCOPE["warsaw_districts"],
        filter_fn=lambda p: str(p.get("name", "")).strip() != "Warszawa",
    )


def build_krakow() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    names = [
        ("Stare Miasto", ["Dzielnica I Stare Miasto"]),
        ("Grzegórzki", ["Dzielnica II Grzegórzki"]),
        ("Prądnik Czerwony", ["Dzielnica III Prądnik Czerwony"]),
        ("Prądnik Biały", ["Dzielnica IV Prądnik Biały"]),
        ("Krowodrza", ["Dzielnica V Krowodrza"]),
        ("Bronowice", ["Dzielnica VI Bronowice"]),
        ("Zwierzyniec", ["Dzielnica VII Zwierzyniec"]),
        ("Dębniki", ["Dzielnica VIII Dębniki"]),
        ("Łagiewniki-Borek Fałęcki", ["Dzielnica IX Łagiewniki-Borek Fałęcki"]),
        ("Swoszowice", ["Dzielnica X Swoszowice"]),
        ("Podgórze Duchackie", ["Dzielnica XI Podgórze Duchackie"]),
        ("Bieżanów-Prokocim", ["Dzielnica XII Bieżanów-Prokocim", "Dzielnica XII Biezanow-Prokocim"]),
        ("Podgórze", ["Dzielnica XIII Podgórze"]),
        ("Czyżyny", ["Dzielnica XIV Czyżyny"]),
        ("Mistrzejowice", ["Dzielnica XV Mistrzejowice"]),
        ("Bieńczyce", ["Dzielnica XVI Bieńczyce"]),
        ("Wzgórza Krzesławickie", ["Dzielnica XVII Wzgórza Krzesławickie", "Dzielnica XVII Wzgórza Krzeszławickie"]),
        ("Nowa Huta", ["Dzielnica XVIII Nowa Huta"]),
    ]
    return _match_geojson_features("krakow_gh", KRAKOW_URL, names, SPEC_BY_SCOPE["krakow_districts"])


def build_paris() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["paris_arrondissements"]
    payload = fetch_cached_json("paris", PARIS_URL)
    names = [
        (1, "1er – Louvre", ["1er", "Louvre", "1st Arrondissement", "1er Arrondissement"]),
        (2, "2e – Bourse", ["2e", "Bourse", "2nd Arrondissement", "2e Arrondissement"]),
        (3, "3e – Temple", ["3e", "Temple", "3rd Arrondissement", "3e Arrondissement"]),
        (4, "4e – Hôtel-de-Ville", ["4e", "Hôtel-de-Ville", "4th Arrondissement", "4e Arrondissement"]),
        (5, "5e – Panthéon", ["5e", "Panthéon", "5th Arrondissement", "5e Arrondissement"]),
        (6, "6e – Luxembourg", ["6e", "Luxembourg", "6th Arrondissement", "6e Arrondissement"]),
        (7, "7e – Palais-Bourbon", ["7e", "Palais-Bourbon", "7th Arrondissement", "7e Arrondissement"]),
        (8, "8e – Élysée", ["8e", "Élysée", "8th Arrondissement", "8e Arrondissement"]),
        (9, "9e – Opéra", ["9e", "Opéra", "9th Arrondissement", "9e Arrondissement"]),
        (10, "10e – Entrepôt", ["10e", "Entrepôt", "10th Arrondissement", "10e Arrondissement"]),
        (11, "11e – Popincourt", ["11e", "Popincourt", "11th Arrondissement", "11e Arrondissement"]),
        (12, "12e – Reuilly", ["12e", "Reuilly", "12th Arrondissement", "12e Arrondissement"]),
        (13, "13e – Gobelins", ["13e", "Gobelins", "13th Arrondissement", "13e Arrondissement"]),
        (14, "14e – Observatoire", ["14e", "Observatoire", "14th Arrondissement", "14e Arrondissement"]),
        (15, "15e – Vaugirard", ["15e", "Vaugirard", "15th Arrondissement", "15e Arrondissement"]),
        (16, "16e – Passy", ["16e", "Passy", "16th Arrondissement", "16e Arrondissement"]),
        (17, "17e – Batignolles-Monceau", ["17e", "Batignolles-Monceau", "17th Arrondissement", "17e Arrondissement"]),
        (18, "18e – Butte-Montmartre", ["18e", "Butte-Montmartre", "Montmartre", "18th Arrondissement"]),
        (19, "19e – Buttes-Chaumont", ["19e", "Buttes-Chaumont", "19th Arrondissement", "19e Arrondissement"]),
        (20, "20e – Ménilmontant", ["20e", "Ménilmontant", "20th Arrondissement", "20e Arrondissement"]),
    ]
    by_num = {}
    for feat in payload.get("features") or []:
        props = feat.get("properties") or {}
        c_ar = int(props["c_ar"])
        by_num[c_ar] = feat["geometry"]
    canonical = [
        (label, [*aliases, str(num), "1st" if num == 1 else "2nd" if num == 2 else "3rd" if num == 3 else f"{num}th"])
        for num, label, aliases in names
    ]
    geoms = {idx: by_num[num] for idx, (num, _, _) in enumerate(names)}
    return _finalize_features(spec, canonical, geoms)


def build_berlin() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    canon = [(n, []) for n in (
        "Mitte", "Friedrichshain-Kreuzberg", "Pankow", "Charlottenburg-Wilmersdorf",
        "Spandau", "Steglitz-Zehlendorf", "Tempelhof-Schöneberg", "Neukölln",
        "Treptow-Köpenick", "Marzahn-Hellersdorf", "Lichtenberg", "Reinickendorf",
    )]
    return _match_geojson_features("berlin_gh", BERLIN_URL, canon, SPEC_BY_SCOPE["berlin_boroughs"])


def build_rome_rioni() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    rioni = [
        ("Monti", ["Rione I Monti", "R. I Monti"]),
        ("Trevi", ["Rione II Trevi", "R. II Trevi"]),
        ("Colonna", ["Rione III Colonna", "R. III Colonna"]),
        ("Campo Marzio", ["Rione IV Campo Marzio", "R. IV Campo Marzio"]),
        ("Ponte", ["Rione V Ponte", "R. V Ponte"]),
        ("Parione", ["Rione VI Parione", "R. VI Parione"]),
        ("Regola", ["Rione VII Regola", "R. VII Regola"]),
        ("Sant'Eustachio", ["Rione VIII Sant'Eustachio", "R. VIII Sant'Eustachio", "Sant’Eustachio", "Sant' Eustachio"]),
        ("Pigna", ["Rione IX Pigna", "R. IX Pigna"]),
        ("Campitelli", ["Rione X Campitelli", "R. X Campitelli"]),
        ("Sant'Angelo", ["Rione XI Sant'Angelo", "R. XI Sant'Angelo", "Sant’Angelo", "Sant' Angelo"]),
        ("Ripa", ["Rione XII Ripa", "R. XII Ripa"]),
        ("Trastevere", ["Rione XIII Trastevere", "R. XIII Trastevere"]),
        ("Borgo", ["Rione XIV Borgo", "R. XIV Borgo"]),
        ("Esquilino", ["Rione XV Esquilino", "R. XV Esquilino"]),
        ("Ludovisi", ["Rione XVI Ludovisi", "R. XVI Ludovisi"]),
        ("Sallustiano", ["Rione XVII Sallustiano", "R. XVII Sallustiano"]),
        ("Castro Pretorio", ["Rione XVIII Castro Pretorio", "R. XVIII Castro Pretorio"]),
        ("Celio", ["Rione XIX Celio", "R. XIX Celio"]),
        ("Testaccio", ["Rione XX Testaccio", "R. XX Testaccio"]),
        ("San Saba", ["Rione XXI San Saba", "R. XXI San Saba"]),
        ("Prati", ["Rione XXII Prati", "R. XXII Prati"]),
    ]
    return _match_geojson_features("rome_rioni_gh", ROME_RIONI_URL, rioni, SPEC_BY_SCOPE["rome_rioni"])


def build_madrid() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    canon = [(n, []) for n in (
        "Centro", "Arganzuela", "Retiro", "Salamanca", "Chamartín", "Tetuán",
        "Chamberí", "Fuencarral-El Pardo", "Moncloa-Aravaca", "Latina",
        "Carabanchel", "Usera", "Puente de Vallecas", "Moratalaz",
        "Ciudad Lineal", "Hortaleza", "Villaverde", "Villa de Vallecas",
        "Vicálvaro", "San Blas-Canillejas", "Barajas",
    )]
    # click_that_hood uses "San Blas" for San Blas-Canillejas in older boundary dumps
    canon = [
        (n, ["San Blas"] if n == "San Blas-Canillejas" else [])
        for n, _ in canon
    ]
    return _match_geojson_features("madrid_gh", MADRID_URL, canon, SPEC_BY_SCOPE["madrid_districts"])


def build_barcelona() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    canon = [(n, []) for n in (
        "Ciutat Vella", "Eixample", "Sants-Montjuïc", "Les Corts",
        "Sarrià-Sant Gervasi", "Gràcia", "Horta-Guinardó", "Nou Barris",
        "Sant Andreu", "Sant Martí",
    )]
    return _match_geojson_features(
        "barcelona_gh",
        BARCELONA_URL,
        canon,
        SPEC_BY_SCOPE["barcelona_districts"],
        name_keys=("NOM", "name"),
    )


def build_manhattan() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["manhattan_neighborhoods"]
    payload = fetch_cached_json("manhattan", MANHATTAN_URL)
    features = payload.get("features") or []
    entries: list[tuple[str, list[str], dict[str, Any]]] = []
    for feat in features:
        props = feat.get("properties") or {}
        raw_name = str(props.get("ntaname") or "").strip()
        if not raw_name:
            continue
        # Clean verbose administrative suffixes for crisp HUD labels while preserving aliases
        aliases = [raw_name]
        display = (
            raw_name.replace(" (North)", " North")
            .replace(" (South)", " South")
            .replace(" (West)", " West")
            .replace(" (Central)", " Central")
        )
        entries.append((display, aliases, feat["geometry"]))
    entries.sort(key=lambda item: item[0])
    if len(entries) != spec.expected_count:
        raise RuntimeError(f"manhattan_neighborhoods: expected {spec.expected_count}, got {len(entries)}: {[e[0] for e in entries]}")
    canonical = [(name, aliases) for name, aliases, _ in entries]
    geoms = {idx: geom for idx, (_, _, geom) in enumerate(entries)}
    return _finalize_features(spec, canonical, geoms)


def build_tokyo() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    wards = [
        ("Chiyoda", ["Chiyoda Ku", "Chiyoda City", "Chiyoda-ku", "千代田区"]),
        ("Chuo", ["Chuo Ku", "Chūō", "Chuo City", "Chuo-ku", "中央区"]),
        ("Minato", ["Minato Ku", "Minato City", "Minato-ku", "港区"]),
        ("Shinjuku", ["Shinjuku Ku", "Shinjuku City", "Shinjuku-ku", "新宿区"]),
        ("Bunkyo", ["Bunkyo Ku", "Bunkyō", "Bunkyo City", "Bunkyo-ku", "文京区"]),
        ("Taito", ["Taito Ku", "Taitō", "Taito City", "Taito-ku", "台東区"]),
        ("Sumida", ["Sumida Ku", "Sumida City", "Sumida-ku", "墨田区"]),
        ("Koto", ["Koto Ku", "Kōtō", "Koto City", "Koto-ku", "江東区"]),
        ("Shinagawa", ["Shinagawa Ku", "Shinagawa City", "Shinagawa-ku", "品川区"]),
        ("Meguro", ["Meguro Ku", "Meguro City", "Meguro-ku", "目黒区"]),
        ("Ota", ["Ota Ku", "Ōta", "Ota City", "Ota-ku", "大田区"]),
        ("Setagaya", ["Setagaya Ku", "Setagaya City", "Setagaya-ku", "世田谷区"]),
        ("Shibuya", ["Shibuya Ku", "Shibuya City", "Shibuya-ku", "渋谷区"]),
        ("Nakano", ["Nakano Ku", "Nakano City", "Nakano-ku", "中野区"]),
        ("Suginami", ["Suginami Ku", "Suginami City", "Suginami-ku", "杉並区"]),
        ("Toshima", ["Toshima Ku", "Toshima City", "Toshima-ku", "豊島区"]),
        ("Kita", ["Kita Ku", "Kita City", "Kita-ku", "北区"]),
        ("Arakawa", ["Arakawa Ku", "Arakawa City", "Arakawa-ku", "荒川区"]),
        ("Itabashi", ["Itabashi Ku", "Itabashi City", "Itabashi-ku", "板橋区"]),
        ("Nerima", ["Nerima Ku", "Nerima City", "Nerima-ku", "練馬区"]),
        ("Adachi", ["Adachi Ku", "Adachi City", "Adachi-ku", "足立区"]),
        ("Katsushika", ["Katsushika Ku", "Katsushika City", "Katsushika-ku", "葛飾区"]),
        ("Edogawa", ["Edogawa Ku", "Edogawa City", "Edogawa-ku", "江戸川区"]),
    ]
    return _match_geojson_features(
        "tokyo_gh",
        TOKYO_URL,
        wards,
        SPEC_BY_SCOPE["tokyo_wards"],
        name_keys=("ward_en", "ward_ja"),
        filter_fn=lambda p: p.get("area_en") == "Tokubu",
    )


def build_vienna() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["vienna_districts"]
    payload = fetch_cached_json("vienna", VIENNA_URL)
    by_nr: dict[int, tuple[str, dict[str, Any]]] = {}
    for feat in payload.get("features") or []:
        props = feat.get("properties") or {}
        nr = int(props["BEZNR"])
        raw_name = str(props["NAMEK"]).strip()
        by_nr[nr] = (raw_name, feat["geometry"])
    ordered_nrs = sorted(by_nr.keys())
    if len(ordered_nrs) != spec.expected_count:
        raise RuntimeError(f"vienna_districts: expected {spec.expected_count}, got {len(ordered_nrs)}")
    canonical: list[tuple[str, list[str]]] = []
    geoms: dict[int, dict[str, Any]] = {}
    for idx, nr in enumerate(ordered_nrs):
        name, geom = by_nr[nr]
        canonical.append((f"{nr}. {name}", [name, f"{nr}. Bezirk", str(nr)]))
        geoms[idx] = geom
    return _finalize_features(spec, canonical, geoms)


def build_seoul() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    districts = [
        ("Jongno", ["Jongno-gu", "종로구"]),
        ("Jung", ["Jung-gu", "중구"]),
        ("Yongsan", ["Yongsan-gu", "용산구"]),
        ("Seongdong", ["Seongdong-gu", "성동구"]),
        ("Gwangjin", ["Gwangjin-gu", "광진구"]),
        ("Dongdaemun", ["Dongdaemun-gu", "동대문구"]),
        ("Jungnang", ["Jungnang-gu", "중랑구"]),
        ("Seongbuk", ["Seongbuk-gu", "성북구"]),
        ("Gangbuk", ["Gangbuk-gu", "강북구"]),
        ("Dobong", ["Dobong-gu", "도봉구"]),
        ("Nowon", ["Nowon-gu", "노원구"]),
        ("Eunpyeong", ["Eunpyeong-gu", "은평구"]),
        ("Seodaemun", ["Seodaemun-gu", "서대문구"]),
        ("Mapo", ["Mapo-gu", "마포구"]),
        ("Yangcheon", ["Yangcheon-gu", "양천구"]),
        ("Gangseo", ["Gangseo-gu", "강서구"]),
        ("Guro", ["Guro-gu", "구로구"]),
        ("Geumcheon", ["Geumcheon-gu", "금천구"]),
        ("Yeongdeungpo", ["Yeongdeungpo-gu", "영등포구"]),
        ("Dongjak", ["Dongjak-gu", "동작구"]),
        ("Gwanak", ["Gwanak-gu", "관악구"]),
        ("Seocho", ["Seocho-gu", "서초구"]),
        ("Gangnam", ["Gangnam-gu", "강남구"]),
        ("Songpa", ["Songpa-gu", "송파구"]),
        ("Gangdong", ["Gangdong-gu", "강동구"]),
    ]
    return _match_geojson_features(
        "seoul_gh",
        SEOUL_URL,
        districts,
        SPEC_BY_SCOPE["seoul_districts"],
        name_keys=("name_eng", "name"),
    )


def build_istanbul() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    canon = [(n, []) for n in (
        "Adalar", "Arnavutköy", "Ataşehir", "Avcılar", "Bağcılar", "Bahçelievler",
        "Bakırköy", "Başakşehir", "Bayrampaşa", "Beşiktaş", "Beykoz", "Beylikdüzü",
        "Beyoğlu", "Büyükçekmece", "Çatalca", "Çekmeköy", "Esenler", "Esenyurt",
        "Eyüpsultan", "Fatih", "Gaziosmanpaşa", "Güngören", "Kadıköy", "Kağıthane",
        "Kartal", "Küçükçekmece", "Maltepe", "Pendik", "Sancaktepe", "Sarıyer",
        "Şile", "Silivri", "Şişli", "Sultanbeyli", "Sultangazi", "Tuzla",
        "Ümraniye", "Üsküdar", "Zeytinburnu",
    )]
    canon = [
        (n, ["Eyüp"] if n == "Eyüpsultan" else [])
        for n, _ in canon
    ]
    return _match_geojson_features("istanbul_gh", ISTANBUL_URL, canon, SPEC_BY_SCOPE["istanbul_districts"])


def build_hong_kong() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["hong_kong_districts"]
    districts = [
        ("Central and Western", ["Central and Western District", "中西區"]),
        ("Eastern", ["Eastern District", "東區"]),
        ("Islands", ["Islands District", "離島區"]),
        ("Kowloon City", ["Kowloon City District", "九龍城區"]),
        ("Kwai Tsing", ["Kwai Tsing District", "葵青區"]),
        ("Kwun Tong", ["Kwun Tong District", "觀塘區"]),
        ("North", ["North District", "北區"]),
        ("Sai Kung", ["Sai Kung District", "西貢區"]),
        ("Sha Tin", ["Sha Tin District", "沙田區"]),
        ("Sham Shui Po", ["Sham Shui Po District", "深水埗區"]),
        ("Southern", ["Southern District", "南區"]),
        ("Tai Po", ["Tai Po District", "大埔區"]),
        ("Tsuen Wan", ["Tsuen Wan District", "荃灣區"]),
        ("Tuen Mun", ["Tuen Mun District", "屯門區"]),
        ("Wan Chai", ["Wan Chai District", "灣仔區"]),
        ("Wong Tai Sin", ["Wong Tai Sin District", "黃大仙區"]),
        ("Yau Tsim Mong", ["Yau Tsim Mong District", "油尖旺區"]),
        ("Yuen Long", ["Yuen Long District", "元朗區"]),
    ]
    geoms: dict[int, dict[str, Any]] = {}
    for idx, (name, _) in enumerate(districts):
        url = HK_BASE_URL + urllib.parse.quote(f"{name}.json")
        payload = fetch_cached_json(f"hk_{fold_text(name).replace(' ', '_')}", url)
        feats = [f["geometry"] for f in (payload.get("features") or []) if f.get("geometry")]
        geoms[idx] = _merge_geometries(feats)
    return _finalize_features(spec, districts, geoms)


def build_budapest() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    districts = [
        ("I. Budavár", ["I. kerület", "Budapest I. kerület", "Budavár"]),
        ("II. Rózsadomb", ["II. kerület", "Budapest II. kerület"]),
        ("III. Óbuda-Békásmegyer", ["III. kerület", "Budapest III. kerület", "Óbuda-Békásmegyer"]),
        ("IV. Újpest", ["IV. kerület", "Budapest IV. kerület", "Újpest"]),
        ("V. Belváros-Lipótváros", ["V. kerület", "Budapest V. kerület", "Belváros-Lipótváros"]),
        ("VI. Terézváros", ["VI. kerület", "Budapest VI. kerület", "Terézváros"]),
        ("VII. Erzsébetváros", ["VII. kerület", "Budapest VII. kerület", "Erzsébetváros"]),
        ("VIII. Józsefváros", ["VIII. kerület", "Budapest VIII. kerület", "Józsefváros"]),
        ("IX. Ferencváros", ["IX. kerület", "Budapest IX. kerület", "Ferencváros"]),
        ("X. Kőbánya", ["X. kerület", "Budapest X. kerület", "Kőbánya"]),
        ("XI. Újbuda", ["XI. kerület", "Budapest XI. kerület", "Újbuda"]),
        ("XII. Hegyvidék", ["XII. kerület", "Budapest XII. kerület", "Hegyvidék"]),
        ("XIII. Angyalföld", ["XIII. kerület", "Budapest XIII. kerület", "Angyalföld"]),
        ("XIV. Zugló", ["XIV. kerület", "Budapest XIV. kerület", "Zugló"]),
        ("XV. Rákospalota", ["XV. kerület", "Budapest XV. kerület", "Rákospalota"]),
        ("XVI. Mátyásföld", ["XVI. kerület", "Budapest XVI. kerület"]),
        ("XVII. Rákosmente", ["XVII. kerület", "Budapest XVII. kerület", "Rákosmente"]),
        ("XVIII. Pestszentlőrinc", ["XVIII. kerület", "Budapest XVIII. kerület", "Pestszentlőrinc-Pestszentimre"]),
        ("XIX. Kispest", ["XIX. kerület", "Budapest XIX. kerület", "Kispest"]),
        ("XX. Pesterzsébet", ["XX. kerület", "Budapest XX. kerület", "Pesterzsébet"]),
        ("XXI. Csepel", ["XXI. kerület", "Budapest XXI. kerület", "Csepel"]),
        ("XXII. Budafok-Tétény", ["XXII. kerület", "Budapest XXII. kerület", "Budafok-Tétény"]),
        ("XXIII. Soroksár", ["XXIII. kerület", "Budapest XXIII. kerület", "Soroksár"]),
    ]
    roman_to_num = {
        "I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8,
        "IX": 9, "X": 10, "XI": 11, "XII": 12, "XIII": 13, "XIV": 14, "XV": 15, "XVI": 16,
        "XVII": 17, "XVIII": 18, "XIX": 19, "XX": 20, "XXI": 21, "XXII": 22, "XXIII": 23,
    }
    enriched_districts = [
        (name, [*aliases, name.split(".")[0].strip(), str(roman_to_num[name.split(".")[0].strip()])])
        for name, aliases in districts
    ]
    q = '[out:json][timeout:120];rel(47.33,18.90,47.63,19.36)["boundary"="administrative"]["admin_level"="9"];out geom;'
    return _match_overpass_relations("budapest_v2", q, enriched_districts, SPEC_BY_SCOPE["budapest_districts"], allow_substring=False)


def _pl2000_to_wgs84(x: float, y: float, lon0_deg: float, fe: float) -> list[float]:
    """Convert Poland CS2000 zone easting/northing meters to WGS84 [lon, lat]."""
    a = 6378137.0
    f = 1.0 / 298.257222101
    e2 = 2.0 * f - f * f
    e4 = e2 * e2
    e6 = e4 * e2
    ep2 = e2 / (1.0 - e2)
    k0 = 0.999923
    lon0 = math.radians(lon0_deg)

    m = y / k0
    mu = m / (a * (1.0 - e2 / 4.0 - 3.0 * e4 / 64.0 - 5.0 * e6 / 256.0))
    e1 = (1.0 - math.sqrt(1.0 - e2)) / (1.0 + math.sqrt(1.0 - e2))
    phi1 = (
        mu
        + (3.0 * e1 / 2.0 - 27.0 * (e1**3) / 32.0) * math.sin(2.0 * mu)
        + (21.0 * (e1**2) / 16.0 - 55.0 * (e1**4) / 32.0) * math.sin(4.0 * mu)
        + (151.0 * (e1**3) / 96.0) * math.sin(6.0 * mu)
        + (1097.0 * (e1**4) / 512.0) * math.sin(8.0 * mu)
    )
    sin_p = math.sin(phi1)
    cos_p = math.cos(phi1)
    tan_p = math.tan(phi1)
    n1 = a / math.sqrt(1.0 - e2 * sin_p * sin_p)
    t1 = tan_p * tan_p
    c1 = ep2 * cos_p * cos_p
    r1 = a * (1.0 - e2) / ((1.0 - e2 * sin_p * sin_p) ** 1.5)
    d = (x - fe) / (n1 * k0)
    lat = phi1 - (n1 * tan_p / r1) * (
        d * d / 2.0
        - (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1 * c1 - 9.0 * ep2) * (d**4) / 24.0
        + (61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1 * t1 - 252.0 * ep2 - 3.0 * c1 * c1) * (d**6) / 720.0
    )
    lon = lon0 + (
        d
        - (1.0 + 2.0 * t1 + c1) * (d**3) / 6.0
        + (5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1 * c1 + 8.0 * ep2 + 24.0 * t1 * t1) * (d**5) / 120.0
    ) / cos_p
    return [math.degrees(lon), math.degrees(lat)]


def _epsg2177_to_wgs84(x: float, y: float) -> list[float]:
    """Convert Poland CS2000 zone 6 (EPSG:2177) easting/northing meters to WGS84 [lon, lat]."""
    return _pl2000_to_wgs84(x, y, 18.0, 6500000.0)


def _epsg2178_to_wgs84(x: float, y: float) -> list[float]:
    """Convert Poland CS2000 zone 7 (EPSG:2178) easting/northing meters to WGS84 [lon, lat]."""
    return _pl2000_to_wgs84(x, y, 21.0, 7500000.0)


def build_olsztyn() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    osiedla = [
        ("Brzeziny", ["Osiedle Brzeziny"]),
        ("Dajtki", ["Osiedle Dajtki"]),
        ("Generałów", ["Osiedle Generałów"]),
        ("Grunwaldzkie", ["Osiedle Grunwaldzkie"]),
        ("Gutkowo", ["Osiedle Gutkowo"]),
        ("Jaroty", ["Osiedle Jaroty"]),
        ("Kętrzyńskiego", ["Osiedle Kętrzyńskiego", "Wojciecha Kętrzyńskiego", "Osiedle Wojciecha Kętrzyńskiego"]),
        ("Kormoran", ["Osiedle Kormoran"]),
        ("Kortowo", ["Osiedle Kortowo"]),
        ("Kościuszki", ["Osiedle Tadeusza Kościuszki", "Tadeusza Kościuszki", "Osiedle Kościuszki"]),
        ("Likusy", ["Osiedle Likusy"]),
        ("Mazurskie", ["Osiedle Mazurskie"]),
        ("Nad Jeziorem Długim", ["Osiedle nad Jeziorem Długim", "Jezioro Długie"]),
        ("Nagórki", ["Osiedle Nagórki"]),
        ("Pieczewo", ["Osiedle Pieczewo"]),
        ("Podgrodzie", ["Osiedle Podgrodzie"]),
        ("Podleśna", ["Osiedle Podleśna"]),
        ("Pojezierze", ["Osiedle Pojezierze"]),
        ("Redykajny", ["Osiedle Redykajny"]),
        ("Śródmieście", ["Osiedle Śródmieście"]),
        ("Wojska Polskiego", ["Osiedle Wojska Polskiego"]),
        ("Zatorze", ["Osiedle Zatorze"]),
        ("Zielona Górka", ["Osiedle Zielona Górka"]),
    ]
    source_path = Path(os.environ.get("OLSZTYN_MSIPMO_JSON") or (CACHE_DIR / "olsztyn_msipmo.json"))
    if not source_path.is_file():
        raise RuntimeError(
            f"Missing {source_path}; export msipmo_identy_public/MapServer/3 features JSON first"
        )
    payload = json.loads(source_path.read_text(encoding="utf-8"))
    by_norm = {fold_text(name): idx for idx, (name, _) in enumerate(osiedla)}
    geoms: dict[int, dict[str, Any]] = {}
    for feat in payload.get("features") or []:
        attrs = feat.get("attributes") or {}
        raw_name = str(attrs.get("OSIEDLE") or attrs.get("ID") or "").strip()
        idx = by_norm.get(fold_text(raw_name))
        if idx is None:
            continue
        rings = []
        for raw_ring in (feat.get("geometry") or {}).get("rings") or []:
            wgs_ring = [_epsg2178_to_wgs84(float(pt[0]), float(pt[1])) for pt in raw_ring]
            if len(wgs_ring) >= 3 and wgs_ring[0] != wgs_ring[-1]:
                wgs_ring.append(wgs_ring[0])
            if _ring_signed_area_and_centroid(wgs_ring)[0] < 0:
                wgs_ring = list(reversed(wgs_ring))
            if len(wgs_ring) >= 4:
                rings.append(wgs_ring)
        if rings:
            geoms[idx] = {"type": "Polygon", "coordinates": rings}
    if len(geoms) != len(osiedla):
        missing = [name for i, (name, _) in enumerate(osiedla) if i not in geoms]
        raise RuntimeError(f"olsztyn_districts: expected {len(osiedla)} features, got {len(geoms)}, missing={missing}")
    return _finalize_features(SPEC_BY_SCOPE["olsztyn_districts"], osiedla, geoms)


def build_sf() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["sf_neighborhoods"]
    payload = fetch_cached_json("sf_gh", SF_URL)
    entries: list[tuple[str, list[str], dict[str, Any]]] = []
    for feat in payload.get("features") or []:
        props = feat.get("properties") or {}
        name = str(props.get("name") or "").strip()
        if not name:
            continue
        entries.append((name, [], feat["geometry"]))
    entries.sort(key=lambda item: item[0])
    if len(entries) != spec.expected_count:
        raise RuntimeError(f"sf_neighborhoods: expected {spec.expected_count}, got {len(entries)}")
    canonical = [(name, aliases) for name, aliases, _ in entries]
    geoms = {idx: geom for idx, (_, _, geom) in enumerate(entries)}
    return _finalize_features(spec, canonical, geoms)


def _read_dbf_records(dbf_bytes: bytes, encoding: str = "utf-8") -> list[dict[str, str]]:
    nrec, hdr_len, rec_len = struct.unpack("<IHH", dbf_bytes[4:12])
    fields: list[tuple[str, int]] = []
    off = 32
    while off < hdr_len and dbf_bytes[off] != 0x0D:
        name = dbf_bytes[off : off + 11].split(b"\x00")[0].decode("ascii", errors="ignore")
        flen = dbf_bytes[off + 16]
        fields.append((name, flen))
        off += 32
    rows: list[dict[str, str]] = []
    for i in range(nrec):
        rec = dbf_bytes[hdr_len + i * rec_len : hdr_len + (i + 1) * rec_len]
        pos = 1
        row: dict[str, str] = {}
        for fn, fl in fields:
            row[fn] = rec[pos : pos + fl].decode(encoding, errors="replace").strip()
            pos += fl
        rows.append(row)
    return rows


def _read_shp_polygons(shp_bytes: bytes, transform_fn) -> list[dict[str, Any]]:
    geoms: list[dict[str, Any]] = []
    off = 100
    while off < len(shp_bytes):
        _, content_len = struct.unpack(">II", shp_bytes[off : off + 8])
        off += 8
        stype = struct.unpack("<I", shp_bytes[off : off + 4])[0]
        if stype not in (5, 15, 25):
            raise RuntimeError(f"Unsupported shapefile shape type: {stype}")
        nparts, npts = struct.unpack("<II", shp_bytes[off + 36 : off + 44])
        parts = list(struct.unpack(f"<{nparts}I", shp_bytes[off + 44 : off + 44 + 4 * nparts]))
        pts_start = off + 44 + 4 * nparts
        pts = [
            transform_fn(*struct.unpack("<dd", shp_bytes[pts_start + idx * 16 : pts_start + (idx + 1) * 16]))
            for idx in range(npts)
        ]
        off += content_len * 2

        outers: list[list[list[list[float]]]] = []
        holes: list[list[list[float]]] = []
        for pidx, start in enumerate(parts):
            end = parts[pidx + 1] if pidx + 1 < nparts else npts
            ring = pts[start:end]
            if len(ring) >= 3 and ring[0] != ring[-1]:
                ring.append(ring[0])
            if len(ring) < 4:
                continue
            signed_a, _, _ = _ring_signed_area_and_centroid(ring)
            # In ESRI Shapefiles, CW (signed_a < 0 in lon/lat) is outer boundary and CCW is hole.
            if signed_a <= 0:
                outers.append([list(reversed(ring))])
            else:
                holes.append(list(reversed(ring)))
        if not outers and holes:
            outers = [[list(reversed(r))] for r in holes]
            holes = []
        for hole in holes:
            for poly in outers:
                if _point_in_ring(hole[0][0], hole[0][1], poly[0]):
                    poly.append(hole)
                    break
        if len(outers) == 1:
            geoms.append({"type": "Polygon", "coordinates": outers[0]})
        elif outers:
            geoms.append({"type": "MultiPolygon", "coordinates": outers})
        else:
            raise RuntimeError("Shapefile record produced no valid rings")
    return geoms


def build_gdansk() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["gdansk_districts"]
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    zip_path = CACHE_DIR / "gdansk_dzielnice.zip"
    if not zip_path.is_file() or zip_path.stat().st_size < 1000:
        req = urllib.request.Request(GDANSK_ZIP_URL, headers={"User-Agent": USER_AGENT})
        zip_path.write_bytes(urllib.request.urlopen(req, timeout=60).read())

    zf = zipfile.ZipFile(io.BytesIO(zip_path.read_bytes()))
    cpg = zf.read("Dzielnice.cpg").decode("ascii", errors="ignore").strip() or "utf-8"
    rows = _read_dbf_records(zf.read("Dzielnice.dbf"), encoding=cpg)
    geoms = _read_shp_polygons(zf.read("Dzielnice.shp"), _epsg2177_to_wgs84)
    if len(rows) != len(geoms):
        raise RuntimeError(f"gdansk_districts: DBF/SHP record mismatch {len(rows)} vs {len(geoms)}")

    alias_map: dict[str, list[str]] = {
        "Śródmieście": ["City Center", "Old Town", "Stare Miasto"],
        "VII Dwór": ["7 Dwór", "Siódmy Dwór"],
        "Orunia–Św. Wojciech–Lipce": ["Orunia", "Święty Wojciech", "Lipce", "Orunia-Święty Wojciech-Lipce"],
        "Orunia Górna–Gdańsk Południe": ["Orunia Górna", "Gdańsk Południe"],
        "Krakowiec–Górki Zachodnie": ["Krakowiec", "Górki Zachodnie"],
        "Piecki–Migowo": ["Morena", "Piecki", "Migowo"],
        "Ujeścisko–Łostowice": ["Ujeścisko", "Łostowice"],
        "Żabianka–Wejhera–Jelitkowo–Tysiąclecia": ["Żabianka", "Jelitkowo", "Wejhera", "Tysiąclecia"],
        "Wyspa Sobieszewska": ["Sobieszewo"],
    }
    entries: list[tuple[str, list[str], dict[str, Any]]] = []
    for row, geom in zip(rows, geoms):
        name = str(row.get("NAZWA") or "").strip()
        if not name or fold_text(name) == "zatoka gdanska":
            continue
        entries.append((name, alias_map.get(name, []), geom))
    entries.sort(key=lambda item: fold_text(item[0]))
    if len(entries) != spec.expected_count:
        raise RuntimeError(f"gdansk_districts: expected {spec.expected_count}, got {len(entries)}")
    canonical = [(n, al) for n, al, _ in entries]
    by_idx = {idx: gm for idx, (_, _, gm) in enumerate(entries)}
    return _finalize_features(spec, canonical, by_idx)


def build_poznan() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["poznan_districts"]
    payload = fetch_cached_json("poznan_jp_osiedla", POZNAN_SIP_URL)
    alias_map: dict[str, list[str]] = {
        "Św. Łazarz": ["Łazarz", "Święty Łazarz"],
        "Stare Miasto": ["Old Town"],
        "Ostrów Tumski-Śródka-Zawady-Komandoria": ["Ostrów Tumski", "Śródka", "Komandoria", "Zawady"],
        "Antoninek-Zieliniec-Kobylepole": ["Antoninek", "Kobylepole"],
        "Starołęka-Minikowo": ["Starołęka", "Minikowo"],
        "Szczepankowo-Spławie-Krzesinki": ["Szczepankowo", "Spławie", "Krzesinki"],
        "Krzesiny-Pokrzywno-Garaszewo": ["Krzesiny", "Pokrzywno", "Garaszewo"],
        "Krzyżowniki-Smochowice": ["Krzyżowniki", "Smochowice"],
        "Morasko-Radojewo": ["Morasko", "Radojewo"],
        "Fabianowo-Kotowo": ["Fabianowo", "Kotowo"],
        "Warszawskie-Pomet-Maltańskie": ["Maltańskie", "Warszawskie", "Pomet"],
        "Zielony Dębiec": ["Dębiec"],
    }
    entries: list[tuple[str, list[str], dict[str, Any]]] = []
    for feat in payload.get("features") or []:
        props = feat.get("properties") or {}
        name = str(props.get("DYMEK") or "").strip()
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        raw_polys = [geom["coordinates"]] if gtype == "Polygon" else geom.get("coordinates") or []
        converted_polys: list[list[list[list[float]]]] = []
        for poly in raw_polys:
            rings: list[list[list[float]]] = []
            for ridx, raw_ring in enumerate(poly):
                wgs = [_epsg2177_to_wgs84(float(pt[0]), float(pt[1])) for pt in raw_ring]
                if len(wgs) >= 3 and wgs[0] != wgs[-1]:
                    wgs.append(wgs[0])
                if len(wgs) < 4:
                    continue
                sa, _, _ = _ring_signed_area_and_centroid(wgs)
                if ridx == 0 and sa < 0:
                    wgs = list(reversed(wgs))
                elif ridx > 0 and sa > 0:
                    wgs = list(reversed(wgs))
                rings.append(wgs)
            if rings:
                converted_polys.append(rings)
        if not name or not converted_polys:
            continue
        wgs_geom = (
            {"type": "Polygon", "coordinates": converted_polys[0]}
            if len(converted_polys) == 1
            else {"type": "MultiPolygon", "coordinates": converted_polys}
        )
        entries.append((name, alias_map.get(name, []), wgs_geom))
    entries.sort(key=lambda item: fold_text(item[0]))
    if len(entries) != spec.expected_count:
        raise RuntimeError(f"poznan_districts: expected {spec.expected_count}, got {len(entries)}")
    canonical = [(n, al) for n, al, _ in entries]
    by_idx = {idx: gm for idx, (_, _, gm) in enumerate(entries)}
    return _finalize_features(spec, canonical, by_idx)


def build_lublin() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["lublin_districts"]
    manifest = fetch_cached_json("lublin_manifest", f"{LUBLIN_BASE_URL}dzielnice.json")
    raw_names = manifest.get("names") or []
    canonical_display: dict[str, str] = {
        "środmieście": "Śródmieście",
        "śródmieście": "Śródmieście",
        "hajdów-zadębie": "Hajdów-Zadębie",
        "czechów południowy": "Czechów Południowy",
        "czechów północny": "Czechów Północny",
        "czuby południowe": "Czuby Południowe",
        "czuby północne": "Czuby Północne",
        "stare miasto": "Stare Miasto",
        "węglin południowy": "Węglin Południowy",
        "węglin północny": "Węglin Północny",
        "za cukrownią": "Za Cukrownią",
    }
    alias_map: dict[str, list[str]] = {
        "Stare Miasto": ["Old Town"],
        "Śródmieście": ["City Center"],
        "Hajdów-Zadębie": ["Hajdów", "Zadębie"],
    }
    entries: list[tuple[str, list[str], dict[str, Any]]] = []
    for raw_name in raw_names:
        slug_file = str(raw_name).strip().lower().replace(" ", "_")
        display = canonical_display.get(raw_name.lower(), raw_name.title())
        if display == "Środmieście":
            display = "Śródmieście"
        encoded = urllib.parse.quote(f"{slug_file}.geojson")
        geom = fetch_cached_json(f"lublin_{fold_text(raw_name).replace(' ', '_')}", f"{LUBLIN_BASE_URL}districts/{encoded}")
        if geom.get("type") not in ("Polygon", "MultiPolygon"):
            raise RuntimeError(f"lublin_districts: unexpected geometry in {slug_file}: {geom.get('type')}")
        entries.append((display, alias_map.get(display, []), {"type": geom["type"], "coordinates": geom["coordinates"]}))
    entries.sort(key=lambda item: fold_text(item[0]))
    if len(entries) != spec.expected_count:
        raise RuntimeError(f"lublin_districts: expected {spec.expected_count}, got {len(entries)}")
    canonical = [(n, al) for n, al, _ in entries]
    by_idx = {idx: gm for idx, (_, _, gm) in enumerate(entries)}
    return _finalize_features(spec, canonical, by_idx)


def build_silesia_cities() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["silesia_cities"]
    src_path = REPO_ROOT / "client" / "public" / "powiaty-min.geojson"
    payload = json.loads(src_path.read_text(encoding="utf-8"))
    city_aliases: dict[str, list[str]] = {
        "Bielsko-Biała": ["Bielsko"],
        "Bytom": [],
        "Chorzów": [],
        "Częstochowa": [],
        "Dąbrowa Górnicza": ["Dąbrowa"],
        "Gliwice": [],
        "Jastrzębie-Zdrój": ["Jastrzębie"],
        "Jaworzno": [],
        "Katowice": [],
        "Mysłowice": [],
        "Piekary Śląskie": ["Piekary"],
        "Ruda Śląska": ["Ruda"],
        "Rybnik": [],
        "Siemianowice Śląskie": ["Siemianowice"],
        "Sosnowiec": [],
        "Świętochłowice": [],
        "Tychy": [],
        "Zabrze": [],
        "Żory": [],
    }
    entries: list[tuple[str, list[str], dict[str, Any]]] = []
    for feat in payload.get("features") or []:
        name = str((feat.get("properties") or {}).get("nazwa") or "").strip()
        if name in city_aliases:
            entries.append((name, city_aliases[name], feat["geometry"]))
    entries.sort(key=lambda item: fold_text(item[0]))
    if len(entries) != spec.expected_count:
        raise RuntimeError(f"silesia_cities: expected {spec.expected_count}, got {len(entries)}")
    canonical = [(n, al) for n, al, _ in entries]
    by_idx = {idx: gm for idx, (_, _, gm) in enumerate(entries)}
    return _finalize_features(spec, canonical, by_idx)


BUILDERS = {
    "warsaw_districts": build_warsaw,
    "krakow_districts": build_krakow,
    "paris_arrondissements": build_paris,
    "berlin_boroughs": build_berlin,
    "rome_rioni": build_rome_rioni,
    "madrid_districts": build_madrid,
    "barcelona_districts": build_barcelona,
    "manhattan_neighborhoods": build_manhattan,
    "tokyo_wards": build_tokyo,
    "vienna_districts": build_vienna,
    "seoul_districts": build_seoul,
    "istanbul_districts": build_istanbul,
    "hong_kong_districts": build_hong_kong,
    "budapest_districts": build_budapest,
    "sf_neighborhoods": build_sf,
    "olsztyn_districts": build_olsztyn,
    "gdansk_districts": build_gdansk,
    "poznan_districts": build_poznan,
    "lublin_districts": build_lublin,
    "silesia_cities": build_silesia_cities,
}


def _validate_coords_in_bounds(obj: Any, name: str, bounds: tuple[float, float, float, float]) -> None:
    if isinstance(obj, list) and obj and isinstance(obj[0], (int, float)):
        lon, lat = float(obj[0]), float(obj[1])
        if not (math.isfinite(lon) and math.isfinite(lat)):
            raise AssertionError(f"{name}: non-finite coord {(lon, lat)}")
        min_lon, min_lat, max_lon, max_lat = bounds
        if not (min_lon <= lon <= max_lon and min_lat <= lat <= max_lat):
            raise AssertionError(f"{name}: coord {(lon, lat)} outside {bounds}")
        return
    if isinstance(obj, list):
        for item in obj:
            _validate_coords_in_bounds(item, name, bounds)


def validate_city(spec: CityBuildSpec) -> tuple[int, int]:
    entity_path = SERVER_DATA_ROOT / f"{spec.scope}.json"
    geojson_path = CLIENT_MAP_QUIZ_DIR / f"{spec.slug}.geojson"
    if not entity_path.is_file():
        raise AssertionError(f"Missing entity file: {entity_path}")
    if not geojson_path.is_file():
        raise AssertionError(f"Missing geojson file: {geojson_path}")

    entity_doc = json.loads(entity_path.read_text(encoding="utf-8"))
    entities = entity_doc.get("entities")
    if not isinstance(entities, list) or len(entities) != spec.expected_count:
        raise AssertionError(f"{spec.scope}: expected {spec.expected_count} entities, got {len(entities or [])}")

    expected: set[tuple[int, str]] = set()
    for ent in entities:
        eid = ent.get("id")
        name = ent.get("name")
        lat, lon = ent.get("latitude"), ent.get("longitude")
        if type(eid) is not int or eid <= 0 or not isinstance(name, str) or not name.strip():
            raise AssertionError(f"{spec.scope}: invalid entity {ent}")
        if not (isinstance(lat, (int, float)) and isinstance(lon, (int, float))):
            raise AssertionError(f"{spec.scope}: invalid centroid {ent}")
        min_lon, min_lat, max_lon, max_lat = spec.bounds
        if not (min_lon <= lon <= max_lon and min_lat <= lat <= max_lat):
            raise AssertionError(f"{spec.scope}: centroid {(lon, lat)} outside {spec.bounds} for {name}")
        expected.add((eid, name))

    fc = json.loads(geojson_path.read_text(encoding="utf-8"))
    if fc.get("type") != "FeatureCollection" or not isinstance(fc.get("features"), list):
        raise AssertionError(f"{geojson_path}: invalid FeatureCollection")

    actual: set[tuple[int, str]] = set()
    for feat in fc["features"]:
        props = feat.get("properties") or {}
        eid, name = props.get("id"), props.get("name")
        if (eid, name) in actual:
            raise AssertionError(f"{geojson_path}: duplicate {(eid, name)}")
        actual.add((eid, name))
        geom = feat.get("geometry") or {}
        if geom.get("type") not in {"Polygon", "MultiPolygon"} or not geom.get("coordinates"):
            raise AssertionError(f"{geojson_path}: invalid geometry for {name}")
        _validate_coords_in_bounds(geom["coordinates"], name, spec.bounds)

    if actual != expected:
        raise AssertionError(f"{spec.scope}: parity mismatch missing={expected - actual}, extra={actual - expected}")

    return len(actual), geojson_path.stat().st_size


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--validate-only", action="store_true", help="Validate generated files without fetching.")
    parser.add_argument("--cities", help="Comma-separated list of scopes to build/validate.")
    args = parser.parse_args()

    selected = (
        [SPEC_BY_SCOPE[s.strip()] for s in args.cities.split(",") if s.strip()]
        if args.cities
        else list(CITY_SPECS)
    )

    SERVER_DATA_ROOT.mkdir(parents=True, exist_ok=True)
    CLIENT_MAP_QUIZ_DIR.mkdir(parents=True, exist_ok=True)

    for spec in selected:
        if not args.validate_only:
            print(f"Building {spec.scope}...")
            fc, entities = BUILDERS[spec.scope]()
            entity_path = SERVER_DATA_ROOT / f"{spec.scope}.json"
            geojson_path = CLIENT_MAP_QUIZ_DIR / f"{spec.slug}.geojson"
            entity_path.write_text(
                json.dumps({"scope": spec.scope, "entities": entities}, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            geojson_path.write_text(
                json.dumps(fc, ensure_ascii=False, separators=(",", ":")),
                encoding="utf-8",
            )

        count, size = validate_city(spec)
        print(f"OK {spec.slug}.geojson: {count}/{spec.expected_count} features ({size / 1024:.1f} KB)")

    return 0


if __name__ == "__main__":
    sys.exit(main())
