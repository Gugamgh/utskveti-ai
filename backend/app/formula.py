"""Safe arithmetic for metric formulas: numbers, field keys, + - * / ( ). No eval()."""
from __future__ import annotations

import ast
import operator

_BIN = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv}
_UNARY = {ast.USub: operator.neg, ast.UAdd: operator.pos}


class FormulaError(ValueError):
    pass


def names_in(formula: str) -> set[str]:
    tree = _parse(formula)
    return {n.id for n in ast.walk(tree) if isinstance(n, ast.Name)}


def evaluate(formula: str, values: dict[str, float]) -> float | None:
    """Returns None when a used value is missing or a division by zero happens."""
    try:
        return float(_eval(_parse(formula).body, values))
    except (KeyError, ZeroDivisionError, TypeError):
        return None


def _parse(formula: str) -> ast.Expression:
    try:
        tree = ast.parse(formula, mode="eval")
    except SyntaxError as e:
        raise FormulaError(f"bad formula {formula!r}: {e.msg}") from e
    for node in ast.walk(tree):
        if not isinstance(node, (ast.Expression, ast.BinOp, ast.UnaryOp, ast.Constant, ast.Name, ast.Load,
                                 *_BIN, *_UNARY)):
            raise FormulaError(f"not allowed in formula: {type(node).__name__}")
    return tree


def _eval(node: ast.AST, values: dict[str, float]) -> float:
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.Name):
        v = values[node.id]
        if v is None:
            raise KeyError(node.id)
        return float(v)
    if isinstance(node, ast.BinOp):
        return _BIN[type(node.op)](_eval(node.left, values), _eval(node.right, values))
    if isinstance(node, ast.UnaryOp):
        return _UNARY[type(node.op)](_eval(node.operand, values))
    raise FormulaError(f"not allowed in formula: {type(node).__name__}")
