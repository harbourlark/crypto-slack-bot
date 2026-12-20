import assert from 'node:assert/strict';
import {
  buildAlertCreatedBlocks,
  buildAlertsListBlocks,
  buildAlertTriggeredBlocks,
  buildExchangesBlocks,
  buildFundingBlocks,
  buildOrderBookBlocks,
  buildPositionsBlocks,
  buildPriceCompareBlocks,
  type SlackMessagePayload,
} from './blocks.js';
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
import { ALL_EXCHANGES, type TriggeredPriceAlert } from './types.js';

const HLP_VAULT_ADDRESS = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303';

function assertValidSlackPayload(label: string, payload: SlackMessagePayload): void {
  assert.ok(payload.text.length > 0, `${label}: fallback text must be non-empty`);
  assert.ok(payload.blocks.length > 0 && payload.blocks.length <= 50, `${label}: block count out of Slack range`);
  for (const block of payload.blocks) {
    if (block.type === 'header') {
      assert.ok(block.text.text.length <= 150, `${label}: header exceeds 150 chars`);
    }
    if (block.type === 'section' && block.text) {
      assert.ok(block.text.text.length <= 3000, `${label}: section text exceeds 3000 chars`);
    }
  }
}

async function run(): Promise<void> {
  console.log('1/7 Checking slash command argument parsers...');
  const pArgs = parsePriceArgs('eth hyperliquid');
  assert.equal(pArgs.symbol, 'ETH');
  assert.deepEqual(pArgs.exchanges, ['hyperliquid']);
  const fArgs = parseFundingArgs('BTC,ETH,SOL 5');
  assert.deepEqual(fArgs.coins, ['BTC', 'ETH', 'SOL']);
  assert.equal(fArgs.limit, 5);
  const obArgs = parseOrderBookArgs('ETH hyperliquid 5');
  assert.equal(obArgs.symbol, 'ETH');
  assert.equal(obArgs.exchange, 'hyperliquid');
  assert.equal(obArgs.depth, 5);
  const aArgs = parseAlertArgs('BTC above 1');
  assert.equal(aArgs.ok, true);
  console.log('    OK: parsers verified');

  console.log('2/7 Checking /exchanges and /alerts Block Kit payloads...');
  const exPayload = buildExchangesBlocks();
  assertValidSlackPayload('/exchanges', exPayload);
  const emptyAlertsPayload = buildAlertsListBlocks([]);
  assertValidSlackPayload('/alerts', emptyAlertsPayload);
  console.log(`    OK: /exchanges (${exPayload.blocks.length} blocks), /alerts (${emptyAlertsPayload.blocks.length} blocks)`);

  console.log('3/7 Fetching live /price BTC across all 10 active Siebly SDKs...');
  const compared = await compareTickers('BTC', [...ALL_EXCHANGES]);
  const pricePayload = buildPriceCompareBlocks(compared);
  assertValidSlackPayload('/price', pricePayload);
  console.log(
    `    OK: ${compared.tickers.length}/${ALL_EXCHANGES.length} exchanges ok, ${compared.errors.length} errors`,
  );
  if (compared.errors.length > 0) {
    console.log('    Errors:', compared.errors);
  }
  assert.equal(compared.tickers.length, ALL_EXCHANGES.length, 'Expected all 10 exchanges to return a BTC quote');
  const mids = compared.tickers.map((t) => t.midPrice);
  console.log(`    BTC range: $${Math.min(...mids).toFixed(2)} - $${Math.max(...mids).toFixed(2)}`);

  console.log('4/7 Fetching live Hyperliquid /funding (BTC, ETH, SOL, HYPE)...');
  const funding = await fetchHyperliquidFunding(['BTC', 'ETH', 'SOL', 'HYPE'], 4);
  assert.ok(funding.length >= 3, 'Expected at least 3 Hyperliquid funding rows');
  const fundingPayload = buildFundingBlocks(funding);
  assertValidSlackPayload('/funding', fundingPayload);
  const btcFunding = funding.find((r) => r.coin === 'BTC');
  console.log(
    `    OK: ${funding.length} rows, BTC mark=$${btcFunding?.markPrice.toFixed(2)} APR=${btcFunding?.fundingRateAnnualisedPct}%`,
  );

  console.log('5/7 Fetching live Hyperliquid /orderbook ETH (depth 5)...');
  const book = await fetchExchangeOrderBook('hyperliquid', 'ETH', 5);
  assert.ok(book.bids.length > 0 && book.asks.length > 0, 'Expected non-empty ETH order book');
  const bookPayload = buildOrderBookBlocks(book);
  assertValidSlackPayload('/orderbook', bookPayload);
  console.log(
    `    OK: ETH bid=${book.bids[0]?.price} ask=${book.asks[0]?.price} (${book.latencyMs}ms)`,
  );

  console.log('6/7 Fetching live Hyperliquid /positions for HLP vault...');
  const wallet = await fetchHyperliquidWallet(HLP_VAULT_ADDRESS);
  assert.ok(wallet.accountValue > 0, 'Expected positive account value for HLP vault');
  const posPayload = buildPositionsBlocks(wallet);
  assertValidSlackPayload('/positions', posPayload);
  console.log(
    `    OK: accountValue=$${wallet.accountValue.toFixed(2)}, positions=${wallet.positions.length}, openOrders=${wallet.openOrderCount}`,
  );

  console.log('7/7 Testing live Hyperliquid allMids WebSocket alert trigger...');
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
      })
      .catch((err) => {
        clearTimeout(timer);
        manager.close();
        reject(err);
      });
  });

  const alertPayload = buildAlertTriggeredBlocks(triggered);
  assertValidSlackPayload('/alert triggered', alertPayload);
  console.log(`    OK: triggered ${triggered.coin} at observed mid ${triggered.observedPrice}`);
  console.log('\nAll 7/7 live mainnet smoke checks passed.');
  process.exit(0);
}

run().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
