from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.config import settings


app = FastAPI(
    title="BriefReady API",
    description="Backend API for evidence-grounded project brief analysis.",
    version="0.1.0",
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