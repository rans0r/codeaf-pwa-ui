# Contributing

## Setup

You need Node 22 (see `.nvmrc`) and pnpm 10 (`corepack enable` picks the version from `package.json`).

```bash
pnpm install
pnpm dev          # Vite on :5173, proxying /ws and /api to a bridge on 127.0.0.1:8443
```

Point the dev server at another bridge with `CODEAF_BRIDGE=http://host:port pnpm dev`.

## Rules

- TypeScript is strict, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- ESLint uses typescript-eslint's strict type-checked rules, React Hooks, and jsx-a11y. Warnings fail CI.
- Prettier owns formatting (single quotes, trailing commas, 100 columns, sorted Tailwind classes).
- Import app code through the `@/` alias.
- Every change goes through a pull request. CI must pass before merge, and PRs are squash-merged.

Run everything CI runs with:

```bash
pnpm check && pnpm build
```

## Layout

```
src/
  app/          top-level app shell and routing between views
  components/   UI components (chat stream, approval sheet, quick actions, project switcher)
  lib/          non-UI code: WebSocket client, protocol types, state store
  sw.ts         service worker (app-shell caching, push later)
public/icons/   PWA icons
```
