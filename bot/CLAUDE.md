# ai/ + bot/ — CC2

- `ai/` — pure Gemini functions (no DB, no HTTP). Everything goes through `ai/gemini.py`.
- `bot/` — python-telegram-bot, long polling. Talks to the backend only over HTTP (`bot/api_client.py`).
  All Georgian strings live in `bot/texts.py`.

Run (repo root, backend running): `.venv/Scripts/python -m bot.main`

## Flow

Operator text/voice → `GET /record-schema` → `ai.parser.parse_message` → ask first missing field →
summary with ✅/✏️/✖ → `POST /records` → alerts + purchase requests go to `DIRECTOR_CHAT_ID`
(purchase requests with approve/reject buttons). Director: plain text = question (`/ask`), `/report`.
Daily report job at `DAILY_REPORT_TIME`.

## Open tasks (in order)

1. **Hour 1:** check Gemini quality on Georgian text and voice with 10 real-looking messages. Tune `parser.SYSTEM`.
2. Edit flow: after ✏️ the next message is parsed with `existing=` values — verify it overrides correctly.
3. Photo of a paper shift log → `ai.gemini.image_part` (handler not added yet).
4. `ai/importer.py`: map Excel column headers → report field keys (for CC1's import endpoint).
5. Onboarding: if drafts fail validation, pass `CompanyConfig.model_json_schema()` as the response schema
   and/or retry once with the validation errors in the prompt.
6. Q&A: test the 3 demo questions; make answers short and number-backed.
