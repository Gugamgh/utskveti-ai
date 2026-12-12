"""HTTP API. Every route is listed in CONTRACT.md."""
from __future__ import annotations

import inspect
import json
from datetime import date
from typing import Any

from fastapi import APIRouter, HTTPException, UploadFile
from pydantic import ValidationError

from . import db, engine
from .analytics import ANALYTICS, daily_summary
from .schemas import (Alert, AskIn, AskOut, CompanyConfig, CompanySummary, OnboardingIn, OnboardingOut,
                      PurchaseRequest, Record, RecordIn, RecordResult, StockItem)

router = APIRouter(prefix="/api")


def _config(conn, company_id: str) -> CompanyConfig:
    cfg = db.get_config(conn, company_id)
    if cfg is None:
        raise HTTPException(404, f"company {company_id} not found")
    return cfg


@router.get("/health")
def health() -> dict:
    return {"ok": True}


# ---------------------------------------------------------------- companies & config

@router.get("/companies", response_model=list[CompanySummary])
def companies():
    with db.session() as conn:
        return [CompanySummary(**dict(r)) for r in db.list_companies(conn)]


@router.get("/companies/{cid}/config", response_model=CompanyConfig)
def get_config(cid: str):
    with db.session() as conn:
        return _config(conn, cid)


@router.put("/companies/{cid}/config", response_model=CompanyConfig)
def put_config(cid: str, cfg: CompanyConfig):
    if cfg.id != cid:
        raise HTTPException(400, "config.id must match the URL")
    with db.session() as conn:
        db.save_company(conn, cfg)
    return cfg


@router.get("/companies/{cid}/record-schema")
def record_schema(cid: str) -> dict:
    """JSON Schema of one shift record for this company. The bot feeds it to the AI parser."""
    with db.session() as conn:
        cfg = _config(conn, cid)
    props: dict[str, Any] = {}
    for f in cfg.report_fields:
        p: dict[str, Any] = {"description": " · ".join(x for x in (f.label, f.unit, f.hint) if x)}
        if f.type == "number":
            p["type"] = "number"
        elif f.type == "enum":
            p.update(type="string", enum=f.options)
        elif f.type == "ref":
            items = cfg.ref_items(f.ref)
            p.update(type="string", enum=[i.id for i in items])
            p["description"] += " · " + "; ".join(
                f"{i.id} = {i.name}" + (f" ({', '.join(i.aliases)})" if i.aliases else "") for i in items)
        else:
            p["type"] = "string"
        props[f.key] = p
    return {
        "type": "object",
        "properties": props,
        "required": [f.key for f in cfg.report_fields if f.required],
        "additionalProperties": False,
    }


# ---------------------------------------------------------------- records

def _store_record(conn, cfg: CompanyConfig, body: RecordIn) -> int:
    values, errors = engine.validate_values(cfg, body.values)
    if errors and body.status == "confirmed":
        raise HTTPException(422, {"field_errors": [e.model_dump() for e in errors]})
    cur = conn.execute(
        """INSERT INTO records (company_id, created_at, shift_date, source, author, raw_text, status, values_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (cfg.id, db.now(), body.shift_date or date.today().isoformat(), body.source, body.author,
         body.raw_text, body.status, json.dumps(values, ensure_ascii=False)),
    )
    return cur.lastrowid


def _result(conn, record_id: int, alerts, prs) -> RecordResult:
    row = conn.execute("SELECT * FROM records WHERE id = ?", (record_id,)).fetchone()
    return RecordResult(record=db.to_record(row), alerts=alerts, purchase_requests=prs)


@router.post("/companies/{cid}/records", response_model=RecordResult)
def create_record(cid: str, body: RecordIn):
    with db.session() as conn:
        cfg = _config(conn, cid)
        rid = _store_record(conn, cfg, body)
        alerts, prs = engine.process_record(conn, cfg, rid) if body.status == "confirmed" else ([], [])
        return _result(conn, rid, alerts, prs)


@router.post("/companies/{cid}/records/{rid}/confirm", response_model=RecordResult)
def confirm_record(cid: str, rid: int):
    with db.session() as conn:
        cfg = _config(conn, cid)
        row = conn.execute("SELECT * FROM records WHERE id = ? AND company_id = ?", (rid, cid)).fetchone()
        if row is None:
            raise HTTPException(404, "record not found")
        if row["status"] == "confirmed":
            raise HTTPException(409, "already confirmed")
        missing = engine.missing_required(cfg, json.loads(row["values_json"]))
        if missing:
            raise HTTPException(422, {"field_errors": [{"key": k, "error": "required"} for k in missing]})
        conn.execute("UPDATE records SET status = 'confirmed' WHERE id = ?", (rid,))
        alerts, prs = engine.process_record(conn, cfg, rid)
        return _result(conn, rid, alerts, prs)


@router.get("/companies/{cid}/records", response_model=list[Record])
def list_records(cid: str, limit: int = 100):
    with db.session() as conn:
        _config(conn, cid)
        rows = conn.execute(
            "SELECT * FROM records WHERE company_id = ? ORDER BY shift_date DESC, id DESC LIMIT ?", (cid, limit))
        return [db.to_record(r) for r in rows]


# ---------------------------------------------------------------- alerts, stock, purchase requests

@router.get("/companies/{cid}/alerts", response_model=list[Alert])
def list_alerts(cid: str, limit: int = 50):
    with db.session() as conn:
        rows = conn.execute("SELECT * FROM alerts WHERE company_id = ? ORDER BY id DESC LIMIT ?", (cid, limit))
        return [db.to_alert(r) for r in rows]


@router.get("/companies/{cid}/stock", response_model=list[StockItem])
def stock(cid: str):
    with db.session() as conn:
        return ANALYTICS["stock_status"](conn, _config(conn, cid))


@router.get("/companies/{cid}/purchase-requests", response_model=list[PurchaseRequest])
def purchase_requests(cid: str, status: str | None = None):
    with db.session() as conn:
        cfg = _config(conn, cid)
        sql, args = "SELECT * FROM purchase_requests WHERE company_id = ?", [cid]
        if status:
            sql, args = sql + " AND status = ?", args + [status]
        return [db.to_purchase_request(r, cfg) for r in conn.execute(sql + " ORDER BY id DESC", args)]


@router.post("/companies/{cid}/purchase-requests/{pid}/{decision}", response_model=PurchaseRequest)
def decide_purchase_request(cid: str, pid: int, decision: str):
    if decision not in ("approve", "reject"):
        raise HTTPException(404)
    with db.session() as conn:
        cfg = _config(conn, cid)
        row = conn.execute("SELECT * FROM purchase_requests WHERE id = ? AND company_id = ?", (pid, cid)).fetchone()
        if row is None:
            raise HTTPException(404, "purchase request not found")
        if row["status"] != "pending":
            raise HTTPException(409, f"already {row['status']}")
        status = "approved" if decision == "approve" else "rejected"
        conn.execute("UPDATE purchase_requests SET status = ?, decided_at = ? WHERE id = ?", (status, db.now(), pid))
        # TODO(CC1): when goods arrive, add a stock movement (reason='purchase'); for the demo approval is enough
        return db.to_purchase_request(conn.execute("SELECT * FROM purchase_requests WHERE id = ?", (pid,)).fetchone(), cfg)


# ---------------------------------------------------------------- analytics & reports

@router.get("/companies/{cid}/analytics/{name}")
def analytics(cid: str, name: str, group_by: str | None = None, days: int | None = None,
              metric: str | None = None, line: str | None = None, day: str | None = None) -> Any:
    fn = ANALYTICS.get(name)
    if fn is None:
        raise HTTPException(404, f"unknown analytics function {name}")
    params = {k: v for k, v in dict(group_by=group_by, days=days, metric=metric, line=line, day=day).items()
              if v is not None and k in inspect.signature(fn).parameters}
    with db.session() as conn:
        return fn(conn, _config(conn, cid), **params)


@router.get("/companies/{cid}/report/daily")
def report_daily(cid: str, day: str | None = None) -> dict:
    with db.session() as conn:
        return daily_summary(conn, _config(conn, cid), day)


# ---------------------------------------------------------------- AI-backed (implementation lives in ai/)

@router.post("/companies/{cid}/ask", response_model=AskOut)
def ask(cid: str, body: AskIn):
    from ai import qa  # imported lazily so the API runs without the AI layer

    with db.session() as conn:
        cfg = _config(conn, cid)
        return qa.answer(body.question, cfg, tools=qa.bind_tools(conn, cfg, ANALYTICS))


@router.post("/onboarding/draft", response_model=OnboardingOut)
def onboarding_draft(body: OnboardingIn):
    from ai import onboarding
    from ai.gemini import AIUnavailable

    try:
        draft = onboarding.draft_config(body.description, company_id=body.company_id, name=body.name)
    except AIUnavailable as e:
        raise HTTPException(503, str(e))
    try:
        CompanyConfig.model_validate(draft)
        return OnboardingOut(config=draft, valid=True)
    except ValidationError as e:
        return OnboardingOut(config=draft, valid=False,
                             errors=[f"{'.'.join(map(str, err['loc']))}: {err['msg']}" for err in e.errors()])


@router.post("/companies/{cid}/import")
async def import_file(cid: str, file: UploadFile) -> dict:
    # TODO(CC1 + CC2): read xlsx/csv (openpyxl), ask ai.importer to map columns -> report_fields,
    # create records with source='import' and process them with apply_stock=False.
    raise HTTPException(501, "import not implemented yet")
