"""WhatsApp bot (Meta Cloud API webhook).

    .venv/Scripts/python -m uvicorn bot.main:app --port 8001     (repo root; backend must be running)
    cloudflared tunnel --url http://localhost:8001                (public HTTPS URL for Meta's webhook)

Operators: free text / voice -> AI parser -> missing fields asked -> ✅ confirm -> backend.
Mid-shift breakdown: „ავარია …“ / „… გაჩერდა“ opens an incident at once (no tonnes asked); „ჩაირთო“ closes it,
and its minutes go into the end-of-shift report by themselves.
Director (DIRECTOR_PHONE): gets alerts + purchase approvals; "ანგარიში" = daily report; any other text = question.
„ქარხანა“ lists the demo factories; „ქარხანა 2“ switches this phone to the second one.
WhatsApp only delivers free-form messages within 24 h of the user's last message, so the director must
write to the bot once before the demo.
"""
from __future__ import annotations

import asyncio
import logging
import os
import re
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta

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


# a quantity in the text means an end-of-shift report („… 45 წუთი გაჩერდა“), not a breakdown call
_QUANTITY = re.compile(r"\d[\d\s.,]*\s*(ცალ|ტ\b|ტონ|კგ|კვტ|კილოვატ|წთ|წუთ|სთ|საათ|მ\b|ton|kg|kwh)", re.IGNORECASE)


def is_incident(text: str) -> bool:
    low = text.lower().strip()
    if low.startswith(texts.INCIDENT_WORDS):
        return True
    return any(w in low for w in texts.STOPPED_WORDS) and not _QUANTITY.search(low)


def is_restart(text: str) -> bool:
    low = text.lower().strip()
    return low.startswith(texts.RESTART_WORDS)


RECORD_BUTTONS = [("rec:ok", "✅ დადასტურება"), ("rec:edit", "✏️ შესწორება"), ("rec:cancel", "✖ გაუქმება")]

# in-memory state is enough for the demo
drafts: dict[str, dict] = {}  # phone -> {"cid", "values", "raw"}
company_of: dict[str, str] = {}  # phone -> company id (default BOT_COMPANY_ID)
pending_incident: dict[str, str] = {}  # phone -> breakdown text waiting for „which line?“
_seen: set[str] = set()  # Meta may deliver the same message twice


def cid_of(phone: str) -> str:
    return company_of.get(phone, api.DEFAULT_COMPANY)


async def notify(phone: str, text: str) -> None:
    """Send to the director too, unless the director is the one who wrote (one-phone demo)."""
    if DIRECTOR and DIRECTOR != phone:
        await wa.send_text(DIRECTOR, text)


# ---------------------------------------------------------------- operator flow

async def parse_into_draft(phone: str, text: str | None, media: list | None) -> None:
    cid = cid_of(phone)
    draft = drafts.get(phone)
    if draft is None or draft["cid"] != cid:
        draft = drafts[phone] = {"cid": cid, "values": {}, "raw": []}
    schema = await api.record_schema(cid)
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
    config = await api.config(cid)
    from_incidents = await prefill_downtime(cid, config, draft["values"])
    # plausibility check against this line's history ("410 or 4100?"): the human factor of challenge #1
    warnings = await api.check_record(cid, draft["values"])
    summary = texts.record_summary(draft["values"], config, warnings)
    if from_incidents:
        summary += "\n" + texts.FROM_INCIDENTS
    await wa.send_buttons(phone, summary, RECORD_BUTTONS)


async def prefill_downtime(cid: str, config: dict, values: dict) -> bool:
    """Breakdowns reported today with „ავარია“ / „ჩაირთო“ fill the report's downtime, so it isn't typed twice."""
    hours_key = next((f["key"] for f in config["report_fields"] if f.get("role") == "downtime_hours"), None)
    reason_key = next((f["key"] for f in config["report_fields"] if f.get("role") == "downtime_reason"), None)
    line_key = next((f["key"] for f in config["report_fields"] if f.get("ref") == "lines"), None)
    if not hours_key or not line_key or values.get(hours_key) or not values.get(line_key):
        return False
    incidents = await api.unreported_incidents(cid, values[line_key], date.today().isoformat())
    if not incidents:
        return False
    values[hours_key] = round(sum(i["duration_min"] for i in incidents) / 60, 2)
    reason = next((i["reason_option"] for i in incidents if i["reason_option"]), None)
    if reason_key and reason and not values.get(reason_key):
        values[reason_key] = reason
    return True


async def confirm(phone: str, author: str) -> None:
    draft = drafts.get(phone)
    if not draft:
        await wa.send_text(phone, texts.NO_DRAFT)
        return
    try:
        result = await api.create_record(draft["cid"], draft["values"], raw_text="\n".join(draft["raw"]), author=author)
    except api.ApiError as e:
        await wa.send_text(phone, f"ვერ შევინახე: {e.detail}")
        return
    drafts.pop(phone, None)
    await wa.send_text(phone, texts.SAVED)
    await notify_director(draft["cid"], result)


async def notify_director(cid: str, result: dict) -> None:
    if not DIRECTOR:
        log.warning("DIRECTOR_PHONE not set; %d alerts not sent", len(result["alerts"]))
        return
    for a in result["alerts"]:
        if a["kind"] != "stock":  # norm + mismatch; stock alerts go with their purchase request
            await wa.send_text(DIRECTOR, texts.alert(a))
    stock_alerts = [a["message"] for a in result["alerts"] if a["kind"] == "stock"]
    for pr in result["purchase_requests"]:
        msg = "\n".join([*stock_alerts, texts.purchase_request(pr)])
        await wa.send_buttons(DIRECTOR, msg, [(f"pr:approve:{cid}:{pr['id']}", "დამტკიცება"),
                                              (f"pr:reject:{cid}:{pr['id']}", "უარყოფა")])


# ---------------------------------------------------------------- incidents („ავარია“ / „ჩაირთო“)

def find_line(config: dict, text: str) -> str | None:
    """Line id named in the text (by name or alias); the only line if the factory has one."""
    low = text.lower()
    for line in config["lines"]:
        names = [line["name"], line["id"], *line.get("aliases", [])]
        if any(n.lower() in low for n in names if n):
            return line["id"]
    return config["lines"][0]["id"] if len(config["lines"]) == 1 else None


def incident_reason(config: dict, text: str) -> str | None:
    """„ავარია: წისქვილი 2 გაჩერდა, ლენტა გაიჭედა“ -> „ლენტა გაიჭედა“; None when only the line is named."""
    names = {n.lower() for l in config["lines"] for n in (l["name"], l["id"], *l.get("aliases", [])) if n}

    def noise(part: str) -> bool:
        low = part.lower()
        for w in (*texts.INCIDENT_WORDS, *texts.LINE_STOPPED_WORDS, *names):
            low = low.replace(w, " ")
        return not low.strip(" .,:;!-—–")

    parts = [p.strip(" .:!-") for p in re.split(r"[,;:—–]", text)]
    keep = [p for p in parts if p and not noise(p)]
    return ", ".join(keep) or None


async def start_incident(phone: str, text: str, name: str) -> None:
    cid = cid_of(phone)
    config = await api.config(cid)
    line = find_line(config, text)
    if line is None:
        pending_incident[phone] = text
        await wa.send_text(phone, texts.ASK_LINE.format(lines=", ".join(l["name"] for l in config["lines"])))
        return
    pending_incident.pop(phone, None)
    inc = await api.open_incident(cid, line, reason=incident_reason(config, text), reported_by=name, raw_text=text)
    await wa.send_text(phone, texts.incident_opened(inc, director=phone == DIRECTOR))
    await notify(phone, texts.incident_alert(inc))


async def finish_incident(phone: str, text: str) -> None:
    cid = cid_of(phone)
    active = await api.active_incidents(cid)
    if not active:
        await wa.send_text(phone, texts.NO_INCIDENT)
        return
    config = await api.config(cid)
    line = find_line(config, text) if len(active) > 1 else None
    chosen = [i for i in active if i["line"] == line] or active[-1:]
    for inc in chosen:
        done = await api.resolve_incident(cid, inc["id"])
        await wa.send_text(phone, texts.incident_closed(done))
        await notify(phone, texts.incident_closed(done, for_director=True))


# ---------------------------------------------------------------- director

async def decide_purchase(phone: str, decision: str, cid: str, pid: str) -> None:
    try:
        pr = await api.decide_purchase(cid, int(pid), decision)
    except api.ApiError as e:
        await wa.send_text(phone, f"ვერ მოხერხდა: {e.detail}")
        return
    label = "✅ დამტკიცებულია" if pr["status"] == "approved" else "✖ უარყოფილია"
    await wa.send_text(phone, f"{texts.purchase_request(pr)}\n{label}")


async def send_report(phone: str, cid: str | None = None) -> None:
    await wa.send_text(phone, texts.daily_report(await api.daily_report(cid or cid_of(phone))))


async def answer_question(phone: str, question: str) -> None:
    await wa.send_text(phone, (await api.ask(cid_of(phone), question))["answer"])


async def choose_factory(phone: str, text: str) -> None:
    """„ქარხანა“ lists factories; „ქარხანა 2“ or „ქარხანა ცემენტი“ switches this phone."""
    companies = await api.companies()
    arg = text.split(maxsplit=1)[1].strip().lower() if len(text.split()) > 1 else ""
    chosen = None
    if arg.isdigit() and 1 <= int(arg) <= len(companies):
        chosen = companies[int(arg) - 1]
    elif arg:
        chosen = next((c for c in companies if arg in c["name"].lower() or arg in c["industry"].lower()
                       or arg == c["id"]), None)
    if chosen:
        company_of[phone] = chosen["id"]
        drafts.pop(phone, None)
        await wa.send_text(phone, texts.FACTORY_SET.format(name=chosen["name"]))
    else:
        await wa.send_text(phone, texts.factory_list(companies, cid_of(phone)))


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
        pending_incident.pop(phone, None)
        await wa.send_text(phone, texts.CANCELLED)
    elif word.startswith(texts.FACTORY_WORDS):
        await choose_factory(phone, text)
    elif phone in pending_incident:  # answer to „which line stopped?“
        await start_incident(phone, f"{pending_incident[phone]}, {text}", name)
    elif is_restart(text):
        await finish_incident(phone, text)
    elif is_incident(text):
        await start_incident(phone, text, name)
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
        # pr:<decision>:<company>:<id>; older buttons without the company use this phone's factory
        decision, cid, pid = (parts[1], parts[2], parts[3]) if len(parts) == 4 else (parts[1], cid_of(phone), parts[2])
        await decide_purchase(phone, decision, cid, pid)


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
    log.info("WhatsApp bot ready (company=%s, director=%s, dry_run=%s)",
             api.DEFAULT_COMPANY, DIRECTOR or "-", wa.DRY_RUN)
    yield
    task.cancel()


app = FastAPI(title="Uwyveta AI WhatsApp bot", lifespan=lifespan)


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
            names = {c["wa_id"]: c.get("profile", {}).get("name", c["wa_id"]) for c in value.get("contacts", [])}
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
