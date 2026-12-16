"""Exercise the opt-in coordinating playbook through its shipped stdin example."""

import json
import subprocess
from pathlib import Path

import pytest

SKILL = Path(__file__).resolve().parents[1] / "skills/coordinating"
SCRIPT = SKILL / "scripts/verify.mjs"
EXAMPLE = SKILL / "references/verification.json"


def attempt(id_: str, status: str, **fields: object) -> dict:
    return dict(id=id_, by=id_, revision="43d1de0", status=status, evidence=f"log:{id_}", **fields)


def report(*more: dict, invalid: bool = False, **updates: object) -> dict:
    data = json.loads(EXAMPLE.read_text()) | updates
    data["attempts"].extend(more)
    assert SCRIPT.is_file(), "coordinating has no runnable per-finding verification report"
    result = subprocess.run(["node", str(SCRIPT)], input=json.dumps(data), text=True,
                            capture_output=True, timeout=5)
    if invalid:
        assert result.returncode == 2 and result.stderr and not result.stdout, result
        return {}
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_dispatch_before_final_scan_then_join() -> None:
    before = report()
    assert before["ready"] == ["quoted", "empty"]
    assert before["gaps"] == {"sources": ["csv-export"], "findings": before["ready"]}
    quoted, empty = before["findings"]
    assert quoted["keys"] == ["quoted", "preview-comma"]
    assert quoted["reports"] == ["run-12", "run-13"]
    assert empty["verdict"] == "unverified"
    after = report(attempt("test-1", "refuted", check="preview-comma"),
                   attempt("test-2", "confirmed", check="empty"),
                   attempt("run-14", "done", source="csv-export", findings=[]))
    assert after["ready"] == []
    assert after["gaps"] == {"sources": [], "findings": []}
    assert [f["verdict"] for f in after["findings"]] == ["refuted", "confirmed"]
    assert after["findings"][0]["checks"][0]["evidence"] == "log:test-1"
    assert after["sources"][0]["attempts"][0]["evidence"] == "todo:12/log#quoted-fields"
    assert not {"approved", "passed"}.intersection(after)


def test_scan_and_check_gaps_keep_evidence_without_auto_retry() -> None:
    result = report(attempt("scan", "cancelled", source="csv-export"),
                    attempt("test-1", "unknown", check="quoted"),
                    attempt("test-2", "failed", check="empty"))
    assert result["ready"] == []
    assert result["gaps"] == {"sources": ["csv-export"], "findings": ["quoted", "empty"]}
    assert result["sources"][-1]["status"] == "cancelled"
    assert [f["verdict"] for f in result["findings"]] == ["unknown", "unverified"]
    assert result["findings"][1]["checks"][0]["status"] == "failed"
    assert report(attempt("active", "running", check="quoted"))["ready"] == ["empty"]
    assert report(attempt("a", "confirmed", check="quoted"),
                  attempt("b", "refuted", check="preview-comma"))["findings"][0]["verdict"] == "unknown"


def test_exact_replays_are_free_and_retries_count_even_when_they_fail() -> None:
    failed = attempt("a", "failed", check="quoted", workMs=2000, waitMs=200, usd=0.01)
    retry = attempt("b", "refuted", check="quoted", workMs=3000)
    result = report(failed, retry, dict(reversed(list(failed.items()))))
    assert result == report(failed, retry)
    assert result["findings"][0]["verdict"] == "refuted"
    assert result["totals"] == {
        "elapsedMs": 9000, "workMs": {"known": 18000, "missing": []},
        "waitMs": {"known": 1200, "missing": ["b"]},
        "usd": {"known": pytest.approx(0.08), "missing": ["b"]},
    }
    assert report(elapsedMs=None, invalid=True) == {}


def test_exact_identity_keeps_similar_scopes_and_claims_separate() -> None:
    fields = [("a:b", "c"), ("a", "b:c"), ("a", "c"), ("__proto__", "欄位")]
    rows = [dict(key=str(i), scope=s, claim=c) for i, (s, c) in enumerate(fields)]
    scan = attempt("scan", "done", source="csv-export", findings=rows)
    assert report(scan)["ready"] == ["quoted", "empty", "0", "1", "2", "3"]


@pytest.mark.parametrize("bad", [
    attempt("run-12", "refuted", check="quoted"),
    attempt("x", "done", source="csv-export", findings=[dict(key="quoted", scope="a", claim="b")]),
    attempt("x", "done", source="csv-export"),
    attempt("x", "done", source="not-planned", findings=[]),
    attempt("x", "confirmed", check="missing"),
    attempt("x", "refuted", check="quoted") | {"by": "preview"},
    attempt("x", "refuted", check="quoted") | {"revision": "old"},
    attempt("x", "confirmed", check="empty") | {"evidence": " "},
    attempt("x", "done", check="empty"),
    attempt("x", "failed", check="empty", source="csv-export"),
    attempt("x", "cancelled", check="empty", workMs=-1),
    attempt("x", "confirmed", check="empty", usd="free"),
    attempt("x", "running", check="empty", cost=0),
])
def test_malformed_or_ambiguous_runs_emit_no_report(bad: dict) -> None:
    report(bad, invalid=True)


def test_inventory_is_explicit_and_nonempty() -> None:
    assert len(report(attempts=[])["gaps"]["sources"]) == 3
    report(sources=[], attempts=[], invalid=True)
    report(sources=["csv-export", "csv-export"], attempts=[], invalid=True)
