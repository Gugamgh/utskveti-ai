"""WhatsApp bot (Meta Cloud API webhook).

    .venv/Scripts/python -m uvicorn bot.main:app --port 8001     (repo root; backend must be running)
    cloudflared tunnel --url http://localhost:8001                (public HTTPS URL for Meta's webhook)

Operators: free text / voice -> AI parser -> missing fields asked -> ✅ confirm -> backend.
Director (DIRECTOR_PHONE): gets alerts + purchase approvals; "ანგარიში" = daily report; any other text = question.
WhatsApp only delivers free-form messages within 24 h of the user's last message, so the director must
write to the bot once before the demo.
"""
from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timedelta

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request
from fastapi.responses import PlainTextResponse

from ai import parser
from ai.gemini import AIUnavailable, audio_part

from . import api_client as api
from . import texts
from . import whatsapp as wa

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("bot")

def _phone(s: str) -> str:
    return s.strip().lstrip("+").replace(" ", "")


DIRECTOR = _phone(os.getenv("DIRECTOR_PHONE", ""))
# who may send shift reports; empty = anyone (fine for the Meta test number, which allows 5 phones anyway)
OPERATORS = {_phone(p) for p in os.getenv("OPERATOR_PHONES", "").split(",") if p.strip()}


def allowed(phone: str) -> bool:
    return not OPERATORS or phone in OPERATORS or phone == DIRECTOR


def is_question(text: str) -> bool:
    """Director-only phone: everything is a question. If the director is also an operator
    (one phone for the demo), only "…?" or „კითხვა …“ is a question; the rest is a shift report."""
    if DIRECTOR not in OPERATORS:
        return True
    return text.rstrip().endswith("?") or text.lower().startswith(("კითხვა", "kitxva"))

RECORD_BUTTONS = [("rec:ok", "✅ დადასტურება"), ("rec:edit", "✏️ შესწორება"), ("rec:cancel", "✖ გაუქმება")]

# in-memory state is enough for the demo: phone -> {"values": {...}, "raw": [...]}
drafts: dict[str, dict] = {}
_seen: set[str] = set()  # Meta may deliver the same message twice


# ---------------------------------------------------------------- operator flow

async def parse_into_draft(phone: str, text: str | None, media: list | None) -> None:
    draft = drafts.setdefault(phone, {"values": {}, "raw": []})
    schema = await api.record_schema()
    try:
        result = await asyncio.to_thread(parser.parse_message, text, schema, existing=draft["values"], media=media)
    except AIUnavailable as e:
        await wa.send_text(phone, f"AI ჯერ არ არის ჩართული: {e}")
        return
    except Exception as e:
        log.exception("parse failed")
        await wa.send_text(phone, texts.AI_LIMIT if "RESOURCE_EXHAUSTED" in str(e) else texts.AI_ERROR)
        return
    draft["values"] = result["values"]
    draft["raw"].append(text or "[ხმოვანი]")
    if result["missing"]:
        await wa.send_text(phone, parser.question_for(result["missing"][0], schema))
        return
    config = await api.config()
    # plausibility check against this line's history ("410 or 4100?"): the human factor of challenge #1
    warnings = await api.check_record(draft["values"])
    await wa.send_buttons(phone, texts.record_summary(draft["values"], config, warnings), RECORD_BUTTONS)


async def confirm(phone: str, author: str) -> None:
    draft = drafts.get(phone)
    if not draft:
        await wa.send_text(phone, texts.NO_DRAFT)
        return
    try:
        result = await api.create_record(draft["values"], raw_text="\n".join(draft["raw"]), author=author)
    except api.ApiError as e:
        await wa.send_text(phone, f"ვერ შევინახე: {e.detail}")
        return
    drafts.pop(phone, None)
    await wa.send_text(phone, texts.SAVED)
    await notify_director(result)


async def notify_director(result: dict) -> None:
    if not DIRECTOR:
        log.warning("DIRECTOR_PHONE not set; %d alerts not sent", len(result["alerts"]))
        return
    for a in result["alerts"]:
        if a["kind"] != "stock":  # norm + meter mismatch; stock alerts go with their purchase request
            await wa.send_text(DIRECTOR, texts.alert(a))
    stock_alerts = [a["message"] for a in result["alerts"] if a["kind"] == "stock"]
    for pr in result["purchase_requests"]:
        msg = "\n".join([*stock_alerts, texts.purchase_request(pr)])
        await wa.send_buttons(DIRECTOR, msg, [(f"pr:approve:{pr['id']}", "დამტკიცება"),
                                              (f"pr:reject:{pr['id']}", "უარყოფა")])


# ---------------------------------------------------------------- director

async def decide_purchase(phone: str, decision: str, pid: str) -> None:
    try:
        pr = await api.decide_purchase(int(pid), decision)
    except api.ApiError as e:
        await wa.send_text(phone, f"ვერ მოხერხდა: {e.detail}")
        return
    label = "✅ დამტკიცებულია" if pr["status"] == "approved" else "✖ უარყოფილია"
    await wa.send_text(phone, f"{texts.purchase_request(pr)}\n{label}")


async def send_report(phone: str) -> None:
    await wa.send_text(phone, texts.daily_report(await api.daily_report()))


async def answer_question(phone: str, question: str) -> None:
    await wa.send_text(phone, (await api.ask(question))["answer"])


# ---------------------------------------------------------------- routing

async def handle_message(msg: dict, name: str) -> None:
    phone, kind = msg["from"], msg.get("type")
    if not allowed(phone):
        log.warning("message from unknown number %s ignored", phone)
        await wa.send_text(phone, texts.NOT_ALLOWED)
        return
    try:
        if kind == "text":
            await handle_text(phone, msg["text"]["body"].strip(), name)
        elif kind == "interactive" and msg["interactive"].get("type") == "button_reply":
            await handle_button(phone, msg["interactive"]["button_reply"]["id"], name)
        elif kind == "audio":
            audio = msg["audio"]
            data = await wa.download_media(audio["id"])
            mime = audio.get("mime_type", "audio/ogg").split(";")[0]
            await parse_into_draft(phone, None, [audio_part(data, mime)])
        else:
            await wa.send_text(phone, texts.UNSUPPORTED)
    except Exception:
        log.exception("handler error for %s", phone)
        await wa.send_text(phone, texts.ERROR)


async def handle_text(phone: str, text: str, name: str) -> None:
    word = text.lower()
    if word in texts.HELP_WORDS:
        await wa.send_text(phone, texts.HELP)
    elif word in texts.REPORT_WORDS:
        await send_report(phone)
    elif word in texts.CANCEL_WORDS:
        drafts.pop(phone, None)
        await wa.send_text(phone, texts.CANCELLED)
    elif phone == DIRECTOR and phone not in drafts and is_question(text):
        await answer_question(phone, text)
    else:
        await parse_into_draft(phone, text, None)


async def handle_button(phone: str, button_id: str, name: str) -> None:
    parts = button_id.split(":")
    if parts[0] == "rec":
        if parts[1] == "ok":
            await confirm(phone, name)
        elif parts[1] == "edit":
            await wa.send_text(phone, texts.EDIT_PROMPT)
        else:
            drafts.pop(phone, None)
            await wa.send_text(phone, texts.CANCELLED)
    elif parts[0] == "pr" and phone == DIRECTOR:
        await decide_purchase(phone, parts[1], parts[2])


# ---------------------------------------------------------------- daily report

async def daily_report_loop() -> None:
    hh, mm = map(int, os.getenv("DAILY_REPORT_TIME", "18:00").split(":"))
    while True:
        now = datetime.now()
        nxt = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
        if nxt <= now:
            nxt += timedelta(days=1)
        await asyncio.sleep((nxt - now).total_seconds())
        if DIRECTOR:
            try:
                await send_report(DIRECTOR)
            except Exception:
                log.exception("daily report failed")


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(daily_report_loop())
    log.info("WhatsApp bot ready (company=%s, director=%s, dry_run=%s)", api.COMPANY, DIRECTOR or "-", wa.DRY_RUN)
    yield
    task.cancel()


app = FastAPI(title="Uwyveti AI WhatsApp bot", lifespan=lifespan)


@app.get("/webhook")
def verify(request: Request) -> PlainTextResponse:
    """Meta calls this once when you save the webhook URL in the app dashboard."""
    q = request.query_params
    if q.get("hub.mode") == "subscribe" and wa.VERIFY_TOKEN and q.get("hub.verify_token") == wa.VERIFY_TOKEN:
        return PlainTextResponse(q.get("hub.challenge", ""))
    raise HTTPException(403, "verify token mismatch")


@app.post("/webhook")
async def receive(request: Request, background: BackgroundTasks) -> dict:
    raw = await request.body()
    if not wa.signature_ok(raw, request.headers.get("X-Hub-Signature-256")):
        raise HTTPException(401, "bad signature")
    body = await request.json()
    for entry in body.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            log.info("webhook event: field=%s messages=%s statuses=%s errors=%s", change.get("field"),
                     [(m.get("from"), m.get("type")) for m in value.get("messages", [])],
                     [(s.get("recipient_id"), s.get("status")) for s in value.get("statuses", [])],
                     [s.get("errors") for s in value.get("statuses", []) if s.get("errors")])
            names ={c["wa_id"]: c.get("profile", {}).get("name", c["wa_id"]) for c in value.get("contacts", [])}
            for msg in value.get("messages", []):  # status updates (sent/read) have no "messages"
                if msg["id"] in _seen:
                    continue
                _seen.add(msg["id"])
                # answer Meta immediately; Gemini takes a few seconds and slow webhooks get retried
                background.add_task(handle_message, msg, names.get(msg["from"], msg["from"]))
    return {"ok": True}


@app.get("/outbox")
def outbox() -> list[dict]:
    """Dry-run only: the last outgoing messages."""
    return list(wa.OUTBOX)
