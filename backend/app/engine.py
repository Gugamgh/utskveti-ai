"""Rules engine: validation, metrics, norm deviations in GEL, stock and purchase requests.

Deterministic code only — the LLM never computes numbers.
"""
from __future__ import annotations

import json
import sqlite3
from typing import Any

from . import db
from .formula import evaluate, names_in
from .schemas import Alert, CompanyConfig, FieldError, Norm, PurchaseRequest


def fmt(x: float, digits: int = 0) -> str:
    """Georgian-style number: 14 200 / 34,6 (trailing zeros dropped)"""
    s = f"{x:,.{digits}f}".replace(",", " ")
    if digits:
        s = s.rstrip("0").rstrip(".")
    return s.replace(".", ",")


# ---------------------------------------------------------------- validation

def to_number(v: Any) -> float:
    if isinstance(v, (int, float)):
        return float(v)
    return float(str(v).replace(" ", "").replace(" ", "").replace(",", "."))


def match_ref(cfg: CompanyConfig, ref: str, v: Any) -> str | None:
    """Map an id, name or alias (any case) to the item id."""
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
                n = to_number(v)
            except ValueError:
                errors.append(FieldError(key=f.key, error="not a number"))
                continue
            if n < 0:
                errors.append(FieldError(key=f.key, error="negative"))
                continue
            clean[f.key] = n
        elif f.type == "ref":
            item_id = match_ref(cfg, f.ref, v)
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
    """A missing optional number counts as 0, unless every field a formula uses is missing: then the
    metric is null (an unreported lab value such as Blaine must not become 0 and break its norm)."""
    numbers = {f.key: values.get(f.key, 0.0 if not f.required else None)
               for f in cfg.report_fields if f.type == "number"}
    reported = {k for k in numbers if values.get(k) is not None}
    out: dict[str, float | None] = {}
    for m in cfg.metrics:
        used = names_in(m.formula) & numbers.keys()
        out[m.id] = None if used and not used & reported else evaluate(m.formula, numbers)
    return out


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
            message=f"{where}: {metric.label} {fmt(value, 2)} {metric.unit}, ნორმა {sign} {fmt(limit, 2)}"
                    + (f" → +{fmt(impact)} ₾" if impact else ""),
        ))
    return out


# ---------------------------------------------------------------- sanity check (human factor)

CHECK_HISTORY = 30  # confirmed records of the same line to compare with
CHECK_MIN_ROBUST = 10  # fewer than this -> 0.5–1.5 × median instead of median ± 3 × MAD


def _median(xs: list[float]) -> float:
    xs = sorted(xs)
    mid = len(xs) // 2
    return xs[mid] if len(xs) % 2 else (xs[mid - 1] + xs[mid]) / 2


def _digits(x: float) -> int:
    return 0 if abs(x) >= 100 else 1 if abs(x) >= 10 else 2


def expected_range(history: list[float]) -> tuple[float, float] | None:
    """median ± 3 × MAD (scaled by 1.4826, i.e. ~3σ); with too few values or MAD 0: 0.5–1.5 × median.
    None when nothing can be said (no history, or the field is usually 0, like downtime)."""
    if not history:
        return None
    med = _median(history)
    if med <= 0:
        return None
    mad = _median([abs(x - med) for x in history]) * 1.4826
    if len(history) >= CHECK_MIN_ROBUST and mad > 0:
        return max(med - 3 * mad, 0.0), med + 3 * mad
    return 0.5 * med, 1.5 * med


def sanity_check(conn: sqlite3.Connection, cfg: CompanyConfig, values: dict[str, Any]) -> list[dict]:
    """Compare each reported number with recent confirmed records of the same line. Stores nothing."""
    line_key = cfg.key_for_ref("lines")
    line = match_ref(cfg, "lines", values[line_key]) if line_key and values.get(line_key) else None
    rows = conn.execute(
        """SELECT values_json FROM records WHERE company_id = ? AND status = 'confirmed'
           ORDER BY shift_date DESC, id DESC""", (cfg.id,))
    history: list[dict] = []
    for r in rows:
        v = json.loads(r["values_json"])
        if line is None or v.get(line_key) == line:
            history.append(v)
            if len(history) >= CHECK_HISTORY:
                break
    out = []
    for f in cfg.report_fields:
        if f.type != "number" or values.get(f.key) in (None, ""):
            continue
        try:
            value = to_number(values[f.key])
        except ValueError:
            continue
        rng = expected_range([float(v[f.key]) for v in history if v.get(f.key) is not None])
        if rng is None:
            continue
        lo, hi = rng
        d = _digits(hi)
        lo, hi = round(lo, d), round(hi, d)
        if lo <= value <= hi:
            continue
        unit = f" {f.unit}" if f.unit else ""
        out.append(dict(key=f.key, value=value, expected_min=lo, expected_max=hi,
                        message=f"{f.label} {fmt(value, 2)}{unit} უჩვეულოა "
                                f"(ჩვეულებრივ {fmt(lo, d)}–{fmt(hi, d)}). სწორია?"))
    return out


# ---------------------------------------------------------------- meter readings vs operator

MISMATCH_PCT = 3.0  # above this difference a "mismatch" alert is created
MISMATCH_CRITICAL_PCT = 10.0


def mismatch_alert(cfg: CompanyConfig, line: str, field_key: str, meter: float, reported: float) -> dict | None:
    if meter <= 0:
        return None
    pct = (reported - meter) / meter * 100
    if abs(pct) <= MISMATCH_PCT:
        return None
    f = cfg.field(field_key)
    unit = f" {f.unit}" if f and f.unit else ""
    sign = "−" if pct < 0 else "+"
    return dict(
        kind="mismatch", severity="critical" if abs(pct) > MISMATCH_CRITICAL_PCT else "warning",
        metric=field_key, value=reported, limit=meter, impact_gel=0,
        message=f"{cfg.name_of('lines', line)}: მრიცხველი {fmt(meter)}{unit}, "
                f"ოპერატორი {fmt(reported)} ({sign}{fmt(abs(pct), 1)} %)",
    )


def check_mismatch(conn: sqlite3.Connection, cfg: CompanyConfig, values: dict[str, Any],
                   shift_date: str) -> list[dict]:
    """Alerts for every field whose latest meter reading for this shift differs from the report."""
    line_key, shift_key = cfg.key_for_ref("lines"), cfg.key_for_ref("shifts")
    if not line_key or not shift_key or not values.get(line_key) or not values.get(shift_key):
        return []
    rows = conn.execute(
        """SELECT field, value FROM readings WHERE company_id = ? AND shift_date = ? AND line = ? AND shift = ?
           ORDER BY id""", (cfg.id, shift_date, values[line_key], values[shift_key])).fetchall()
    latest = {r["field"]: r["value"] for r in rows}  # later rows overwrite earlier ones
    out = []
    for field_key, meter in latest.items():
        if values.get(field_key) is None:
            continue
        a = mismatch_alert(cfg, values[line_key], field_key, meter, float(values[field_key]))
        if a:
            out.append(a)
    return out


# ---------------------------------------------------------------- processing

def insert_alert(conn: sqlite3.Connection, company_id: str, record_id: int | None, a: dict,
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

    found = check_norms(cfg, values, metrics) + check_mismatch(conn, cfg, values, row["shift_date"])
    alerts = [insert_alert(conn, cfg.id, record_id, a, created_at) for a in found]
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
        alerts.append(insert_alert(conn, cfg.id, record_id, dict(
            kind="stock", severity="warning", metric=None, value=round(level, 2), limit=mat.stock_min,
            impact_gel=0,
            message=f"{mat.name}: ნაშთი {fmt(level)} {mat.unit}, ზღვარი {fmt(mat.stock_min)} {mat.unit} "
                    f"→ შესყიდვის მოთხოვნა {fmt(mat.reorder_qty)} {mat.unit}",
        ), created_at))
    return alerts, prs
