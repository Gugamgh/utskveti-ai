import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

DATABASE_PATH = ROOT / os.getenv("DATABASE_PATH", "data/utskveta.db")
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
# when set, every /api route except /api/health needs the header X-PIN with this value
WEB_PIN = os.getenv("WEB_PIN", "").strip()
