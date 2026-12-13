"""Rules engine: validation, metrics, norm deviations in GEL, stock and purchase requests.

Deterministic code only — the LLM never computes numbers.
"""
from __future__ import annotations

import json
import sqlite3
from datetime import datetime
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


# ---------------------------------------------------------------- mass balance (anti-fraud, level 2)

def check_balance(cfg: CompanyConfig, values: dict[str, Any]) -> dict | None:
    """Raw materials in vs product + scrap out. Skipped when an input or output is not reported at all."""
    mb = cfg.mass_balance
    if mb is None:
        return None

    def total(terms) -> float | None:
        reported = [t for t in terms if values.get(t.field) not in (None, "")]
        if not reported:
            return None
        return sum(float(values[t.field]) * t.factor for t in reported)

    inp, out = total(mb.inputs), total(mb.outputs)
    if not inp or not out:
        return None
    pct = (inp - out) / out * 100
    if abs(pct) <= mb.tolerance_pct:
        return None
    line_key = cfg.key_for_ref("lines")
    where = cfg.name_of("lines", values[line_key]) if line_key and values.get(line_key) else cfg.name
    diff, share = fmt(abs(inp - out)), fmt(abs(pct), 1)
    if pct < 0:  # more product than raw material: the operator most likely left some consumption out
        text = f"პროდუქცია {diff} {mb.unit}-ით მეტია ნედლეულზე ({share} %) — ხარჯი სავარაუდოდ არასრულადაა ჩაწერილი"
    else:  # raw material that left no trace in product or scrap
        text = f"{diff} {mb.unit} ნედლეული უკვალოდ დაიკარგა ({share} %) — შესაძლო დანაკარგი"
    return dict(
        kind="mismatch", severity="critical" if abs(pct) > 3 * mb.tolerance_pct else "warning",
        metric="mass_balance", value=round(inp, 2), limit=round(out, 2), impact_gel=0,
        message=f"{where}: მასის ბალანსი — {text}",
    )


# ---------------------------------------------------------------- incidents („ავარია“ / „ჩაირთო“)

def downtime_cost_per_hour(cfg: CompanyConfig) -> float:
    """₾ lost per hour of a stopped line: the config value, else the downtime norm's cost per hour."""
    if cfg.downtime_cost_per_hour_gel is not None:
        return cfg.downtime_cost_per_hour_gel
    hours_key = cfg.key_for_role("downtime_hours")
    for n in cfg.norms:
        m = next((x for x in cfg.metrics if x.id == n.metric), None)
        if m and hours_key and m.formula.strip() == hours_key and not n.multiplier_field:
            return n.cost_per_unit_gel
    return 0.0


def match_reason(cfg: CompanyConfig, text: str | None) -> str | None:
    """Free text („ლენტა გაიჭედა“) -> a downtime_reason option („ლენტური კონვეიერი“) by word stems."""
    if not text:
        return None
    reason_key = cfg.key_for_role("downtime_reason")
    f = cfg.field(reason_key) if reason_key else None
    options = (f.options if f and f.options else cfg.downtime_reasons) or []
    words = [w for w in text.lower().replace(",", " ").replace(".", " ").split() if len(w) >= 4]
    best, score = None, 0
    for opt in options:
        stems = [w[:4] for w in opt.lower().split() if len(w) >= 4]
        s = sum(1 for st in stems if any(w.startswith(st) for w in words))
        if s > score:
            best, score = opt, s
    return best


def _parse_dt(s: str) -> datetime:
    return datetime.fromisoformat(s)


def incident_minutes(row: sqlite3.Row) -> float:
    """Minutes a line has been (or was) stopped; still running incidents count up to now."""
    end = _parse_dt(row["resolved_at"]) if row["resolved_at"] else datetime.now()
    return max(0.0, (end - _parse_dt(row["started_at"])).total_seconds() / 60)


def fmt_duration(minutes: float) -> str:
    """Under a minute in seconds („40 წმ“), else whole minutes („12 წთ“): a 30-second stop never reads „0 წთ“."""
    seconds = round(minutes * 60)
    return f"{seconds} წმ" if seconds < 60 else f"{fmt(round(minutes))} წთ"


def to_incident(row: sqlite3.Row, cfg: CompanyConfig) -> dict:
    minutes = incident_minutes(row)
    cost = downtime_cost_per_hour(cfg)
    return dict(
        id=row["id"], company_id=row["company_id"], line=row["line"], line_name=cfg.name_of("lines", row["line"]),
        reason=row["reason"], reason_option=row["reason_option"], reported_by=row["reported_by"],
        started_at=row["started_at"], resolved_at=row["resolved_at"],
        status="resolved" if row["resolved_at"] else "active",
        duration_min=round(minutes, 1), cost_per_hour_gel=cost, loss_gel=round(minutes / 60 * cost, 2),
        record_id=row["record_id"],
    )


def fill_from_incidents(conn: sqlite3.Connection, cfg: CompanyConfig, values: dict[str, Any],
                        shift_date: str) -> list[int]:
    """Resolved incidents of this line and day not yet in a report: if the operator left downtime empty,
    write their minutes and reason into the report (the worker doesn't type them twice). Returns their ids,
    which the caller links to the record either way, so they are never counted twice."""
    line_key = cfg.key_for_ref("lines")
    if not line_key or not values.get(line_key):
        return []
    rows = conn.execute(
        """SELECT * FROM incidents WHERE company_id = ? AND line = ? AND resolved_at IS NOT NULL
           AND record_id IS NULL AND substr(started_at, 1, 10) = ? ORDER BY id""",
        (cfg.id, values[line_key], shift_date)).fetchall()
    if not rows:
        return []
    hours_key, reason_key = cfg.key_for_role("downtime_hours"), cfg.key_for_role("downtime_reason")
    if hours_key and not values.get(hours_key):
        values[hours_key] = round(sum(to_incident(r, cfg)["duration_min"] for r in rows) / 60, 2)
        reason = next((r["reason_option"] for r in reversed(rows) if r["reason_option"]), None)
        if reason_key and reason and not values.get(reason_key):
            values[reason_key] = reason
    return [r["id"] for r in rows]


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
    balance = check_balance(cfg, values)
    if balance:
        found.append(balance)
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
