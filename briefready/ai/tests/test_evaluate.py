"""
Tests for ai/evaluate.py  -  offline verification of the Round 3 evaluation harness.
Run from repo root:  pytest ai/tests/test_evaluate.py -v
"""

import argparse
import asyncio

from ai.evaluate import format_markdown_report, load_samples, run_evaluation


def test_load_samples_reads_all_15_and_filters():
    all_samples = load_samples()
    assert len(all_samples) == 15
    subset = load_samples([1, 3, 15])
    assert [s["id"] for s in subset] == [1, 3, 15]


def test_offline_evaluation_runs_all_15_samples_merge_probes_and_chatbot_comparison():
    args = argparse.Namespace(
        all=True,
        samples=None,
        compare_models=["gemini-3.8-flash", "gemini-3.5-flash-lite"],
        compare_chatbot=True,
        offline=True,
        json=False,
        out=None,
    )
    report, payload = asyncio.run(run_evaluation(args))

    # 15 samples x 2 models = 30 rows
    assert len(payload["samples"]) == 30
    assert all(r["error"] is None for r in payload["samples"])
    assert len(payload["merge_probes"]) == 3
    assert len(payload["chatbot_comparison"]) == 15

    assert "## 1. Sample Pipeline Evaluation" in report
    assert "## 2. Reply Merger Probes" in report
    assert "## 3. BriefReady vs Plain Chatbot Baseline" in report
    assert format_markdown_report([], [], []).startswith("# BriefReady Round 3 AI Evaluation Report")


def test_offline_audit_only_skips_plan_conflicts_and_merge_probes():
    args = argparse.Namespace(
        all=True,
        samples=[1, 2],
        audit_only=True,
        compare_models=None,
        compare_chatbot=False,
        offline=True,
        json=False,
        out=None,
    )
    _, payload = asyncio.run(run_evaluation(args))
    assert len(payload["samples"]) == 2
    assert payload["merge_probes"] == []
    assert all(r["plan_builder_tasks"] == 0 and r["plan_client_prereqs"] == 0 for r in payload["samples"])
