# CONTRACT — U-TSKVETA AI

The agreement between the three parts (backend · ai+bot · web). **Change it only by agreement of the
whole team**, and update `backend/app/schemas.py` in the same commit — that file is the source of truth
for every shape below.

## 1. Core idea

One generic codebase serves any factory. A factory is described by a **CompanyConfig** (the meta-schema).
The AI only *fills* this config during onboarding; it never invents tables or computes numbers.
All numbers (metrics, GEL impact, stock) come from deterministic Python in `backend/app/engine.py`.

## 2. CompanyConfig (meta-schema)

```jsonc
{
  "id": "cement-demo",              // ^[a-z0-9][a-z0-9_-]*$
  "name": "დემო ცემენტის ქარხანა",
  "industry": "ცემენტი",
  "currency": "GEL",
  "lines":    [{ "id": "mill_2", "name": "წისქვილი 2", "aliases": ["მეორე წისქვილი"] }],
  "products": [{ "id": "m500", "name": "M500", "unit": "ტ", "aliases": ["500"] }],
  "shifts":   [{ "id": "night", "name": "ღამის ცვლა", "start": "00:00", "end": "08:00", "aliases": ["ღამე"] }],
  "materials": [{ "id": "gypsum", "name": "თაბაშირი", "unit": "ტ",
                  "price_gel": 60, "stock_min": 300, "reorder_qty": 1000 }],
  "downtime_reasons": ["ლენტური კონვეიერი", "სეპარატორი"],
  "report_fields": [                 // what the operator reports every shift
    { "key": "line",      "label": "წისქვილი", "type": "ref", "ref": "lines" },
    { "key": "output_t",  "label": "გამოშვება", "type": "number", "unit": "ტ", "role": "output" },
    { "key": "gypsum_t",  "label": "თაბაშირი", "type": "number", "unit": "ტ", "consumes": "gypsum" },
    { "key": "downtime_h", "label": "გაჩერება", "type": "number", "unit": "სთ", "required": false, "role": "downtime_hours" },
    { "key": "downtime_reason", "label": "მიზეზი", "type": "enum", "options": ["..."], "required": false, "role": "downtime_reason" }
  ],
  "metrics": [{ "id": "kwh_per_t", "label": "ენერგია", "unit": "კვტსთ/ტ", "formula": "energy_kwh / output_t" }],
  "norms":   [{ "metric": "kwh_per_t", "max": 32, "cost_per_unit_gel": 0.30,
                "multiplier_field": "output_t", "line": null, "product": null, "critical_ratio": 0.05 }]
}
```

Rules:
- `report_fields[].type`: `number` | `text` | `enum` (needs `options`) | `ref` (needs `ref`: `lines`|`products`|`shifts`).
- `required` defaults to `true`. A missing optional number counts as `0` in formulas.
- `consumes: <material id>` → on confirm, this number is subtracted from that material's stock.
- `role` (at most one field each): `output`, `downtime_hours`, `downtime_reason` — analytics use these.
- `metrics[].formula`: only report field keys, numbers, `+ - * / ( )`. Division by zero → `null`.
- **GEL impact of a norm violation** = `violation × record[multiplier_field] (or 1) × cost_per_unit_gel`,
  where `violation = value − max` (or `min − value`).
  Severity is `critical` when `violation / |limit| > critical_ratio`, else `warning`.
- Stock below `stock_min` after a record → one pending purchase request (`reorder_qty`) + a `stock` alert.
  No second request while one is pending for that material.

Examples: `backend/app/seed_configs/cement-demo.json`, `cable-demo.json`.

## 3. Shapes returned by the API

```jsonc
// Record
{ "id": 85, "company_id": "cement-demo", "created_at": "2026-12-12T17:30:01", "shift_date": "2026-12-12",
  "source": "telegram|web|import", "author": "Giorgi", "raw_text": "...", "status": "draft|confirmed",
  "values":  { "line": "mill_2", "output_t": 410, ... },     // ids for refs, numbers as numbers
  "metrics": { "kwh_per_t": 34.63, ... } }

// Alert
{ "id": 1, "company_id": "...", "record_id": 85, "kind": "norm|stock", "severity": "warning|critical",
  "message": "წისქვილი 2: ენერგია 34,63 კვტსთ/ტ, ნორმა ≤ 32 → +324 ₾",   // Georgian, ready to show
  "metric": "kwh_per_t", "value": 34.634, "limit": 32, "impact_gel": 324.0, "created_at": "..." }

// PurchaseRequest
{ "id": 1, "company_id": "...", "material_id": "gypsum", "material_name": "თაბაშირი", "qty": 1000,
  "unit": "ტ", "status": "pending|approved|rejected", "created_at": "...", "decided_at": null }

// RecordResult  (POST /records, POST /records/{id}/confirm)
{ "record": Record, "alerts": [Alert], "purchase_requests": [PurchaseRequest] }
```

Validation errors come back as `422 {"detail": {"field_errors": [{"key": "output_t", "error": "required"}]}}`.

## 4. Endpoints (prefix `/api`)

| Method | Path | Owner | Notes |
|---|---|---|---|
| GET | `/health` | CC1 | |
| GET | `/companies` | CC1 | `[{id, name, industry}]` |
| GET / PUT | `/companies/{cid}/config` | CC1 | PUT validates the full CompanyConfig |
| GET | `/companies/{cid}/record-schema` | CC1 | JSON Schema for one record — input of `ai.parser` |
| POST | `/companies/{cid}/records` | CC1 | body `RecordIn` → `RecordResult` |
| POST | `/companies/{cid}/records/{rid}/confirm` | CC1 | for drafts |
| GET | `/companies/{cid}/records?limit=` | CC1 | newest first |
| GET | `/companies/{cid}/alerts?limit=` | CC1 | newest first |
| GET | `/companies/{cid}/stock` | CC1 | `[{material_id, name, unit, qty, stock_min, below_min}]` |
| GET | `/companies/{cid}/purchase-requests?status=` | CC1 | |
| POST | `/companies/{cid}/purchase-requests/{id}/approve` \| `/reject` | CC1 | |
| GET | `/companies/{cid}/analytics/{name}?…` | CC1 | see §5 |
| GET | `/companies/{cid}/report/daily?day=` | CC1 | = `daily_summary` |
| POST | `/companies/{cid}/ask` | CC2 (`ai/qa.py`) | `{question}` → `{answer, tool_calls}` |
| POST | `/onboarding/draft` | CC2 (`ai/onboarding.py`) | `{description, company_id?, name?}` → `{config, valid, errors}` |
| POST | `/companies/{cid}/import` | CC1 + CC2 | **TODO** — xlsx/csv upload, AI maps columns |

`RecordIn`: `{ "values": {...}, "source": "web", "status": "confirmed", "shift_date": "YYYY-MM-DD"?, "author"?, "raw_text"? }`.
Ref values may be sent as id, name or alias — the backend maps them to ids.

## 5. Analytics registry (`backend/app/analytics.py`)

The Q&A assistant may call **only** these. New ones: add to `ANALYTICS` + a wrapper in `ai/qa.py::bind_tools`.

| name | params | returns |
|---|---|---|
| `losses_by` | `group_by` = line\|product\|shift\|metric\|date, `days`=7 | `[{key, label, impact_gel, count}]` |
| `metric_trend` | `metric`, `days`=14, `line`? | `{metric, label, unit, norm_max, norm_min, points:[{date, value}]}` |
| `downtime_reasons` | `days`=7 | `[{reason, hours, count}]` |
| `stock_status` | — | `[StockItem]` |
| `daily_summary` | `day`? | `{date, company, records, output:[{product, qty, unit}], downtime_hours, impact_gel_total, alerts, stock_below_min}` |

## 6. AI layer (`ai/`) — pure functions, no DB, no HTTP

| function | in | out |
|---|---|---|
| `parser.parse_message(text, record_schema, existing=, media=)` | Georgian text and/or voice/photo parts | `{values, missing}` |
| `onboarding.draft_config(description, company_id=, name=)` | Georgian description | config dict (validated by backend) |
| `qa.answer(question, cfg, tools=)` | question + bound analytics | `{answer, tool_calls}` |

Model and key: `.env` → `GEMINI_MODEL`, `GEMINI_API_KEY`. Everything goes through `ai/gemini.py`.

## 7. UI language

Every user-facing string is Georgian. Code, ids, keys and logs are English.
