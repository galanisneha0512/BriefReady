import os
from pathlib import Path
from dotenv import load_dotenv


# Locate the backend directory
BACKEND_DIR = Path(__file__).resolve().parent.parent

# Load environment variables from backend/.env
load_dotenv(BACKEND_DIR / ".env")


class Settings:
    def __init__(self):
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "")
        self.mongodb_uri = os.getenv("MONGODB_URI", "")
        self.frontend_origin = os.getenv(
            "FRONTEND_ORIGIN",
            "http://localhost:5173",
        )


settings = Settings()