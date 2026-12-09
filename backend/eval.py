import json
import re
import time
from collections import defaultdict
from pathlib import Path

from agent import load_agent_model, run_agent

_NUM_RE = re.compile(r"-?\d+(?:\.\d+)?")
_OBS_RE = re.compile(r"<obs>(.*?)</obs>")


def extract_tool_name(call_str: str) -> str:
    return call_str.split("(", 1)[0].strip().lower()


def normalize_call(call_str: str) -> str:
    return re.sub(r"\s+", "", call_str).lower()


def answer_matches(pred_answer: str, row: dict) -> bool:
    pred_clean = " ".join(pred_answer.lower().split())
    if not pred_clean:
        return False
    if row["category"] == "no_tool":
        return pred_clean == " ".join(row["expected_answer"].lower().split())

    obs_list = _OBS_RE.findall(row["text"])
    target_text = obs_list[-1] if obs_list else row["expected_answer"]
    target_nums = [float(n) for n in _NUM_RE.findall(target_text)]
    pred_nums = [float(n) for n in _NUM_RE.findall(pred_answer)]

    if not target_nums or len(pred_nums) < len(target_nums):
        return False
    # Check strictly against the final result number(s) at the end of the answer
    tail_preds = pred_nums[-len(target_nums):]
    return all(abs(p - t) <= 1e-2 for p, t in zip(tail_preds, target_nums))


def evaluate_test_set(
    test_path=Path("data/test.jsonl"),
    report_path=Path("artifacts/eval_report.json"),
):
    model, tokenizer, device = load_agent_model()
    rows = [json.loads(line) for line in Path(test_path).open("r", encoding="utf-8")]
    t0 = time.time()

    by_cat = defaultdict(lambda: {"count": 0, "tool_ok": 0, "call_ok": 0, "ans_ok": 0})
    total_pred_calls, valid_pred_calls, failures = 0, 0, []

    for i, row in enumerate(rows, 1):
        res = run_agent(model, tokenizer, row["prompt"], device=device)
        pred_calls = [s["call"] for s in res["steps"]]
        exp_calls = row["expected_calls"]

        tool_ok = [extract_tool_name(c) for c in pred_calls] == [extract_tool_name(c) for c in exp_calls]
        call_ok = [normalize_call(c) for c in pred_calls] == [normalize_call(c) for c in exp_calls]
        ans_ok = answer_matches(res["final_answer"], row)

        total_pred_calls += len(res["steps"])
        valid_pred_calls += sum(1 for s in res["steps"] if s["ok"])

        b = by_cat[row["category"]]
        b["count"] += 1
        b["tool_ok"] += int(tool_ok)
        b["call_ok"] += int(call_ok)
        b["ans_ok"] += int(ans_ok)

        if not ans_ok and len(failures) < 10:
            failures.append({
                "category": row["category"], "prompt": row["prompt"],
                "expected_calls": exp_calls, "predicted_calls": pred_calls,
                "expected_answer": row["expected_answer"], "predicted_answer": res["final_answer"],
            })

        if i % 500 == 0 or i == len(rows):
            print(f"Evaluated {i:4d}/{len(rows)} rows ({time.time() - t0:.1f}s)...", flush=True)

    n = len(rows)
    pct = lambda num, den: round(100.0 * num / max(1, den), 2)

    report = {
        "total_samples": n,
        "overall": {
            "tool_selection_acc": pct(sum(b["tool_ok"] for b in by_cat.values()), n),
            "exact_call_acc": pct(sum(b["call_ok"] for b in by_cat.values()), n),
            "syntax_validity": pct(valid_pred_calls, total_pred_calls),
            "answer_acc": pct(sum(b["ans_ok"] for b in by_cat.values()), n),
        },
        "by_category": {
            cat: {
                "count": b["count"],
                "tool_selection_acc": pct(b["tool_ok"], b["count"]),
                "exact_call_acc": pct(b["call_ok"], b["count"]),
                "answer_acc": pct(b["ans_ok"], b["count"]),
            }
            for cat, b in sorted(by_cat.items())
        },
        "sample_failures": failures,
    }
    Path(report_path).write_text(json.dumps(report, indent=2), encoding="utf-8")

    print("\n=== v2 (11.5M) OVERALL UNSEEN TEST RESULTS ===")
    for k, v in report["overall"].items():
        print(f"  {k:<20}: {v:6.2f}%")

    print("\n=== BREAKDOWN BY CATEGORY ===")
    print(f"  {'Category':<18} | {'N':>4} | {'Tool%':>7} | {'Call%':>7} | {'Ans%':>7}")
    print("  " + "-" * 53)
    for cat, m in report["by_category"].items():
        print(f"  {cat:<18} | {m['count']:>4} | {m['tool_selection_acc']:>6.2f}% | {m['exact_call_acc']:>6.2f}% | {m['answer_acc']:>6.2f}%")

    if failures:
        print(f"\n=== SAMPLE FAILURES ({len(failures)}) ===")
        for f in failures[:5]:
            print(f"  [{f['category']}] {f['prompt']}")
            print(f"    Exp: {f['expected_calls']} | Got: {f['predicted_calls']} | Ans: {f['predicted_answer']}")


if __name__ == "__main__":
    evaluate_test_set()
