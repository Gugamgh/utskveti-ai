"""Operator message (Georgian text / voice / photo) -> values for one shift record.

The record JSON Schema comes from GET /api/companies/{cid}/record-schema, so this module
knows nothing about any specific factory.
"""
from __future__ import annotations

import json
from datetime import date
from typing import Any

from .gemini import generate_json

SYSTEM = """შენ ხარ ქარხნის ცვლის ჟურნალის ჩამწერი. ოპერატორი ქართულად (ხშირად შეცდომებით, სლენგით,
რიცხვებში ჰარებით, მაგ. "14 200") გწერს ცვლის შედეგს. შენი ამოცანაა მხოლოდ ამოიღო მნიშვნელობები.

ქართველი მუშები ხშირად წერენ:
- ქართულს ლათინური ასოებით (translit): "wisqvili 2, game, 410t M500, 1 saati gachereba lentis gamo,
  denis mricxveli 14200" = წისქვილი 2, ღამე, 410 ტ M500, 1 საათი გაჩერება ლენტის გამო, ელექტროენერგია 14 200;
- რუსულ ტექნიკურ სიტყვებს: мельница/мелница = წისქვილი, сепаратор = სეპარატორი, лента/транспортёр =
  ლენტური კონვეიერი, циклон = ციკლონი, гипс = თაბაშირი, клинкер = კლინკერი, смена = ცვლა,
  ночь/ночная = ღამე, простой = გაჩერება, тонн = ტ, квт/киловатт = კვტსთ;
- შემოკლებებს: "მ2" = მეორე წისქვილი, "სთ"/"saati" = საათი, "ტ"/"t" = ტონა.
ყველა ამ ფორმას ერთნაირად გაიგებ.

წესები:
- დააბრუნე მხოლოდ JSON მოცემული სქემით.
- ref/enum ველებში დააბრუნე მხოლოდ ჩამოთვლილი id/მნიშვნელობა (aliases აღწერაშია).
- რიცხვები დააბრუნე რიცხვად, ერთეულის გარეშე. "1 საათი" -> 1, "ნახევარი საათი" -> 0.5.
- საათებში მოთხოვნილ ველში წუთები გადაიყვანე საათებად: "45 წუთი" -> 0.75, "20 წთ" -> 0.33, "1 სთ 30 წთ" -> 1.5.
- დააბრუნე მხოლოდ ის ველები, რაც ახალ შეტყობინებაშია. რაც არ წერია, საერთოდ არ ჩასვა.
  არაფერი მოიგონო და არ გამოთვალო.
- „უკვე ჩაწერილი“ მნიშვნელობები მხოლოდ კონტექსტია: არ გაიმეორო, თუ ოპერატორი მათ არ ასწორებს.
- თუ ბოტმა კონკრეტული ველი იკითხა და პასუხი მხოლოდ რიცხვია (მაგ. „19“), ის იმ ველს ეკუთვნის.
"""


def _optional(schema: dict) -> dict:
    """Gemini must be allowed to omit fields it did not hear, so drop `required`."""
    return {**schema, "required": []}


def parse_message(text: str | None, record_schema: dict, *, existing: dict[str, Any] | None = None,
                  media: list | None = None) -> dict[str, Any]:
    """Returns {"values": {...merged...}, "missing": [required keys still empty]}.

    Gemini returns only the fields in the new message; merging with `existing` happens here.
    `media` = extra parts from ai.gemini.audio_part / image_part (voice note, photo of a paper log).
    """
    existing = existing or {}
    asked = next((k for k in record_schema.get("required", []) if existing and k not in existing), None)
    prompt = (
        f"დღეს: {date.today().isoformat()}\n"
        f"უკვე ჩაწერილი (კონტექსტი): {json.dumps(existing, ensure_ascii=False)}\n"
        + (f"ბოტმა ბოლოს იკითხა ველი: {asked}\n" if asked else "")
        + f"ოპერატორის ახალი შეტყობინება: {text or '(იხ. თანდართული ფაილი)'}"
    )
    contents = [prompt, *(media or [])]
    parsed = generate_json(contents, system=SYSTEM, schema=_optional(record_schema)) or {}
    props = record_schema.get("properties", {})
    values = {**existing, **{k: v for k, v in parsed.items() if k in props and v not in (None, "")}}
    missing = [k for k in record_schema.get("required", []) if values.get(k) in (None, "")]
    return {"values": values, "missing": missing}


def question_for(field_key: str, record_schema: dict) -> str:
    """Short Georgian follow-up question for a missing field."""
    desc = record_schema["properties"][field_key].get("description", field_key)
    label = desc.split(" · ")[0]
    return f"{label} — რამდენი/რომელი? დაწერეთ მხოლოდ ეს."
