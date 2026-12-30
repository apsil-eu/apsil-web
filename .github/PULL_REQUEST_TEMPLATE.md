## Summary

<!-- Briefly describe what this Pull Request changes and why. -->

- Related issue: <!-- #123 or N/A -->

## Verification

<!-- Describe how you tested this change (browser, viewport, API, offline tests). -->

## Mandatory Checklist

- [ ] **DCO 1.1 & inbound=outbound license**: Every commit includes a `Signed-off-by:` line (`git commit -s`) certifying the [Developer Certificate of Origin 1.1](https://developercertificate.org/) using a privacy-safe email (recommended: GitHub `noreply`), and my contribution is licensed under **GNU AGPL-3.0** (or **MIT** for `packages/replay-core/default-pack.public.js`) — see [CONTRIBUTING.md](CONTRIBUTING.md).
- [ ] **Original work & IP/privacy hygiene**: Zero `.p4k` files, zero CIG copyrighted assets, zero Tier 2 pack content, zero secrets (`.env`, `*.local.json`, keys, tokens), zero `Client ID`s, and zero raw captures (`.apreplay`, `.jsonl`).
- [ ] **Web & CSP invariants preserved**: `apps/site/` and `packages/replay-core/` preserve strict `CSP connect-src 'none'`, zero inline `style=`, zero `.style.` JS mutations, zero `fetch()` / `XHR` / external CDNs, and `debrief-share.js` keeps `PINNED_ROOT_KEYS = []`.
- [ ] **Verification scripts passed**: Ran the applicable checks cleanly (`verify_viewer.ps1`, `verify_web_suite.ps1`, `sync-design-tokens.ps1 -Check`, `Sync-Versions.ps1 -Check`, `test-debrief-share.mjs`, `test-pack-signature.mjs`, and `dotnet build apps/api/Apsil.Api.csproj -c Release -p:BuildProfile=public-local`).
