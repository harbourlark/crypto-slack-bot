import type {
  AlertDirection,
  CompareTickersResult,
  ExchangeId,
  ExchangeTicker,
  HyperliquidFundingRow,
  HyperliquidWalletOverview,
  HyperliquidWalletPosition,
  NormalizedOrderBook,
  PriceAlert,
} from './types.js';

export interface ComparisonSummary {
  symbol: string;
  venueCount: number;
  errorCount: number;
  lowestMid: { exchange: ExchangeId; price: number } | null;
  highestMid: { exchange: ExchangeId; price: number } | null;
  medianMid: number | null;
  crossVenueSpreadUsd: number;
  crossVenueSpreadBps: number;
  tightestSpread: { exchange: ExchangeId; spreadBps: number } | null;
  widestSpread: { exchange: ExchangeId; spreadBps: number } | null;
  averageSpreadBps: number;
  averageLatencyMs: number;
  fastestVenue: { exchange: ExchangeId; latencyMs: number } | null;
}

export interface OrderBookDepthSummary {
  exchange: ExchangeId;
  symbol: string;
  market: string;
  levelsEvaluated: number;
  bestBid: number | null;
  bestAsk: number | null;
  midPrice: number | null;
  spreadUsd: number;
  spreadBps: number;
  bidDepthBase: number;
  askDepthBase: number;
  bidDepthNotionalUsd: number;
  askDepthNotionalUsd: number;
  imbalanceRatio: number;
  bidSharePct: number;
  vwapBid: number | null;
  vwapAsk: number | null;
}

export interface FundingSummary {
  count: number;
  positiveCount: number;
  negativeCount: number;
  flatCount: number;
  highestPositive: { coin: string; fundingRate1h: number; annualisedPct: number } | null;
  lowestNegative: { coin: string; fundingRate1h: number; annualisedPct: number } | null;
  average1hRate: number;
  averageAnnualisedPct: number;
  totalOpenInterest: number;
  totalDayVolumeUsd: number;
}

export interface AlertEvaluation {
  coin: string;
  direction: AlertDirection;
  targetPrice: number;
  observedPrice: number;
  triggered: boolean;
  distanceUsd: number;
  distanceBps: number;
}

export interface ClosestLiquidationInfo {
  coin: string;
  side: 'LONG' | 'SHORT';
  markPx: number;
  liquidationPx: number;
  distancePct: number;
}

export interface WalletRiskSummary {
  address: string;
  network: 'mainnet' | 'testnet';
  accountValue: number;
  totalNotional: number;
  totalMarginUsed: number;
  withdrawable: number;
  marginUtilisationPct: number;
  effectiveLeverage: number;
  positionCount: number;
  longCount: number;
  shortCount: number;
  totalUnrealizedPnl: number;
  largestPosition: { coin: string; side: 'LONG' | 'SHORT'; positionValue: number } | null;
  closestLiquidation: ClosestLiquidationInfo | null;
}

function round(value: number, decimals = 6): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function median(sorted: readonly number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Pure zero-network analytics across a multi-exchange price comparison result.
 */
export function summariseComparison(result: CompareTickersResult): ComparisonSummary {
  const valid: ExchangeTicker[] = result.tickers.filter(
    (t) => Number.isFinite(t.midPrice) && t.midPrice > 0,
  );

  if (valid.length === 0) {
    return {
      symbol: result.symbol,
      venueCount: 0,
      errorCount: result.errors.length,
      lowestMid: null,
      highestMid: null,
      medianMid: null,
      crossVenueSpreadUsd: 0,
      crossVenueSpreadBps: 0,
      tightestSpread: null,
      widestSpread: null,
      averageSpreadBps: 0,
      averageLatencyMs: 0,
      fastestVenue: null,
    };
  }

  const byMid = [...valid].sort((a, b) => a.midPrice - b.midPrice);
  const lowest = byMid[0];
  const highest = byMid[byMid.length - 1];
  const med = median(byMid.map((t) => t.midPrice));

  const crossSpreadUsd = Math.max(0, highest.midPrice - lowest.midPrice);
  const crossSpreadBps = lowest.midPrice > 0 ? (crossSpreadUsd / lowest.midPrice) * 10_000 : 0;

  const bySpread = [...valid].sort((a, b) => a.spreadBps - b.spreadBps);
  const tightest = bySpread[0];
  const widest = bySpread[bySpread.length - 1];

  const byLatency = [...valid].sort((a, b) => a.latencyMs - b.latencyMs);
  const fastest = byLatency[0];

  const avgSpread = valid.reduce((sum, t) => sum + t.spreadBps, 0) / valid.length;
  const avgLatency = valid.reduce((sum, t) => sum + t.latencyMs, 0) / valid.length;

  return {
    symbol: result.symbol,
    venueCount: valid.length,
    errorCount: result.errors.length,
    lowestMid: { exchange: lowest.exchange, price: lowest.midPrice },
    highestMid: { exchange: highest.exchange, price: highest.midPrice },
    medianMid: med === null ? null : round(med, 8),
    crossVenueSpreadUsd: round(crossSpreadUsd, 8),
    crossVenueSpreadBps: round(crossSpreadBps, 4),
    tightestSpread: { exchange: tightest.exchange, spreadBps: round(tightest.spreadBps, 4) },
    widestSpread: { exchange: widest.exchange, spreadBps: round(widest.spreadBps, 4) },
    averageSpreadBps: round(avgSpread, 4),
    averageLatencyMs: Math.round(avgLatency),
    fastestVenue: { exchange: fastest.exchange, latencyMs: Math.round(fastest.latencyMs) },
  };
}

/**
 * Pure zero-network L2 depth, imbalance, and VWAP summary for a normalised order book.
 */
export function summariseOrderBookDepth(
  book: NormalizedOrderBook,
  levels = 10,
): OrderBookDepthSummary {
  const cap = Number.isInteger(levels) && levels > 0 ? levels : 10;
  const bids = book.bids.slice(0, cap).filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.price > 0 && l.size > 0);
  const asks = book.asks.slice(0, cap).filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.price > 0 && l.size > 0);

  const bestBid = bids.length > 0 ? bids[0].price : null;
  const bestAsk = asks.length > 0 ? asks[0].price : null;
  const midPrice = bestBid !== null && bestAsk !== null ? (bestBid + bestAsk) / 2 : null;
  const spreadUsd = bestBid !== null && bestAsk !== null ? Math.max(0, bestAsk - bestBid) : 0;
  const spreadBps = midPrice && midPrice > 0 ? (spreadUsd / midPrice) * 10_000 : 0;

  let bidDepthBase = 0;
  let bidDepthNotionalUsd = 0;
  for (const level of bids) {
    bidDepthBase += level.size;
    bidDepthNotionalUsd += level.price * level.size;
  }

  let askDepthBase = 0;
  let askDepthNotionalUsd = 0;
  for (const level of asks) {
    askDepthBase += level.size;
    askDepthNotionalUsd += level.price * level.size;
  }

  const totalNotional = bidDepthNotionalUsd + askDepthNotionalUsd;
  const imbalanceRatio = totalNotional > 0 ? (bidDepthNotionalUsd - askDepthNotionalUsd) / totalNotional : 0;
  const bidSharePct = totalNotional > 0 ? (bidDepthNotionalUsd / totalNotional) * 100 : 50;

  const vwapBid = bidDepthBase > 0 ? bidDepthNotionalUsd / bidDepthBase : null;
  const vwapAsk = askDepthBase > 0 ? askDepthNotionalUsd / askDepthBase : null;

  return {
    exchange: book.exchange,
    symbol: book.symbol,
    market: book.market,
    levelsEvaluated: Math.max(bids.length, asks.length),
    bestBid,
    bestAsk,
    midPrice: midPrice === null ? null : round(midPrice, 8),
    spreadUsd: round(spreadUsd, 8),
    spreadBps: round(spreadBps, 4),
    bidDepthBase: round(bidDepthBase, 6),
    askDepthBase: round(askDepthBase, 6),
    bidDepthNotionalUsd: round(bidDepthNotionalUsd, 2),
    askDepthNotionalUsd: round(askDepthNotionalUsd, 2),
    imbalanceRatio: round(imbalanceRatio, 4),
    bidSharePct: round(bidSharePct, 2),
    vwapBid: vwapBid === null ? null : round(vwapBid, 8),
    vwapAsk: vwapAsk === null ? null : round(vwapAsk, 8),
  };
}

/**
 * Pure zero-network aggregate summary of Hyperliquid perpetual funding rows.
 */
export function summariseFundingRows(rows: readonly HyperliquidFundingRow[]): FundingSummary {
  if (rows.length === 0) {
    return {
      count: 0,
      positiveCount: 0,
      negativeCount: 0,
      flatCount: 0,
      highestPositive: null,
      lowestNegative: null,
      average1hRate: 0,
      averageAnnualisedPct: 0,
      totalOpenInterest: 0,
      totalDayVolumeUsd: 0,
    };
  }

  let positiveCount = 0;
  let negativeCount = 0;
  let flatCount = 0;
  let sum1h = 0;
  let sumAnn = 0;
  let totalOpenInterest = 0;
  let totalDayVolumeUsd = 0;

  let highestPositive: HyperliquidFundingRow | null = null;
  let lowestNegative: HyperliquidFundingRow | null = null;

  for (const row of rows) {
    sum1h += row.fundingRate1h;
    sumAnn += row.fundingRateAnnualisedPct;
    totalOpenInterest += Number.isFinite(row.openInterest) ? row.openInterest : 0;
    totalDayVolumeUsd += Number.isFinite(row.dayNotionalVolumeUsd) ? row.dayNotionalVolumeUsd : 0;

    if (row.fundingRate1h > 0) {
      positiveCount += 1;
      if (!highestPositive || row.fundingRate1h > highestPositive.fundingRate1h) {
        highestPositive = row;
      }
    } else if (row.fundingRate1h < 0) {
      negativeCount += 1;
      if (!lowestNegative || row.fundingRate1h < lowestNegative.fundingRate1h) {
        lowestNegative = row;
      }
    } else {
      flatCount += 1;
    }
  }

  return {
    count: rows.length,
    positiveCount,
    negativeCount,
    flatCount,
    highestPositive: highestPositive
      ? {
          coin: highestPositive.coin,
          fundingRate1h: highestPositive.fundingRate1h,
          annualisedPct: round(highestPositive.fundingRateAnnualisedPct, 2),
        }
      : null,
    lowestNegative: lowestNegative
      ? {
          coin: lowestNegative.coin,
          fundingRate1h: lowestNegative.fundingRate1h,
          annualisedPct: round(lowestNegative.fundingRateAnnualisedPct, 2),
        }
      : null,
    average1hRate: round(sum1h / rows.length, 8),
    averageAnnualisedPct: round(sumAnn / rows.length, 2),
    totalOpenInterest: round(totalOpenInterest, 4),
    totalDayVolumeUsd: round(totalDayVolumeUsd, 2),
  };
}

/**
 * Pure zero-network threshold check for a Hyperliquid price alert.
 */
export function evaluatePriceAlert(
  alert: Pick<PriceAlert, 'coin' | 'direction' | 'targetPrice'>,
  observedPrice: number,
): AlertEvaluation {
  if (!Number.isFinite(observedPrice) || observedPrice <= 0) {
    throw new Error('Observed price must be a positive finite number.');
  }
  if (!Number.isFinite(alert.targetPrice) || alert.targetPrice <= 0) {
    throw new Error('Target price must be a positive finite number.');
  }

  const triggered =
    alert.direction === 'above'
      ? observedPrice >= alert.targetPrice
      : observedPrice <= alert.targetPrice;

  const distanceUsd = observedPrice - alert.targetPrice;
  const distanceBps = (distanceUsd / alert.targetPrice) * 10_000;

  return {
    coin: alert.coin,
    direction: alert.direction,
    targetPrice: alert.targetPrice,
    observedPrice,
    triggered,
    distanceUsd: round(distanceUsd, 8),
    distanceBps: round(distanceBps, 2),
  };
}

/**
 * Pure zero-network margin utilisation, leverage, and liquidation proximity summary
 * for a Hyperliquid wallet overview.
 */
export function summariseWalletRisk(overview: HyperliquidWalletOverview): WalletRiskSummary {
  const marginUtilisationPct =
    overview.accountValue > 0 ? (overview.totalMarginUsed / overview.accountValue) * 100 : 0;
  const effectiveLeverage =
    overview.accountValue > 0 ? overview.totalNotional / overview.accountValue : 0;

  let longCount = 0;
  let shortCount = 0;
  let totalUnrealizedPnl = 0;
  let largest: HyperliquidWalletPosition | null = null;
  let closestLiq: ClosestLiquidationInfo | null = null;

  for (const pos of overview.positions) {
    if (pos.side === 'LONG') longCount += 1;
    else shortCount += 1;

    totalUnrealizedPnl += Number.isFinite(pos.unrealizedPnl) ? pos.unrealizedPnl : 0;

    if (!largest || pos.positionValue > largest.positionValue) {
      largest = pos;
    }

    if (
      pos.markPx !== null &&
      pos.liquidationPx !== null &&
      Number.isFinite(pos.markPx) &&
      Number.isFinite(pos.liquidationPx) &&
      pos.markPx > 0 &&
      pos.liquidationPx > 0
    ) {
      const distancePct = (Math.abs(pos.markPx - pos.liquidationPx) / pos.markPx) * 100;
      if (!closestLiq || distancePct < closestLiq.distancePct) {
        closestLiq = {
          coin: pos.coin,
          side: pos.side,
          markPx: pos.markPx,
          liquidationPx: pos.liquidationPx,
          distancePct: round(distancePct, 2),
        };
      }
    }
  }

  return {
    address: overview.address,
    network: overview.network,
    accountValue: round(overview.accountValue, 2),
    totalNotional: round(overview.totalNotional, 2),
    totalMarginUsed: round(overview.totalMarginUsed, 2),
    withdrawable: round(overview.withdrawable, 2),
    marginUtilisationPct: round(marginUtilisationPct, 2),
    effectiveLeverage: round(effectiveLeverage, 2),
    positionCount: overview.positions.length,
    longCount,
    shortCount,
    totalUnrealizedPnl: round(totalUnrealizedPnl, 2),
    largestPosition: largest
      ? {
          coin: largest.coin,
          side: largest.side,
          positionValue: round(largest.positionValue, 2),
        }
      : null,
    closestLiquidation: closestLiq,
  };
}
