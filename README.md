# codeaf-pwa-ui

A mobile-first Progressive Web App for driving [CodeAF](https://github.com/Agent-Field/codeaf) coding sessions from your phone over a private [Tailscale](https://tailscale.com) network.

The app is a static bundle served by the `codeaf pwa` bridge from [codeaf-pwa-fork](https://github.com/rans0r/codeaf-pwa-fork). It talks to the bridge over a single WebSocket and never leaves your tailnet.

Status: early development.

## Development

```bash
pnpm install
pnpm dev
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the toolchain, lint rules and layout.

## License

MIT. See [LICENSE](LICENSE).
