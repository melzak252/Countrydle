#!/usr/bin/env python3
"""Build and validate simplified GeoJSON & multilingual entity JSON files for 14 country region quizzes.

Generates:
  - client/public/map-quiz/<slug>.geojson
  - server/map_quiz/data/<scope>.json

Zero LLM tokens used; draws cleanly from existing Poland GeoJSON and geoBoundaries Open Data.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
import math
from pathlib import Path
import re
import sys
from typing import Any
import unicodedata
import urllib.request

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from build_city_map_quizzes import (  # noqa: E402
    CLIENT_MAP_QUIZ_DIR,
    SERVER_DATA_ROOT,
    _collect_polygons,
    _ring_signed_area_and_centroid,
    clean_geometry,
    compute_centroid,
    fold_text,
)

REGION_CACHE_DIR = Path("/tmp/countrydle-region-raw")
USER_AGENT = "Countrydle-Region-MapQuiz-Builder/1.0 (+https://countrydle.online)"
POLAND_WOJ_PATH = SCRIPT_DIR.parents[1] / "client" / "public" / "wojewodztwa.geojson"


@dataclass(frozen=True)
class RegionBuildSpec:
    scope: str
    slug: str
    iso: str
    adm_level: str
    bounds: tuple[float, float, float, float]
    expected_count: int
    precision: int = 3
    epsilon: float = 0.012
    min_island_area: float = 0.002


REGION_SPECS: tuple[RegionBuildSpec, ...] = (
    RegionBuildSpec("poland_voivodeships", "poland-voivodeships", "POL", "LOCAL", (14.0, 48.9, 24.3, 55.0), 16, precision=4, epsilon=0.004, min_island_area=0.0005),
    RegionBuildSpec("france_regions", "france-regions", "FRA", "ADM1", (-5.5, 41.2, 9.8, 51.2), 13, precision=3, epsilon=0.012, min_island_area=0.001),
    RegionBuildSpec("germany_states", "germany-states", "DEU", "ADM1", (5.7, 47.2, 15.2, 55.2), 16, precision=3, epsilon=0.010, min_island_area=0.0008),
    RegionBuildSpec("italy_regions", "italy-regions", "ITA", "ADM2", (6.5, 35.4, 18.8, 47.2), 20, precision=3, epsilon=0.010, min_island_area=0.0008),
    RegionBuildSpec("spain_regions", "spain-regions", "ESP", "ADM1", (-18.5, 27.5, 4.6, 43.9), 17, precision=3, epsilon=0.012, min_island_area=0.001),
    RegionBuildSpec("ukraine_oblasts", "ukraine-oblasts", "UKR", "ADM1", (22.0, 44.3, 40.3, 52.5), 25, precision=3, epsilon=0.012, min_island_area=0.001),
    RegionBuildSpec("turkey_provinces", "turkey-provinces", "TUR", "ADM1", (25.6, 35.7, 44.9, 42.2), 81, precision=3, epsilon=0.012, min_island_area=0.0008),
    RegionBuildSpec("japan_prefectures", "japan-prefectures", "JPN", "ADM1", (122.5, 23.8, 146.5, 45.8), 47, precision=3, epsilon=0.012, min_island_area=0.0008),
    RegionBuildSpec("canada_provinces", "canada-provinces", "CAN", "ADM1", (-141.5, 41.6, -52.5, 83.5), 13, precision=3, epsilon=0.045, min_island_area=0.02),
    RegionBuildSpec("brazil_states", "brazil-states", "BRA", "ADM1", (-74.2, -33.9, -32.2, 5.4), 27, precision=3, epsilon=0.025, min_island_area=0.005),
    RegionBuildSpec("mexico_states", "mexico-states", "MEX", "ADM1", (-118.6, 14.4, -86.6, 32.8), 32, precision=3, epsilon=0.018, min_island_area=0.002),
    RegionBuildSpec("switzerland_cantons", "switzerland-cantons", "CHE", "ADM1", (5.9, 45.7, 10.6, 47.9), 26, precision=4, epsilon=0.004, min_island_area=0.0003),
    RegionBuildSpec("netherlands_provinces", "netherlands-provinces", "NLD", "ADM1", (3.2, 50.7, 7.3, 53.6), 12, precision=4, epsilon=0.004, min_island_area=0.0005),
    RegionBuildSpec("czechia_regions", "czechia-regions", "CZE", "ADM1", (12.0, 48.5, 18.9, 51.1), 14, precision=4, epsilon=0.005, min_island_area=0.0005),
    RegionBuildSpec("romania_counties", "romania-counties", "ROU", "ADM1", (20.2, 43.5, 29.8, 48.3), 42, precision=3, epsilon=0.010, min_island_area=0.0005),
)
SPEC_BY_SCOPE = {spec.scope: spec for spec in REGION_SPECS}


def _load_geoboundaries(iso: str, adm_level: str) -> dict[str, Any]:
    REGION_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    geo_path = REGION_CACHE_DIR / f"{iso}_{adm_level}.geojson"
    if geo_path.is_file() and geo_path.stat().st_size > 100:
        return json.loads(geo_path.read_text(encoding="utf-8"))
    meta_path = REGION_CACHE_DIR / f"{iso}_{adm_level}_meta.json"
    if not meta_path.is_file():
        meta_url = f"https://www.geoboundaries.org/api/current/gbOpen/{iso}/{adm_level}/"
        meta_raw = urllib.request.urlopen(
            urllib.request.Request(meta_url, headers={"User-Agent": USER_AGENT}),
            timeout=30,
        ).read().decode("utf-8")
        meta_path.write_text(meta_raw, encoding="utf-8")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    geo_raw = urllib.request.urlopen(
        urllib.request.Request(meta["simplifiedGeometryGeoJSON"], headers={"User-Agent": USER_AGENT}),
        timeout=90,
    ).read().decode("utf-8")
    geo_path.write_text(geo_raw, encoding="utf-8")
    return json.loads(geo_raw)


def _clip_polygons_to_bounds(geom: dict[str, Any], bounds: tuple[float, float, float, float]) -> dict[str, Any]:
    min_lon, min_lat, max_lon, max_lat = bounds
    polygons: list[Any] = []
    _collect_polygons(geom, polygons)
    kept = []
    for poly in polygons:
        outer = poly[0]
        _, cx, cy = _ring_signed_area_and_centroid(outer)
        if min_lon <= cx <= max_lon and min_lat <= cy <= max_lat:
            kept.append(poly)
    if not kept:
        kept = polygons
    if len(kept) == 1:
        return {"type": "Polygon", "coordinates": kept[0]}
    return {"type": "MultiPolygon", "coordinates": kept}


def _finalize_region_features(
    spec: RegionBuildSpec,
    rows: list[tuple[str, list[str], dict[str, Any]]],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    rows.sort(key=lambda item: fold_text(item[0]))
    if len(rows) != spec.expected_count:
        raise RuntimeError(f"{spec.scope}: expected {spec.expected_count}, got {len(rows)}: {[r[0] for r in rows[:15]]}")
    features: list[dict[str, Any]] = []
    entities: list[dict[str, Any]] = []
    for idx, (display_name, extra_aliases, raw_geom) in enumerate(rows):
        eid = idx + 1
        bounded = _clip_polygons_to_bounds(raw_geom, spec.bounds)
        cleaned = clean_geometry(bounded, spec.precision, spec.epsilon, spec.min_island_area)
        lat, lon = compute_centroid(cleaned)
        features.append(
            {
                "type": "Feature",
                "id": eid,
                "properties": {"id": eid, "name": display_name},
                "geometry": cleaned,
            }
        )
        seen = {display_name.casefold()}
        aliases: list[str] = []
        for al in extra_aliases:
            clean_al = str(al).strip()
            if clean_al and clean_al.casefold() not in seen:
                seen.add(clean_al.casefold())
                aliases.append(clean_al)
        entities.append(
            {
                "id": eid,
                "name": display_name,
                "aliases": aliases,
                "latitude": lat,
                "longitude": lon,
            }
        )
    return {"type": "FeatureCollection", "features": features}, entities


def build_poland() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["poland_voivodeships"]
    fc = json.loads(POLAND_WOJ_PATH.read_text(encoding="utf-8"))
    meta: dict[str, tuple[str, list[str]]] = {
        "dolnośląskie": ("Dolnośląskie", ["Lower Silesia", "Lower Silesian", "Lower Silesian Voivodeship", "Województwo dolnośląskie"]),
        "kujawsko-pomorskie": ("Kujawsko-Pomorskie", ["Kuyavia-Pomerania", "Kuyavian-Pomeranian", "Kuyavian-Pomeranian Voivodeship", "Województwo kujawsko-pomorskie"]),
        "lubelskie": ("Lubelskie", ["Lublin", "Lublin Voivodeship", "Województwo lubelskie"]),
        "lubuskie": ("Lubuskie", ["Lubusz", "Lubusz Voivodeship", "Województwo lubuskie"]),
        "łódzkie": ("Łódzkie", ["Lodz", "Łódź", "Lodz Voivodeship", "Województwo łódzkie"]),
        "małopolskie": ("Małopolskie", ["Lesser Poland", "Lesser Poland Voivodeship", "Województwo małopolskie"]),
        "mazowieckie": ("Mazowieckie", ["Masovia", "Masovian", "Masovian Voivodeship", "Województwo mazowieckie"]),
        "opolskie": ("Opolskie", ["Opole", "Opole Voivodeship", "Województwo opolskie"]),
        "podkarpackie": ("Podkarpackie", ["Subcarpathia", "Subcarpathian", "Subcarpathian Voivodeship", "Województwo podkarpackie"]),
        "podlaskie": ("Podlaskie", ["Podlachia", "Podlaskie Voivodeship", "Województwo podlaskie"]),
        "pomorskie": ("Pomorskie", ["Pomerania", "Pomeranian", "Pomeranian Voivodeship", "Województwo pomorskie"]),
        "śląskie": ("Śląskie", ["Silesia", "Silesian", "Silesian Voivodeship", "Województwo śląskie"]),
        "świętokrzyskie": ("Świętokrzyskie", ["Holy Cross", "Holy Cross Voivodeship", "Świętokrzyskie Voivodeship", "Województwo świętokrzyskie"]),
        "warmińsko-mazurskie": ("Warmińsko-Mazurskie", ["Warmia-Masuria", "Warmian-Masurian", "Warmian-Masurian Voivodeship", "Województwo warmińsko-mazurskie"]),
        "wielkopolskie": ("Wielkopolskie", ["Greater Poland", "Greater Poland Voivodeship", "Województwo wielkopolskie"]),
        "zachodniopomorskie": ("Zachodniopomorskie", ["West Pomerania", "West Pomeranian", "West Pomeranian Voivodeship", "Województwo zachodniopomorskie"]),
    }
    rows = []
    for feat in fc["features"]:
        raw = str(feat["properties"]["nazwa"]).strip().casefold()
        display, aliases = meta[raw]
        rows.append((display, aliases, feat["geometry"]))
    return _finalize_region_features(spec, rows)


def _build_from_map(
    spec: RegionBuildSpec,
    mapping: dict[str, tuple[str, list[str]]],
    *,
    exclude: set[str] | None = None,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    gj = _load_geoboundaries(spec.iso, spec.adm_level)
    by_norm = {fold_text(k): v for k, v in mapping.items()}
    excluded = {fold_text(x) for x in (exclude or set())}
    rows: list[tuple[str, list[str], dict[str, Any]]] = []
    unmatched: list[str] = []
    for feat in gj["features"]:
        raw = str(feat["properties"].get("shapeName") or "").strip()
        key = fold_text(raw)
        if key in excluded:
            continue
        if key not in by_norm:
            unmatched.append(raw)
            continue
        display, aliases = by_norm[key]
        rows.append((display, [raw, *aliases], feat["geometry"]))
    if unmatched:
        raise RuntimeError(f"{spec.scope}: unmatched geoBoundaries names={unmatched}")
    return _finalize_region_features(spec, rows)


def build_france() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Auvergne-Rhône-Alpes": ("Auvergne-Rhône-Alpes", ["Owernia-Rodan-Alpy"]),
        "Bourgogne-Franche-Comté": ("Bourgogne-Franche-Comté", ["Burgundy-Franche-Comte", "Burgundia-Franche-Comte"]),
        "Bretagne": ("Bretagne", ["Brittany", "Bretania"]),
        "Centre-Val de Loire": ("Centre-Val de Loire", ["Centre", "Region Centralny-Dolina Loary"]),
        "Corse": ("Corse", ["Corsica", "Korsyka"]),
        "Grand Est": ("Grand Est", ["Great East", "Alzacja-Szampania-Ardeny-Lotaryngia"]),
        "Hauts-de-France": ("Hauts-de-France", ["Upper France"]),
        "Île-de-France": ("Île-de-France", ["Ile-de-France", "Paris Region"]),
        "Normandie": ("Normandie", ["Normandy", "Normandia"]),
        "Nouvelle-Aquitaine": ("Nouvelle-Aquitaine", ["New Aquitaine", "Nowa Akwitania"]),
        "Occitanie": ("Occitanie", ["Occitania", "Oksytania"]),
        "Pays de la Loire": ("Pays de la Loire", ["Loire", "Kraj Loary"]),
        "Provence-Alpes-Côte d'Azur": ("Provence-Alpes-Côte d'Azur", ["PACA", "Provence", "Prowansja-Alpy-Lazurowe Wybrzeze"]),
    }
    return _build_from_map(SPEC_BY_SCOPE["france_regions"], m)


def build_germany() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Baden-Württemberg": ("Baden-Württemberg", ["Baden-Wurttemberg", "Badenia-Wirtembergia"]),
        "Bayern": ("Bayern", ["Bavaria", "Bawaria"]),
        "Berlin": ("Berlin", []),
        "Brandenburg": ("Brandenburg", ["Brandenburgia"]),
        "Bremen": ("Bremen", ["Brema"]),
        "Hamburg": ("Hamburg", []),
        "Hessen": ("Hessen", ["Hesse", "Hesja"]),
        "Mecklenburg-Vorpommern": ("Mecklenburg-Vorpommern", ["Mecklenburg-Western Pomerania", "Meklemburgia-Pomorze Przednie"]),
        "Niedersachsen": ("Niedersachsen", ["Lower Saxony", "Dolna Saksonia"]),
        "Nordrhein-Westfalen": ("Nordrhein-Westfalen", ["North Rhine-Westphalia", "NRW", "Nadrenia Polnocna-Westfalia"]),
        "Rheinland-Pfalz": ("Rheinland-Pfalz", ["Rhineland-Palatinate", "Nadrenia-Palatynat"]),
        "Saarland": ("Saarland", ["Saara", "Kraj Saary"]),
        "Sachsen": ("Sachsen", ["Saxony", "Saksonia"]),
        "Sachsen-Anhalt": ("Sachsen-Anhalt", ["Saxony-Anhalt", "Saksonia-Anhalt"]),
        "Schleswig-Holstein": ("Schleswig-Holstein", ["Szlezwik-Holsztyn"]),
        "Thüringen": ("Thüringen", ["Thuringia", "Turyngia"]),
    }
    return _build_from_map(SPEC_BY_SCOPE["germany_states"], m)


def build_italy() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Abruzzo": ("Abruzzo", ["Abruzja"]),
        "Basilicata": ("Basilicata", ["Bazylikata"]),
        "Calabria": ("Calabria", ["Kalabria"]),
        "Campania": ("Campania", ["Kampania"]),
        "Emilia-Romagna": ("Emilia-Romagna", ["Emilia-Romania"]),
        "Friuli Venezia Giulia": ("Friuli Venezia Giulia", ["Friuli-Venezia Giulia", "Friuli-Wenecja Julijska"]),
        "Lazio": ("Lazio", ["Latium", "Lacjum"]),
        "Liguria": ("Liguria", []),
        "Lombardia": ("Lombardia", ["Lombardy", "Lombardia"]),
        "Marche": ("Marche", ["Marchia"]),
        "Molise": ("Molise", []),
        "Piemonte": ("Piemonte", ["Piedmont", "Piemont"]),
        "Puglia": ("Puglia", ["Apulia"]),
        "Sardegna": ("Sardegna", ["Sardinia", "Sardynia"]),
        "Sicilia": ("Sicilia", ["Sicily", "Sycylia"]),
        "Toscana": ("Toscana", ["Tuscany", "Toskania"]),
        "Trentino-Alto Adige": ("Trentino-Alto Adige", ["Trentino-South Tyrol", "South Tyrol", "Trydent-Gorna Adyga"]),
        "Umbria": ("Umbria", []),
        "Valle d'Aosta": ("Valle d'Aosta", ["Aosta Valley", "Vallee d'Aoste", "Dolina Aosty"]),
        "Veneto": ("Veneto", ["Wenecja Euganejska"]),
    }
    return _build_from_map(SPEC_BY_SCOPE["italy_regions"], m)


def build_spain() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Andalucía": ("Andalucía", ["Andalusia", "Andaluzja"]),
        "Aragón": ("Aragón", ["Aragon", "Aragonia"]),
        "Canarias": ("Canarias", ["Canary Islands", "Wyspy Kanaryjskie"]),
        "Cantabria": ("Cantabria", ["Kantabria"]),
        "Castilla y León": ("Castilla y León", ["Castile and Leon", "Kastylia i Leon"]),
        "Castilla-La Mancha": ("Castilla-La Mancha", ["Castile-La Mancha", "Kastylia-La Mancha"]),
        "Cataluña/Catalunya": ("Cataluña", ["Catalonia", "Catalunya", "Katalonia"]),
        "Comunidad Foral de Navarra": ("Navarra", ["Navarre", "Nawarra"]),
        "Comunidad de Madrid": ("Madrid", ["Community of Madrid", "Madryt"]),
        "Comunitat Valenciana": ("Valencia", ["Comunidad Valenciana", "Valencian Community", "Pais Valenciano", "Walencja"]),
        "Extremadura": ("Extremadura", ["Estremadura"]),
        "Galicia": ("Galicia", ["Galicja", "Galiza"]),
        "Illes Balears": ("Islas Baleares", ["Balearic Islands", "Illes Balears", "Baleary"]),
        "La Rioja": ("La Rioja", ["Rioja"]),
        "País Vasco/Euskadi": ("País Vasco", ["Basque Country", "Euskadi", "Kraj Baskow"]),
        "Principado de Asturias": ("Asturias", ["Principality of Asturias", "Asturia"]),
        "Región de Murcia": ("Murcia", ["Region of Murcia", "Murcja"]),
    }
    return _build_from_map(
        SPEC_BY_SCOPE["spain_regions"],
        m,
        exclude={"Ciudad Autónoma de Ceuta", "Ciudad Autónoma de Melilla"},
    )


def build_ukraine() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Autonomous Republic of Crimea": ("Crimea", ["Krym", "Крим", "Respublika Krym"]),
        "Cherkasy Oblast": ("Cherkasy", ["Черкаська", "Czerkasy", "Cherkaska"]),
        "Chernihiv Oblast": ("Chernihiv", ["Чернігівська", "Czernihow", "Chernihivska"]),
        "Chernivtsi Oblast": ("Chernivtsi", ["Чернівецька", "Czerniowce", "Chernivetska"]),
        "Dnipropetrovsk Oblast": ("Dnipropetrovsk", ["Dnipro", "Дніпропетровська", "Dniepropietrowsk"]),
        "Donetsk Oblast": ("Donetsk", ["Донецька", "Donieck", "Donetska"]),
        "Ivano-Frankivsk Oblast": ("Ivano-Frankivsk", ["Івано-Франківська", "Iwano-Frankiwsk", "Stanislawow"]),
        "Kharkiv Oblast": ("Kharkiv", ["Kharkov", "Харківська", "Charkow"]),
        "Kherson Oblast": ("Kherson", ["Херсонська", "Cherson"]),
        "Khmelnytskyi Oblast": ("Khmelnytskyi", ["Хмельницька", "Chmielnicki"]),
        "Kirovohrad Oblast": ("Kirovohrad", ["Kropyvnytskyi", "Кіровоградська", "Kirowohrad"]),
        "Kyiv Oblast": ("Kyiv", ["Kiev", "Kiev Oblast", "Київська", "Kijow"]),
        "Luhansk Oblast": ("Luhansk", ["Lugansk", "Луганська", "Lugansk"]),
        "Lviv Oblast": ("Lviv", ["Lvov", "Львівська", "Lwow"]),
        "Mykolaiv Oblast": ("Mykolaiv", ["Nikolayev", "Миколаївська", "Mikolajow"]),
        "Odessa Oblast": ("Odesa", ["Odessa", "Одеська", "Odessa"]),
        "Poltava Oblast": ("Poltava", ["Полтавська", "Poltawa"]),
        "Rivne Oblast": ("Rivne", ["Rovno", "Рівненська", "Rowne"]),
        "Sumy Oblast": ("Sumy", ["Сумська"]),
        "Ternopil Oblast": ("Ternopil", ["Тернопільська", "Tarnopol"]),
        "Vinnytsia Oblast": ("Vinnytsia", ["Vinnitsa", "Вінницька", "Winnica"]),
        "Volyn Oblast": ("Volyn", ["Волинська", "Wolyn"]),
        "Zakarpattia Oblast": ("Zakarpattia", ["Transcarpathia", "Закарпатська", "Zakarpacie"]),
        "Zaporizhia Oblast": ("Zaporizhzhia", ["Zaporizhia", "Запорізька", "Zaporoze"]),
        "Zhytomyr Oblast": ("Zhytomyr", ["Житомирська", "Zytomierz"]),
    }
    return _build_from_map(SPEC_BY_SCOPE["ukraine_oblasts"], m, exclude={"Kyiv", "Sevastopol"})


def build_turkey() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["turkey_provinces"]
    gj = _load_geoboundaries("TUR", "ADM1")
    extra: dict[str, list[str]] = {
        "afyonkarahisar": ["Afyon"],
        "kahramanmaras": ["Maras", "Kahramanmaraş"],
        "sanliurfa": ["Urfa", "Şanlıurfa"],
        "gaziantep": ["Antep"],
        "mersin": ["Icel", "İçel"],
        "kocaeli": ["Izmit", "İzmit"],
        "sakarya": ["Adapazari", "Adapazarı"],
        "hatay": ["Antakya"],
        "istanbul": ["Constantinople", "Stambul"],
        "izmir": ["Smyrna"],
    }
    rows = []
    for feat in gj["features"]:
        name = str(feat["properties"]["shapeName"]).strip()
        rows.append((name, extra.get(fold_text(name), []), feat["geometry"]))
    return _finalize_region_features(spec, rows)


def build_japan() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    spec = SPEC_BY_SCOPE["japan_prefectures"]
    kanji: dict[str, tuple[str, list[str]]] = {
        "hokkaido": ("Hokkaido", ["Hokkaidō", "北海道"]),
        "aomori": ("Aomori", ["青森県", "青森"]),
        "iwate": ("Iwate", ["岩手県", "岩手"]),
        "miyagi": ("Miyagi", ["宮城県", "宮城"]),
        "akita": ("Akita", ["秋田県", "秋田"]),
        "yamagata": ("Yamagata", ["山形県", "山形"]),
        "fukushima": ("Fukushima", ["福島県", "福島"]),
        "ibaraki": ("Ibaraki", ["茨城県", "茨城"]),
        "tochigi": ("Tochigi", ["栃木県", "栃木"]),
        "gunma": ("Gunma", ["群馬県", "群馬"]),
        "saitama": ("Saitama", ["埼玉県", "埼玉"]),
        "chiba": ("Chiba", ["千葉県", "千葉"]),
        "tokyo": ("Tokyo", ["Tōkyō", "東京都", "東京"]),
        "kanagawa": ("Kanagawa", ["神奈川県", "神奈川"]),
        "niigata": ("Niigata", ["新潟県", "新潟"]),
        "toyama": ("Toyama", ["富山県", "富山"]),
        "ishikawa": ("Ishikawa", ["石川県", "石川"]),
        "fukui": ("Fukui", ["福井県", "福井"]),
        "yamanashi": ("Yamanashi", ["山梨県", "山梨"]),
        "nagano": ("Nagano", ["長野県", "長野"]),
        "gifu": ("Gifu", ["岐阜県", "岐阜"]),
        "shizuoka": ("Shizuoka", ["静岡県", "静岡"]),
        "aichi": ("Aichi", ["愛知県", "愛知"]),
        "mie": ("Mie", ["三重県", "三重"]),
        "shiga": ("Shiga", ["滋賀県", "滋賀"]),
        "kyoto": ("Kyoto", ["Kyōto", "京都府", "京都"]),
        "osaka": ("Osaka", ["Ōsaka", "大阪府", "大阪"]),
        "hyogo": ("Hyogo", ["Hyōgo", "兵庫県", "兵庫"]),
        "nara": ("Nara", ["奈良県", "奈良"]),
        "wakayama": ("Wakayama", ["和歌山県", "和歌山"]),
        "tottori": ("Tottori", ["鳥取県", "鳥取"]),
        "shimane": ("Shimane", ["島根県", "島根"]),
        "okayama": ("Okayama", ["岡山県", "岡山"]),
        "hiroshima": ("Hiroshima", ["広島県", "広島"]),
        "yamaguchi": ("Yamaguchi", ["山口県", "山口"]),
        "tokushima": ("Tokushima", ["徳島県", "徳島"]),
        "kagawa": ("Kagawa", ["香川県", "香川"]),
        "ehime": ("Ehime", ["愛媛県", "愛媛"]),
        "kochi": ("Kochi", ["Kōchi", "高知県", "高知"]),
        "fukuoka": ("Fukuoka", ["福岡県", "福岡"]),
        "saga": ("Saga", ["佐賀県", "佐賀"]),
        "nagasaki": ("Nagasaki", ["長崎県", "長崎"]),
        "kumamoto": ("Kumamoto", ["熊本県", "熊本"]),
        "oita": ("Oita", ["Ōita", "大分県", "大分"]),
        "miyazaki": ("Miyazaki", ["宮崎県", "宮崎"]),
        "kagoshima": ("Kagoshima", ["鹿児島県", "鹿児島"]),
        "okinawa": ("Okinawa", ["沖縄県", "沖縄"]),
    }
    gj = _load_geoboundaries("JPN", "ADM1")
    rows = []
    for feat in gj["features"]:
        raw = str(feat["properties"]["shapeName"]).strip()
        stem = fold_text(re.sub(r"\s+Prefecture$", "", raw, flags=re.I))
        display, aliases = kanji[stem]
        rows.append((display, [raw, *aliases], feat["geometry"]))
    return _finalize_region_features(spec, rows)


def build_canada() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Alberta": ("Alberta", ["AB"]),
        "British Columbia": ("British Columbia", ["BC", "Colombie-Britannique", "Kolumbia Brytyjska"]),
        "Manitoba": ("Manitoba", ["MB"]),
        "New Brunswick": ("New Brunswick", ["NB", "Nouveau-Brunswick", "Nowy Brunszwik"]),
        "Newfoundland and Labrador": ("Newfoundland and Labrador", ["NL", "Terre-Neuve-et-Labrador", "Nowa Fundlandia i Labrador"]),
        "Northwest Territories": ("Northwest Territories", ["NT", "NWT", "Territoires du Nord-Ouest", "Terytoria Polnocno-Zachodnie"]),
        "Nova Scotia": ("Nova Scotia", ["NS", "Nouvelle-Ecosse", "Nowa Szkocja"]),
        "Nunavut": ("Nunavut", ["NU"]),
        "Ontario": ("Ontario", ["ON"]),
        "Prince Edward Island": ("Prince Edward Island", ["PE", "PEI", "Ile-du-Prince-Edouard", "Wyspa Ksiecia Edwarda"]),
        "Quebec": ("Quebec", ["QC", "Québec"]),
        "Saskatchewan": ("Saskatchewan", ["SK"]),
        "Yukon": ("Yukon", ["YT", "Yukon Territory"]),
    }
    return _build_from_map(SPEC_BY_SCOPE["canada_provinces"], m)


def build_brazil() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Acre": ("Acre", ["AC"]),
        "Alagoas": ("Alagoas", ["AL"]),
        "Amapa": ("Amapá", ["Amapa", "AP"]),
        "Amazonas": ("Amazonas", ["AM"]),
        "Bahia": ("Bahia", ["BA"]),
        "Ceara": ("Ceará", ["Ceara", "CE"]),
        "Distrito Federal": ("Distrito Federal", ["DF", "Federal District", "Brasilia", "Brasília"]),
        "Espirito Santo": ("Espírito Santo", ["Espirito Santo", "ES"]),
        "Goias": ("Goiás", ["Goias", "GO"]),
        "Maranhao": ("Maranhão", ["Maranhao", "MA"]),
        "Mato Grosso": ("Mato Grosso", ["MT"]),
        "Mato Grosso do Sul": ("Mato Grosso do Sul", ["MS"]),
        "Minas Gerais": ("Minas Gerais", ["MG"]),
        "Para": ("Pará", ["Para", "PA"]),
        "Paraiba": ("Paraíba", ["Paraiba", "PB"]),
        "Parana": ("Paraná", ["Parana", "PR"]),
        "Pernambuco": ("Pernambuco", ["PE"]),
        "Piaui": ("Piauí", ["Piaui", "PI"]),
        "Rio Granda do Norte": ("Rio Grande do Norte", ["RN"]),
        "Rio Grande do Sul": ("Rio Grande do Sul", ["RS"]),
        "Rio de Jeneiro": ("Rio de Janeiro", ["RJ"]),
        "Rondonia": ("Rondônia", ["Rondonia", "RO"]),
        "Roraima": ("Roraima", ["RR"]),
        "Santa Catarina": ("Santa Catarina", ["SC"]),
        "Sao Paulo": ("São Paulo", ["Sao Paulo", "SP"]),
        "Sergipe": ("Sergipe", ["SE"]),
        "Tocantins": ("Tocantins", ["TO"]),
    }
    return _build_from_map(SPEC_BY_SCOPE["brazil_states"], m)


def build_mexico() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Aguascalientes": ("Aguascalientes", []),
        "Baja California": ("Baja California", ["North Baja California"]),
        "Baja California Sur": ("Baja California Sur", ["South Baja California"]),
        "Campeche": ("Campeche", []),
        "Chiapas": ("Chiapas", []),
        "Chihuahua": ("Chihuahua", []),
        "Coahuila de Zaragoza": ("Coahuila", ["Coahuila de Zaragoza"]),
        "Colima": ("Colima", []),
        "Distrito Federal": ("Ciudad de México", ["Mexico City", "CDMX", "Distrito Federal", "Federal District", "Meksyk"]),
        "Durango": ("Durango", []),
        "Guanajuato": ("Guanajuato", []),
        "Guerrero": ("Guerrero", []),
        "Hidalgo": ("Hidalgo", []),
        "Jalisco": ("Jalisco", []),
        "Mexico": ("Estado de México", ["State of Mexico", "Mexico State", "Mexico", "Edomex"]),
        "Michoacan de Ocampo": ("Michoacán", ["Michoacan de Ocampo"]),
        "Morelos": ("Morelos", []),
        "Nayarit": ("Nayarit", []),
        "Nuevo Leon": ("Nuevo León", ["Nuevo Leon"]),
        "Oaxaca": ("Oaxaca", []),
        "Puebla": ("Puebla", []),
        "Queretaro de Arteaga": ("Querétaro", ["Queretaro de Arteaga"]),
        "Quintana Roo": ("Quintana Roo", []),
        "San Luis Potosi": ("San Luis Potosí", ["San Luis Potosi"]),
        "Sinaloa": ("Sinaloa", []),
        "Sonora": ("Sonora", []),
        "Tabasco": ("Tabasco", []),
        "Tamaulipas": ("Tamaulipas", []),
        "Tlaxcala": ("Tlaxcala", []),
        "Veracruz de Ignacio de la Llave": ("Veracruz", ["Veracruz de Ignacio de la Llave"]),
        "Yucatan": ("Yucatán", ["Yucatan", "Jukatan"]),
        "Zacatecas": ("Zacatecas", []),
    }
    return _build_from_map(SPEC_BY_SCOPE["mexico_states"], m)


def build_switzerland() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Aargau": ("Aargau", ["Argovia", "Argovie", "AG"]),
        "Appenzell Ausserrhoden": ("Appenzell Ausserrhoden", ["Appenzell Outer Rhodes", "AR"]),
        "Appenzell Innerrhoden": ("Appenzell Innerrhoden", ["Appenzell Inner Rhodes", "AI"]),
        "Basel-Landschaft": ("Basel-Landschaft", ["Basel Country", "Basel-Land", "Bale-Campagne", "BL"]),
        "Basel-Stadt": ("Basel-Stadt", ["Basel City", "Bale-Ville", "Bazylea-Miasto", "BS"]),
        "Bern": ("Bern", ["Berne", "Berno", "BE"]),
        "Fribourg": ("Fribourg", ["Freiburg", "Fryburg", "FR"]),
        "Genève": ("Genève", ["Geneva", "Genf", "Ginevra", "Genewa", "GE"]),
        "Glarus": ("Glarus", ["Glaris", "GL"]),
        "Graubünden": ("Graubünden", ["Grisons", "Grigioni", "Gryzonia", "GR"]),
        "Jura": ("Jura", ["JU"]),
        "Luzern": ("Luzern", ["Lucerne", "Lucerna", "LU"]),
        "Neuchâtel": ("Neuchâtel", ["Neuenburg", "NE"]),
        "Nidwalden": ("Nidwalden", ["Nidwald", "NW"]),
        "Obwalden": ("Obwalden", ["Obwald", "OW"]),
        "Schaffhausen": ("Schaffhausen", ["Schaffhouse", "Sciaffusa", "SH"]),
        "Schwyz": ("Schwyz", ["SZ"]),
        "Solothurn": ("Solothurn", ["Soleure", "Soletta", "Solura", "SO"]),
        "St. Gallen": ("St. Gallen", ["Saint Gallen", "Saint-Gall", "San Gallo", "SG"]),
        "Thurgau": ("Thurgau", ["Thurgovia", "Thurgovie", "TG"]),
        "Ticino": ("Ticino", ["Tessin", "TI"]),
        "Uri": ("Uri", ["UR"]),
        "Valais": ("Valais", ["Wallis", "Vallese", "VS"]),
        "Vaud": ("Vaud", ["Waadt", "VD"]),
        "Zug": ("Zug", ["Zoug", "Zugo", "ZG"]),
        "Zürich": ("Zürich", ["Zurich", "Zurych", "Zurigo", "ZH"]),
    }
    return _build_from_map(SPEC_BY_SCOPE["switzerland_cantons"], m)


def build_netherlands() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Drenthe": ("Drenthe", []),
        "Flevoland": ("Flevoland", []),
        "Fryslân": ("Friesland", ["Fryslân", "Fryslan", "Fryzja"]),
        "Gelderland": ("Gelderland", ["Guelders", "Geldria"]),
        "Groningen": ("Groningen", []),
        "Limburg": ("Limburg", ["Limburgia"]),
        "Noord-Brabant": ("Noord-Brabant", ["North Brabant", "Brabancja Polnocna"]),
        "Noord-Holland": ("Noord-Holland", ["North Holland", "Holandia Polnocna"]),
        "Overijssel": ("Overijssel", []),
        "Utrecht": ("Utrecht", []),
        "Zeeland": ("Zeeland", ["Zealand", "Zelandia"]),
        "Zuid-Holland": ("Zuid-Holland", ["South Holland", "Holandia Poludniowa"]),
    }
    return _build_from_map(SPEC_BY_SCOPE["netherlands_provinces"], m)


def build_czechia() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Hlavní město Praha": ("Prague", ["Praha", "Praga", "Hlavni mesto Praha"]),
        "Jihomoravský kraj": ("Jihomoravský", ["South Moravia", "South Moravian", "Kraj poludniowomorawski"]),
        "Jihočeský kraj": ("Jihočeský", ["South Bohemia", "South Bohemian", "Kraj poludniowoczeski"]),
        "Karlovarský kraj": ("Karlovarský", ["Karlovy Vary", "Carlsbad", "Kraj karlowarski"]),
        "Kraj Vysočina": ("Vysočina", ["Highlands", "Wysoczyna"]),
        "Královéhradecký kraj": ("Královéhradecký", ["Hradec Kralove", "Kraj hradecki"]),
        "Liberecký kraj": ("Liberecký", ["Liberec", "Kraj liberecki"]),
        "Moravskoslezský kraj": ("Moravskoslezský", ["Moravian-Silesian", "Kraj morawsko-slaski"]),
        "Olomoucký kraj": ("Olomoucký", ["Olomouc", "Kraj olomuniecki"]),
        "Pardubický kraj": ("Pardubický", ["Pardubice", "Kraj pardubicki"]),
        "Plzeňský kraj": ("Plzeňský", ["Plzen", "Pilsen", "Kraj pilznenski"]),
        "Středočeský kraj": ("Středočeský", ["Central Bohemia", "Central Bohemian", "Kraj srodkowoczeski"]),
        "Zlínský kraj": ("Zlínský", ["Zlin", "Kraj zlinski"]),
        "Ústecký kraj": ("Ústecký", ["Usti nad Labem", "Usti", "Kraj ustecki"]),
    }
    return _build_from_map(SPEC_BY_SCOPE["czechia_regions"], m)


def build_romania() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    m = {
        "Alba": ("Alba", []),
        "Arad": ("Arad", []),
        "Arges": ("Argeș", ["Arges"]),
        "Bacau": ("Bacău", ["Bacau"]),
        "Bihor": ("Bihor", []),
        "Bistrita-Nasaud": ("Bistrița-Năsăud", ["Bistrita-Nasaud", "Bistrita"]),
        "Botosani": ("Botoșani", ["Botosani"]),
        "Braila": ("Brăila", ["Braila", "Braiła"]),
        "Brasov": ("Brașov", ["Brasov", "Braszów"]),
        "Bucuresti": ("Bucharest", ["București", "Bucuresti", "Bukareszt"]),
        "Buzau": ("Buzău", ["Buzau"]),
        "Calarasi": ("Călărași", ["Calarasi"]),
        "Caras-Severin": ("Caraș-Severin", ["Caras-Severin"]),
        "Cluj": ("Cluj", ["Kluż"]),
        "Constanta": ("Constanța", ["Constanta", "Konstanca"]),
        "Covasna": ("Covasna", []),
        "Dambovita": ("Dâmbovița", ["Dambovita"]),
        "Dolj": ("Dolj", []),
        "Galati": ("Galați", ["Galati", "Gałacz"]),
        "Giurgiu": ("Giurgiu", []),
        "Gorj": ("Gorj", []),
        "Harghita": ("Harghita", []),
        "Hunedoara": ("Hunedoara", []),
        "Ialomita": ("Ialomița", ["Ialomita"]),
        "Iasi": ("Iași", ["Iasi", "Jassy"]),
        "Ilfov": ("Ilfov", []),
        "Maramures": ("Maramureș", ["Maramures", "Marmarosz"]),
        "Mehedinti": ("Mehedinți", ["Mehedinti"]),
        "Mures": ("Mureș", ["Mures"]),
        "Neamt": ("Neamț", ["Neamt"]),
        "Olt": ("Olt", []),
        "Prahova": ("Prahova", []),
        "Salaj": ("Sălaj", ["Salaj"]),
        "Satu Mare": ("Satu Mare", []),
        "Sibiu": ("Sibiu", ["Sybin"]),
        "Suceava": ("Suceava", ["Suczawa"]),
        "Teleorman": ("Teleorman", []),
        "Timis": ("Timiș", ["Timis", "Temesz"]),
        "Tulcea": ("Tulcea", ["Tulcza"]),
        "Valcea": ("Vâlcea", ["Valcea"]),
        "Vaslui": ("Vaslui", []),
        "Vrancea": ("Vrancea", []),
    }
    return _build_from_map(SPEC_BY_SCOPE["romania_counties"], m)


BUILDERS = {
    "poland_voivodeships": build_poland,
    "france_regions": build_france,
    "germany_states": build_germany,
    "italy_regions": build_italy,
    "spain_regions": build_spain,
    "ukraine_oblasts": build_ukraine,
    "turkey_provinces": build_turkey,
    "japan_prefectures": build_japan,
    "canada_provinces": build_canada,
    "brazil_states": build_brazil,
    "mexico_states": build_mexico,
    "switzerland_cantons": build_switzerland,
    "netherlands_provinces": build_netherlands,
    "czechia_regions": build_czechia,
    "romania_counties": build_romania,
}


def validate_region(spec: RegionBuildSpec) -> tuple[int, int]:
    entity_path = SERVER_DATA_ROOT / f"{spec.scope}.json"
    geojson_path = CLIENT_MAP_QUIZ_DIR / f"{spec.slug}.geojson"
    entity_doc = json.loads(entity_path.read_text(encoding="utf-8"))
    entities = entity_doc["entities"]
    if len(entities) != spec.expected_count:
        raise AssertionError(f"{spec.scope}: expected {spec.expected_count}, got {len(entities)}")
    expected = {(e["id"], e["name"]) for e in entities}

    fc = json.loads(geojson_path.read_text(encoding="utf-8"))
    actual: set[tuple[int, str]] = set()
    for feat in fc["features"]:
        props = feat["properties"]
        actual.add((props["id"], props["name"]))
        geom = feat["geometry"]
        if geom.get("type") not in {"Polygon", "MultiPolygon"} or not geom.get("coordinates"):
            raise AssertionError(f"{spec.scope}: invalid geom for {props}")
    if actual != expected:
        raise AssertionError(f"{spec.scope}: parity mismatch missing={expected - actual} extra={actual - expected}")
    return len(actual), geojson_path.stat().st_size


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--validate-only", action="store_true")
    parser.add_argument("--regions", help="Comma-separated scopes")
    args = parser.parse_args()

    selected = (
        [SPEC_BY_SCOPE[s.strip()] for s in args.regions.split(",") if s.strip()]
        if args.regions
        else list(REGION_SPECS)
    )
    SERVER_DATA_ROOT.mkdir(parents=True, exist_ok=True)
    CLIENT_MAP_QUIZ_DIR.mkdir(parents=True, exist_ok=True)

    for spec in selected:
        if not args.validate_only:
            print(f"Building {spec.scope}...")
            fc, entities = BUILDERS[spec.scope]()
            (SERVER_DATA_ROOT / f"{spec.scope}.json").write_text(
                json.dumps({"scope": spec.scope, "entities": entities}, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            (CLIENT_MAP_QUIZ_DIR / f"{spec.slug}.geojson").write_text(
                json.dumps(fc, ensure_ascii=False, separators=(",", ":")),
                encoding="utf-8",
            )
        cnt, sz = validate_region(spec)
        print(f"OK {spec.slug}.geojson: {cnt}/{spec.expected_count} features ({sz / 1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
