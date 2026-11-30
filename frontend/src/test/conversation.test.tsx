import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Terminal } from "../App";
import type { AppState, Card, Position } from "../types";

const card = (): Card => ({
  id: "c1", code: "47", mint: "M", symbol_display: "GATO", amount_usdc: 10, expected_out: 1, metrics: {},
  sim: { token_out: 1, usdc_in: 10_000_000, sol_change_lamports: -5000, price_impact_pct: 0.1 },
  guard: { decision: "allow", reasons: [], jev_risk: null }, created_at: 1, expires_at: 2, status: "pending", seconds_left: 60,
});

const position = (): Position => ({
  mint: "M", symbol_display: "GATO", ticker: "GATO", status: "open", entry_usdc: 10_000_000,
  held_tokens: 1, initial_tokens: 1, realized_usdc: 0, peak_ratio: 1, last_ratio: 1, feed_down: false, sells: [],
});

function state(): AppState {
  return {
    phase: "monitoring",
    modes: { discovery: "replay", research: "cache", ui_buttons: true },
    mandate: { mandate_id: "abc12345ffff", hash: "h", expires_at: "2026-01-01" },
    mandate_session: { frozen: true, mandate: { body: { budget: { total_budget_usdc: 100, per_trade_cap_usdc: 10 }, risk: { stop_loss_pct: 20 } } } },
    candidates: [], research: [], spend: null, topup: null, voice_configured: false,
    engine: { wallet: "w", spent_usdc: 0, cards: [card()], positions: [position()], trades: [] },
  };
}

describe("trading terminal", () => {
  it("shows the strategy, the simulation verdict, and the open position", () => {
    render(<Terminal state={state()} connected />);
    expect(screen.getByLabelText("Strategy")).toBeTruthy();
    expect(screen.getByText("monitoring")).toBeTruthy();
    expect(screen.getByText("allow")).toBeTruthy();
    expect(screen.getAllByText("GATO").length).toBeGreaterThan(0);
    expect(screen.getByText("1")).toBeTruthy();
  });

  it("shows an unset mandate without a card", () => {
    const empty = state();
    empty.mandate = null;
    empty.engine = { wallet: "w", spent_usdc: 0, cards: [], positions: [], trades: [] };
    render(<Terminal state={empty} connected={false} />);
    expect(screen.getByText("not set")).toBeTruthy();
    expect(screen.getByText("0")).toBeTruthy();
    expect(screen.queryByText("allow")).toBeNull();
  });
});
