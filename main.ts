// btc-race-4h-20261129-1500: 1-minute cbBTC (CBBTC/USDC) scalper.
//
// Core: trend-following position sized to (cash - $120), entered when the
// short EMA is clearly above the long EMA and price is above the short EMA,
// exited in full when the trend flips hard. Overlay: a $101 mean-reversion
// slice that buys dips (down 12 bps from the last slice decision) and sells
// rips (up 12 bps), or flips after 10 bars either way; the trend /
// mean-reversion guards gate the sells, so the slice never sells into a
// falling market. Deterministic: no clock, no randomness, stdlib only.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const SLIPPAGE_BPS = 200;
const RESERVE_QUOTE_UNITS = 120_000_000n;
const MIN_CORE_NOTIONAL = 100_000_000n;
const SLICE_NOTIONAL = 101_000_000n;

// All closes are the raw integer closes exactly as the harness sends them;
// EMAs are float64 over those raw integers.
const closes: number[] = [];
let ema8: number | null = null;
let ema24: number | null = null;
let coreOn = false;
let sliceQty = 0n;
let lastSlicePrice: number | null = null;
let lastSliceBar = 0;
let coolUntil = 0;

function reconcileFills(batch: Batch): void {
  for (const fill of batch.fills) {
    if (fill.status !== 'filled') continue;
    if (fill.symbol !== SYMBOL) continue;
    const qty = BigInt(fill.qty);
    if (fill.client_id.startsWith('v')) {
      if (fill.side === 'buy') sliceQty += qty;
      else if (fill.side === 'sell') sliceQty -= qty;
    } else if (fill.client_id.startsWith('x') && fill.side === 'sell') {
      sliceQty = 0n;
    }
  }
  if (sliceQty < 0n) sliceQty = 0n;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    reconcileFills(batch);

    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    const close = Number(BigInt(bar.c));
    const seq = state.seq;

    // History and EMAs, updated with this bar's close first.
    closes.push(close);
    if (closes.length === 8) {
      ema8 = closes.reduce((a, c) => a + c, 0) / 8;
    } else if (closes.length > 8 && ema8 !== null) {
      ema8 += (2 / 9) * (close - ema8);
    }
    if (closes.length === 24) {
      ema24 = closes.reduce((a, c) => a + c, 0) / 24;
    } else if (closes.length > 24 && ema24 !== null) {
      ema24 += (2 / 25) * (close - ema24);
    }

    // First bar seen seeds the overlay reference point.
    if (lastSlicePrice === null) {
      lastSlicePrice = close;
      lastSliceBar = seq;
    }

    // Warm-up bars cannot be traded on; history still builds above.
    if (state.warmingUp) return [];
    if (ema8 === null || ema24 === null) return [];

    const trendBps = (10000 * (ema8 - ema24)) / close;
    const ret24 =
      closes.length >= 25
        ? 10000 * (close / closes[closes.length - 25] - 1)
        : 0;

    // Core entry.
    if (!coreOn && seq >= coolUntil && trendBps > 15 && close > ema8) {
      const notional = state.cash - RESERVE_QUOTE_UNITS;
      if (notional >= MIN_CORE_NOTIONAL) {
        coreOn = true;
        return [
          {
            side: 'buy',
            client_id: `c${seq}`,
            symbol: SYMBOL,
            notional_quote_units: notional,
            max_slippage_bps: SLIPPAGE_BPS,
          },
        ];
      }
    }

    // Core exit: sell everything held.
    if (coreOn && trendBps < -25) {
      const held = state.positions.get(SYMBOL)?.qty ?? 0n;
      if (held > 0n) {
        coreOn = false;
        coolUntil = seq + 10;
        return [
          {
            side: 'sell',
            client_id: `x${seq}`,
            symbol: SYMBOL,
            qty: held,
            max_slippage_bps: SLIPPAGE_BPS,
          },
        ];
      }
      coreOn = false;
      coolUntil = seq + 10;
    }

    // Overlay slice: only when neither core check fired an order.
    // signedBps is the move since the last slice decision in bps: negative
    // is a dip (buy), positive is a rip (sell). The 10-bar stale rule flips
    // the slice either way when the price has not moved enough.
    const signedBps =
      lastSlicePrice !== null
        ? (close - lastSlicePrice) / lastSlicePrice / 0.0001
        : 0;
    const stale = seq - lastSliceBar >= 10;
    const overlayGate = trendBps > -20 && ret24 > -40;

    if (sliceQty === 0n) {
      if (state.cash >= SLICE_NOTIONAL && (signedBps <= -12 || stale)) {
        lastSlicePrice = close;
        lastSliceBar = seq;
        return [
          {
            side: 'buy',
            client_id: `v${seq}`,
            symbol: SYMBOL,
            notional_quote_units: SLICE_NOTIONAL,
            max_slippage_bps: SLIPPAGE_BPS,
          },
        ];
      }
    } else if (sliceQty > 0n) {
      if (overlayGate && (signedBps >= 12 || stale)) {
        const held = state.positions.get(SYMBOL)?.qty ?? 0n;
        const qty = sliceQty < held ? sliceQty : held;
        if (qty > 0n) {
          lastSlicePrice = close;
          lastSliceBar = seq;
          return [
            {
              side: 'sell',
              client_id: `v${seq}`,
              symbol: SYMBOL,
              qty,
              max_slippage_bps: SLIPPAGE_BPS,
            },
          ];
        }
      }
    }

    return [];
  },
});
