# crypto-slack-bot

[![npm version](https://img.shields.io/npm/v/crypto-slack-bot.svg)](https://www.npmjs.com/package/crypto-slack-bot)
[![CI](https://github.com/harbourlark/crypto-slack-bot/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/crypto-slack-bot/actions/workflows/ci.yml)
[![Node >= 20](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

A strict TypeScript `@slack/bolt` Socket Mode bot for live Hyperliquid perpetuals, funding rates, L2 order books, wallet positions, WebSocket price alerts, and 10-exchange spot/perp price comparison. Powered by all 10 active [Siebly](https://siebly.io/) TypeScript exchange SDKs with zero exchange API keys required.

## Architecture

```text
Slack Workspace (Slash Commands + Block Kit)
        |
        v  Socket Mode (@slack/bolt, xoxb + xapp tokens)
crypto-slack-bot (src/index.ts, src/commands.ts, src/blocks.ts)
        |
        +---> src/clients.ts (lazy cached Siebly SDK REST clients across 10 exchanges)
        |        - @siebly/hyperliquid-api, binance, bybit-api, okx-api, bitget-api,
        |          kucoin-api, gateio-api, coinbase-api, @siebly/kraken-api, @siebly/htx-api
        |
        +---> src/hyperliquid.ts (HyperliquidAlertWatcher over @siebly/hyperliquid-api WebSocket allMids)
```

Every public market data call goes through the typed Siebly SDKs with lazy per-exchange client caching (`src/clients.ts`), strict input validation (`src/validation.ts`), and Slack Block Kit formatting (`src/blocks.ts`).

## Slash Commands

| Command | Example | Description |
| --- | --- | --- |
| `/exchanges` | `/exchanges` | Lists all 10 supported exchanges, market formats, and Siebly SDK packages |
| `/price` | `/price BTC` or `/price ETH binance` | Compares live bid, ask, mid price, spread (bps), and latency across all 10 exchanges (or one) |
| `/funding` | `/funding` or `/funding BTC,ETH,SOL 5` | Live Hyperliquid perpetual funding rates (1h and annualised %), mark/oracle prices, OI, and 24h volume |
| `/orderbook` | `/orderbook ETH hyperliquid 5` | Live L2 order book snapshot on any of the 10 supported exchanges |
| `/positions` | `/positions 0xdfc24b077bc1425ad1dea75bcb6f8158e10df303` | Read-only Hyperliquid perpetual account summary, equity, margin, and open positions for any `0x` address |
| `/alert` | `/alert BTC above 100000` | Registers a one-shot Hyperliquid `allMids` WebSocket price alert for the current Slack channel |
| `/alerts` | `/alerts` | Lists active price alerts in the current Slack channel |
| `/unalert` | `/unalert A1` | Cancels an active price alert by ID |

## Quickstart

### 1. Create the Slack App from `manifest.yaml`

1. Open [api.slack.com/apps](https://api.slack.com/apps) and choose **Create New App** -> **From a manifest**.
2. Select your workspace and paste the contents of [`manifest.yaml`](./manifest.yaml) (registers all 8 slash commands, Socket Mode, and `chat:write` + `commands` scopes).
3. Under **Basic Information -> App-Level Tokens**, generate an App-Level Token with `connections:write` (`xapp-...`).
4. Under **OAuth & Permissions**, install the app to your workspace and copy the Bot User OAuth Token (`xoxb-...`).

### 2. Configure and Run

```bash
git clone https://github.com/harbourlark/crypto-slack-bot.git
cd crypto-slack-bot
npm install
cp .env.example .env
# Add SLACK_BOT_TOKEN and SLACK_APP_TOKEN to .env
npm run build
npm start
```

### CLI Options

```bash
node dist/index.js --help       # Print usage and environment variables
node dist/index.js --version    # Print package version
node dist/index.js --testnet    # Query Hyperliquid testnet instead of mainnet
```

### Verify Live Market Data Without Slack Tokens

The smoke script runs the full validation suite, client cache checks, CLI checks, live 10-exchange mainnet queries, Hyperliquid funding/positions/order book checks, and a live Hyperliquid `allMids` WebSocket alert cycle with zero API keys or Slack tokens:

```bash
npm run typecheck
npm run build
npm test
npm run smoke
```

## Programmatic Usage

All market data, Block Kit builders, validation helpers, and client cache controls are exported as a TypeScript library:

```ts
import {
  buildPriceCompareBlocks,
  compareTickers,
  fetchHyperliquidFunding,
  fetchExchangeOrderBook,
  HyperliquidAlertWatcher,
} from 'crypto-slack-bot';

const comparison = await compareTickers('BTC');
const slackPayload = buildPriceCompareBlocks(comparison);
console.log(slackPayload.text);

const funding = await fetchHyperliquidFunding(['BTC', 'ETH', 'SOL'], 5);
console.log(funding);

const book = await fetchExchangeOrderBook('hyperliquid', 'ETH', 5);
console.log(book.bids[0], book.asks[0]);
```

### Zero-Network Analytics Subpath (`crypto-slack-bot/analytics`)

Compute cross-exchange dispersion, L2 order book depth imbalance, Hyperliquid funding aggregates, alert distance, and wallet margin risk without extra network calls:

```ts
import {
  buildComparisonSummaryBlocks,
  buildOrderBookSummaryBlocks,
  buildWalletRiskBlocks,
  compareTickers,
  fetchExchangeOrderBook,
  fetchHyperliquidWallet,
} from 'crypto-slack-bot';
import {
  summariseComparison,
  summariseOrderBookDepth,
  summariseWalletRisk,
} from 'crypto-slack-bot/analytics';

const comparisonSummary = summariseComparison(await compareTickers('BTC'));
const summaryBlocks = buildComparisonSummaryBlocks(comparisonSummary);

const depthSummary = summariseOrderBookDepth(await fetchExchangeOrderBook('hyperliquid', 'ETH', 10), 10);
const depthBlocks = buildOrderBookSummaryBlocks(depthSummary);

const riskSummary = summariseWalletRisk(
  await fetchHyperliquidWallet('0xdfc24b077bc1425ad1dea75bcb6f8158e10df303'),
);
const riskBlocks = buildWalletRiskBlocks(riskSummary);
console.log(summaryBlocks.text, depthBlocks.text, riskBlocks.text);
```

## All 10 Active Siebly SDKs

This bot covers all 10 active TypeScript SDKs maintained by [Siebly](https://siebly.com/) (docs at [docs.siebly.com](https://docs.siebly.com/) and [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/)):

| Exchange | npm Package | GitHub Repository | Default Market Format |
| --- | --- | --- | --- |
| Hyperliquid | `@siebly/hyperliquid-api` | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) | `BTC-PERP` |
| Binance | `binance` | [sieblyio/binance](https://github.com/sieblyio/binance) | `BTCUSDT` |
| Bybit | `bybit-api` | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) | `BTCUSDT` |
| OKX | `okx-api` | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) | `BTC-USDT` |
| Bitget | `bitget-api` | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) | `BTCUSDT` |
| KuCoin | `kucoin-api` | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) | `BTC-USDT` |
| Gate.io | `gateio-api` | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) | `BTC_USDT` |
| Coinbase | `coinbase-api` | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) | `BTC-USD` |
| Kraken | `@siebly/kraken-api` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) | `XBTUSD` |
| HTX | `@siebly/htx-api` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) | `btcusdt` |

## Security and API Key Hygiene

- **Zero exchange credentials by default**: all 8 slash commands use public REST and WebSocket endpoints.
- **Slack token hygiene**: keep `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN` in environment variables or a secrets manager, never committed to git.
- **If you extend this bot with authenticated exchange endpoints**: always configure strict IP whitelists on your exchange API keys, grant only the minimum permissions required for the capabilities you use (read-only where possible, never withdrawal permissions), and use dedicated Hyperliquid API wallets rather than a main wallet private key. See [`SECURITY.md`](./SECURITY.md) for reporting details.

## Troubleshooting

- **`Missing SLACK_BOT_TOKEN or SLACK_APP_TOKEN`**: copy `.env.example` to `.env` and export both tokens before running `npm start`.
- **Slash command times out in Slack**: ensure Socket Mode is enabled in your Slack App settings and your `xapp-` token has the `connections:write` scope.
- **Regional exchange restrictions**: some exchanges restrict public REST requests from specific cloud regions. `/price` uses `Promise.allSettled` so one blocked or slow exchange never prevents the other exchanges from returning.

## Related Flagship Starters

- [harbourlark/hyperliquid-api-mcp](https://github.com/harbourlark/hyperliquid-api-mcp) - MCP server for Hyperliquid perpetuals, spot, vaults, and WebSocket feeds
- [harbourlark/crypto-exchange-mcp-server](https://github.com/harbourlark/crypto-exchange-mcp-server) - Multi-exchange MCP server across all 10 Siebly SDKs
- [harbourlark/crypto-discord-bot](https://github.com/harbourlark/crypto-discord-bot) - Discord.js v14 slash-command bot for Hyperliquid and 10 exchanges
- [harbourlark/crypto-telegram-bot](https://github.com/harbourlark/crypto-telegram-bot) - grammY Telegram bot for Hyperliquid and 10 exchanges
- [harbourlark/tradingview-crypto-webhook](https://github.com/harbourlark/tradingview-crypto-webhook) - TradingView webhook receiver for Hyperliquid and multi-exchange execution
- [harbourlark/hyperliquid-cli](https://github.com/harbourlark/hyperliquid-cli) - Command-line interface for Hyperliquid market data and account inspection

## Licence

MIT - see [`LICENSE`](./LICENSE).
