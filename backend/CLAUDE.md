# backend/ — Gio Claude (was CC1)

FastAPI + SQLite (stdlib `sqlite3`, JSON columns). Run from the repo root:
`.venv/Scripts/python -m uvicorn backend.app.main:app --reload`

| File | What |
|---|---|
| `app/schemas.py` | Pydantic models = the contract. Change together with `CONTRACT.md`. |
| `app/engine.py` | validation, metrics, norm → GEL alerts, stock, purchase requests, sanity check, meter mismatch |
| `app/formula.py` | safe arithmetic for metric formulas (no `eval`) |
| `app/analytics.py` | fixed analytics functions + `ANALYTICS` registry (Q&A tools use it), incl. `orders_status` |
| `app/api.py` | all routes |
| `app/export.py` | CSV export for accounting (UTF-8 BOM, `;`, decimal comma) |
| `app/importing.py` | xlsx/csv import; column mapping from `ai.importer`, exact-match fallback |
| `sim/meter.py` | `python -m backend.sim.meter --line mill_2 --shift night --kwh 14650` posts a meter reading |
| `tests/test_smoke.py` | `python -m backend.tests.test_smoke` (or pytest), temp DB |
| `app/seed.py` | `python -m backend.app.seed [--all]` — resets DB, 14 days of cement history |
| `app/seed_configs/*.json` | example configs; the onboarding prompt uses `cement-demo.json` as its example |

Seed data has planted patterns for the demo: mill 2 night shift wastes energy (and over-grinds: higher Blaine),
mill 2 stops more (mostly the belt conveyor), gypsum stock sits just above its minimum so one live record creates
a purchase request. Five demo orders are sized from the seeded output: one done, one ~92 %, one late, two open.

## Open tasks

1. Replace seed history with the realistic dataset from the data person (keep the planted patterns).
