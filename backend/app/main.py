"""uvicorn backend.app.main:app --reload   (run from the repo root)"""
import hmac
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import db, settings
from .api import router
from .settings import CORS_ORIGINS, DATABASE_PATH

PIN_FREE = {"/api/health"}


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not DATABASE_PATH.exists():
        from .seed import main as seed

        seed()
    db.init_db()
    yield


app = FastAPI(title="Utskveta AI (უწყვეტი AI)", version="0.1.0", lifespan=lifespan)


@app.middleware("http")
async def require_pin(request: Request, call_next):
    """If WEB_PIN is set, /api routes need header X-PIN. Added before CORS so 401s still carry CORS headers."""
    pin = settings.WEB_PIN
    if (pin and request.url.path.startswith("/api") and request.url.path not in PIN_FREE
            and request.method != "OPTIONS"
            and not hmac.compare_digest(request.headers.get("x-pin", "").encode(), pin.encode())):
        return JSONResponse({"detail": "PIN არასწორია ან აკლია (X-PIN)"}, status_code=401)
    return await call_next(request)


app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])
app.include_router(router)
