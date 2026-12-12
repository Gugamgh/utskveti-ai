"""Simulated electricity meter: posts one reading to the backend.

python -m backend.sim.meter --line mill_2 --shift night --kwh 14650
python -m backend.sim.meter --line "წისქვილი 2" --shift ღამე --kwh 14650 --date 2026-12-12

When the operator's report for that shift differs by more than 3 %, the backend creates a "mismatch" alert.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import date

from dotenv import load_dotenv

load_dotenv()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="post a meter reading")
    ap.add_argument("--line", required=True, help="line id, name or alias (mill_2)")
    ap.add_argument("--shift", required=True, help="shift id, name or alias (night)")
    ap.add_argument("--kwh", type=float, required=True, help="energy for the shift, kWh")
    ap.add_argument("--field", default="energy_kwh", help="report field the meter measures")
    ap.add_argument("--date", default=date.today().isoformat(), help="shift date YYYY-MM-DD (default today)")
    ap.add_argument("--company", default=os.getenv("BOT_COMPANY_ID", "cement-demo"))
    ap.add_argument("--api", default=os.getenv("API_BASE_URL", "http://127.0.0.1:8000"))
    args = ap.parse_args(argv)

    body = {"shift_date": args.date, "line": args.line, "shift": args.shift, "field": args.field,
            "value": args.kwh, "source": "meter"}
    req = urllib.request.Request(
        f"{args.api.rstrip('/')}/api/companies/{args.company}/readings",
        data=json.dumps(body).encode(), method="POST",
        headers={"Content-Type": "application/json", "X-PIN": os.getenv("WEB_PIN", "")},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            result = json.load(resp)
    except urllib.error.HTTPError as e:
        print(f"error {e.code}: {e.read().decode(errors='replace')}", file=sys.stderr)
        return 1
    except urllib.error.URLError as e:
        print(f"backend not reachable at {args.api}: {e.reason}", file=sys.stderr)
        return 1
    r = result["reading"]
    print(f"reading #{r['id']}: {r['shift_date']} {r['line']} {r['shift']} {r['field']} = {r['value']}")
    for a in result["alerts"]:
        print(f"ALERT: {a['message']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
