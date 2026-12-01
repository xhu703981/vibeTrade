import { useEffect, useMemo, useState } from "react";
import { ApiError, makeApi } from "./api";
import { CardsPanel } from "./panels/CardsPanel";
import { GuardAlert, latestAlert } from "./panels/GuardAlert";
import { LiveLog } from "./panels/LiveLog";
import { PositionsPanel } from "./panels/PositionsPanel";
import { SelectionDesk, failedCoins, type DeskOrder } from "./panels/SelectionDesk";
import { usdF } from "./panels/format";
import type { AppState, Card } from "./types";
import { useBackend } from "./useBackend";
import { currentStep } from "./ui/flow";
import { Guide } from "./ui/Guide";
import { GuardRunPage } from "./ui/GuardRunPage";
import { NetworkBadge } from "./ui/NetworkBadge";
import "./styles.css";

type Budget = { total_usdc?: number; per_trade_usdc?: number; total_budget_usdc?: number; per_trade_cap_usdc?: number };
type MandateBody = { budget?: Budget; risk?: { stop_loss_pct?: number }; exit?: { stop_loss_pct?: number } };

function bodyOf(state: AppState | null): MandateBody | null {
  const session = state?.mandate_session;
  return (session?.mandate?.body ?? session?.draft ?? null) as MandateBody | null;
}

export function Terminal(props: { state: AppState | null; connected: boolean }) {
  const { state } = props;
  const body = bodyOf(state);
  const step = currentStep(state);
  const budget = body?.budget;
  const total = budget?.total_usdc ?? budget?.total_budget_usdc;
  const per = budget?.per_trade_usdc ?? budget?.per_trade_cap_usdc;
  const open = (state?.engine?.positions ?? []).filter((p) => p.status === "open");
  const verdicts = (state?.engine?.cards ?? []).filter((c) => !c.kind || c.kind === "buy").slice(-4).reverse();
  return (
    <section className="term-summary" aria-label="Where you are">
      <div className="term-row">
        <span className="k">Step</span>
        <b>{step}</b>
        <span className={`dot ${props.connected ? "on" : ""}`} aria-label={props.connected ? "live" : "reconnecting"} />
      </div>
      <div className="term-row">
        <span className="k">Limits</span>
        <b>{state?.mandate ? "set" : "not set"}</b>
        {total != null && <span className="num">{usdF(total)}</span>}
        {per != null && <span className="num">{usdF(per)} per trade</span>}
      </div>
      <div className="term-row">
        <span className="k">Open</span>
        <b>{open.length}</b>
        {open[0] && <span>{open[0].ticker || open[0].symbol_display}</span>}
      </div>
      {verdicts.length > 0 && (
        <ul className="term-verdicts">
          {verdicts.map((c) => (
            <li key={c.id}>
              <span className="num">{c.code}</span>
              <span>{c.symbol_display}</span>
              <b className={c.guard.decision === "allow" ? "ok" : "bad"}>{c.guard.decision === "allow" ? "Passed" : c.guard.decision}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function App() {
  const runId = new URLSearchParams(window.location.search).get("guard_run_id");
  return runId !== null ? <GuardRunPage runId={runId} /> : <TerminalApp />;
}

function TerminalApp() {
  const api = useMemo(() => makeApi(), []);
  const { state, events, wsUp } = useBackend(api, () => {});
  const [dismissed, setDismissed] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const alert = latestAlert(events, dismissed);
  const step = currentStep(state);
  const desk = state?.desk;
  const showDesk = !!desk && (desk.offers.length > 0 || (desk.majors?.length ?? 0) > 0);
  const failed = failedCoins(state?.candidates ?? [], state?.research ?? []);
  const washMax = state?.mandate_session?.mandate?.body?.filters?.max_volume_to_liquidity
    ?? state?.mandate_session?.draft?.filters?.max_volume_to_liquidity;

  useEffect(() => {
    if (!showDesk) return;
    const t = setInterval(() => { api.post("/desk/refresh").catch(() => {}); }, 8000);
    return () => clearInterval(t);
  }, [api, showDesk]);

  const act = async (fn: () => Promise<unknown>) => {
    setErr(null);
    setBusy(true);
    try { await fn(); } catch (e) { setErr(e instanceof ApiError ? e.detail : String(e)); }
    finally { setBusy(false); }
  };
  const prepare = () => act(() => api.post("/mandate/prepare"));
  const confirm = () => act(async () => {
    const draft = state?.mandate_session?.recap;
    await api.post("/mandate/confirm", { utterance: "confirm", recap_digest: draft?.digest ?? "", start_pipeline: true });
  });
  const placeOrders = (orders: DeskOrder[]) => act(() => api.post("/desk/order", { orders, channel: "button" }));
  const approve = (c: Card) => act(() => api.post(`/cards/${c.id}/respond`, { action: "approve", channel: "button", code: c.code }));
  const reject = (c: Card) => act(() => api.post(`/cards/${c.id}/respond`, { action: "reject", channel: "button" }));

  return (
    <div className="term">
      <Guide state={state} events={events} connected={wsUp} busy={busy} onPrepare={prepare} onConfirm={confirm} />
      <NetworkBadge network={state?.network} />
      {err && <p className="term-err" role="alert">{err}</p>}
      {alert && <GuardAlert event={alert} onDismiss={() => setDismissed(alert.id)} />}
      {step === "find" && !showDesk && <p className="hint">Coins show up here when the search finishes.</p>}
      {(step === "review" || step === "approve") && showDesk && desk && (
        <SelectionDesk api={api} desk={desk} failed={failed} buttonsEnabled washMax={washMax}
          onOrder={placeOrders}
          onSkip={(numbers) => act(() => api.post("/desk/skip", { coin_numbers: numbers, channel: "button" }))}
          onRefresh={() => act(() => api.post("/desk/refresh"))} />
      )}
      {(step === "review" || step === "approve") && (
        <CardsPanel cards={state?.engine?.cards ?? []} buttonsEnabled onApprove={approve} onReject={reject} />
      )}
      {step === "watch" && (
        <PositionsPanel positions={state?.engine?.positions ?? []} canExit={!!state?.engine}
          testEnabled={!!state?.price_test_enabled && !state?.network?.real_funds}
          onTest={(kind) => act(() => api.post("/test/price-move", { kind, channel: "button" }))}
          onEmergency={() => { if (window.confirm("Sell all positions now?")) void act(() => api.post("/emergency-exit", { channel: "button" })); }} />
      )}
      <details className="expert">
        <summary>Activity and checks</summary>
        <LiveLog events={events} state={state} />
      </details>
    </div>
  );
}
