"""HTTP API. Every route is listed in CONTRACT.md."""
from __future__ import annotations

import inspect
import json
from datetime import date
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Response, UploadFile
from pydantic import ValidationError

from . import db, engine, export, importing, seed, settings
from .analytics import ANALYTICS, daily_summary
from .schemas import (Alert, AskIn, AskOut, CheckIn, CheckOut, CompanyConfig, CompanySummary, ImportResult,
                      OnboardingIn, OnboardingOut, Order, OrderIn, PurchaseRequest, Reading, ReadingIn,
                      ReadingResult, Record, RecordIn, RecordResult, StockItem)

router = APIRouter(prefix="/api")


def _config(conn, company_id: str) -> CompanyConfig:
    cfg = db.get_config(conn, company_id)
    if cfg is None:
        raise HTTPException(404, f"company {company_id} not found")
    return cfg


@router.get("/health")
def health() -> dict:
    return {"ok": True}


@router.post("/demo/reset")
def demo_reset() -> dict:
    """Wipe everything and seed the demo again (cement-demo history + orders, cable-demo config).
    Only when DEMO_RESET is on; otherwise 404, as if the route did not exist. Needs X-PIN like any /api call."""
    if not settings.DEMO_RESET:
        raise HTTPException(404, "Not Found")
    with db.session() as conn:
        return {"ok": True, **seed.reset(conn)}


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
        return build_record_schema(_config(conn, cid))


def build_record_schema(cfg: CompanyConfig) -> dict:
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


@router.post("/companies/{cid}/records/check", response_model=CheckOut)
def check_record(cid: str, body: CheckIn):
    """Read-only: flags numbers far from the last 30 confirmed records of the same line. Stores nothing."""
    with db.session() as conn:
        return CheckOut(warnings=engine.sanity_check(conn, _config(conn, cid), body.values))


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
    """approve | reject a pending request; receive an approved one (adds a stock movement)."""
    if decision not in ("approve", "reject", "receive"):
        raise HTTPException(404)
    with db.session() as conn:
        cfg = _config(conn, cid)
        row = conn.execute("SELECT * FROM purchase_requests WHERE id = ? AND company_id = ?", (pid, cid)).fetchone()
        if row is None:
            raise HTTPException(404, "purchase request not found")
        if decision == "receive":
            if row["status"] != "approved":
                raise HTTPException(409, f"only approved requests can be received (status: {row['status']})")
            now = db.now()
            conn.execute("UPDATE purchase_requests SET status = 'received', received_at = ? WHERE id = ?", (now, pid))
            conn.execute(
                """INSERT INTO stock_movements (company_id, material_id, delta, reason, record_id, created_at)
                   VALUES (?, ?, ?, 'purchase', NULL, ?)""", (cid, row["material_id"], row["qty"], now))
        else:
            if row["status"] != "pending":
                raise HTTPException(409, f"already {row['status']}")
            status = "approved" if decision == "approve" else "rejected"
            conn.execute("UPDATE purchase_requests SET status = ?, decided_at = ? WHERE id = ?",
                         (status, db.now(), pid))
        return db.to_purchase_request(conn.execute("SELECT * FROM purchase_requests WHERE id = ?", (pid,)).fetchone(), cfg)


# ---------------------------------------------------------------- meter readings

@router.post("/companies/{cid}/readings", response_model=ReadingResult)
def create_reading(cid: str, body: ReadingIn):
    """Store a meter reading. If a confirmed record for that shift exists and differs > 3 %, alert now;
    otherwise the check runs when the record is confirmed."""
    with db.session() as conn:
        cfg = _config(conn, cid)
        line, shift = engine.match_ref(cfg, "lines", body.line), engine.match_ref(cfg, "shifts", body.shift)
        f = cfg.field(body.field)
        errors = [e for e in (
            None if line else {"key": "line", "error": "unknown lines item"},
            None if shift else {"key": "shift", "error": "unknown shifts item"},
            None if f and f.type == "number" else {"key": "field", "error": "not a number report field"},
        ) if e]
        if errors:
            raise HTTPException(422, {"field_errors": errors})
        shift_date = body.shift_date or date.today().isoformat()
        cur = conn.execute(
            """INSERT INTO readings (company_id, shift_date, line, shift, field, value, source, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (cid, shift_date, line, shift, body.field, body.value, body.source, db.now()))
        reading = db.to_reading(conn.execute("SELECT * FROM readings WHERE id = ?", (cur.lastrowid,)).fetchone())
        line_key, shift_key = cfg.key_for_ref("lines"), cfg.key_for_ref("shifts")
        alerts = []
        rows = conn.execute(
            "SELECT * FROM records WHERE company_id = ? AND status = 'confirmed' AND shift_date = ? ORDER BY id",
            (cid, shift_date)).fetchall()
        for r in rows:
            values = json.loads(r["values_json"])
            if values.get(line_key) != line or values.get(shift_key) != shift or values.get(body.field) is None:
                continue
            a = engine.mismatch_alert(cfg, line, body.field, body.value, float(values[body.field]))
            if a:
                alerts.append(engine.insert_alert(conn, cid, r["id"], a, db.now()))
        return ReadingResult(reading=reading, alerts=alerts)


@router.get("/companies/{cid}/readings", response_model=list[Reading])
def list_readings(cid: str, day: str | None = None, limit: int = 100):
    """Readings of one shift_date, or the newest ones when day is omitted."""
    with db.session() as conn:
        _config(conn, cid)
        sql, args = "SELECT * FROM readings WHERE company_id = ?", [cid]
        if day:
            sql, args = sql + " AND shift_date = ?", args + [day]
        rows = conn.execute(sql + " ORDER BY id DESC LIMIT ?", args + [limit])
        return [db.to_reading(r) for r in rows]


# ---------------------------------------------------------------- orders

@router.get("/companies/{cid}/orders", response_model=list[Order])
def list_orders(cid: str):
    with db.session() as conn:
        return ANALYTICS["orders_status"](conn, _config(conn, cid))


@router.post("/companies/{cid}/orders", response_model=Order)
def create_order(cid: str, body: OrderIn):
    with db.session() as conn:
        cfg = _config(conn, cid)
        product = engine.match_ref(cfg, "products", body.product)
        if product is None:
            raise HTTPException(422, {"field_errors": [{"key": "product", "error": "unknown products item"}]})
        cur = conn.execute(
            "INSERT INTO orders (company_id, customer, product, qty, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (cid, body.customer.strip(), product, body.qty, body.due_date.isoformat(), db.now()))
        return next(o for o in ANALYTICS["orders_status"](conn, cfg) if o["id"] == cur.lastrowid)


# ---------------------------------------------------------------- export for accounting (FINA, ORIS, 1C)

def _csv_response(text: str, filename: str) -> Response:
    return Response(content=text.encode("utf-8"), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/companies/{cid}/export/records.csv")
def export_records(cid: str, date_from: str | None = Query(None, alias="from"),
                   date_to: str | None = Query(None, alias="to")):
    with db.session() as conn:
        text = export.records_csv(conn, _config(conn, cid), date_from, date_to)
    return _csv_response(text, f"{cid}-records.csv")


@router.get("/companies/{cid}/export/stock.csv")
def export_stock(cid: str):
    with db.session() as conn:
        text = export.stock_csv(conn, _config(conn, cid))
    return _csv_response(text, f"{cid}-stock.csv")


# ---------------------------------------------------------------- analytics & reports

@router.get("/companies/{cid}/analytics/{name}")
def analytics(cid: str, name: str, group_by: str | None = None, days: int | None = None,
              metric: str | None = None, line: str | None = None, product: str | None = None,
              day: str | None = None) -> Any:
    fn = ANALYTICS.get(name)
    if fn is None:
        raise HTTPException(404, f"unknown analytics function {name}")
    params = {k: v for k, v in dict(group_by=group_by, days=days, metric=metric, line=line, product=product, day=day).items()
              if v is not None and k in inspect.signature(fn).parameters}
    with db.session() as conn:
        cfg = _config(conn, cid)
        try:
            return fn(conn, cfg, **params)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e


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


@router.post("/companies/{cid}/import", response_model=ImportResult)
async def import_file(cid: str, file: UploadFile):
    """xlsx or csv. Columns are mapped by ai.importer.map_columns, or by exact key/label match if AI fails.
    Records are stored with source 'import' and do not change stock."""
    data = await file.read()
    try:
        headers, rows = importing.read_table(file.filename or "", data)
    except importing.ImportFileError as e:
        raise HTTPException(400, str(e))
    with db.session() as conn:
        cfg = _config(conn, cid)
        mapping, source = importing.map_columns(cfg, headers, rows, build_record_schema(cfg))
        if not mapping:
            raise HTTPException(422, "სვეტები ვერ დავუკავშირე ანგარიშის ველებს")
        return importing.import_rows(conn, cfg, file.filename or "import", headers, rows, mapping, source)
