"""Telegram bot.  python -m bot.main   (run from the repo root, backend must be running)

Operators: free text / voice -> AI parser -> missing fields asked -> ✅ confirm -> backend.
Director (DIRECTOR_CHAT_ID): gets alerts + purchase approvals, /report, /ask, plain text = question.
Uses long polling, so no public URL is needed.
"""
from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, time

from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import (Application, CallbackQueryHandler, CommandHandler, ContextTypes, MessageHandler,
                          filters)

from ai import parser
from ai.gemini import AIUnavailable, audio_part

from . import api_client as api
from . import texts

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("bot")

DIRECTOR = int(os.getenv("DIRECTOR_CHAT_ID") or 0)

CONFIRM_KB = InlineKeyboardMarkup([[
    InlineKeyboardButton("✅ დადასტურება", callback_data="rec:ok"),
    InlineKeyboardButton("✏️ შესწორება", callback_data="rec:edit"),
    InlineKeyboardButton("✖", callback_data="rec:cancel"),
]])


def _pr_kb(pid: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([[
        InlineKeyboardButton("დამტკიცება", callback_data=f"pr:approve:{pid}"),
        InlineKeyboardButton("უარყოფა", callback_data=f"pr:reject:{pid}"),
    ]])


def _is_director(update: Update) -> bool:
    return bool(DIRECTOR) and update.effective_chat.id == DIRECTOR


# ---------------------------------------------------------------- commands

async def start(update: Update, _: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(texts.START)


async def myid(update: Update, _: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(f"chat id: {update.effective_chat.id}")


async def report(update: Update, _: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(texts.daily_report(await api.daily_report()))


async def ask(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    question = " ".join(context.args) if context.args is not None else update.message.text
    if not question:
        await update.message.reply_text("დაწერეთ კითხვა: /ask რატომ გაიზარდა ხარჯი ამ კვირაში?")
        return
    await update.message.chat.send_action("typing")
    await update.message.reply_text((await api.ask(question))["answer"])


# ---------------------------------------------------------------- operator flow

async def _parse(update: Update, context: ContextTypes.DEFAULT_TYPE, text: str | None, media: list | None) -> None:
    draft = context.user_data.setdefault("draft", {"values": {}, "raw": []})
    schema = await api.record_schema()
    await update.message.chat.send_action("typing")
    try:
        result = await asyncio.to_thread(parser.parse_message, text, schema, existing=draft["values"], media=media)
    except AIUnavailable as e:
        await update.message.reply_text(f"AI ჯერ არ არის ჩართული: {e}")
        return
    except Exception:
        log.exception("parse failed")
        await update.message.reply_text(texts.AI_ERROR)
        return
    draft["values"] = result["values"]
    draft["raw"].append(text or "[voice]")
    if result["missing"]:
        await update.message.reply_text(parser.question_for(result["missing"][0], schema))
        return
    config = await api.config()
    await update.message.reply_text(texts.record_summary(draft["values"], config), reply_markup=CONFIRM_KB)


async def on_text(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if _is_director(update) and "draft" not in context.user_data:
        await ask(update, context)
        return
    await _parse(update, context, update.message.text, None)


async def on_voice(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    f = await update.message.voice.get_file()
    data = bytes(await f.download_as_bytearray())
    await _parse(update, context, None, [audio_part(data, update.message.voice.mime_type or "audio/ogg")])


async def on_record_button(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    q = update.callback_query
    await q.answer()
    action = q.data.split(":")[1]
    draft = context.user_data.get("draft")
    if not draft:
        await q.edit_message_reply_markup(None)
        return
    if action == "edit":
        await q.message.reply_text(texts.EDIT_PROMPT)
        return
    if action == "cancel":
        context.user_data.pop("draft", None)
        await q.edit_message_text(texts.CANCELLED)
        return
    author = q.from_user.full_name
    try:
        result = await api.create_record(draft["values"], raw_text="\n".join(draft["raw"]), author=author)
    except api.ApiError as e:
        await q.message.reply_text(f"ვერ შევინახე: {e.detail}")
        return
    context.user_data.pop("draft", None)
    await q.edit_message_text(q.message.text + "\n\n" + texts.SAVED)
    await _notify_director(context, result)


async def _notify_director(context: ContextTypes.DEFAULT_TYPE, result: dict) -> None:
    if not DIRECTOR:
        log.warning("DIRECTOR_CHAT_ID not set; %d alerts not sent", len(result["alerts"]))
        return
    for a in result["alerts"]:
        if a["kind"] == "norm":
            await context.bot.send_message(DIRECTOR, texts.alert(a))
    stock_alerts = {a["message"] for a in result["alerts"] if a["kind"] == "stock"}
    for pr in result["purchase_requests"]:
        msg = "\n".join([*stock_alerts, texts.purchase_request(pr)])
        await context.bot.send_message(DIRECTOR, msg, reply_markup=_pr_kb(pr["id"]))


# ---------------------------------------------------------------- director

async def on_purchase_button(update: Update, _: ContextTypes.DEFAULT_TYPE) -> None:
    q = update.callback_query
    await q.answer()
    _, decision, pid = q.data.split(":")
    try:
        pr = await api.decide_purchase(int(pid), decision)
    except api.ApiError as e:
        await q.message.reply_text(f"ვერ მოხერხდა: {e.detail}")
        return
    label = "✅ დამტკიცებულია" if pr["status"] == "approved" else "✖ უარყოფილია"
    await q.edit_message_text(q.message.text + f"\n\n{label}")


async def send_daily_report(context: ContextTypes.DEFAULT_TYPE) -> None:
    if DIRECTOR:
        await context.bot.send_message(DIRECTOR, texts.daily_report(await api.daily_report()))


async def on_error(update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    log.exception("handler error", exc_info=context.error)
    if isinstance(update, Update) and update.effective_message:
        await update.effective_message.reply_text("შეცდომა მოხდა, სცადეთ თავიდან.")


def main() -> None:
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        raise SystemExit("TELEGRAM_BOT_TOKEN is not set (.env)")
    app = Application.builder().token(token).build()
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("myid", myid))
    app.add_handler(CommandHandler("report", report))
    app.add_handler(CommandHandler("ask", ask))
    app.add_handler(CallbackQueryHandler(on_record_button, pattern=r"^rec:"))
    app.add_handler(CallbackQueryHandler(on_purchase_button, pattern=r"^pr:"))
    app.add_handler(MessageHandler(filters.VOICE, on_voice))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, on_text))
    app.add_error_handler(on_error)

    hh, mm = map(int, os.getenv("DAILY_REPORT_TIME", "18:00").split(":"))
    app.job_queue.run_daily(send_daily_report, time(hh, mm, tzinfo=datetime.now().astimezone().tzinfo))

    log.info("bot started (company=%s, director=%s)", api.COMPANY, DIRECTOR or "-")
    app.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
