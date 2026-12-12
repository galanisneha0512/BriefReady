import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from backend.app.gemini_diagnostic import run_gemini_diagnostic
from backend.app.config import settings
from backend.app.db import connect_db, close_db
from backend.app.errors import (
    APIError,
    api_error_handler,
    validation_error_handler,
    unexpected_error_handler,
    http_error_handler,
)
from backend.app.routers.briefs import router as briefs_router
from backend.app.routers.analyze import router as analyze_router
from backend.app.routers.replies import router as replies_router
from backend.app.routers.plans import router as plans_router
from backend.app.routers.conflicts import router as conflicts_router
from backend.app.routers.freeze import router as freeze_router
from backend.app.routers.shares import router as shares_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_db()

    try:
        if os.getenv("RENDER") == "true":
            await run_gemini_diagnostic()

        yield
    finally:
        await close_db()


app = FastAPI(
    title="BriefReady API",
    description="Backend API for evidence-grounded project brief analysis.",
    version="0.1.0",
    lifespan=lifespan,
)


# Register custom exception handlers
app.add_exception_handler(
    APIError,
    api_error_handler,
)

app.add_exception_handler(
    RequestValidationError,
    validation_error_handler,
)

app.add_exception_handler(
    StarletteHTTPException,
    http_error_handler,
)

app.add_exception_handler(
    Exception,
    unexpected_error_handler,
)


# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=[
        "Content-Type",
        "X-Session-Id",
        "If-Match",
        "Idempotency-Key",
    ],
    expose_headers=["ETag"],
)


# Register API routers
app.include_router(briefs_router)
app.include_router(analyze_router)
app.include_router(replies_router)
app.include_router(plans_router)
app.include_router(conflicts_router)
app.include_router(freeze_router)
app.include_router(shares_router)


@app.get("/health")
async def health_check():
    return {"status": "ok"}