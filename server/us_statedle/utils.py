import asyncio
import time
import qdrant
from typing import List, Tuple
from utils.ai_clients import gemini_json

from sqlalchemy.ext.asyncio import AsyncSession

from db.models import USState, USStatedleDay, User
from schemas.us_statedle import USStateQuestionCreate, USStateQuestionEnhanced
from db.repositories.us_state import USStateRepository
from local_kb_question import LocalModeConfig, QuestionPlan, analyze_question, execute_plan, ROOT_DIR


LOCAL_CONFIG = LocalModeConfig(
    mode_name="USStatedle",
    entity_label="US state",
    target_entity="target_state",
    db_path=ROOT_DIR / "data" / "us_state_facts.sqlite",
    table="us_states",
    name_column="name",
    scalar_relations={
        "name": "name",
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
    },
    list_relations={
        "borders_state": ("us_state_borders_states", "border_state_name"),
        "borders_country": ("us_state_borders_countries", "country_name"),
        "water_access": ("us_state_water_access", "water_body"),
        "major_rivers": ("us_state_major_rivers", "river_name"),
        "mountain_ranges": ("us_state_mountain_ranges", "range_name"),
        "major_highways": ("us_state_major_highways", "highway_name"),
        "regional_labels": ("us_state_regional_labels", "label"),
    },
    entity_list_relations=frozenset({"borders_state"}),
    supported_relations=[
        "name", "region", "division", "regional_labels", "borders_state", "borders_country", "water_access",
        "is_coastal", "population", "area", "latitude", "longitude", "major_rivers",
        "mountain_ranges", "admission_year", "admission_order", "nickname", "major_highways",
        "civil_war_side",
    ],
    language="English or Polish",
    fk_column="state_id",
    mode_notes=(
        "- Generic access to any ocean/sea, being coastal, or bordering an ocean "
        "('dostęp do oceanu', 'nad oceanem', 'coastal') means the boolean is_coastal == 1. "
        "This applies equally to NEGATED questions: negate the is_coastal predicate. "
        "Never compare water_access with generic 'Ocean' or 'Sea'; that list holds specific named water bodies "
        "and also inland lakes. An inland lake alone does not imply ocean/sea access.\n"
        "- Broad access to the named Atlantic Ocean includes Gulf of Mexico coastline: "
        "use OR of contains_exact(water_access, 'Atlantic Ocean') and "
        "contains_exact(water_access, 'Gulf of Mexico'). Example plan: "
        "[{\"operator\":\"contains_exact\",\"left\":{\"entity\":\"target_state\",\"relation\":\"water_access\"},\"right\":{\"value\":\"Atlantic Ocean\"}},"
        "{\"operator\":\"contains_exact\",\"left\":{\"entity\":\"target_state\",\"relation\":\"water_access\"},\"right\":{\"value\":\"Gulf of Mexico\"}},"
        "{\"operator\":\"or\",\"args\":[0,1]}]. "
        "Negated broad access must negate the whole OR, not just the Atlantic membership node. "
        "Preserve every condition and conjunction in compound queries; do not replace the whole query with its ocean-access clause.\n"
        "- Direct coastline, bordering/touching a named water body, and explicitly direct access "
        "use contains_exact on water_access for that body only. Mississippi has Gulf of Mexico "
        "coastline and broad Atlantic access, but does NOT border the Atlantic Ocean and is NOT "
        "East Coast; Florida has both direct Atlantic and Gulf coastline. "
        "Never infer East Coast from broad Atlantic access. "
        "Access to other named waters (Pacific Ocean, Gulf of Mexico, Lake Michigan, etc.) "
        "uses contains_exact on water_access for the named body.\n"
        "- For broad labels such as East Coast, West Coast, Gulf Coast, Great Lakes, "
        "Pacific Northwest, Southwest, Great Plains, Appalachia, Deep South, Four Corners, Sun Belt, "
        "Mid-Atlantic or Upper Midwest, prefer relation regional_labels (e.g. 'on the four corners' / "
        "'four corners state' uses contains_exact(regional_labels, 'Four Corners')).\n"
        "- Official US Census region values (scalar 'region'): 'Northeast', 'Midwest', 'South', 'West'. "
        "Questions like 'Is it in the West?', 'Is it in the South?', 'Is it in the Midwest?', and "
        "'Is it in the Northeast?' are ALWAYS valid official-region questions (equals(target_state.region, ...)); never clarify them. "
        "Do not confuse 'Northeast' with the narrower Mid-Atlantic or New England divisions/labels. "
        "Use canonical spelling 'Northeast' in regional_labels comparisons too. "
        "Negation applies to that same region predicate. Informal/coastal/cultural regions "
        "should use regional_labels and retain their distinct meanings.\n"
        "- Bare US state names in English or Polish (e.g. 'New Mexico', 'Nowy Jork') are valid direct identity yes/no questions (equals(target_state.name, ...)).\n"
        "- Players sometimes refer to target_state as 'the country', 'this country', 'the area', or 'it'.\n"
        "- Landlocked/inland questions ('is it landlocked?', 'is it inland?', 'czy jest śródlądowy?') ALWAYS use is_coastal == 0 (never water_access; Great Lakes do NOT make a state coastal).\n"
        "- Questions like 'Is it a Dakota/Carolina/Virginia?' check contains_text(target_state.name, 'Dakota'), not regional_labels.\n"
        "- 'west/east of the Mississippi River' refers to the river, NOT the state of Mississippi: route fallback, never compare longitude against state Mississippi.\n"
        "- Compound border-or-identity questions ('does it border or is it Tennessee?') are valid or(contains_exact(borders_state, 'Tennessee'), equals(name, 'Tennessee')).\n"
        "- Broad directional questions not matching an official US Census region (e.g. 'northern US', 'eastern half', 'western half') are valid fallback questions, not clarify.\n"
        "- For the original 13 colonies, use: admission_order <= 13.\n"
        "- For major_highways, use short designations like 'I-95', 'I-80', 'I-10', 'I-5'.\n"
        "- For major_rivers, use the simple river name without the suffix 'River' (e.g. 'Mississippi', 'Colorado', 'Missouri', 'Ohio').\n"
        "- For nickname, omit the leading 'The' (e.g. 'Golden State', 'Lone Star State').\n"
        "- The area relation stores area in square miles (area_sq_mi). If a question asks in square kilometers (km2 / km² / tys. km2), convert to square miles by dividing by 2.59 (e.g. 200,000 km² ≈ 77,220 sq mi)."
    ),
)


def question_enhanced_from_plan(original_question: str, plan: QuestionPlan) -> USStateQuestionEnhanced:
    return USStateQuestionEnhanced(
        original_question=original_question,
        valid=plan.valid,
        question=plan.improved_question or original_question,
        intent=plan.explanation,
        required_info=", ".join(sorted(set(plan.plan and []))) if False else plan.fallback_reason,
        explanation=plan.explanation if not plan.valid else None,
    )


async def analyze_and_answer_locally(
    question: str, day_state: USStatedleDay, user: User | None, session: AsyncSession,
    *, strict_errors: bool = False, evidence: dict | None = None,
):
    state: USState = await USStateRepository(session).get(day_state.us_state_id)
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
        return USStateQuestionCreate(
            user_id=user.id if user else None,
            day_id=day_state.id,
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
        answer = await asyncio.to_thread(execute_plan, LOCAL_CONFIG, state.name, plan)
    except Exception:
        if strict_errors:
            raise
        return None, plan
    finally:
        if evidence is not None:
            evidence["local_duration_ms"] = (time.perf_counter() - local_started) * 1000
    if answer is None:
        return None, plan
    return USStateQuestionCreate(
        user_id=user.id if user else None,
        day_id=day_state.id,
        original_question=question,
        question=answer.question,
        valid=True,
        answer=answer.answer,
        clarification=answer.clarification,
        explanation=answer.explanation,
        context="local_kb:" + ",".join(answer.relations),
        intent=plan.explanation,
        required_info=", ".join(answer.relations),
        map_highlight=answer.map_highlight,
    ), plan


async def enhance_question(question: str) -> USStateQuestionEnhanced:
    system_prompt = """
You are an AI assistant for a game where players guess a US State by asking True/False questions. 
Your task is to:

1. Receive a user's question.
2. Retrieve the meaning of the user's question.
3. Determine if it is a valid True/False question about a possible US State.
4. Questions asking if the state is a specific state (e.g., "Is it Pennsylvania?") are VALID.
5. If it's valid, then:
    - Simplify the question to its most basic form while keeping the user's meaning.
    - Define the "intent" of the question (e.g., "Checking geographic location", "Checking state history").
    - List the "required_info" needed to answer this question (e.g., "The region where the state is located", "List of bordering states").
6. If it's not valid, then provide an explanation why the question is not valid.

Instructions:
- The player may refer to the selected state in various ways, including:
    - Talking about themselves or referring to being in the state: "Am I ...?", "Do I ...?" etc.
    - Using "it/this/that": "Is it ...?", "Does it ...?", "Is this ...?", "Is that ...?" etc.
    - Using "the state": "Is the state ...?", "Does the state ...?", etc.
    - Using "here" or "there": "is here ...?", "is there ...?", etc.
    - Using short forms: "in ...?", "is ...?" etc.
    - In different languages (e.g., Polish, Spanish, French).
- Always respond in English.
- The improved question must always have "the state" as the subject of the sentence.
- Check if the question makes sense and is a valid query about a US state.

### Output Format (Strict JSON):
{
  "question": "Simplified English T/F question",
  "intent": "Detailed description of the user's intention and what they are trying to find out",
  "required_info": "Specific data points needed from the database",
  "valid": true,
  "explanation": null
}
-- OR if invalid --
{
  "question": null,
  "intent": null,
  "required_info": null,
  "valid": false,
  "explanation": "Clear reason why the question is invalid (e.g., not a T/F question, gibberish)"
}

### Examples
User's Question: Is it in the South?
Output: 
{
  "question": "Is the state located in the South?",
  "intent": "The user wants to verify if the target state is located within the Southern region of the United States.",
  "required_info": "The region where the state is located",
  "valid": true
}

User's Question: Is it Pennsylvania?
Output: 
{
  "question": "Is the state Pennsylvania?",
  "intent": "The user is making a direct guess to see if the target state is Pennsylvania.",
  "required_info": "The name of the state",
  "valid": true
}

User's Question: Is it California, Texas or Florida?
Output: {"question": "Is the state one of the following: California, Texas, or Florida?", "intent": "The user is providing a list of states and wants to know if the target state is one of them.", "required_info": "The name of the state", "valid": true, "explanation": null}

User's Question: Tell me about its history
Output:
{
  "explanation": "This is not a True/False question.",
  "valid": false
}
"""

    question_prompt = f"""User's Question: {question}"""

    answer_dict = await asyncio.to_thread(gemini_json, system_prompt, question_prompt, max_output_tokens=768)
    return USStateQuestionEnhanced(
        original_question=question,
        valid=answer_dict["valid"],
        question=answer_dict.get("question", None),
        intent=answer_dict.get("intent", None),
        required_info=answer_dict.get("required_info", None),
        explanation=answer_dict.get("explanation") or ("No explanation provided." if not answer_dict["valid"] else None),
    )



def answer_prompts(
    question: USStateQuestionEnhanced, entity_name: str, context: str,
) -> tuple[str, str]:
    """Build the shared daily and explicit-target answer instructions."""
    system_prompt = f"""
You are an AI assistant in a game where players try to guess a US State by asking True/False questions. 
Your task is to:
1. Receive a valid True/False question from the player.
2. Use the provided state and context to answer the question accurately.

Instructions:
- Base your answers primarily on the provided context. If the context does not contain enough information, use your general knowledge to provide the most accurate answer possible.
- If you cannot determine the answer even with general knowledge, set "answer" to null.
- Incorporate any relevant details from the provided context about the state into your explanations.
- Write the explanation in English regardless of the question's language.
- A state never borders or neighbors itself; if the secret state IS [X], answer "false".
- **Informative Explanations**: Write the `explanation` as factual information about the state that answers the question and provides details. Avoid starting with 'Yes' or 'No' or simply repeating the answer. The explanation should be an informative statement about the state that justifies the True/False answer (e.g., instead of 'Yes, it is in the South', use '{entity_name} is located in the Southeastern United States and is known for its humid subtropical climate.').
- **User Perspective**: If the user refers to themselves as the state (e.g., "Am I in the South?"), you should still answer about the state in the third person (e.g., "{entity_name} is in the South") to maintain a factual and informative tone.
- **Handle Logical 'OR' and Lists**: If a question contains 'or' or provides a list of options (e.g., 'Is it California or Texas?'), the answer is `true` if the target state matches **at least one** of those options.

### State to Guess: {entity_name}
### Question Intent: {question.intent}
### Required Information: {question.required_info}
### Context: 
[...]
{context}
[...]

### Output Format
Answer with JSON format and nothing else. Use the specific format:
{{
    "explanation": "Informative factual statement about the state.",
    "answer": true | false | null
}}
"""

    question_prompt = f"""User's Original Question: {question.original_question}
Simplified Question: {question.question}"""
    return system_prompt, question_prompt


def answer_question_for_entity(
    question: USStateQuestionEnhanced, entity_name: str, context: str, *,
    evidence: dict | None = None, request_timeout: float | None = None,
    model: str | None = None, deadline: float | None = None,
) -> dict:
    """Run the normal answer model for an explicit target, without daily state."""
    system_prompt, question_prompt = answer_prompts(question, entity_name, context)
    from utils.fallback_answers import get_answer
    return get_answer(
        system_prompt, question_prompt, evidence=evidence,
        request_timeout=request_timeout, deadline=deadline, model=model,
    )


async def ask_question(
    question: USStateQuestionEnhanced,
    day_state: USStatedleDay,
    user: User | None,
    session: AsyncSession,
    *,
    evidence: dict | None = None,
    use_cache: bool = True,
) -> Tuple[USStateQuestionCreate, List[float]]:
    state: USState = await USStateRepository(session).get(day_state.us_state_id)
    if hasattr(session, "commit") and callable(session.commit):
        commit_res = session.commit()
        if asyncio.iscoroutine(commit_res):
            await commit_res
    from utils.fallback import retrieve_and_answer
    answer_dict, context, question_vector = await retrieve_and_answer(
        question, state.name,
        cache_scope=("us_statedle", day_state.us_state_id) if use_cache else None,
        filter_key="us_state_id", filter_value=day_state.us_state_id,
        collection_name="us_states", context_limit=qdrant.US_STATEDLE_CONTEXT_LIMIT,
        session=session, answerer=answer_question_for_entity,
        prompt_builder=answer_prompts, evidence=evidence,
        game_date=getattr(day_state, "date", None),
    )
    question_create = USStateQuestionCreate(
        user_id=user.id if user else None,
        day_id=day_state.id,
        original_question=question.original_question,
        valid=question.valid,
        question=question.question,
        answer=answer_dict.get("answer"),
        explanation=answer_dict.get("explanation") or "No explanation provided.",
        context=context,
    )
    return question_create, question_vector
