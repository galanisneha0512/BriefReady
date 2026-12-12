from typing import Annotated

from fastapi import APIRouter, Depends, Header

from ai.schemas import AnalyzeRequest, Brief
from backend.app.session import get_session_id
from backend.app.rate_limit import analysis_rate_limiter
from backend.app.services.analysis_service import analyze_and_save
from backend.app.services.idempotency_service import execute_once


router = APIRouter(
    prefix="/api",
    tags=["Analysis"],
)


@router.post("/analyze", response_model=Brief, status_code=200)
async def analyze_client_request(
    payload: AnalyzeRequest,
    session_id: Annotated[str, Depends(get_session_id)],
    idempotency_key: Annotated[
        str | None, Header(alias="Idempotency-Key")
    ] = None,
) -> Brief:
    """Analyze a client request and save the resulting brief."""

    async def execute():
        analysis_rate_limiter.check(session_id)

        return await analyze_and_save(
            payload,
            session_id,
        )

    return await execute_once(
        session_id=session_id,
        operation="analyze",
        key=idempotency_key,
        payload=payload.model_dump(mode="json"),
        execute=execute,
        response_model=Brief,
    )