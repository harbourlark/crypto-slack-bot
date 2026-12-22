import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluatePriceAlert,
  summariseComparison,
  summariseFundingRows,
  summariseOrderBookDepth,
  summariseWalletRisk,
} from '../dist/analytics.js';
import {
  buildComparisonSummaryBlocks,
  buildOrderBookSummaryBlocks,
  buildWalletRiskBlocks,
} from '../dist/index.js';

test('summariseComparison computes dispersion, median, tightest spread, and fastest venue', () => {
  const result = {
    symbol: 'BTC',
    tickers: [
      { exchange: 'hyperliquid', market: 'BTC-PERP', symbol: 'BTC', bestBid: 100000, bestAsk: 100002, midPrice: 100001, spreadBps: 0.2, latencyMs: 85 },
      { exchange: 'binance', market: 'BTCUSDT', symbol: 'BTC', bestBid: 100010, bestAsk: 100012, midPrice: 100011, spreadBps: 0.2, latencyMs: 60 },
      { exchange: 'kraken', market: 'XBTUSD', symbol: 'BTC', bestBid: 99990, bestAsk: 100010, midPrice: 100000, spreadBps: 2.0, latencyMs: 140 },
    ],
    errors: [{ exchange: 'htx', message: 'timeout' }],
  };

  const summary = summariseComparison(result);
  assert.equal(summary.venueCount, 3);
  assert.equal(summary.errorCount, 1);
  assert.equal(summary.lowestMid?.exchange, 'kraken');
  assert.equal(summary.highestMid?.exchange, 'binance');
  assert.equal(summary.medianMid, 100001);
  assert.equal(summary.crossVenueSpreadUsd, 11);
  assert.equal(summary.fastestVenue?.exchange, 'binance');

  const payload = buildComparisonSummaryBlocks(summary);
  assert.ok(payload.text.includes('BTC'));
  assert.ok(payload.blocks.length >= 3);

  const empty = summariseComparison({ symbol: 'ETH', tickers: [], errors: [] });
  assert.equal(empty.venueCount, 0);
  assert.equal(empty.medianMid, null);
  assert.ok(buildComparisonSummaryBlocks(empty).blocks.length >= 2);
});

test('summariseOrderBookDepth calculates bid/ask depth, imbalance, and VWAP', () => {
  const book = {
    exchange: 'hyperliquid',
    market: 'ETH-PERP',
    symbol: 'ETH',
    bids: [
      { price: 3000, size: 10 },
      { price: 2999, size: 20 },
    ],
    asks: [
      { price: 3001, size: 5 },
      { price: 3002, size: 5 },
    ],
    latencyMs: 75,
    timestampMs: Date.now(),
  };

  const summary = summariseOrderBookDepth(book, 2);
  assert.equal(summary.levelsEvaluated, 2);
  assert.equal(summary.bestBid, 3000);
  assert.equal(summary.bestAsk, 3001);
  assert.equal(summary.midPrice, 3000.5);
  assert.equal(summary.bidDepthBase, 30);
  assert.equal(summary.askDepthBase, 10);
  assert.ok(summary.imbalanceRatio > 0.4);
  assert.ok(summary.vwapBid !== null && summary.vwapBid < 3000);
  assert.ok(summary.vwapAsk !== null && summary.vwapAsk > 3001);

  const payload = buildOrderBookSummaryBlocks(summary);
  assert.ok(payload.text.includes('ETH-PERP'));
  assert.ok(payload.blocks.length >= 3);
});

test('summariseFundingRows aggregates positive, negative, and flat funding rates', () => {
  const rows = [
    { coin: 'BTC', markPrice: 100000, oraclePrice: 100000, midPrice: 100000, fundingRate1h: 0.0001, fundingRateAnnualisedPct: 87.6, openInterest: 1000, dayNotionalVolumeUsd: 500_000_000 },
    { coin: 'SOL', markPrice: 200, oraclePrice: 200, midPrice: 200, fundingRate1h: -0.00005, fundingRateAnnualisedPct: -43.8, openInterest: 50000, dayNotionalVolumeUsd: 200_000_000 },
    { coin: 'ETH', markPrice: 3000, oraclePrice: 3000, midPrice: 3000, fundingRate1h: 0, fundingRateAnnualisedPct: 0, openInterest: 10000, dayNotionalVolumeUsd: 300_000_000 },
  ];

  const summary = summariseFundingRows(rows);
  assert.equal(summary.count, 3);
  assert.equal(summary.positiveCount, 1);
  assert.equal(summary.negativeCount, 1);
  assert.equal(summary.flatCount, 1);
  assert.equal(summary.highestPositive?.coin, 'BTC');
  assert.equal(summary.lowestNegative?.coin, 'SOL');
  assert.equal(summary.totalDayVolumeUsd, 1_000_000_000);

  const empty = summariseFundingRows([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.highestPositive, null);
});

test('evaluatePriceAlert checks above and below thresholds and validates inputs', () => {
  const hitAbove = evaluatePriceAlert({ coin: 'BTC', direction: 'above', targetPrice: 100000 }, 100500);
  assert.equal(hitAbove.triggered, true);
  assert.equal(hitAbove.distanceUsd, 500);
  assert.equal(hitAbove.distanceBps, 50);

  const missAbove = evaluatePriceAlert({ coin: 'BTC', direction: 'above', targetPrice: 100000 }, 99500);
  assert.equal(missAbove.triggered, false);

  const hitBelow = evaluatePriceAlert({ coin: 'ETH', direction: 'below', targetPrice: 3000 }, 3000);
  assert.equal(hitBelow.triggered, true);
  assert.equal(hitBelow.distanceUsd, 0);

  assert.throws(() => evaluatePriceAlert({ coin: 'BTC', direction: 'above', targetPrice: 100000 }, 0));
});

test('summariseWalletRisk calculates leverage, margin utilisation, and closest liquidation', () => {
  const overview = {
    address: '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303',
    network: 'mainnet',
    accountValue: 100_000,
    totalNotional: 250_000,
    totalMarginUsed: 25_000,
    withdrawable: 75_000,
    openOrderCount: 4,
    positions: [
      { coin: 'BTC', side: 'LONG', size: 1.5, entryPx: 98000, markPx: 100000, positionValue: 150_000, unrealizedPnl: 3000, returnOnEquityPct: 12, leverage: '5x cross', liquidationPx: 80000 },
      { coin: 'ETH', side: 'SHORT', size: 33.3, entryPx: 3100, markPx: 3000, positionValue: 100_000, unrealizedPnl: 3330, returnOnEquityPct: 15, leverage: '5x cross', liquidationPx: 3300 },
    ],
  };

  const summary = summariseWalletRisk(overview);
  assert.equal(summary.marginUtilisationPct, 25);
  assert.equal(summary.effectiveLeverage, 2.5);
  assert.equal(summary.longCount, 1);
  assert.equal(summary.shortCount, 1);
  assert.equal(summary.totalUnrealizedPnl, 6330);
  assert.equal(summary.largestPosition?.coin, 'BTC');
  assert.equal(summary.closestLiquidation?.coin, 'ETH');
  assert.equal(summary.closestLiquidation?.distancePct, 10);

  const payload = buildWalletRiskBlocks(summary);
  assert.ok(payload.text.includes('2.50x'));
  assert.ok(payload.blocks.length >= 3);
});
