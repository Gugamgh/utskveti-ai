"""Backend calls used by the bot. The bot never touches the database directly.

Every call takes the company id: each phone works with one factory at a time (see bot.main).
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

API = os.getenv("API_BASE_URL", "http://127.0.0.1:8000").rstrip("/") + "/api"
DEFAULT_COMPANY = os.getenv("BOT_COMPANY_ID", "food-demo")

# when the backend has WEB_PIN set, every /api call needs it as X-PIN
_PIN = os.getenv("WEB_PIN", "")
_client = httpx.AsyncClient(timeout=60, headers={"X-PIN": _PIN} if _PIN else None)


class ApiError(RuntimeError):
    def __init__(self, status: int, detail: Any):
        super().__init__(f"{status}: {detail}")
        self.status, self.detail = status, detail


async def _request(method: str, path: str, **kw) -> Any:
    r = await _client.request(method, f"{API}{path}", **kw)
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail")
        except ValueError:
            detail = r.text
        raise ApiError(r.status_code, detail)
    return r.json()


async def _call(cid: str, method: str, path: str, **kw) -> Any:
    return await _request(method, f"/companies/{cid}{path}", **kw)


async def companies() -> list[dict]:
    return await _request("GET", "/companies")


async def config(cid: str) -> dict:
    return await _call(cid, "GET", "/config")


async def record_schema(cid: str) -> dict:
    return await _call(cid, "GET", "/record-schema")


async def check_record(cid: str, values: dict) -> list[dict]:
    """Plausibility warnings vs. this line's history ("410 or 4100?")."""
    try:
        return (await _call(cid, "POST", "/records/check", json={"values": values})).get("warnings", [])
    except ApiError as e:
        if e.status in (404, 405, 501):
            return []
        raise


async def create_record(cid: str, values: dict, *, raw_text: str, author: str) -> dict:
    """Returns RecordResult: {record, alerts, purchase_requests}."""
    return await _call(cid, "POST", "/records", json={
        "source": "whatsapp", "status": "confirmed", "values": values, "raw_text": raw_text, "author": author})


async def decide_purchase(cid: str, pid: int, decision: str) -> dict:
    return await _call(cid, "POST", f"/purchase-requests/{pid}/{decision}")


async def daily_report(cid: str, day: str | None = None) -> dict:
    return await _call(cid, "GET", "/report/daily", params={"day": day} if day else None)


async def ask(cid: str, question: str) -> dict:
    return await _call(cid, "POST", "/ask", json={"question": question})


# ---------------------------------------------------------------- incidents („ავარია“ / „ჩაირთო“)

async def open_incident(cid: str, line: str, *, reason: str | None, reported_by: str, raw_text: str) -> dict:
    return await _call(cid, "POST", "/incidents", json={
        "line": line, "reason": reason, "reported_by": reported_by, "raw_text": raw_text})


async def active_incidents(cid: str) -> list[dict]:
    return await _call(cid, "GET", "/incidents/active")


async def resolve_incident(cid: str, iid: int) -> dict:
    return await _call(cid, "POST", f"/incidents/{iid}/resolve")


async def unreported_incidents(cid: str, line: str, day: str) -> list[dict]:
    """Resolved today on this line but not yet in a shift report: the bot pre-fills their downtime."""
    return await _call(cid, "GET", "/incidents", params={"line": line, "day": day, "unreported": "true"})
