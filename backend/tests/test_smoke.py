"""Smoke test of the backend through FastAPI's TestClient. Uses a temporary database, never data/utskveta.db.

python -m backend.tests.test_smoke        # no pytest needed
python -m pytest backend/tests -q         # if pytest is installed
"""
from __future__ import annotations

import os
import sys
import tempfile
from datetime import date, timedelta
from pathlib import Path

# must happen before backend.app is imported: settings read these once (load_dotenv never overrides them)
_TMP = Path(tempfile.mkdtemp(prefix="utskveta-test-"))
os.environ["DATABASE_PATH"] = str(_TMP / "test.db")
os.environ["WEB_PIN"] = ""

from fastapi.testclient import TestClient  # noqa: E402

from backend.app import settings  # noqa: E402
from backend.app.main import app  # noqa: E402
from backend.app.seed import main as seed  # noqa: E402

CID = "cement-demo"
API = f"/api/companies/{CID}"
TODAY = date.today().isoformat()


def fresh_client() -> TestClient:
    seed()
    return TestClient(app)


def record(line="mill_1", shift="day", product="m500", **over) -> dict:
    v = {"line": line, "shift": shift, "product": product, "output_t": 400, "energy_kwh": 12200,
         "clinker_t": 340, "gypsum_t": 18.6, "additive_t": 41, "downtime_h": 0}
    v.update(over)
    return {"values": v, "source": "web", "author": "test", "shift_date": TODAY}


def test_record_alerts_purchase_request():
    c = fresh_client()
    # mill 2 night: 34,6 kWh/t > 32, and 20 t of gypsum takes stock from 315 below the 300 minimum
    r = c.post(f"{API}/records", json=record("mill_2", "night", energy_kwh=14200, output_t=410, gypsum_t=20))
    assert r.status_code == 200, r.text
    body = r.json()
    kinds = {a["kind"] for a in body["alerts"]}
    assert {"norm", "stock"} <= kinds
    energy = next(a for a in body["alerts"] if a["metric"] == "kwh_per_t")
    assert energy["impact_gel"] > 0 and "₾" in energy["message"]
    assert len(body["purchase_requests"]) == 1
    pr = body["purchase_requests"][0]
    assert pr["material_id"] == "gypsum" and pr["status"] == "pending"

    # no second request while one is pending
    r = c.post(f"{API}/records", json=record())
    assert r.json()["purchase_requests"] == []

    # receive needs approval first, then adds stock
    assert c.post(f"{API}/purchase-requests/{pr['id']}/receive").status_code == 409
    assert c.post(f"{API}/purchase-requests/{pr['id']}/approve").json()["status"] == "approved"
    before = next(s for s in c.get(f"{API}/stock").json() if s["material_id"] == "gypsum")["qty"]
    r = c.post(f"{API}/purchase-requests/{pr['id']}/receive")
    assert r.status_code == 200 and r.json()["status"] == "received" and r.json()["received_at"]
    after = next(s for s in c.get(f"{API}/stock").json() if s["material_id"] == "gypsum")["qty"]
    assert after == before + pr["qty"]


def test_quality_norm_has_no_gel_part():
    c = fresh_client()
    r = c.post(f"{API}/records", json=record(blaine_cm2g=3400, residue45_pct=9, so3_pct=2.8))
    alerts = r.json()["alerts"]
    blaine = next(a for a in alerts if a["metric"] == "blaine")
    assert blaine["impact_gel"] == 0 and "₾" not in blaine["message"] and "ნორმა ≥ 3 500" in blaine["message"]
    assert r.json()["record"]["metrics"]["cost_per_t"] > 0
    # quality not reported -> metric is null, no alert
    r = c.post(f"{API}/records", json=record())
    assert r.json()["record"]["metrics"]["blaine"] is None
    assert not any(a["metric"] == "blaine" for a in r.json()["alerts"])


def test_check_endpoint():
    c = fresh_client()
    n_records = len(c.get(f"{API}/records").json())
    r = c.post(f"{API}/records/check", json={"values": {"line": "წისქვილი 2", "output_t": 4100, "energy_kwh": 12600}})
    assert r.status_code == 200, r.text
    warnings = r.json()["warnings"]
    assert [w["key"] for w in warnings] == ["output_t"]
    w = warnings[0]
    assert w["expected_min"] < 400 < w["expected_max"]
    assert w["message"].startswith("გამოშვება 4 100 ტ უჩვეულოა (ჩვეულებრივ ") and w["message"].endswith("სწორია?")
    # usual numbers -> no warnings; downtime (usually 0) is never flagged
    v = record()["values"] | {"downtime_h": 2}
    assert c.post(f"{API}/records/check", json={"values": v}).json()["warnings"] == []
    assert len(c.get(f"{API}/records").json()) == n_records  # stored nothing


def test_mismatch_alert():
    c = fresh_client()
    # reading first, then the operator's record
    r = c.post(f"{API}/readings", json={"shift_date": TODAY, "line": "mill_2", "shift": "night",
                                         "field": "energy_kwh", "value": 14650, "source": "meter"})
    assert r.status_code == 200 and r.json()["alerts"] == []
    r = c.post(f"{API}/records", json=record("mill_2", "night", energy_kwh=14200, output_t=410))
    mismatch = [a for a in r.json()["alerts"] if a["kind"] == "mismatch"]
    assert len(mismatch) == 1
    assert mismatch[0]["message"] == "წისქვილი 2: მრიცხველი 14 650 კვტსთ, ოპერატორი 14 200 (−3,1 %)"

    # record first, then the reading; within 3 % -> no alert
    c.post(f"{API}/records", json=record("mill_1", "day", energy_kwh=12200))
    ok = c.post(f"{API}/readings", json={"line": "mill_1", "shift": "day", "value": 12400})
    assert ok.json()["alerts"] == []
    bad = c.post(f"{API}/readings", json={"line": "წისქვილი 1", "shift": "დღე", "value": 13500})
    assert [a["kind"] for a in bad.json()["alerts"]] == ["mismatch"]
    assert len(c.get(f"{API}/readings", params={"day": TODAY}).json()) == 3
    assert c.post(f"{API}/readings", json={"line": "x", "shift": "day", "value": 1}).status_code == 422


def test_orders_progress():
    c = fresh_client()
    orders = c.get(f"{API}/orders").json()
    assert {o["status"] for o in orders} == {"done", "late", "in_progress", "open"}
    beta = next(o for o in orders if o["status"] == "in_progress")
    assert 85 < beta["progress_pct"] < 100
    # new confirmed m500 output goes to the earliest-due unfinished m500 order
    c.post(f"{API}/records", json=record(product="m500", output_t=400))
    beta2 = next(o for o in c.get(f"{API}/orders").json() if o["id"] == beta["id"])
    assert beta2["produced_qty"] == round(beta["produced_qty"] + 400, 2)

    due = (date.today() + timedelta(days=30)).isoformat()
    r = c.post(f"{API}/orders", json={"customer": "ტესტი", "product": "M400", "qty": 300, "due_date": due})
    assert r.status_code == 200, r.text
    assert r.json()["product"] == "m400" and r.json()["status"] == "open" and r.json()["unit"] == "ტ"
    assert c.get(f"{API}/analytics/orders_status").status_code == 200


def test_csv_export():
    c = fresh_client()
    frm = (date.today() - timedelta(days=3)).isoformat()
    r = c.get(f"{API}/export/records.csv", params={"from": frm, "to": TODAY})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    text = r.content.decode("utf-8")
    assert text.startswith("﻿")
    lines = text.lstrip("﻿").splitlines()
    header = lines[0].split(";")
    assert header[:2] == ["ID", "თარიღი"] and "გამოშვება (ტ)" in header
    assert len(lines) == 1 + 3 * 6  # 3 days x 6 records
    assert "," in lines[1] and "." not in lines[1].split(";")[header.index("გამოშვება (ტ)")]

    r = c.get(f"{API}/export/stock.csv")
    lines = r.content.decode("utf-8-sig").splitlines()
    assert lines[0].split(";")[1] == "მასალა" and len(lines) == 4


def test_import_csv_fallback_mapping():
    c = fresh_client()
    csv_text = ("თარიღი;წისქვილი;ცვლა;მარკა;გამოშვება (ტ);ელექტროენერგია;კლინკერი;თაბაშირი;გაჩერება\n"
                "10.12.2026;წისქვილი 1;დღე;M500;401,5;12 300;341;18;0\n"
                "10.12.2026;წისქვილი 2;ღამე;M400;390;13 800;281;17;1\n"
                "10.12.2026;წისქვილი 9;ღამე;M400;390;13 800;281;17;1\n")
    stock_before = c.get(f"{API}/stock").json()
    r = c.post(f"{API}/import", files={"file": ("shifts.csv", ("﻿" + csv_text).encode(), "text/csv")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["imported"] == 2 and body["skipped"] == 1
    assert body["errors"][0]["row"] == 4 and body["errors"][0]["errors"][0]["key"] == "line"
    assert body["mapping"]["გამოშვება (ტ)"] == "output_t" and body["mapping"]["თარიღი"] == "shift_date"
    imported = [x for x in c.get(f"{API}/records").json() if x["source"] == "import" and x["raw_text"] == "shifts.csv"]
    assert len(imported) == 2 and imported[0]["shift_date"] == "2026-12-10"
    assert c.get(f"{API}/stock").json() == stock_before  # imports never touch stock


def test_metric_trend_product_filter():
    c = fresh_client()
    url = f"{API}/analytics/metric_trend"
    # clinker norms are per product: no single norm line across all products
    mixed = c.get(url, params={"metric": "clinker_factor"}).json()
    assert mixed["norm_max"] is None and mixed["points"]
    cem1 = c.get(url, params={"metric": "clinker_factor", "product": "m500"}).json()
    cem2 = c.get(url, params={"metric": "clinker_factor", "product": "m400"}).json()
    assert cem1["norm_max"] == 0.95 and cem2["norm_max"] == 0.88
    assert min(p["value"] for p in cem1["points"]) > max(p["value"] for p in cem2["points"])
    # a general norm still shows with or without filters
    for params in ({}, {"product": "m500"}, {"line": "mill_2"}):
        assert c.get(url, params={"metric": "kwh_per_t", **params}).json()["norm_max"] == 32


def test_import_skips_duplicates():
    c = fresh_client()
    count = len(c.get(f"{API}/records", params={"limit": 1000}).json())
    # our own export, imported back: every row already exists
    exported = c.get(f"{API}/export/records.csv").content
    r = c.post(f"{API}/import", files={"file": ("export.csv", exported, "text/csv")})
    assert r.status_code == 200, r.text
    assert r.json()["imported"] == 0 and r.json()["duplicates"] == count
    # a row repeated inside one file is stored once; a second upload stores nothing
    csv_text = ("თარიღი;წისქვილი;ცვლა;მარკა;გამოშვება (ტ);ელექტროენერგია;კლინკერი;თაბაშირი\n"
                "10.12.2026;წისქვილი 1;დღე;M500;401,5;12 300;341;18\n"
                "10.12.2026;წისქვილი 1;დღე;M500;401,5;12 300;341;18\n")
    file = {"file": ("shifts.csv", csv_text.encode(), "text/csv")}
    body = c.post(f"{API}/import", files=file).json()
    assert body["imported"] == 1 and body["duplicates"] == 1 and body["skipped"] == 0
    body = c.post(f"{API}/import", files=file).json()
    assert body["imported"] == 0 and body["duplicates"] == 2
    assert len(c.get(f"{API}/records", params={"limit": 1000}).json()) == count + 1


def test_web_pin():
    c = fresh_client()
    settings.WEB_PIN = "1234"
    try:
        assert c.get("/api/health").status_code == 200
        assert c.get("/api/companies").status_code == 401
        assert c.get("/api/companies", headers={"X-PIN": "0000"}).status_code == 401
        assert c.get("/api/companies", headers={"X-PIN": "1234"}).status_code == 200
    finally:
        settings.WEB_PIN = ""
    assert c.get("/api/companies").status_code == 200


def test_demo_reset():
    c = fresh_client()
    # off by default: the route does not exist
    assert c.post("/api/demo/reset").status_code == 404
    # a demo run: live record takes gypsum below minimum -> purchase request; plus an order and a reading
    assert c.post(f"{API}/records", json=record("mill_2", "night", gypsum_t=20)).json()["purchase_requests"]
    c.post(f"{API}/orders", json={"customer": "ტესტი", "product": "m500", "qty": 100, "due_date": TODAY})
    c.post(f"{API}/readings", json={"shift_date": TODAY, "line": "mill_1", "shift": "day", "value": 12000})
    settings.DEMO_RESET = True
    try:
        r = c.post("/api/demo/reset")
        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True, "companies": ["cement-demo", "cable-demo"], "records": 84, "orders": 5}
        # back to the seeded state, so the same live record creates the purchase request again
        assert c.get(f"{API}/purchase-requests").json() == []
        assert c.get(f"{API}/readings").json() == []
        assert len(c.get(f"{API}/orders").json()) == 5
        gypsum = next(s for s in c.get(f"{API}/stock").json() if s["material_id"] == "gypsum")
        assert gypsum["qty"] == 315
        assert c.post(f"{API}/records", json=record("mill_2", "night", gypsum_t=20)).json()["purchase_requests"]
        # PIN applies like on every other route
        settings.WEB_PIN = "1234"
        assert c.post("/api/demo/reset").status_code == 401
        assert c.post("/api/demo/reset", headers={"X-PIN": "1234"}).status_code == 200
    finally:
        settings.DEMO_RESET = False
        settings.WEB_PIN = ""


if __name__ == "__main__":
    tests =[(n, f) for n, f in list(globals().items()) if n.startswith("test_")]
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print(f"ok    {name}")
        except Exception as e:  # noqa: BLE001
            failed += 1
            print(f"FAIL  {name}: {type(e).__name__}: {e}")
    print(f"{len(tests) - failed}/{len(tests)} passed")
    sys.exit(1 if failed else 0)
