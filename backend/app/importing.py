"""Import shift records from an xlsx or csv file.

Column mapping comes from `ai.importer.map_columns(headers, sample_rows, record_schema)` (Guga's part).
If that is missing or fails, headers are matched exactly against field keys and labels.
"""
from __future__ import annotations

import csv
import io
import json
import logging
import re
import sqlite3
from datetime import date, datetime
from typing import Any

from . import db, engine
from .schemas import CompanyConfig, FieldError, ImportResult, ImportRowError

log = logging.getLogger(__name__)

DATE_KEY = "shift_date"  # extra mapping target besides report field keys
DATE_HEADERS = {"shift_date", "date", "თარიღი", "ცვლის თარიღი"}
DATE_FORMATS = ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%d-%m-%Y", "%Y.%m.%d", "%d.%m.%y")
MAX_ERRORS = 50


class ImportFileError(ValueError):
    pass


# ---------------------------------------------------------------- reading the file

def read_table(filename: str, data: bytes) -> tuple[list[str], list[list[Any]]]:
    """Returns (headers, rows). The first non-empty row is the header."""
    if filename.lower().endswith((".xlsx", ".xlsm")) or data[:2] == b"PK":
        rows = _read_xlsx(data)
    else:
        rows = _read_csv(data)
    rows = [r for r in rows if any(c not in (None, "") for c in r)]
    if not rows:
        raise ImportFileError("ფაილი ცარიელია")
    headers = [str(h).strip() if h is not None else "" for h in rows[0]]
    width = len(headers)
    body = [list(r[:width]) + [None] * (width - len(r)) for r in rows[1:]]
    return headers, body


def _read_xlsx(data: bytes) -> list[list[Any]]:
    from openpyxl import load_workbook

    try:
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception as e:  # noqa: BLE001 - openpyxl raises many kinds
        raise ImportFileError(f"xlsx ვერ წავიკითხე: {e}") from e
    ws = wb.worksheets[0]
    return [list(r) for r in ws.iter_rows(values_only=True)]


def _read_csv(data: bytes) -> list[list[Any]]:
    for encoding in ("utf-8-sig", "utf-16"):
        try:
            text = data.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ImportFileError("csv უნდა იყოს UTF-8 კოდირებით")
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=";,\t")
        delimiter = dialect.delimiter
    except csv.Error:
        delimiter = ";" if text.count(";") >= text.count(",") else ","
    return [[c.strip() for c in row] for row in csv.reader(io.StringIO(text), delimiter=delimiter)]


# ---------------------------------------------------------------- column mapping

def _norm(s: str) -> str:
    s = re.sub(r"\(.*?\)|\[.*?\]", "", str(s))  # drop units: "გამოშვება (ტ)"
    return re.sub(r"\s+", " ", s).strip().lower()


def fallback_mapping(cfg: CompanyConfig, headers: list[str]) -> dict[str, str]:
    """Exact (case-insensitive, unit-stripped) match on field key or label, plus a date column."""
    by_name: dict[str, str] = {}
    for f in cfg.report_fields:
        by_name.setdefault(_norm(f.key), f.key)
        by_name.setdefault(_norm(f.label), f.key)
    for h in DATE_HEADERS:
        by_name.setdefault(_norm(h), DATE_KEY)
    return {h: by_name[_norm(h)] for h in headers if h and _norm(h) in by_name}


def _clean_mapping(cfg: CompanyConfig, headers: list[str], mapping: Any) -> dict[str, str]:
    """Keep only known headers -> known targets, first header wins per target."""
    if not isinstance(mapping, dict):
        return {}
    targets = {f.key for f in cfg.report_fields} | {DATE_KEY}
    out: dict[str, str] = {}
    for h in headers:
        key = mapping.get(h)
        if isinstance(key, str) and key in targets and key not in out.values():
            out[h] = key
    return out


def map_columns(cfg: CompanyConfig, headers: list[str], rows: list[list[Any]],
                record_schema: dict) -> tuple[dict[str, str], str]:
    """Returns (mapping, source) where source is 'ai' or 'fallback'."""
    sample = [[_jsonable(c) for c in r] for r in rows[:5]]
    try:
        from ai.importer import map_columns as ai_map

        mapping = _clean_mapping(cfg, headers, ai_map(headers, sample, record_schema))
        if mapping:
            # AI may skip obvious columns; fill those from exact matches
            for h, key in fallback_mapping(cfg, headers).items():
                if h not in mapping and key not in mapping.values():
                    mapping[h] = key
            return mapping, "ai"
    except Exception as e:  # noqa: BLE001 - missing module, no API key, bad JSON: all fall back
        log.warning("ai.importer.map_columns unavailable, using exact matches: %s", e)
    return fallback_mapping(cfg, headers), "fallback"


def _jsonable(v: Any) -> Any:
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    return v


# ---------------------------------------------------------------- rows -> records

def parse_date(v: Any) -> str | None:
    if isinstance(v, datetime):
        return v.date().isoformat()
    if isinstance(v, date):
        return v.isoformat()
    s = str(v).strip().split(" ")[0].split("T")[0]
    for f in DATE_FORMATS:
        try:
            return datetime.strptime(s, f).date().isoformat()
        except ValueError:
            continue
    return None


def import_rows(conn: sqlite3.Connection, cfg: CompanyConfig, filename: str, headers: list[str],
                rows: list[list[Any]], mapping: dict[str, str], mapping_source: str) -> ImportResult:
    col = {key: headers.index(h) for h, key in mapping.items()}
    imported, skipped, duplicates, errors = 0, 0, 0, []
    seen = _existing_keys(conn, cfg)
    for n, row in enumerate(rows, start=2):  # row 1 is the header
        values = {key: row[i] for key, i in col.items() if key != DATE_KEY and row[i] not in (None, "")}
        row_errors: list[FieldError] = []
        shift_date = date.today().isoformat()
        if DATE_KEY in col and row[col[DATE_KEY]] not in (None, ""):
            parsed = parse_date(row[col[DATE_KEY]])
            if parsed is None:
                row_errors.append(FieldError(key=DATE_KEY, error="bad date"))
            else:
                shift_date = parsed
        clean, field_errors = engine.validate_values(cfg, values)
        row_errors += field_errors
        if row_errors:
            skipped += 1
            if len(errors) < MAX_ERRORS:
                errors.append(ImportRowError(row=n, errors=row_errors))
            continue
        dedup_key = _record_key(shift_date, clean)
        if dedup_key in seen:
            duplicates += 1
            continue
        seen.add(dedup_key)
        cur = conn.execute(
            """INSERT INTO records (company_id, created_at, shift_date, source, author, raw_text, status, values_json)
               VALUES (?, ?, ?, 'import', NULL, ?, 'confirmed', ?)""",
            (cfg.id, db.now(), shift_date, filename, json.dumps(clean, ensure_ascii=False)),
        )
        engine.process_record(conn, cfg, cur.lastrowid, apply_stock=False)
        imported += 1
    return ImportResult(imported=imported, skipped=skipped, duplicates=duplicates, errors=errors,
                        mapping=mapping, mapping_source=mapping_source)


def _record_key(shift_date: str, values: dict[str, Any]) -> tuple[str, str]:
    # numbers as float: stored records may hold 0 where a parsed row holds 0.0
    norm = {k: float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else v
            for k, v in values.items() if v is not None}
    return shift_date, json.dumps(norm, sort_keys=True, ensure_ascii=False)


def _existing_keys(conn: sqlite3.Connection, cfg: CompanyConfig) -> set[tuple[str, str]]:
    """Date + values of every confirmed record, so re-importing a file (or our own CSV export) adds nothing."""
    rows = conn.execute(
        "SELECT shift_date, values_json FROM records WHERE company_id = ? AND status = 'confirmed'", (cfg.id,))
    return {_record_key(r["shift_date"], json.loads(r["values_json"])) for r in rows}
