"""Excel / 1C / FINA / ORIS export -> report fields: which spreadsheet column is which field.

Gio Claude's POST /companies/{cid}/import calls map_columns(). Exact matches are decided in code;
Gemini only maps the leftover headers, and every answer is checked against the record schema.
"""
from __future__ import annotations

import json
from typing import Any

from .gemini import generate_json

SYSTEM = """შენ ეხმარები ქარხნის Excel ფაილის (ან 1C / FINA / ORIS ექსპორტის) სისტემაში შეტანას.
მოგეცემა ცხრილის სვეტების სათაურები, რამდენიმე მაგალითი სტრიქონი და სისტემის ველების სია.
თითო სათაურს მიუსადაგე ერთი ველის key, ან null, თუ არცერთს არ შეესაბამება.

წესები:
- სათაური შეიძლება იყოს ქართულად, ინგლისურად, რუსულად ან ლათინური ასოებით ("gamoshveba", "Выпуск, т").
- ერთეულები სათაურში (ტ, т, kWh, кВт·ч, სთ) დაგეხმარება სწორი ველის არჩევაში.
- თარიღის სვეტი (თარიღი, date, дата) → "shift_date".
- ერთი key მხოლოდ ერთ სათაურს მიეკუთვნება. თუ ეჭვი გაქვს, ჩასვი null — ადამიანი შეამოწმებს.
- დააბრუნე JSON: {"mapping": {"<სათაური>": "<key ან null>"}}.
"""


def _norm(s: str) -> str:
    return " ".join(str(s).lower().replace("_", " ").split())


def map_columns(headers: list[str], sample_rows: list[list[Any]], record_schema: dict) -> dict[str, str | None]:
    """Returns {header: field_key or None}. Raises ai.gemini.AIUnavailable when there is no key;
    the caller then keeps only the exact matches."""
    # the shift date is not a report field, but import rows usually carry one
    props: dict[str, dict] = {**record_schema.get("properties", {}),
                              "shift_date": {"description": "თარიღი · ცვლის თარიღი (date, дата)"}}
    labels = {key: p.get("description", "").split(" · ")[0] for key, p in props.items()}

    # 1. exact matches on key or label need no AI
    mapping: dict[str, str | None] = {}
    by_name = ({_norm(k): k for k in props} | {_norm(lbl): k for k, lbl in labels.items() if lbl}
               | {_norm(h): "shift_date" for h in ("date", "დღე", "дата", "ცვლის თარიღი")})
    for h in headers:
        mapping[h] = by_name.get(_norm(h))

    leftover = [h for h in headers if mapping[h] is None]
    taken = {v for v in mapping.values() if v}
    if not leftover:
        return mapping

    # 2. Gemini maps the rest
    fields = {k: p.get("description", "") for k, p in props.items() if k not in taken}
    prompt = (
        f"სათაურები: {json.dumps(leftover, ensure_ascii=False)}\n"
        f"მაგალითი სტრიქონები (ყველა სვეტი, თავდაპირველი რიგით): "
        f"{json.dumps([list(map(str, r)) for r in sample_rows[:5]], ensure_ascii=False)}\n"
        f"ყველა სათაური რიგით: {json.dumps(headers, ensure_ascii=False)}\n"
        f"სისტემის ველები: {json.dumps(fields, ensure_ascii=False)}"
    )
    answer = generate_json(prompt, system=SYSTEM) or {}
    for h, key in (answer.get("mapping") or {}).items():
        if h in mapping and mapping[h] is None and key in fields and key not in taken:
            mapping[h] = key
            taken.add(key)
    return mapping
