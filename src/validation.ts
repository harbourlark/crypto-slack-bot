import { ALL_EXCHANGES, type ExchangeId } from './types.js';

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const VALID_SYMBOL_RE = /^[A-Z0-9]{1,16}$/;
const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

/**
 * Normalises a raw symbol or pair (e.g. "btc-usdt", "ETH/USD", "sol-perp")
 * into its uppercase base asset.
 */
export function normalizeBase(symbol: string): string {
  return symbol
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, '');
}

/**
 * Normalises and validates a base asset symbol (1 to 16 uppercase alphanumeric characters).
 */
export function validateSymbol(raw: string): string {
  const base = normalizeBase(raw);
  if (!VALID_SYMBOL_RE.test(base)) {
    throw new ValidationError(
      `Invalid symbol "${raw}". Expected a 1 to 16 character alphanumeric base symbol such as BTC, ETH, or SOL.`,
    );
  }
  return base;
}

/**
 * Validates an order book depth integer within [min, max].
 */
export function validateDepth(depth: number, min = 1, max = 50): number {
  if (!Number.isInteger(depth) || depth < min || depth > max) {
    throw new ValidationError(`Order book depth must be an integer between ${min} and ${max}.`);
  }
  return depth;
}

/**
 * Validates a funding result row limit within [min, max].
 */
export function validateLimit(limit: number, min = 1, max = 50): number {
  if (!Number.isInteger(limit) || limit < min || limit > max) {
    throw new ValidationError(`Limit must be an integer between ${min} and ${max}.`);
  }
  return limit;
}

/**
 * Validates a per-exchange request timeout in milliseconds.
 */
export function validateTimeoutMs(timeoutMs: number): number {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 500 || timeoutMs > 60_000) {
    throw new ValidationError('Timeout must be an integer between 500 and 60000 milliseconds.');
  }
  return timeoutMs;
}

/**
 * Checks whether a string is a valid 0x-prefixed 40-hex-character EVM address.
 */
export function isValidEvmAddress(address: string): boolean {
  return EVM_ADDRESS_RE.test(address.trim());
}

/**
 * Trims and validates a 0x-prefixed EVM wallet address.
 */
export function validateEvmAddress(address: string): string {
  const trimmed = address.trim();
  if (!EVM_ADDRESS_RE.test(trimmed)) {
    throw new ValidationError(
      `Invalid EVM address "${address}". Expected a 0x-prefixed 40-character hexadecimal address.`,
    );
  }
  return trimmed;
}

/**
 * Validates and deduplicates an array of ExchangeIds while preserving order.
 */
export function dedupeExchanges(exchanges: readonly ExchangeId[]): ExchangeId[] {
  if (exchanges.length === 0) {
    throw new ValidationError('At least one exchange must be specified.');
  }
  const seen = new Set<ExchangeId>();
  const out: ExchangeId[] = [];
  for (const id of exchanges) {
    if (!(ALL_EXCHANGES as readonly string[]).includes(id)) {
      throw new ValidationError(`Unsupported exchange "${String(id)}". Supported: ${ALL_EXCHANGES.join(', ')}.`);
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}
