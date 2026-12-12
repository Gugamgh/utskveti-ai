"""Backend calls used by the bot. The bot never touches the database directly."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

API = os.getenv("API_BASE_URL", "http://127.0.0.1:8000").rstrip("/") + "/api"
COMPANY = os.getenv("BOT_COMPANY_ID", "cement-demo")

# when the backend has WEB_PIN set, every /api call needs it as X-PIN
_PIN = os.getenv("WEB_PIN", "")
_client = httpx.AsyncClient(timeout=60, headers={"X-PIN": _PIN} if _PIN else None)


class ApiError(RuntimeError):
    def __init__(self, status: int, detail: Any):
        super().__init__(f"{status}: {detail}")
        self.status, self.detail = status, detail


async def _call(method: str, path: str, **kw) -> Any:
    r = await _client.request(method, f"{API}/companies/{COMPANY}{path}", **kw)
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail")
        except ValueError:
            detail = r.text
        raise ApiError(r.status_code, detail)
    return r.json()


async def config() -> dict:
    return await _call("GET", "/config")


async def record_schema() -> dict:
    return await _call("GET", "/record-schema")


async def check_record(values: dict) -> list[dict]:
    """Plausibility warnings vs. this line's history (Gio Claude's /records/check).
    Returns [] while the endpoint doesn't exist yet, so the bot keeps working."""
    try:
        return (await _call("POST", "/records/check", json={"values": values})).get("warnings", [])
    except ApiError as e:
        if e.status in (404, 405, 501):
            return []
        raise


async def create_record(values: dict, *, raw_text: str, author: str) -> dict:
    """Returns RecordResult: {record, alerts, purchase_requests}."""
    return await _call("POST", "/records", json={
        "source": "whatsapp", "status": "confirmed", "values": values, "raw_text": raw_text, "author": author})


async def decide_purchase(pid: int, decision: str) -> dict:
    return await _call("POST", f"/purchase-requests/{pid}/{decision}")


async def daily_report(day: str | None = None) -> dict:
    return await _call("GET", "/report/daily", params={"day": day} if day else None)


async def ask(question: str) -> dict:
    return await _call("POST", "/ask", json={"question": question})
