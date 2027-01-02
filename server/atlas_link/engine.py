"""Deterministic 4-tier clue engine and HMAC token helpers for Atlas Link."""

from __future__ import annotations

import base64
from dataclasses import dataclass
import hashlib
import hmac
import json
import math
import os
from pathlib import Path
import sqlite3
import unicodedata
from typing import Literal, Optional, Sequence

from country_eligibility import is_country_eligible
from flagdle.utils import get_country_iso2
from schemas.atlas_link import (
    AtlasLinkCategory,
    AtlasLinkCategorySlot,
    AtlasLinkClue,
    AtlasLinkCountryOption,
    AtlasLinkDifficulty,
    AtlasLinkGuessRecord,
    AtlasLinkHeat,
    AtlasLinkRarity,
    AtlasLinkRevealStep,
    AtlasLinkTargetCountry,
    AtlasLinkTier,
)

_APP_DIR = Path(__file__).resolve().parent
_DATA_DIR = (
    _APP_DIR.parent / "data"
    if (_APP_DIR.parent / "data").exists()
    else _APP_DIR.parents[1] / "data"
)
DEFAULT_DB_PATH = _DATA_DIR / "country_facts.sqlite"

MAX_CLICKS = 8
SECRET_KEY = os.getenv("SECRET_KEY", "fallback_countrydle_secret")

CATEGORY_SLOTS: tuple[tuple[AtlasLinkCategory, str], ...] = (
    ("region", "Region"),
    ("language", "Language"),
    ("religion", "Religion"),
    ("water", "Water"),
    ("history", "History / Org"),
    ("currency", "Currency / Gov"),
    ("flag", "Flag"),
    ("geo", "Border / Geo"),
)

SUBREGION_CANON: dict[str, str] = {
    "Western Africa": "West Africa",
    "Eastern Africa": "East Africa",
    "Iberian Peninsula": "Iberia",
    "Middle Africa": "Central Africa",
    "South-Eastern Asia": "Southeast Asia",
    "Southeastern Asia": "Southeast Asia",
    "Southern Asia": "South Asia",
}

EXCLUDED_SUBREGIONS: frozenset[str] = frozenset(
    {
        "Mediterranean",
        "Transcaucasia",
        "GCC",
        "South America",
    }
)

PROGRESSIVE_EXCLUDED_FEATURES: frozenset[str] = frozenset(
    {
        "hemi:Northern",
        "hemi:Eastern",
        "hemi:Southern",
        "hemi:Western",
        "gov:Republic",
        "drive:right",
    }
)
STRUCTURAL_OPENER_FEATURES: frozenset[str] = PROGRESSIVE_EXCLUDED_FEATURES
SIGNATURE_FEATURE_PREFIXES: frozenset[str] = frozenset(
    {
        "river",
        "mtn",
        "desert",
        "hist",
        "power",
        "script",
        "sport",
        "culture",
        "union",
        "nature",
    }
)
# Crop clues are fallback options, with at most one per game.
CROP_FEATURES: frozenset[str] = frozenset({"agri:rice", "agri:wheat"})
HARD_MODE_EXCLUDED_FEATURES: frozenset[str] = frozenset(
    {
        # Sports & pop-culture trivia (hard to deduce without highlights)
        "sport:summer_olympics",
        "sport:winter_olympics",
        "sport:world_cup_winner",
        "sport:no_olympic_medal",
        "sport:f1_gp",
        "culture:eurovision",
        # Space & niche historical lists
        "power:citizen_in_space",
        "power:orbital_launch",
        "hist:silk_road",
        # Wildlife ranges
        "nature:penguins",
        "nature:tigers",
        "nature:elephants",
        "nature:monkeys",
        # Crop lists depend on a production cutoff players cannot see
        "agri:rice",
        "agri:wheat",
        # Encyclopedia geography & detail flag emblems
        "geo:capital_not_largest",
        "geo:multi_timezone",
        "geo:peak_4000m",
        "flag_symbol:weapon",
        "flag_symbol:animal",
    }
)
CURATED_WATER_BODIES: dict[str, tuple[str, ...]] = {
    "Arctic Ocean": (
        "Canada",
        "Denmark",
        "Iceland",
        "Norway",
        "Russia",
        "United States",
    ),
}
CHRISTIAN_RELIGIONS: frozenset[str] = frozenset(
    {"Catholic", "Protestant", "Orthodox", "Christianity"}
)

# Normal, guess 5 onwards with at most 20 countries left: the share of them a clue
# should keep (low, high, preferred).
NORMAL_LATE_WINDOW: tuple[float, float, float] = (0.45, 0.70, 0.575)

EXCLUDED_COUNTRY_FEATURES: set[tuple[str, str]] = {
    ("Qatar", "org:OPEC"),
    # Expelled in March 2022; the KB still lists it.
    ("Russia", "org:Council of Europe"),
    ("Pakistan", "subregion:Central Asia"),
    ("Bahamas", "subregion:North America"),
    ("Italy", "subregion:Western Europe"),
}

EXCLUDED_RIVERS: frozenset[str] = frozenset(
    {
        "Colorado",
        "San Juan",
        "Negro",
        "Congo",
        "Blue Nile",
        "White Nile",
    }
)

CURATED_MAJOR_RIVERS: dict[str, tuple[str, ...]] = {
    "Danube": (
        "Germany", "Austria", "Slovakia", "Hungary", "Croatia",
        "Serbia", "Romania", "Bulgaria", "Moldova", "Ukraine",
    ),
    "Rhine": (
        "Switzerland", "Liechtenstein", "Austria", "Germany", "France", "Netherlands",
    ),
    "Mekong": (
        "China", "Myanmar", "Laos", "Thailand", "Cambodia", "Vietnam",
    ),
    "Zambezi": (
        "Zambia", "Angola", "Namibia", "Botswana", "Zimbabwe", "Mozambique",
    ),
    "Nile": (
        "Egypt", "Sudan", "South Sudan", "Uganda", "Ethiopia",
    ),
    "Niger": (
        "Guinea", "Mali", "Niger", "Benin", "Nigeria",
    ),
    "Tisza": (
        "Ukraine", "Romania", "Slovakia", "Hungary", "Serbia",
    ),
    "Drava": (
        "Italy", "Austria", "Slovenia", "Croatia", "Hungary",
    ),
    "Sava": (
        "Slovenia", "Croatia", "Bosnia and Herzegovina", "Serbia",
    ),
    "Senegal": (
        "Guinea", "Mali", "Senegal", "Mauritania",
    ),
    "Limpopo": (
        "South Africa", "Botswana", "Zimbabwe", "Mozambique",
    ),
    "Amazon": (
        "Brazil", "Peru", "Colombia",
    ),
    "Dnieper": (
        "Russia", "Belarus", "Ukraine",
    ),
    "Brahmaputra": (
        "China", "India", "Bangladesh",
    ),
    "Indus": (
        "China", "India", "Pakistan",
    ),
    "Tigris": (
        "Turkey", "Syria", "Iraq",
    ),
    "Euphrates": (
        "Turkey", "Syria", "Iraq",
    ),
    "Oder": (
        "Czech Republic", "Poland", "Germany",
    ),
    "Paraná": (
        "Brazil", "Paraguay", "Argentina",
    ),
    "Uruguay": (
        "Brazil", "Argentina", "Uruguay",
    ),
    "Orange": (
        "Lesotho", "South Africa", "Namibia",
    ),
}

FAMOUS_ORGS: dict[str, str] = {
    "EU": "EU",
    "NATO": "NATO",
    "G7": "G7",
    "G20": "G20",
    "BRICS": "BRICS",
    "ASEAN": "ASEAN",
    "OPEC": "OPEC",
    "Arab League": "Arab League",
    "AU": "African Union",
    "Commonwealth": "Commonwealth",
    "C": "Commonwealth",
    "OECD": "OECD",
    "Mercosur": "Mercosur",
    "MERCOSUR": "Mercosur",
    "EFTA": "EFTA",
    "UN Security Council": "UN Security Council",
    "GCC": "GCC",
    "Schengen": "Schengen",
    "EMU": "Eurozone",
    "Council of Europe": "Council of Europe",
    "OIC": "OIC (Islamic Cooperation)",
}

SIMPLE_FLAG_COLORS: frozenset[str] = frozenset(
    {"red", "white", "blue", "green", "yellow", "black", "orange"}
)
SIMPLE_FLAG_SYMBOLS: frozenset[str] = frozenset(
    {"star", "cross", "crescent", "union_jack", "coat_of_arms"}
)
PROGRESSIVE_UNIFIED_EXCLUDED_FLAGS: frozenset[str] = frozenset(
    {"flag_color:red", "flag_color:white"}
)

CURATED_FEATURE_GROUPS: tuple[
    tuple[str, AtlasLinkCategory, str, str, tuple[str, ...]], ...
] = (
    # Historical (unambiguous sides & iconic empires)
    (
        "hist:ww2_allies",
        "history",
        "WWII Allied Power",
        "WWII Allies",
        (
            "United States", "United Kingdom", "France", "Poland", "Canada",
            "Australia", "New Zealand", "China", "Netherlands", "Belgium",
            "Norway", "Greece", "Brazil", "Mexico", "South Africa", "India",
            "Russia", "Ukraine", "Belarus",
        ),
    ),
    (
        "hist:ww2_axis",
        "history",
        "WWII Axis Power",
        "WWII Axis",
        ("Germany", "Japan", "Italy"),
    ),
    (
        "hist:ww2_neutral",
        "history",
        "WWII Neutral (Europe)",
        "WWII Neutral",
        ("Switzerland", "Sweden", "Spain", "Portugal", "Ireland"),
    ),
    (
        "hist:roman_empire",
        "history",
        "Former Roman Empire",
        "Roman Empire",
        (
            "Italy", "France", "Spain", "Portugal", "United Kingdom", "Belgium",
            "Netherlands", "Luxembourg", "Switzerland", "Austria", "Germany",
            "Greece", "Turkey", "Egypt", "Tunisia", "Morocco", "Algeria",
            "Libya", "Israel", "Palestine", "Jordan", "Lebanon", "Syria",
            "Croatia", "Serbia", "Slovenia", "Bosnia and Herzegovina",
            "Montenegro", "Albania", "North Macedonia", "Bulgaria", "Romania",
            "Hungary", "Cyprus", "Malta", "San Marino", "Vatican City",
            "Andorra", "Monaco",
        ),
    ),
    (
        "hist:mongol_empire",
        "history",
        "Former Mongol Empire",
        "Mongol Empire",
        (
            "Mongolia", "China", "Russia", "Kazakhstan", "Uzbekistan",
            "Turkmenistan", "Kyrgyzstan", "Tajikistan", "Iran", "Iraq",
            "Afghanistan", "Azerbaijan", "Armenia", "Georgia", "Ukraine",
            "Belarus", "South Korea", "North Korea", "Turkey",
        ),
    ),
    (
        "hist:polish_lithuanian",
        "history",
        "Former Polish-Lithuanian Commonwealth",
        "Polish-Lithuanian",
        ("Poland", "Lithuania", "Belarus", "Ukraine", "Latvia"),
    ),
    (
        "hist:dutch_empire",
        "history",
        "Former Dutch Empire",
        "Dutch Empire",
        ("Netherlands", "Indonesia", "Suriname", "South Africa", "Sri Lanka", "Guyana"),
    ),
    # Physical geography (mountain ranges, deserts, iconic lines & belts)
    (
        "mtn:himalayas",
        "geo",
        "Mountains: Himalayas",
        "Himalayas",
        ("Nepal", "Bhutan", "India", "China", "Pakistan"),
    ),
    (
        "mtn:alps",
        "geo",
        "Mountains: Alps",
        "Alps",
        ("Switzerland", "Austria", "France", "Italy", "Germany", "Slovenia", "Liechtenstein", "Monaco"),
    ),
    (
        "mtn:andes",
        "geo",
        "Mountains: Andes",
        "Andes",
        ("Chile", "Argentina", "Peru", "Bolivia", "Ecuador", "Colombia", "Venezuela"),
    ),
    (
        "mtn:carpathians",
        "geo",
        "Mountains: Carpathians",
        "Carpathians",
        ("Poland", "Slovakia", "Ukraine", "Romania", "Hungary", "Czech Republic", "Serbia"),
    ),
    (
        "mtn:pyrenees",
        "geo",
        "Mountains: Pyrenees",
        "Pyrenees",
        ("Spain", "France", "Andorra"),
    ),
    (
        "desert:sahara",
        "geo",
        "Desert: Sahara",
        "Sahara",
        ("Algeria", "Chad", "Egypt", "Libya", "Mali", "Mauritania", "Morocco", "Niger", "Sudan", "Tunisia"),
    ),
    (
        "desert:arabian",
        "geo",
        "Desert: Arabian Desert",
        "Arabian Desert",
        ("Saudi Arabia", "Yemen", "Oman", "United Arab Emirates", "Qatar", "Kuwait", "Jordan", "Iraq"),
    ),
    (
        "desert:kalahari",
        "geo",
        "Desert: Kalahari",
        "Kalahari",
        ("Botswana", "Namibia", "South Africa"),
    ),
    (
        "geo:equator",
        "geo",
        "Crosses the Equator",
        "Equator",
        (
            "Ecuador", "Colombia", "Brazil", "Gabon", "Republic of the Congo",
            "Democratic Republic of the Congo", "Uganda", "Kenya", "Somalia",
            "Maldives", "Indonesia", "Kiribati", "Sao Tome and Principe",
        ),
    ),
    (
        "geo:arctic_circle",
        "geo",
        "Crosses the Arctic Circle",
        "Arctic Circle",
        ("Norway", "Sweden", "Finland", "Russia", "United States", "Canada", "Denmark", "Iceland"),
    ),
    (
        "geo:ring_of_fire",
        "geo",
        "Pacific Ring of Fire",
        "Ring of Fire",
        (
            "Japan", "Indonesia", "Philippines", "Chile", "Peru", "Mexico",
            "United States", "Canada", "New Zealand", "Papua New Guinea",
            "Guatemala", "Ecuador", "Colombia", "Russia", "Tonga", "Vanuatu",
            "Fiji", "Samoa", "Solomon Islands", "Costa Rica", "El Salvador",
            "Nicaragua", "Panama",
        ),
    ),
    # Science & power
    (
        "power:nuclear",
        "history",
        "Nuclear-armed state",
        "Nuclear power",
        ("United States", "Russia", "China", "United Kingdom", "France", "India", "Pakistan", "North Korea", "Israel"),
    ),
    (
        "power:orbital_launch",
        "history",
        "Orbital space-launch capability",
        "Space-faring",
        ("United States", "Russia", "China", "France", "Japan", "India", "Israel", "Iran", "South Korea", "North Korea"),
    ),
    # Writing scripts
    (
        "script:cyrillic",
        "language",
        "Uses Cyrillic script",
        "Cyrillic",
        (
            "Russia", "Ukraine", "Belarus", "Bulgaria", "Serbia",
            "North Macedonia", "Montenegro", "Bosnia and Herzegovina",
            "Kazakhstan", "Kyrgyzstan", "Mongolia", "Tajikistan",
        ),
    ),
    (
        "script:arabic",
        "language",
        "Uses Arabic script",
        "Arabic script",
        (
            "Saudi Arabia", "Egypt", "Iraq", "Syria", "Jordan", "Lebanon",
            "Palestine", "Yemen", "Oman", "United Arab Emirates", "Qatar",
            "Bahrain", "Kuwait", "Libya", "Tunisia", "Algeria", "Morocco",
            "Sudan", "Iran", "Afghanistan", "Pakistan", "Mauritania",
        ),
    ),
    # World events & sports
    (
        "sport:summer_olympics",
        "history",
        "Hosted the Summer Olympics",
        "Summer Olympics",
        (
            "Greece", "France", "United States", "United Kingdom", "Sweden",
            "Belgium", "Netherlands", "Germany", "Finland", "Australia",
            "Italy", "Japan", "Mexico", "Canada", "Russia", "South Korea",
            "Spain", "China", "Brazil",
        ),
    ),
    (
        "sport:winter_olympics",
        "history",
        "Hosted the Winter Olympics",
        "Winter Olympics",
        (
            "France", "Switzerland", "United States", "Germany", "Norway",
            "Italy", "Austria", "Japan", "Canada", "Russia", "South Korea",
            "China", "Bosnia and Herzegovina",
        ),
    ),
    (
        "sport:world_cup_winner",
        "history",
        "FIFA World Cup champion",
        "World Cup winner",
        ("Brazil", "Germany", "Italy", "Argentina", "France", "Uruguay", "United Kingdom", "Spain"),
    ),
    (
        "culture:eurovision",
        "history",
        "Eurovision participant",
        "Eurovision",
        (
            "Albania", "Armenia", "Australia", "Austria", "Azerbaijan",
            "Belgium", "Croatia", "Cyprus", "Czech Republic", "Denmark",
            "Estonia", "Finland", "France", "Georgia", "Germany", "Greece",
            "Iceland", "Ireland", "Israel", "Italy", "Latvia", "Lithuania",
            "Luxembourg", "Malta", "Moldova", "Montenegro", "Netherlands",
            "Norway", "Poland", "Portugal", "San Marino", "Serbia", "Slovenia",
            "Spain", "Sweden", "Switzerland", "Ukraine", "United Kingdom",
        ),
    ),
    # Boosters for hardest regions (Asia, Middle East, Central America, tropics)
    (
        "hist:silk_road",
        "history",
        "Historic Silk Road route",
        "Silk Road",
        (
            "China", "Kazakhstan", "Kyrgyzstan", "Uzbekistan", "Turkmenistan",
            "Tajikistan", "Afghanistan", "Iran", "Iraq", "Syria", "Turkey",
            "Azerbaijan", "Georgia", "India",
        ),
    ),
    (
        "hist:persian_empire",
        "history",
        "Former Persian Empire",
        "Persian Empire",
        (
            "Iran", "Iraq", "Turkey", "Egypt", "Syria", "Lebanon", "Jordan",
            "Palestine", "Afghanistan", "Pakistan", "Turkmenistan", "Uzbekistan",
            "Tajikistan", "Azerbaijan", "Armenia", "Georgia", "Greece",
            "Bulgaria", "Cyprus",
        ),
    ),
    (
        "hist:maya_civilization",
        "history",
        "Ancient Maya civilization",
        "Ancient Maya",
        ("Mexico", "Guatemala", "Belize", "Honduras", "El Salvador"),
    ),
    (
        "geo:tropic_of_cancer",
        "geo",
        "Crosses the Tropic of Cancer",
        "Tropic of Cancer",
        (
            "Mexico", "Bahamas", "Egypt", "Libya", "Niger", "Algeria", "Mali",
            "Mauritania", "Saudi Arabia", "United Arab Emirates", "Oman",
            "India", "Bangladesh", "Myanmar", "China", "Taiwan",
        ),
    ),
    (
        "geo:tropic_of_capricorn",
        "geo",
        "Crosses the Tropic of Capricorn",
        "Tropic of Capricorn",
        (
            "Chile", "Argentina", "Paraguay", "Brazil", "Namibia", "Botswana",
            "South Africa", "Mozambique", "Madagascar", "Australia",
        ),
    ),
    (
        "geo:prime_meridian",
        "geo",
        "Crosses the Prime Meridian",
        "Prime Meridian",
        (
            "United Kingdom", "France", "Spain", "Algeria", "Mali",
            "Burkina Faso", "Togo", "Ghana",
        ),
    ),
    (
        "geo:borders_one_country",
        "geo",
        "Borders only 1 country",
        "1 land border",
        (
            "Portugal", "Ireland", "Monaco", "San Marino", "Vatican City",
            "Lesotho", "Gambia", "Qatar", "Brunei", "South Korea",
            "East Timor", "Papua New Guinea", "Haiti", "Dominican Republic",
        ),
    ),
    (
        "geo:imperial_system",
        "geo",
        "Uses customary units alongside or instead of metric",
        "Customary units",
        ("United States", "Liberia", "Myanmar"),
    ),
    (
        "geo:capital_not_largest",
        "geo",
        "Capital is not the largest city",
        "Capital ≠ largest",
        (
            "Australia", "Belize", "Benin", "Bolivia", "Brazil", "Burundi",
            "Cameroon", "Canada", "China", "Ecuador", "Equatorial Guinea",
            "Gambia", "India", "Israel", "Ivory Coast", "Kazakhstan",
            "Liechtenstein", "Federated States of Micronesia", "Malta",
            "Morocco", "Myanmar", "Nauru", "New Zealand", "Nigeria",
            "Pakistan", "Palau", "Palestine", "Philippines", "San Marino",
            "South Africa", "Sri Lanka", "Switzerland", "Taiwan", "Tanzania",
            "Trinidad and Tobago", "Turkey", "United Arab Emirates",
            "United States", "Vietnam",
        ),
    ),
    (
        "geo:multi_timezone",
        "geo",
        "Spans multiple time zones",
        "Multi-timezone",
        (
            "France", "Russia", "United States", "Australia", "United Kingdom",
            "Canada", "New Zealand", "Brazil", "Denmark", "Mexico", "Chile",
            "Indonesia", "Kiribati", "Democratic Republic of the Congo",
            "Ecuador", "Federated States of Micronesia", "Netherlands",
            "Mongolia", "Papua New Guinea", "Portugal", "South Africa", "Spain",
        ),
    ),
    (
        "geo:peak_4000m",
        "geo",
        "Has a peak over 4,000 m",
        "4,000m+ peak",
        (
            "Nepal", "China", "Pakistan", "India", "Bhutan", "Tajikistan",
            "Afghanistan", "Kyrgyzstan", "Kazakhstan", "Argentina", "Chile",
            "Peru", "Bolivia", "Ecuador", "United States", "Canada", "Tanzania",
            "Myanmar", "Colombia", "Russia", "Mexico", "Iran", "Georgia",
            "Kenya", "Turkey", "Uganda", "Democratic Republic of the Congo",
            "Venezuela", "Indonesia", "Italy", "France", "Uzbekistan",
            "Switzerland", "Ethiopia", "Papua New Guinea", "Rwanda",
            "Azerbaijan", "Mongolia", "Guatemala", "Morocco", "Malaysia",
            "Armenia", "Cameroon",
        ),
    ),
    (
        "power:citizen_in_space",
        "history",
        "Sent a citizen to space",
        "Citizen in space",
        (
            "Russia", "United States", "Czech Republic", "Poland", "Germany",
            "Bulgaria", "Hungary", "Vietnam", "Cuba", "Mongolia", "Romania",
            "France", "India", "Canada", "Saudi Arabia", "Netherlands",
            "Mexico", "Syria", "Afghanistan", "Japan", "United Kingdom",
            "Austria", "Belgium", "Italy", "Switzerland", "Ukraine", "Spain",
            "Slovakia", "South Africa", "Israel", "China", "Brazil", "Iran",
            "Sweden", "Malaysia", "South Korea", "Denmark", "Kazakhstan",
            "United Arab Emirates", "Australia", "Portugal", "Egypt",
            "Antigua and Barbuda", "Pakistan", "Turkey", "Norway", "Belarus",
            "Malta", "Saint Kitts and Nevis", "Bahamas", "Panama",
            "New Zealand", "Nigeria",
        ),
    ),
    (
        "sport:no_olympic_medal",
        "history",
        "Never won an Olympic medal",
        "0 Olympic medals",
        (
            "Andorra", "Angola", "Antigua and Barbuda", "Bangladesh", "Belize",
            "Benin", "Bhutan", "Bolivia", "Bosnia and Herzegovina", "Brunei",
            "Cambodia", "Central African Republic", "Chad", "Comoros",
            "Republic of the Congo", "Democratic Republic of the Congo",
            "El Salvador", "Eswatini", "Equatorial Guinea", "Gambia", "Guinea",
            "Guinea-Bissau", "Honduras", "Kiribati", "Laos", "Lesotho",
            "Liberia", "Libya", "Madagascar", "Malawi", "Maldives", "Mali",
            "Malta", "Marshall Islands", "Mauritania",
            "Federated States of Micronesia", "Monaco", "Myanmar", "Nauru",
            "Nepal", "Nicaragua", "Oman", "Palau", "Palestine",
            "Papua New Guinea", "Rwanda", "Saint Kitts and Nevis",
            "Saint Vincent and the Grenadines", "Sao Tome and Principe",
            "Seychelles", "Sierra Leone", "Solomon Islands", "Somalia",
            "South Sudan", "East Timor", "Tuvalu", "Vanuatu", "Vatican City",
            "Yemen",
        ),
    ),
    (
        "sport:f1_gp",
        "history",
        "Hosted a Formula 1 Grand Prix",
        "F1 host",
        (
            "Argentina", "Australia", "Austria", "Azerbaijan", "Bahrain",
            "Belgium", "Brazil", "Canada", "China", "France", "Germany",
            "Hungary", "India", "Italy", "Japan", "Malaysia", "Mexico",
            "Monaco", "Morocco", "Netherlands", "Portugal", "Qatar", "Russia",
            "Saudi Arabia", "Singapore", "South Africa", "South Korea", "Spain",
            "Sweden", "Switzerland", "Turkey", "United Arab Emirates",
            "United Kingdom", "United States",
        ),
    ),
    (
        "nature:penguins",
        "geo",
        "Home to native wild penguins",
        "Wild penguins",
        (
            "Argentina", "Chile", "Peru", "Ecuador", "South Africa", "Namibia",
            "Australia", "New Zealand",
        ),
    ),
    (
        "nature:tigers",
        "geo",
        "Wild tiger range country",
        "Wild tigers",
        (
            "India", "Russia", "China", "Indonesia", "Thailand", "Malaysia",
            "Nepal", "Bhutan", "Bangladesh", "Myanmar",
        ),
    ),
    (
        "nature:elephants",
        "geo",
        "Wild elephant range country",
        "Wild elephants",
        (
            "Angola", "Benin", "Botswana", "Burkina Faso", "Cameroon",
            "Central African Republic", "Chad", "Republic of the Congo",
            "Ivory Coast", "Democratic Republic of the Congo",
            "Equatorial Guinea", "Eritrea", "Eswatini", "Ethiopia", "Gabon",
            "Ghana", "Guinea", "Guinea-Bissau", "Kenya", "Liberia", "Malawi",
            "Mali", "Mozambique", "Namibia", "Niger", "Nigeria", "Rwanda",
            "Senegal", "Sierra Leone", "Somalia", "South Africa", "South Sudan",
            "Sudan", "Tanzania", "Togo", "Uganda", "Zambia", "Zimbabwe",
            "Bangladesh", "Bhutan", "Cambodia", "China", "India", "Indonesia",
            "Laos", "Malaysia", "Myanmar", "Nepal", "Sri Lanka", "Thailand",
            "Vietnam",
        ),
    ),
    # Smithsonian GVP Volcanoes of the World (checked 2027-01-02): confirmed
    # eruption since 1800 on land. Border volcanoes count for each named country;
    # separate overseas territories do not. Norway (Jan Mayen) and South Africa
    # (Marion Island) are left out: they only qualify via remote islands.
    (
        "geo:volcano_since_1800",
        "geo",
        "Has a volcano that erupted since 1800",
        "Volcano since 1800",
        (
            "Argentina", "Bolivia", "Cameroon", "Canada", "Cape Verde",
            "Chile", "China", "Colombia", "Comoros", "Costa Rica",
            "Democratic Republic of the Congo", "Djibouti", "Dominica",
            "Ecuador", "El Salvador", "Equatorial Guinea", "Eritrea",
            "Ethiopia", "France", "Greece", "Guatemala", "Iceland", "India",
            "Indonesia", "Italy", "Japan", "Kenya", "Mexico", "New Zealand",
            "Nicaragua", "North Korea", "Papua New Guinea", "Peru",
            "Philippines", "Portugal", "Russia",
            "Saint Vincent and the Grenadines", "Samoa", "Saudi Arabia",
            "Solomon Islands", "Spain", "Taiwan", "Tanzania", "Tonga",
            "Turkey", "United States", "Vanuatu", "Yemen",
        ),
    ),
    # ASM Mammal Diversity Database v2.5 (2026-07-28), CC BY 4.0,
    # zenodo.org/records/21654811. Extant wild monkeys (Cercopithecidae, Cebidae,
    # Atelidae, Aotidae, Pitheciidae, Callitrichidae); apes, captive and recently
    # introduced populations excluded. East Timor is omitted: its only species is
    # probably an ancient human introduction. France counts via French Guiana.
    (
        "nature:monkeys",
        "geo",
        "Has native monkey species",
        "Native monkey species",
        (
            "Afghanistan", "Algeria", "Angola", "Argentina", "Bangladesh",
            "Belize", "Benin", "Bhutan", "Bolivia", "Botswana", "Brazil",
            "Brunei", "Burkina Faso", "Burundi", "Cambodia", "Cameroon",
            "Central African Republic", "Chad", "China", "Colombia",
            "Costa Rica", "Democratic Republic of the Congo", "Djibouti",
            "Ecuador", "El Salvador", "Equatorial Guinea", "Eritrea",
            "Eswatini", "Ethiopia", "France", "Gabon", "Gambia", "Ghana",
            "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Honduras",
            "India", "Indonesia", "Ivory Coast", "Japan", "Kenya", "Laos",
            "Lesotho", "Liberia", "Malawi", "Malaysia", "Mali", "Mauritania",
            "Mexico", "Morocco", "Mozambique", "Myanmar", "Namibia", "Nepal",
            "Nicaragua", "Niger", "Nigeria", "Pakistan", "Panama", "Paraguay",
            "Peru", "Philippines", "Republic of the Congo", "Rwanda",
            "Saudi Arabia", "Senegal", "Sierra Leone", "Singapore", "Somalia",
            "South Africa", "South Sudan", "Sri Lanka", "Sudan", "Suriname",
            "Taiwan", "Tanzania", "Thailand", "Togo", "Trinidad and Tobago",
            "Uganda", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe",
        ),
    ),
    # FAO production via Our World in Data: at least 5,000 tonnes in 2023 or
    # 2024, so token harvests do not count.
    (
        "agri:rice",
        "geo",
        "Grows rice",
        "Grows rice",
        (
            "Afghanistan", "Angola", "Argentina", "Australia", "Azerbaijan",
            "Bangladesh", "Belize", "Benin", "Bhutan", "Bolivia", "Brazil",
            "Bulgaria", "Burkina Faso", "Burundi", "Cambodia", "Cameroon",
            "Central African Republic", "Chad", "Chile", "China", "Colombia",
            "Costa Rica", "Cuba", "Democratic Republic of the Congo",
            "Dominican Republic", "East Timor", "Ecuador", "Egypt",
            "El Salvador", "Ethiopia", "Fiji", "France", "Gambia", "Ghana",
            "Greece", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana",
            "Haiti", "Honduras", "Hungary", "India", "Indonesia", "Iran",
            "Iraq", "Italy", "Ivory Coast", "Japan", "Kazakhstan", "Kenya",
            "Kyrgyzstan", "Laos", "Liberia", "Madagascar", "Malawi",
            "Malaysia", "Mali", "Mauritania", "Mexico", "Morocco",
            "Mozambique", "Myanmar", "Nepal", "Nicaragua", "Niger", "Nigeria",
            "North Korea", "North Macedonia", "Pakistan", "Panama", "Paraguay",
            "Peru", "Philippines", "Portugal", "Romania", "Russia", "Rwanda",
            "Senegal", "Sierra Leone", "South Korea", "South Sudan", "Spain",
            "Sri Lanka", "Sudan", "Suriname", "Taiwan", "Tajikistan",
            "Tanzania", "Thailand", "Togo", "Turkey", "Turkmenistan", "Uganda",
            "Ukraine", "United States", "Uruguay", "Uzbekistan", "Venezuela",
            "Vietnam", "Zambia",
        ),
    ),
    # Same source and floor as rice. Kosovo is missing from FAO data and added
    # from its own agriculture ministry's figures.
    (
        "agri:wheat",
        "geo",
        "Grows wheat",
        "Grows wheat",
        (
            "Afghanistan", "Albania", "Algeria", "Angola", "Argentina",
            "Armenia", "Australia", "Austria", "Azerbaijan", "Bangladesh",
            "Belarus", "Belgium", "Bolivia", "Bosnia and Herzegovina",
            "Brazil", "Bulgaria", "Burundi", "Canada", "Chile", "China",
            "Colombia", "Croatia", "Cyprus", "Czech Republic",
            "Democratic Republic of the Congo", "Denmark", "Ecuador", "Egypt",
            "Eritrea", "Estonia", "Ethiopia", "Finland", "France", "Georgia",
            "Germany", "Greece", "Hungary", "India", "Iran", "Iraq", "Ireland",
            "Italy", "Japan", "Jordan", "Kazakhstan", "Kenya", "Kosovo",
            "Kyrgyzstan", "Latvia", "Lebanon", "Lesotho", "Libya", "Lithuania",
            "Luxembourg", "Mali", "Mexico", "Moldova", "Mongolia", "Morocco",
            "Mozambique", "Myanmar", "Namibia", "Nepal", "Netherlands",
            "New Zealand", "Niger", "Nigeria", "North Korea",
            "North Macedonia", "Norway", "Oman", "Pakistan", "Paraguay",
            "Peru", "Poland", "Portugal", "Romania", "Russia", "Rwanda",
            "Saudi Arabia", "Serbia", "Slovakia", "Slovenia", "South Africa",
            "South Korea", "Spain", "Sudan", "Sweden", "Switzerland", "Syria",
            "Taiwan", "Tajikistan", "Tanzania", "Tunisia", "Turkey",
            "Turkmenistan", "Uganda", "Ukraine", "United Kingdom",
            "United States", "Uruguay", "Uzbekistan", "Yemen", "Zambia",
            "Zimbabwe",
        ),
    ),
    # RESOLVE Ecoregions 2017 (CC BY 4.0) moist and dry broadleaf forest
    # between the tropics: at least 1,000 km2, or 10% of the country and 50
    # km2. Somalia and Cape Verde are left out because almost no tree cover
    # remains.
    (
        "nature:tropical_forest",
        "geo",
        "Has tropical forest",
        "Tropical forest",
        (
            "Angola", "Antigua and Barbuda", "Argentina", "Australia",
            "Bangladesh", "Belize", "Benin", "Bolivia", "Brazil", "Brunei",
            "Burundi", "Cambodia", "Cameroon", "Central African Republic",
            "China", "Colombia", "Comoros", "Costa Rica", "Cuba",
            "Democratic Republic of the Congo", "Dominica",
            "Dominican Republic", "East Timor", "Ecuador", "El Salvador",
            "Equatorial Guinea", "Ethiopia", "Federated States of Micronesia",
            "Fiji", "France", "Gabon", "Ghana", "Grenada", "Guatemala",
            "Guinea", "Guyana", "Haiti", "Honduras", "India", "Indonesia",
            "Ivory Coast", "Jamaica", "Kenya", "Laos", "Liberia", "Madagascar",
            "Malaysia", "Mauritius", "Mexico", "Mozambique", "Myanmar",
            "Nicaragua", "Nigeria", "Palau", "Panama", "Papua New Guinea",
            "Paraguay", "Peru", "Philippines", "Republic of the Congo",
            "Rwanda", "Saint Kitts and Nevis", "Saint Lucia",
            "Saint Vincent and the Grenadines", "Samoa",
            "Sao Tome and Principe", "Seychelles", "Sierra Leone", "Singapore",
            "Solomon Islands", "South Sudan", "Sri Lanka", "Suriname",
            "Taiwan", "Tanzania", "Thailand", "Togo", "Tonga",
            "Trinidad and Tobago", "Uganda", "United States", "Vanuatu",
            "Venezuela", "Vietnam", "Zambia",
        ),
    ),
    # Nationwide official languages, from CLDR, Wikidata and the CIA World
    # Factbook, corrected for newer constitutions (Mali 2023, Burkina Faso
    # 2024, Guinea 2025). Regional-only, sign and disputed cases do not count.
    (
        "lang:two_official",
        "language",
        "Has two or more official languages",
        "2+ official languages",
        (
            "Afghanistan", "Algeria", "Belarus", "Belgium", "Bolivia",
            "Bosnia and Herzegovina", "Burkina Faso", "Burundi", "Cameroon",
            "Canada", "Central African Republic", "Chad", "Comoros", "Cyprus",
            "Djibouti", "East Timor", "Equatorial Guinea", "Eritrea",
            "Eswatini", "Fiji", "Finland", "Guinea", "Haiti", "India", "Iraq",
            "Ireland", "Kenya", "Kiribati", "Kosovo", "Kyrgyzstan", "Lesotho",
            "Luxembourg", "Madagascar", "Mali", "Malta", "Marshall Islands",
            "Morocco", "Nauru", "New Zealand", "North Macedonia", "Pakistan",
            "Palau", "Papua New Guinea", "Paraguay", "Philippines", "Rwanda",
            "Samoa", "Seychelles", "Singapore", "Somalia", "South Africa",
            "Sri Lanka", "Sudan", "Switzerland", "Tanzania", "Tonga", "Tuvalu",
            "Uganda", "Vanuatu", "Zimbabwe",
        ),
    ),
    # Same sources; de facto official languages such as English in Australia
    # count. French is no longer official in Mali, Burkina Faso or Niger.
    (
        "lang:indo_european",
        "language",
        "Has an official Indo-European language",
        "Indo-European",
        (
            "Afghanistan", "Albania", "Andorra", "Angola",
            "Antigua and Barbuda", "Argentina", "Armenia", "Australia",
            "Austria", "Bahamas", "Bangladesh", "Barbados", "Belarus",
            "Belgium", "Belize", "Benin", "Bolivia", "Bosnia and Herzegovina",
            "Botswana", "Brazil", "Bulgaria", "Burundi", "Cameroon", "Canada",
            "Cape Verde", "Central African Republic", "Chad", "Chile",
            "Colombia", "Comoros", "Costa Rica", "Croatia", "Cuba", "Cyprus",
            "Czech Republic", "Democratic Republic of the Congo", "Denmark",
            "Djibouti", "Dominica", "Dominican Republic", "East Timor",
            "Ecuador", "El Salvador", "Equatorial Guinea", "Eritrea",
            "Eswatini", "Federated States of Micronesia", "Fiji", "Finland",
            "France", "Gabon", "Gambia", "Germany", "Ghana", "Greece",
            "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana",
            "Haiti", "Honduras", "Iceland", "India", "Iran", "Iraq", "Ireland",
            "Italy", "Ivory Coast", "Jamaica", "Kenya", "Kiribati", "Kosovo",
            "Kyrgyzstan", "Latvia", "Lesotho", "Liberia", "Liechtenstein",
            "Lithuania", "Luxembourg", "Madagascar", "Malawi", "Maldives",
            "Malta", "Marshall Islands", "Mauritius", "Mexico", "Moldova",
            "Monaco", "Montenegro", "Mozambique", "Namibia", "Nauru", "Nepal",
            "Netherlands", "New Zealand", "Nicaragua", "Nigeria",
            "North Macedonia", "Norway", "Pakistan", "Palau", "Panama",
            "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland",
            "Portugal", "Republic of the Congo", "Romania", "Russia", "Rwanda",
            "Saint Kitts and Nevis", "Saint Lucia",
            "Saint Vincent and the Grenadines", "Samoa", "San Marino",
            "Sao Tome and Principe", "Senegal", "Serbia", "Seychelles",
            "Sierra Leone", "Singapore", "Slovakia", "Slovenia",
            "Solomon Islands", "South Africa", "South Sudan", "Spain",
            "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland",
            "Tajikistan", "Tanzania", "Togo", "Tonga", "Trinidad and Tobago",
            "Tuvalu", "Uganda", "Ukraine", "United Kingdom", "United States",
            "Uruguay", "Vanuatu", "Vatican City", "Venezuela", "Zambia",
            "Zimbabwe",
        ),
    ),
)

CURATED_FLAG_FEATURES: tuple[tuple[str, str, str, tuple[str, ...]], ...] = (
    (
        "flag_symbol:weapon",
        "Flag features a weapon",
        "Weapon on flag",
        (
            "Angola", "Barbados", "Bolivia", "Ecuador", "Eswatini", "Guatemala",
            "Haiti", "Kenya", "Mozambique", "Oman", "Saudi Arabia", "Sri Lanka",
        ),
    ),
    (
        "flag_symbol:animal",
        "Flag features an animal",
        "Animal on flag",
        (
            "Albania", "Andorra", "Bhutan", "Bolivia", "Croatia", "Dominica",
            "Ecuador", "Egypt", "Fiji", "Guatemala", "Kazakhstan", "Kiribati",
            "Mexico", "Moldova", "Montenegro", "Papua New Guinea", "Serbia",
            "Spain", "Sri Lanka", "Uganda", "Zambia", "Zimbabwe",
        ),
    ),
)

_CURATED_FEATURE_KEYS: frozenset[str] = frozenset(
    {g[0] for g in CURATED_FEATURE_GROUPS} | {f"river:{r}" for r in CURATED_MAJOR_RIVERS}
)

_MANUAL_NAME_ALIASES: dict[str, str] = {
    "united states of america": "United States",
    "usa": "United States",
    "u.s.a.": "United States",
    "u.s.": "United States",
    "united kingdom of great britain and northern ireland": "United Kingdom",
    "uk": "United Kingdom",
    "czechia": "Czech Republic",
    "republic of serbia": "Serbia",
    "united republic of tanzania": "Tanzania",
    "the bahamas": "Bahamas",
    "republic of the congo": "Republic of the Congo",
    "democratic republic of the congo": "Democratic Republic of the Congo",
    "dr congo": "Democratic Republic of the Congo",
    "drc": "Democratic Republic of the Congo",
    "ivory coast": "Ivory Coast",
    "cote d'ivoire": "Ivory Coast",
    "cote divoire": "Ivory Coast",
    "timor-leste": "East Timor",
    "timor leste": "East Timor",
    "eswatini": "Eswatini",
    "kingdom of eswatini": "Eswatini",
    "swaziland": "Eswatini",
    "macedonia": "North Macedonia",
    "republic of north macedonia": "North Macedonia",
    "russian federation": "Russia",
    "iran (islamic republic of)": "Iran",
    "syrian arab republic": "Syria",
    "bolivia (plurinational state of)": "Bolivia",
    "venezuela (bolivarian republic of)": "Venezuela",
    "viet nam": "Vietnam",
    "lao people's democratic republic": "Laos",
    "republic of korea": "South Korea",
    "korea, republic of": "South Korea",
    "democratic people's republic of korea": "North Korea",
    "brunei darussalam": "Brunei",
    "cabo verde": "Cape Verde",
    "state of palestine": "Palestine",
    "palestine, state of": "Palestine",
    "turkiye": "Turkey",
    "republic of turkiye": "Turkey",
    "guinea bissau": "Guinea-Bissau",
    "st. kitts and nevis": "Saint Kitts and Nevis",
    "st kitts and nevis": "Saint Kitts and Nevis",
    "st. lucia": "Saint Lucia",
    "st lucia": "Saint Lucia",
    "st. vincent and the grenadines": "Saint Vincent and the Grenadines",
    "st vincent and the grenadines": "Saint Vincent and the Grenadines",
    "sao tome and principe": "Sao Tome and Principe",
    "federated states of micronesia": "Federated States of Micronesia",
    "micronesia": "Federated States of Micronesia",
    "micronesia (federated states of)": "Federated States of Micronesia",
    "myanmar (burma)": "Myanmar",
    "burma": "Myanmar",
    "bosnia and herzegovina": "Bosnia and Herzegovina",
    "bosnia & herzegovina": "Bosnia and Herzegovina",
    "antigua & barbuda": "Antigua and Barbuda",
    "trinidad & tobago": "Trinidad and Tobago",
    "republic of moldova": "Moldova",
    "republic of ireland": "Ireland",
    "republic of south sudan": "South Sudan",
    "vatican city": "Vatican City",
    "holy see": "Vatican City",
    "vatican": "Vatican City",
    "holland": "Netherlands",
    "the netherlands": "Netherlands",
    "the gambia": "Gambia",
    "republic of the gambia": "Gambia",
    "french republic": "France",
    "federal republic of germany": "Germany",
    "kingdom of spain": "Spain",
    "people's republic of china": "China",
    "china": "China",
    "taiwan": "Taiwan",
    "republic of china": "Taiwan",
    "kosovo": "Kosovo",
    "republic of kosovo": "Kosovo",
    "northern cyprus": "Cyprus",
    "somaliland": "Somalia",
    "western sahara": "Morocco",
}

_RARITY_PRIORITY: dict[str, int] = {
    "border": 4,
    "rare": 3,
    "uncommon": 2,
    "common": 1,
    "fallback": 0,
}


def normalize_country_key(name: str) -> str:
    text = (name or "").strip().replace("ł", "l").replace("Ł", "L")
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.replace("’", "'").replace("–", "-").replace("—", "-")
    return " ".join(text.lower().split())


@dataclass(frozen=True)
class FeatureDef:
    key: str
    category: AtlasLinkCategory
    tier_rank: Literal[1, 2, 3]
    tier: AtlasLinkTier
    label: str
    short_label: str
    member_ids: frozenset[int]


@dataclass(frozen=True)
class CountryEntry:
    id: int
    name: str
    official_name: str
    iso2: str
    latitude: float
    longitude: float
    population: int
    area_km2: float


@dataclass(frozen=True)
class AtlasLinkTokenPayload:
    seed: str
    mode: Literal["daily", "endless"]
    target_id: int
    max_clicks: int
    difficulty: AtlasLinkDifficulty = "normal"


@dataclass
class AtlasLinkIndex:
    countries: dict[int, CountryEntry]
    eligible_ids: list[int]
    name_to_id: dict[str, int]
    features: dict[str, FeatureDef]
    country_features: dict[int, frozenset[str]]
    borders: dict[int, frozenset[int]]
    country_options: list[AtlasLinkCountryOption]
    dossier_facts: dict[int, dict[str, list[str]]]

    def resolve_country_id(self, raw_name: str) -> Optional[int]:
        if not raw_name or not raw_name.strip():
            return None
        key = normalize_country_key(raw_name)
        if key in self.name_to_id:
            return self.name_to_id[key]
        alias = _MANUAL_NAME_ALIASES.get(key)
        if alias:
            alias_key = normalize_country_key(alias)
            if alias_key in self.name_to_id:
                return self.name_to_id[alias_key]
        # Fallback for punctuation differences like hyphens/periods
        simplified = key.replace("-", " ").replace(".", "").replace(",", "")
        simplified = " ".join(simplified.split())
        if simplified in self.name_to_id:
            return self.name_to_id[simplified]
        alias2 = _MANUAL_NAME_ALIASES.get(simplified)
        if alias2:
            alias2_key = normalize_country_key(alias2)
            if alias2_key in self.name_to_id:
                return self.name_to_id[alias2_key]
        return None


_INDEX_CACHE: dict[tuple[str, int], AtlasLinkIndex] = {}


def _iso2_for_row(row: sqlite3.Row) -> str:
    cca2 = row["cca2"]
    if isinstance(cca2, str) and len(cca2) == 2 and cca2.isalpha():
        return cca2.lower()
    fallback = get_country_iso2(row["app_country_name"])
    return fallback.lower() if fallback else ""


def _build_index(db_path: Path) -> AtlasLinkIndex:
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        countries: dict[int, CountryEntry] = {}
        name_to_id: dict[str, int] = {}
        raw_rows: dict[int, sqlite3.Row] = {}

        for row in conn.execute("SELECT * FROM countries ORDER BY app_country_name"):
            name = (row["app_country_name"] or "").strip()
            if not name or not is_country_eligible(name):
                continue
            cid = int(row["id"])
            official = (row["official_name"] or name).strip()
            entry = CountryEntry(
                id=cid,
                name=name,
                official_name=official,
                iso2=_iso2_for_row(row),
                latitude=float(row["latitude"] or 0.0),
                longitude=float(row["longitude"] or 0.0),
                population=int(row["population"] or 0),
                area_km2=float(row["area_km2"] or 0.0),
            )
            countries[cid] = entry
            raw_rows[cid] = row
            name_to_id[normalize_country_key(name)] = cid
            name_to_id[normalize_country_key(official)] = cid
            name_to_id[
                normalize_country_key(name).replace("-", " ").replace(".", "")
            ] = cid

        eligible_ids = sorted(countries.keys())
        eligible_set = set(eligible_ids)

        # Register aliases pointing to eligible countries
        for alias_key, target_name in _MANUAL_NAME_ALIASES.items():
            target_id = name_to_id.get(normalize_country_key(target_name))
            if target_id is not None and alias_key not in name_to_id:
                name_to_id[alias_key] = target_id

        # Raw feature accumulation: key -> (category, tier_rank, tier, label, short_label, set[int])
        raw_feats: dict[
            str,
            tuple[AtlasLinkCategory, Literal[1, 2, 3], AtlasLinkTier, str, str, set[int]],
        ] = {}
        dossier_map: dict[int, dict[str, list[str]]] = {
            cid: {
                "Region": [],
                "Language": [],
                "Religion": [],
                "Water": [],
                "History / Org": [],
                "Currency / Gov": [],
            }
            for cid in eligible_ids
        }

        def add_dossier(cid: int, section: str, value: str) -> None:
            if cid in dossier_map and value and value not in dossier_map[cid][section]:
                dossier_map[cid][section].append(value)

        def add_feat(
            key: str,
            category: AtlasLinkCategory,
            tier_rank: Literal[1, 2, 3],
            tier: AtlasLinkTier,
            label: str,
            short_label: str,
            cid: int,
        ) -> None:
            if cid not in eligible_set:
                return
            cname = countries[cid].name
            if (cname, key) in EXCLUDED_COUNTRY_FEATURES:
                return
            if key not in raw_feats:
                raw_feats[key] = (category, tier_rank, tier, label, short_label, set())
            raw_feats[key][5].add(cid)

        # Tier 1: Core Geography / Culture / Language / Currency / Water / River / History / Famous Org / Religion
        for cid, val in conn.execute("SELECT country_id, continent FROM country_continents"):
            if cid in eligible_set and val:
                val = val.strip()
                add_feat(
                    f"continent:{val}",
                    "region",
                    1,
                    "core",
                    f"Continent: {val}",
                    val,
                    cid,
                )
                add_dossier(cid, "Region", val)

        for cid, val in conn.execute(
            "SELECT country_id, subregion_name FROM country_subregions"
        ):
            if cid in eligible_set and val:
                cval = SUBREGION_CANON.get(val.strip(), val.strip())
                if cval in EXCLUDED_SUBREGIONS:
                    continue
                add_feat(
                    f"subregion:{cval}",
                    "region",
                    1,
                    "core",
                    f"Region: {cval}",
                    cval,
                    cid,
                )
                if (countries[cid].name, f"subregion:{cval}") not in EXCLUDED_COUNTRY_FEATURES:
                    add_dossier(cid, "Region", cval)

        for cid, row in raw_rows.items():
            sval = (row["subregion"] or "").strip()
            if sval:
                cval = SUBREGION_CANON.get(sval, sval)
                if cval in EXCLUDED_SUBREGIONS:
                    continue
                add_feat(
                    f"subregion:{cval}",
                    "region",
                    1,
                    "core",
                    f"Region: {cval}",
                    cval,
                    cid,
                )
                if (countries[cid].name, f"subregion:{cval}") not in EXCLUDED_COUNTRY_FEATURES:
                    add_dossier(cid, "Region", cval)

        for cid, val in conn.execute(
            "SELECT country_id, language_name FROM country_languages"
        ):
            if cid in eligible_set and val:
                val = val.strip()
                add_feat(
                    f"lang:{val}",
                    "language",
                    1,
                    "core",
                    f"Language: {val}",
                    val,
                    cid,
                )
                add_dossier(cid, "Language", val)

        for cid, val in conn.execute(
            "SELECT country_id, currency_name FROM country_currencies"
        ):
            if cid in eligible_set and val:
                val = val.strip()
                display_val = val[:1].upper() + val[1:] if val else val
                add_feat(
                    f"currency:{val}",
                    "currency",
                    1,
                    "core",
                    f"Currency: {display_val}",
                    display_val,
                    cid,
                )
                add_dossier(cid, "Currency / Gov", display_val)

        water_cids: set[int] = set()
        for cid, val in conn.execute(
            "SELECT country_id, water_body FROM country_water_access"
        ):
            if cid in eligible_set and val:
                val = val.strip()
                if val in CURATED_WATER_BODIES:
                    continue
                water_cids.add(cid)
                add_feat(
                    f"water:{val}",
                    "water",
                    1,
                    "core",
                    f"Water: {val}",
                    val,
                    cid,
                )
                add_dossier(cid, "Water", val)

        for water_name, members in CURATED_WATER_BODIES.items():
            for raw_name in members:
                cid = name_to_id.get(normalize_country_key(raw_name))
                if cid is not None and cid in eligible_set:
                    water_cids.add(cid)
                    add_feat(
                        f"water:{water_name}",
                        "water",
                        1,
                        "core",
                        f"Water: {water_name}",
                        water_name,
                        cid,
                    )
                    add_dossier(cid, "Water", water_name)

        for cid, val in conn.execute(
            "SELECT country_id, river_name FROM country_major_rivers"
        ):
            if cid in eligible_set and val:
                val = val.strip()
                if val in EXCLUDED_RIVERS or val in CURATED_MAJOR_RIVERS:
                    continue
                add_feat(
                    f"river:{val}",
                    "water",
                    1,
                    "core",
                    f"River: {val}",
                    f"{val} River",
                    cid,
                )

        for river_name, members in CURATED_MAJOR_RIVERS.items():
            for raw_name in members:
                cid = name_to_id.get(normalize_country_key(raw_name))
                if cid is not None and cid in eligible_set:
                    add_feat(
                        f"river:{river_name}",
                        "water",
                        1,
                        "core",
                        f"River: {river_name}",
                        f"{river_name} River",
                        cid,
                    )

        for cid, val in conn.execute(
            "SELECT country_id, union_name FROM country_historical_unions"
        ):
            if cid in eligible_set and val:
                val = val.strip()
                add_feat(
                    f"union:{val}",
                    "history",
                    1,
                    "core",
                    f"Former {val}",
                    f"Ex-{val}",
                    cid,
                )
                add_dossier(cid, "History / Org", f"Former {val}")

        for cid, val in conn.execute(
            "SELECT country_id, group_name FROM country_cultural_groups"
        ):
            if cid in eligible_set and val:
                val = val.strip()
                add_feat(
                    f"culture:{val}",
                    "history",
                    1,
                    "core",
                    f"{val} country",
                    val,
                    cid,
                )
                add_dossier(cid, "History / Org", f"{val} world")

        for cid, val in conn.execute(
            "SELECT country_id, organization FROM country_memberships"
        ):
            if cid in eligible_set and val in FAMOUS_ORGS:
                lbl = FAMOUS_ORGS[val]
                add_feat(
                    f"org:{lbl}",
                    "history",
                    1,
                    "core",
                    f"{lbl} member",
                    lbl,
                    cid,
                )
                if (countries[cid].name, f"org:{lbl}") not in EXCLUDED_COUNTRY_FEATURES:
                    add_dossier(cid, "History / Org", lbl)

        for cid, row in raw_rows.items():
            rel = (row["dominant_religion"] or "").strip()
            if not rel:
                continue
            if rel in CHRISTIAN_RELIGIONS:
                add_feat(
                    "religion:Christian",
                    "religion",
                    1,
                    "core",
                    "Religion: Christian",
                    "Christian",
                    cid,
                )
                if rel != "Christianity":
                    add_feat(
                        f"religion:{rel}",
                        "religion",
                        1,
                        "core",
                        f"Religion: {rel}",
                        rel,
                        cid,
                    )
                    add_dossier(cid, "Religion", rel)
                else:
                    add_dossier(cid, "Religion", "Christian")
            else:
                add_feat(
                    f"religion:{rel}",
                    "religion",
                    1,
                    "core",
                    f"Religion: {rel}",
                    rel,
                    cid,
                )
                add_dossier(cid, "Religion", rel)

        # Curated historical, geographic, science/power, writing script & sports groups
        for fkey, fcat, flabel, fshort, members in CURATED_FEATURE_GROUPS:
            # Keep the crop data and selection rules, but leave crops out of play.
            if fkey in CROP_FEATURES:
                continue
            for raw_name in members:
                cid = name_to_id.get(normalize_country_key(raw_name))
                if cid is not None and cid in eligible_set:
                    add_feat(fkey, fcat, 1, "core", flabel, fshort, cid)

        # Dynamic geographic extremes (microstates & 100M+ population)
        for cid, entry in countries.items():
            if 0 < entry.area_km2 < 1000:
                add_feat("geo:microstate", "geo", 1, "core", "Microstate (< 1,000 km²)", "Microstate", cid)
            if entry.population >= 100_000_000:
                add_feat("geo:pop_100m", "geo", 1, "core", "Population over 100 million", "100M+ pop.", cid)

        # Tier 2: Simple structural facts
        for cid in eligible_ids:
            if cid not in water_cids:
                add_feat("geo:landlocked", "water", 2, "simple", "Landlocked country", "Landlocked", cid)
                add_dossier(cid, "Water", "Landlocked")

        for cid, row in raw_rows.items():
            gov = (row["government_type"] or "").strip()
            if gov in {"Republic", "Monarchy", "Communist state"}:
                add_feat(f"gov:{gov}", "currency", 2, "simple", f"Government: {gov}", gov, cid)
                add_dossier(cid, "Currency / Gov", gov)
            drive = (row["driving_side"] or "").strip().lower()
            if drive in {"left", "right"}:
                add_feat(
                    f"drive:{drive}",
                    "currency",
                    2,
                    "simple",
                    f"Drives on the {drive}",
                    f"Drives {drive}",
                    cid,
                )
            is_island = row["is_island"]
            if is_island == 1:
                add_feat("geo:island", "water", 2, "simple", "Island nation", "Island", cid)

        for cid, val in conn.execute(
            "SELECT country_id, hemisphere FROM country_hemispheres"
        ):
            if cid in eligible_set and val:
                val = val.strip()
                add_feat(
                    f"hemi:{val}",
                    "geo",
                    2,
                    "simple",
                    f"{val} Hemisphere",
                    f"{val} hemi.",
                    cid,
                )

        # Tier 3: Simple Flag facts ONLY (max 1 per game!)
        for cid, val in conn.execute("SELECT country_id, color FROM country_flag_colors"):
            if cid in eligible_set and val:
                col = val.strip().lower()
                if col in SIMPLE_FLAG_COLORS:
                    add_feat(
                        f"flag_color:{col}",
                        "flag",
                        3,
                        "flag",
                        f"Flag contains {col}",
                        f"{col.capitalize()} flag",
                        cid,
                    )
        for cid, val in conn.execute("SELECT country_id, symbol FROM country_flag_symbols"):
            if cid in eligible_set and val:
                sym = val.strip().lower()
                if sym in SIMPLE_FLAG_SYMBOLS:
                    pretty = sym.replace("_", " ")
                    add_feat(
                        f"flag_symbol:{sym}",
                        "flag",
                        3,
                        "flag",
                        f"Flag features {pretty}",
                        pretty.capitalize(),
                        cid,
                    )
        for fkey, flabel, fshort, members in CURATED_FLAG_FEATURES:
            for raw_name in members:
                cid = name_to_id.get(normalize_country_key(raw_name))
                if cid is not None and cid in eligible_set:
                    add_feat(fkey, "flag", 3, "flag", flabel, fshort, cid)

        # Filter out features shared by < 3 countries (prevents 1- or 2-country instant giveaways)
        features: dict[str, FeatureDef] = {}
        country_feat_lists: dict[int, list[str]] = {cid: [] for cid in eligible_ids}
        for key, (cat, tier_rank, tier, label, short_label, members) in raw_feats.items():
            if len(members) < 3:
                continue
            fset = frozenset(members)
            features[key] = FeatureDef(
                key=key,
                category=cat,
                tier_rank=tier_rank,
                tier=tier,
                label=label,
                short_label=short_label,
                member_ids=fset,
            )
            for cid in members:
                country_feat_lists[cid].append(key)

        country_features = {
            cid: frozenset(keys) for cid, keys in country_feat_lists.items()
        }

        # Borders graph
        raw_borders: dict[int, set[int]] = {cid: set() for cid in eligible_ids}
        for cid, bname in conn.execute(
            "SELECT country_id, border_country_name FROM country_borders"
        ):
            if cid not in eligible_set or not bname:
                continue
            bid = name_to_id.get(normalize_country_key(bname))
            if bid is not None and bid in eligible_set and bid != cid:
                raw_borders[cid].add(bid)
                raw_borders[bid].add(cid)
        borders = {cid: frozenset(vals) for cid, vals in raw_borders.items()}

        # Trim dossier sections to compact readable sets
        trimmed_dossier: dict[int, dict[str, list[str]]] = {}
        for cid, sections in dossier_map.items():
            trimmed_dossier[cid] = {k: v[:4] for k, v in sections.items() if v}

        country_options = sorted(
            [
                AtlasLinkCountryOption(name=countries[cid].name, iso2=countries[cid].iso2)
                for cid in eligible_ids
            ],
            key=lambda opt: opt.name.lower(),
        )

        return AtlasLinkIndex(
            countries=countries,
            eligible_ids=eligible_ids,
            name_to_id=name_to_id,
            features=features,
            country_features=country_features,
            borders=borders,
            country_options=country_options,
            dossier_facts=trimmed_dossier,
        )
    finally:
        conn.close()


def get_atlas_link_index(db_path: Optional[Path] = None) -> AtlasLinkIndex:
    path = (db_path or DEFAULT_DB_PATH).resolve()
    stat = path.stat()
    cache_key = (str(path), stat.st_mtime_ns)
    cached = _INDEX_CACHE.get(cache_key)
    if cached is not None:
        return cached
    index = _build_index(path)
    _INDEX_CACHE.clear()
    _INDEX_CACHE[cache_key] = index
    return index


def _rarity_for_count(count: int) -> tuple[AtlasLinkRarity, AtlasLinkHeat]:
    if count <= 12:
        return "rare", "rare"
    if count <= 35:
        return "uncommon", "medium"
    return "common", "broad"


def _empty_slots() -> list[AtlasLinkCategorySlot]:
    return [
        AtlasLinkCategorySlot(id=cat_id, title=title, clues=[], rarity=None, locked=False)
        for cat_id, title in CATEGORY_SLOTS
    ]


def _apply_clue_to_slots(
    slots: dict[AtlasLinkCategory, AtlasLinkCategorySlot],
    clue: AtlasLinkClue,
    short_label: str,
) -> None:
    slot = slots[clue.category]
    if short_label not in slot.clues:
        slot.clues.append(short_label)
    current_prio = _RARITY_PRIORITY.get(slot.rarity or "", -1)
    if _RARITY_PRIORITY.get(clue.rarity, -1) > current_prio:
        slot.rarity = clue.rarity
    if clue.tier == "flag":
        slot.locked = True


def _build_border_clue(
    index: AtlasLinkIndex,
    guess: CountryEntry,
    border_key: str,
    border_members: frozenset[int],
    clue_pool: set[int],
    rem_unguessed: set[int],
    hide_matches: bool,
) -> tuple[AtlasLinkClue, AtlasLinkHeat, str, set[int], set[int], str, bool]:
    clue = AtlasLinkClue(
        tier="border",
        tier_rank=1,
        category="geo",
        label=f"Borders {guess.name}!",
        detail=f"Shares a land border with {guess.name}.",
        shared_count=len(border_members),
        rarity="border",
        is_dry_fallback=False,
        short_label=f"Borders {guess.name}",
        matching_countries=(
            []
            if hide_matches
            else sorted(index.countries[cid].name for cid in border_members)
        ),
    )
    return (
        clue,
        "border",
        f"Borders {guess.name}",
        clue_pool & border_members,
        rem_unguessed & border_members,
        border_key,
        False,
    )


def _true_power_tier(fk: str, feat: FeatureDef) -> int:
    """True gameplay power tier based on board size (0 = excluded on Normal/Hard)."""
    if fk in PROGRESSIVE_EXCLUDED_FEATURES or fk in PROGRESSIVE_UNIFIED_EXCLUDED_FLAGS:
        return 0
    size = len(feat.member_ids)
    if feat.tier_rank == 3:
        if size >= 40:
            return 1
        if size >= 16:
            return 2
        return 3
    if size >= 36:
        return 1
    if size >= 18:
        return 2
    if size >= 8:
        return 3
    return 4


def _pick_clue_for_click(
    index: AtlasLinkIndex,
    guess_id: int,
    target_id: int,
    clue_pool: set[int],
    rem_unguessed: set[int],
    used_feats: set[str],
    flag_used: bool,
    *,
    click_number: int = 1,
    seed: str = "",
    difficulty: AtlasLinkDifficulty = "normal",
    used_cats: Optional[set[AtlasLinkCategory]] = None,
) -> tuple[AtlasLinkClue, AtlasLinkHeat, str, set[int], set[int], Optional[str], bool]:
    guess = index.countries[guess_id]
    progressive = difficulty in ("normal", "hard")
    hide_matches = difficulty == "hard"

    # Optional direct land border candidate
    border_key = f"__border__{guess_id}"
    border_members: Optional[frozenset[int]] = None
    if target_id in index.borders[guess_id]:
        bm = index.borders[guess_id]
        if border_key not in used_feats and len(clue_pool & bm) < len(clue_pool):
            border_members = bm

    # Easy mode: direct land border is always top priority when non-redundant
    if not progressive and border_members is not None:
        return _build_border_clue(
            index, guess, border_key, border_members, clue_pool, rem_unguessed, hide_matches
        )

    shared = (index.country_features[guess_id] & index.country_features[target_id]) - used_feats
    if used_feats & CROP_FEATURES:
        shared = shared - CROP_FEATURES
    if difficulty == "hard":
        shared = shared - HARD_MODE_EXCLUDED_FEATURES
    crops = shared & CROP_FEATURES

    def _build_feature_return(
        fk: str, feat: FeatureDef, is_flag: bool
    ) -> tuple[AtlasLinkClue, AtlasLinkHeat, str, set[int], set[int], str, bool]:
        global_size = len(feat.member_ids)
        rarity, heat = _rarity_for_count(global_size)
        clue = AtlasLinkClue(
            tier=feat.tier,
            tier_rank=feat.tier_rank,
            category=feat.category,
            label=feat.label,
            detail=f"Shared by {global_size} countries including {guess.name}.",
            shared_count=global_size,
            rarity=rarity,
            is_dry_fallback=False,
            short_label=feat.short_label,
            matching_countries=(
                []
                if hide_matches
                else sorted(index.countries[cid].name for cid in feat.member_ids)
            ),
        )
        return (
            clue,
            heat,
            feat.short_label,
            clue_pool & feat.member_ids,
            rem_unguessed & feat.member_ids,
            fk,
            is_flag,
        )

    if progressive:
        # Variant E Dynamic Halving (Normal & Hard):
        # - Click 1: random clue leaving [40%, 75%] of board (fallback closest to 57.5%).
        # - Clicks 2-4 (or Click 5+ if pool > 20): random clue leaving [40%, 60%] (fallback 50%).
        # - Click 5+ when pool <= 20: Normal [45%, 70%], Hard [25%, 55%].
        # - Structural openers (hemi:*, gov:Republic, drive:right): max 1/game, Click 1-2 only.
        # - Excludes flag_color:red / flag_color:white; caps non-R/W flag clues at 1/game.
        struct_used = bool(used_feats & STRUCTURAL_OPENER_FEATURES)
        pool_n = len(clue_pool)
        rem_size = len(rem_unguessed)
        cands: list[
            tuple[str, Optional[FeatureDef], int, int, bool, bool, bool]
        ] = []
        for fk in shared:
            feat = index.features[fk]
            if feat.tier_rank == 3 and (
                flag_used or fk in PROGRESSIVE_UNIFIED_EXCLUDED_FLAGS
            ):
                continue
            is_struct = fk in STRUCTURAL_OPENER_FEATURES
            if is_struct and (struct_used or click_number >= 3):
                continue
            after_clue = len(clue_pool & feat.member_ids)
            if not (1 <= after_clue < pool_n):
                continue
            after_rem = len(rem_unguessed & feat.member_ids)
            pref = fk.split(":", 1)[0]
            is_sig = fk in _CURATED_FEATURE_KEYS or pref in SIGNATURE_FEATURE_PREFIXES
            cands.append(
                (fk, feat, after_clue, after_rem, feat.tier_rank == 3, is_struct, is_sig)
            )

        if border_members is not None and click_number >= 2:
            after_clue = len(clue_pool & border_members)
            if 1 <= after_clue < pool_n:
                after_rem = len(rem_unguessed & border_members)
                cands.append((border_key, None, after_clue, after_rem, False, False, True))

        if cands:
            narrowing = [c for c in cands if c[3] < rem_size]
            if narrowing:
                cands = narrowing

            if click_number == 1:
                lo_p, hi_p, mid_ratio = 0.40, 0.75, 0.575
            elif click_number >= 5 and pool_n <= 20:
                if difficulty == "normal":
                    lo_p, hi_p, mid_ratio = NORMAL_LATE_WINDOW
                else:
                    lo_p, hi_p, mid_ratio = 0.25, 0.55, 0.40
            else:
                lo_p, hi_p, mid_ratio = 0.40, 0.60, 0.50

            def _select_by_priority(
                pool: list[tuple[str, Optional[FeatureDef], int, int, bool, bool, bool]]
            ) -> list[tuple[str, Optional[FeatureDef], int, int, bool, bool, bool]]:
                if click_number == 1:
                    non_flag = [c for c in pool if not c[4]]
                    return non_flag if non_flag else pool
                sig_p = [c for c in pool if c[6] and not c[5]]
                if sig_p:
                    return sig_p
                rich_p = [c for c in pool if not c[5]]
                if rich_p:
                    return rich_p
                return pool

            in_win = [c for c in cands if lo_p <= (c[2] / pool_n) <= hi_p]
            if crops:
                # A non-crop that fits the retention window beats any crop.
                # If nothing fits, prefer a non-crop for the closest-fit pick.
                if in_win:
                    in_win = [c for c in in_win if c[0] not in crops] or in_win
                else:
                    cands = [c for c in cands if c[0] not in crops] or cands
            if in_win:
                pick_pool = sorted(_select_by_priority(in_win), key=lambda c: c[0])
                digest = hashlib.sha256(
                    f"atlas-link:bs:{seed}:{target_id}:{click_number}:{guess_id}".encode("utf-8")
                ).digest()
                chosen = pick_pool[int.from_bytes(digest[:4], "big") % len(pick_pool)]
            else:
                cands.sort(key=lambda c: (abs((c[2] / pool_n) - mid_ratio), c[0]))
                best_dist = abs((cands[0][2] / pool_n) - mid_ratio)
                near_tied = [
                    c for c in cands if abs((c[2] / pool_n) - mid_ratio) <= best_dist + 0.02
                ]
                pick_pool = sorted(_select_by_priority(near_tied), key=lambda c: c[0])
                digest = hashlib.sha256(
                    f"atlas-link:bsfb:{seed}:{target_id}:{click_number}:{guess_id}".encode(
                        "utf-8"
                    )
                ).digest()
                chosen = pick_pool[int.from_bytes(digest[:4], "big") % len(pick_pool)]

            fk, feat, _, _, is_flag, _, _ = chosen
            if feat is None:
                assert border_members is not None
                return _build_border_clue(
                    index,
                    guess,
                    border_key,
                    border_members,
                    clue_pool,
                    rem_unguessed,
                    hide_matches,
                )
            return _build_feature_return(fk, feat, is_flag)

        # If border was held back on clicks 1-3 and no other clue narrowed, reveal border instead of dry
        if border_members is not None:
            return _build_border_clue(
                index, guess, border_key, border_members, clue_pool, rem_unguessed, hide_matches
            )
    else:
        # Easy: prefer non-crops, then use the usual tier and narrowing order.
        best = None
        for fk in shared:
            feat = index.features[fk]
            if feat.tier_rank == 3 and flag_used:
                continue
            after_clue = len(clue_pool & feat.member_ids)
            if not (1 <= after_clue < len(clue_pool)):
                continue
            after_rem = len(rem_unguessed & feat.member_ids)
            rank = (
                fk in crops,
                feat.tier_rank,
                after_rem >= len(rem_unguessed),
                after_rem,
                after_clue,
                len(feat.member_ids),
                fk,
            )
            if best is None or rank < best:
                best = rank
        if best is not None:
            fk = best[-1]
            feat = index.features[fk]
            return _build_feature_return(fk, feat, feat.tier_rank == 3)

    # Tier 4: Dry-click fallback (no new narrowing link)
    overlap_pool = index.country_features[guess_id] & index.country_features[target_id]
    if progressive:
        overlap_pool = overlap_pool - PROGRESSIVE_EXCLUDED_FEATURES
    if difficulty == "hard":
        overlap_pool = overlap_pool - HARD_MODE_EXCLUDED_FEATURES
    has_any_core_or_simple_overlap = target_id in index.borders[guess_id] or any(
        index.features[fk].tier_rank in (1, 2) for fk in overlap_pool
    )
    if not has_any_core_or_simple_overlap:
        label = "Nothing in common (except obvious ones like the UN)"
        detail = (
            f"No notable shared traits with {guess.name} beyond universal ones like the UN."
        )
    else:
        label = "No new link found"
        detail = (
            f"No new narrowing link with {guess.name} beyond clues you already uncovered."
        )
    clue = AtlasLinkClue(
        tier="none",
        tier_rank=4,
        category="geo",
        label=label,
        detail=detail,
        shared_count=None,
        rarity="fallback",
        is_dry_fallback=True,
        short_label="",
        matching_countries=[],
    )
    return (
        clue,
        "dry",
        "",
        clue_pool,
        rem_unguessed,
        None,
        False,
    )


def select_target_country_id(index: AtlasLinkIndex, seed: str) -> int:
    digest = hashlib.sha256(f"atlas-link:v1:{seed}".encode("utf-8")).digest()
    pick = int.from_bytes(digest[:8], "big") % len(index.eligible_ids)
    return index.eligible_ids[pick]


def build_target_dossier(index: AtlasLinkIndex, target_id: int) -> AtlasLinkTargetCountry:
    entry = index.countries[target_id]
    return AtlasLinkTargetCountry(
        id=entry.id,
        name=entry.name,
        official_name=entry.official_name,
        iso2=entry.iso2,
        summary_facts=index.dossier_facts.get(target_id, {}),
    )


def _sign(payload_b64: str) -> str:
    sig = hmac.new(
        SECRET_KEY.encode("utf-8"),
        f"atlas_link:{payload_b64}".encode("utf-8"),
        hashlib.sha256,
    ).digest()
    return base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")


def generate_atlas_link_token(
    *,
    seed: str,
    mode: Literal["daily", "endless"],
    target_id: int,
    max_clicks: int = MAX_CLICKS,
    difficulty: AtlasLinkDifficulty = "normal",
) -> str:
    raw = json.dumps(
        {"s": seed, "m": mode, "t": target_id, "x": max_clicks, "d": difficulty},
        separators=(",", ":"),
        sort_keys=True,
    ).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    return f"{payload_b64}.{_sign(payload_b64)}"


def verify_atlas_link_token(token: str) -> Optional[AtlasLinkTokenPayload]:
    if not token or "." not in token:
        return None
    parts = token.split(".", 1)
    if len(parts) != 2:
        return None
    payload_b64, sig = parts
    expected = _sign(payload_b64)
    if not hmac.compare_digest(sig, expected):
        return None
    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    try:
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        mode = data["m"]
        if mode not in ("daily", "endless"):
            return None
        difficulty = data.get("d", "normal")
        if difficulty not in ("easy", "normal", "hard"):
            return None
        return AtlasLinkTokenPayload(
            seed=str(data["s"]),
            mode=mode,
            target_id=int(data["t"]),
            max_clicks=int(data["x"]),
            difficulty=difficulty,
        )
    except Exception:
        return None


def replay_state(
    index: AtlasLinkIndex,
    target_id: int,
    previous_guesses: Sequence[str],
    max_clicks: int = MAX_CLICKS,
    *,
    seed: str = "",
    difficulty: AtlasLinkDifficulty = "normal",
) -> tuple[
    set[int],
    set[int],
    set[str],
    set[int],
    bool,
    bool,
    dict[AtlasLinkCategory, AtlasLinkCategorySlot],
]:
    clue_pool = set(index.eligible_ids)
    rem_unguessed = set(index.eligible_ids)
    used_feats: set[str] = set()
    used_cats: set[AtlasLinkCategory] = set()
    guessed_ids: set[int] = set()
    flag_used = False
    already_won = False
    slots = {slot.id: slot for slot in _empty_slots()}

    for raw in previous_guesses:
        gid = index.resolve_country_id(raw)
        if gid is None or gid in guessed_ids:
            continue
        guessed_ids.add(gid)
        if gid == target_id:
            already_won = True
            break
        rem_unguessed.discard(gid)
        clue, _heat, short_label, clue_pool, rem_unguessed, used_fk, used_flag_now = (
            _pick_clue_for_click(
                index,
                gid,
                target_id,
                clue_pool,
                rem_unguessed,
                used_feats,
                flag_used,
                click_number=len(guessed_ids),
                seed=seed,
                difficulty=difficulty,
                used_cats=used_cats,
            )
        )
        if used_fk is not None:
            used_feats.add(used_fk)
        if used_flag_now:
            flag_used = True
        if not clue.is_dry_fallback and short_label:
            used_cats.add(clue.category)
            _apply_clue_to_slots(slots, clue, short_label)
        if len(guessed_ids) >= max_clicks:
            break

    return clue_pool, rem_unguessed, used_feats, guessed_ids, flag_used, already_won, slots


def build_postgame_reveal(
    index: AtlasLinkIndex,
    target_id: int,
    guesses: Sequence[str],
    *,
    max_clicks: int = MAX_CLICKS,
    seed: str = "",
    difficulty: AtlasLinkDifficulty = "normal",
) -> tuple[list[str], list[AtlasLinkRevealStep]]:
    """Replay a finished round to expose the under-the-hood candidate pool & narrowing steps."""
    clue_pool = set(index.eligible_ids)
    rem_unguessed = set(index.eligible_ids)
    used_feats: set[str] = set()
    used_cats: set[AtlasLinkCategory] = set()
    guessed_ids: set[int] = set()
    flag_used = False
    steps: list[AtlasLinkRevealStep] = []

    for raw in guesses:
        gid = index.resolve_country_id(raw)
        if gid is None or gid in guessed_ids:
            continue
        before_count = len(rem_unguessed)
        guessed_ids.add(gid)
        click_num = len(guessed_ids)
        if gid == target_id:
            steps.append(
                AtlasLinkRevealStep(
                    click_number=click_num,
                    candidates_before=before_count,
                    candidates_after=1,
                )
            )
            break
        rem_unguessed.discard(gid)
        clue, _heat, short_label, clue_pool, rem_unguessed, used_fk, used_flag_now = (
            _pick_clue_for_click(
                index,
                gid,
                target_id,
                clue_pool,
                rem_unguessed,
                used_feats,
                flag_used,
                click_number=click_num,
                seed=seed,
                difficulty=difficulty,
                used_cats=used_cats,
            )
        )
        if used_fk is not None:
            used_feats.add(used_fk)
        if used_flag_now:
            flag_used = True
        if not clue.is_dry_fallback and short_label:
            used_cats.add(clue.category)
        steps.append(
            AtlasLinkRevealStep(
                click_number=click_num,
                candidates_before=before_count,
                candidates_after=len(rem_unguessed),
            )
        )
        if click_num >= max_clicks:
            break

    final_candidates = (
        sorted(index.countries[cid].name for cid in rem_unguessed)
        if len(clue_pool) < len(index.eligible_ids)
        else []
    )
    return final_candidates, steps


def evaluate_turn(
    index: AtlasLinkIndex,
    target_id: int,
    previous_guesses: Sequence[str],
    new_guess: str,
    max_clicks: int = MAX_CLICKS,
    *,
    seed: str = "",
    difficulty: AtlasLinkDifficulty = "normal",
) -> tuple[
    AtlasLinkGuessRecord,
    list[AtlasLinkCategorySlot],
    bool,
    bool,
    int,
    bool,
    list[str],
]:
    guess_id = index.resolve_country_id(new_guess)
    if guess_id is None:
        raise ValueError(f"Unknown country: {new_guess}")

    clue_pool, rem_unguessed, used_feats, guessed_ids, flag_used, already_won, slots = (
        replay_state(
            index,
            target_id,
            previous_guesses,
            max_clicks=max_clicks,
            seed=seed,
            difficulty=difficulty,
        )
    )
    if already_won:
        raise ValueError("Game is already won.")
    if len(guessed_ids) >= max_clicks:
        raise ValueError("No clicks remaining.")
    if guess_id in guessed_ids:
        raise ValueError(f"You already checked {index.countries[guess_id].name}.")

    click_number = len(guessed_ids) + 1
    guess_entry = index.countries[guess_id]
    before_count = len(rem_unguessed)

    if guess_id == target_id:
        points = max(100, 1100 - click_number * 100)
        record = AtlasLinkGuessRecord(
            click_number=click_number,
            country_name=guess_entry.name,
            iso2=guess_entry.iso2,
            correct=True,
            clue=None,
            heat="win",
            candidates_before=before_count if difficulty != "hard" else None,
            candidates_after=1 if difficulty != "hard" else None,
        )
        ordered_slots = [slots[cat_id] for cat_id, _ in CATEGORY_SLOTS]
        return record, ordered_slots, True, True, points, flag_used, []

    rem_unguessed.discard(guess_id)
    used_cats = {cat for cat, slot in slots.items() if slot.clues}
    clue, heat, short_label, new_clue_pool, new_rem, _fk, used_flag_now = (
        _pick_clue_for_click(
            index,
            guess_id,
            target_id,
            clue_pool,
            rem_unguessed,
            used_feats,
            flag_used,
            click_number=click_number,
            seed=seed,
            difficulty=difficulty,
            used_cats=used_cats,
        )
    )
    flag_used_after = flag_used or used_flag_now
    if not clue.is_dry_fallback and short_label:
        _apply_clue_to_slots(slots, clue, short_label)

    candidate_countries = (
        sorted(index.countries[cid].name for cid in new_rem)
        if difficulty != "hard" and len(new_clue_pool) < len(index.eligible_ids)
        else []
    )

    record = AtlasLinkGuessRecord(
        click_number=click_number,
        country_name=guess_entry.name,
        iso2=guess_entry.iso2,
        correct=False,
        clue=clue,
        heat=heat,
        candidates_before=before_count if difficulty != "hard" else None,
        candidates_after=len(new_rem) if difficulty != "hard" else None,
    )
    is_game_over = click_number >= max_clicks
    ordered_slots = [slots[cat_id] for cat_id, _ in CATEGORY_SLOTS]
    return (
        record,
        ordered_slots,
        is_game_over,
        False,
        0,
        flag_used_after,
        candidate_countries,
    )
