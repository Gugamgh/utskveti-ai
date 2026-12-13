"""Director's questions in Georgian. Gemini may only call the fixed analytics functions,
so every number in the answer comes from the database."""
from __future__ import annotations

import json
from typing import Any, Callable

from .gemini import AIUnavailable, generate_with_tools

SYSTEM = """შენ ხარ ქარხნის დირექტორის ანალიტიკოსი ასისტენტი. პასუხობ ქართულად, მოკლედ (2-5 წინადადება).

წესები:
- ნებისმიერი რიცხვი აიღე მხოლოდ ხელსაწყოების (ფუნქციების) პასუხიდან. რიცხვს თავად არ იგონებ და არ ამრგვალებ ზედმეტად.
- თანხები ლარშია (₾). თარიღები YYYY-MM-DD.
- თუ მონაცემი არ გაქვს, თქვი პირდაპირ, რომ სისტემაში ეს მონაცემი არ არის.
- ბოლოს, თუ შესაძლებელია, ერთი პრაქტიკული რეკომენდაცია.
- წერე უბრალო ტექსტით: Markdown (**, #, სიები) არ გამოიყენო. რიცხვები: 5 757,96 ₾.

ქარხნის აღწერა:
{factory}
"""


def _factory_summary(cfg) -> str:
    return json.dumps({
        "name": cfg.name,
        "lines": {e.id: e.name for e in cfg.lines},
        "products": {e.id: e.name for e in cfg.products},
        "shifts": {e.id: e.name for e in cfg.shifts},
        "metrics": {m.id: f"{m.label} ({m.unit})" for m in cfg.metrics},
        "norms": [n.model_dump(exclude_none=True) for n in cfg.norms],
        "materials": {m.id: m.name for m in cfg.materials},
    }, ensure_ascii=False)


def bind_tools(conn, cfg, analytics: dict[str, Callable]) -> list[Callable]:
    """Wrap the backend's analytics registry as plain typed functions Gemini can call."""

    def losses_by(group_by: str = "line", days: int = 14) -> list:
        """ნორმიდან გადახრით დაკარგული თანხა (₾). group_by: line | product | shift | metric | date. days: ბოლო რამდენი დღე."""
        return analytics["losses_by"](conn, cfg, group_by=group_by, days=days)

    def metric_trend(metric: str, days: int = 14, line: str = "") -> dict:
        """მეტრიკის დღიური საშუალო და ნორმა. metric: მეტრიკის id. line: დანადგარის id ან ცარიელი ყველასთვის."""
        return analytics["metric_trend"](conn, cfg, metric=metric, days=days, line=line or None)

    def downtime_reasons(days: int = 14) -> list:
        """გაჩერების საათები მიზეზების მიხედვით ბოლო `days` დღეში."""
        return analytics["downtime_reasons"](conn, cfg, days=days)

    def stock_status() -> list:
        """მასალების მიმდინარე ნაშთი და მინიმალური ზღვარი."""
        return analytics["stock_status"](conn, cfg)

    def daily_summary(day: str = "") -> dict:
        """ერთი დღის შეჯამება: გამოშვება, დანაკარგი ₾, გაფრთხილებები. day: YYYY-MM-DD ან ცარიელი დღევანდელისთვის."""
        return analytics["daily_summary"](conn, cfg, day=day or None)

    def orders_status() -> list:
        """შეკვეთები: კლიენტი, პროდუქტი, რაოდენობა, ვადა, დამზადებული რაოდენობა, პროგრესი % და სტატუსი
        (open | in_progress | done | late). „რომელი შეკვეთა აგვიანებს?“-სთვის."""
        return analytics["orders_status"](conn, cfg)

    tools = [losses_by, metric_trend, downtime_reasons, stock_status, daily_summary]
    return tools + [orders_status] if "orders_status" in analytics else tools


def answer(question: str, cfg, *, tools: list[Callable]) -> dict[str, Any]:
    try:
        text, calls = generate_with_tools(question, system=SYSTEM.format(factory=_factory_summary(cfg)), tools=tools)
    except AIUnavailable as e:
        return {"answer": f"AI ჯერ არ არის ჩართული: {e}", "tool_calls": []}
    except Exception as e:  # network / quota / model errors must not crash the API
        return {"answer": f"AI-მ ვერ უპასუხა, სცადეთ თავიდან. ({type(e).__name__})", "tool_calls": []}
    return {"answer": text.strip(), "tool_calls": calls}
