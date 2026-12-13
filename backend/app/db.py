"""SQLite storage. JSON columns hold config-dependent data, so one schema serves every company."""
from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime

from .schemas import Alert, CompanyConfig, PurchaseRequest, Reading, Record
from .settings import DATABASE_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS companies (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    industry TEXT NOT NULL,
    config_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id TEXT NOT NULL REFERENCES companies(id),
    created_at TEXT NOT NULL,
    shift_date TEXT NOT NULL,
    source TEXT NOT NULL,
    author TEXT,
    raw_text TEXT,
    status TEXT NOT NULL,
    values_json TEXT NOT NULL,
    metrics_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS ix_records_company_date ON records(company_id, shift_date);
CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id TEXT NOT NULL,
    record_id INTEGER,
    kind TEXT NOT NULL,
    severity TEXT NOT NULL,
    message TEXT NOT NULL,
    metric TEXT,
    value REAL,
    limit_value REAL,
    impact_gel REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id TEXT NOT NULL,
    material_id TEXT NOT NULL,
    delta REAL NOT NULL,
    reason TEXT NOT NULL,
    record_id INTEGER,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS purchase_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id TEXT NOT NULL,
    material_id TEXT NOT NULL,
    qty REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    decided_at TEXT,
    received_at TEXT
);
CREATE TABLE IF NOT EXISTS readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id TEXT NOT NULL,
    shift_date TEXT NOT NULL,
    line TEXT NOT NULL,
    shift TEXT NOT NULL,
    field TEXT NOT NULL,
    value REAL NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_readings_key ON readings(company_id, shift_date, line, shift);
CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id TEXT NOT NULL,
    line TEXT NOT NULL,
    reason TEXT,
    reason_option TEXT,
    reported_by TEXT,
    raw_text TEXT,
    started_at TEXT NOT NULL,
    resolved_at TEXT,
    record_id INTEGER
);
CREATE INDEX IF NOT EXISTS ix_incidents_open ON incidents(company_id, resolved_at);
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id TEXT NOT NULL,
    customer TEXT NOT NULL,
    product TEXT NOT NULL,
    qty REAL NOT NULL,
    due_date TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""

# columns added after the first release: (table, column, type) — init_db adds them to older databases
MIGRATIONS = [("purchase_requests", "received_at", "TEXT")]


def now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def connect() -> sqlite3.Connection:
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def session() -> Iterator[sqlite3.Connection]:
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with session() as conn:
        conn.executescript(SCHEMA)
        for table, column, sql_type in MIGRATIONS:
            cols = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})")}
            if column not in cols:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {sql_type}")


# ---------------------------------------------------------------- companies

def save_company(conn: sqlite3.Connection, cfg: CompanyConfig) -> None:
    conn.execute(
        """INSERT INTO companies (id, name, industry, config_json, created_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name, industry=excluded.industry,
                                         config_json=excluded.config_json""",
        (cfg.id, cfg.name, cfg.industry, cfg.model_dump_json(), now()),
    )


def get_config(conn: sqlite3.Connection, company_id: str) -> CompanyConfig | None:
    row = conn.execute("SELECT config_json FROM companies WHERE id = ?", (company_id,)).fetchone()
    return CompanyConfig.model_validate_json(row["config_json"]) if row else None


def list_companies(conn: sqlite3.Connection) -> list[sqlite3.Row]:
    return conn.execute("SELECT id, name, industry FROM companies ORDER BY created_at, rowid").fetchall()


# ---------------------------------------------------------------- row -> model

def to_record(row: sqlite3.Row) -> Record:
    return Record(
        id=row["id"], company_id=row["company_id"], created_at=row["created_at"],
        shift_date=row["shift_date"], source=row["source"], author=row["author"],
        raw_text=row["raw_text"], status=row["status"],
        values=json.loads(row["values_json"]), metrics=json.loads(row["metrics_json"]),
    )


def to_alert(row: sqlite3.Row) -> Alert:
    return Alert(
        id=row["id"], company_id=row["company_id"], record_id=row["record_id"], kind=row["kind"],
        severity=row["severity"], message=row["message"], metric=row["metric"], value=row["value"],
        limit=row["limit_value"], impact_gel=row["impact_gel"], created_at=row["created_at"],
    )


def to_purchase_request(row: sqlite3.Row, cfg: CompanyConfig) -> PurchaseRequest:
    mat = next((m for m in cfg.materials if m.id == row["material_id"]), None)
    return PurchaseRequest(
        id=row["id"], company_id=row["company_id"], material_id=row["material_id"],
        material_name=mat.name if mat else row["material_id"], qty=row["qty"],
        unit=mat.unit if mat else "", status=row["status"],
        created_at=row["created_at"], decided_at=row["decided_at"], received_at=row["received_at"],
    )


def to_reading(row: sqlite3.Row) -> Reading:
    return Reading(**{k: row[k] for k in Reading.model_fields})


def stock_levels(conn: sqlite3.Connection, company_id: str) -> dict[str, float]:
    rows = conn.execute(
        "SELECT material_id, SUM(delta) AS qty FROM stock_movements WHERE company_id = ? GROUP BY material_id",
        (company_id,),
    ).fetchall()
    return {r["material_id"]: r["qty"] or 0.0 for r in rows}
