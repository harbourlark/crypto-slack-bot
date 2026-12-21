import { RestClient as HyperliquidClient } from '@siebly/hyperliquid-api';
import { MainClient as BinanceClient } from 'binance';
import { RestClientV5 as BybitClient } from 'bybit-api';
import { RestClient as OkxClient } from 'okx-api';
import { RestClientV2 as BitgetClient } from 'bitget-api';
import { SpotClient as KucoinSpotClient } from 'kucoin-api';
import { RestClient as GateClient } from 'gateio-api';
import { CBAdvancedTradeClient } from 'coinbase-api';
import { SpotClient as KrakenSpotClient } from '@siebly/kraken-api';
import { SpotClient as HtxSpotClient } from '@siebly/htx-api';
import type { ExchangeId } from './types.js';

export interface PublicClientMap {
  hyperliquid: HyperliquidClient;
  binance: BinanceClient;
  bybit: BybitClient;
  okx: OkxClient;
  bitget: BitgetClient;
  kucoin: KucoinSpotClient;
  gateio: GateClient;
  coinbase: CBAdvancedTradeClient;
  kraken: KrakenSpotClient;
  htx: HtxSpotClient;
}

const publicClients: Partial<PublicClientMap> = {};
let hyperliquidTestnetClient: HyperliquidClient | null = null;

function createPublicClient<T extends ExchangeId>(exchange: T): PublicClientMap[T] {
  switch (exchange) {
    case 'hyperliquid':
      return new HyperliquidClient() as PublicClientMap[T];
    case 'binance':
      return new BinanceClient() as PublicClientMap[T];
    case 'bybit':
      return new BybitClient() as PublicClientMap[T];
    case 'okx':
      return new OkxClient() as PublicClientMap[T];
    case 'bitget':
      return new BitgetClient() as PublicClientMap[T];
    case 'kucoin':
      return new KucoinSpotClient() as PublicClientMap[T];
    case 'gateio':
      return new GateClient() as PublicClientMap[T];
    case 'coinbase':
      return new CBAdvancedTradeClient() as PublicClientMap[T];
    case 'kraken':
      return new KrakenSpotClient() as PublicClientMap[T];
    case 'htx':
      return new HtxSpotClient() as PublicClientMap[T];
  }
}

/**
 * Returns a lazily instantiated, cached public REST client for any of the
 * 10 supported Siebly exchange SDKs.
 */
export function getPublicClient<T extends ExchangeId>(exchange: T): PublicClientMap[T] {
  const cached = publicClients[exchange];
  if (cached) {
    return cached;
  }
  const created = createPublicClient(exchange);
  publicClients[exchange] = created;
  return created;
}

/**
 * Returns a cached Hyperliquid RestClient for either mainnet or testnet.
 */
export function getHyperliquidClient(testnet = false): HyperliquidClient {
  if (!testnet) {
    return getPublicClient('hyperliquid');
  }
  if (!hyperliquidTestnetClient) {
    hyperliquidTestnetClient = new HyperliquidClient({ testnet: true });
  }
  return hyperliquidTestnetClient;
}

/**
 * Clears all cached public REST clients. Useful in tests or after network changes.
 */
export function clearClientCache(): void {
  for (const key of Object.keys(publicClients) as ExchangeId[]) {
    delete publicClients[key];
  }
  hyperliquidTestnetClient = null;
}

/**
 * Returns the number of cached public REST client instances (including Hyperliquid testnet if active).
 */
export function publicClientCacheSize(): number {
  return Object.keys(publicClients).length + (hyperliquidTestnetClient ? 1 : 0);
}
