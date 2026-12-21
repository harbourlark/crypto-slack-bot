import type { App } from '@slack/bolt';
import { compareTickers, fetchExchangeOrderBook } from './exchanges.js';
import {
  fetchHyperliquidFunding,
  fetchHyperliquidWallet,
  HyperliquidAlertWatcher,
  isValidEvmAddress,
} from './hyperliquid.js';
import {
  buildAlertCreatedBlocks,
  buildAlertsListBlocks,
  buildExchangesBlocks,
  buildFundingBlocks,
  buildOrderBookBlocks,
  buildPositionsBlocks,
  buildPriceCompareBlocks,
} from './blocks.js';
import { ALL_EXCHANGES, type AlertDirection, type ExchangeId } from './types.js';
import { validateSymbol, ValidationError } from './validation.js';

export function parseExchangeId(raw: string | undefined): ExchangeId | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  return ALL_EXCHANGES.find((id) => id === cleaned) ?? null;
}

export function parsePriceArgs(text: string): { symbol: string; exchanges: ExchangeId[] } {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const symbol = validateSymbol(tokens[0] ?? 'BTC');
  if (tokens[1]) {
    const singleExchange = parseExchangeId(tokens[1]);
    if (!singleExchange) {
      throw new ValidationError(
        `Unknown exchange "${tokens[1]}". Supported: ${ALL_EXCHANGES.join(', ')}.`,
      );
    }
    return { symbol, exchanges: [singleExchange] };
  }
  return { symbol, exchanges: [...ALL_EXCHANGES] };
}

export function parseFundingArgs(text: string): { coins?: string[]; limit: number } {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { limit: 10 };

  let coins: string[] | undefined;
  let limit = 10;

  for (const token of tokens) {
    const asNum = Number(token);
    if (Number.isInteger(asNum) && asNum >= 1 && asNum <= 25) {
      limit = asNum;
    } else {
      const parsed = token
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .map((c) => validateSymbol(c));
      if (parsed.length > 0) {
        coins = Array.from(new Set([...(coins ?? []), ...parsed]));
      }
    }
  }

  return { coins, limit };
}

export function parseOrderBookArgs(text: string): {
  symbol: string;
  exchange: ExchangeId;
  depth: number;
} {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const symbol = validateSymbol(tokens[0] ?? 'ETH');
  let exchange: ExchangeId = 'hyperliquid';
  if (tokens[1]) {
    const parsedExchange = parseExchangeId(tokens[1]);
    if (!parsedExchange) {
      throw new ValidationError(
        `Unknown exchange "${tokens[1]}". Supported: ${ALL_EXCHANGES.join(', ')}.`,
      );
    }
    exchange = parsedExchange;
  }
  const parsedDepth = Number(tokens[2]);
  const depth = Number.isInteger(parsedDepth) && parsedDepth >= 1 && parsedDepth <= 15 ? parsedDepth : 5;
  return { symbol, exchange, depth };
}

export function parseAlertArgs(
  text: string,
): { ok: true; coin: string; direction: AlertDirection; targetPrice: number } | { ok: false; error: string } {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 3) {
    return { ok: false, error: 'Usage: /alert <coin> <above|below> <price> (e.g. /alert BTC above 100000)' };
  }

  let coin: string;
  try {
    coin = validateSymbol(tokens[0] ?? '');
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }

  const rawDir = (tokens[1] ?? '').toLowerCase();
  if (rawDir !== 'above' && rawDir !== 'below') {
    return { ok: false, error: 'Direction must be "above" or "below". Example: /alert ETH below 2000' };
  }

  const targetPrice = Number(tokens[2]);
  if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
    return { ok: false, error: 'Target price must be a positive number.' };
  }

  return { ok: true, coin, direction: rawDir, targetPrice };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function registerSlackCommands(
  app: App,
  alerts: HyperliquidAlertWatcher,
  options: { testnet?: boolean } = {},
): void {
  const testnet = options.testnet ?? false;

  app.command('/exchanges', async ({ ack, respond }) => {
    await ack();
    const payload = buildExchangesBlocks();
    await respond({ response_type: 'in_channel', text: payload.text, blocks: payload.blocks });
  });

  app.command('/price', async ({ command, ack, respond }) => {
    await ack();
    try {
      const { symbol, exchanges } = parsePriceArgs(command.text);
      const result = await compareTickers(symbol, exchanges);
      const payload = buildPriceCompareBlocks(result);
      await respond({ response_type: 'in_channel', text: payload.text, blocks: payload.blocks });
    } catch (err) {
      await respond({ response_type: 'ephemeral', text: `Failed to fetch prices: ${errorText(err)}` });
    }
  });

  app.command('/funding', async ({ command, ack, respond }) => {
    await ack();
    try {
      const { coins, limit } = parseFundingArgs(command.text);
      const rows = await fetchHyperliquidFunding(coins, limit, testnet);
      const payload = buildFundingBlocks(rows);
      await respond({ response_type: 'in_channel', text: payload.text, blocks: payload.blocks });
    } catch (err) {
      await respond({ response_type: 'ephemeral', text: `Failed to fetch Hyperliquid funding: ${errorText(err)}` });
    }
  });

  app.command('/orderbook', async ({ command, ack, respond }) => {
    await ack();
    try {
      const { symbol, exchange, depth } = parseOrderBookArgs(command.text);
      const book = await fetchExchangeOrderBook(exchange, symbol, depth);
      const payload = buildOrderBookBlocks(book);
      await respond({ response_type: 'in_channel', text: payload.text, blocks: payload.blocks });
    } catch (err) {
      await respond({ response_type: 'ephemeral', text: `Failed to fetch order book: ${errorText(err)}` });
    }
  });

  app.command('/positions', async ({ command, ack, respond }) => {
    await ack();
    const address = command.text.trim();
    if (!isValidEvmAddress(address)) {
      await respond({
        response_type: 'ephemeral',
        text: 'Please provide a valid 0x EVM wallet address. Example: /positions 0xdfc24b077bc1425ad1dea75bcb6f8158e10df303',
      });
      return;
    }

    try {
      const overview = await fetchHyperliquidWallet(address, testnet);
      const payload = buildPositionsBlocks(overview);
      await respond({ response_type: 'in_channel', text: payload.text, blocks: payload.blocks });
    } catch (err) {
      await respond({ response_type: 'ephemeral', text: `Failed to fetch Hyperliquid positions: ${errorText(err)}` });
    }
  });

  app.command('/alert', async ({ command, ack, respond }) => {
    await ack();
    const parsed = parseAlertArgs(command.text);
    if (!parsed.ok) {
      await respond({ response_type: 'ephemeral', text: parsed.error });
      return;
    }

    try {
      const alert = await alerts.addAlert(
        command.channel_id,
        parsed.coin,
        parsed.direction,
        parsed.targetPrice,
      );
      const payload = buildAlertCreatedBlocks(alert);
      await respond({ response_type: 'in_channel', text: payload.text, blocks: payload.blocks });
    } catch (err) {
      await respond({ response_type: 'ephemeral', text: `Failed to set alert: ${errorText(err)}` });
    }
  });

  app.command('/alerts', async ({ command, ack, respond }) => {
    await ack();
    const list = alerts.listAlerts(command.channel_id);
    const payload = buildAlertsListBlocks(list);
    await respond({ response_type: 'ephemeral', text: payload.text, blocks: payload.blocks });
  });

  app.command('/unalert', async ({ command, ack, respond }) => {
    await ack();
    const id = command.text.trim();
    if (!id) {
      await respond({ response_type: 'ephemeral', text: 'Usage: /unalert <alert-id>' });
      return;
    }

    const removed = alerts.removeAlert(id, command.channel_id);
    await respond({
      response_type: 'ephemeral',
      text: removed ? `Removed alert ${id}.` : `No active alert with ID ${id} found in this channel.`,
    });
  });
}
