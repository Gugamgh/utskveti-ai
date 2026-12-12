"""Rules engine: validation, metrics, norm deviations in GEL, stock and purchase requests.

Deterministic code only — the LLM never computes numbers.
"""
from __future__ import annotations

import json
import sqlite3
from typing import Any

from . import db
from .formula import evaluate
from .schemas import Alert, CompanyConfig, FieldError, Norm, PurchaseRequest


def fmt(x: float, digits: int = 0) -> str:
    """Georgian-style number: 14 200 / 34,6 (trailing zeros dropped)"""
    s = f"{x:,.{digits}f}".replace(",", " ")
    if digits:
        s = s.rstrip("0").rstrip(".")
    return s.replace(".", ",")


# ---------------------------------------------------------------- validation

def _to_number(v: Any) -> float:
    if isinstance(v, (int, float)):
        return float(v)
    return float(str(v).replace(" ", "").replace(" ", "").replace(",", "."))


def _match_ref(cfg: CompanyConfig, ref: str, v: Any) -> str | None:
    needle = str(v).strip().lower()
    for item in cfg.ref_items(ref):
        if needle in {item.id.lower(), item.name.lower(), *(a.lower() for a in item.aliases)}:
            return item.id
    return None


def validate_values(cfg: CompanyConfig, values: dict[str, Any]) -> tuple[dict[str, Any], list[FieldError]]:
    clean: dict[str, Any] = {}
    errors: list[FieldError] = []
    for f in cfg.report_fields:
        v = values.get(f.key)
        if v is None or (isinstance(v, str) and not v.strip()):
            if f.required:
                errors.append(FieldError(key=f.key, error="required"))
            continue
        if f.type == "number":
            try:
                n = _to_number(v)
            except ValueError:
                errors.append(FieldError(key=f.key, error="not a number"))
                continue
            if n < 0:
                errors.append(FieldError(key=f.key, error="negative"))
                continue
            clean[f.key] = n
        elif f.type == "ref":
            item_id = _match_ref(cfg, f.ref, v)
            if item_id is None:
                errors.append(FieldError(key=f.key, error=f"unknown {f.ref} item"))
                continue
            clean[f.key] = item_id
        elif f.type == "enum":
            if v not in f.options:
                errors.append(FieldError(key=f.key, error="not one of options"))
                continue
            clean[f.key] = v
        else:
            clean[f.key] = str(v)
    return clean, errors


def missing_required(cfg: CompanyConfig, values: dict[str, Any]) -> list[str]:
    return [f.key for f in cfg.report_fields if f.required and values.get(f.key) in (None, "")]


# ---------------------------------------------------------------- metrics + norms

def compute_metrics(cfg: CompanyConfig, values: dict[str, Any]) -> dict[str, float | None]:
    numbers = {f.key: values.get(f.key, 0.0 if not f.required else None)
               for f in cfg.report_fields if f.type == "number"}
    return {m.id: evaluate(m.formula, numbers) for m in cfg.metrics}


def _norm_applies(norm: Norm, cfg: CompanyConfig, values: dict[str, Any]) -> bool:
    if norm.line and values.get(cfg.key_for_ref("lines")) != norm.line:
        return False
    if norm.product and values.get(cfg.key_for_ref("products")) != norm.product:
        return False
    return True


def check_norms(cfg: CompanyConfig, values: dict[str, Any], metrics: dict[str, float | None]) -> list[dict]:
    """Returns alert dicts (not yet stored)."""
    out = []
    line_key = cfg.key_for_ref("lines")
    where = cfg.name_of("lines", values[line_key]) if line_key and values.get(line_key) else cfg.name
    for norm in cfg.norms:
        value = metrics.get(norm.metric)
        if value is None or not _norm_applies(norm, cfg, values):
            continue
        if norm.max is not None and value > norm.max:
            violation, limit, sign = value - norm.max, norm.max, "≤"
        elif norm.min is not None and value < norm.min:
            violation, limit, sign = norm.min - value, norm.min, "≥"
        else:
            continue
        mult = float(values.get(norm.multiplier_field, 0) or 0) if norm.multiplier_field else 1.0
        impact = round(violation * mult * norm.cost_per_unit_gel, 2)
        metric = next(m for m in cfg.metrics if m.id == norm.metric)
        severity = "critical" if limit == 0 or violation / abs(limit) > norm.critical_ratio else "warning"
        out.append(dict(
            kind="norm", severity=severity, metric=metric.id, value=round(value, 3), limit=limit,
            impact_gel=impact,
            message=f"{where}: {metric.label} {fmt(value, 2)} {metric.unit}, ნორმა {sign} {fmt(limit, 2)} "
                    f"→ +{fmt(impact)} ₾",
        ))
    return out


# ---------------------------------------------------------------- processing

def _insert_alert(conn: sqlite3.Connection, company_id: str, record_id: int | None, a: dict,
                  created_at: str) -> Alert:
    cur = conn.execute(
        """INSERT INTO alerts (company_id, record_id, kind, severity, message, metric, value, limit_value,
                               impact_gel, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (company_id, record_id, a["kind"], a["severity"], a["message"], a.get("metric"), a.get("value"),
         a.get("limit"), a.get("impact_gel", 0), created_at),
    )
    return db.to_alert(conn.execute("SELECT * FROM alerts WHERE id = ?", (cur.lastrowid,)).fetchone())


def process_record(conn: sqlite3.Connection, cfg: CompanyConfig, record_id: int, *,
                   apply_stock: bool = True) -> tuple[list[Alert], list[PurchaseRequest]]:
    row = conn.execute("SELECT * FROM records WHERE id = ?", (record_id,)).fetchone()
    values = json.loads(row["values_json"])
    created_at = row["created_at"]

    metrics = compute_metrics(cfg, values)
    conn.execute("UPDATE records SET metrics_json = ? WHERE id = ?", (json.dumps(metrics), record_id))

    alerts = [_insert_alert(conn, cfg.id, record_id, a, created_at) for a in check_norms(cfg, values, metrics)]
    prs: list[PurchaseRequest] = []
    if not apply_stock:
        return alerts, prs

    consumed = {f.consumes: float(values[f.key]) for f in cfg.report_fields
                if f.consumes and values.get(f.key)}
    for material_id, qty in consumed.items():
        conn.execute(
            """INSERT INTO stock_movements (company_id, material_id, delta, reason, record_id, created_at)
               VALUES (?, ?, ?, 'record', ?, ?)""",
            (cfg.id, material_id, -qty, record_id, created_at),
        )
    levels = db.stock_levels(conn, cfg.id)
    for material_id in consumed:
        mat = next(m for m in cfg.materials if m.id == material_id)
        level = levels.get(material_id, 0.0)
        if level >= mat.stock_min:
            continue
        pending = conn.execute(
            "SELECT 1 FROM purchase_requests WHERE company_id = ? AND material_id = ? AND status = 'pending'",
            (cfg.id, material_id),
        ).fetchone()
        if pending:
            continue
        cur = conn.execute(
            "INSERT INTO purchase_requests (company_id, material_id, qty, created_at) VALUES (?, ?, ?, ?)",
            (cfg.id, material_id, mat.reorder_qty, created_at),
        )
        prs.append(db.to_purchase_request(
            conn.execute("SELECT * FROM purchase_requests WHERE id = ?", (cur.lastrowid,)).fetchone(), cfg))
        alerts.append(_insert_alert(conn, cfg.id, record_id, dict(
            kind="stock", severity="warning", metric=None, value=round(level, 2), limit=mat.stock_min,
            impact_gel=0,
            message=f"{mat.name}: ნაშთი {fmt(level)} {mat.unit}, ზღვარი {fmt(mat.stock_min)} {mat.unit} "
                    f"→ შესყიდვის მოთხოვნა {fmt(mat.reorder_qty)} {mat.unit}",
        ), created_at))
    return alerts, prs
