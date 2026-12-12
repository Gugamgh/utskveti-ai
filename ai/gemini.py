"""Thin Gemini wrapper. All AI calls go through here, so the model and key live in one place."""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Callable

from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash")


class AIUnavailable(RuntimeError):
    pass


def client() -> genai.Client:
    """New client per call: a cached one gets closed by the SDK between server requests."""
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise AIUnavailable("GEMINI_API_KEY is not set (.env)")
    return genai.Client(api_key=key)


def generate_json(prompt: str | list, *, system: str, schema: dict | None = None,
                  temperature: float = 0.1) -> Any:
    """Ask for JSON. `schema` is a JSON Schema dict; `prompt` may include parts (e.g. audio/image bytes)."""
    config = types.GenerateContentConfig(
        system_instruction=system,
        temperature=temperature,
        response_mime_type="application/json",
        response_json_schema=schema,
    )
    c = client()
    resp = c.models.generate_content(model=MODEL, contents=prompt, config=config)
    return json.loads(resp.text)


def generate_with_tools(prompt: str, *, system: str, tools: list[Callable], temperature: float = 0.2):
    """Automatic function calling: Gemini picks tools, the SDK runs them, Gemini writes the answer.
    Returns (answer_text, tool_calls) where tool_calls = [{"name", "args"}]."""
    config = types.GenerateContentConfig(system_instruction=system, temperature=temperature, tools=tools)
    c = client()
    resp = c.models.generate_content(model=MODEL, contents=prompt, config=config)
    calls = []
    for content in getattr(resp, "automatic_function_calling_history", None) or []:
        for part in content.parts or []:
            if part.function_call:
                calls.append({"name": part.function_call.name, "args": dict(part.function_call.args or {})})
    return resp.text or "", calls


def audio_part(data: bytes, mime_type: str = "audio/ogg") -> types.Part:
    """WhatsApp voice notes are OGG/Opus."""
    return types.Part.from_bytes(data=data, mime_type=mime_type)


def image_part(data: bytes, mime_type: str = "image/jpeg") -> types.Part:
    return types.Part.from_bytes(data=data, mime_type=mime_type)
