#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { App } from '@slack/bolt';
import { buildAlertTriggeredBlocks } from './blocks.js';
import { registerSlackCommands } from './commands.js';
import { HyperliquidAlertWatcher } from './hyperliquid.js';

export {
  buildAlertCreatedBlocks,
  buildAlertsListBlocks,
  buildAlertTriggeredBlocks,
  buildExchangesBlocks,
  buildFundingBlocks,
  buildOrderBookBlocks,
  buildPositionsBlocks,
  buildComparisonSummaryBlocks,
  buildOrderBookSummaryBlocks,
  buildPriceCompareBlocks,
  buildWalletRiskBlocks,
  type SlackMessagePayload,
} from './blocks.js';
export {
  clearClientCache,
  getHyperliquidClient,
  getPublicClient,
  publicClientCacheSize,
  type PublicClientMap,
} from './clients.js';
export {
  parseAlertArgs,
  parseExchangeId,
  parseFundingArgs,
  parseOrderBookArgs,
  parsePriceArgs,
  registerSlackCommands,
} from './commands.js';
export {
  bookToTicker,
  compareTickers,
  EXCHANGE_DESCRIPTORS,
  fetchExchangeOrderBook,
  fetchTicker,
  isExchangeId,
  normalizeBase,
} from './exchanges.js';
export {
  fetchHyperliquidFunding,
  fetchHyperliquidWallet,
  HyperliquidAlertWatcher,
  isValidEvmAddress,
  type AlertWatcherOptions,
} from './hyperliquid.js';
export * from './analytics.js';
export * from './types.js';
export {
  dedupeExchanges,
  validateDepth,
  validateEvmAddress,
  validateLimit,
  validateSymbol,
  validateTimeoutMs,
  ValidationError,
} from './validation.js';

export interface CliOptions {
  testnet: boolean;
  help: boolean;
  version: boolean;
}

function readPackageVersion(): string {
  try {
    const pkgPath = new URL('../package.json', import.meta.url);
    const parsed = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string };
    return parsed.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export function parseCliArgs(argv: readonly string[]): CliOptions {
  let testnet = process.env.HYPERLIQUID_TESTNET === 'true';
  let help = false;
  let version = false;

  for (const arg of argv) {
    if (arg === '--testnet') {
      testnet = true;
    } else if (arg === '--mainnet') {
      testnet = false;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--version' || arg === '-v') {
      version = true;
    } else {
      throw new Error(`Unknown CLI flag: ${arg}. Run with --help to see supported options.`);
    }
  }

  return { testnet, help, version };
}

function printHelp(): void {
  console.log(`crypto-slack-bot v${readPackageVersion()}

TypeScript @slack/bolt Socket Mode bot for live Hyperliquid perpetuals,
funding rates, order books, wallet positions, WebSocket price alerts, and
10-exchange price comparison powered by Siebly SDKs.

Usage:
  crypto-slack-bot [options]

Options:
  --testnet         Query Hyperliquid testnet instead of mainnet
  --mainnet         Query Hyperliquid mainnet (default)
  -v, --version     Print package version and exit
  -h, --help        Show this help text and exit

Environment:
  SLACK_BOT_TOKEN       Bot User OAuth Token (xoxb-...)
  SLACK_APP_TOKEN       App-Level Token with connections:write (xapp-...)
  HYPERLIQUID_TESTNET   Set to "true" to query Hyperliquid testnet
`);
}

async function main(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  let cli: CliOptions;
  try {
    cli = parseCliArgs(argv);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }

  if (cli.help) {
    printHelp();
    return;
  }

  if (cli.version) {
    console.log(readPackageVersion());
    return;
  }

  const botToken = process.env.SLACK_BOT_TOKEN;
  const appToken = process.env.SLACK_APP_TOKEN;

  if (!botToken || !appToken) {
    console.error('Missing SLACK_BOT_TOKEN or SLACK_APP_TOKEN. Copy .env.example and set both tokens.');
    process.exit(1);
  }

  const app = new App({
    token: botToken,
    appToken,
    socketMode: true,
  });

  const alerts = new HyperliquidAlertWatcher({
    testnet: cli.testnet,
    onTrigger: async (triggered) => {
      const payload = buildAlertTriggeredBlocks(triggered);
      await app.client.chat.postMessage({
        channel: triggered.channelId,
        text: payload.text,
        blocks: payload.blocks,
      });
    },
    onError: (err) => {
      console.error('[hyperliquid-ws]', err);
    },
  });

  registerSlackCommands(app, alerts, { testnet: cli.testnet });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    alerts.close();
    await app.stop();
    process.exit(0);
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  await app.start();
  console.log(`crypto-slack-bot running in Socket Mode (Hyperliquid ${cli.testnet ? 'testnet' : 'mainnet'})`);
}

function isDirectEntrypoint(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectEntrypoint()) {
  main().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}
