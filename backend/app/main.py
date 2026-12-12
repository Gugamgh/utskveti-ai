"""uvicorn backend.app.main:app --reload   (run from the repo root)"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import db
from .api import router
from .settings import CORS_ORIGINS, DATABASE_PATH


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not DATABASE_PATH.exists():
        from .seed import main as seed

        seed()
    db.init_db()
    yield


app = FastAPI(title="U-TSKVETA AI", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])
app.include_router(router)
