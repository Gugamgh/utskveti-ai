# backend/ — CC1

FastAPI + SQLite (stdlib `sqlite3`, JSON columns). Run from the repo root:
`.venv/Scripts/python -m uvicorn backend.app.main:app --reload`

| File | What |
|---|---|
| `app/schemas.py` | Pydantic models = the contract. Change together with `CONTRACT.md`. |
| `app/engine.py` | validation, metrics, norm → GEL alerts, stock, purchase requests |
| `app/formula.py` | safe arithmetic for metric formulas (no `eval`) |
| `app/analytics.py` | fixed analytics functions + `ANALYTICS` registry (Q&A tools use it) |
| `app/api.py` | all routes |
| `app/seed.py` | `python -m backend.app.seed [--all]` — resets DB, 14 days of cement history |
| `app/seed_configs/*.json` | example configs; the onboarding prompt uses `cement-demo.json` as its example |

Seed data has planted patterns for the demo: mill 2 night shift wastes energy, mill 2 stops more,
gypsum stock sits just above its minimum so one live record creates a purchase request.

## Open tasks

1. `POST /companies/{cid}/import` — xlsx/csv via openpyxl; column mapping comes from CC2 (`ai.importer`, to be written).
   Store with `source='import'`, `process_record(..., apply_stock=False)`.
2. Approved purchase request → optional "received" step that adds a stock movement.
3. Replace seed history with the realistic dataset from the data person (keep the planted patterns).
4. Quick smoke test script (FastAPI `TestClient`) covering record → alert → purchase request.
