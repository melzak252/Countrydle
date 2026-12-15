import asyncio
import re
import time
from typing import List, Tuple

from sqlalchemy.ext.asyncio import AsyncSession

from db.models import CountydleDay, EnglishCounty, User
from db.repositories.english_county import EnglishCountyRepository
from local_kb_question import (
    ENGLISH_COUNTY_ALIASES,
    LocalModeConfig,
    QuestionPlan,
    ROOT_DIR,
    _resolve_english_county_alias,
    analyze_question,
    build_clarification,
    execute_plan,
    norm,
)
from schemas.countydle import EnglishCountyQuestionCreate, EnglishCountyQuestionEnhanced

LOCAL_CONFIG = LocalModeConfig(
    mode_name="Countydle",
    entity_label="English ceremonial county",
    target_entity="target_county",
    db_path=ROOT_DIR / "data" / "english_county_facts.sqlite",
    table="english_counties",
    name_column="name",
    scalar_relations={
        "name": "name",
        "county_town": "county_town",
        "region": "region",
        "is_coastal": "is_coastal",
        "is_metropolitan": "is_metropolitan",
        "population": "population",
        "area": "area_km2",
        "latitude": "latitude",
        "longitude": "longitude",
    },
    list_relations={
        "borders_county": ("english_county_borders_counties", "border_county_name"),
        "borders_country": ("english_county_borders_countries", "country_name"),
        "water_access": ("english_county_water_access", "water_body"),
        "major_rivers": ("english_county_major_rivers", "river_name"),
        "major_cities": ("english_county_major_cities", "city_name"),
        "regional_labels": ("english_county_regional_labels", "label"),
    },
    entity_list_relations=frozenset({"borders_county"}),
    supported_relations=[
        "name",
        "county_town",
        "region",
        "is_coastal",
        "is_metropolitan",
        "population",
        "area",
        "latitude",
        "longitude",
        "borders_county",
        "borders_country",
        "water_access",
        "major_rivers",
        "major_cities",
        "regional_labels",
    ],
    language="English or Polish",
    fk_column="county_id",
    mode_notes=(
        "- There are 48 ceremonial counties of England.\n"
        "- Players often refer to target_county as 'the area', 'this country', or 'it'. "
        "When they ask about text patterns (e.g. 'does the area end in shire?'), apply ends_with/starts_with to target_county.name, not numeric area; "
        "when they ask directional positions (e.g. 'is the area in line with or below Essex?'), apply latitude/longitude comparisons, not numeric area.\n"
        "- Small fractional population numbers without a scale word (e.g. '1.5 mieszkańców') are ambiguous and require clarify for the unit (e.g. millions).\n"
        "- Bare ceremonial county names (e.g. 'Essex', 'South Yorkshire') are valid direct identity yes/no questions (equals(target_county.name, ...)).\n"
        "- Official region values (scalar 'region'): 'North East', 'North West', "
        "'Yorkshire and the Humber', 'East Midlands', 'West Midlands', 'East of England', "
        "'London', 'South East', 'South West'.\n"
        "- Broad directional questions map directly to regional_labels: "
        "'Northern England' / 'northern' / 'północna Anglia' -> 'Northern England'; "
        "'Southern England' / 'south England' / 'southern' / 'południowa Anglia' -> 'Southern England'; "
        "'Central England' / 'Midlands' / 'środkowa Anglia' -> 'Midlands'. Also supported in regional_labels: "
        "'Home Counties', 'West Country', 'East Anglia', 'Yorkshire', "
        "'Welsh Marches', 'Cotswolds', 'Lake District', 'Peak District', 'Thames Valley'.\n"
        "- For 'Western England' / 'west of England' / 'zachodnia część WB', map to "
        "or(region == 'South West', region == 'West Midlands', region == 'North West').\n"
        "- Generic coastal/sea access ('is it coastal?', 'czy ma dostęp do morza?', 'is it landlocked?') "
        "uses is_coastal == 1 (or negated for landlocked). Specific seas/channels ('North Sea', "
        "'English Channel', 'Irish Sea', 'Bristol Channel', 'Celtic Sea', 'Atlantic Ocean', 'The Solent') "
        "use contains_exact on water_access.\n"
        "- For metropolitan counties (Greater Manchester, Merseyside, South Yorkshire, Tyne and Wear, "
        "West Midlands, West Yorkshire), use is_metropolitan == 1.\n"
        "- For borders_county, use canonical ceremonial county names (e.g. 'Durham' not 'County Durham', "
        "'East Riding of Yorkshire', 'City of London', 'Tyne and Wear').\n"
        "- For borders_country, valid values are 'Scotland' and 'Wales' (normalize Polish 'Szkocja' -> 'Scotland', 'Walia' -> 'Wales').\n"
        "- For major_rivers, omit 'River' (e.g. 'Thames', 'Severn', 'Trent', 'Mersey', 'Tyne', 'Great Ouse', 'Avon').\n"
        "- Relative cardinal directions comparing position to another county or county town "
        "(e.g. 'north of London', 'west of Oxfordshire') use north_of/south_of on latitude and west_of/east_of on longitude."
    ),
)


_COUNTY_NUMBER_WORDS = {
    "zero": "0",
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "seven": "7",
    "eight": "8",
    "nine": "9",
    "ten": "10",
    "eleven": "11",
    "twelve": "12",
    "thirteen": "13",
    "fourteen": "14",
    "fifteen": "15",
    "sixteen": "16",
    "seventeen": "17",
    "eighteen": "18",
    "nineteen": "19",
    "twenty": "20",
}


def _clarification_numbers(text: str) -> set[str]:
    numbers = {
        value.replace(",", "")
        for value in re.findall(r"(?<!\w)\d[\d,]*(?:\.\d+)?(?!\w)", text)
    }
    numbers.update(
        _COUNTY_NUMBER_WORDS[word]
        for word in re.findall(r"\b[a-z]+\b", text.lower())
        if word in _COUNTY_NUMBER_WORDS
    )
    return numbers


def _county_name_aliases(county_name: str | None) -> set[str]:
    if not county_name:
        return set()
    canonical_name = _resolve_english_county_alias(county_name)
    return {
        county_name,
        canonical_name,
        *(
            alias
            for alias, target in ENGLISH_COUNTY_ALIASES.items()
            if norm(target) == norm(canonical_name)
        ),
    }


def _contains_county_name(text: str, county_name: str | None) -> bool:
    return any(
        re.search(rf"(?<!\w){re.escape(name)}(?!\w)", text, flags=re.IGNORECASE)
        for name in _county_name_aliases(county_name)
        if name
    )


def _county_literal_was_asked(value, question: str, relation: str) -> bool:
    if value is None or isinstance(value, (bool, int, float)):
        return True
    if not isinstance(value, str) or not value.strip():
        return False
    literal = value.strip()
    if re.fullmatch(r"[+-]?\d[\d,]*(?:\.\d+)?", literal):
        return True
    if relation in {"is_coastal", "is_metropolitan"} and norm(literal) in {
        "true", "false", "yes", "no", "tak", "nie",
    }:
        return True
    return bool(
        re.search(rf"(?<!\w){re.escape(literal)}(?!\w)", question, flags=re.IGNORECASE)
    )


def _county_local_operator_is_safe(node: dict, relation: str) -> bool:
    operator = node.get("operator")
    if not isinstance(operator, str):
        return False
    right = node.get("right", node.get("value"))
    value = (
        right.get("value", right.get("entity"))
        if isinstance(right, dict)
        else right
    )

    if relation == "name":
        return False
    if operator in {"equals", "contains_exact"}:
        return True
    if operator == "contains":
        return relation in {
            "borders_county",
            "borders_country",
            "water_access",
            "major_rivers",
            "major_cities",
            "regional_labels",
        }
    if operator == "exists":
        return value is None and relation in {
            "is_coastal",
            "is_metropolitan",
            "water_access",
            "major_rivers",
            "major_cities",
            "regional_labels",
        }
    numeric_value = (
        isinstance(value, (int, float)) and not isinstance(value, bool)
    ) or (
        isinstance(value, str)
        and re.fullmatch(r"[+-]?\d[\d,]*(?:\.\d+)?", value.strip()) is not None
    )
    numeric_comparisons = {
        "greater_than",
        "less_than",
        "greater_than_or_equal",
        "less_than_or_equal",
    }
    if numeric_value and operator in numeric_comparisons and relation in {
        "population",
        "area",
        "latitude",
        "longitude",
        "borders_county",
        "borders_country",
    }:
        return True
    if operator in {"north_of", "south_of"}:
        return relation == "latitude"
    if operator in {"east_of", "west_of"}:
        return relation == "longitude"
    return False


def _build_county_local_clarification(
    plan: QuestionPlan, answer: bool | None, county_name: str
) -> str | None:
    if not plan.valid or not plan.supported or type(answer) is not bool:
        return None

    root_plan = plan.plan
    node = root_plan[-1] if isinstance(root_plan, list) and root_plan else root_plan
    if not isinstance(node, dict):
        return None
    while node.get("operator") == "not":
        inner = node.get("condition") or node.get("operand")
        if isinstance(inner, int) and isinstance(root_plan, list) and 0 <= inner < len(root_plan):
            inner = root_plan[inner]
        if not isinstance(inner, dict):
            return None
        node = inner

    left = node.get("left")
    if (
        not isinstance(left, dict)
        or left.get("entity") != LOCAL_CONFIG.target_entity
        or left.get("relation") not in LOCAL_CONFIG.supported_relations
    ):
        return None
    relation = str(left.get("relation") or "")
    if not _county_local_operator_is_safe(node, relation):
        return None

    right = node.get("right", node.get("value"))
    literal = right.get("value", right.get("entity")) if isinstance(right, dict) else right
    if not _county_literal_was_asked(literal, plan.original_question, relation):
        return None

    clarification = build_clarification(LOCAL_CONFIG, plan, answer)
    if not clarification or _contains_county_name(clarification, county_name):
        return None
    if _clarification_numbers(clarification) - _clarification_numbers(plan.original_question):
        return None
    return clarification


def _county_third_person_clause(rest: str) -> str:
    match = re.match(r"([A-Za-z]+)(.*)", rest)
    if match is None:
        return rest
    verb, tail = match.groups()
    verb = verb.lower()
    irregular = {"be": "is", "do": "does", "go": "goes", "have": "has"}
    if verb in irregular:
        verb = irregular[verb]
    elif verb.endswith("y") and len(verb) > 1 and verb[-2] not in "aeiou":
        verb = verb[:-1] + "ies"
    elif verb.endswith(("s", "sh", "ch", "x", "z", "o")):
        verb += "es"
    else:
        verb += "s"
    return f"{verb}{tail}"


def _build_county_fallback_clarification(
    original_question: str, answer: bool | None, county_name: str
) -> str | None:
    if type(answer) is not bool or not isinstance(original_question, str):
        return None

    subjects = [r"this county", r"that county", r"the county(?: itself)?", r"it"]
    subjects.extend(
        rf"(?<!\w){re.escape(name)}(?!\w)"
        for name in sorted(_county_name_aliases(county_name), key=len, reverse=True)
    )
    subject_pattern = "(?:" + "|".join(subjects) + ")"
    question_text = re.sub(r"[?!.]+\s*$", "", original_question.strip()).strip()
    match = re.fullmatch(
        rf"\s*(?P<aux>is|was|has|does|did|can|could|will|would)\s+"
        rf"(?P<subject>{subject_pattern})\s+(?P<rest>[^?;\r\n]+?)\s*",
        question_text,
        flags=re.IGNORECASE,
    )
    if match is None:
        return None
    rest = match.group("rest").strip()
    if (
        not rest
        or re.search(
            r"\b(?:and|or|but|nor|no|not|never|without|neither|either)\b|n't|(?<!\d),(?!\d)",
            rest,
            flags=re.IGNORECASE,
        )
        or _contains_county_name(rest, county_name)
    ):
        return None
    if match.group("subject").lower() != "it" and re.match(
        r"(?:town|seat|name)\b", rest, flags=re.IGNORECASE
    ):
        return None

    auxiliary = match.group("aux").lower()
    negative = {
        "is": "is not",
        "was": "was not",
        "has": "has not",
        "does": "does not",
        "did": "did not",
        "can": "cannot",
        "could": "could not",
        "will": "will not",
        "would": "would not",
    }
    if auxiliary == "does" and answer:
        return f"The county {_county_third_person_clause(rest)}."
    predicate = negative[auxiliary] if not answer else auxiliary
    return f"The county {predicate} {rest}."


def question_enhanced_from_plan(
    original_question: str, plan: QuestionPlan
) -> EnglishCountyQuestionEnhanced:
    return EnglishCountyQuestionEnhanced(
        original_question=original_question,
        valid=plan.valid,
        question=plan.improved_question or original_question,
        intent=plan.explanation,
        required_info=plan.fallback_reason,
        explanation=plan.explanation if not plan.valid else None,
    )


async def analyze_and_answer_locally(
    question: str,
    day_county: CountydleDay,
    user: User | None,
    session: AsyncSession,
    *,
    strict_errors: bool = False,
    evidence: dict | None = None,
):
    county: EnglishCounty = await EnglishCountyRepository(session).get(day_county.county_id)
    if hasattr(session, "commit") and callable(session.commit):
        commit_res = session.commit()
        if asyncio.iscoroutine(commit_res):
            await commit_res
    planner_kwargs = {"strict_errors": True, "use_cache": False} if strict_errors else {}
    if evidence is not None:
        planner_evidence = evidence.setdefault("planner", {})
        planner_kwargs["evidence"] = planner_evidence
        planner_started = time.perf_counter()
    try:
        plan = await asyncio.to_thread(analyze_question, question, LOCAL_CONFIG, **planner_kwargs)
    finally:
        if evidence is not None:
            planner_evidence["duration_ms"] = (time.perf_counter() - planner_started) * 1000
    if not plan.valid:
        return EnglishCountyQuestionCreate(
            user_id=user.id if user else None,
            day_id=day_county.id,
            original_question=question,
            question=plan.improved_question,
            valid=False,
            answer=None,
            explanation=plan.explanation or plan.fallback_reason or "Invalid question.",
            context="local_planner:invalid",
            intent=plan.explanation,
            required_info=plan.fallback_reason,
        ), plan
    if strict_errors and plan.supported and plan.plan and not LOCAL_CONFIG.db_path.is_file():
        raise RuntimeError("Local facts are unavailable")
    if evidence is not None:
        local_started = time.perf_counter()
    try:
        answer = await asyncio.to_thread(execute_plan, LOCAL_CONFIG, county.name, plan)
    except Exception:
        if strict_errors:
            raise
        return None, plan
    finally:
        if evidence is not None:
            evidence["local_duration_ms"] = (time.perf_counter() - local_started) * 1000
    if answer is None:
        return None, plan
    clarification = _build_county_local_clarification(plan, answer.answer, county.name)
    return EnglishCountyQuestionCreate(
        user_id=user.id if user else None,
        day_id=day_county.id,
        original_question=question,
        question=answer.question,
        valid=True,
        answer=answer.answer,
        explanation=answer.explanation,
        clarification=clarification,
        context="local_kb:" + ",".join(answer.relations),
        intent=plan.explanation,
        required_info=", ".join(answer.relations),
        map_highlight=answer.map_highlight,
    ), plan


def answer_prompts(
    question: EnglishCountyQuestionEnhanced, entity_name: str, context: str
) -> tuple[str, str]:
    system_prompt = f"""
You are the game master for Countydle (English Ceremonial Counties). Answer the yes/no question
about the specified English ceremonial county using the supplied context and your general knowledge
of English geography, history, and administration. Interpret Polish and English questions identically.
Write the explanation in English.

Target county: {entity_name}
Question intent: {question.intent}
Required information: {question.required_info}
Context:
{context}

Find facts that confirm or contradict the proposition. If the answer cannot be determined with high
confidence, set answer to null. For this game a county borders itself. Treat "or" and lists as
inclusive: any matching option is enough. Answer about the county in the third person. Provide an
informative factual explanation supporting the answer rather than starting with yes or no.

Return strict JSON: {{"explanation": "Informative factual statement in English.", "answer": true | false | null}}
"""
    question_prompt = f"""Original user question: {question.original_question}
Simplified question: {question.question}"""
    return system_prompt, question_prompt


def answer_question_for_entity(
    question: EnglishCountyQuestionEnhanced,
    entity_name: str,
    context: str,
    *,
    evidence: dict | None = None,
    request_timeout: float | None = None,
    model: str | None = None,
    deadline: float | None = None,
) -> dict:
    system_prompt, question_prompt = answer_prompts(question, entity_name, context)
    from utils.fallback_answers import get_answer

    return get_answer(
        system_prompt,
        question_prompt,
        evidence=evidence,
        request_timeout=request_timeout,
        deadline=deadline,
        model=model,
    )


async def ask_question(
    question: EnglishCountyQuestionEnhanced,
    day_county: CountydleDay,
    user: User | None,
    session: AsyncSession,
    *,
    evidence: dict | None = None,
    use_cache: bool = True,
) -> Tuple[EnglishCountyQuestionCreate, List[float]]:
    county: EnglishCounty = await EnglishCountyRepository(session).get(day_county.county_id)
    if hasattr(session, "commit") and callable(session.commit):
        commit_res = session.commit()
        if asyncio.iscoroutine(commit_res):
            await commit_res
    answer_dict = await asyncio.to_thread(
        answer_question_for_entity,
        question,
        county.name,
        "",
        evidence=evidence,
    )
    answer = answer_dict.get("answer")
    clarification = _build_county_fallback_clarification(
        question.original_question, answer, county.name
    )
    question_create = EnglishCountyQuestionCreate(
        user_id=user.id if user else None,
        day_id=day_county.id,
        original_question=question.original_question,
        valid=question.valid,
        question=question.question,
        answer=answer,
        explanation=answer_dict.get("explanation") or "No explanation provided.",
        clarification=clarification,
        context="fallback:general_knowledge",
    )
    return question_create, []
