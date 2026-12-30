# Apsil Web & Replay Viewer

![Apsil — Free 3D Replay & Telemetry Analyzer for Star Citizen](apps/site/assets/og-preview-1200x630.png)

**Offline-first 3D/2D replay viewer, static product site, and optional portal/API for [Apsil](https://apsil.eu/) — analyze Star Citizen dogfights, Star Marine breaches, and races directly in your browser with zero uploads.**

[Website (`apsil.eu`)](https://apsil.eu/) · [Replay Viewer (`replay.apsil.eu`)](https://replay.apsil.eu/) · [Data Packs](https://apsil.eu/packs.html) · [Security & Trust Center](https://apsil.eu/security.html) · [Discord](https://discord.gg/XgQJ6UKEfp) · [`apsil-agent`](https://github.com/apsil-eu/apsil-agent) · [`apsil-contracts`](https://github.com/apsil-eu/apsil-contracts)

> **Beta (`0.9.x`) Notice:** Verified against **Star Citizen `5.0.4`** using the official [`cig-oss/starcitizen-sdk`](https://github.com/cig-oss/starcitizen-sdk) (tag `sc-5.0.4`, commit `6142464d`). Apsil is a solo-maintained open-source community project with best-effort compatibility as the game updates.

---

## What's in This Repository

| Path | Role | Runtime Guarantees |
|---|---|---|
| `packages/replay-core/` | **Apsil Replay** — 3D/2D tactical replay viewer (`replay.apsil.eu` & offline `file://`) | Strict CSP `connect-src 'none'`, zero uploads, zero external CDNs, `.apreplay` v1..v6, OBS/MP4/MKV local video sync, built-in 1-click MIT demo replays, Okabe-Ito colorblind mode |
| `apps/site/` | Static landing site (`index.html`), Data Packs overview (`packs.html`), and Security & Trust Center (`security.html`) | Strict CSP `connect-src 'none'`, zero inline styles, zero `fetch()` / `XHR`, self-hosted fonts & SVGs |
| `apps/portal/` | Optional account & device portal (RFC 8628 device flow, GDPR export/delete) | Completely optional — never required to record or view local replays |
| `apps/api/` | Optional `.NET 10 LTS` ASP.NET Core backend (`Apsil.Api.csproj`) | Hardened headers, 64 KB body cap, ephemeral RAM HMAC-SHA256 rate limiting, `GET /health` & `GET /time` |
| `release-manifest.json` | Central runtime release metadata (`contracts`, `agent`, `web`, `sdk` versions & SHA-256 checksums) | Propagated to static JS via `scripts/Sync-Versions.ps1` |

---

## Quickstart (Browser & Offline Usage)

You do **not** need an account or a local build to use Apsil Replay:

1. **Try immediately in your browser**: open **[https://replay.apsil.eu/](https://replay.apsil.eu/)** and launch one of the built-in 1-click MIT demo replays, or drag-and-drop any `.apreplay` file (or 1-drop session folder with a local OBS `.mp4`/`.mkv` video).
2. **Run 100% offline from a clone**: open `packages/replay-core/index.html` directly in any modern Chromium or Firefox browser (works over `file://` or a local static server — zero network requests, enforced by `Content-Security-Policy: connect-src 'none'`).
3. **Record your own sessions**: install **[Apsil Agent](https://github.com/apsil-eu/apsil-agent)** on Windows 10/11 (zero admin rights).

---

## Visual Packs & 3-Tier Boundary

Apsil separates open-source code from optional visual packs:

- **Tier 1 (embedded, `MIT`)**: `packages/replay-core/default-pack.public.js` ships original procedural generic silhouettes with zero copyrighted game assets. Works everywhere out of the box.
- **Tier 2 (optional, outside GitHub)**: an opt-in fan-made visual pack is hosted separately outside GitHub (`https://apsil.eu/packs.html`) under a proprietary non-commercial license (`All Rights Reserved`, outside `AGPL-3.0` and `MIT`), explicitly opt-in per session and never auto-loaded.
- **Signed Debrief Sharing (`DebriefShare`)**: `packages/replay-core/app/debrief-share.js` is published for public auditability, but remains **cryptographically locked (`PINNED_ROOT_KEYS = []`)** pending written approval from Roberts Space Industries (RSI). Certificate issuance and sharing exporters are excluded from `public-local` builds and public repositories.

---

## Non-Goals

- **No cloud upload of your replays**: `replay.apsil.eu` and `apps/site/` run entirely client-side under `connect-src 'none'`.
- **No mandatory accounts**: the Portal (`apps/portal/`) is optional and never blocks local recording or playback.
- **No game-file extraction**: zero `.p4k` assets or CIG copyrighted assets in this repository.
- **No tracking, ads, or monetization**: 100% self-funded, zero analytics beacons, zero sponsors, zero paywalls, and no active or planned donations.
- **No 24/7 commercial SLA**: solo-maintained community project (security incidents triaged and notified within 24 hours per [SECURITY.md](SECURITY.md)).

---

## Development & Verification

Requires Node.js 22+ and `.NET 10 SDK` (for `apps/api/`). On Windows PowerShell 5.1 (or `pwsh`):

```powershell
# Verify design tokens and release-manifest synchronization
powershell -ExecutionPolicy Bypass -File .\scripts\sync-design-tokens.ps1 -Check
powershell -ExecutionPolicy Bypass -File .\scripts\Sync-Versions.ps1 -Check

# Offline cryptographic unit tests (DebriefShare lock & pack signature verifier)
node .\packages\replay-core\tests\test-debrief-share.mjs
node .\packages\replay-core\tests\test-pack-signature.mjs

# Viewer & static web suite checks (CSP, layout, responsive, regression)
powershell -ExecutionPolicy Bypass -File .\packages\replay-core\tests\verify_viewer.ps1
powershell -ExecutionPolicy Bypass -File .\tests\verify_web_suite.ps1

# Build & smoke-test the optional .NET 10 API (public-local profile)
dotnet build .\apps\api\Apsil.Api.csproj -c Release -p:BuildProfile=public-local
powershell -ExecutionPolicy Bypass -File .\tests\smoke_api_public_local.ps1
```

---

## Related Repositories

| Repository | Purpose | License |
|---|---|---|
| [`apsil-eu/apsil-web`](https://github.com/apsil-eu/apsil-web) | 3D/2D Replay Viewer, static landing site, optional Portal & `.NET 10` API | `GNU AGPL-3.0` (Tier 1 pack: `MIT`) |
| [`apsil-eu/apsil-agent`](https://github.com/apsil-eu/apsil-agent) | Windows `.NET 10 LTS` local telemetry & OCR recorder | `GNU AGPL-3.0` |
| [`apsil-eu/apsil-contracts`](https://github.com/apsil-eu/apsil-contracts) | Binary/JSON schemas, SDK `.proto` definitions, design tokens & fonts | `MIT` + `SIL OFL 1.1` |

---

## License, Contributing & Independence

- **License**: Apsil Web source code is licensed under **GNU AGPL-3.0** (see [LICENSE](LICENSE), [NOTICE.md](NOTICE.md), and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)), with an `AGPL-3.0 §13` source link in the footer of `apsil.eu`, `portal`, and `replay.apsil.eu`. The embedded Tier 1 pack (`packages/replay-core/default-pack.public.js`) is licensed under **MIT**; bundled fonts are licensed under **SIL OFL 1.1**.
- **Contributing**: Contributions use **Developer Certificate of Origin (DCO 1.1, `Signed-off-by:`)** with **inbound=outbound `GNU AGPL-3.0`** licensing (`MIT` for `default-pack.public.js`) — no manual CLA, no commercial dual-licensing. See [CONTRIBUTING.md](CONTRIBUTING.md).
- **Independence**: Apsil (`apsil.eu`) is an independent, unofficial, **100% self-funded** community project. It is not affiliated with, endorsed by, sponsored by, or supported by Roberts Space Industries (RSI) or Cloud Imperium Games (CIG). Contact: `contact@apsil.eu`.
