"""CSV export for accounting software (FINA, ORIS, 1C).

Georgian Excel opens these correctly: UTF-8 with BOM, ";" separator, decimal comma, Georgian headers.
"""
from __future__ import annotations

import csv
import io
import json
import sqlite3
from typing import Any

from . import db
from .schemas import CompanyConfig

BOM = "﻿"


def num(x: Any) -> str:
    """410.0 -> '410', 34.6345 -> '34,6345' (no thousands separator, so Excel reads it as a number)."""
    if x is None or x == "":
        return ""
    s = f"{float(x):.4f}".rstrip("0").rstrip(".")
    return s.replace(".", ",")


def _csv(header: list[str], rows: list[list[Any]]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";", lineterminator="\r\n")
    w.writerow(header)
    w.writerows(rows)
    return BOM + buf.getvalue()


def _with_unit(label: str, unit: str | None) -> str:
    return f"{label} ({unit})" if unit else label


def records_csv(conn: sqlite3.Connection, cfg: CompanyConfig, date_from: str | None, date_to: str | None) -> str:
    """Confirmed records, oldest first. Refs are written as names, numbers with a decimal comma."""
    sql, args = "SELECT * FROM records WHERE company_id = ? AND status = 'confirmed'", [cfg.id]
    if date_from:
        sql, args = sql + " AND shift_date >= ?", args + [date_from]
    if date_to:
        sql, args = sql + " AND shift_date <= ?", args + [date_to]
    rows = conn.execute(sql + " ORDER BY shift_date, id", args).fetchall()

    header = ["ID", "თარიღი", "წყარო", "ავტორი"]
    header += [_with_unit(f.label, f.unit) for f in cfg.report_fields]
    header += [_with_unit(m.label, m.unit) for m in cfg.metrics]
    out = []
    for r in rows:
        values, metrics = json.loads(r["values_json"]), json.loads(r["metrics_json"])
        line = [r["id"], r["shift_date"], r["source"], r["author"] or ""]
        for f in cfg.report_fields:
            v = values.get(f.key)
            if f.type == "number":
                line.append(num(v))
            elif f.type == "ref" and v is not None:
                line.append(cfg.name_of(f.ref, v))
            else:
                line.append("" if v is None else v)
        line += [num(metrics.get(m.id)) for m in cfg.metrics]
        out.append(line)
    return _csv(header, out)


def stock_csv(conn: sqlite3.Connection, cfg: CompanyConfig) -> str:
    levels = db.stock_levels(conn, cfg.id)
    header = ["კოდი", "მასალა", "ერთეული", "ნაშთი", "მინიმუმი", "ფასი (₾)", "ღირებულება (₾)"]
    rows = []
    for m in cfg.materials:
        qty = round(levels.get(m.id, 0.0), 2)
        rows.append([m.id, m.name, m.unit, num(qty), num(m.stock_min), num(m.price_gel),
                     num(round(qty * m.price_gel, 2))])
    return _csv(header, rows)
