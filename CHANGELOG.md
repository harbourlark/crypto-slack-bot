# Changelog

## 0.2.0 - 2026-12-22

- Added pure zero-network `crypto-slack-bot/analytics` subpath (`src/analytics.ts`, also re-exported from root) with `summariseComparison`, `summariseOrderBookDepth`, `summariseFundingRows`, `evaluatePriceAlert`, and `summariseWalletRisk`.
- Added three additive Slack Block Kit summary formatters in `src/blocks.ts`: `buildComparisonSummaryBlocks`, `buildOrderBookSummaryBlocks`, and `buildWalletRiskBlocks`.
- Added deterministic `node:test` unit test suite in `tests/analytics.test.mjs` wired into `npm test`, `prepublishOnly`, and Node 20/22 GitHub Actions CI.
- Extended `src/smoke.ts` with live mainnet analytics and summary Block Kit assertions across all 10 active Siebly SDKs.

## 0.1.1 - 2026-12-21

- Added lazy per-exchange Siebly SDK REST client cache in `src/clients.ts` (`getPublicClient()`, `getHyperliquidClient()`, `clearClientCache()`, `publicClientCacheSize()`), eliminating per-command client re-instantiation across `src/exchanges.ts` and `src/hyperliquid.ts`.
- Added strict input validation and exchange deduplication in `src/validation.ts` (`ValidationError`, `validateSymbol`, `validateDepth`, `validateLimit`, `validateTimeoutMs`, `validateEvmAddress`, `dedupeExchanges`) wired through `src/exchanges.ts`, `src/hyperliquid.ts`, and `src/commands.ts`.
- Hardened `src/index.ts` with a `realpathSync`-guarded CLI entrypoint, `parseCliArgs()` (`--testnet`, `--mainnet`, `--version`, `--help`, exit code 2 on unknown flags), and full programmatic exports.
- Updated `package.json` with `author`, `bin`, `exports`, `types`, clean `files` list excluding `dist/smoke.*`, `prepublishOnly`, and expanded keywords across all 10 active Siebly SDKs.
- Expanded `src/smoke.ts` to 12 live mainnet + unit verification checks covering client caching, validation, slash-command parsers, CLI flags, all 10 exchanges, Hyperliquid funding/orderbook/wallet positions, and live `allMids` WebSocket alerts.
- Expanded `README.md` with architecture diagram, full 10-SDK table, security/API-key hygiene guidance, troubleshooting, and flagship cross-links; added `SECURITY.md`, `CONTRIBUTING.md`, and `CHANGELOG.md`.

## 0.1.0 - 2026-12-20

- Initial release of `crypto-slack-bot` with `@slack/bolt` Socket Mode, Block Kit formatters, `manifest.yaml`, 8 slash commands, and live Hyperliquid `allMids` WebSocket alerts across all 10 active Siebly SDKs.
