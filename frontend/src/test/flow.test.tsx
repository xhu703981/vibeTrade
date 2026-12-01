import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AppState } from "../types";
import { approveBlockReason, currentStep, nextAction } from "../ui/flow";
import { Guide } from "../ui/Guide";

function base(over: Partial<AppState> = {}): AppState {
  return {
    phase: "mandate",
    modes: { discovery: "replay", research: "cache", ui_buttons: true },
    mandate: null,
    mandate_session: { frozen: false },
    candidates: [], research: [], spend: null, topup: null, voice_configured: false,
    engine: null,
    ...over,
  };
}

describe("first-run flow", () => {
  it("names one step for each stage", () => {
    expect(currentStep(base())).toBe("limits");
    expect(currentStep(base({ mandate: { mandate_id: "m", hash: "h", expires_at: "t" }, phase: "discovery" }))).toBe("find");
    expect(currentStep(base({
      mandate: { mandate_id: "m", hash: "h", expires_at: "t" },
      desk: { offers: [{ id: "a", number: 1 } as never], cap_usdc: 1, per_trade_usdc: 1, remaining_usdc: 1, round: 1 },
    }))).toBe("review");
    const card = { id: "c", code: "47", mint: "m", symbol_display: "G", amount_usdc: 1, expected_out: 1, metrics: {}, sim: { token_out: 1, usdc_in: 1, sol_change_lamports: 0, price_impact_pct: 0 }, guard: { decision: "allow" as const, reasons: [], jev_risk: null }, created_at: 1, expires_at: 2, status: "pending", seconds_left: 1 };
    expect(currentStep(base({ engine: { wallet: "w", spent_usdc: 0, cards: [card], positions: [], trades: [] } }))).toBe("approve");
    const pos = { mint: "m", symbol_display: "G", initial_tokens: 1, held_tokens: 1, entry_usdc: 1, realized_usdc: 0, peak_ratio: 1, last_ratio: 1, status: "open", feed_down: false, sells: [] };
    expect(currentStep(base({ mandate: { mandate_id: "m", hash: "h", expires_at: "t" }, engine: { wallet: "w", spent_usdc: 0, cards: [], positions: [pos], trades: [] } }))).toBe("watch");
  });

  it("offers one next action, and says why a control is off", () => {
    expect(nextAction(base()).id).toBe("prepare");
    const ready = base({ mandate_session: { frozen: false, recap: { ready: true, missing_required: [], text: "t", digest: "abc" } } });
    expect(nextAction(ready)).toMatchObject({ id: "confirm", disabled: false, label: "Find coins with these limits" });
    const searching = base({ mandate: { mandate_id: "m", hash: "h", expires_at: "t" }, phase: "discovery" });
    expect(nextAction(searching)).toMatchObject({ id: "confirm", disabled: true, reason: "Search is still running.", label: "Finding coins" });
    expect(approveBlockReason(true, "", "47")).toBe("Type the two-digit code to enable Approve.");
    expect(approveBlockReason(true, "00", "47")).toBe("That code does not match this card.");
    expect(approveBlockReason(true, "47", "47")).toBeNull();
    expect(approveBlockReason(false, "47", "47")).toBe("On-screen approval is off.");
  });

  it("shows one primary button on a fresh page", () => {
    const onPrepare = vi.fn();
    render(<Guide state={base()} events={[]} connected onPrepare={onPrepare} onConfirm={() => {}} busy={false} />);
    expect(screen.getByText(/waits for your code before spending/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show saved limits" })).toBeEnabled();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("list").querySelector("[aria-current='step']")?.textContent).toBe("Set limits");
    fireEvent.click(screen.getByRole("button", { name: "Show saved limits" }));
    expect(onPrepare).toHaveBeenCalledOnce();
  });

  it("does not add a second approve button while a card is waiting", () => {
    const card = { id: "c", code: "47", mint: "m", symbol_display: "G", amount_usdc: 1, expected_out: 1, metrics: {}, sim: { token_out: 1, usdc_in: 1, sol_change_lamports: 0, price_impact_pct: 0 }, guard: { decision: "allow" as const, reasons: [], jev_risk: null }, created_at: 1, expires_at: 2, status: "pending", seconds_left: 1 };
    const state = base({ engine: { wallet: "w", spent_usdc: 0, cards: [card], positions: [], trades: [] } });
    render(<Guide state={state} events={[]} connected onPrepare={() => {}} onConfirm={() => {}} busy={false} />);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByText(/Type the two-digit code on the card/)).toBeTruthy();
  });

  it("does not call empty numbers saved limits", () => {
    const empty = base({ mandate_session: { frozen: false, draft: { budget: {} } } });
    const { unmount } = render(<Guide state={empty} events={[]} connected onPrepare={() => {}} onConfirm={() => {}} busy={false} />);
    expect(screen.queryByText(/These are the saved limits/)).toBeNull();
    expect(screen.getByText("Start here. Load the saved limits, then search for coins.")).toBeTruthy();
    unmount();
    const ready = base({
      mandate_session: {
        frozen: false,
        draft: { budget: { total_usdc: 5, per_trade_usdc: 1, daily_max_loss_usdc: 2 } },
        recap: { ready: true, missing_required: [], text: "t", digest: "abc" },
      },
    });
    render(<Guide state={ready} events={[]} connected onPrepare={() => {}} onConfirm={() => {}} busy={false} />);
    expect(screen.getByText("Limits are loaded. Find coins starts the search. Nothing is bought yet.")).toBeTruthy();
    expect(screen.getByText("$5.00")).toBeTruthy();
    expect(screen.queryByText(/Start here/)).toBeNull();
  });
});
