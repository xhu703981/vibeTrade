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
import { GuardRunPage } from "./ui/GuardRunPage";
import { NetworkBadge } from "./ui/NetworkBadge";
import "./styles.css";

type Budget = { per_trade_cap_usdc?: number; total_budget_usdc?: number };
type MandateBody = { budget?: Budget; risk?: { stop_loss_pct?: number } };

function limitsOf(state: AppState | null): MandateBody | null {
  const session = state?.mandate_session;
  return (session?.mandate?.body ?? session?.draft ?? null) as MandateBody | null;
}

export function Terminal(props: { state: AppState | null; connected: boolean }) {
  const { state } = props;
  const body = limitsOf(state);
  const phase = state?.phase || "idle";
  const mandate = state?.mandate;
  const open = (state?.engine?.positions ?? []).filter((p) => p.status === "open");
  const verdicts = (state?.engine?.cards ?? []).filter((c) => !c.kind || c.kind === "buy").slice(-4).reverse();
  return (
    <section className="term-summary" aria-label="Strategy">
      <div className="term-row">
        <span className="k">Phase</span>
        <b>{phase}</b>
        <span className={`dot ${props.connected ? "on" : ""}`} aria-label={props.connected ? "live" : "reconnecting"} />
      </div>
      <div className="term-row">
        <span className="k">Mandate</span>
        <b>{mandate ? mandate.mandate_id.slice(0, 8) : "not set"}</b>
        {body?.budget?.total_budget_usdc != null && <span className="num">{usdF(body.budget.total_budget_usdc)}</span>}
      </div>
      {body?.budget && (
        <div className="term-row">
          <span className="k">Cap</span>
          <span className="num">{usdF(body.budget.per_trade_cap_usdc)} / trade</span>
          <span className="num">stop {body.risk?.stop_loss_pct ?? "—"}%</span>
        </div>
      )}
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
              <b className={c.guard.decision === "allow" ? "ok" : "bad"}>{c.guard.decision}</b>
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
  const alert = latestAlert(events, dismissed);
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
    try { await fn(); } catch (e) { setErr(e instanceof ApiError ? e.detail : String(e)); }
  };
  const placeOrders = (orders: DeskOrder[]) => act(() => api.post("/desk/order", { orders, channel: "button" }));
  const approve = (c: Card) => act(() => api.post(`/cards/${c.id}/respond`, { action: "approve", channel: "button", code: c.code }));
  const reject = (c: Card) => act(() => api.post(`/cards/${c.id}/respond`, { action: "reject", channel: "button" }));

  return (
    <div className="term">
      <header className="term-head">
        <b>vibeTrade</b>
        <NetworkBadge network={state?.network} />
      </header>
      {err && <p className="term-err" role="alert">{err}</p>}
      {alert && <GuardAlert event={alert} onDismiss={() => setDismissed(alert.id)} />}
      <Terminal state={state} connected={wsUp} />
      <CardsPanel cards={state?.engine?.cards ?? []} buttonsEnabled onApprove={approve} onReject={reject} />
      {showDesk && desk && (
        <SelectionDesk api={api} desk={desk} failed={failed} buttonsEnabled washMax={washMax}
          onOrder={placeOrders}
          onSkip={(numbers) => act(() => api.post("/desk/skip", { coin_numbers: numbers, channel: "button" }))}
          onRefresh={() => act(() => api.post("/desk/refresh"))} />
      )}
      <PositionsPanel positions={state?.engine?.positions ?? []} canExit={!!state?.engine}
        testEnabled={!!state?.price_test_enabled && !state?.network?.real_funds}
        onTest={(kind) => act(() => api.post("/test/price-move", { kind, channel: "button" }))}
        onEmergency={() => { if (window.confirm("Sell all positions now?")) void act(() => api.post("/emergency-exit", { channel: "button" })); }} />
      <LiveLog events={events} state={state} />
    </div>
  );
}
