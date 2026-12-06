from typing import Annotated

from fastapi import APIRouter, Depends

from ai.schemas import AnalyzeRequest, Brief
from backend.app.session import get_session_id
from backend.app.rate_limit import analysis_rate_limiter
from backend.app.services.analysis_service import analyze_and_save


router = APIRouter(
    prefix="/api",
    tags=["Analysis"],
)


@router.post("/analyze", response_model=Brief, status_code=200)
async def analyze_client_request(
    payload: AnalyzeRequest,
    session_id: Annotated[str, Depends(get_session_id)],
) -> Brief:
    """Analyze a client request and save the resulting brief."""

    analysis_rate_limiter.check(session_id)

    return await analyze_and_save(
        payload,
        session_id,
    )