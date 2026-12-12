# ai/ + bot/ — Guga Claude

- `ai/` — pure Gemini functions (no DB, no HTTP). Everything goes through `ai/gemini.py`.
- `bot/` — WhatsApp bot on the Meta Cloud API: a FastAPI webhook (`bot/main.py`) + API client (`bot/whatsapp.py`).
  Talks to the backend only over HTTP (`bot/api_client.py`). All Georgian strings live in `bot/texts.py`.

Run (repo root, backend running):
```bash
.venv/Scripts/python -m uvicorn bot.main:app --port 8001
cloudflared tunnel --url http://localhost:8001     # public URL for Meta's webhook: https://…/webhook
```
Without `WHATSAPP_TOKEN` the bot runs in **dry-run**: nothing is sent, outgoing messages show at `GET /outbox`.
You can test locally by POSTing a Meta-shaped payload to `/webhook` (see the WhatsApp webhook docs).

## Flow

Operator text/voice → `GET /record-schema` → `ai.parser.parse_message` → ask first missing field →
summary with reply buttons ✅/✏️/✖ → `POST /records` → alerts + purchase requests go to `DIRECTOR_PHONE`
(purchase requests with approve/reject buttons). Director: plain text = question, „ანგარიში“ = daily report.
Daily report at `DAILY_REPORT_TIME`. Webhook answers 200 at once and works in a background task (Meta retries slow webhooks).

## WhatsApp limits to respect

- Free-form messages only within **24 h** of the user's last message → director must message the bot before the demo.
- Max **3 reply buttons**, titles max **20 characters**, interactive body max 1024 characters.
- Test number: up to 5 verified recipient phones. Temporary token expires — use a System user token.
- State (drafts) is in memory: restarting the bot drops unfinished drafts.

## Open tasks (in order)

1. Hour 1 with a real token: run the full flow from a phone; tune `parser.SYSTEM` on real operator wording.
2. Edit flow: after ✏️ the next message is parsed with `existing=` values — verify it overrides correctly.
3. Photo of a paper shift log: `type == "image"` → `wa.download_media` → `ai.gemini.image_part`.
4. `ai/importer.py`: map Excel column headers → report field keys (for Gio Claude's import endpoint).
5. Onboarding: if drafts fail validation, pass `CompanyConfig.model_json_schema()` as the response schema.
6. Q&A: test the 3 demo questions; keep answers short and number-backed.
