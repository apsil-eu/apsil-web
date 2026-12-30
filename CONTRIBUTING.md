# Contributing to Apsil Web & Replay Viewer

Thank you for your interest in **[Apsil Web](https://github.com/apsil-eu/apsil-web)** (`https://apsil.eu`).

---

## Licensing: DCO 1.1 & Inbound = Outbound (`GNU AGPL-3.0`)

Apsil Web uses the **Developer Certificate of Origin (DCO) 1.1** together with **inbound = outbound** licensing — **no manual CLA**, **no copyright assignment**, and **no commercial dual-licensing**.

- **License**:
  - Application source code (`apps/`, `packages/replay-core/`, `scripts/`, `tests/`) is licensed under **GNU AGPL-3.0** (see [LICENSE](LICENSE)). Contributions are accepted under the same outbound **GNU AGPL-3.0** license.
  - The embedded Tier 1 visual pack (`packages/replay-core/default-pack.public.js`) is licensed under **MIT**; contributions to that file are accepted under **MIT** (inbound = outbound).
- **Sign-off required (`git commit -s`)**: Every commit in your Pull Request must include a `Signed-off-by:` trailer certifying the **[Developer Certificate of Origin 1.1](https://developercertificate.org/)** — confirming that you authored the contribution (or have the right to submit it under the applicable open-source license) and that it may be publicly redistributed with your attribution.
- **Use a privacy-safe GitHub `noreply` email**: configure Git with your GitHub `noreply` address before committing:

```bash
git config user.name "Your Handle"
git config user.email "123456+your-handle@users.noreply.github.com"
git commit -s -m "fix: concise description of your change"
```

Example commit trailer:

```text
Signed-off-by: Your Handle <123456+your-handle@users.noreply.github.com>
```

You retain copyright in your own contributions and receive attribution in Git history.

---

## Anti-IP-Contamination & Privacy Rules (Mandatory)

Pull Requests violating any of the rules below will be closed immediately:

- **Zero `.p4k` assets or CIG copyrighted assets**: never submit extracted game files, game ship models/textures, copyrighted names in Tier 1 `default-pack.public.js`, or Tier 2 pack content into this repository.
- **Zero secrets or player captures**: never commit `.env`, `*.local.json`, private keys, tokens, raw `.apreplay` / `.jsonl` captures, or screenshots exposing a Star Citizen `Client ID` or `USER.cfg` secrets.
- **Zero references to private repositories** or unapproved sharing/relay modules.

---

## Technical Invariants

Every change to `apsil-web` must preserve these guarantees:

- **Strict CSP on `apps/site/` and `packages/replay-core/`**: `connect-src 'none'`, zero inline `style=` attributes in HTML, zero `.style.` DOM mutations in JS, zero `fetch()` / `XHR`, and zero external CDNs or trackers.
- **Zero mandatory accounts**: `packages/replay-core/` must continue to work 100% offline (`https://replay.apsil.eu/` and `file://`) with no login required.
- **`DebriefShare` lock**: `packages/replay-core/app/debrief-share.js` must keep `PINNED_ROOT_KEYS = []` pending written RSI approval.
- **Hardened `.NET 10` API (`apps/api/`)**: keep `public-local` builds self-contained with zero references to excluded modules, bounded request sizes, and no plaintext IP storage.
- **AGPL-3.0 §13 footer link**: preserve the visible source link to `https://github.com/apsil-eu/apsil-web` on `apsil.eu`, `portal`, and `replay.apsil.eu`.

---

## Checks Before Opening a Pull Request

Run the relevant verification scripts (Windows PowerShell 5.1 / `pwsh` + Node.js 22+ + `.NET 10 SDK`):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\sync-design-tokens.ps1 -Check
powershell -ExecutionPolicy Bypass -File .\scripts\Sync-Versions.ps1 -Check
node .\packages\replay-core\tests\test-debrief-share.mjs
node .\packages\replay-core\tests\test-pack-signature.mjs
powershell -ExecutionPolicy Bypass -File .\packages\replay-core\tests\verify_viewer.ps1
powershell -ExecutionPolicy Bypass -File .\tests\verify_web_suite.ps1
dotnet build .\apps\api\Apsil.Api.csproj -c Release -p:BuildProfile=public-local
```

---

## Security & Support

- **Security vulnerabilities**: do **not** open a public issue. Report privately to `contact@apsil.eu` (subject: `[INCIDENT-SEC]`) or via GitHub Private Vulnerability Reporting — see [SECURITY.md](SECURITY.md).
- **Questions & discussion**: join [Discord](https://discord.gg/XgQJ6UKEfp) or write to `contact@apsil.eu`.
