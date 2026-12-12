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


def _cement_values(rng: random.Random, line: str, shift: str) -> dict:
    product = rng.choice(["m400", "m500", "m500"])
    output = rng.uniform(370, 430)
    kwh_t = rng.gauss(30.6, 0.7)
    if line == "mill_2" and shift == "night":  # planted anomaly: mill 2 night shift wastes energy
        kwh_t += 2.6
    clinker_f = rng.gauss(0.72 if product == "m400" else 0.85, 0.015)
    downtime, reason = 0.0, None
    # planted pattern: mill 2 stops more often, mostly because of the belt conveyor
    if rng.random() < (0.25 if line == "mill_2" else 0.1):
        downtime = rng.choice([0.5, 1, 1, 1.5, 2])
        reason = rng.choices(["ლენტური კონვეიერი", "სეპარატორი", "ელექტრობა", "ნედლეულის მიწოდება"],
                             weights=[6 if line == "mill_2" else 1, 2, 1, 2])[0]
    v = {
        "line": line, "shift": shift, "product": product,
        "output_t": round(output, 1),
        "energy_kwh": round(output * kwh_t, -1),
        "clinker_t": round(output * clinker_f, 1),
        "gypsum_t": round(output * rng.uniform(0.044, 0.049), 1),
        "additive_t": round(output * (1 - clinker_f - 0.047), 1),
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


def main() -> None:
    if DATABASE_PATH.exists():
        DATABASE_PATH.unlink()
    db.init_db()
    with db.session() as conn:
        cement = load_config("cement-demo")
        db.save_company(conn, cement)
        n = seed_cement_history(conn, cement)
        print(f"cement-demo: {n} records")
        if "--all" in sys.argv:
            db.save_company(conn, load_config("cable-demo"))
            print("cable-demo: config only")
    print(f"database: {DATABASE_PATH}")


if __name__ == "__main__":
    main()
