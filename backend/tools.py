import ast
import json
import operator
import statistics
from pathlib import Path

ASSET_PRICES = json.loads(Path("artifacts/asset_prices.json").read_text(encoding="utf-8"))

_BIN_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Pow: operator.pow,
}
_UNARY_OPS = {ast.UAdd: operator.pos, ast.USub: operator.neg}


def _eval_ast(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return float(node.value)
    if isinstance(node, ast.BinOp) and type(node.op) in _BIN_OPS:
        return _BIN_OPS[type(node.op)](_eval_ast(node.left), _eval_ast(node.right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return _UNARY_OPS[type(node.op)](_eval_ast(node.operand))
    raise ValueError(f"Unsupported math node: {type(node).__name__}")


def calc(expr: str) -> str:
    tree = ast.parse(expr.strip(), mode="eval")
    val = _eval_ast(tree.body)
    if abs(val - round(val)) < 1e-9:
        return str(int(round(val)))
    return f"{val:.2f}".rstrip("0").rstrip(".")


def compound_interest(principal: float, rate_pct: float, years: float) -> str:
    val = principal * ((1.0 + rate_pct / 100.0) ** years)
    return f"{val:.2f}"


def pct_change(old_val: float, new_val: float) -> str:
    val = ((new_val - old_val) / old_val) * 100.0
    return f"{val:.2f}%"


def lookup_price(ticker: str) -> str:
    key = ticker.strip().upper()
    if key not in ASSET_PRICES:
        raise ValueError(f"Unknown ticker: {key}")
    return ASSET_PRICES[key]


def stats(*nums: float) -> str:
    m = statistics.mean(nums)
    med = statistics.median(nums)
    sd = statistics.pstdev(nums)
    return f"mean={m:.2f}, median={med:.2f}, std={sd:.2f}"
import re

_CALL_PATTERN = re.compile(r"^\s*([a-z_]+)\((.*)\)\s*$")


def execute_tool_call(call_str: str):
    match = _CALL_PATTERN.match(call_str.strip())
    if not match:
        return False, f"Invalid call syntax: {call_str}"

    name, raw_args = match.group(1), match.group(2).strip()

    try:
        if name == "calc":
            return True, calc(raw_args)

        if name == "lookup_price":
            return True, lookup_price(raw_args.strip("'\" "))

        nums = [float(a.strip()) for a in raw_args.split(",") if a.strip()]

        if name == "compound_interest" and len(nums) == 3:
            return True, compound_interest(*nums)
        if name == "pct_change" and len(nums) == 2:
            return True, pct_change(*nums)
        if name == "stats" and len(nums) >= 1:
            return True, stats(*nums)

        return False, f"Unknown tool or wrong arg count: {name}({raw_args})"
    except Exception as exc:
        return False, f"Tool error: {exc}"
