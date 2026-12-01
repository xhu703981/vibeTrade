import type { AppState, BackendEvent } from "../types";
import { usdF } from "../panels/format";
import { STEPS, currentStep, nextAction, workLine, type StepId } from "./flow";

function limitsOf(state: AppState | null): Record<string, number | null | undefined> | null {
  const session = state?.mandate_session;
  const body = (session?.frozen ? session.mandate?.body : session?.draft) ?? session?.mandate?.body;
  return body?.budget ?? null;
}

export function Guide(props: {
  state: AppState | null;
  events: BackendEvent[];
  connected: boolean;
  busy: boolean;
  onPrepare: () => void;
  onConfirm: () => void;
}) {
  const step = currentStep(props.state);
  const next = nextAction(props.state);
  const budget = shownBudget(limitsOf(props.state));
  const work = workLine(props.state);
  const idx = STEPS.findIndex((s) => s.id === step);
  const click = next.id === "prepare" ? props.onPrepare : next.id === "confirm" || next.id === "again" ? props.onConfirm : undefined;

  return (
    <>
      <header className="term-head">
        <div>
          <b>vibeTrade</b>
          <p className="lede">Finds a Solana meme coin, checks the buy, and waits for your code before spending.</p>
        </div>
        <span className="conn">
          <span className={`dot ${props.connected ? "on" : ""}`} aria-hidden="true" />
          <span>{props.connected ? "Live" : "Reconnecting"}</span>
        </span>
      </header>
      <nav aria-label="Progress">
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.id} className={s.id === step ? "now" : i < idx ? "done" : ""} aria-current={s.id === step ? "step" : undefined}>
              {s.label}
            </li>
          ))}
        </ol>
      </nav>
      <section className="next" aria-label="Next action">
        <h2>Next</h2>
        <p>{blurb(step, next.id === "confirm" && step === "limits")}</p>
        {budget && step !== "limits" && (
          <p className="num">Total {money(budget.total_usdc)}, per trade {money(budget.per_trade_usdc)}, daily loss {money(budget.daily_max_loss_usdc)}.</p>
        )}
        {step === "limits" && budget && (
          <dl className="limits">
            <div><dt>Total</dt><dd className="num">{money(budget.total_usdc)}</dd></div>
            <div><dt>Per trade</dt><dd className="num">{money(budget.per_trade_usdc)}</dd></div>
            <div><dt>Daily loss</dt><dd className="num">{money(budget.daily_max_loss_usdc)}</dd></div>
          </dl>
        )}
        {step === "limits" && budget && <p className="why">These are the saved limits. A buy still needs the two-digit code on its card.</p>}
        {work && <p role="status">{work}</p>}
        {next.id !== "none" ? (
          <button className="cta" id="next-action" disabled={next.disabled || props.busy} onClick={click}>
            {props.busy ? "Working" : next.label}
          </button>
        ) : (
          <p className="why" id="next-action">{next.reason}</p>
        )}
        {next.id !== "none" && next.reason && <p className="why">{next.reason}</p>}
        {next.id !== "none" && (next.disabled || props.busy) && !next.reason && props.busy && <p className="why">The last action is still running.</p>}
      </section>
    </>
  );
}

function shownBudget(budget: Record<string, number | null | undefined> | null) {
  if (!budget) return null;
  if (budget.total_usdc == null && budget.per_trade_usdc == null && budget.daily_max_loss_usdc == null) return null;
  return budget;
}

function money(v: number | null | undefined): string {
  return v == null ? "not set" : usdF(v);
}

function blurb(step: StepId, limitsReady: boolean): string {
  if (step === "limits" && limitsReady) return "Limits are loaded. Find coins starts the search. Nothing is bought yet.";
  if (step === "limits") return "Start here. Load the saved limits, then search for coins.";
  if (step === "find") return "Limits are set. Search finds coins. Nothing is bought in this step.";
  if (step === "review") return "Pick one coin and an amount. The app checks the buy and makes a card.";
  if (step === "approve") return "The card is the buy. Type its code. A wrong code does not send.";
  return "The position is open. Exit rules can sell it without a new buy.";
}
