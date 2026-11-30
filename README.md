# Vibe Trading

UBC 2026 Hackathon project. Numbers here come from the code or from runs we actually did.

Demo video: https://youtu.be/6_1EUfDedNY

## 1. Summary

Trading meme coins means signing transactions you can't read, and an AI agent with a wallet can be tricked (say by a prompt injection in token metadata) into draining it. Vibe Trading is a Solana meme-coin desk. A mandate is frozen, a deterministic guard checks every transaction before it is signed, and a buy waits until you type that card's two-digit code. Paid x402 research and voice alerts are off unless you turn them on. Four real mainnet swaps are in section 5.

## 2. Decision loop

```mermaid
flowchart TD
  A["Limits frozen into a mandate"] --> B["Mandate hashed"]
  B --> C["Discover: DexScreener. Smart money only if x402 is on"]
  C --> D["Free checks, including Token-2022 hard gates"]
  D --> E["Intel provider. Default: no payment, no HTTP"]
  E --> F["Card: Jupiter build, our own v0 transaction"]
  F --> G{"Guard: rules only"}
  G -- block --> X["Dropped"]
  G -- allow --> H{"Type the card code"}
  H -- no --> X
  H -- yes --> I["Re-quote, guard again, sign, send"]
  I --> J["Listener: stop, take-profit, trailing stop, max hold"]
  J -- exit --> K["Sell: same rules, no model"]
```

Code: `backend/mandate/`, `backend/discovery/`, `backend/research/`, `backend/execute/cards.py`, `backend/guard/`, `backend/execute/engine.py`, `backend/execute/listener.py`.

## 3. Limits

The model cannot change these. Raising a limit still goes through the mandate API. A buy is never auto-approved.

| Limit | Default |
|---|---|
| Total / per trade / daily max loss | $5 / $1 / $2 |
| Buy approval | type the card's two-digit code. A mismatch fails. 3 failures void the card. 180 s timeout |
| Voice | not an approval channel. Optional TTS alerts, `ENABLE_VOICE_ALERTS=false` |
| Slippage / price impact | 300 bps / 2% |
| Research | $1 per session, $0.10 max per call, sellers and prices pinned |
| Mainnet | $5 per buy, SOL fee reserve kept |

Preset in `config/default_mandate.json`, hard caps in `HARD_RULES` (`backend/config.py`).

## 4. The guard

`check_transaction` in `backend/guard/pipeline.py`. Any decode or simulation failure blocks.

1. Decode the signed bytes and load lookup tables from chain.
2. Simulate (`surfnet_profileTransaction` on the fork, `simulateTransaction` with sigVerify on mainnet).
3. Deterministic rules, default deny (`PROGRAM_NOT_ALLOWED`, `SOL_OUTFLOW`, `OTHER_TOKEN_DECREASE`, `APPROVE`, `SET_AUTHORITY`...). A block is final. A model is not called and cannot turn allow into anything else.
4. Token-2022 hard gates, mandate cannot waive them: non-zero transfer fee, transfer hook, permanent delegate, freeze authority (`token2022_hard_gates`). Native SOL output is lamports (balance change + fee + created rent), so the structured view no longer reports 0.

Recorded allow: card 14 (`docs/evidence/normal-same-run-guard.json`). Injection test: with `VIBE_REDTEAM=1` a test coin's metadata gets a naive builder to append a USDC transfer to the attacker. The rules blocked it (`docs/evidence/blocked-same-run-guard.json`). Those files are from the earlier run, when a model was still scored. Current builds store `jev.not_asked`.

## 5. Solana

Swaps use Jupiter `GET /swap/v2/build`. We build the v0 transaction ourselves and read lookup tables from chain instead of trusting Jupiter's mapping (`backend/trade/jupiter.py`). No programs of our own.

Guard allowlist:

| Program | ID |
|---|---|
| Jupiter Aggregator v6 | `JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4` |
| SPL Token | `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` |
| Token-2022 | `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` |
| Associated Token Account | `ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL` |
| Compute Budget | `ComputeBudget111111111111111111111111111111` |
| System | `11111111111111111111111111111111` |

Most testing was on a Surfpool fork (95 swaps). Then four real mainnet swaps from wallet `2hXDjgGJA5JKnE72RKjPdHTdqbCyMh34ae6jKmoAcxxN`, run by a script through the repo's Jupiter build, full guard and `Executor.send`, not the voice UI (`docs/evidence/mainnet_trades.json`):

| Pair | In | Out | Guard | Solscan |
|---|---|---|---|---|
| USDC to BONK | 1 USDC | 443,760.02 BONK | allow, JEV 0.05 | [61e5RnZD…](https://solscan.io/tx/61e5RnZD756DzYWKSP1oVM1FCTMddKdgwcJTnnmsYYe4tcGMbpV3vXiwnFJ5yMsXami7uDLg3gkqemaqoZ4J4CYA) |
| BONK to USDC | 443,760.02 BONK | 0.999055 USDC | allow (rules only) | [2ZyCXccK…](https://solscan.io/tx/2ZyCXccKBgSibCwGSXx3Ld9apqZea7rwN1ucBqqkRb64MWqDuMS4sNB6bkYPtAhbEuuijJ1xNfnHL1Bqqiq4J9Hv) |
| USDC to WIF | 1 USDC | 7.710649 WIF | allow, JEV 0.05 | [5k5yRmf2…](https://solscan.io/tx/5k5yRmf2SciFm8KYm7sr8B7x6n3FWMukkKCgsEG9PkaprNggefyS4qrdqZPc2MJjubejaBKaShcT4LjjQew4H6KJ) |
| WIF to USDC | 7.710649 WIF | 0.997953 USDC | allow (rules only) | [6145EpTZ…](https://solscan.io/tx/6145EpTZTSzKDUfn8uZkzyTPNMEtYqNydAeQL86pKiiTxrvDRzzntqybis9GPQNChN36xGj4s6o6PjZ8yYV4igjs) |

## 6. x402 payments

Off unless `ENABLE_X402_INTEL=true` and research mode is live. Default is `NoopIntelProvider`: no HTTP, no 402, coins pass with `intel=noop`. Discovery does not import the payer. When the flag is on, the client still refuses a 402 if network, asset, pay-to or price doesn't match `backend/research/sellers.py`. Historical payments (17, $0.67) are in `docs/evidence/x402_payments.md`. Tests never pay.

## 7. ElevenLabs

The desk is a dark terminal: mandate, simulation verdict, positions, and a card that stays disabled until the typed code matches. Voice is not on that path. `ENABLE_VOICE_ALERTS` (default false) may speak a position alert after the alert is already emitted. It never approves a trade. The old agent config remains in `backend/voice/` and is not consulted by the swap.

## 8. Architecture

```
Browser (Vite + React)         FastAPI backend                    Outside
+----------------------+       +---------------------------+      +--------------------------------------+
| Terminal             |<----->| mandate      orchestrator |----->| DexScreener, GeckoTerminal           |
| typed card code      |       | intel provider (noop)     |      | x402 sellers only if the flag is on |
| positions, log       |       | cards        guard        |----->| Jupiter, Solana RPC                  |
+----------------------+       | listener     event bus    |----->| Surfpool :8899/:8999                 |
                               +---------------------------+      +--------------------------------------+
```

Card simulation and the emergency exit still run as background tasks. A buy is approved only when the posted code matches the card. A failed model call cannot change that.

## 9. Setup

Windows 10/11 or Linux, Python 3.11+, Node.js 20+, Surfpool 1.7.0. Fill in `.env` from `.env.example`. `.env`, `secrets/`, keypairs and `runs/` are gitignored, don't commit keys.

```powershell
copy .env.example .env; .\scripts\dev.ps1 -Setup
.\scripts\dev.ps1                 # rehearsal: replayed data, local fork, no money, x402 off
.\scripts\dev.ps1 -Mode live      # sets ENABLE_X402_INTEL=true, trades on the fork
.\scripts\dev.ps1 -Mode mainnet   # real funds, type MAINNET to continue, x402 on
.\scripts\stop_dev.ps1
```

Linux: `scripts/dev.sh`. More in `docs/run_on_your_pc.md`. Tests: `python -m pytest -q -m "not live"` (508 passed, 1 skipped), `cd frontend && npm test -- --run` (100 passed).
