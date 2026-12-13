# backend/ — Gio Claude (was CC1)

FastAPI + SQLite (stdlib `sqlite3`, JSON columns). Run from the repo root:
`.venv/Scripts/python -m uvicorn backend.app.main:app --reload`

| File | What |
|---|---|
| `app/schemas.py` | Pydantic models = the contract. Change together with `CONTRACT.md`. |
| `app/engine.py` | validation, metrics, norm → GEL alerts, stock, purchase requests, sanity check, meter mismatch, mass balance, incidents |
| `app/formula.py` | safe arithmetic for metric formulas (no `eval`) |
| `app/analytics.py` | fixed analytics functions + `ANALYTICS` registry (Q&A tools use it), incl. `orders_status` |
| `app/api.py` | all routes |
| `app/export.py` | CSV export for accounting (UTF-8 BOM, `;`, decimal comma) |
| `app/importing.py` | xlsx/csv import; column mapping from `ai.importer`, exact-match fallback |
| `sim/meter.py` | `python -m backend.sim.meter --line mill_2 --shift night --kwh 14650` posts a meter reading |
| `tests/test_smoke.py` | `python -m backend.tests.test_smoke` (or pytest), temp DB |
| `app/seed.py` | `python -m backend.app.seed [--all]` — resets DB, 14 days of food (opens first) and cement history |
| `app/seed_configs/*.json` | example configs; the onboarding prompt uses `cement-demo.json` as its example |

Seed data has planted patterns for the demo. Food: line 2 holds most of the losses (packaging unit stops), chocolate
sits just above its minimum, so one live report (chocolate is required) creates a purchase request. Cement: mill 2
night shift wastes energy, mill 2 stops more (mostly the belt conveyor), gypsum sits just above its minimum.
Five demo orders per factory are sized from the seeded output: one done, one ~92 %, one late, two open.

Analytics default to a 14-day window, like the dashboard. Daily downtime also counts breakdowns not yet in a report.

## Before the demo

1. `python -m backend.app.seed` so today starts empty.
2. Dry run: ავარია → ~40 s → ჩაირთო → shift report with chocolate → alerts, hero ₾, purchase request, approval.
