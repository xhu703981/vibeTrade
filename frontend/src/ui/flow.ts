import type { AppState } from "../types";

export type StepId = "limits" | "find" | "review" | "approve" | "watch";

export const STEPS: { id: StepId; label: string }[] = [
  { id: "limits", label: "Set limits" },
  { id: "find", label: "Find coins" },
  { id: "review", label: "Review a buy" },
  { id: "approve", label: "Approve" },
  { id: "watch", label: "Watch the position" },
];

export function currentStep(state: AppState | null): StepId {
  const cards = state?.engine?.cards ?? [];
  const pendingBuy = cards.some((c) => c.status === "pending" && (!c.kind || c.kind === "buy"));
  if (pendingBuy) return "approve";
  const offers = state?.desk?.offers?.length ?? 0;
  if (offers > 0) return "review";
  const open = (state?.engine?.positions ?? []).some((p) => p.status === "open");
  if (open) return "watch";
  if (state?.mandate) return "find";
  return "limits";
}

export function isSearching(state: AppState | null): boolean {
  const phase = state?.phase;
  if (phase === "discovery" || phase === "research") return true;
  return !!state?.round_running;
}

export type NextAction = {
  label: string;
  disabled: boolean;
  reason: string | null;
  id: "prepare" | "confirm" | "again" | "none";
};

export function nextAction(state: AppState | null): NextAction {
  const step = currentStep(state);
  if (step === "limits") {
    const ready = !!state?.mandate_session?.recap?.ready && !!state.mandate_session.recap.digest;
    if (!ready) return { id: "prepare", label: "Show saved limits", disabled: false, reason: null };
    return { id: "confirm", label: "Find coins with these limits", disabled: false, reason: null };
  }
  if (step === "find") {
    if (isSearching(state)) return { id: "confirm", label: "Finding coins", disabled: true, reason: "Search is still running." };
    if (state?.phase === "error") return { id: "again", label: "Search again", disabled: false, reason: "The last search stopped. Nothing was bought." };
    return { id: "again", label: "Search again", disabled: false, reason: "No coin matched these limits." };
  }
  if (step === "review") return { id: "none", label: "Get a card ready", disabled: true, reason: "Pick a coin below and enter an amount. That button is the next action." };
  if (step === "approve") return { id: "none", label: "Approve", disabled: true, reason: "Type the two-digit code on the card. Approve stays off until the code matches." };
  return { id: "none", label: "Watching", disabled: true, reason: "You do not need another action." };
}

export function approveBlockReason(buttonsEnabled: boolean, typed: string, code: string): string | null {
  if (typed === code && buttonsEnabled) return null;
  if (!buttonsEnabled) return "On-screen approval is off.";
  if (!typed) return "Type the two-digit code to enable Approve.";
  return "That code does not match this card.";
}

export function workLine(state: AppState | null): string | null {
  const phase = state?.phase;
  if (phase === "discovery") return "Checking coins against your limits.";
  if (phase === "research") return "Reading research. This mode does not pay.";
  const jobs = state?.working_on ?? [];
  if (jobs.length > 0) return jobs.join(". ");
  return null;
}
