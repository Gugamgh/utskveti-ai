"""Pydantic models. This file IS the contract (see CONTRACT.md) — change it only together with CONTRACT.md."""
from __future__ import annotations

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

ID_PATTERN = r"^[a-z0-9][a-z0-9_-]*$"


# ---------------------------------------------------------------- company config (meta-schema)

class Entity(BaseModel):
    id: str = Field(pattern=ID_PATTERN)
    name: str
    aliases: list[str] = []  # how operators call it in chat: "მე-2", "წისქვილი ორი"


class Product(Entity):
    unit: str = "t"


class Shift(Entity):
    start: str = Field(description="HH:MM")
    end: str = Field(description="HH:MM")


class Material(Entity):
    unit: str = "t"
    price_gel: float = Field(ge=0, description="price per unit")
    stock_min: float = Field(ge=0, description="below this a purchase request is created")
    reorder_qty: float = Field(gt=0, description="suggested purchase quantity")


class ReportField(BaseModel):
    key: str = Field(pattern=ID_PATTERN)
    label: str
    type: Literal["number", "text", "enum", "ref"]
    unit: str | None = None
    required: bool = True
    ref: Literal["lines", "products", "shifts"] | None = None  # for type=ref
    options: list[str] | None = None  # for type=enum
    consumes: str | None = None  # material id; this number is deducted from stock
    hint: str | None = None  # extra hint for the AI parser
    # what analytics should treat this field as (at most one field per role)
    role: Literal["output", "downtime_hours", "downtime_reason"] | None = None

    @model_validator(mode="after")
    def _check(self) -> ReportField:
        if self.type == "ref" and not self.ref:
            raise ValueError(f"field {self.key}: type=ref needs ref")
        if self.type == "enum" and not self.options:
            raise ValueError(f"field {self.key}: type=enum needs options")
        if self.consumes and self.type != "number":
            raise ValueError(f"field {self.key}: only number fields can consume materials")
        return self


class Metric(BaseModel):
    id: str = Field(pattern=ID_PATTERN)
    label: str
    unit: str = ""
    formula: str = Field(description="arithmetic over report field keys, e.g. energy_kwh / output_t")


class Norm(BaseModel):
    metric: str
    max: float | None = None
    min: float | None = None
    line: str | None = None  # limit the norm to one line
    product: str | None = None  # limit the norm to one product
    cost_per_unit_gel: float = Field(ge=0, description="GEL lost per 1 unit of violation")
    multiplier_field: str | None = Field(
        default=None, description="report field the violation is multiplied by (e.g. output_t)")
    critical_ratio: float = Field(
        default=0.1, description="violation / limit above this is 'critical', else 'warning'")

    @model_validator(mode="after")
    def _check(self) -> Norm:
        if self.max is None and self.min is None:
            raise ValueError(f"norm for {self.metric}: set max or min")
        return self


class BalanceTerm(BaseModel):
    field: str
    factor: float = Field(default=1.0, gt=0, description="converts the field to the balance unit, e.g. 0.05 kg per piece")


class MassBalance(BaseModel):
    """Raw materials in ≈ product out + scrap. A gap above tolerance_pct is a 'mismatch' alert (anti-fraud)."""
    inputs: list[BalanceTerm]
    outputs: list[BalanceTerm]
    tolerance_pct: float = Field(default=3.0, gt=0)
    unit: str = "კგ"


class CompanyConfig(BaseModel):
    id: str = Field(pattern=ID_PATTERN)
    name: str
    industry: str
    currency: Literal["GEL"] = "GEL"
    lines: list[Entity]
    products: list[Product]
    shifts: list[Shift]
    materials: list[Material] = []
    downtime_reasons: list[str] = []
    report_fields: list[ReportField]
    metrics: list[Metric] = []
    norms: list[Norm] = []
    mass_balance: MassBalance | None = None
    # live incident counter (₾ per hour of a stopped line); falls back to the downtime norm's cost
    downtime_cost_per_hour_gel: float | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def _cross_refs(self) -> CompanyConfig:
        field_keys = {f.key for f in self.report_fields}
        material_ids = {m.id for m in self.materials}
        metric_ids = {m.id for m in self.metrics}
        for f in self.report_fields:
            if f.consumes and f.consumes not in material_ids:
                raise ValueError(f"field {f.key} consumes unknown material {f.consumes}")
        for n in self.norms:
            if n.metric not in metric_ids:
                raise ValueError(f"norm references unknown metric {n.metric}")
            if n.multiplier_field and n.multiplier_field not in field_keys:
                raise ValueError(f"norm multiplier_field {n.multiplier_field} is not a report field")
        if self.mass_balance:
            for t in self.mass_balance.inputs + self.mass_balance.outputs:
                if t.field not in field_keys:
                    raise ValueError(f"mass_balance field {t.field} is not a report field")
        return self

    def field(self, key: str) -> ReportField | None:
        return next((f for f in self.report_fields if f.key == key), None)

    def key_for_role(self, role: str) -> str | None:
        return next((f.key for f in self.report_fields if f.role == role), None)

    def key_for_ref(self, ref: str) -> str | None:
        return next((f.key for f in self.report_fields if f.ref == ref), None)

    def ref_items(self, ref: str) -> list[Entity]:
        return getattr(self, ref)

    def name_of(self, ref: str, item_id: str) -> str:
        return next((e.name for e in self.ref_items(ref) if e.id == item_id), item_id)


class CompanySummary(BaseModel):
    id: str
    name: str
    industry: str


# ---------------------------------------------------------------- records

Source = Literal["whatsapp", "web", "import"]


class RecordIn(BaseModel):
    shift_date: str | None = Field(default=None, description="YYYY-MM-DD, defaults to today")
    source: Source = "web"
    author: str | None = None
    raw_text: str | None = None
    status: Literal["draft", "confirmed"] = "confirmed"
    values: dict[str, Any]


class Record(BaseModel):
    id: int
    company_id: str
    created_at: str
    shift_date: str
    source: Source
    author: str | None
    raw_text: str | None
    status: Literal["draft", "confirmed"]
    values: dict[str, Any]
    metrics: dict[str, float | None]


class Alert(BaseModel):
    id: int
    company_id: str
    record_id: int | None
    # mismatch = meter reading or mass balance vs operator report differs > 3 %; incident = line stopped / restarted
    kind: Literal["norm", "stock", "mismatch", "incident"]
    severity: Literal["warning", "critical"]
    message: str  # Georgian, ready to show
    metric: str | None
    value: float | None
    limit: float | None
    impact_gel: float
    created_at: str


class PurchaseRequest(BaseModel):
    id: int
    company_id: str
    material_id: str
    material_name: str
    qty: float
    unit: str
    status: Literal["pending", "approved", "rejected", "received"]
    created_at: str
    decided_at: str | None
    received_at: str | None = None  # set by POST /purchase-requests/{id}/receive (adds stock)


class StockItem(BaseModel):
    material_id: str
    name: str
    unit: str
    qty: float
    stock_min: float
    below_min: bool


class RecordResult(BaseModel):
    """Response of POST /records and /records/{id}/confirm."""
    record: Record
    alerts: list[Alert]
    purchase_requests: list[PurchaseRequest]


class FieldError(BaseModel):
    key: str
    error: str


# ---------------------------------------------------------------- sanity check (before confirming)

class CheckIn(BaseModel):
    values: dict[str, Any]


class CheckWarning(BaseModel):
    key: str
    value: float
    expected_min: float
    expected_max: float
    message: str  # Georgian: „გამოშვება 4 100 ტ უჩვეულოა (ჩვეულებრივ 370–430). სწორია?“


class CheckOut(BaseModel):
    warnings: list[CheckWarning]


# ---------------------------------------------------------------- meter readings

class ReadingIn(BaseModel):
    shift_date: str | None = Field(default=None, description="YYYY-MM-DD, defaults to today")
    line: str = Field(description="line id, name or alias")
    shift: str = Field(description="shift id, name or alias")
    field: str = Field(default="energy_kwh", description="number report field the meter measures")
    value: float = Field(ge=0)
    source: Literal["meter", "manual"] = "meter"


class Reading(BaseModel):
    id: int
    company_id: str
    shift_date: str
    line: str
    shift: str
    field: str
    value: float
    source: Literal["meter", "manual"]
    created_at: str


class ReadingResult(BaseModel):
    """Response of POST /readings: mismatch alerts if a confirmed record for that shift already exists."""
    reading: Reading
    alerts: list[Alert]


# ---------------------------------------------------------------- incidents („ავარია“ / „ჩაირთო“)

class IncidentIn(BaseModel):
    line: str = Field(description="line id, name or alias")
    reason: str | None = Field(default=None, description="free text, e.g. „ლენტა გაიჭედა“")
    reported_by: str | None = None
    raw_text: str | None = None


class Incident(BaseModel):
    id: int
    company_id: str
    line: str  # line id
    line_name: str
    reason: str | None
    reason_option: str | None  # the downtime_reason option the reason matched, if any
    reported_by: str | None
    started_at: str
    resolved_at: str | None
    status: Literal["active", "resolved"]
    duration_min: float  # so far, for an active incident
    cost_per_hour_gel: float
    loss_gel: float  # duration × cost per hour
    record_id: int | None  # shift report it was written into


# ---------------------------------------------------------------- orders

class OrderIn(BaseModel):
    customer: str = Field(min_length=1)
    product: str = Field(description="product id, name or alias")
    qty: float = Field(gt=0)
    due_date: date


class Order(BaseModel):
    id: int
    company_id: str
    customer: str
    product: str  # product id
    product_name: str
    qty: float
    unit: str
    due_date: str
    created_at: str
    produced_qty: float  # computed: confirmed output since created_at, allocated by earliest due_date
    progress_pct: float  # 0–100
    status: Literal["open", "in_progress", "done", "late"]  # late = past due_date and not done


# ---------------------------------------------------------------- import

class ImportRowError(BaseModel):
    row: int  # 1-based row number in the file (header = row 1)
    errors: list[FieldError]


class ImportResult(BaseModel):
    imported: int
    skipped: int  # rows with errors
    duplicates: int = 0  # rows identical (date + values) to a confirmed record or an earlier row; not stored
    errors: list[ImportRowError]  # first 50
    mapping: dict[str, str]  # file header -> report field key (or "shift_date")
    mapping_source: Literal["ai", "fallback"]


# ---------------------------------------------------------------- AI endpoints

class AskIn(BaseModel):
    question: str


class AskOut(BaseModel):
    answer: str
    tool_calls: list[dict[str, Any]] = []


class OnboardingIn(BaseModel):
    description: str = Field(description="free Georgian text about the factory")
    company_id: str | None = None
    name: str | None = None


class OnboardingOut(BaseModel):
    config: dict[str, Any]  # draft, may be invalid
    valid: bool
    errors: list[str] = []
