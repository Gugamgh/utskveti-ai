"""WhatsApp Cloud API client: send text / reply buttons, download voice notes, verify webhooks.

Without WHATSAPP_TOKEN the client runs in dry-run mode: outgoing messages are logged and kept
in OUTBOX (served at GET /outbox) instead of being sent. Useful for local tests.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import os
from collections import deque
from pathlib import Path

import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

TOKEN = os.getenv("WHATSAPP_TOKEN", "")
PHONE_NUMBER_ID = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
VERIFY_TOKEN = os.getenv("WHATSAPP_VERIFY_TOKEN", "")
APP_SECRET = os.getenv("WHATSAPP_APP_SECRET", "")
GRAPH = f"https://graph.facebook.com/{os.getenv('WHATSAPP_API_VERSION', 'v23.0')}"

DRY_RUN = not (TOKEN and PHONE_NUMBER_ID)
OUTBOX: deque[dict] = deque(maxlen=50)

BUTTON_TITLE_MAX = 20  # WhatsApp limit for reply button titles
BODY_MAX = 1024  # limit for interactive message bodies

log = logging.getLogger("whatsapp")
_client = httpx.AsyncClient(timeout=30)


def _headers() -> dict:
    return {"Authorization": f"Bearer {TOKEN}"}


async def _send(payload: dict) -> None:
    payload = {"messaging_product": "whatsapp", **payload}
    if DRY_RUN:
        OUTBOX.append(payload)
        log.info("[dry-run] %s", payload)
        return
    r = await _client.post(f"{GRAPH}/{PHONE_NUMBER_ID}/messages", json=payload, headers=_headers())
    if r.status_code >= 400:
        # most common cause: the recipient has not messaged us in the last 24 h, or is not a test recipient
        log.error("send failed %s: %s", r.status_code, r.text)


async def send_text(to: str, text: str) -> None:
    await _send({"to": to, "type": "text", "text": {"body": text}})


async def send_buttons(to: str, text: str, buttons: list[tuple[str, str]]) -> None:
    """buttons = [(id, title)], at most 3; titles are cut to 20 characters."""
    if len(text) > BODY_MAX:  # interactive bodies are shorter than text messages
        await send_text(to, text)
        text = "აირჩიეთ:"
    await _send({
        "to": to,
        "type": "interactive",
        "interactive": {
            "type": "button",
            "body": {"text": text},
            "action": {"buttons": [{"type": "reply", "reply": {"id": bid, "title": title[:BUTTON_TITLE_MAX]}}
                                   for bid, title in buttons[:3]]},
        },
    })


async def download_media(media_id: str) -> bytes:
    """Voice notes arrive as a media id: first ask for the URL, then download it with the same token."""
    meta = await _client.get(f"{GRAPH}/{media_id}", headers=_headers())
    meta.raise_for_status()
    file = await _client.get(meta.json()["url"], headers=_headers())
    file.raise_for_status()
    return file.content


def signature_ok(raw_body: bytes, header: str | None) -> bool:
    """Checks X-Hub-Signature-256. Skipped when WHATSAPP_APP_SECRET is not set."""
    if not APP_SECRET:
        return True
    if not header or not header.startswith("sha256="):
        return False
    expected = hmac.new(APP_SECRET.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header.removeprefix("sha256="))
