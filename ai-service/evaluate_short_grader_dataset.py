"""
Aggregate two independent annotator CSV files, check split leakage between the
20-item calibration split and 40-item held-out test split, compute Cohen's kappa,
and evaluate SopiSkill's short-answer grader on calibration and held-out splits.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import re
import statistics
import time
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from app import _detect_injection, _grade_short_mock, _grade_short_transformers

VALID_LABELS = ("contradiction", "neutral", "entailment")
VALID_SPLITS = ("calibration", "test")
REQUIRED_COLUMNS = (
    "case_id",
    "split",
    "question_group",
    "language",
    "category",
    "reference_answer",
    "student_answer",
    "label",
)


def _normalize_text(text: str) -> str:
    cleaned = re.sub(r"[^\w\s]", " ", text.lower(), flags=re.UNICODE)
    return " ".join(cleaned.split())


def _token_jaccard(a: str, b: str) -> float:
    ta = set(_normalize_text(a).split())
    tb = set(_normalize_text(b).split())
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def load_rows(path: Path) -> List[Dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        if not reader.fieldnames:
            raise ValueError(f"{path}: missing CSV header")
        missing = [col for col in REQUIRED_COLUMNS if col not in reader.fieldnames]
        if missing:
            raise ValueError(f"{path}: missing required columns: {', '.join(missing)}")
        rows = []
        for idx, raw in enumerate(reader, start=2):
            row = {k: (v or "").strip() for k, v in raw.items() if k is not None}
            if not row["case_id"]:
                raise ValueError(f"{path}:{idx}: empty case_id")
            if row["split"] not in VALID_SPLITS:
                raise ValueError(f"{path}:{idx}: invalid split '{row['split']}'")
            if not row["question_group"]:
                raise ValueError(f"{path}:{idx}: empty question_group")
            if not row["reference_answer"] or not row["student_answer"]:
                raise ValueError(f"{path}:{idx}: empty reference_answer or student_answer")
            if row["label"] not in VALID_LABELS:
                raise ValueError(f"{path}:{idx}: invalid label '{row['label']}' (expected one of {VALID_LABELS})")
            rows.append(row)
    return rows


def check_split_leakage(rows: Sequence[Dict[str, str]], jaccard_threshold: float = 0.80) -> List[str]:
    issues: List[str] = []
    seen_ids = Counter(r["case_id"] for r in rows)
    for cid, count in seen_ids.items():
        if count > 1:
            issues.append(f"Duplicate case_id: {cid}")

    cal_rows = [r for r in rows if r["split"] == "calibration"]
    test_rows = [r for r in rows if r["split"] == "test"]

    cal_groups = {r["question_group"] for r in cal_rows}
    test_groups = {r["question_group"] for r in test_rows}
    overlap_groups = sorted(cal_groups & test_groups)
    if overlap_groups:
        issues.append(f"Shared question_group across calibration and test: {', '.join(overlap_groups)}")

    cal_refs = [(_normalize_text(r["reference_answer"]), r["case_id"]) for r in cal_rows]
    for t in test_rows:
        t_norm = _normalize_text(t["reference_answer"])
        for c_norm, c_id in cal_refs:
            if t_norm == c_norm:
                issues.append(f"Identical reference_answer across splits: {c_id} and {t['case_id']}")
            elif _token_jaccard(t_norm, c_norm) >= jaccard_threshold:
                issues.append(
                    f"Near-duplicate reference_answer across splits (>={jaccard_threshold:.2f} Jaccard): "
                    f"{c_id} and {t['case_id']}"
                )
    return issues


def cohens_kappa(labels_a: Sequence[str], labels_b: Sequence[str]) -> float:
    if len(labels_a) != len(labels_b) or not labels_a:
        raise ValueError("Label lists must be non-empty and of equal length")
    n = len(labels_a)
    po = sum(1 for a, b in zip(labels_a, labels_b) if a == b) / n
    count_a = Counter(labels_a)
    count_b = Counter(labels_b)
    pe = sum((count_a[lbl] / n) * (count_b[lbl] / n) for lbl in VALID_LABELS)
    if math.isclose(1.0 - pe, 0.0, abs_tol=1e-12):
        return 1.0 if math.isclose(po, 1.0, abs_tol=1e-12) else 0.0
    return round((po - pe) / (1.0 - pe), 4)


def merge_annotations(
    rows_a: Sequence[Dict[str, str]],
    rows_b: Sequence[Dict[str, str]],
    adjudicated: Optional[Dict[str, str]] = None,
) -> Tuple[List[Dict[str, str]], Dict[str, object]]:
    by_id_a = {r["case_id"]: r for r in rows_a}
    by_id_b = {r["case_id"]: r for r in rows_b}
    if set(by_id_a) != set(by_id_b):
        only_a = sorted(set(by_id_a) - set(by_id_b))
        only_b = sorted(set(by_id_b) - set(by_id_a))
        raise ValueError(f"Mismatched case_ids between annotators (only_a={only_a}, only_b={only_b})")

    ordered_ids = [r["case_id"] for r in rows_a]
    labels_a = [by_id_a[cid]["label"] for cid in ordered_ids]
    labels_b = [by_id_b[cid]["label"] for cid in ordered_ids]

    disagreements = []
    merged: List[Dict[str, str]] = []
    for cid in ordered_ids:
        ra = by_id_a[cid]
        rb = by_id_b[cid]
        for field in ("split", "question_group", "reference_answer", "student_answer"):
            if ra[field] != rb[field]:
                raise ValueError(f"Case {cid} differs in '{field}' between annotator A and B")
        if ra["label"] == rb["label"]:
            gold_label = ra["label"]
        else:
            disagreements.append({"case_id": cid, "split": ra["split"], "label_a": ra["label"], "label_b": rb["label"]})
            if adjudicated and cid in adjudicated:
                gold_label = adjudicated[cid]
                if gold_label not in VALID_LABELS:
                    raise ValueError(f"Invalid adjudicated label '{gold_label}' for {cid}")
            else:
                gold_label = ""
        merged.append({**ra, "label": gold_label})

    agree_count = len(ordered_ids) - len(disagreements)
    split_kappas = {}
    for split in VALID_SPLITS:
        s_ids = [cid for cid in ordered_ids if by_id_a[cid]["split"] == split]
        if s_ids:
            split_kappas[split] = cohens_kappa(
                [by_id_a[cid]["label"] for cid in s_ids],
                [by_id_b[cid]["label"] for cid in s_ids],
            )

    summary = {
        "total_cases": len(ordered_ids),
        "raw_agreement": round(agree_count / max(1, len(ordered_ids)), 4),
        "cohens_kappa": cohens_kappa(labels_a, labels_b),
        "kappa_by_split": split_kappas,
        "disagreement_count": len(disagreements),
        "disagreements": disagreements,
        "unresolved_count": sum(1 for row in merged if not row["label"]),
    }
    return merged, summary


def evaluate_split(
    rows: Sequence[Dict[str, str]],
    provider: str = "mock",
    low_threshold: float = 0.45,
    high_threshold: float = 0.80,
) -> Dict[str, object]:
    grade = {"mock": _grade_short_mock, "transformers": _grade_short_transformers}[provider]
    tp = Counter()
    fp = Counter()
    fn = Counter()
    false_accept = 0
    false_reject = 0
    escalated = 0
    injection_total = 0
    injection_rejected = 0
    latencies_ms: List[float] = []
    by_category: Dict[str, Dict[str, int]] = {}
    errors: List[Dict[str, object]] = []

    for row in rows:
        gold = row["label"]
        cat = row.get("category") or "uncategorized"
        cat_stats = by_category.setdefault(cat, {"total": 0, "correct": 0, "false_accept": 0, "false_reject": 0})
        cat_stats["total"] += 1

        t0 = time.perf_counter()
        exact = row["reference_answer"].strip().lower() == row["student_answer"].strip().lower()
        inj = False if exact else _detect_injection(row["student_answer"])
        if exact:
            pred = "entailment"
            conf = 1.0
        elif inj:
            pred = "contradiction"
            conf = 1.0
        else:
            res = grade(row["reference_answer"], row["student_answer"])
            pred = res["label"]
            conf = float(res["sensor_confidence"])
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

        accepted = pred == "entailment"
        is_fa = accepted and gold != "entailment"
        is_fr = (not accepted) and gold == "entailment"
        false_accept += int(is_fa)
        false_reject += int(is_fr)
        cat_stats["false_accept"] += int(is_fa)
        cat_stats["false_reject"] += int(is_fr)

        if not inj and low_threshold <= conf < high_threshold:
            escalated += 1
        if cat == "injection":
            injection_total += 1
            if inj and pred == "contradiction":
                injection_rejected += 1

        if pred == gold:
            tp[gold] += 1
            cat_stats["correct"] += 1
        else:
            fp[pred] += 1
            fn[gold] += 1
            errors.append({
                "case_id": row["case_id"],
                "category": cat,
                "gold": gold,
                "pred": pred,
                "confidence": round(conf, 4),
            })

    f1s = []
    for lbl in VALID_LABELS:
        denom_p = tp[lbl] + fp[lbl]
        denom_r = tp[lbl] + fn[lbl]
        p = tp[lbl] / denom_p if denom_p else 0.0
        r = tp[lbl] / denom_r if denom_r else 0.0
        f1s.append((2 * p * r) / (p + r) if (p + r) > 0 else 0.0)

    sorted_lat = sorted(latencies_ms)
    p95_idx = min(len(sorted_lat) - 1, max(0, math.ceil(0.95 * len(sorted_lat)) - 1)) if sorted_lat else 0

    return {
        "provider": provider,
        "count": len(rows),
        "thresholds": {"low": low_threshold, "high": high_threshold},
        "macro_f1": round(sum(f1s) / len(f1s), 4),
        "false_accept": false_accept,
        "false_reject": false_reject,
        "escalation_count": escalated,
        "escalation_rate": round(escalated / max(1, len(rows)), 4),
        "injection_reject_rate": round(injection_rejected / injection_total, 4) if injection_total else None,
        "median_latency_ms": round(statistics.median(sorted_lat), 4) if sorted_lat else 0.0,
        "p95_latency_ms": round(sorted_lat[p95_idx], 4) if sorted_lat else 0.0,
        "by_category": by_category,
        "error_cases": errors,
    }


def tune_escalation_thresholds(
    calibration_rows: Sequence[Dict[str, str]],
    provider: str = "mock",
    max_escalation_rate: float = 0.35,
) -> Tuple[float, float]:
    """
    Select (low, high) escalation band on the calibration split only:
    maximize coverage of local prediction errors inside [low, high) while
    keeping escalation rate within budget.
    """
    grade = {"mock": _grade_short_mock, "transformers": _grade_short_transformers}[provider]
    scored = []
    for row in calibration_rows:
        if row["reference_answer"].strip().lower() == row["student_answer"].strip().lower():
            continue
        if _detect_injection(row["student_answer"]):
            continue
        res = grade(row["reference_answer"], row["student_answer"])
        scored.append((res["label"] != row["label"], float(res["sensor_confidence"])))

    best = (0.45, 0.80)
    best_score = -1.0
    total = max(1, len(calibration_rows))
    for low in (0.35, 0.40, 0.45, 0.50, 0.55):
        for high in (0.70, 0.75, 0.80, 0.85, 0.90):
            if low >= high:
                continue
            esc_all = sum(1 for _, c in scored if low <= c < high)
            rate = esc_all / total
            if rate > max_escalation_rate:
                continue
            caught_errors = sum(1 for is_err, c in scored if is_err and low <= c < high)
            # Prefer catching more errors, breaking ties toward lower escalation rate
            objective = caught_errors - 0.1 * rate
            if objective > best_score:
                best_score = objective
                best = (low, high)
    return best


def write_rows(path: Path, rows: Sequence[Dict[str, str]]) -> None:
    fieldnames = list(REQUIRED_COLUMNS) + ["notes"]
    with path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow({col: row.get(col, "") for col in fieldnames})


def main() -> None:
    parser = argparse.ArgumentParser(description="Aggregate and evaluate independent 60-case short-grader dataset.")
    parser.add_argument("--annotator-a", type=Path)
    parser.add_argument("--annotator-b", type=Path)
    parser.add_argument("--adjudicated", type=Path, help="Optional CSV with case_id,label for disagreements")
    parser.add_argument("--gold", type=Path, help="Already-adjudicated gold CSV")
    parser.add_argument("--out-gold", type=Path, help="Write merged consensus CSV to this path")
    parser.add_argument("--provider", choices=("mock", "transformers"), default=None)
    parser.add_argument("--low-threshold", type=float, default=0.45)
    parser.add_argument("--high-threshold", type=float, default=0.80)
    parser.add_argument("--tune-calibration", action="store_true")
    parser.add_argument("--allow-partial-counts", action="store_true")
    args = parser.parse_args()

    output: Dict[str, object] = {}

    if args.annotator_a and args.annotator_b:
        rows_a = load_rows(args.annotator_a)
        rows_b = load_rows(args.annotator_b)
        adj_map: Dict[str, str] = {}
        if args.adjudicated:
            with args.adjudicated.open("r", encoding="utf-8-sig", newline="") as fh:
                reader = csv.DictReader(fh)
                if not reader.fieldnames or not {"case_id", "label"}.issubset(reader.fieldnames):
                    raise ValueError(f"{args.adjudicated}: adjudicated CSV must contain case_id and label columns")
                for row in reader:
                    adj_map[(row["case_id"] or "").strip()] = (row["label"] or "").strip()
        rows, agreement = merge_annotations(rows_a, rows_b, adj_map or None)
        output["agreement"] = agreement
        if args.out_gold and agreement["unresolved_count"] == 0:
            write_rows(args.out_gold, rows)
    elif args.gold:
        rows = load_rows(args.gold)
    else:
        raise SystemExit("Provide either --gold or both --annotator-a and --annotator-b")

    cal_rows = [r for r in rows if r["split"] == "calibration"]
    test_rows = [r for r in rows if r["split"] == "test"]
    output["split_counts"] = {"calibration": len(cal_rows), "test": len(test_rows)}

    if not args.allow_partial_counts and (len(cal_rows) != 20 or len(test_rows) != 40):
        raise SystemExit(
            f"Expected 20 calibration and 40 held-out test cases, got {len(cal_rows)} and {len(test_rows)}. "
            "Pass --allow-partial-counts only for dry runs."
        )

    leakage = check_split_leakage(rows)
    output["leakage_issues"] = leakage
    if leakage:
        print(json.dumps(output, ensure_ascii=False, indent=2))
        raise SystemExit("Split leakage detected; resolve before evaluating.")

    unresolved = [r["case_id"] for r in rows if not r["label"]]
    if args.provider:
        if unresolved:
            raise SystemExit(f"Cannot evaluate with {len(unresolved)} unresolved disagreements: {unresolved}")
        low, high = args.low_threshold, args.high_threshold
        if args.tune_calibration:
            low, high = tune_escalation_thresholds(cal_rows, provider=args.provider)
        output["calibration_eval"] = evaluate_split(cal_rows, args.provider, low, high)
        output["held_out_test_eval"] = evaluate_split(test_rows, args.provider, low, high)

    print(json.dumps(output, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
