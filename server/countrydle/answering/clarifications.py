"""Spoiler-free player clarifications generated directly from AST plans."""

from __future__ import annotations

import sqlite3

from countrydle.answering.db import find_country


def generate_plan_clarification(
    plan: dict,
    answer: bool,
    conn: sqlite3.Connection | None = None,
) -> str | None:
    """Generate a clean, grammatical English clarification directly from AST plan node."""
    if not isinstance(plan, dict):
        return None

    op = plan.get("operator")
    left = plan.get("left") or {}
    right = plan.get("right") or {}
    rel = left.get("relation") if isinstance(left, dict) else None
    val = right.get("value") if isinstance(right, dict) else None
    entity = right.get("entity") if isinstance(right, dict) else None

    # Handle negation wrapper
    if op == "not":
        child = plan.get("condition") or (plan.get("args") and isinstance(plan.get("args")[0], dict) and plan.get("args")[0])
        if child:
            return generate_plan_clarification(child, not answer, conn=conn)
        if rel in ("marine_access", "water_access"):
            return "The country is landlocked." if answer else "The country has access to the sea/ocean."

    # Handle compound boolean nodes (or/any/and/all)
    if op in ("or", "any", "and", "all"):
        args = [a for a in (plan.get("conditions") or plan.get("args") or []) if isinstance(a, dict)]
        if args:
            # Check for "entirely in <H> Hemisphere": AND(contains(hemisphere, H), NOT(contains(hemisphere, opposite(H))))
            if op in ("and", "all") and len(args) == 2:
                _OPPOSITE_HEMISPHERE = {
                    "Northern": "Southern",
                    "Southern": "Northern",
                    "Eastern": "Western",
                    "Western": "Eastern",
                }
                pos_hem = None
                neg_hem = None
                for a in args:
                    if (
                        a.get("operator") == "contains"
                        and isinstance(a.get("left"), dict)
                        and a["left"].get("relation") == "hemisphere"
                        and isinstance(a.get("right"), dict)
                        and a["right"].get("value") in _OPPOSITE_HEMISPHERE
                    ):
                        pos_hem = a["right"]["value"]
                    elif a.get("operator") == "not":
                        inner = a.get("condition") or (
                            a.get("args") and isinstance(a["args"][0], dict) and a["args"][0]
                        )
                        if (
                            isinstance(inner, dict)
                            and inner.get("operator") == "contains"
                            and isinstance(inner.get("left"), dict)
                            and inner["left"].get("relation") == "hemisphere"
                            and isinstance(inner.get("right"), dict)
                            and inner["right"].get("value") in _OPPOSITE_HEMISPHERE
                        ):
                            neg_hem = inner["right"]["value"]
                if pos_hem and neg_hem and _OPPOSITE_HEMISPHERE.get(pos_hem) == neg_hem:
                    return (
                        f"The country is entirely in the {pos_hem} Hemisphere."
                        if answer
                        else f"The country is not entirely in the {pos_hem} Hemisphere."
                    )

            all_simple_leaves = all(
                isinstance(a.get("left"), dict) and a.get("operator") not in ("not", "and", "or", "any", "all")
                for a in args
            )
            arg_rels = {a.get("left", {}).get("relation") for a in args if isinstance(a.get("left"), dict)} if all_simple_leaves else set()
            arg_vals = [
                str(a.get("right", {}).get("value") or a.get("right", {}).get("entity") or "")
                for a in args
                if isinstance(a.get("right"), dict) and (a.get("right", {}).get("value") or a.get("right", {}).get("entity"))
            ]
            conj = " and " if op in ("and", "all") else " or "
            if arg_rels and arg_rels.issubset({"continent", "geographic_area", "region", "subregion"}) and arg_vals:
                val_set = set(arg_vals)
                if op in ("or", "any") and val_set == {"Europe", "Asia"}:
                    target = "Eurasia"
                elif op in ("or", "any") and val_set == {"North America", "South America"}:
                    target = "the Americas"
                else:
                    target = conj.join(arg_vals)
                return f"The country is located in {target}." if answer else f"The country is not located in {target}."
            if arg_rels and arg_rels.issubset({"water_access", "marine_access"}):
                if arg_vals:
                    target = conj.join(arg_vals)
                    return f"The country has access to {target}." if answer else f"The country does not have access to {target}."
                if all(a.get("operator") == "exists" for a in args):
                    return "The country has direct coastline access to the sea." if answer else "The country is landlocked."
            if arg_rels == {"name"} and op in ("or", "any") and all(a.get("operator") == "starts_with" for a in args) and arg_vals:
                letters = [v.strip().upper() for v in arg_vals if len(v.strip()) == 1]
                is_contiguous_range = (
                    len(letters) == len(arg_vals)
                    and len(letters) >= 3
                    and all(ord(letters[i + 1]) == ord(letters[i]) + 1 for i in range(len(letters) - 1))
                )
                if is_contiguous_range:
                    return (
                        f"The country name starts with a letter from {letters[0]} to {letters[-1]}."
                        if answer
                        else f"The country name does not start with a letter from {letters[0]} to {letters[-1]}."
                    )
                display_vals = [v.strip().upper() if len(v.strip()) == 1 else v for v in arg_vals]
                joined = ", ".join(display_vals[:-1]) + f", or {display_vals[-1]}" if len(display_vals) > 1 else display_vals[0]
                return (
                    f"The country name starts with {joined}."
                    if answer
                    else f"The country name does not start with {joined}."
                )
            if arg_rels == {"borders_country"} and arg_vals:
                target = conj.join(arg_vals)
                return f"The country borders {target}." if answer else f"The country does not border {target}."
            if arg_rels == {"membership"} and arg_vals:
                target = conj.join(arg_vals)
                return f"The country is a member of {target}." if answer else f"The country is not a member of {target}."
            if arg_rels == {"hemisphere"} and arg_vals:
                if op in ("and", "all") and set(arg_vals) == {"Northern", "Southern"}:
                    return "The country crosses the equator." if answer else "The country does not cross the equator."
                target = conj.join(f"the {v} Hemisphere" for v in arg_vals)
                return f"The country is in {target}." if answer else f"The country is not in {target}."
            if arg_rels == {"dominant_religion"} and arg_vals:
                val_set = set(arg_vals)
                if op in ("or", "any") and (
                    "Christianity" in val_set
                    or val_set.issubset({"Catholic", "Orthodox", "Protestant", "Christianity"})
                ):
                    return (
                        "The dominant religion is Christianity."
                        if answer
                        else "The dominant religion is not Christianity."
                    )
                target = conj.join(arg_vals)
                return (
                    f"The dominant religion is {target}."
                    if answer
                    else f"The dominant religion is not {target}."
                )

    # Direct Country Name / Identity
    if rel == "name":
        if op == "equals" and val:
            return f"The country is {val}." if answer else f"The country is not {val}."
        if op == "ends_with" and val:
            clean_val = str(val).lstrip("-").strip() or str(val)
            return f"The country name ends with “{clean_val}”." if answer else f"The country name does not end with “{clean_val}”."
        if op == "starts_with" and val:
            clean_val = str(val).rstrip("-").strip() or str(val)
            return f"The country name starts with “{clean_val}”." if answer else f"The country name does not start with “{clean_val}”."
        if op == "contains_text" and val:
            clean_val = str(val).strip("-").strip() or str(val)
            return f"The country name contains “{clean_val}”." if answer else f"The country name does not contain “{clean_val}”."
        if op == "has_space":
            return "The country name contains a space." if answer else "The country name does not contain a space."
        if op == "has_hyphen":
            return "The country name contains a hyphen." if answer else "The country name does not contain a hyphen."
        if op in ("word_count_equals", "word_count_greater_than", "word_count_less_than") and val is not None:
            n = int(val)
            unit = "word" if n == 1 else "words"
            phrase = {"word_count_equals": f"exactly {n} {unit}", "word_count_greater_than": f"more than {n} {unit}", "word_count_less_than": f"fewer than {n} {unit}"}[op]
            return f"The country name has {phrase}." if answer else f"The country name does not have {phrase}."
        if op in ("char_count_equals", "char_count_greater_than", "char_count_less_than") and val is not None:
            n = int(val)
            unit = "letter" if n == 1 else "letters"
            phrase = {"char_count_equals": f"exactly {n} {unit}", "char_count_greater_than": f"more than {n} {unit}", "char_count_less_than": f"fewer than {n} {unit}"}[op]
            return f"The country name has {phrase}." if answer else f"The country name does not have {phrase}."

    # Geography: Continents & Regions
    if rel in ("continent", "geographic_area", "region", "subregion"):
        target = val or "this region"
        return f"The country is located in {target}." if answer else f"The country is not located in {target}."

    # Borders
    if rel == "borders_country":
        if op == "exists":
            return (
                "The country borders another country."
                if answer
                else "The country does not border any other country."
            )
        if op in ("equals", "greater_than", "greater_than_or_equal", "less_than", "less_than_or_equal") and isinstance(val, (int, float)):
            n = int(val) if float(val).is_integer() else val
            unit = "country" if n == 1 else "countries"
            if op == "equals":
                return f"The country borders exactly {n} {unit}." if answer else f"The country does not border exactly {n} {unit}."
            if op == "greater_than":
                return f"The country borders more than {n} {unit}." if answer else f"The country does not border more than {n} {unit}."
            if op == "greater_than_or_equal":
                return f"The country borders at least {n} {unit}." if answer else f"The country borders fewer than {n} {unit}."
            if op == "less_than":
                return f"The country borders fewer than {n} {unit}." if answer else f"The country does not border fewer than {n} {unit}."
            if op == "less_than_or_equal":
                return f"The country borders at most {n} {unit}." if answer else f"The country borders more than {n} {unit}."
        target = val or entity or "that country"
        return f"The country borders {target}." if answer else f"The country does not border {target}."

    # Water & Sea Access
    if rel in ("water_access", "marine_access"):
        if op == "exists":
            return "The country has direct coastline access to the sea." if answer else "The country is landlocked."
        if val == "Ocean":
            return "The country has direct coastline access to an ocean." if answer else "The country does not have direct coastline access to an ocean."
        if val == "Sea":
            return "The country has direct coastline access to the sea." if answer else "The country does not have direct access to the sea."
        if val:
            return f"The country has access to {val}." if answer else f"The country does not have access to {val}."
        return "The country has direct coastline access to the sea." if answer else "The country is landlocked."

    # Islands
    if rel == "is_island":
        return "The country is an island / archipelago." if answer else "The country is not an island country."

    # Coordinates & Hemispheres & Directions
    if rel == "hemisphere":
        if val in ("Northern", "Southern", "Eastern", "Western"):
            return f"The country is in the {val} Hemisphere." if answer else f"The country is not in the {val} Hemisphere."

    if op in ("north_of", "south_of", "east_of", "west_of"):
        axis = "latitude" if op in ("north_of", "south_of") else "longitude"
        ref_coord = None
        if entity and conn is not None:
            other_country = find_country(conn, entity)
            if other_country is not None:
                ref_coord = other_country[axis]
        elif isinstance(val, (int, float)):
            ref_coord = float(val)

        if ref_coord is not None:
            positive, negative = ("N", "S") if axis == "latitude" else ("E", "W")
            cardinal = positive if ref_coord >= 0 else negative
            coord_text = f"{round(abs(ref_coord))}°{cardinal}"
            phrases = {
                "south_of": (
                    f"The country is below {coord_text} (anywhere below this line).",
                    f"The country is not below {coord_text} (at or above this line).",
                ),
                "north_of": (
                    f"The country is above {coord_text} (anywhere above this line).",
                    f"The country is not above {coord_text} (at or below this line).",
                ),
                "west_of": (
                    f"The country is west of {coord_text} (anywhere left of this line).",
                    f"The country is not west of {coord_text} (at or right of this line).",
                ),
                "east_of": (
                    f"The country is east of {coord_text} (anywhere right of this line).",
                    f"The country is not east of {coord_text} (at or left of this line).",
                ),
            }
            return phrases[op][0 if answer else 1]

        target = entity or val or "that country"
        fallback_phrases = {
            "south_of": (
                f"The country is south of {target} (anywhere below its latitude line).",
                f"The country is not south of {target} (at or above its latitude line).",
            ),
            "north_of": (
                f"The country is north of {target} (anywhere above its latitude line).",
                f"The country is not north of {target} (at or below its latitude line).",
            ),
            "west_of": (
                f"The country is west of {target} (anywhere left of its longitude line).",
                f"The country is not west of {target} (at or right of its longitude line).",
            ),
            "east_of": (
                f"The country is east of {target} (anywhere right of its longitude line).",
                f"The country is not east of {target} (at or left of its longitude line).",
            ),
        }
        return fallback_phrases[op][0 if answer else 1]

    # Capital
    if rel == "capital":
        target = val or "that capital"
        return f"The capital is {target}." if answer else f"The capital is not {target}."

    # Currency
    if rel == "currency":
        display = "US dollars / dollars" if val == "United States dollar" else (val or "that currency")
        return f"The country uses {display}." if answer else f"The country does not use {display}."

    # Government
    if rel == "government_type":
        target = val or "that government type"
        return f"The government type is {target}." if answer else f"The government type is not {target}."

    # Memberships / Alliances
    if rel == "membership":
        target = val or "that organization"
        return f"The country is a member of {target}." if answer else f"The country is not a member of {target}."

    # Historical Union / Empire / Colony
    if rel in ("historical_union", "historical_empire"):
        target = val or "that empire"
        return f"The country was part of {target}." if answer else f"The country was not part of {target}."

    # Flag colors & symbols
    if rel == "flag_color":
        target = val or "that color"
        return f"The country's flag contains {target}." if answer else f"The country's flag does not contain {target}."
    if rel == "flag_symbol":
        target = str(val).replace("_", " ") if val else "that symbol"
        return f"The country's flag features {target}." if answer else f"The country's flag does not feature {target}."

    # Major rivers
    if rel == "major_rivers":
        target = val or "that river"
        return f"The {target} flows through the country." if answer else f"The {target} does not flow through the country."

    # Languages
    if rel in ("languages", "official_language"):
        target = val or "that language"
        return f"{target} is an official/co-official language of the country." if answer else f"{target} is not an official language of the country."

    # Religion
    if rel == "dominant_religion":
        target = val or "that religion"
        return f"The dominant religion is {target}." if answer else f"The dominant religion is not {target}."

    # Driving Side
    if rel == "driving_side":
        side = val or "that side"
        return f"Traffic drives on the {side} side." if answer else f"Traffic does not drive on the {side} side."

    # Population & Area Comparisons (both numeric values and entity comparisons)
    if rel in ("population", "area"):
        is_more = op in ("greater_than", "greater_than_or_equal", "more_than", "larger_than")
        if entity:
            metric = "a larger area" if rel == "area" else "a larger population"
            if is_more:
                return f"The country has {metric} than {entity}." if answer else f"The country does not have {metric} than {entity}."
            metric_less = "a smaller area" if rel == "area" else "a smaller population"
            return f"The country has {metric_less} than {entity}." if answer else f"The country does not have {metric_less} than {entity}."
        if val is not None:
            comp = {
                "greater_than": "more than",
                "greater_than_or_equal": "at least",
                "less_than": "less than",
                "less_than_or_equal": "at most",
                "equals": "exactly",
            }.get(op, "more than" if is_more else "less than")
            unit = " km²" if rel == "area" else ""
            formatted_val = f"{val:,}{unit}" if isinstance(val, (int, float)) else str(val)
            return (
                f"The country has {comp} {formatted_val} {rel}."
                if answer
                else f"The country does not have {comp} {formatted_val} {rel}."
            )
    return None
