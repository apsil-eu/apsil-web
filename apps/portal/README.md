# apps/portal/

Portail statique/SPA-ready d'**Apsil** (`index.html`) pour **`apsil.eu`** (contact : `contact@apsil.eu`) : **compte optionnel** (Discord OAuth2 / Passkeys WebAuthn), appairage RFC 8628, appareils révocables, accès local vers Apsil Replay et notice RGPD.

- **Version active** : v0.8.25 (hydratée via `release-info.js` / `scripts/Sync-Versions.ps1`).
- **Design tokens** : `tokens.css`, 16 polices `.woff2` SIL OFL 1.1 (`assets/fonts/` + `OFL.txt`, `Copyright © 2017-2018 IBM Corp.`) et 6 SVG (**`100 % vectoriel SVG original`**) synchronisés depuis `apsil-contracts/design-tokens/tokens.css` via `scripts/sync-design-tokens.ps1`.
- **Interface & i18n** : shell dashboard `44 px` + sidebar `220 px`, `privacy_level` annoté *Verrouillé · Accord RSI* (`disabled`), compteurs `download_counters` à `0` masqués dans l'UI Admin, 4 KPIs admin (`/api/admin/overview`, zéro IP), FR/EN (`navigator.language` + `localStorage`) et mode daltonien Okabe-Ito.
- **Extension stub** : `src/extensions-stub.ts` conservé vide en profil `public-local`.
- **Validation & Licence** : `scripts/sync-design-tokens.ps1 -Check`, `scripts/Sync-Versions.ps1 -Check`, `tests/verify_web_suite.ps1 -Page portal` · **`AGPL-3.0`** (`https://github.com/apsil-eu/apsil-web`).
