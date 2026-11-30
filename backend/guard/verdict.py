"""Combine the verdict: block or allow. Rules only. A model cannot change it."""
from __future__ import annotations

from dataclasses import dataclass, field

from backend.guard.rules import BLOCK, Finding, evaluate
from backend.guard.semantic import AsksJEV, build_state, explain
from backend.guard.simulate import SimResult
from backend.trade.builder import TradeIntent

ALLOW = "allow"


@dataclass
class Verdict:
    decision: str
    reasons: list[str] = field(default_factory=list)
    findings: list[Finding] = field(default_factory=list)
    jev_risk: float | None = None
    guard_run_id: str | None = None

    def as_dict(self) -> dict:
        return {"decision": self.decision, "reasons": self.reasons, "jev_risk": self.jev_risk,
                "findings": [f.__dict__ for f in self.findings]}


async def decide(sim: SimResult, intent: TradeIntent, quote: dict | None = None, jev: AsksJEV | None = None) -> Verdict:
    findings = evaluate(sim, intent, quote)
    blocks = [f for f in findings if f.severity == BLOCK]
    from backend.guard import evidence
    if blocks:
        evidence.observe(evidence.not_asked, "blocked by rules")
        return Verdict(BLOCK, [f.message for f in blocks], findings)
    evidence.observe(evidence.record_view, build_state(sim, intent))
    # jev is accepted so existing callers keep working. It is not called.
    del jev
    return Verdict(ALLOW, [explain(sim, intent)], findings, None)
