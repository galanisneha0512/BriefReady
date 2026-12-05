import os
from pathlib import Path
from dotenv import load_dotenv


BACKEND_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BACKEND_DIR / ".env")


class Settings:
    def __init__(self):
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "")
        self.mongodb_uri = os.getenv("MONGODB_URI", "")
        self.mongodb_db_name = os.getenv("MONGODB_DB_NAME", "briefready")
        self.frontend_origin = os.getenv(
            "FRONTEND_ORIGIN",
            "http://localhost:5173",
        )


settings = Settings()