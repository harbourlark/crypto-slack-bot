import type { KnownBlock } from '@slack/types';
import type {
  ComparisonSummary,
  OrderBookDepthSummary,
  WalletRiskSummary,
} from './analytics.js';
import { EXCHANGE_DESCRIPTORS } from './exchanges.js';
import type {
  CompareTickersResult,
  HyperliquidFundingRow,
  HyperliquidWalletOverview,
  NormalizedOrderBook,
  PriceAlert,
  TriggeredPriceAlert,
} from './types.js';

export interface SlackMessagePayload {
  text: string;
  blocks: KnownBlock[];
}

function fmtUsd(value: number): string {
  if (!Number.isFinite(value)) return 'n/a';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (abs >= 1) return `$${value.toFixed(4)}`;
  return `$${value.toPrecision(4)}`;
}

function fmtPrice(value: number): string {
  if (!Number.isFinite(value)) return 'n/a';
  const abs = Math.abs(value);
  if (abs >= 1000) return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs >= 1) return value.toFixed(4);
  return value.toPrecision(5);
}

function fmtPct(value: number): string {
  if (!Number.isFinite(value)) return 'n/a';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

function fmtBps(value: number): string {
  if (!Number.isFinite(value)) return 'n/a';
  return `${value.toFixed(2)} bps`;
}

function clamp(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 3)}...`;
}

function inlineCode(text: string): string {
  return '`' + text + '`';
}

function codeBlock(content: string): string {
  return '```\n' + content + '\n```';
}

function headerBlock(text: string): KnownBlock {
  return {
    type: 'header',
    text: {
      type: 'plain_text',
      text: clamp(text, 150),
      emoji: false,
    },
  };
}

function sectionBlock(mrkdwn: string): KnownBlock {
  return {
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: clamp(mrkdwn, 3000),
    },
  };
}

function contextBlock(text: string): KnownBlock {
  return {
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: clamp(text, 3000),
      },
    ],
  };
}

export function buildExchangesBlocks(): SlackMessagePayload {
  const lines = EXCHANGE_DESCRIPTORS.map((d) => `*${d.name}* (${inlineCode(d.id)})  |  ${inlineCode(d.sdk)}  |  example: ${inlineCode(d.marketFormat)}`);

  const blocks: KnownBlock[] = [
    headerBlock(`Supported Crypto Exchanges (${EXCHANGE_DESCRIPTORS.length})`),
    sectionBlock(lines.join('\n')),
    contextBlock('All 10 exchanges use read-only public endpoints by default via typed Siebly SDKs.'),
  ];

  return {
    text: `Supported crypto exchanges (${EXCHANGE_DESCRIPTORS.length})`,
    blocks,
  };
}

export function buildPriceCompareBlocks(result: CompareTickersResult): SlackMessagePayload {
  const sorted = [...result.tickers].sort((a, b) => a.midPrice - b.midPrice);
  const blocks: KnownBlock[] = [
    headerBlock(`${result.symbol} Live Prices (${sorted.length} exchange${sorted.length === 1 ? '' : 's'})`),
  ];

  if (sorted.length === 0) {
    blocks.push(sectionBlock(`No live quotes returned for *${result.symbol}*.`));
  } else {
    const lowest = sorted[0];
    const highest = sorted[sorted.length - 1];
    const crossSpreadBps =
      lowest && highest && lowest.midPrice > 0
        ? ((highest.midPrice - lowest.midPrice) / lowest.midPrice) * 10_000
        : 0;

    const rows = sorted.map((t) => {
      const ex = t.exchange.padEnd(11, ' ');
      const mid = fmtPrice(t.midPrice).padStart(10, ' ');
      const spread = fmtBps(t.spreadBps).padStart(9, ' ');
      const ms = `${t.latencyMs}ms`.padStart(6, ' ');
      return `${ex}  ${mid}  ${spread}  ${ms}`;
    });

    const table = ['Exchange     Mid Price     Spread     RTT', ...rows].join('\n');
    blocks.push(sectionBlock(codeBlock(table)));

    if (sorted.length > 1 && lowest && highest) {
      blocks.push(
        contextBlock(
          `Range: *${lowest.exchange}* (${fmtPrice(lowest.midPrice)}) to *${highest.exchange}* (${fmtPrice(highest.midPrice)}) | Cross-venue spread: *${fmtBps(crossSpreadBps)}*`,
        ),
      );
    }
  }

  if (result.errors.length > 0) {
    const errSummary = result.errors.map((e) => `${e.exchange}: ${e.message}`).join(' | ');
    blocks.push(contextBlock(`Unavailable (${result.errors.length}): ${errSummary}`));
  }

  return {
    text: `${result.symbol} live prices across ${sorted.length} exchanges`,
    blocks,
  };
}

export function buildFundingBlocks(rows: HyperliquidFundingRow[]): SlackMessagePayload {
  const blocks: KnownBlock[] = [headerBlock('Hyperliquid Perpetual Funding Rates')];

  if (rows.length === 0) {
    blocks.push(sectionBlock('No matching Hyperliquid perpetual markets found.'));
  } else {
    const lines = rows.map((r) => {
      const coin = r.coin.padEnd(6, ' ');
      const mark = fmtPrice(r.markPrice).padStart(10, ' ');
      const rate1h = `${(r.fundingRate1h * 100).toFixed(4)}%`.padStart(9, ' ');
      const apr = fmtPct(r.fundingRateAnnualisedPct).padStart(9, ' ');
      const vol = fmtUsd(r.dayNotionalVolumeUsd).padStart(9, ' ');
      return `${coin}  ${mark}  ${rate1h}  ${apr}  ${vol}`;
    });

    const table = ['Coin         Mark      1h Rate        APR     24h Vol', ...lines].join('\n');
    blocks.push(sectionBlock(codeBlock(table)));
    blocks.push(contextBlock('Source: @siebly/hyperliquid-api getPerpAssetContexts() (public mainnet).'));
  }

  return {
    text: `Hyperliquid funding rates (${rows.length} markets)`,
    blocks,
  };
}

export function buildOrderBookBlocks(book: NormalizedOrderBook): SlackMessagePayload {
  const bestBid = book.bids[0]?.price ?? 0;
  const bestAsk = book.asks[0]?.price ?? 0;
  const mid = bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : 0;
  const spreadBps = mid > 0 ? ((bestAsk - bestBid) / mid) * 10_000 : 0;

  const asksLines = [...book.asks]
    .reverse()
    .map((l) => `ASK  ${fmtPrice(l.price).padStart(10, ' ')}  x  ${l.size.toFixed(4)}`);
  const bidsLines = book.bids.map(
    (l) => `BID  ${fmtPrice(l.price).padStart(10, ' ')}  x  ${l.size.toFixed(4)}`,
  );

  const table = [
    ...asksLines,
    `---  mid ${fmtPrice(mid)}  (${fmtBps(spreadBps)})  ---`,
    ...bidsLines,
  ].join('\n');

  const blocks: KnownBlock[] = [
    headerBlock(`${book.exchange.toUpperCase()} ${book.market} Order Book`),
    sectionBlock(codeBlock(table)),
    contextBlock(
      `Best Bid: *${fmtPrice(bestBid)}* | Best Ask: *${fmtPrice(bestAsk)}* | Spread: *${fmtBps(spreadBps)}* | RTT: ${book.latencyMs}ms`,
    ),
  ];

  return {
    text: `${book.exchange} ${book.market} order book (mid ${fmtPrice(mid)})`,
    blocks,
  };
}

export function buildPositionsBlocks(overview: HyperliquidWalletOverview): SlackMessagePayload {
  const shortAddr = `${overview.address.slice(0, 8)}...${overview.address.slice(-6)}`;
  const blocks: KnownBlock[] = [
    headerBlock(`Hyperliquid Wallet ${shortAddr} (${overview.network})`),
    sectionBlock(
      `*Account Value:* ${fmtUsd(overview.accountValue)}   |   *Total Notional:* ${fmtUsd(overview.totalNotional)}\n*Margin Used:* ${fmtUsd(overview.totalMarginUsed)}   |   *Withdrawable:* ${fmtUsd(overview.withdrawable)}   |   *Open Orders:* ${overview.openOrderCount}`,
    ),
  ];

  if (overview.positions.length === 0) {
    blocks.push(sectionBlock('No open perpetual positions.'));
  } else {
    const top = overview.positions.slice(0, 12);
    const lines = top.map((p) => {
      const coin = p.coin.padEnd(6, ' ');
      const side = p.side.padEnd(5, ' ');
      const val = fmtUsd(p.positionValue).padStart(9, ' ');
      const pnl = `${p.unrealizedPnl >= 0 ? '+' : ''}${fmtUsd(p.unrealizedPnl)}`.padStart(10, ' ');
      const lev = p.leverage.padStart(5, ' ');
      return `${coin} ${side} ${val} ${pnl} ${lev}`;
    });

    const table = ['Coin   Side      Value       uPnL   Lev', ...lines].join('\n');
    blocks.push(sectionBlock(codeBlock(table)));
    if (overview.positions.length > top.length) {
      blocks.push(
        contextBlock(
          `Showing top ${top.length} of ${overview.positions.length} open positions by notional value.`,
        ),
      );
    }
  }

  return {
    text: `Hyperliquid wallet ${shortAddr}: account value ${fmtUsd(overview.accountValue)}, ${overview.positions.length} positions`,
    blocks,
  };
}

export function buildAlertCreatedBlocks(alert: PriceAlert): SlackMessagePayload {
  const blocks: KnownBlock[] = [
    headerBlock(`Hyperliquid Alert Set: ${alert.coin}`),
    sectionBlock(
      `Alert ${inlineCode(alert.id)} is watching *${alert.coin}* via live Hyperliquid ${inlineCode('allMids')} WebSocket.\nCondition: *${alert.direction}* *${fmtPrice(alert.targetPrice)}*`,
    ),
    contextBlock(`Use /unalert ${alert.id} to cancel before it triggers.`),
  ];

  return {
    text: `Alert ${alert.id} set: ${alert.coin} ${alert.direction} ${fmtPrice(alert.targetPrice)}`,
    blocks,
  };
}

export function buildAlertsListBlocks(alerts: PriceAlert[]): SlackMessagePayload {
  const blocks: KnownBlock[] = [headerBlock(`Active Hyperliquid Price Alerts (${alerts.length})`)];

  if (alerts.length === 0) {
    blocks.push(sectionBlock('No active alerts in this channel. Use `/alert BTC above 100000` to add one.'));
  } else {
    const lines = alerts.map((a) => `• ${inlineCode(a.id)}  *${a.coin}* ${a.direction} *${fmtPrice(a.targetPrice)}* (set ${a.createdAt})`);
    blocks.push(sectionBlock(lines.join('\n')));
  }

  return {
    text: `Active Hyperliquid price alerts (${alerts.length})`,
    blocks,
  };
}

export function buildAlertTriggeredBlocks(alert: TriggeredPriceAlert): SlackMessagePayload {
  const blocks: KnownBlock[] = [
    headerBlock(`Price Alert Triggered: ${alert.coin}`),
    sectionBlock(
      `*${alert.coin}* crossed *${alert.direction}* *${fmtPrice(alert.targetPrice)}*\nObserved Hyperliquid mid price: *${fmtPrice(alert.observedPrice)}*`,
    ),
    contextBlock(`Alert ID: ${alert.id} | Triggered at ${alert.triggeredAt} via @siebly/hyperliquid-api WebSocket.`),
  ];

  return {
    text: `Hyperliquid alert triggered: ${alert.coin} ${alert.direction} ${fmtPrice(alert.targetPrice)} (mid ${fmtPrice(alert.observedPrice)})`,
    blocks,
  };
}

export function buildComparisonSummaryBlocks(summary: ComparisonSummary): SlackMessagePayload {
  const blocks: KnownBlock[] = [
    headerBlock(`${summary.symbol} Cross-Exchange Summary`),
  ];

  if (summary.venueCount === 0) {
    blocks.push(
      sectionBlock(
        `No live venues responded for *${summary.symbol}* (${summary.errorCount} errors).`,
      ),
    );
  } else {
    const lowestStr = summary.lowestMid
      ? `${summary.lowestMid.exchange} (${fmtPrice(summary.lowestMid.price)})`
      : 'n/a';
    const highestStr = summary.highestMid
      ? `${summary.highestMid.exchange} (${fmtPrice(summary.highestMid.price)})`
      : 'n/a';
    const tightestStr = summary.tightestSpread
      ? `${summary.tightestSpread.exchange} (${fmtBps(summary.tightestSpread.spreadBps)})`
      : 'n/a';
    const fastestStr = summary.fastestVenue
      ? `${summary.fastestVenue.exchange} (${summary.fastestVenue.latencyMs}ms)`
      : 'n/a';

    blocks.push(
      sectionBlock(
        [
          `*Venues:* ${summary.venueCount} live (${summary.errorCount} errors)  |  *Median Mid:* ${summary.medianMid !== null ? fmtPrice(summary.medianMid) : 'n/a'}`,
          `*Lowest Mid:* ${lowestStr}  |  *Highest Mid:* ${highestStr}`,
          `*Cross-Venue Dispersion:* ${fmtPrice(summary.crossVenueSpreadUsd)} (${fmtBps(summary.crossVenueSpreadBps)})`,
          `*Tightest Spread:* ${tightestStr}  |  *Avg Spread:* ${fmtBps(summary.averageSpreadBps)}`,
          `*Fastest Venue:* ${fastestStr}  |  *Avg Latency:* ${summary.averageLatencyMs}ms`,
        ].join('\n'),
      ),
    );
  }

  blocks.push(
    contextBlock('Computed locally via crypto-slack-bot/analytics from live Siebly SDK quotes (https://docs.siebly.com/).'),
  );

  return {
    text: `${summary.symbol} cross-exchange summary: ${summary.venueCount} venues, dispersion ${fmtBps(summary.crossVenueSpreadBps)}`,
    blocks,
  };
}

export function buildOrderBookSummaryBlocks(summary: OrderBookDepthSummary): SlackMessagePayload {
  const blocks: KnownBlock[] = [
    headerBlock(`${summary.exchange.toUpperCase()} ${summary.market} Depth Summary`),
    sectionBlock(
      [
        `*Best Bid / Ask:* ${summary.bestBid !== null ? fmtPrice(summary.bestBid) : 'n/a'} / ${summary.bestAsk !== null ? fmtPrice(summary.bestAsk) : 'n/a'}  |  *Spread:* ${fmtBps(summary.spreadBps)}`,
        `*Bid Depth (top ${summary.levelsEvaluated}):* ${summary.bidDepthBase.toFixed(4)} ${summary.symbol} (${fmtUsd(summary.bidDepthNotionalUsd)})`,
        `*Ask Depth (top ${summary.levelsEvaluated}):* ${summary.askDepthBase.toFixed(4)} ${summary.symbol} (${fmtUsd(summary.askDepthNotionalUsd)})`,
        `*Imbalance:* ${summary.imbalanceRatio >= 0 ? '+' : ''}${summary.imbalanceRatio.toFixed(4)} (Bid share ${summary.bidSharePct.toFixed(1)}%)`,
        `*VWAP Bid / Ask:* ${summary.vwapBid !== null ? fmtPrice(summary.vwapBid) : 'n/a'} / ${summary.vwapAsk !== null ? fmtPrice(summary.vwapAsk) : 'n/a'}`,
      ].join('\n'),
    ),
    contextBlock('Computed locally via crypto-slack-bot/analytics (https://siebly.io).'),
  ];

  return {
    text: `${summary.exchange} ${summary.market} depth summary: bid ${fmtUsd(summary.bidDepthNotionalUsd)} vs ask ${fmtUsd(summary.askDepthNotionalUsd)}, spread ${fmtBps(summary.spreadBps)}`,
    blocks,
  };
}

export function buildWalletRiskBlocks(summary: WalletRiskSummary): SlackMessagePayload {
  const shortAddr = `${summary.address.slice(0, 6)}...${summary.address.slice(-4)}`;
  const largestStr = summary.largestPosition
    ? `${summary.largestPosition.coin} ${summary.largestPosition.side} (${fmtUsd(summary.largestPosition.positionValue)})`
    : 'none';
  const liqStr = summary.closestLiquidation
    ? `${summary.closestLiquidation.coin} ${summary.closestLiquidation.side} (${summary.closestLiquidation.distancePct.toFixed(2)}% away)`
    : 'none';

  const blocks: KnownBlock[] = [
    headerBlock(`Hyperliquid Wallet Risk: ${shortAddr}`),
    sectionBlock(
      [
        `*Network:* ${summary.network}  |  *Account Value:* ${fmtUsd(summary.accountValue)}  |  *Withdrawable:* ${fmtUsd(summary.withdrawable)}`,
        `*Notional:* ${fmtUsd(summary.totalNotional)}  |  *Effective Leverage:* ${summary.effectiveLeverage.toFixed(2)}x  |  *Margin Used:* ${summary.marginUtilisationPct.toFixed(2)}%`,
        `*Positions:* ${summary.positionCount} (${summary.longCount} long / ${summary.shortCount} short)  |  *Unrealised PnL:* ${fmtUsd(summary.totalUnrealizedPnl)}`,
        `*Largest Position:* ${largestStr}`,
        `*Closest Liquidation:* ${liqStr}`,
      ].join('\n'),
    ),
    contextBlock('Public read-only Hyperliquid clearinghouse analytics via @siebly/hyperliquid-api (https://docs.siebly.com/hyperliquid/).'),
  ];

  return {
    text: `Hyperliquid wallet risk ${shortAddr}: leverage ${summary.effectiveLeverage.toFixed(2)}x, margin ${summary.marginUtilisationPct.toFixed(2)}%, ${summary.positionCount} positions`,
    blocks,
  };
}
