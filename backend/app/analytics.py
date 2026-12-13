"""Fixed analytics functions. The Q&A assistant may call ONLY these (see ANALYTICS registry).

Every function returns plain JSON-serializable data. Dates are shift_date (YYYY-MM-DD).
"""
from __future__ import annotations

import json
import sqlite3
from collections import defaultdict
from datetime import date, timedelta

from . import db, engine
from .schemas import CompanyConfig


def _since(days: int) -> str:
    return (date.today() - timedelta(days=max(days, 1) - 1)).isoformat()


def _records(conn: sqlite3.Connection, cfg: CompanyConfig, days: int) -> list[dict]:
    rows = conn.execute(
        """SELECT id, shift_date, values_json, metrics_json FROM records
           WHERE company_id = ? AND status = 'confirmed' AND shift_date >= ? ORDER BY shift_date""",
        (cfg.id, _since(days)),
    ).fetchall()
    return [dict(id=r["id"], date=r["shift_date"], values=json.loads(r["values_json"]),
                 metrics=json.loads(r["metrics_json"])) for r in rows]


LOSSES_GROUP_BY = ("line", "product", "shift", "metric", "date")


def losses_by(conn: sqlite3.Connection, cfg: CompanyConfig, group_by: str = "line", days: int = 14) -> list[dict]:
    """GEL lost through norm deviations, grouped by line | product | shift | metric | date."""
    if group_by not in LOSSES_GROUP_BY:
        raise ValueError(f"group_by must be one of {', '.join(LOSSES_GROUP_BY)}, not {group_by!r}")
    records = {r["id"]: r for r in _records(conn, cfg, days)}
    alerts = conn.execute(
        "SELECT record_id, metric, impact_gel FROM alerts WHERE company_id = ? AND kind = 'norm'",
        (cfg.id,),
    ).fetchall()
    ref = {"line": "lines", "product": "products", "shift": "shifts"}.get(group_by)
    key_field = cfg.key_for_ref(ref) if ref else None
    totals: dict[str, dict] = defaultdict(lambda: {"impact_gel": 0.0, "count": 0})
    for a in alerts:
        rec = records.get(a["record_id"])
        if rec is None:
            continue
        if group_by == "metric":
            key = a["metric"]
            label = next((m.label for m in cfg.metrics if m.id == key), key)
        elif group_by == "date":
            key = label = rec["date"]
        else:
            key = rec["values"].get(key_field, "?")
            label = cfg.name_of(ref, key)
        totals[key]["label"] = label
        totals[key]["impact_gel"] += a["impact_gel"]
        totals[key]["count"] += 1
    out = [{"key": k, **v, "impact_gel": round(v["impact_gel"], 2)} for k, v in totals.items()]
    return sorted(out, key=lambda x: (x["key"] if group_by == "date" else -x["impact_gel"]))


def metric_trend(conn: sqlite3.Connection, cfg: CompanyConfig, metric: str, days: int = 14,
                 line: str | None = None, product: str | None = None) -> dict:
    """Daily average of a metric, optionally for one line and/or one product, with the norm that applies.

    A norm set for one line or product is shown only when the trend is filtered to it: across all products a
    per-product limit (e.g. clinker share of CEM I vs CEM II) would be the wrong line on the chart.
    """
    line_key, product_key = cfg.key_for_ref("lines"), cfg.key_for_ref("products")
    per_day: dict[str, list[float]] = defaultdict(list)
    for r in _records(conn, cfg, days):
        if line and r["values"].get(line_key) != line:
            continue
        if product and r["values"].get(product_key) != product:
            continue
        v = r["metrics"].get(metric)
        if v is not None:
            per_day[r["date"]].append(v)
    norms = [n for n in cfg.norms
             if n.metric == metric and n.line in (None, line) and n.product in (None, product)]
    # most specific first: a norm for this line/product beats a general one
    norm = max(norms, key=lambda n: (n.line is not None) + (n.product is not None), default=None)
    m = next((m for m in cfg.metrics if m.id == metric), None)
    return {
        "metric": metric, "label": m.label if m else metric, "unit": m.unit if m else "",
        "line": line, "product": product,
        "norm_max": norm.max if norm else None, "norm_min": norm.min if norm else None,
        "points": [{"date": d, "value": round(sum(v) / len(v), 3)} for d, v in sorted(per_day.items())],
    }


def downtime_reasons(conn: sqlite3.Connection, cfg: CompanyConfig, days: int = 14) -> list[dict]:
    """Downtime hours by reason."""
    hours_key, reason_key = cfg.key_for_role("downtime_hours"), cfg.key_for_role("downtime_reason")
    if not hours_key:
        return []
    totals: dict[str, dict] = defaultdict(lambda: {"hours": 0.0, "count": 0})
    for r in _records(conn, cfg, days):
        h = float(r["values"].get(hours_key) or 0)
        if h <= 0:
            continue
        reason = r["values"].get(reason_key) or "უცნობი"
        totals[reason]["hours"] += h
        totals[reason]["count"] += 1
    return sorted(({"reason": k, "hours": round(v["hours"], 2), "count": v["count"]} for k, v in totals.items()),
                  key=lambda x: -x["hours"])


def stock_status(conn: sqlite3.Connection, cfg: CompanyConfig) -> list[dict]:
    """Current stock of every material vs its minimum."""
    levels = db.stock_levels(conn, cfg.id)
    return [{"material_id": m.id, "name": m.name, "unit": m.unit, "qty": round(levels.get(m.id, 0.0), 2),
             "stock_min": m.stock_min, "below_min": levels.get(m.id, 0.0) < m.stock_min} for m in cfg.materials]


def daily_summary(conn: sqlite3.Connection, cfg: CompanyConfig, day: str | None = None) -> dict:
    """Everything for one day: output by product, GEL lost, alerts, downtime."""
    day = day or date.today().isoformat()
    rows = conn.execute(
        """SELECT id, values_json FROM records
           WHERE company_id = ? AND status = 'confirmed' AND shift_date = ?""", (cfg.id, day),
    ).fetchall()
    ids = [r["id"] for r in rows]
    output_key, product_key = cfg.key_for_role("output"), cfg.key_for_ref("products")
    hours_key = cfg.key_for_role("downtime_hours")
    output: dict[str, float] = defaultdict(float)
    downtime = 0.0
    for r in rows:
        v = json.loads(r["values_json"])
        if output_key:
            output[cfg.name_of("products", v.get(product_key, "?"))] += float(v.get(output_key) or 0)
        if hours_key:
            downtime += float(v.get(hours_key) or 0)
    # breakdowns („ავარია“) of this day not yet written into a shift report, still running ones up to now:
    # without them the hero says „გაჩერება 0 სთ“ while the alert list says a line stopped
    downtime += sum(engine.incident_minutes(r) for r in conn.execute(
        "SELECT * FROM incidents WHERE company_id = ? AND record_id IS NULL AND substr(started_at, 1, 10) = ?",
        (cfg.id, day))) / 60
    alerts = []
    if ids:
        marks = ",".join("?" * len(ids))
        alerts = [db.to_alert(a).model_dump() for a in conn.execute(
            f"SELECT * FROM alerts WHERE record_id IN ({marks}) ORDER BY impact_gel DESC", ids)]
    output_unit = cfg.field(output_key).unit if output_key else ""
    return {
        "date": day, "company": cfg.name, "records": len(rows),
        "output": [{"product": k, "qty": round(q, 2), "unit": output_unit} for k, q in output.items()],
        "downtime_hours": round(downtime, 2),
        "impact_gel_total": round(sum(a["impact_gel"] for a in alerts), 2),
        "alerts": alerts,
        "stock_below_min": [s for s in stock_status(conn, cfg) if s["below_min"]],
    }


def orders_status(conn: sqlite3.Connection, cfg: CompanyConfig) -> list[dict]:
    """Every order with produced_qty / progress_pct / status, earliest due date first.

    produced_qty is computed, not stored: confirmed output of the order's product with shift_date on or after
    the order's creation day, allocated record by record to the unfinished orders with the earliest due_date.
    """
    today = date.today().isoformat()
    orders = [dict(r) for r in conn.execute(
        "SELECT * FROM orders WHERE company_id = ? ORDER BY due_date, id", (cfg.id,))]
    for o in orders:
        o["produced_qty"] = 0.0
    output_key, product_key = cfg.key_for_role("output"), cfg.key_for_ref("products")
    if orders and output_key and product_key:
        first_day = min(o["created_at"][:10] for o in orders)
        rows = conn.execute(
            """SELECT shift_date, values_json FROM records WHERE company_id = ? AND status = 'confirmed'
               AND shift_date >= ? ORDER BY shift_date, id""", (cfg.id, first_day))
        for r in rows:
            v = json.loads(r["values_json"])
            left = float(v.get(output_key) or 0)
            for o in orders:
                if left <= 0:
                    break
                if o["product"] != v.get(product_key) or o["created_at"][:10] > r["shift_date"]:
                    continue
                take = min(left, o["qty"] - o["produced_qty"])
                if take > 0:
                    o["produced_qty"] += take
                    left -= take
    units = {p.id: p.unit for p in cfg.products}
    out = []
    for o in orders:
        done = o["produced_qty"] >= o["qty"] - 1e-9
        status = ("done" if done else "late" if o["due_date"] < today
                  else "in_progress" if o["produced_qty"] > 0 else "open")
        out.append({
            "id": o["id"], "company_id": o["company_id"], "customer": o["customer"], "product": o["product"],
            "product_name": cfg.name_of("products", o["product"]), "qty": o["qty"],
            "unit": units.get(o["product"], ""), "due_date": o["due_date"], "created_at": o["created_at"],
            "produced_qty": round(o["produced_qty"], 2),
            "progress_pct": round(min(o["produced_qty"] / o["qty"], 1.0) * 100, 1),
            "status": status,
        })
    return out


# name -> function; Q&A tools and GET /analytics/{name} use this registry
ANALYTICS = {
    "losses_by": losses_by,
    "metric_trend": metric_trend,
    "downtime_reasons": downtime_reasons,
    "stock_status": stock_status,
    "daily_summary": daily_summary,
    "orders_status": orders_status,
}
