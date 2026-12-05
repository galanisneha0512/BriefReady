from ai.schemas import AnalysisResult, AnalyzeRequest, Brief

from backend.app.errors import APIError
from backend.app.services.brief_repo import create_brief


async def run_ai_pipeline(
    payload: AnalyzeRequest,
) -> AnalysisResult:
    """Adapter for the AI analysis pipeline."""

    # Pending integration with Sneha's AI pipeline.
    raise APIError(
        status_code=503,
        code="AI_UNAVAILABLE",
        message="The AI analysis service is currently unavailable.",
    )


async def analyze_and_save(
    payload: AnalyzeRequest,
    session_id: str,
) -> Brief:
    """Analyze a client request and persist the resulting brief."""

    analysis = await run_ai_pipeline(payload)

    return await create_brief(
        analysis,
        session_id,
    )