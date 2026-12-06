from ai.errors import AIError
from ai.pipeline import analyze_request
from ai.schemas import AnalysisResult, AnalyzeRequest, Brief

from backend.app.errors import APIError
from backend.app.services.brief_repo import create_brief


AI_ERROR_STATUS_CODES = {
    "EMPTY_INPUT": 422,
    "INPUT_TOO_LONG": 422,
    "AI_BAD_RESPONSE": 502,
    "AI_UNAVAILABLE": 503,
    "INTERNAL_ERROR": 500,
}


async def run_ai_pipeline(
    payload: AnalyzeRequest,
) -> AnalysisResult:
    """Execute the AI pipeline and translate its errors."""

    try:
        return await analyze_request(
            raw_text=payload.raw_text,
            project_type=payload.project_type,
        )

    except AIError as exc:
        status_code = AI_ERROR_STATUS_CODES.get(
            exc.code,
            500,
        )

        raise APIError(
            status_code=status_code,
            code=(
                exc.code
                if exc.code in AI_ERROR_STATUS_CODES
                else "INTERNAL_ERROR"
            ),
            message=(
                exc.message
                if status_code != 500
                else "An unexpected error occurred. Please try again."
            ),
        ) from exc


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