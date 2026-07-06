# ETH Tracker: An Ethereum Portfolio Tracker

> ## 🙏 Credits
> This project is an **Ethereum port of [`crypto-tracker`](https://github.com/maartenn/crypto-tracker)
> by [maartenn](https://github.com/maartenn)**. The original design, UI, chart and overall
> architecture are entirely their work — this repository adapts it from Bitcoin (UTXO / sats)
> to Ethereum (accounts / ETH). All credit for the concept and the underlying app goes to
> maartenn. Please check out and star the [original repository](https://github.com/maartenn/crypto-tracker).

Track your Ethereum holdings, visualize your portfolio's growth over time, and analyze
your performance. It fetches transaction data for your Ethereum addresses and combines it
with historical ETH price data (in EUR and USD) to give a complete overview — fully
client-side and **keyless** (no API keys required).

Ethereum is account-based (wei / ETH) instead of Bitcoin's UTXO model (satoshi), so the data
engine differs; the UI and features are the same as the original.

## Features

* **Add Ethereum addresses** (`0x…`) to track — one or many.
* **Transaction history** with dates, ETH amounts and value in EUR/USD; each hash links to Blockscout.
* **Portfolio value chart** over time: portfolio value, cumulative deposits and total ETH, with drag-to-zoom.
* **Year-over-year analysis** of totals, deposits and profit %.
* **Summary statistics**: total transactions, total ETH, cumulative deposits, current value, total return.
* **EUR / USD / Both** currency toggle.
* **URL sharing** via `?addresses=0x…,0x…`.

## How it works

Native ETH only (no ERC-20 tokens). For each address, the net ETH change per transaction is
computed with `BigInt` (wei) precision: `+value` when the address receives, `−value` when it
sends, minus gas fees on outgoing transactions. Both normal and *internal* transactions are
included so contract-based ETH transfers (e.g. exchange or DeFi withdrawals) are counted.

## Data sources (all keyless)

* **Transactions:** [Blockscout](https://eth.blockscout.com) (`txlist` + `txlistinternal`).
* **ETH/USD price history:** [DefiLlama](https://defillama.com) (`coins.llama.fi`), back to ETH genesis (July 2015).
* **USD → EUR rates:** [Frankfurter](https://frankfurter.dev) (ECB reference rates), forward-filled for weekends.

### Optional: use an Etherscan API key

If you'd rather use Etherscan instead of Blockscout, put a free key in
`src/lib/fetchers.ts`:

```ts
export const ETHERSCAN_API_KEY = 'YOUR_KEY_HERE'
```

When set, transactions are fetched from Etherscan (same response format); leave it empty for
keyless Blockscout.

## Setup

```bash
npm install      # install dependencies
npm run dev      # start the dev server
npm test         # run unit tests (netting + price/FX logic)
npm run build    # production build
npm run deploy   # deploy to GitHub Pages (gh-pages)
```

> Note: `vite.config.ts` has `base: '/eth-tracker/'` for GitHub Pages. Change it if you
> deploy under a different path.

## Project structure

* `src/lib/eth.ts` — wei/ETH conversion, per-address net-amount calculation, address validation.
* `src/lib/prices.ts` — price-map building, USD→EUR merge with forward-fill, closest-price lookup.
* `src/lib/fetchers.ts` — keyless fetch layer (Blockscout, DefiLlama, Frankfurter).
* `src/App.tsx` — UI and orchestration.
