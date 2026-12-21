# Contributing

Contributions that keep the bot clean, strictly typed, and aligned with all 10 active Siebly SDKs are welcome.

## Development Workflow

1. Fork the repository and create a topic branch from `main`.
2. Keep TypeScript strict (`npm run typecheck`) and avoid `any` casts or hardcoded exchange URLs. All exchange requests must go through the cached Siebly SDK clients in `src/clients.ts`.
3. Verify your changes against live public endpoints before opening a pull request:

```bash
npm run typecheck
npm run build
npm run smoke
```

4. Keep pull requests focused and include a short description of what changed and how it was verified.
