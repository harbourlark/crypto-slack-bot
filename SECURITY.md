# Security Policy

## Supported Versions

Only the latest release on the `main` branch receives security fixes.

## Credential and API Key Guidance

- `crypto-slack-bot` runs completely read-only against public exchange endpoints by default and does not require exchange API keys.
- Never commit `.env`, `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, exchange API keys, or private keys to source control.
- If you extend this starter with authenticated exchange calls:
  - Enforce strict IP whitelists on every exchange API key.
  - Grant only the minimum permissions required for the exact capabilities you need (never enable withdrawals).
  - On Hyperliquid, use a scoped API wallet rather than your main wallet private key.

## Reporting a Vulnerability

Please open a private security advisory on GitHub or open an issue without disclosing live credentials or exploitable secrets. We will review and respond promptly.
