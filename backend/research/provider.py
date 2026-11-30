"""Paid intel is optional. The default provider does no I/O and never pays."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class IntelResult:
    mint: str
    symbol_display: str
    status: str = "pass"
    reasons: list[str] = field(default_factory=list)
    facts: dict = field(default_factory=dict)
    spend: list[dict] = field(default_factory=list)


class IntelProvider(Protocol):
    name: str

    async def research(self, coins: list[dict], mandate, **kw) -> list: ...


class NoopIntelProvider:
    name = "noop"

    async def research(self, coins: list[dict], mandate, **_kw) -> list[IntelResult]:
        return [
            IntelResult(c.get("mint", ""), c.get("symbol_display", ""), "pass", [], {"intel": "noop"}, [])
            for c in coins
        ]


class X402IntelProvider:
    """Live paid research. Constructed only when ENABLE_X402_INTEL is set."""

    name = "x402"

    async def research(self, coins, mandate, *, rpc, payer, ledger, approver=None, emit=None, log=None, **_kw):
        from backend.research.pipeline import run_research
        return await run_research(coins, mandate, rpc, payer, ledger, None, approver, emit, log or (lambda _s: None))
