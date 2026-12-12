"""Georgian message formatting. Keep every user-facing string here."""
from __future__ import annotations

from typing import Any

START = (
    "გამარჯობა! მე ვარ U-TSKVETA ბოტი.\n\n"
    "ცვლის შედეგი თავისუფლად მომწერეთ, მაგალითად:\n"
    "„წისქვილი 2, ღამის ცვლა, 410 ტ M500, 1 სთ გაჩერება ლენტის გამო, 14 200 კვტსთ“\n\n"
    "/report — დღის ანგარიში\n/ask კითხვა — კითხვა მონაცემებზე\n/myid — თქვენი chat id"
)
SAVED = "✅ შენახულია."
CANCELLED = "გაუქმებულია."
EDIT_PROMPT = "დაწერეთ შესწორება (მაგ. „გამოშვება 415“)."
AI_ERROR = "ვერ გავიგე 😕 სცადეთ თავიდან ან უფრო მოკლედ დაწერეთ."


def _fmt(x: Any) -> str:
    if isinstance(x, (int, float)):
        s = f"{x:,.2f}".replace(",", " ").rstrip("0").rstrip(".")
        return s.replace(".", ",")
    return str(x)


def record_summary(values: dict, config: dict) -> str:
    """One line per filled field, ids shown as names."""
    names = {ref: {e["id"]: e["name"] for e in config[ref]} for ref in ("lines", "products", "shifts")}
    lines = []
    for f in config["report_fields"]:
        v = values.get(f["key"])
        if v in (None, ""):
            continue
        if f["type"] == "ref":
            v = names[f["ref"]].get(v, v)
        unit = f" {f['unit']}" if f.get("unit") else ""
        lines.append(f"• {f['label']}: {_fmt(v)}{unit}")
    return "გთხოვთ შეამოწმოთ:\n" + "\n".join(lines)


def alert(a: dict) -> str:
    icon = "🔴" if a["severity"] == "critical" else "🟠"
    return f"{icon} {a['message']}"


def purchase_request(pr: dict) -> str:
    return f"🧾 შესყიდვის მოთხოვნა #{pr['id']}: {pr['material_name']} — {_fmt(pr['qty'])} {pr['unit']}"


def daily_report(r: dict) -> str:
    out = [f"📊 {r['company']} · {r['date']}", f"ჩანაწერები: {r['records']}"]
    for o in r["output"]:
        out.append(f"• {o['product']}: {_fmt(o['qty'])} {o['unit']}")
    out.append(f"გაჩერება: {_fmt(r['downtime_hours'])} სთ")
    out.append(f"ნორმიდან გადახრა: {_fmt(r['impact_gel_total'])} ₾")
    for a in r["alerts"][:5]:
        out.append(alert(a))
    for s in r["stock_below_min"]:
        out.append(f"📦 {s['name']}: {_fmt(s['qty'])} {s['unit']} (ზღვარი {_fmt(s['stock_min'])})")
    return "\n".join(out)
