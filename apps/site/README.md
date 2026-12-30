# apps/site/

Vitrine statique orientée joueur (`index.html`), catalogue Data Packs (`packs.html`) et Trust Center *Sécurité & Transparence* (`security.html`) pour **`apsil.eu`** (contact : `contact@apsil.eu`).

- **Version active** : v0.8.25 (Agent v0.7.21, SDK sc-5.0.4), hydratée dynamiquement par `release-info.js` (`scripts/Sync-Versions.ps1`, zéro version codée en dur, zéro `fetch()`).
- **Vitrine interactive** : triptyque clean-room (`showcase.js` + `showcase-models.js` MIT v3 gzip+base64) — Hero WebGL Auto-Smooth (`Watch`/`Débrief`/`Lab`, 4 scènes synthétiques, Split Vidéo POV, Craie V1), section « En Vol » (`SoloHud V3` + `Diagnostic Perf local`), et parcours Agent → Replay `1-Drop` (`0` donnée de jeu réelle).
- **Design tokens** : `tokens.css`, 16 polices `.woff2` SIL OFL 1.1 (`assets/fonts/` + `OFL.txt`, `Copyright © 2017-2018 IBM Corp.`) et 6 SVG (**`100 % vectoriel SVG original`**) synchronisés depuis `apsil-contracts/design-tokens/tokens.css` via `scripts/sync-design-tokens.ps1`.
- **Thèmes & i18n** : Carbone & Ambre Avionique (90/8/2), mode daltonien Okabe-Ito (`#btn-toggle-colorblind`, `[data-theme="colorblind"]`), bascule FR/EN (`#btn-toggle-lang`, défaut local `navigator.language`).
- **Validation** : `scripts/sync-design-tokens.ps1 -Check`, `scripts/Sync-Versions.ps1 -Check`, `tests/verify_web_suite.ps1`.
- **Sécurité & Licence** : CSP stricte `connect-src 'none'`, 0 `style=`, 0 `.style.`, 0 CDN ; **`AGPL-3.0`** (lien footer `§13` vers `https://github.com/apsil-eu/apsil-web`), pack fan-made séparé **`All Rights Reserved`** (`hors AGPL-3.0 / hors MIT`, opt-in hors GitHub), 100 % autofinancé sans dons.
