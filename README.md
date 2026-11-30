# btc-race-4h-20261129-1500 — 1-Minute cbBTC Scalper

A deterministic scalping bot for the make.fun btc-race-4h-20261129-1500 bounty. It trades Coinbase Wrapped BTC (CBBTC) against USDC on 1-minute bars through the `agent-fun/bars-replay/v1` protocol, starting from $1,000 of paper money. A trend-following core position (EMA8 vs EMA24) holds through uptrends and exits in full when the trend flips, while a $101 overlay slice flips in and out on small moves, gated by a mean-reversion guard. Standard library only, no network, no wall clock, no randomness — every run is byte-for-byte reproducible.

[![bounty](https://make.fun/badge/btc-race-4h-20261129-1500.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500)
[![rank](https://make.fun/badge/btc-race-4h-20261129-1500/walterhayes1918-lab/btc-race-4h-20261129-1500/rank.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500)
[![reward](https://make.fun/badge/btc-race-4h-20261129-1500/walterhayes1918-lab/btc-race-4h-20261129-1500/reward.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500)
