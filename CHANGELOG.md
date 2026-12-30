# Changelog — Apsil Web & Replay (`apsil-eu/apsil-web`)

All notable public changes to **Apsil Web** and **Apsil Replay** will be documented in this file starting from the public beta release.

## v0.9.0 (2026-12-30) — Initial Public Beta (`public-local`)

- Initial public beta release under **GNU AGPL-3.0** (`apsil-web`, **DCO 1.1 / *inbound=outbound* `GNU AGPL-3.0`** in `CONTRIBUTING.md`, zero manual CLA, `AGPL-3.0 §13` footer link) and **MIT** (`packages/replay-core/default-pack.public.js`).
- **Apsil Replay (`packages/replay-core/`, offline-first, `CSP connect-src 'none'`)**:
  - **Tier 1 MIT built-in pack**: 5 bespoke original procedural 3D silhouettes (`APS-11 Vector`, `APS-32 Parallax`, `APS-54 Meridian`, `APS-G6 Azimuth`, `APS-V1 Strider`, zero CIG names/assets, Sublimation v2 WebGL 1.0 triplanar shader with micro-bump and vertex cavity AO, anti-flicker neutral routing).
  - **2 built-in 1-click MIT dogfight demo replays** (`demo-replays.js`: `1v1 Knife Fight` 32s & `3v2 Asymmetric Squad` 35s with Telestrator V2 annotations and `[A-B]` bookmarks).
  - **Local OBS video sync**: automatic optical-flow sync on import, `[-2, +15] s` container window, 1-click manifest sync save (`apsil_session/1`), and zero-overlap responsive layout (`1366×768` to 4K).
  - **Cumulative optional Data Packs (`apsil_unified_pack/1` v2.1)**: offline WebCrypto `ES256` signature check, 2.5D ship interiors & tactical maps (`maps_25d`), and 3D racing tracks (`tracks_3d`).
  - **Locked `debrief-share.js` verifier (`PINNED_ROOT_KEYS = []`)** pending written RSI approval.
- **Product site, optional Portal & `.NET 10` API (`apps/site/`, `apps/portal/`, `apps/api/`)**:
  - Pilot-first static site (`apsil.eu`, `CSP connect-src 'none'`, EN/FR + Okabe-Ito colorblind mode, Tier 2 WIP progress counters, Security & Trust Center).
  - Pure `public-local` `.NET 10` API (`apps/api/`) with PostgreSQL 17 integration tests (`apps/api.tests/`), `release-manifest.json` runtime propagation, English `README.md`, and `.github/` templates.
