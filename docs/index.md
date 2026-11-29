# Documentation Index

This is the canonical documentation map. The README is the public front door; this page points each user type to the right detailed doc without duplicating setup instructions.

## Start Here

| Need | Canonical doc | Notes |
| --- | --- | --- |
| Choose a workflow | [Getting started](getting-started.md) | Short orientation across all user paths. |
| TradingView levels | [TradingView quickstart](tradingview-quickstart.md) | Fastest setup with the extension and [published indicator](https://www.tradingview.com/script/leyC2uqL-RS-Levels-v2026-11-15-1/). |
| Thinkorswim levels | [Thinkorswim study](../plugins/thinkorswim/README.md) | Copy generated ThinkScript from the extension and paste it into a custom study. |
| Local API, diagnostics, examples, or trusted private networks | [Local API and extension setup](user-setup.md) | Service-backed setup and troubleshooting. |
| Sierra Chart, NinjaTrader, Quantower, Bookmap, or Thinkorswim | [Platform plugins](platform-plugins.md) | Overview plus links to per-platform READMEs. |
| VARIS Zones | [VARIS Zones](varis-zones.md) | Captured `RI` behavior and platform-specific indicators. |

## Feature Areas

| Area | Docs |
| --- | --- |
| Browser extension | [Chrome Web Store listing](https://chromewebstore.google.com/detail/rs-levels-capture/jgfonimhhihgemjnejboonidkgplkiko), [browser extension](browser-extension.md), [install](install.md) |
| Local levels server | [API](api.md), [OpenAPI spec](openapi.yaml), [networking and Tailscale](networking.md), [hosted service over Tailscale](hosted-tailscale.md) |
| Platform plugins, indicators, and studies | [Published TradingView indicator](https://www.tradingview.com/script/leyC2uqL-RS-Levels-v2026-11-15-1/), [Platform plugins](platform-plugins.md), [Thinkorswim study](../plugins/thinkorswim/README.md), [TradingView reference](tradingview.md), [display plugin contract](plugin-contract.md) |
| Rocket Scooter page userscripts | [Userscripts](../apps/userscripts/README.md) |

## Data Contracts

- [API](api.md)
- [OpenAPI spec](openapi.yaml)
- [Schemas overview](schemas.md)
- [Schema reference](schema-reference.md)
- [Display plugin contract](plugin-contract.md)

## Safety And Release Readiness

- [Public boundary](public-boundary.md)
- [Privacy and security](privacy-security.md)
- [Extension privacy policy](privacy-policy.md)
- [Chrome Web Store release guide](chrome-web-store-release.md)
- [Platform validation](platform-validation.md)
- [Packaging](packaging.md)
- [CI](ci.md)
- [Release checklist](release-checklist.md)
- [Extraction checklist](extraction-checklist.md)

## Maintainers

- [Architecture](architecture.md)
- [Roadmap](roadmap.md)
- [Implementation slices](implementation-slices.md)
- [UX principles](ux-principles.md)
