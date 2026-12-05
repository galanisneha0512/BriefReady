from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.config import settings
from backend.app.db import connect_db, close_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_db()

    try:
        yield
    finally:
        await close_db()


app = FastAPI(
    title="BriefReady API",
    description="Backend API for evidence-grounded project brief analysis.",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-Session-Id"],
)


@app.get("/health")
async def health_check():
    return {"status": "ok"}