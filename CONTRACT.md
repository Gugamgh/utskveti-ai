# CONTRACT — Uwyveta AI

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
  "products": [{ "id": "m500", "name": "CEM I 42.5R", "unit": "ტ", "aliases": ["M500", "500"] }],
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
- `required` defaults to `true`. A missing optional number counts as `0` in formulas, **unless every field
  the formula uses is missing: then the metric is `null`** (an unreported lab value such as Blaine is not 0).
- `consumes: <material id>` → on confirm, this number is subtracted from that material's stock.
- `role` (at most one field each): `output`, `downtime_hours`, `downtime_reason` — analytics use these.
- `metrics[].formula`: only report field keys, numbers, `+ - * / ( )`. Division by zero → `null`.
- **GEL impact of a norm violation** = `violation × record[multiplier_field] (or 1) × cost_per_unit_gel`,
  where `violation = value − max` (or `min − value`).
  Severity is `critical` when `violation / |limit| > critical_ratio`, else `warning`.
  With `cost_per_unit_gel: 0` (quality norms such as Blaine, SO₃) the message has no `→ +N ₾` part.
- Stock below `stock_min` after a record → one pending purchase request (`reorder_qty`) + a `stock` alert.
  No second request while one is pending for that material.
- **Meter mismatch:** when a record is confirmed and a meter reading exists for the same shift_date + line + shift
  + field, a difference over 3 % creates a `mismatch` alert (critical over 10 %). Posting a reading for a shift
  that already has a confirmed record checks it right away.
- **Mass balance** (optional `mass_balance` in the config): raw materials in vs product + scrap out, e.g.
  `{"inputs": [{"field": "oats_kg"}, …], "outputs": [{"field": "output_pcs", "factor": 0.05}, {"field": "scrap_kg"}],
  "tolerance_pct": 3, "unit": "კგ"}`. A gap above the tolerance is a `mismatch` alert with `metric: "mass_balance"`
  (critical above 3 × tolerance). Skipped when no input or no output is reported.
- **Incidents** („ავარია“ / „ჩაირთო“): a line stopped mid-shift. The live ₾ counter uses
  `downtime_cost_per_hour_gel` (optional), else the downtime norm's `cost_per_unit_gel` (₾ per hour).
  Resolved incidents of the same line and day are written into the next confirmed shift report when its
  `downtime_hours` field is empty (minutes → hours, reason matched to a `downtime_reason` option), and are linked to
  that record so they never count twice.

Examples: `backend/app/seed_configs/food-demo.json` (opens first), `cement-demo.json`, `cable-demo.json`.

## 3. Shapes returned by the API

```jsonc
// Record
{ "id": 85, "company_id": "cement-demo", "created_at": "2026-12-12T17:30:01", "shift_date": "2026-12-12",
  "source": "whatsapp|web|import", "author": "Giorgi", "raw_text": "...", "status": "draft|confirmed",
  "values":  { "line": "mill_2", "output_t": 410, ... },     // ids for refs, numbers as numbers
  "metrics": { "kwh_per_t": 34.63, ... } }

// Alert
{ "id": 1, "company_id": "...", "record_id": 85, "kind": "norm|stock|mismatch|incident", "severity": "warning|critical",
  "message": "წისქვილი 2: ენერგია 34,63 კვტსთ/ტ, ნორმა ≤ 32 → +324 ₾",   // Georgian, ready to show
  "metric": "kwh_per_t", "value": 34.634, "limit": 32, "impact_gel": 324.0, "created_at": "..." }
// mismatch: metric = field key, value = operator's number, limit = meter's number, impact_gel = 0
//   "წისქვილი 2: მრიცხველი 14 650 კვტსთ, ოპერატორი 14 200 (−3,1 %)"
// mismatch with metric "mass_balance": value = raw materials in, limit = product + scrap out
// incident: record_id null; critical „ავარია · ხაზი 2 გაჩერდა: …“ on open,
//   warning „ჩაირთო · ხაზი 2 · გაჩერება 23 წთ → 422 ₾“ (impact_gel = the loss) on resolve

// Incident  (POST /incidents, GET /incidents/active, POST /incidents/{id}/resolve)
{ "id": 3, "company_id": "food-demo", "line": "line_2", "line_name": "ხაზი 2",
  "reason": "შეფუთვის კვანძი გაიჭედა", "reason_option": "შეფუთვის კვანძი", "reported_by": "Giorgi",
  "started_at": "2026-12-13T08:20:05", "resolved_at": null, "status": "active|resolved",
  "duration_min": 12.5, "cost_per_hour_gel": 1100, "loss_gel": 229.17, "record_id": null }

// PurchaseRequest
{ "id": 1, "company_id": "...", "material_id": "gypsum", "material_name": "თაბაშირი", "qty": 1000,
  "unit": "ტ", "status": "pending|approved|rejected|received", "created_at": "...", "decided_at": null,
  "received_at": null }

// CheckOut  (POST /records/check; body {"values": {...}} as in RecordIn; stores nothing)
{ "warnings": [{ "key": "output_t", "value": 4100, "expected_min": 316, "expected_max": 484,
                 "message": "გამოშვება 4 100 ტ უჩვეულოა (ჩვეულებრივ 316–484). სწორია?" }] }
// per number field: last 30 confirmed records of the same line → median ± 3 × MAD (MAD scaled ×1.4826);
// fewer than 10 values or MAD 0 → 0.5–1.5 × median; fields that are usually 0 (downtime) are never flagged

// ReadingIn  (POST /readings)  — line/shift accept id, name or alias
{ "shift_date": "2026-12-12"?, "line": "mill_2", "shift": "night", "field": "energy_kwh", "value": 14650,
  "source": "meter|manual" }
// Reading = ReadingIn + { "id", "company_id", "created_at" } with ids; ReadingResult = { "reading", "alerts": [Alert] }

// OrderIn  (POST /orders)  — product accepts id, name or alias
{ "customer": "შპს „ბეტა ბეტონი“", "product": "m500", "qty": 12600, "due_date": "2026-12-15" }
// Order
{ "id": 2, "company_id": "...", "customer": "...", "product": "m500", "product_name": "CEM I 42.5R", "qty": 12600,
  "unit": "ტ", "due_date": "2026-12-15", "created_at": "...", "produced_qty": 11619.2, "progress_pct": 92.2,
  "status": "open|in_progress|done|late" }
// produced_qty is computed, not stored: confirmed output of that product with shift_date ≥ the order's
// creation day, each record allocated to unfinished orders by earliest due_date. late = past due_date, not done.

// ImportResult  (POST /import, multipart field "file": .xlsx or .csv)
{ "imported": 2, "skipped": 1,   // skipped = rows with errors
  "duplicates": 3,   // rows with the same shift_date + values as a confirmed record (or an earlier row): not stored
  "errors": [{ "row": 4, "errors": [{ "key": "line", "error": "unknown lines item" }] }],   // first 50
  "mapping": { "გამოშვება (ტ)": "output_t", "თარიღი": "shift_date" },   // header -> field key or "shift_date"
  "mapping_source": "ai|fallback" }

// RecordResult  (POST /records, POST /records/{id}/confirm)
{ "record": Record, "alerts": [Alert], "purchase_requests": [PurchaseRequest] }
```

Validation errors come back as `422 {"detail": {"field_errors": [{"key": "output_t", "error": "required"}]}}`.

## 4. Endpoints (prefix `/api`)

If `WEB_PIN` is set in `.env`, every route except `/health` needs the header `X-PIN: <WEB_PIN>` (otherwise `401`).

| Method | Path | Owner | Notes |
|---|---|---|---|
| GET | `/health` | CC1 | never needs X-PIN |
| POST | `/demo/reset` | Gio | demo only: wipes the DB and seeds the demo again → `{ok, companies, records, orders}`. Needs `DEMO_RESET=1` in `.env`, else 404; X-PIN like any route |
| GET | `/companies` | CC1 | `[{id, name, industry}]` |
| GET / PUT | `/companies/{cid}/config` | CC1 | PUT validates the full CompanyConfig |
| GET | `/companies/{cid}/record-schema` | CC1 | JSON Schema for one record — input of `ai.parser` |
| POST | `/companies/{cid}/records` | CC1 | body `RecordIn` → `RecordResult` |
| POST | `/companies/{cid}/records/check` | Gio | `{values}` → `CheckOut`; call before confirming (bot + web form) |
| POST | `/companies/{cid}/records/{rid}/confirm` | CC1 | for drafts |
| GET | `/companies/{cid}/records?limit=` | CC1 | newest first |
| GET | `/companies/{cid}/alerts?limit=` | CC1 | newest first |
| GET | `/companies/{cid}/stock` | CC1 | `[{material_id, name, unit, qty, stock_min, below_min}]` |
| GET | `/companies/{cid}/purchase-requests?status=` | CC1 | |
| POST | `/companies/{cid}/purchase-requests/{id}/approve` \| `/reject` | CC1 | pending only, else 409 |
| POST | `/companies/{cid}/purchase-requests/{id}/receive` | Gio | approved only → `received`, adds stock (reason `purchase`) |
| POST | `/companies/{cid}/readings` | Gio | `ReadingIn` → `ReadingResult`; `python -m backend.sim.meter --line mill_2 --shift night --kwh 14650` |
| GET | `/companies/{cid}/readings?day=&limit=` | Gio | `[Reading]` newest first |
| GET | `/companies/{cid}/orders` | Gio | `[Order]` earliest due first (= `orders_status`) |
| POST | `/companies/{cid}/orders` | Gio | `OrderIn` → `Order` |
| POST | `/companies/{cid}/incidents` | Gio | `{line, reason?, reported_by?, raw_text?}` → `Incident`; same line already stopped → that incident |
| GET | `/companies/{cid}/incidents/active` | Gio | `[Incident]` — the live banner polls it every 3 s |
| GET | `/companies/{cid}/incidents?day=&line=&unreported=&limit=` | Gio | `[Incident]` newest first; `unreported=true` = resolved, not yet in a report |
| POST | `/companies/{cid}/incidents/{id}/resolve` | Gio | → `Incident` with final minutes and ₾; 409 if already resolved |
| GET | `/companies/{cid}/export/records.csv?from=&to=` | Gio | confirmed records; for FINA / ORIS / 1C |
| GET | `/companies/{cid}/export/stock.csv` | Gio | UTF-8 BOM, `;` separator, decimal comma, Georgian headers |
| GET | `/companies/{cid}/analytics/{name}?…` | CC1 | see §5 |
| GET | `/companies/{cid}/report/daily?day=` | CC1 | = `daily_summary` |
| POST | `/companies/{cid}/ask` | CC2 (`ai/qa.py`) | `{question}` → `{answer, tool_calls}` |
| POST | `/onboarding/draft` | CC2 (`ai/onboarding.py`) | `{description, company_id?, name?}` → `{config, valid, errors}` |
| POST | `/companies/{cid}/import` | Gio + Guga | xlsx/csv upload → `ImportResult`; source `import`, stock untouched, duplicates skipped |

`RecordIn`: `{ "values": {...}, "source": "web", "status": "confirmed", "shift_date": "YYYY-MM-DD"?, "author"?, "raw_text"? }`.
Ref values may be sent as id, name or alias — the backend maps them to ids.

## 5. Analytics registry (`backend/app/analytics.py`)

The Q&A assistant may call **only** these. New ones: add to `ANALYTICS` + a wrapper in `ai/qa.py::bind_tools`.

| name | params | returns |
|---|---|---|
| `losses_by` | `group_by` = line\|product\|shift\|metric\|date, `days`=14 | `[{key, label, impact_gel, count}]` |
| `metric_trend` | `metric`, `days`=14, `line`?, `product`? (ids) | `{metric, label, unit, line, product, norm_max, norm_min, points:[{date, value}]}`. A per-line/per-product norm is returned only when filtered to that line/product, else `norm_max`/`norm_min` are `null` |
| `downtime_reasons` | `days`=14 | `[{reason, hours, count}]` |
| `stock_status` | — | `[StockItem]` |
| `daily_summary` | `day`? | `{date, company, records, output:[{product, qty, unit}], downtime_hours, impact_gel_total, alerts, stock_below_min}`; `downtime_hours` also counts that day's breakdowns not yet in a report (running ones up to now) |
| `orders_status` | — | `[Order]` (see §3) |

## 6. AI layer (`ai/`) — pure functions, no DB, no HTTP

| function | in | out |
|---|---|---|
| `parser.parse_message(text, record_schema, existing=, media=)` | Georgian text and/or voice/photo parts | `{values, missing}` |
| `onboarding.draft_config(description, company_id=, name=)` | Georgian description | config dict (validated by backend) |
| `qa.answer(question, cfg, tools=)` | question + bound analytics | `{answer, tool_calls}` |
| `importer.map_columns(headers, sample_rows, record_schema)` | file headers, ≤ 5 rows (JSON values), record JSON Schema | `{header: field_key}`; may also map a date column to `"shift_date"`; leave unknown headers out |

Model and key: `.env` → `GEMINI_MODEL`, `GEMINI_API_KEY`. Everything goes through `ai/gemini.py`.

## 7. UI language

Every user-facing string is Georgian. Code, ids, keys and logs are English.
