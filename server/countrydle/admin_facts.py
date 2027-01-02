"""Admin routes for reading, editing and auditing local game facts."""

from datetime import UTC

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from countrydle.fact_editor import (
    FactAudit,
    add_list_fact,
    add_local_list_fact,
    delete_list_fact,
    delete_local_list_fact,
    get_country_facts,
    get_country_facts_by_name,
    get_local_facts,
    get_recent_local_fact_changes,
    update_fact_provenance,
    update_local_scalar_fact,
    update_scalar_fact,
)
from db import get_db
from db.models import User
from db.repositories.country import CountryRepository
from db.repositories.country_fact_change_log import CountryFactChangeLogRepository
from schemas.country_facts import (
    CountryFactChangeLogDisplay,
    CountryFactsResponse,
    FactProvenanceUpdate,
    ListFactCreate,
    ListFactDelete,
    ScalarFactUpdate,
)
from users.utils import get_admin_user

router = APIRouter()


@router.patch("/admin/country-facts/provenance", response_model=CountryFactsResponse)
async def update_admin_fact_provenance(
    payload: FactProvenanceUpdate,
    admin: User = Depends(get_admin_user),
):
    try:
        update_fact_provenance(
            payload.country_id, payload.relation, payload.value,
            payload.provenance.model_dump(mode="json"), audit=FactAudit(admin.id, payload.note),
        )
        return get_country_facts(payload.country_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/admin/country-facts", response_model=CountryFactsResponse)
async def get_admin_country_facts(
    game_type: str = Query("countrydle"),
    entity_id: int | None = Query(None, ge=1),
    entity_name: str | None = Query(None, min_length=1),
    country_id: int | None = Query(None, ge=1),
    country_name: str | None = Query(None, min_length=1),
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    try:
        resolved_name = country_name or entity_name
        target_id = country_id or entity_id

        if not resolved_name and target_id:
            if game_type == "countrydle":
                c = await CountryRepository(session).get(target_id)
                if c:
                    resolved_name = c.name
            elif game_type == "us_statedle":
                from db.repositories.us_state import USStateRepository
                s = await USStateRepository(session).get(target_id)
                if s:
                    resolved_name = s.name
            elif game_type == "powiatdle":
                from db.repositories.powiatdle import PowiatRepository
                p = await PowiatRepository(session).get(target_id)
                if p:
                    resolved_name = p.nazwa
            elif game_type == "wojewodztwodle":
                from db.repositories.wojewodztwo import WojewodztwoRepository
                w = await WojewodztwoRepository(session).get(target_id)
                if w:
                    resolved_name = w.nazwa

        if game_type != "countrydle":
            return get_local_facts(game_type, entity_id=target_id, entity_name=resolved_name)
        if resolved_name:
            return get_country_facts_by_name(resolved_name)
        if target_id is None:
            raise HTTPException(status_code=400, detail="country_id or country_name is required")
        return get_country_facts(target_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/admin/country-facts/scalar", response_model=CountryFactsResponse)
async def update_admin_country_scalar_fact(
    payload: ScalarFactUpdate,
    admin: User = Depends(get_admin_user),
):
    try:
        audit = FactAudit(admin.id, payload.note)
        if payload.game_type != "countrydle":
            target_id = payload.entity_id or payload.country_id
            if target_id is None:
                raise HTTPException(status_code=400, detail="entity_id or country_id is required")
            update_local_scalar_fact(payload.game_type, target_id, payload.relation, payload.value, audit=audit)
            return get_local_facts(payload.game_type, entity_id=target_id)
        if payload.country_id is None:
            raise HTTPException(status_code=400, detail="country_id is required")
        update_scalar_fact(payload.country_id, payload.relation, payload.value, audit=audit)
        return get_country_facts(payload.country_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/admin/country-facts/list-values", response_model=CountryFactsResponse)
async def add_admin_country_list_fact(
    payload: ListFactCreate,
    admin: User = Depends(get_admin_user),
):
    try:
        audit = FactAudit(admin.id, payload.note)
        if payload.game_type != "countrydle":
            target_id = payload.entity_id or payload.country_id
            if target_id is None:
                raise HTTPException(status_code=400, detail="entity_id or country_id is required")
            add_local_list_fact(
                payload.game_type, target_id, payload.relation, payload.value, payload.metadata, audit=audit,
            )
            return get_local_facts(payload.game_type, entity_id=target_id)
        if payload.country_id is None:
            raise HTTPException(status_code=400, detail="country_id is required")
        add_list_fact(payload.country_id, payload.relation, payload.value, payload.metadata, audit=audit)
        return get_country_facts(payload.country_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/admin/country-facts/list-values", response_model=CountryFactsResponse)
async def delete_admin_country_list_fact(
    payload: ListFactDelete,
    admin: User = Depends(get_admin_user),
):
    try:
        audit = FactAudit(admin.id, payload.note)
        if payload.game_type != "countrydle":
            target_id = payload.entity_id or payload.country_id
            if target_id is None:
                raise HTTPException(status_code=400, detail="entity_id or country_id is required")
            delete_local_list_fact(payload.game_type, target_id, payload.relation, payload.value, audit=audit)
            return get_local_facts(payload.game_type, entity_id=target_id)
        if payload.country_id is None:
            raise HTTPException(status_code=400, detail="country_id is required")
        delete_list_fact(payload.country_id, payload.relation, payload.value, audit=audit)
        return get_country_facts(payload.country_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/admin/country-facts/change-log", response_model=list[CountryFactChangeLogDisplay])
async def get_admin_country_fact_change_log(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    end = offset + limit
    entries = [
        CountryFactChangeLogDisplay.model_validate(row)
        for row in await CountryFactChangeLogRepository(session).get_recent(limit=end)
    ]
    entries.extend(CountryFactChangeLogDisplay.model_validate(row) for row in get_recent_local_fact_changes(end))

    def ordering(entry: CountryFactChangeLogDisplay):
        at = entry.created_at
        return (at if at.tzinfo else at.replace(tzinfo=UTC), abs(entry.id))

    entries.sort(key=ordering, reverse=True)
    return entries[offset:end]
