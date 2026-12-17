# codeaf-pwa-ui

Mobile-first React + TypeScript + Vite + Tailwind v4 PWA for CodeAF, served by `codeaf pwa` from rans0r/codeaf-pwa-fork.

- Package manager: pnpm. Before pushing, run `pnpm check && pnpm build`.
- Follow CONTRIBUTING.md for lint, format and layout rules.
- The wire protocol lives in `src/lib/protocol.ts` and must match `internal/pwabridge/protocol.go` in the fork.
- Keep components accessible (jsx-a11y is enforced) and thumb-friendly (44px minimum touch targets).
