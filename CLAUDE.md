# codeaf-pwa-ui

Mobile-first React + TypeScript + Vite + Tailwind v4 PWA for CodeAF, served by `codeaf pwa` from rans0r/codeaf-pwa-fork.

- Package manager: pnpm. Before pushing, run `pnpm verify` (the CI gate).
- Lint and format rules come from `@skysa/eslint-config`; see CONTRIBUTING.md for what they require (functional style, effects and timers only through `src/lib`).
- The wire protocol types in `src/lib/protocol.ts` must match `internal/pwabridge/protocol.go` in the fork, and `src/lib/testdata/fold.json` must stay a copy of the fork's fixture (see CONTRIBUTING.md). Every bridge action, quick actions and `approval.respond` included, has a session method; a new one needs a method, a test through `src/tests/bench.ts`, and a line in CONTRIBUTING.md's contract section.
- Slash commands are run by the app (`src/lib/commands.ts`), never sent to the model as text.
- Keep components accessible (jsx-a11y is enforced) and thumb-friendly (44px minimum touch targets).
