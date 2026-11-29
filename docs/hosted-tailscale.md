# Hosted Service Over Tailscale

This runs the RS Levels service in a container on a Clank host, reachable **only from your tailnet**. Nothing has to run on your own machine.

## How It Is Isolated

- The levels API stays bound to `127.0.0.1:8765` inside the container (`RS_LEVELS_ALLOW_REMOTE=0`). The service has no authentication, so it must never face the internet.
- Tailscale runs inside the container in userspace networking mode as its own tailnet machine (`TS_HOSTNAME`, default `rs-levels`) and forwards tailnet TCP port `8765` to the loopback API.
- The only port Clank routes to is `8080`, a health gate ([health-gate.mjs](../deploy/clank/health-gate.mjs)). It answers `GET /health` with `{"ok":true}` or `{"ok":false}` and returns `404` for every other path. No level data is reachable there.
- Remove the service's public Clank endpoint after the first healthy deploy for defense in depth.

## Setup

1. In the Tailscale admin console, create an auth key (not ephemeral; one-time use is fine once the volume below exists).
2. Create the Clank service from this repo with port `8080` and health check `/health`.
3. Add a persistent volume mounted at `/data`. Tailscale state lives in `/data/tailscale` and stats history in `/data/rs-levels`. Without it, every redeploy needs a fresh auth key and creates a new tailnet machine.
4. Set the key as a secret: `clank env set <service-id> TS_AUTHKEY=<key> --secret`. After the first successful join the saved state is used and the key is no longer needed.
5. Deploy. The log shows `Tailnet API: http://rs-levels:8765`.

## Point Clients At It

On each machine in your tailnet:

- **Browser extension**: set the service URL to `http://rs-levels:8765` (or the full MagicDNS name `http://rs-levels.<tailnet>.ts.net:8765`), grant the permission prompt, then run `Test Service`.
- **Platform plugins and examples**: replace `http://127.0.0.1:8765` with the same URL.

The capture browser must be on the tailnet too, since the extension posts captures to the service.

## Notes

- The latest levels are held in memory. After a restart or redeploy the feed is empty until the extension captures again. Consider turning off auto-deploy for this service so unrelated pushes to `main` do not restart it mid-session.
- Traffic between tailnet machines is encrypted by WireGuard, so the plain `http://` URL is not sent in the clear.
- The image includes only the service runtime: `apps/local-service`, `packages`, `docs/openapi.yaml`, `plugins/manifest.json`, and `deploy/clank`.
