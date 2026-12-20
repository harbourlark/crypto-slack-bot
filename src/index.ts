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
  buildPriceCompareBlocks,
  type SlackMessagePayload,
} from './blocks.js';
export {
  parseAlertArgs,
  parseExchangeId,
  parseFundingArgs,
  parseOrderBookArgs,
  parsePriceArgs,
  registerSlackCommands,
} from './commands.js';
export {
  compareTickers,
  EXCHANGE_DESCRIPTORS,
  fetchExchangeOrderBook,
  normalizeBase,
} from './exchanges.js';
export {
  fetchHyperliquidFunding,
  fetchHyperliquidWallet,
  HyperliquidAlertWatcher,
  isValidEvmAddress,
} from './hyperliquid.js';
export * from './types.js';

async function main(): Promise<void> {
  const botToken = process.env.SLACK_BOT_TOKEN;
  const appToken = process.env.SLACK_APP_TOKEN;
  const testnet = process.env.HYPERLIQUID_TESTNET === 'true';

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
    testnet,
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

  registerSlackCommands(app, alerts, { testnet });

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
  console.log(`crypto-slack-bot running in Socket Mode (Hyperliquid ${testnet ? 'testnet' : 'mainnet'})`);
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  (process.argv[1].endsWith('/dist/index.js') || process.argv[1].endsWith('\\dist\\index.js'));

if (isEntrypoint) {
  main().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}
