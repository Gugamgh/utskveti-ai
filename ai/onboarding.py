"""Factory description in Georgian -> draft CompanyConfig (the meta-schema).

The draft is validated by the backend (CompanyConfig) and reviewed by a human before saving.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .gemini import generate_json

EXAMPLE = Path(__file__).resolve().parents[1] / "backend" / "app" / "seed_configs" / "cement-demo.json"

SYSTEM = """შენ აწყობ ქარხნის კონფიგურაციას U-TSKVETA AI სისტემისთვის. მომხმარებელი ქართულად აღწერს თავის წარმოებას.
დააბრუნე მხოლოდ JSON, ზუსტად იმავე სტრუქტურით, როგორიც მაგალითშია (ველები, ტიპები, id-ების ფორმატი).

წესები:
- id-ები: ლათინური პატარა ასოები, ციფრები, _ ან - (მაგ. mill_1, m500).
- names, labels, downtime_reasons — ქართულად.
- report_fields: ცვლის ანგარიშის ველები, რასაც ოპერატორი ყოველ ცვლაზე წერს. ყოველთვის იყოს
  ref ველები lines, shifts, products-ზე; ერთი number ველი role="output"; თუ გაჩერებები აქვთ — downtime_h
  (role="downtime_hours") და downtime_reason (type="enum", role="downtime_reason").
- მასალის ხარჯის ველს მიუთითე consumes = მასალის id.
- metrics: formula მხოლოდ report_fields-ის number ველების key-ებით და + - * / ( ).
- norms და ფასები: თუ მომხმარებელმა არ თქვა, ჩასვი გონივრული სავარაუდო მნიშვნელობა — ადამიანი შეამოწმებს.
- aliases: როგორ შეიძლება ოპერატორმა ჩატში დაწეროს (მაგ. "მეორე წისქვილი").
"""


def draft_config(description: str, *, company_id: str | None = None, name: str | None = None) -> dict[str, Any]:
    example = EXAMPLE.read_text(encoding="utf-8")
    prompt = (
        f"მაგალითი (სხვა ქარხნის):\n{example}\n\n"
        f"ახალი ქარხნის აღწერა:\n{description}\n\n"
        + (f"id: {company_id}\n" if company_id else "")
        + (f"name: {name}\n" if name else "")
    )
    # TODO(CC2): pass CompanyConfig.model_json_schema() as `schema` if the model drifts from the structure
    draft = generate_json(prompt, system=SYSTEM, temperature=0.2)
    if company_id:
        draft["id"] = company_id
    if name:
        draft["name"] = name
    return draft


def describe(draft: dict[str, Any]) -> str:
    """'აი რა გავიგე' — short human summary for the review screen / bot."""
    def names(key: str) -> str:
        return ", ".join(x.get("name", x.get("id", "?")) for x in draft.get(key, []))

    return "\n".join([
        f"ქარხანა: {draft.get('name')} ({draft.get('industry')})",
        f"ხაზები: {names('lines')}",
        f"პროდუქცია: {names('products')}",
        f"ცვლები: {names('shifts')}",
        f"მასალები: {names('materials')}",
        f"ცვლის ანგარიშის ველები: {', '.join(f.get('label', '?') for f in draft.get('report_fields', []))}",
        f"ნორმები: {json.dumps(draft.get('norms', []), ensure_ascii=False)}",
    ])
