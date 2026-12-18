# Contributing

## Setup

You need Node 22.22.2 or newer (see `.nvmrc`) and pnpm (`corepack enable` picks the version from `package.json`).

```bash
pnpm install
pnpm dev          # Vite on :5173, proxying /ws, /api and /healthz to a bridge on 127.0.0.1:8443
```

Point the dev server at another bridge with `CODEAF_BRIDGE=http://host:port pnpm dev`.

## Browsers

The app targets Safari on iOS 16.4 or newer and current Chrome on Android, installed to the home screen. It uses `Array.prototype.with` and `toSpliced`, which older Safari lacks.

## The gate

Run what CI runs before every push:

```bash
pnpm verify
```

It runs Prettier's check, ESLint, the TypeScript build, knip (unused files, exports and dependencies), the tests with coverage, and the production build.

## Rules

Lint and formatting come from [`@skysa/eslint-config`](https://github.com/skysa-org/skysa-kit/tree/main/packages/eslint-config), the config the Skysa apps share. In short:

- Functional style: no `let`, no loops, no `this`, arrow functions only, no `else if`. A value that changes is a cell (`src/lib/cell.ts`).
- React's effects live in `src/lib/effects.ts` and timers in `src/lib/timers.ts`; components and other modules use those, so tests can drive time and subscriptions.
- typescript-eslint's type-checked rules, React, React Hooks and jsx-a11y. Imports are sorted.
- Prettier formats with tabs, single quotes and 100 columns, and sorts Tailwind classes. Markdown is hand-formatted.
- TypeScript is strict, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.

Every change goes through a pull request. CI must pass before merge, and PRs are squash-merged.

## Layout

```
src/
  app/          the app shell and the views it switches between
  components/   UI: chat stream, questions and approval cards, quick-action chips, slash drawer, project switcher
    sheets/     the quick actions' bottom sheets (effort, model, rewind, task)
  lib/          non-UI code: WebSocket client, protocol types, state, cells, timers, effects
  tests/        test setup and doubles (a fake bridge); only tests import these
  sw.ts         service worker (app-shell caching; push later)
public/icons/   PWA icons
```

## Serving

The `codeaf pwa` bridge serves `dist/`. It must send `sw.js`, `index.html` and `manifest.webmanifest` with `Cache-Control: no-cache` so updates reach installed apps, and may cache `assets/*` forever (their names are content hashes).

## The bridge's contract

`src/lib/protocol.ts` mirrors `internal/pwabridge/protocol.go` in [rans0r/codeaf-pwa-fork](https://github.com/rans0r/codeaf-pwa-fork), and `src/lib/fold.ts` folds events the way `fold.go` does there. The app covers every action the bridge takes: `session.attach`, `turn.submit`, `turn.cancel`, `question.answer`, `approval.respond` (consent questions, drawn as approval cards), `keyboard.take`, `ping`, and the quick actions `settings.effort`, `settings.model`, `rewind.list` (answered by a `rewind.points` frame, matched by ref), `rewind.to` and `task.start`. Each has a method on the session (`src/lib/session.ts`) that settles when the bridge answers its ref.

The chips above the composer and the composer's slash commands (`src/lib/commands.ts`) use those quick actions, because the engine reads `/effort high` sent as a message as words to the model. A known command with an argument runs at once (`/effort` and `/model` take one line only), a bare one opens its sheet, and any other `/word`, or `/stop` or `/rewind` followed by words, is sent as a message.

A `said` event carries the ref of the `turn.submit` that produced it, and the outbox lets go of exactly that message; with no ref it falls back to matching the words. Every phone on a repo sees those refs, so the browser prefixes its refs with a random tag (`Ports.tag`). `src/lib/testdata/fold.json` is a copy of the bridge's `internal/pwabridge/testdata/fold.json`: both sides run the same cases. When the bridge changes either, copy the fixture across unchanged (Prettier leaves it alone, so `cmp` can check it) and make the tests pass here too.

