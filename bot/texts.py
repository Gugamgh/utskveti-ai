"""Georgian message formatting. Keep every user-facing string here."""
from __future__ import annotations

from typing import Any

# WhatsApp has no slash commands, so these words act as commands (compared in lower case)
HELP_WORDS = {"დახმარება", "გამარჯობა", "help", "start", "hi"}
REPORT_WORDS = {"ანგარიში", "რეპორტი", "report"}
CANCEL_WORDS = {"გაუქმება", "cancel"}
FACTORY_WORDS = ("ქარხანა", "qarxana", "factory")  # „ქარხანა 2“ switches this phone to another factory
# mid-shift breakdown: a message starting with one of these, or saying a line stopped without quantities
INCIDENT_WORDS = ("ავარია", "avaria", "авария")
STOPPED_WORDS = ("გაჩერდა", "გაიჭედა", "gacherda", "gaicheda", "остановил", "встал")
LINE_STOPPED_WORDS = ("გაჩერდა", "gacherda", "остановилась", "остановился", "встал")  # say only that the line stopped
RESTART_WORDS = ("ჩაირთო", "ჩავრთეთ", "chairto", "chavrtet", "заработал", "запустил")

HELP = (
    "გამარჯობა! მე ვარ Uwyveta AI ბოტი.\n\n"
    "ცვლის ბოლოს შედეგი თავისუფლად მომწერეთ ან ხმოვანი გამოგზავნეთ, მაგალითად:\n"
    "„ხაზი 2, დღის ცვლა — 18 400 ცალი სნეკბარი, 38 კგ ბრაკი, ხაზი 45 წუთი გაჩერდა“\n\n"
    "ავარია შუა ცვლაში: „ავარია: ხაზი 2 გაჩერდა, შეფუთვის კვანძი გაიჭედა“ — დირექტორი მაშინვე იგებს.\n"
    "ხაზი რომ აამუშავებთ: „ჩაირთო“ — გაჩერების წუთები ცვლის ანგარიშში თვითონ ჩაიწერება.\n\n"
    "„ანგარიში“ — დღის ანგარიში\n„გაუქმება“ — მიმდინარე ჩანაწერის გაუქმება\n"
    "„ქარხანა“ — სხვა ქარხნის არჩევა (დემო)\n"
    "დირექტორს შეუძლია მონაცემებზე ნებისმიერი კითხვა დაწეროს (კითხვა „?“-ით დაასრულეთ)."
)
ASK_LINE = "რომელი ხაზი გაჩერდა? ({lines})"
NO_INCIDENT = "აქტიური ავარია არ არის — ყველა ხაზი მუშაობს."
FACTORY_SET = "✅ ახლა მუშაობთ: {name}"
FROM_INCIDENTS = "⏱ გაჩერება დღევანდელი ავარიებიდან თვითონ ჩაიწერა."
SAVED = "✅ შენახულია."
CANCELLED = "გაუქმებულია."
NO_DRAFT = "დასადასტურებელი ჩანაწერი არ არის. მომწერეთ ცვლის შედეგი."
EDIT_PROMPT = "დაწერეთ შესწორება (მაგ. „გამოშვება 415“)."
AI_ERROR = "ვერ გავიგე 😕 სცადეთ თავიდან ან უფრო მოკლედ დაწერეთ."
AI_LIMIT = "AI-ის დღიური ლიმიტი ამოიწურა. სცადეთ მოგვიანებით ან შეიყვანეთ ჩანაწერი ვებ პანელიდან."
UNSUPPORTED = "ამ ტიპის შეტყობინებას ვერ ვამუშავებ. მომწერეთ ტექსტი ან გამოგზავნეთ ხმოვანი."
ERROR = "შეცდომა მოხდა, სცადეთ თავიდან."
NOT_ALLOWED = "ეს ნომერი სისტემაში რეგისტრირებული არ არის. მიმართეთ წარმოების ხელმძღვანელს."


def _fmt(x: Any) -> str:
    if isinstance(x, (int, float)):
        s = f"{x:,.2f}".replace(",", " ").rstrip("0").rstrip(".")
        return s.replace(".", ",")
    return str(x)


def record_summary(values: dict, config: dict, warnings: list[dict] | None = None) -> str:
    """One line per filled field, ids shown as names; plausibility warnings on top."""
    names = {ref: {e["id"]: e["name"] for e in config[ref]} for ref in ("lines", "products", "shifts")}
    lines = []
    for f in config["report_fields"]:
        v = values.get(f["key"])
        if v in (None, ""):
            continue
        if f["type"] == "ref":
            v = names[f["ref"]].get(v, v)
        unit = f" {f['unit']}" if f.get("unit") else ""
        mark = " ⚠️" if any(w["key"] == f["key"] for w in warnings or []) else ""
        lines.append(f"• {f['label']}: {_fmt(v)}{unit}{mark}")
    head = ""
    if warnings:
        head = "⚠️ " + "\n⚠️ ".join(w["message"] for w in warnings) + "\nთუ სწორია, დაადასტურეთ; თუ არა — შეასწორეთ.\n\n"
    return head + "გთხოვთ შეამოწმოთ:\n" + "\n".join(lines)


def _hhmm(iso: str) -> str:
    return iso[11:16] if iso and len(iso) >= 16 else ""


def incident_opened(inc: dict, director: bool = False) -> str:
    """Reply to the worker who reported the breakdown (with the ₾ rate when the director is the same phone)."""
    out = [f"🔴 ავარია დაფიქსირდა · {inc['line_name']} · {_hhmm(inc['started_at'])}"]
    if director and inc["cost_per_hour_gel"]:
        out.append(f"ყოველი წუთი ≈ {_fmt(round(inc['cost_per_hour_gel'] / 60))} ₾")
    out.append("ხაზი რომ ჩაირთვება, მომწერეთ „ჩაირთო“.")
    return "\n".join(out)


def incident_alert(inc: dict) -> str:
    """Instant message to the director."""
    reason = f"\nმიზეზი: {inc['reason']}" if inc.get("reason") else ""
    rate = f"\nყოველი წუთი ≈ {_fmt(round(inc['cost_per_hour_gel'] / 60))} ₾" if inc["cost_per_hour_gel"] else ""
    who = f" · {inc['reported_by']}" if inc.get("reported_by") else ""
    return f"🔴 ავარია · {inc['line_name']} გაჩერდა · {_hhmm(inc['started_at'])}{who}{reason}{rate}"


def incident_closed(inc: dict, for_director: bool = False) -> str:
    loss = f" · ზარალი {_fmt(round(inc['loss_gel']))} ₾" if inc["loss_gel"] else ""
    line = f"✅ ჩაირთო · {inc['line_name']} · გაჩერება {_fmt(round(inc['duration_min']))} წთ{loss}"
    return line if for_director else line + "\nწუთები ცვლის ანგარიშში თვითონ ჩაიწერება."


def factory_list(companies: list[dict], current: str) -> str:
    rows = [f"{i}. {c['name']}" + (" ← ახლა" if c["id"] == current else "") for i, c in enumerate(companies, 1)]
    return "ქარხნები:\n" + "\n".join(rows) + "\n\nასარჩევად მომწერეთ, მაგ.: „ქარხანა 2“"


def alert(a: dict) -> str:
    if a["kind"] == "mismatch":  # meter / mass balance vs operator
        return f"🔍 {a['message']}"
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
