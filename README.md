# codeaf-pwa-ui

A mobile-first Progressive Web App for driving [CodeAF](https://github.com/Agent-Field/codeaf) coding sessions from your phone over a private [Tailscale](https://tailscale.com) network.

The app is a static bundle served by the `codeaf pwa` bridge from [codeaf-pwa-fork](https://github.com/rans0r/codeaf-pwa-fork). It talks to the bridge over a single WebSocket and never leaves your tailnet.

Status: early development. It covers the chat with markdown and diffs, approval cards, a slash drawer, quick actions for effort, model, rewind and tasks, a project switcher, and reconnecting with replay.

## Running it on your machine

The app needs the bridge from the fork. From a checkout of [codeaf-pwa-fork](https://github.com/rans0r/codeaf-pwa-fork) (branch `pwa-bridge`):

```bash
git clone https://github.com/rans0r/codeaf-pwa-ui ~/codeaf-pwa-ui
contrib/pwa/install.sh --allow-login you@example.com --root ~/code \
  --ui ~/codeaf-pwa-ui --enable
sudo loginctl enable-linger "$USER"
sudo tailscale set --operator="$USER"
tailscale serve --bg http://127.0.0.1:8443
```

That builds codeaf and this app, installs a systemd user service, and puts it on your tailnet. Open `https://<machine>.<tailnet>.ts.net` on your phone and add it to the home screen. The fork's [PWA.md](https://github.com/rans0r/codeaf-pwa-fork/blob/pwa-bridge/PWA.md) explains each step and the bridge protocol.

To serve a build by hand instead: `pnpm install && pnpm build`, then `codeaf pwa --static dist --allow-login you@example.com --root ~/code` and the same `tailscale serve` line.

## Development

```bash
pnpm install
pnpm dev
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the toolchain, lint rules and layout.

## License

MIT. See [LICENSE](LICENSE).
