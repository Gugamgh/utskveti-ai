# U-TSKVETA AI — instructions for Claude Code

Hackathon project (HACKTORY, 24 hours). Georgian AI tool for factories: operators report shifts in WhatsApp,
a rules engine turns them into GEL losses, stock and purchase requests, the director sees it in WhatsApp + web.

**Read `CONTRACT.md` before changing anything.** It defines the config meta-schema, every API shape and endpoint.

## Three parallel Claude Code sessions — stay in your folder

| Session | Owns | Must not edit |
|---|---|---|
| CC1 — backend | `backend/` | `ai/`, `bot/`, `web/` |
| CC2 — AI + bot | `ai/`, `bot/` | `backend/`, `web/` |
| CC3 — web | `web/` | `backend/`, `ai/`, `bot/` |

- Shared files (`CONTRACT.md`, `backend/app/schemas.py`, `requirements.txt`, `.env.example`, this file):
  change only when your human asks, and say so in the commit message so the others pull.
- Need something from another part? Write it down for your human (e.g. "CC1: add `losses_by(group_by='product')`")
  instead of editing their folder.
- Do not commit or push unless your human asks. Never commit `.env` or `data/*.db`.

## Run (from the repo root)

```bash
.venv/Scripts/python -m backend.app.seed           # reset DB with demo data
.venv/Scripts/python -m uvicorn backend.app.main:app --reload
.venv/Scripts/python -m uvicorn bot.main:app --port 8001   # + cloudflared tunnel --url http://localhost:8001
cd web && npm run dev                               # http://localhost:5173
```

API docs while the backend runs: http://127.0.0.1:8000/docs

## Rules

- User-facing text: Georgian. Code, ids, logs: English.
- The LLM never computes numbers. Numbers come from `backend/app/engine.py` / `analytics.py`.
- Keep it demo-first: a working end-to-end slice beats a half-finished feature. Freeze features at hour 20.
- Demo numbers are illustrative; do not present them as a real company's data.
