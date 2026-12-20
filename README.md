# crypto-slack-bot

Strict TypeScript Slack bot built with [`@slack/bolt`](https://github.com/slackapi/bolt-js) (Socket Mode + Block Kit) for live Hyperliquid perpetuals, funding rates, L2 order books, clearinghouse wallet positions, real-time WebSocket price alerts, and 10-exchange price comparison.

All exchange transport, types, and WebSocket management come directly from the typed [Siebly](https://siebly.io) exchange SDKs ([docs.siebly.com](https://docs.siebly.com/) | [siebly.com](https://siebly.com)) with zero hardcoded exchange URLs and zero raw `fetch` calls.

## Slash Commands

| Command | Example | Description |
| --- | --- | --- |
| `/price` | `/price BTC` or `/price ETH hyperliquid` | Compare live mid prices, bid/ask spreads (bps), and round-trip latency across all 10 exchanges or a single venue |
| `/funding` | `/funding` or `/funding BTC,ETH,SOL,HYPE 4` | Live Hyperliquid perpetual funding rates (1h and annualised APR), mark prices, and 24h notional volume |
| `/orderbook` | `/orderbook ETH hyperliquid 5` | Live L2 order book snapshot formatted in a compact Block Kit card |
| `/positions` | `/positions 0xdfc24b077bc1425ad1dea75bcb6f8158e10df303` | Read-only Hyperliquid clearinghouse summary (account value, margin, withdrawable, open orders, top positions) |
| `/alert` | `/alert BTC above 100000` | Subscribe to the live Hyperliquid `allMids` WebSocket stream and post a Block Kit alert when the target crosses |
| `/alerts` | `/alerts` | List active price alerts in the current Slack channel |
| `/unalert` | `/unalert alert-1` | Cancel an active price alert in the current channel |
| `/exchanges` | `/exchanges` | List all 10 supported exchanges and their TypeScript SDK packages |

## Supported Exchanges (All 10 Active Siebly SDKs)

| Exchange | ID | npm Package | GitHub |
| --- | --- | --- | --- |
| Hyperliquid | `hyperliquid` | [`@siebly/hyperliquid-api`](https://docs.siebly.com/hyperliquid/) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| Binance | `binance` | `binance` | [sieblyio/binance](https://github.com/sieblyio/binance) |
| Bybit | `bybit` | `bybit-api` | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| OKX | `okx` | `okx-api` | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |
| Bitget | `bitget` | `bitget-api` | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |
| KuCoin | `kucoin` | `kucoin-api` | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| Gate.io | `gateio` | `gateio-api` | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| Coinbase | `coinbase` | `coinbase-api` | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| Kraken | `kraken` | `@siebly/kraken-api` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| HTX | `htx` | `@siebly/htx-api` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |

## Quick Start

### 1. Create the Slack App from `manifest.yaml`

1. Open [api.slack.com/apps](https://api.slack.com/apps), click **Create New App**, and pick **From a manifest**.
2. Choose your workspace and paste the contents of [`manifest.yaml`](./manifest.yaml).
3. Under **Basic Information -> App-Level Tokens**, generate a token with the `connections:write` scope (`xapp-...`).
4. Under **Install App**, install the app to your workspace and copy the **Bot User OAuth Token** (`xoxb-...`).

### 2. Install and Run

```bash
git clone https://github.com/harbourlark/crypto-slack-bot.git
cd crypto-slack-bot
npm install
cp .env.example .env
# Edit .env with SLACK_BOT_TOKEN and SLACK_APP_TOKEN
npm run build
npm start
```

Because the bot uses Slack Socket Mode, you do not need a public HTTPS webhook URL or reverse proxy to run it locally or in a private VPC.

## Live Mainnet Smoke Test (No Tokens Required)

You can verify all 10 exchanges, Hyperliquid funding, L2 order books, wallet positions, Block Kit payload limits, and a live Hyperliquid `allMids` WebSocket alert trigger against public mainnet with zero Slack tokens and zero exchange API keys:

```bash
npm run smoke
```

## Security Notes

- Every command in this bot uses public, read-only exchange endpoints and requires no exchange API keys.
- If you extend this bot with authenticated exchange endpoints (such as account balances or order management), always restrict exchange API keys with **strict IP whitelists** and grant only the **minimum permissions** needed for the required capabilities. For Hyperliquid authenticated flows, use a dedicated API/agent wallet rather than your main wallet private key.
- Keep `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN` in environment variables or a secret manager and never commit `.env`.

## Documentation

- Hyperliquid SDK docs: [https://docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/)
- Full Siebly SDK docs: [https://docs.siebly.com/](https://docs.siebly.com/)
- Siebly website: [https://siebly.io](https://siebly.io) / [https://siebly.com](https://siebly.com)

## License

MIT
