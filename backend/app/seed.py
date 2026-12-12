"""Demo data. Numbers are illustrative, not any real company's.

python -m backend.app.seed           # reset DB, seed cement-demo with 14 days of history
python -m backend.app.seed --all     # also add cable-demo (config only)
"""
from __future__ import annotations

import json
import random
import sys
from datetime import date, timedelta
from pathlib import Path

from . import db, engine
from .schemas import CompanyConfig
from .settings import DATABASE_PATH

CONFIGS = Path(__file__).parent / "seed_configs"

# stock after seeding: gypsum sits just above its minimum so one live record triggers a purchase request
TARGET_STOCK = {"clinker": 6500, "gypsum": 315, "additive": 1200}

SHIFT_HOURS = {"day": "10:00", "evening": "18:00", "night": "02:00"}


def load_config(company_id: str) -> CompanyConfig:
    return CompanyConfig.model_validate_json((CONFIGS / f"{company_id}.json").read_text(encoding="utf-8"))


DOWNTIME_REASONS = ["ლენტური კონვეიერი", "სეპარატორი", "ელექტრობა", "ნედლეულის მიწოდება", "ციკლონის გაჭედვა",
                    "სველი მასალის გაჭედვა სადინარში", "ლენტზე ნარჩენი"]


def _cement_values(rng: random.Random, line: str, shift: str) -> dict:
    product = rng.choice(["m400", "m500", "m500"])
    output = rng.uniform(370, 430)
    kwh_t = rng.gauss(30.6, 0.7)
    blaine = rng.gauss(3780 if product == "m500" else 3640, 60)
    residue = rng.gauss(8.5 if product == "m500" else 10.0, 0.9)
    if line == "mill_2" and shift == "night":  # planted anomaly: mill 2 night shift wastes energy (over-grinds)
        kwh_t += 2.6
        blaine += 150
        residue -= 1.5
    clinker_f = rng.gauss(0.84 if product == "m400" else 0.92, 0.015)  # CEM II/A ≈ 0.84, CEM I ≈ 0.92
    gypsum_f = rng.uniform(0.044, 0.049)
    downtime, reason = 0.0, None
    # planted pattern: mill 2 stops more often, mostly because of the belt conveyor
    if rng.random() < (0.25 if line == "mill_2" else 0.1):
        downtime = rng.choice([0.5, 1, 1, 1.5, 2])
        weights = [10, 2, 1, 2, 1, 2, 1] if line == "mill_2" else [1, 2, 1, 2, 1, 1, 1]
        reason = rng.choices(DOWNTIME_REASONS, weights=weights)[0]
    v = {
        "line": line, "shift": shift, "product": product,
        "output_t": round(output, 1),
        "energy_kwh": round(output * kwh_t, -1),
        "clinker_t": round(output * clinker_f, 1),
        "gypsum_t": round(output * gypsum_f, 1),
        "additive_t": round(output * max(0.0, 1 - clinker_f - gypsum_f), 1),  # CEM I: almost none
        "blaine_cm2g": round(blaine, -1),
        "residue45_pct": round(residue, 1),
        # SO3 comes mostly from gypsum, a little from clinker
        "so3_pct": round(gypsum_f * 100 * 0.42 + clinker_f * 0.9 + rng.gauss(0, 0.08), 2),
        "downtime_h": downtime,
    }
    if reason:
        v["downtime_reason"] = reason
    return v


def seed_cement_history(conn, cfg: CompanyConfig, days: int = 14) -> int:
    rng = random.Random(42)
    n = 0
    for d in range(days, 0, -1):
        day = (date.today() - timedelta(days=d)).isoformat()
        for shift in ("day", "evening", "night"):
            for line in ("mill_1", "mill_2"):
                values = _cement_values(rng, line, shift)
                cur = conn.execute(
                    """INSERT INTO records (company_id, created_at, shift_date, source, author, raw_text, status,
                                            values_json) VALUES (?, ?, ?, 'import', 'seed', NULL, 'confirmed', ?)""",
                    (cfg.id, f"{day}T{SHIFT_HOURS[shift]}:00", day, json.dumps(values, ensure_ascii=False)),
                )
                engine.process_record(conn, cfg, cur.lastrowid, apply_stock=False)
                n += 1
    for material_id, qty in TARGET_STOCK.items():
        conn.execute(
            """INSERT INTO stock_movements (company_id, material_id, delta, reason, created_at)
               VALUES (?, ?, ?, 'opening balance', ?)""",
            (cfg.id, material_id, qty, db.now()),
        )
    return n


def seed_orders(conn, cfg: CompanyConfig) -> int:
    """Demo orders sized from the seeded production so the dashboard shows every status:
    done, almost done (~92 %), late (~70 %), open. Customers are fictional."""
    created = date.today() - timedelta(days=13)
    created_at = f"{created.isoformat()}T09:00:00"

    def produced(product: str) -> float:
        rows = conn.execute(
            """SELECT values_json FROM records WHERE company_id = ? AND status = 'confirmed' AND shift_date >= ?""",
            (cfg.id, created.isoformat()))
        return sum(v["output_t"] for v in (json.loads(r["values_json"]) for r in rows) if v["product"] == product)

    def hundreds(x: float) -> float:
        return float(round(x / 100) * 100)

    def due(days: int) -> str:
        return (date.today() + timedelta(days=days)).isoformat()

    m500, m400 = produced("m500"), produced("m400")
    first = hundreds(m500 * 0.45 - 50)  # earliest due -> filled first -> done
    orders = [
        ("შპს „ალფა მშენებელი“", "m500", first, due(-4)),
        ("შპს „ბეტა ბეტონი“", "m500", hundreds((m500 - first) / 0.92), due(3)),  # almost done
        ("შპს „გამა გზები“", "m400", hundreds(m400 / 0.7), due(-2)),  # late
        ("შპს „დელტა დეველოპმენტი“", "m500", 6000.0, due(12)),  # open
        ("შპს „ეფსილონ ხიდები“", "m400", 2500.0, due(9)),  # open
    ]
    for customer, product, qty, due_date in orders:
        conn.execute(
            "INSERT INTO orders (company_id, customer, product, qty, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (cfg.id, customer, product, qty, due_date, created_at))
    return len(orders)


def reset(conn, include_cable: bool = True) -> dict:
    """Empty every table and seed the demo again, in the caller's transaction.

    Used by POST /api/demo/reset while the server runs, so it clears rows instead of deleting the file
    (Windows cannot delete an open SQLite file). Companies added through onboarding are removed too.
    """
    tables = [r["name"] for r in conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
    for table in sorted(tables, key=lambda t: t == "companies"):  # companies last: records reference them
        conn.execute(f'DELETE FROM "{table}"')
    if conn.execute("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_sequence'").fetchone():
        conn.execute("DELETE FROM sqlite_sequence")  # ids start from 1 again
    cement = load_config("cement-demo")
    db.save_company(conn, cement)
    records = seed_cement_history(conn, cement)
    orders = seed_orders(conn, cement)
    companies = [cement.id]
    if include_cable:
        db.save_company(conn, load_config("cable-demo"))
        companies.append("cable-demo")
    return {"companies": companies, "records": records, "orders": orders}


def main() -> None:
    if DATABASE_PATH.exists():
        DATABASE_PATH.unlink()
    db.init_db()
    with db.session() as conn:
        out = reset(conn, include_cable="--all" in sys.argv)
    print(f"cement-demo: {out['records']} records, {out['orders']} orders")
    if "cable-demo" in out["companies"]:
        print("cable-demo: config only")
    print(f"database: {DATABASE_PATH}")


if __name__ == "__main__":
    main()
