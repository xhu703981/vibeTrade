# Vibe Trading

This is a UBC 2026 hackathon project. Each number below is in the code or in a recorded run.

The demo video is at https://youtu.be/6_1EUfDedNY

## Summary

You sign a Solana transaction whose instructions you cannot read. Token metadata can carry text that tells a model to move funds out of the wallet.

Vibe Trading trades Solana meme coins. Vibe Trading freezes your limits into a mandate. The guard checks every transaction before the wallet signs it. A buy waits until you type that card's two-digit code.

`ENABLE_X402_INTEL` defaults to false. Paid x402 research stays off until you set `ENABLE_X402_INTEL`. `ENABLE_VOICE_ALERTS` defaults to false. Voice stays off until you set `ENABLE_VOICE_ALERTS`.

Four mainnet swaps are in the Solana section.

## Decision loop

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

The loop is in `backend/mandate/`, `backend/discovery/`, `backend/research/`, `backend/execute/cards.py`, `backend/guard/`, `backend/execute/engine.py`, and `backend/execute/listener.py`.

## Limits

A model cannot change these limits. You change a limit through the mandate API. Only the card's two-digit code approves a buy.

| Limit | Default |
|---|---|
| Total, per trade, and daily max loss | $5, $1, and $2 |
| Buy approval | You type the card's two-digit code. A wrong code fails. Three failures void the card. The card expires after 180 seconds. |
| Voice | `ENABLE_VOICE_ALERTS` defaults to false. Speech is not an approval. |
| Slippage and price impact | 300 bps buy slippage, and 2% price impact |
| Research | $1 per session, and $0.10 per call. `backend/research/sellers.py` pins the seller, the network, the asset, and the price. |
| Mainnet | $5 per buy. The mandate keeps 0.05 SOL. Mainnet also keeps 0.01 SOL for fees. |

The preset is `config/default_mandate.json`. Hard caps are `HARD_RULES` in `backend/config.py`.

## Guard

`check_transaction` in `backend/guard/pipeline.py` checks the signed transaction. A decode failure blocks the trade. A simulation failure blocks the trade.

The fork calls `surfnet_profileTransaction`. Mainnet calls `simulateTransaction` with sigVerify. The rules deny by default. Block codes include `PROGRAM_NOT_ALLOWED`, `SOL_OUTFLOW`, `OTHER_TOKEN_DECREASE`, `APPROVE`, and `SET_AUTHORITY`. A block is final.

`decide` does not call a model. A model cannot change an allow.

`token2022_hard_gates` in `backend/discovery/free_checks.py` blocks four mint risks. A mandate cannot waive those four. The four risks are a non-zero transfer fee, a transfer hook, a permanent delegate, and a freeze authority. `check_mint` applies those gates before a coin can become a card.

Native SOL output is the lamport balance change, plus the fee, plus rent for accounts the transaction creates. The structured view stores that sum as `output_received`.

Card 14 is a recorded allow in `docs/evidence/normal-same-run-guard.json`. With `VIBE_REDTEAM=1`, test coin metadata made a naive builder append a USDC transfer to the attacker. The rules blocked that transaction. The record is `docs/evidence/blocked-same-run-guard.json`. Those two files come from an earlier run that stored a model score. Current runs store `jev.not_asked`.

## Solana

Swaps start from Jupiter `GET /swap/v2/build`. `backend/trade/jupiter.py` builds the v0 transaction. That file reads lookup tables from the chain. That file does not use Jupiter's account mapping. Vibe Trading deploys no program.

A Surfpool fork recorded 95 swaps. A script then sent four mainnet swaps from wallet `2hXDjgGJA5JKnE72RKjPdHTdqbCyMh34ae6jKmoAcxxN`. The script used this repo's Jupiter build, the guard, and `Executor.send`. The script did not use the voice UI. The record is `docs/evidence/mainnet_trades.json`.

Guard allowlist:

| Program | ID |
|---|---|
| Jupiter Aggregator v6 | `JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4` |
| SPL Token | `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` |
| Token-2022 | `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` |
| Associated Token Account | `ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL` |
| Compute Budget | `ComputeBudget111111111111111111111111111111` |
| System | `11111111111111111111111111111111` |

| Pair | In | Out | Guard | Solscan |
|---|---|---|---|---|
| USDC to BONK | 1 USDC | 443,760.02 BONK | allow, JEV 0.05 | [61e5RnZD…](https://solscan.io/tx/61e5RnZD756DzYWKSP1oVM1FCTMddKdgwcJTnnmsYYe4tcGMbpV3vXiwnFJ5yMsXami7uDLg3gkqemaqoZ4J4CYA) |
| BONK to USDC | 443,760.02 BONK | 0.999055 USDC | allow, rules only | [2ZyCXccK…](https://solscan.io/tx/2ZyCXccKBgSibCwGSXx3Ld9apqZea7rwN1ucBqqkRb64MWqDuMS4sNB6bkYPtAhbEuuijJ1xNfnHL1Bqqiq4J9Hv) |
| USDC to WIF | 1 USDC | 7.710649 WIF | allow, JEV 0.05 | [5k5yRmf2…](https://solscan.io/tx/5k5yRmf2SciFm8KYm7sr8B7x6n3FWMukkKCgsEG9PkaprNggefyS4qrdqZPc2MJjubejaBKaShcT4LjjQew4H6KJ) |
| WIF to USDC | 7.710649 WIF | 0.997953 USDC | allow, rules only | [6145EpTZ…](https://solscan.io/tx/6145EpTZTSzKDUfn8uZkzyTPNMEtYqNydAeQL86pKiiTxrvDRzzntqybis9GPQNChN36xGj4s6o6PjZ8yYV4igjs) |

## x402 payments

`ENABLE_X402_INTEL` defaults to false. Paid research also requires research mode `live`. The default provider is `NoopIntelProvider`. `NoopIntelProvider` makes no HTTP request. Coins pass with `intel` set to `noop`. `backend/discovery/pipeline.py` does not import the payer.

When `ENABLE_X402_INTEL` is true, the client refuses a 402 whose network, asset, pay-to address, or price differs from `backend/research/sellers.py`. Nansen holders cost $0.05 USDC on Base. Nansen smart money costs $0.05 USDC on Base. Quick Intel costs $0.03 USDC on Base.

The recorded payments are 17 transfers. The total is $0.67. One payment is [0x8fa7b14f…](https://basescan.org/tx/0x8fa7b14f5b12011ed0b5126bd9e975cf5eedbebf849d08d21cceecf8ba756efc). The full list is in `docs/evidence/x402_payments.md`. Tests do not send a payment.

## Voice alerts

The terminal shows the mandate, the simulation verdict, open positions, and the card. The approve button stays disabled until the typed code matches the card.

`ENABLE_VOICE_ALERTS` defaults to false. When `ENABLE_VOICE_ALERTS` is true, `alerts.notify` speaks the position alert after the event is emitted. That speech does not approve a trade. The old agent config remains in `backend/voice/`. The swap does not read `backend/voice/`.

## Architecture

```
Browser, Vite and React         FastAPI backend                    Outside
+----------------------+       +---------------------------+      +--------------------------------------+
| Terminal             |<----->| mandate      orchestrator |----->| DexScreener, GeckoTerminal           |
| typed card code      |       | NoopIntelProvider         |      | x402 sellers only if the flag is on  |
| positions, log       |       | cards        guard        |----->| Jupiter, Solana RPC                  |
+----------------------+       | listener     event bus    |----->| Surfpool 8899 and 8999               |
                               +---------------------------+      +--------------------------------------+
```

Card simulation and the emergency exit run in the background. A buy is approved only when the posted code matches the card. `decide` does not call a model. A model failure cannot change the verdict.

## Setup

You need Windows 10, Windows 11, or Linux. You need Python 3.11 or newer, Node.js 20 or newer, and Surfpool 1.7.0.

Copy `.env.example` to `.env` and fill it in. Git ignores `.env`, `secrets/`, keypairs, and `runs/`. Do not commit keys.

```powershell
copy .env.example .env
.\scripts\dev.ps1 -Setup
.\scripts\dev.ps1
.\scripts\dev.ps1 -Mode live
.\scripts\dev.ps1 -Mode mainnet
.\scripts\stop_dev.ps1
```

`scripts/dev.ps1` with no mode is rehearsal. Rehearsal replays saved discovery on a local fork. Rehearsal spends no money. Rehearsal leaves `ENABLE_X402_INTEL` false.

`-Mode live` sets `ENABLE_X402_INTEL` to true. Live mode keeps trades on the fork.

`-Mode mainnet` spends real funds. You type `MAINNET` to continue. Mainnet sets `ENABLE_X402_INTEL` to true.

Linux uses `scripts/dev.sh`. More steps are in `docs/run_on_your_pc.md`.

`python -m pytest -q -m "not live"` passed 508 tests and skipped 1. `cd frontend && npm test -- --run` passed 100 tests.
