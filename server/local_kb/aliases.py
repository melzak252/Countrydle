"""Entity, region, water, and partition normalization and alias lookup helpers."""

from __future__ import annotations

import re
import sqlite3
import unicodedata
from typing import Any

from .models import LocalModeConfig


_REGIONAL_DISPLAY = {
    "centrum": "central", "południe": "south", "północ": "north",
    "wschód": "east", "zachód": "west",
    "południowe centrum": "south central", "północne centrum": "north central",
    "zachodnie centrum": "west central", "południowy wschód": "southeast",
    "południowy zachód": "southwest", "północny wschód": "northeast",
    "północny zachód": "northwest",
    "polska centralna": "central Poland", "centralna polska": "central Poland",
    "polska wschodnia": "eastern Poland", "wschodnia polska": "eastern Poland",
    "polska zachodnia": "western Poland", "zachodnia polska": "western Poland",
    "południowa polska": "southern Poland", "północna polska": "northern Poland",
    "południowo-centralna polska": "south-central Poland",
    "południowo-wschodnia polska": "southeastern Poland",
    "południowo-zachodnia polska": "southwestern Poland",
    "północno-centralna polska": "north-central Poland",
    "północno-wschodnia polska": "northeastern Poland",
    "północno-zachodnia polska": "northwestern Poland",
    "zachodnio-centralna polska": "west-central Poland",
    "nadmorska polska": "coastal Poland", "wybrzeże bałtyku": "Baltic coast",
    "zabór austriacki": "Austrian partition", "zabór pruski": "Prussian partition",
    "zabór rosyjski": "Russian partition", "ziemie odzyskane": "Recovered Territories",
    "morze bałtyckie": "Baltic Sea",
}

POLISH_CITY_ALIASES = {
    "warsaw": "Warszawa",
    "cracow": "Kraków",
    "krakow": "Kraków",
    "lodz": "Łódź",
    "wroclaw": "Wrocław",
    "poznan": "Poznań",
    "gdansk": "Gdańsk",
    "szczecin": "Szczecin",
    "bialystok": "Białystok",
    "rzeszow": "Rzeszów",
    "torun": "Toruń",
    "zielona gora": "Zielona Góra",
    "gorzow wielkopolski": "Gorzów Wielkopolski",
}

POLISH_REGION_ALIASES = {
    "lesser poland": "Małopolska",
    "greater poland": "Wielkopolska",
    "silesia": "Śląsk",
    "lower silesia": "Dolny Śląsk",
    "upper silesia": "Górny Śląsk",
    "masovia": "Mazowsze",
    "mazovia": "Mazowsze",
    "pomerania": "Pomorze",
    "western pomerania": "Pomorze Zachodnie",
    "west pomerania": "Pomorze Zachodnie",
    "gdansk pomerania": "Pomorze Gdańskie",
    "masuria": "Mazury",
    "warmia": "Warmia",
    "podlachia": "Podlasie",
    "podlasie": "Podlasie",
    "kuyavia": "Kujawy",
    "galicia": "Galicja",
    "carpathians": "Karpaty",
    "carpathian mountains": "Karpaty",
    "sudetes": "Sudety",
    "sudeten": "Sudety",
    "beskids": "Beskidy",
    "bieszczady mountains": "Bieszczady",
    "tatras": "Tatry",
    "tatra mountains": "Tatry",
    "kashubia": "Kaszuby",
    "holy cross mountains": "Góry Świętokrzyskie",
    "northern poland": "północna Polska",
    "north poland": "północna Polska",
    "north of poland": "północna Polska",
    "northern part of poland": "północna Polska",
    "north part of poland": "północna Polska",
    "southern poland": "południowa Polska",
    "south poland": "południowa Polska",
    "south of poland": "południowa Polska",
    "southern part of poland": "południowa Polska",
    "south part of poland": "południowa Polska",
    "western poland": "zachodnia Polska",
    "west poland": "zachodnia Polska",
    "west of poland": "zachodnia Polska",
    "western part of poland": "zachodnia Polska",
    "west part of poland": "zachodnia Polska",
    "eastern poland": "wschodnia Polska",
    "east poland": "wschodnia Polska",
    "east of poland": "wschodnia Polska",
    "eastern part of poland": "wschodnia Polska",
    "east part of poland": "wschodnia Polska",
    "central poland": "centralna Polska",
    "middle poland": "centralna Polska",
    "middle part of poland": "centralna Polska",
    "central part of poland": "centralna Polska",
    "northwestern poland": "północno-zachodnia Polska",
    "north-western poland": "północno-zachodnia Polska",
    "northwest poland": "północno-zachodnia Polska",
    "north-west poland": "północno-zachodnia Polska",
    "northwestern part of poland": "północno-zachodnia Polska",
    "north-western part of poland": "północno-zachodnia Polska",
    "northeastern poland": "północno-wschodnia Polska",
    "north-eastern poland": "północno-wschodnia Polska",
    "northeast poland": "północno-wschodnia Polska",
    "north-east poland": "północno-wschodnia Polska",
    "northeastern part of poland": "północno-wschodnia Polska",
    "north-eastern part of poland": "północno-wschodnia Polska",
    "southwestern poland": "południowo-zachodnia Polska",
    "south-western poland": "południowo-zachodnia Polska",
    "southwest poland": "południowo-zachodnia Polska",
    "south-west poland": "południowo-zachodnia Polska",
    "southwestern part of poland": "południowo-zachodnia Polska",
    "south-western part of poland": "południowo-zachodnia Polska",
    "southeastern poland": "południowo-wschodnia Polska",
    "south-eastern poland": "południowo-wschodnia Polska",
    "southeast poland": "południowo-wschodnia Polska",
    "south-east poland": "południowo-wschodnia Polska",
    "southeastern part of poland": "południowo-wschodnia Polska",
    "south-eastern part of poland": "południowo-wschodnia Polska",
}

POLISH_HISTORICAL_PARTITION_ALIASES = {
    "congress poland": "Zabór rosyjski",
    "kongresowka": "Zabór rosyjski",
    "krolestwo polskie": "Zabór rosyjski",
    "kingdom of poland": "Zabór rosyjski",
    "krolestwo kongresowe": "Zabór rosyjski",
    "russian partition": "Zabór rosyjski",
    "prussian partition": "Zabór pruski",
    "austrian partition": "Zabór austriacki",
    "recovered territories": "Ziemie Odzyskane",
}

POLISH_NEIGHBORING_COUNTRIES_ALIASES: dict[str, str] = {
    "slovakia": "Słowacja",
    "slowacja": "Słowacja",
    "słowacja": "Słowacja",
    "czech republic": "Czechy",
    "czechia": "Czechy",
    "czechy": "Czechy",
    "germany": "Niemcy",
    "niemcy": "Niemcy",
    "ukraine": "Ukraina",
    "ukraina": "Ukraina",
    "belarus": "Białoruś",
    "bialorus": "Białoruś",
    "białoruś": "Białoruś",
    "lithuania": "Litwa",
    "litwa": "Litwa",
    "russia": "Rosja",
    "rosja": "Rosja",
}

POLISH_RIVER_ALIASES: dict[str, str] = {
    "vistula": "Wisła",
    "vistula river": "Wisła",
    "river vistula": "Wisła",
    "wisla": "Wisła",
    "wisly": "Wisła",
    "wisle": "Wisła",
    "wisłę": "Wisła",
    "wisły": "Wisła",
    "wiśle": "Wisła",
    "wisłą": "Wisła",
    "oder": "Odra",
    "oder river": "Odra",
    "river oder": "Odra",
    "odra": "Odra",
    "odry": "Odra",
    "odrze": "Odra",
    "odrę": "Odra",
    "odrą": "Odra",
}

ENGLISH_COUNTY_ALIASES: dict[str, str] = {
    "county durham": "Durham",
    "east riding": "East Riding of Yorkshire",
    "yorkshire east riding": "East Riding of Yorkshire",
    "london city": "City of London",
    "county of herefordshire": "Herefordshire",
    "tyne & wear": "Tyne and Wear",
    "londyn": "Greater London",
    "kornwalia": "Cornwall",
}

ENGLISH_CITY_ALIASES: dict[str, str] = {
    "newcastle": "Newcastle upon Tyne",
    "newcastle upon tyne": "Newcastle upon Tyne",
    "hull": "Kingston upon Hull",
    "kingston upon hull": "Kingston upon Hull",
    "hove": "Brighton and Hove",
    "brighton and hove": "Brighton and Hove",
    "stoke": "Stoke-on-Trent",
    "stoke on trent": "Stoke-on-Trent",
    "southend": "Southend-on-Sea",
    "southend on sea": "Southend-on-Sea",
    "stratford": "Stratford-upon-Avon",
    "stratford upon avon": "Stratford-upon-Avon",
    "stratford on avon": "Stratford-upon-Avon",
    "leamington": "Royal Leamington Spa",
    "leamington spa": "Royal Leamington Spa",
    "royal leamington spa": "Royal Leamington Spa",
    "barrow": "Barrow-in-Furness",
    "barrow in furness": "Barrow-in-Furness",
    "stockton": "Stockton-on-Tees",
    "stockton on tees": "Stockton-on-Tees",
    "burton": "Burton upon Trent",
    "burton upon trent": "Burton upon Trent",
    "burton on trent": "Burton upon Trent",
    "berwick": "Berwick-upon-Tweed",
    "berwick upon tweed": "Berwick-upon-Tweed",
    "berwick on tweed": "Berwick-upon-Tweed",
    "newark": "Newark-on-Trent",
    "newark on trent": "Newark-on-Trent",
    "ross on wye": "Ross-on-Wye",
    "weston": "Weston-super-Mare",
    "weston super mare": "Weston-super-Mare",
    "royal tunbridge wells": "Tunbridge Wells",
    "st albans": "St Albans",
    "st austell": "St Austell",
    "st helens": "St Helens",
    "bury st edmunds": "Bury St Edmunds",
    "londyn": "London",
}

UK_NEIGHBORING_COUNTRIES_ALIASES: dict[str, str] = {
    "scotland": "Scotland",
    "szkocja": "Scotland",
    "wales": "Wales",
    "walia": "Wales",
}


def norm(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "").strip()).casefold()


def fold_polish(value: Any) -> str:
    text = norm(value).replace("ł", "l")
    return "".join(ch for ch in unicodedata.normalize("NFKD", text) if not unicodedata.combining(ch))


def text_value(value: Any) -> str:
    if isinstance(value, list):
        return " ".join(str(v) for v in value)
    return str(value or "")


def _resolve_english_county_alias(value: Any) -> Any:
    if isinstance(value, str):
        return ENGLISH_COUNTY_ALIASES.get(norm(value), value)
    return value


def _resolve_english_city_alias(value: Any) -> Any:
    if isinstance(value, str):
        cleaned = value.casefold()
        cleaned = re.sub(r"[\-\u2010-\u2015]+", " ", cleaned)
        cleaned = cleaned.replace("&", " and ")
        cleaned = re.sub(r"\bsaint\b|\bst\.", "st", cleaned)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        return ENGLISH_CITY_ALIASES.get(cleaned, value)
    return value


def _canonical_us_region(value: Any) -> Any:
    """Canonicalize a spelling alias, not a different regional category."""
    if isinstance(value, str) and re.fullmatch(r"north[\s\-\u2010-\u2015]*east", value.strip(), re.I):
        return "Northeast"
    return value


def is_self_reference(value: Any, row: sqlite3.Row, config: LocalModeConfig) -> bool:
    if value is None:
        return False
    value_norm = norm(value)
    target_norm = norm(row[config.name_column])
    return value_norm == target_norm or value_norm in {
        "itself",
        "it self",
        "same state",
        "same entity",
        "self",
        "samym soba",
        "samym sobą",
        "sobą",
        "soba",
    }
