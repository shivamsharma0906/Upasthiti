from __future__ import annotations

import ast
import math
import operator
import re
from dataclasses import dataclass
from typing import Optional

# Keywords indicating an academic/institutional query rather than standalone arithmetic
_ACADEMIC_GUARD_WORDS = {
    "attendance",
    "attend",
    "miss",
    "bunk",
    "chutti",
    "absent",
    "present",
    "lecture",
    "lectures",
    "class",
    "classes",
    "timetable",
    "schedule",
    "subject",
    "subjects",
    "syllabus",
    "exam",
    "exams",
    "marks",
    "cgpa",
    "sgpa",
    "gpa",
    "grade",
    "grades",
    "assignment",
    "assignments",
    "quiz",
    "notes",
    "document",
    "pdf",
    "deadlock",
    "fcfs",
    "sjf",
    "round robin",
    "normalization",
    "semester",
}

_BIN_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}

_UNARY_OPS = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}

MAX_EXPR_LEN = 160
MAX_AST_DEPTH = 14
MAX_ABS_VALUE = 1e15


@dataclass
class MathEvaluationResult:
    expression: str
    value: float
    formatted_value: str
    explanation: str


def _format_number(val: float) -> str:
    if abs(val - round(val)) < 1e-9:
        return str(int(round(val)))
    return f"{val:.6f}".rstrip("0").rstrip(".")


def _ast_depth(node: ast.AST, depth: int = 1) -> int:
    if depth > MAX_AST_DEPTH:
        return depth
    children = list(ast.iter_child_nodes(node))
    if not children:
        return depth
    return max(_ast_depth(c, depth + 1) for c in children)


def _eval_node(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_node(node.body)

    if isinstance(node, ast.Constant):
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise ValueError("Unsupported constant in arithmetic expression.")
        val = float(node.value)
        if not math.isfinite(val) or abs(val) > MAX_ABS_VALUE:
            raise ValueError("Numeric value exceeds safe computation bounds.")
        return val

    if isinstance(node, ast.UnaryOp):
        op_fn = _UNARY_OPS.get(type(node.op))
        if op_fn is None:
            raise ValueError("Unsupported unary operator.")
        return float(op_fn(_eval_node(node.operand)))

    if isinstance(node, ast.BinOp):
        op_fn = _BIN_OPS.get(type(node.op))
        if op_fn is None:
            raise ValueError("Unsupported binary operator.")
        left = _eval_node(node.left)
        right = _eval_node(node.right)
        if isinstance(node.op, ast.Div) and abs(right) < 1e-12:
            raise ZeroDivisionError("Division by zero is undefined.")
        if isinstance(node.op, ast.Mod) and abs(right) < 1e-12:
            raise ZeroDivisionError("Modulo by zero is undefined.")
        if isinstance(node.op, ast.Pow):
            if abs(right) > 20 or (abs(left) > 1000 and abs(right) > 6):
                raise ValueError("Exponent exceeds safe bounds.")
        res = float(op_fn(left, right))
        if not math.isfinite(res) or abs(res) > MAX_ABS_VALUE:
            raise ValueError("Calculation result exceeds safe computation bounds.")
        return res

    if isinstance(node, ast.Call):
        if isinstance(node.func, ast.Name) and node.func.id == "sqrt" and len(node.args) == 1 and not node.keywords:
            arg = _eval_node(node.args[0])
            if arg < 0:
                raise ValueError("Square root of a negative number is not a real number.")
            return math.sqrt(arg)
        raise ValueError("Only sqrt(x) function calls are permitted.")

    raise ValueError("Disallowed syntax in arithmetic expression.")


def safe_eval_expression(expr: str) -> MathEvaluationResult:
    cleaned = expr.strip()
    if not cleaned or len(cleaned) > MAX_EXPR_LEN:
        raise ValueError("Expression is empty or too long.")
    if not re.fullmatch(r"[0-9\.\+\-\*\/\^\(\)\s%a-zA-Z,]+", cleaned):
        raise ValueError("Expression contains invalid characters.")

    normalized = cleaned.replace("^", "**")
    tree = ast.parse(normalized, mode="eval")
    if _ast_depth(tree) > MAX_AST_DEPTH:
        raise ValueError("Expression nesting exceeds safe limits.")

    val = _eval_node(tree)
    formatted = _format_number(val)
    return MathEvaluationResult(
        expression=cleaned,
        value=val,
        formatted_value=formatted,
        explanation=f"`{cleaned}` = **{formatted}**",
    )


def _has_academic_guard(ql: str) -> bool:
    tokens = set(re.findall(r"[a-zA-Z]+", ql))
    return bool(tokens & _ACADEMIC_GUARD_WORDS)


def try_parse_and_evaluate_math(query: str) -> tuple[bool, Optional[MathEvaluationResult], Optional[str]]:
    """
    Detect standalone arithmetic or natural-language math/percentage questions (English/Hindi/Hinglish)
    and evaluate safely without calling RAG or an LLM.

    Returns:
      (is_math_intent, result_or_none, error_message_or_none)
    """
    q = query.strip()
    if not q or len(q) > 240:
        return False, None, None

    ql = q.lower()
    if _has_academic_guard(ql):
        return False, None, None

    # 1) Hinglish percentage pattern: "100 ka 15 percent kitna hai" / "1000 ka 15%"
    m_hinglish_pct = re.search(
        r"(-?\d+(?:\.\d+)?)\s*ka\s*(-?\d+(?:\.\d+)?)\s*(?:%|percent|pratishat)",
        ql,
    )
    if m_hinglish_pct:
        base = float(m_hinglish_pct.group(1))
        pct = float(m_hinglish_pct.group(2))
        expr = f"({pct} / 100) * {base}"
        try:
            res = safe_eval_expression(expr)
            res.explanation = f"`{pct:g}%` of `{base:g}` = **({pct:g} / 100) × {base:g}** = **{res.formatted_value}**"
            return True, res, None
        except Exception as exc:
            return True, None, str(exc)

    # 2) English percentage pattern: "Calculate 20 percent of 500" / "15% of 1000"
    m_en_pct = re.search(
        r"(-?\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:of)\s*(-?\d+(?:\.\d+)?)",
        ql,
    )
    if m_en_pct:
        pct = float(m_en_pct.group(1))
        base = float(m_en_pct.group(2))
        expr = f"({pct} / 100) * {base}"
        try:
            res = safe_eval_expression(expr)
            res.explanation = f"`{pct:g}%` of `{base:g}` = **({pct:g} / 100) × {base:g}** = **{res.formatted_value}**"
            return True, res, None
        except Exception as exc:
            return True, None, str(exc)

    # 3) Square root phrase: "square root of 144" / "sqrt(144)" / "sqrt 144"
    m_sqrt = re.search(r"(?:square\s+root\s+of|under\s+root\s+of|vargmul\s+of)\s+(-?\d+(?:\.\d+)?)", ql)
    if m_sqrt:
        num_str = m_sqrt.group(1)
        try:
            res = safe_eval_expression(f"sqrt({num_str})")
            res.explanation = f"`sqrt({num_str})` = **{res.formatted_value}**"
            return True, res, None
        except Exception as exc:
            return True, None, str(exc)

    # 4) Strip common natural-language wrappers cleanly and test arithmetic AST
    stripped = ql
    for prefix in (
        "what is the value of",
        "what is",
        "whats",
        "what's",
        "calculate",
        "compute",
        "evaluate",
        "solve",
        "find the value of",
        "find",
        "kitna hoga",
        "kitna hai",
    ):
        stripped = re.sub(rf"\b{re.escape(prefix)}\b", " ", stripped)

    for suffix in ("kitna hai", "kitna hoga", "batao", "please"):
        stripped = re.sub(rf"\b{re.escape(suffix)}\b", " ", stripped)

    # Normalize English operator words only when numbers are adjacent
    stripped = re.sub(r"(\d)\s+plus\s+(\d)", r"\1 + \2", stripped)
    stripped = re.sub(r"(\d)\s+minus\s+(\d)", r"\1 - \2", stripped)
    stripped = re.sub(r"(\d)\s+(?:times|multiplied by|into)\s+(\d)", r"\1 * \2", stripped)
    stripped = re.sub(r"(\d)\s+divided by\s+(\d)", r"\1 / \2", stripped)
    stripped = stripped.replace("×", "*").replace("÷", "/")
    candidate = stripped.strip(" ?!.,:")

    # Must contain at least one digit and one math operator or sqrt call
    has_operator = bool(re.search(r"[\+\-\*/\^]|sqrt\(", candidate))
    has_digit = bool(re.search(r"\d", candidate))
    if not (has_operator and has_digit):
        return False, None, None

    # Ensure no leftover alphabetic words besides sqrt remain
    alpha_words = re.findall(r"[a-zA-Z]+", candidate)
    if any(w != "sqrt" for w in alpha_words):
        return False, None, None

    try:
        res = safe_eval_expression(candidate)
        return True, res, None
    except ZeroDivisionError:
        return True, None, "Cannot divide by zero (`0` divisor is undefined)."
    except Exception as exc:
        return True, None, f"Could not evaluate expression safely: {exc}"
