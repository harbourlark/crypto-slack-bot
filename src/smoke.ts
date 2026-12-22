import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  buildAlertCreatedBlocks,
  buildAlertsListBlocks,
  buildAlertTriggeredBlocks,
  buildComparisonSummaryBlocks,
  buildOrderBookSummaryBlocks,
  buildWalletRiskBlocks,
  buildExchangesBlocks,
  buildFundingBlocks,
  buildOrderBookBlocks,
  buildPositionsBlocks,
  buildPriceCompareBlocks,
  type SlackMessagePayload,
} from './blocks.js';
import {
  evaluatePriceAlert,
  summariseComparison,
  summariseFundingRows,
  summariseOrderBookDepth,
  summariseWalletRisk,
} from './analytics.js';
import {
  clearClientCache,
  getHyperliquidClient,
  getPublicClient,
  publicClientCacheSize,
} from './clients.js';
import {
  parseAlertArgs,
  parseFundingArgs,
  parseOrderBookArgs,
  parsePriceArgs,
} from './commands.js';
import { compareTickers, fetchExchangeOrderBook } from './exchanges.js';
import {
  fetchHyperliquidFunding,
  fetchHyperliquidWallet,
  HyperliquidAlertWatcher,
} from './hyperliquid.js';
import type { ExchangeId, TriggeredPriceAlert } from './types.js';
import {
  dedupeExchanges,
  validateDepth,
  validateEvmAddress,
  validateLimit,
  validateSymbol,
  validateTimeoutMs,
  ValidationError,
} from './validation.js';

// Hyperliquid HLP vault address (public mainnet vault, read-only query)
const HLP_VAULT_ADDRESS = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303';

function assertValidSlackPayload(label: string, payload: SlackMessagePayload): void {
  assert.ok(payload.text && payload.text.trim().length > 0, `${label}: missing fallback text`);
  assert.ok(Array.isArray(payload.blocks) && payload.blocks.length > 0, `${label}: empty blocks array`);
  assert.ok(payload.blocks.length <= 50, `${label}: exceeds Slack 50-block limit`);
  const serialized = JSON.stringify(payload.blocks);
  assert.ok(serialized.length > 20, `${label}: blocks serialized too short`);
}

let passed = 0;
function pass(label: string): void {
  passed += 1;
  console.log(`  [${passed}] PASS: ${label}`);
}

async function run(): Promise<void> {
  console.log('Running crypto-slack-bot verification suite (zero API keys)...\n');

  // 1. Client cache reuse and reset
  clearClientCache();
  assert.equal(publicClientCacheSize(), 0);
  const hlA = getPublicClient('hyperliquid');
  const hlB = getHyperliquidClient(false);
  const hlTest = getHyperliquidClient(true);
  const binA = getPublicClient('binance');
  const binB = getPublicClient('binance');
  assert.strictEqual(hlA, hlB);
  assert.notStrictEqual(hlA, hlTest);
  assert.strictEqual(binA, binB);
  assert.equal(publicClientCacheSize(), 3);
  clearClientCache();
  assert.equal(publicClientCacheSize(), 0);
  pass('Client cache reuse, mainnet/testnet separation, and clearClientCache()');

  // 2. Input validation and deduplication
  assert.equal(validateSymbol('btc-usdt'), 'BTC');
  assert.equal(validateSymbol('eth/usd'), 'ETH');
  assert.equal(validateSymbol('sol-perp'), 'SOL');
  assert.deepEqual(dedupeExchanges(['hyperliquid', 'binance', 'hyperliquid', 'htx']), [
    'hyperliquid',
    'binance',
    'htx',
  ]);
  assert.equal(validateDepth(10), 10);
  assert.equal(validateLimit(15), 15);
  assert.equal(validateTimeoutMs(5000), 5000);
  assert.equal(validateEvmAddress(`  ${HLP_VAULT_ADDRESS}  `), HLP_VAULT_ADDRESS);
  pass('Symbol normalisation, exchange deduplication, depth/limit/timeout/EVM validation');

  // 3. Rejection checks
  assert.throws(() => validateSymbol('BTC$$$'), ValidationError);
  assert.throws(() => validateDepth(0), ValidationError);
  assert.throws(() => validateLimit(99), ValidationError);
  assert.throws(() => validateTimeoutMs(100), ValidationError);
  assert.throws(() => validateEvmAddress('0x1234'), ValidationError);
  assert.throws(() => dedupeExchanges([]), ValidationError);
  assert.throws(() => dedupeExchanges(['unknown' as ExchangeId]), ValidationError);
  pass('Validation rejects invalid symbols, ranges, timeouts, EVM addresses, and exchanges');

  // 4. Slash command argument parsers
  assert.deepEqual(parsePriceArgs('eth binance'), { symbol: 'ETH', exchanges: ['binance'] });
  assert.equal(parsePriceArgs('btc').exchanges.length, 10);
  assert.throws(() => parsePriceArgs('btc nonexistent'), ValidationError);
  assert.deepEqual(parseFundingArgs('btc,eth,btc 5'), { coins: ['BTC', 'ETH'], limit: 5 });
  assert.deepEqual(parseOrderBookArgs('sol okx 8'), { symbol: 'SOL', exchange: 'okx', depth: 8 });
  assert.throws(() => parseOrderBookArgs('sol nope 5'), ValidationError);
  assert.deepEqual(parseAlertArgs('BTC above 100000'), {
    ok: true,
    coin: 'BTC',
    direction: 'above',
    targetPrice: 100000,
  });
  assert.equal(parseAlertArgs('BTC sideways 100').ok, false);
  pass('Slash command parsers (/price, /funding, /orderbook, /alert) valid and error paths');

  // 5. CLI flags (--help, --version, unknown flag exit code 2)
  const indexPath = fileURLToPath(new URL('./index.js', import.meta.url));
  const helpOut = execFileSync(process.execPath, [indexPath, '--help'], { encoding: 'utf8' });
  assert.ok(helpOut.includes('crypto-slack-bot') && helpOut.includes('--testnet'));
  const verOut = execFileSync(process.execPath, [indexPath, '--version'], { encoding: 'utf8' }).trim();
  assert.match(verOut, /^\d+\.\d+\.\d+/);
  let badExitCode = 0;
  try {
    execFileSync(process.execPath, [indexPath, '--does-not-exist'], { stdio: 'pipe' });
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'status' in err && typeof err.status === 'number') {
      badExitCode = err.status;
    }
  }
  assert.equal(badExitCode, 2, 'Unknown CLI flag must exit with code 2');
  pass(`CLI flags (--help, --version=${verOut}, unknown flag exit code 2)`);

  // 6. /exchanges Block Kit payload
  const exchangesPayload = buildExchangesBlocks();
  assertValidSlackPayload('/exchanges', exchangesPayload);
  pass(`/exchanges Block Kit payload (${exchangesPayload.blocks.length} blocks, all 10 active Siebly SDKs)`);

  // 7. Live 10-exchange BTC price comparison (/price)
  const priceResult = await compareTickers('BTC');
  const pricePayload = buildPriceCompareBlocks(priceResult);
  assertValidSlackPayload('/price', pricePayload);
  assert.ok(
    priceResult.tickers.length >= 8,
    `Expected at least 8 live exchanges, got ${priceResult.tickers.length}`,
  );
  assert.ok(publicClientCacheSize() >= 8, 'Expected cached public clients across queried exchanges');
  pass(
    `/price BTC live mainnet: ${priceResult.tickers.length}/10 exchanges responded (best spread: ${priceResult.tickers[0]?.exchange} ${priceResult.tickers[0]?.spreadBps} bps)`,
  );

  // 8. Live Hyperliquid perpetual funding rates (/funding)
  const fundingRows = await fetchHyperliquidFunding(undefined, 5);
  assert.equal(fundingRows.length, 5);
  const fundingPayload = buildFundingBlocks(fundingRows);
  assertValidSlackPayload('/funding', fundingPayload);
  pass(
    `/funding live mainnet: ${fundingRows.length} rows (top volume: ${fundingRows[0]?.coin} @ ${fundingRows[0]?.fundingRateAnnualisedPct}%/yr)`,
  );

  // 9. Live Hyperliquid L2 order book (/orderbook ETH hyperliquid 5)
  const hlBook = await fetchExchangeOrderBook('hyperliquid', 'ETH', 5);
  assert.ok(hlBook.bids.length > 0 && hlBook.asks.length > 0);
  const hlBookPayload = buildOrderBookBlocks(hlBook);
  assertValidSlackPayload('/orderbook hyperliquid', hlBookPayload);
  pass(`/orderbook ETH hyperliquid: ${hlBook.bids.length} bids / ${hlBook.asks.length} asks (${hlBook.latencyMs}ms)`);

  // 10. Live Binance spot order book (/orderbook BTC binance 5)
  const binBook = await fetchExchangeOrderBook('binance', 'BTC', 5);
  assert.ok(binBook.bids.length > 0 && binBook.asks.length > 0);
  const binBookPayload = buildOrderBookBlocks(binBook);
  assertValidSlackPayload('/orderbook binance', binBookPayload);
  pass(`/orderbook BTC binance: ${binBook.bids.length} bids / ${binBook.asks.length} asks (${binBook.latencyMs}ms)`);

  // 11. Live Hyperliquid wallet positions (/positions HLP vault)
  const wallet = await fetchHyperliquidWallet(HLP_VAULT_ADDRESS);
  const walletPayload = buildPositionsBlocks(wallet);
  assertValidSlackPayload('/positions', walletPayload);
  pass(
    `/positions HLP vault: accountValue=$${Math.round(wallet.accountValue).toLocaleString('en-US')}, ${wallet.positions.length} open positions`,
  );

  // 11b. Live zero-network analytics + summary Block Kit builders across mainnet snapshots
  const compSummary = summariseComparison(priceResult);
  assert.equal(compSummary.venueCount, priceResult.tickers.length);
  assertValidSlackPayload('analytics comparison summary', buildComparisonSummaryBlocks(compSummary));

  const hlDepth = summariseOrderBookDepth(hlBook, 5);
  assert.ok(hlDepth.levelsEvaluated > 0 && hlDepth.midPrice !== null);
  assertValidSlackPayload('analytics orderbook summary', buildOrderBookSummaryBlocks(hlDepth));

  const fundingSummary = summariseFundingRows(fundingRows);
  assert.equal(fundingSummary.count, fundingRows.length);

  const walletRisk = summariseWalletRisk(wallet);
  assert.equal(walletRisk.positionCount, wallet.positions.length);
  assertValidSlackPayload('analytics wallet risk', buildWalletRiskBlocks(walletRisk));
  pass(
    `analytics subpath: comparison (${compSummary.venueCount} venues, ${compSummary.crossVenueSpreadBps} bps), depth (${hlDepth.bidSharePct}% bid), funding (${fundingSummary.count} markets), wallet risk (${walletRisk.effectiveLeverage}x)`,
  );

  // 12. Live Hyperliquid allMids WebSocket alert lifecycle (/alert, /alerts, /unalert, trigger, teardown)
  const triggered = await new Promise<TriggeredPriceAlert>((resolve, reject) => {
    const timer = setTimeout(() => {
      manager.close();
      reject(new Error('Timed out waiting for Hyperliquid allMids WebSocket alert'));
    }, 15_000);

    const manager = new HyperliquidAlertWatcher({
      onTrigger: (alert) => {
        clearTimeout(timer);
        manager.close();
        resolve(alert);
      },
      onError: (err) => {
        clearTimeout(timer);
        manager.close();
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    });

    void manager
      .addAlert('C_SMOKE_TEST', 'BTC', 'above', 1)
      .then((created) => {
        assertValidSlackPayload('/alert created', buildAlertCreatedBlocks(created));
        const active = manager.listAlerts('C_SMOKE_TEST');
        assert.equal(active.length, 1);
        assertValidSlackPayload('/alerts list', buildAlertsListBlocks(active));
      })
      .catch((err) => {
        clearTimeout(timer);
        manager.close();
        reject(err);
      });
  });

  const alertEval = evaluatePriceAlert(triggered, triggered.observedPrice);
  assert.equal(alertEval.triggered, true);
  const alertPayload = buildAlertTriggeredBlocks(triggered);
  assertValidSlackPayload('/alert triggered', alertPayload);
  pass(`/alert live Hyperliquid allMids WebSocket: triggered ${triggered.coin} at mid ${triggered.observedPrice} + clean teardown`);

  console.log(`\nAll ${passed}/${passed} checks passed.`);
  process.exit(0);
}

run().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
